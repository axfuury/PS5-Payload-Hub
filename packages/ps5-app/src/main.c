/*
 * PS5 Payload Hub — Local Console Bridge & App Daemon (127.0.0.1:9077)
 *
 * - Installs/updates the PSHB00001 Media shortcut pointing to http://127.0.0.1:9077/
 * - Serves a same-origin HTTP bridge for executing ELF/BIN payloads via 127.0.0.1:9021
 *   and saving payloads directly into /data/pldmgr/payloads/ with SHA-256 verification
 * - Reverse-proxies GET/HEAD requests to https://ps-5-payload-hub.vercel.app so the
 *   UI, catalog, logos, and translation stay continuously updated without rebuilding.
 */

#include <arpa/inet.h>
#include <ctype.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <microhttpd.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/sysctl.h>
#include <time.h>
#include <unistd.h>

#include <ps5/kernel.h>

#include "http_client.h"
#include "sha256.h"

#ifndef TITLE_ID
#define TITLE_ID "PSHB00001"
#endif

#ifndef APP_VERSION
#define APP_VERSION "1.2.0"
#endif

#define HUB_LOCAL_PORT 9077
#define ELFLDR_PORT 9021
#define UPSTREAM_ORIGIN "https://ps-5-payload-hub.vercel.app"
#define PLDMGR_DIR "/data/pldmgr"
#define PLDMGR_PAYLOADS_DIR "/data/pldmgr/payloads"
#define MAX_JSON_BODY 4096u
#define MAX_PROXY_BYTES (16u * 1024u * 1024u)
#define MAX_PAYLOAD_BYTES (64u * 1024u * 1024u)

#define INCASSET(name, file)                                                   \
  __asm__(".section .rodata\n"                                                 \
          ".global " #name "\n"                                                \
          ".global " #name "_end\n"                                            \
          ".global " #name "_size\n"                                           \
          ".align 16\n" #name ":\n"                                            \
          ".incbin \"" file "\"\n" #name "_end:\n" #name "_size:\n"            \
          ".quad " #name "_end - " #name "\n"                                  \
          ".previous\n");                                                      \
  extern const uint8_t name[];                                                 \
  extern const size_t name##_size;

INCASSET(param_json, "assets/param.json");
INCASSET(icon0_png, "assets/icon0.png");

typedef struct notify_request {
  char reserved[45];
  char message[3075];
} notify_request_t;

typedef struct {
  char *body;
  size_t len;
  size_t cap;
  int overflow;
} post_body_ctx_t;

typedef struct {
  char *buf;
  size_t len;
  size_t cap;
  int first;
} query_builder_t;

int sceKernelSendNotificationRequest(int device, notify_request_t *req, size_t size, int unused);
int sceUserServiceInitialize(void *init_param);
void sceUserServiceTerminate(void);
int sceAppInstUtilInitialize(void);
int sceAppInstUtilTerminate(void);
int sceAppInstUtilAppInstallAll(void *arg);
int sceAppInstUtilAppUnInstall(const char *title_id);

static void notify_ps5(const char *fmt, ...) {
  notify_request_t req;
  va_list args;

  memset(&req, 0, sizeof(req));
  va_start(args, fmt);
  vsnprintf(req.message, sizeof(req.message), fmt, args);
  va_end(args);

  sceKernelSendNotificationRequest(0, &req, sizeof(req), 0);
}

static pid_t find_existing_pid(const char *proc_name) {
  int mib[4] = {1, 14, 8, 0};
  pid_t mypid = getpid();
  pid_t found = -1;
  size_t buf_size = 0;

  if (sysctl(mib, 4, NULL, &buf_size, NULL, 0) != 0 || buf_size == 0) {
    return -1;
  }

  uint8_t *buf = malloc(buf_size);
  if (!buf) return -1;

  if (sysctl(mib, 4, buf, &buf_size, NULL, 0) == 0) {
    for (uint8_t *ptr = buf; ptr + 450 < buf + buf_size;) {
      int ki_structsize = *(int *)ptr;
      if (ki_structsize <= 0 || ptr + ki_structsize > buf + buf_size) break;
      pid_t ki_pid = *(pid_t *)(ptr + 72);
      const char *ki_tdname = (const char *)(ptr + 447);
      if (ki_pid != mypid && strcmp(proc_name, ki_tdname) == 0) {
        found = ki_pid;
        break;
      }
      ptr += ki_structsize;
    }
  }

  free(buf);
  return found;
}

static int ensure_dir(const char *path) {
  if (mkdir(path, 0755) != 0 && errno != EEXIST) {
    perror("mkdir");
    return -1;
  }
  return 0;
}

static int write_file_atomic_mode(const char *path, const uint8_t *data, size_t size, mode_t mode) {
  int fd = open(path, O_WRONLY | O_CREAT | O_TRUNC, mode);
  if (fd < 0) return -1;

  size_t offset = 0;
  while (offset < size) {
    ssize_t written = write(fd, data + offset, size - offset);
    if (written < 0) {
      if (errno == EINTR) continue;
      close(fd);
      unlink(path);
      return -1;
    }
    if (written == 0) {
      close(fd);
      unlink(path);
      return -1;
    }
    offset += (size_t)written;
  }

  if (close(fd) != 0) {
    unlink(path);
    return -1;
  }
  return 0;
}

static int file_needs_update(const char *path, const uint8_t *expected, size_t expected_size) {
  struct stat st;
  if (stat(path, &st) != 0 || (size_t)st.st_size != expected_size) {
    return 1;
  }

  int fd = open(path, O_RDONLY);
  if (fd < 0) return 1;

  uint8_t *buf = malloc(expected_size);
  if (!buf) {
    close(fd);
    return 1;
  }

  size_t off = 0;
  int ok = 1;
  while (off < expected_size) {
    ssize_t r = read(fd, buf + off, expected_size - off);
    if (r <= 0) {
      if (r < 0 && errno == EINTR) continue;
      ok = 0;
      break;
    }
    off += (size_t)r;
  }
  close(fd);

  int diff = !ok || off != expected_size || memcmp(buf, expected, expected_size) != 0;
  free(buf);
  return diff;
}

static int register_media_app(const char *title_id, const char *dir) {
  int (*install_title_dir)(const char *, const char *, void *) = NULL;
  uint32_t handle = 0;

  if (!kernel_dynlib_handle(-1, "libSceAppInstUtil.sprx", &handle)) {
    install_title_dir = (void *)kernel_dynlib_resolve(-1, handle, "Wudg3Xe3heE");
  }
  if (!install_title_dir) {
    void *dl_handle = dlopen("/system/common/lib/libSceAppInstUtil.sprx", RTLD_LAZY);
    if (dl_handle) {
      install_title_dir = (void *)dlsym(dl_handle, "sceAppInstUtilAppInstallTitleDir");
    }
  }

  if (install_title_dir) {
    return install_title_dir(title_id, dir, NULL);
  }
  return sceAppInstUtilAppInstallAll(NULL);
}

static void install_or_update_shortcut(void) {
  const char *app_dir = "/user/app/" TITLE_ID;
  const char *sys_dir = "/user/app/" TITLE_ID "/sce_sys";
  const char *param_path = "/user/app/" TITLE_ID "/sce_sys/param.json";
  const char *icon_path = "/user/app/" TITLE_ID "/sce_sys/icon0.png";
  struct stat st;

  int meta_exists = (stat("/user/appmeta/" TITLE_ID "/param.json", &st) == 0);
  if (meta_exists && !file_needs_update(param_path, param_json, param_json_size) &&
      !file_needs_update(icon_path, icon0_png, icon0_png_size)) {
    return;
  }

  int user_init = sceUserServiceInitialize(NULL);
  int err = sceAppInstUtilInitialize();
  if (err != 0) {
    notify_ps5("PS5 Payload Hub: erro ao registrar atalho (0x%08X)", err);
    if (user_init == 0) sceUserServiceTerminate();
    return;
  }

  sceAppInstUtilAppUnInstall(TITLE_ID);

  if (ensure_dir(app_dir) != 0 || ensure_dir(sys_dir) != 0 ||
      write_file_atomic_mode(param_path, param_json, param_json_size, 0644) != 0 ||
      write_file_atomic_mode(icon_path, icon0_png, icon0_png_size, 0644) != 0) {
    notify_ps5("PS5 Payload Hub: falha ao gravar arquivos do atalho");
    sceAppInstUtilTerminate();
    if (user_init == 0) sceUserServiceTerminate();
    return;
  }

  err = register_media_app(TITLE_ID, "/user/app/");
  sceAppInstUtilTerminate();
  if (user_init == 0) sceUserServiceTerminate();

  if (err != 0 && (uint32_t)err != 0x80990002u) {
    notify_ps5("PS5 Payload Hub: falha ao registrar na aba Midia (0x%08X)", err);
    return;
  }

  notify_ps5("PS5 Payload Hub v" APP_VERSION " pronto na aba Midia!");
}

static int is_allowed_payload_url(const char *url) {
  static const char *const prefixes[] = {
    "https://github.com/",
    "https://objects.githubusercontent.com/",
    "https://release-assets.githubusercontent.com/",
    "https://raw.githubusercontent.com/",
    NULL,
  };
  if (!url) return 0;
  for (int i = 0; prefixes[i]; i++) {
    size_t len = strlen(prefixes[i]);
    if (strncasecmp(url, prefixes[i], len) == 0) {
      return 1;
    }
  }
  return 0;
}

static int extract_json_string(const char *json, const char *key, char *out, size_t out_sz) {
  if (!json || !key || !out || out_sz < 2) return -1;
  out[0] = '\0';

  char pattern[96];
  snprintf(pattern, sizeof(pattern), "\"%s\"", key);
  const char *p = json;

  while ((p = strstr(p, pattern)) != NULL) {
    p += strlen(pattern);
    while (*p && isspace((unsigned char)*p)) p++;
    if (*p != ':') continue;
    p++;
    while (*p && isspace((unsigned char)*p)) p++;
    if (*p != '"') return -1;
    p++;

    size_t idx = 0;
    while (*p && *p != '"') {
      char c = *p++;
      if (c == '\\' && *p) {
        char esc = *p++;
        if (esc == 'n') c = '\n';
        else if (esc == 'r') c = '\r';
        else if (esc == 't') c = '\t';
        else c = esc;
      }
      if (idx + 1 >= out_sz) return -1;
      out[idx++] = c;
    }
    if (*p != '"') return -1;
    out[idx] = '\0';
    return 0;
  }
  return -1;
}

static void sanitize_payload_filename(const char *requested_name, const char *url, char *out,
                                      size_t out_sz) {
  const char *raw = requested_name && requested_name[0] ? requested_name : NULL;
  if (!raw && url) {
    const char *slash = strrchr(url, '/');
    raw = slash && slash[1] ? slash + 1 : "payload.elf";
  }
  if (!raw) raw = "payload.elf";

  const char *slash = strrchr(raw, '/');
  if (slash) raw = slash + 1;
  const char *bslash = strrchr(raw, '\\');
  if (bslash) raw = bslash + 1;

  char clean[96];
  size_t len = 0;
  for (const char *p = raw; *p && *p != '?' && *p != '#' && len < sizeof(clean) - 8; p++) {
    unsigned char ch = (unsigned char)*p;
    if (isalnum(ch) || ch == '-' || ch == '_' || ch == '.') {
      clean[len++] = (char)ch;
    } else {
      clean[len++] = '-';
    }
  }
  clean[len] = '\0';

  while (clean[0] == '.') {
    memmove(clean, clean + 1, strlen(clean));
  }
  if (!clean[0]) {
    snprintf(clean, sizeof(clean), "payload.elf");
  }

  size_t clen = strlen(clean);
  int has_ext = (clen >= 4 && (strcasecmp(clean + clen - 4, ".elf") == 0 ||
                               strcasecmp(clean + clen - 4, ".bin") == 0));
  if (!has_ext) {
    snprintf(out, out_sz, "%s.elf", clean);
  } else {
    snprintf(out, out_sz, "%s", clean);
  }
}

static int has_elf_extension(const char *filename) {
  size_t len = strlen(filename);
  return len >= 4 && strcasecmp(filename + len - 4, ".elf") == 0;
}

static int is_valid_elf_magic(const uint8_t *data, size_t len) {
  return len >= 64 && data[0] == 0x7f && data[1] == 'E' && data[2] == 'L' && data[3] == 'F';
}

static int send_to_elfldr(const uint8_t *data, size_t len) {
  int sock = socket(AF_INET, SOCK_STREAM, 0);
  if (sock < 0) return -1;

  struct timeval tv = {15, 0};
  setsockopt(sock, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
  setsockopt(sock, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));

  struct sockaddr_in addr;
  memset(&addr, 0, sizeof(addr));
  addr.sin_family = AF_INET;
  addr.sin_port = htons(ELFLDR_PORT);
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);

  if (connect(sock, (struct sockaddr *)&addr, sizeof(addr)) != 0) {
    close(sock);
    return -1;
  }

  size_t offset = 0;
  while (offset < len) {
#ifdef MSG_NOSIGNAL
    int flags = MSG_NOSIGNAL;
#else
    int flags = 0;
#endif
    ssize_t sent = send(sock, data + offset, len - offset, flags);
    if (sent < 0) {
      if (errno == EINTR) continue;
      close(sock);
      return -1;
    }
    if (sent == 0) {
      close(sock);
      return -1;
    }
    offset += (size_t)sent;
  }

  close(sock);
  return 0;
}

static enum MHD_Result send_buffer_response(struct MHD_Connection *conn, unsigned int status,
                                            const char *content_type, const char *cache_control,
                                            const void *data, size_t len, int copy) {
  struct MHD_Response *resp = MHD_create_response_from_buffer(
      len, (void *)data, copy ? MHD_RESPMEM_MUST_COPY : MHD_RESPMEM_MUST_FREE);
  if (!resp) {
    if (!copy) free((void *)data);
    return MHD_NO;
  }

  MHD_add_response_header(resp, "Content-Type",
                          content_type && content_type[0] ? content_type : "application/octet-stream");
  if (cache_control && cache_control[0]) {
    MHD_add_response_header(resp, "Cache-Control", cache_control);
  }
  MHD_add_response_header(resp, "X-PS5-Payload-Hub", APP_VERSION);

  enum MHD_Result ret = MHD_queue_response(conn, status, resp);
  MHD_destroy_response(resp);
  return ret;
}

static enum MHD_Result send_json_response(struct MHD_Connection *conn, unsigned int status,
                                          const char *json) {
  return send_buffer_response(conn, status, "application/json; charset=utf-8", "no-store", json,
                              strlen(json), 1);
}

static enum MHD_Result handle_local_action(struct MHD_Connection *conn, const char *body,
                                           int execute_mode) {
  char url[1536];
  char expected_sha[128];
  char req_name[128];

  if (extract_json_string(body, "url", url, sizeof(url)) != 0 || !is_allowed_payload_url(url)) {
    return send_json_response(conn, 400, "{\"ok\":false,\"error\":\"URL de payload invalida.\"}");
  }

  if (extract_json_string(body, "sha256", expected_sha, sizeof(expected_sha)) != 0) {
    expected_sha[0] = '\0';
  }
  if (extract_json_string(body, "name", req_name, sizeof(req_name)) != 0) {
    req_name[0] = '\0';
  }

  char filename[128];
  sanitize_payload_filename(req_name, url, filename, sizeof(filename));

  ps5_http_response_t dl;
  if (ps5_http_get(url, "*/*", MAX_PAYLOAD_BYTES, &dl) != 0 || dl.status_code != 200 ||
      !dl.body || dl.body_len == 0) {
    int code = dl.status_code;
    ps5_http_response_free(&dl);
    char err_json[256];
    snprintf(err_json, sizeof(err_json),
             "{\"ok\":false,\"error\":\"Falha ao baixar payload (HTTP %d).\"}", code);
    return send_json_response(conn, 502, err_json);
  }

  char actual_sha[65];
  if (expected_sha[0]) {
    if (!ps5_sha256_matches_hex(dl.body, dl.body_len, expected_sha, actual_sha)) {
      ps5_http_response_free(&dl);
      return send_json_response(
          conn, 422, "{\"ok\":false,\"error\":\"SHA-256 divergente do esperado.\"}");
    }
  } else {
    ps5_sha256_hex(dl.body, dl.body_len, actual_sha);
  }

  if (has_elf_extension(filename) && !is_valid_elf_magic(dl.body, dl.body_len)) {
    ps5_http_response_free(&dl);
    return send_json_response(
        conn, 422, "{\"ok\":false,\"error\":\"Arquivo baixado nao possui cabecalho ELF valido.\"}");
  }

  if (execute_mode) {
    if (send_to_elfldr(dl.body, dl.body_len) != 0) {
      ps5_http_response_free(&dl);
      return send_json_response(
          conn, 502,
          "{\"ok\":false,\"error\":\"Loader local (porta 9021) indisponivel no console.\"}");
    }
    size_t sent_bytes = dl.body_len;
    ps5_http_response_free(&dl);
    notify_ps5("Executando %s no PS5", filename);

    char ok_json[384];
    snprintf(ok_json, sizeof(ok_json),
             "{\"ok\":true,\"action\":\"executed\",\"name\":\"%s\",\"bytes\":%zu,\"sha256\":\"%s\"}",
             filename, sent_bytes, actual_sha);
    return send_json_response(conn, 200, ok_json);
  }

  if (ensure_dir(PLDMGR_DIR) != 0 || ensure_dir(PLDMGR_PAYLOADS_DIR) != 0) {
    ps5_http_response_free(&dl);
    return send_json_response(
        conn, 500, "{\"ok\":false,\"error\":\"Nao foi possivel preparar /data/pldmgr/payloads.\"}");
  }

  char tmp_path[280];
  char final_path[280];
  snprintf(tmp_path, sizeof(tmp_path), "%s/%s.tmp", PLDMGR_PAYLOADS_DIR, filename);
  snprintf(final_path, sizeof(final_path), "%s/%s", PLDMGR_PAYLOADS_DIR, filename);

  if (write_file_atomic_mode(tmp_path, dl.body, dl.body_len, 0644) != 0 ||
      rename(tmp_path, final_path) != 0) {
    unlink(tmp_path);
    ps5_http_response_free(&dl);
    return send_json_response(
        conn, 500, "{\"ok\":false,\"error\":\"Falha ao gravar arquivo no Payload Manager.\"}");
  }

  size_t saved_bytes = dl.body_len;
  ps5_http_response_free(&dl);
  notify_ps5("Salvo no Payload Manager: %s", filename);

  char ok_json[512];
  snprintf(ok_json, sizeof(ok_json),
           "{\"ok\":true,\"action\":\"installed\",\"name\":\"%s\",\"path\":\"%s\",\"bytes\":%zu,\"sha256\":\"%s\"}",
           filename, final_path, saved_bytes, actual_sha);
  return send_json_response(conn, 200, ok_json);
}

static int url_encode_append(query_builder_t *qb, const char *str) {
  static const char hex[] = "0123456789ABCDEF";
  for (const unsigned char *p = (const unsigned char *)str; *p; p++) {
    unsigned char c = *p;
    int unreserved = isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~';
    size_t needed = unreserved ? 1u : 3u;
    if (qb->len + needed + 1 >= qb->cap) {
      size_t next_cap = qb->cap * 2;
      char *nb = realloc(qb->buf, next_cap);
      if (!nb) return -1;
      qb->buf = nb;
      qb->cap = next_cap;
    }
    if (unreserved) {
      qb->buf[qb->len++] = (char)c;
    } else {
      qb->buf[qb->len++] = '%';
      qb->buf[qb->len++] = hex[(c >> 4) & 0x0f];
      qb->buf[qb->len++] = hex[c & 0x0f];
    }
  }
  qb->buf[qb->len] = '\0';
  return 0;
}

static enum MHD_Result append_query_iter(void *cls, enum MHD_ValueKind kind, const char *key,
                                         const char *value) {
  (void)kind;
  query_builder_t *qb = cls;
  if (!key) return MHD_YES;

  if (qb->len + 4 >= qb->cap) {
    char *nb = realloc(qb->buf, qb->cap * 2);
    if (!nb) return MHD_NO;
    qb->buf = nb;
    qb->cap *= 2;
  }

  qb->buf[qb->len++] = qb->first ? '?' : '&';
  qb->buf[qb->len] = '\0';
  qb->first = 0;

  if (url_encode_append(qb, key) != 0) return MHD_NO;
  if (value) {
    if (qb->len + 2 >= qb->cap) {
      char *nb = realloc(qb->buf, qb->cap * 2);
      if (!nb) return MHD_NO;
      qb->buf = nb;
      qb->cap *= 2;
    }
    qb->buf[qb->len++] = '=';
    qb->buf[qb->len] = '\0';
    if (url_encode_append(qb, value) != 0) return MHD_NO;
  }
  return MHD_YES;
}

static enum MHD_Result proxy_upstream_request(struct MHD_Connection *conn, const char *path) {
  query_builder_t qb = {
    .buf = malloc(1024),
    .len = 0,
    .cap = 1024,
    .first = 1,
  };
  if (!qb.buf) return MHD_NO;
  qb.buf[0] = '\0';

  MHD_get_connection_values(conn, MHD_GET_ARGUMENT_KIND, &append_query_iter, &qb);

  size_t full_sz = strlen(UPSTREAM_ORIGIN) + strlen(path) + qb.len + 2;
  char *upstream_url = malloc(full_sz);
  if (!upstream_url) {
    free(qb.buf);
    return MHD_NO;
  }
  snprintf(upstream_url, full_sz, "%s%s%s", UPSTREAM_ORIGIN, path, qb.buf);
  free(qb.buf);

  const char *accept = MHD_lookup_connection_value(conn, MHD_HEADER_KIND, "Accept");
  ps5_http_response_t resp;
  int rc = ps5_http_get(upstream_url, accept, MAX_PROXY_BYTES, &resp);
  free(upstream_url);

  if (rc != 0 || resp.status_code <= 0) {
    ps5_http_response_free(&resp);
    static const char offline_html[] =
        "<!doctype html><html lang='pt-BR'><head><meta charset='utf-8'>"
        "<meta name='viewport' content='width=device-width,initial-scale=1'>"
        "<title>PS5 Payload Hub</title>"
        "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
        "background:#060a14;color:#f1f5f9;font-family:sans-serif;text-align:center;padding:24px}"
        ".card{max-width:440px;padding:28px;border-radius:24px;background:#0c1424;border:1px solid #1e293b}"
        "button{margin-top:16px;padding:12px 24px;border-radius:999px;border:none;background:#0070d1;"
        "color:#fff;font-weight:600;font-size:15px;cursor:pointer}</style></head><body>"
        "<div class='card'><h2>Sem conexao com o catalogo</h2>"
        "<p>Verifique se o PS5 esta conectado a internet e tente novamente.</p>"
        "<button onclick='location.reload()'>Tentar novamente</button></div></body></html>";
    return send_buffer_response(conn, 503, "text/html; charset=utf-8", "no-store", offline_html,
                                sizeof(offline_html) - 1, 1);
  }

  return send_buffer_response(conn, (unsigned int)resp.status_code, resp.content_type,
                              resp.cache_control, resp.body, resp.body_len, 0);
}

static enum MHD_Result on_http_request(void *cls, struct MHD_Connection *conn, const char *url,
                                       const char *method, const char *version,
                                       const char *upload_data, size_t *upload_data_size,
                                       void **con_cls) {
  (void)cls;
  (void)version;

  if (strcmp(method, MHD_HTTP_METHOD_OPTIONS) == 0) {
    return send_buffer_response(conn, 204, "text/plain", "no-store", "", 0, 1);
  }

  if (strcmp(method, MHD_HTTP_METHOD_POST) == 0) {
    post_body_ctx_t *pctx = *con_cls;
    if (!pctx) {
      pctx = calloc(1, sizeof(post_body_ctx_t));
      if (!pctx) return MHD_NO;
      pctx->cap = 1024;
      pctx->body = malloc(pctx->cap);
      if (!pctx->body) {
        free(pctx);
        return MHD_NO;
      }
      pctx->body[0] = '\0';
      *con_cls = pctx;
      return MHD_YES;
    }

    if (*upload_data_size > 0) {
      if (pctx->len + *upload_data_size >= MAX_JSON_BODY) {
        pctx->overflow = 1;
        *upload_data_size = 0;
        return MHD_YES;
      }
      while (pctx->len + *upload_data_size + 1 > pctx->cap) {
        size_t next_cap = pctx->cap * 2;
        char *nb = realloc(pctx->body, next_cap);
        if (!nb) return MHD_NO;
        pctx->body = nb;
        pctx->cap = next_cap;
      }
      memcpy(pctx->body + pctx->len, upload_data, *upload_data_size);
      pctx->len += *upload_data_size;
      pctx->body[pctx->len] = '\0';
      *upload_data_size = 0;
      return MHD_YES;
    }

    if (pctx->overflow) {
      return send_json_response(conn, 413, "{\"ok\":false,\"error\":\"Corpo muito grande.\"}");
    }

    if (strcmp(url, "/api/local/execute") == 0) {
      return handle_local_action(conn, pctx->body, 1);
    }
    if (strcmp(url, "/api/local/install") == 0) {
      return handle_local_action(conn, pctx->body, 0);
    }
    return send_json_response(conn, 404, "{\"ok\":false,\"error\":\"Rota local desconhecida.\"}");
  }

  if (strcmp(method, MHD_HTTP_METHOD_GET) != 0 && strcmp(method, MHD_HTTP_METHOD_HEAD) != 0) {
    return send_json_response(conn, 405, "{\"ok\":false,\"error\":\"Metodo nao permitido.\"}");
  }

  if (strcmp(url, "/api/local/status") == 0) {
    char status_json[256];
    snprintf(status_json, sizeof(status_json),
             "{\"ok\":true,\"mode\":\"ps5-console\",\"version\":\"%s\",\"elfldrPort\":%d,\"storageDir\":\"%s\"}",
             APP_VERSION, ELFLDR_PORT, PLDMGR_PAYLOADS_DIR);
    return send_json_response(conn, 200, status_json);
  }

  return proxy_upstream_request(conn, url);
}

static void on_http_completed(void *cls, struct MHD_Connection *conn, void **con_cls,
                              enum MHD_RequestTerminationCode toe) {
  (void)cls;
  (void)conn;
  (void)toe;
  post_body_ctx_t *pctx = *con_cls;
  if (!pctx) return;
  free(pctx->body);
  free(pctx);
  *con_cls = NULL;
}

static int run_local_server(uint16_t port) {
  struct sockaddr_in server_addr;
  struct sockaddr_in client_addr;
  socklen_t addr_len;
  int srvfd = socket(AF_INET, SOCK_STREAM, 0);
  if (srvfd < 0) {
    perror("socket");
    return -1;
  }

  int reuse = 1;
  setsockopt(srvfd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));

  memset(&server_addr, 0, sizeof(server_addr));
  server_addr.sin_family = AF_INET;
  server_addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  server_addr.sin_port = htons(port);

  if (bind(srvfd, (struct sockaddr *)&server_addr, sizeof(server_addr)) != 0) {
    perror("bind");
    close(srvfd);
    return -1;
  }

  if (listen(srvfd, 16) != 0) {
    perror("listen");
    close(srvfd);
    return -1;
  }

  struct MHD_Daemon *httpd = MHD_start_daemon(
      MHD_USE_THREAD_PER_CONNECTION | MHD_USE_ITC | MHD_USE_NO_LISTEN_SOCKET |
          MHD_USE_INTERNAL_POLLING_THREAD,
      0, NULL, NULL, &on_http_request, NULL, MHD_OPTION_NOTIFY_COMPLETED, &on_http_completed, NULL,
      MHD_OPTION_END);

  if (!httpd) {
    perror("MHD_start_daemon");
    close(srvfd);
    return -1;
  }

  for (;;) {
    addr_len = sizeof(client_addr);
    int connfd = accept(srvfd, (struct sockaddr *)&client_addr, &addr_len);
    if (connfd < 0) {
      if (errno == EINTR) continue;
      break;
    }
    if (MHD_add_connection(httpd, connfd, (struct sockaddr *)&client_addr, addr_len) != MHD_YES) {
      close(connfd);
    }
  }

  MHD_stop_daemon(httpd);
  close(srvfd);
  return 0;
}

int main(void) {
  signal(SIGPIPE, SIG_IGN);
  signal(SIGCHLD, SIG_IGN);
  syscall(SYS_thr_set_name, -1, "ps5hub.elf");

  pid_t old_pid;
  while ((old_pid = find_existing_pid("ps5hub.elf")) > 0) {
    kill(old_pid, SIGKILL);
    sleep(1);
  }

  kernel_set_ucred_authid(-1, 0x4801000000000013L);
  install_or_update_shortcut();

  if (ps5_http_global_init() != 0) {
    notify_ps5("PS5 Payload Hub: falha ao iniciar rede HTTPS");
    return -1;
  }

  run_local_server(HUB_LOCAL_PORT);
  ps5_http_global_fini();
  return 0;
}
