/*
 * PS5 Payload Hub — Local Console Store Daemon (127.0.0.1:9077)
 *
 * - Installs/updates the PSHB00001 Media shortcut pointing to http://127.0.0.1:9077/
 * - Reverse-proxies GET/HEAD requests to https://ps-5-payload-hub.vercel.app
 * - Downloads payloads over HTTPS, verifies SHA-256 + ELF magic, and atomically
 *   installs them as native slots inside /data/pldmgr/payloads/local/<slug>/
 *   so they appear directly in PS5 Payload Manager's main payload menu.
 */

#include <arpa/inet.h>
#include <ctype.h>
#include <dirent.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <microhttpd.h>
#include <netinet/in.h>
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
#define APP_VERSION "1.4.0"
#endif

#define HUB_LOCAL_PORT 9077
#define UPSTREAM_ORIGIN "https://ps-5-payload-hub.vercel.app"
#define PLDMGR_DIR "/data/pldmgr"
#define PLDMGR_PAYLOADS_DIR "/data/pldmgr/payloads"
#define PLDMGR_LOCAL_DIR "/data/pldmgr/payloads/local"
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
    for (uint8_t *ptr = buf; ptr + 464 <= buf + buf_size;) {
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

static int remove_tree_recursive(const char *path) {
  struct stat st;
  if (lstat(path, &st) != 0) {
    return errno == ENOENT ? 0 : -1;
  }
  if (!S_ISDIR(st.st_mode)) {
    return unlink(path);
  }

  DIR *d = opendir(path);
  if (!d) return -1;

  int rc = 0;
  struct dirent *ent;
  while ((ent = readdir(d)) != NULL) {
    if (strcmp(ent->d_name, ".") == 0 || strcmp(ent->d_name, "..") == 0) continue;
    char child[1024];
    if (snprintf(child, sizeof(child), "%s/%s", path, ent->d_name) >= (int)sizeof(child) ||
        remove_tree_recursive(child) != 0) {
      rc = -1;
      break;
    }
  }
  if (closedir(d) != 0) rc = -1;
  return rc != 0 ? rc : rmdir(path);
}

static int write_file_mode(const char *path, const uint8_t *data, size_t size, mode_t mode) {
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

  if (fsync(fd) != 0 && errno != EINVAL && errno != ENOTSUP) {
    close(fd);
    unlink(path);
    return -1;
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
      write_file_mode(param_path, param_json, param_json_size, 0644) != 0 ||
      write_file_mode(icon_path, icon0_png, icon0_png_size, 0644) != 0) {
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

static void json_escape_str(const char *src, char *dst, size_t dst_sz) {
  size_t out = 0;
  if (!src) src = "";
  for (size_t i = 0; src[i] && out + 7 < dst_sz; i++) {
    unsigned char c = (unsigned char)src[i];
    if (c == '"' || c == '\\') {
      dst[out++] = '\\';
      dst[out++] = (char)c;
    } else if (c == '\n') {
      dst[out++] = '\\';
      dst[out++] = 'n';
    } else if (c == '\r') {
      dst[out++] = '\\';
      dst[out++] = 'r';
    } else if (c == '\t') {
      dst[out++] = '\\';
      dst[out++] = 't';
    } else if (c < 0x20u) {
      int n = snprintf(dst + out, dst_sz - out, "\\u%04x", c);
      if (n > 0) out += (size_t)n;
    } else {
      dst[out++] = (char)c;
    }
  }
  dst[out] = '\0';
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

/* Matches ps5-payload-manager slot_slug/slot_local_key directory naming */
static void compute_slot_slug(const char *slot_name, const char *filename, char *out_slug,
                              size_t out_sz) {
  char work[128];
  const char *source = (slot_name && slot_name[0]) ? slot_name : filename;
  snprintf(work, sizeof(work), "%s", source ? source : "payload");

  char *dot = strrchr(work, '.');
  if (dot && (strcasecmp(dot, ".elf") == 0 || strcasecmp(dot, ".bin") == 0)) {
    *dot = '\0';
  }

  if (!slot_name || !slot_name[0]) {
    size_t wlen = strlen(work);
    for (size_t i = 0; i < wlen; i++) {
      char sep = work[i];
      if (sep == '_' || sep == '-' || sep == '.' || sep == ' ') {
        size_t next = i + 1;
        if (next < wlen && (work[next] == 'v' || work[next] == 'V')) next++;
        if (next < wlen && isdigit((unsigned char)work[next])) {
          work[i] = '\0';
          break;
        }
      }
    }

    wlen = strlen(work);
    if (wlen >= 4) {
      char sep = work[wlen - 4];
      if ((sep == '-' || sep == '_' || sep == '.' || sep == ' ') &&
          tolower((unsigned char)work[wlen - 3]) == 'p' &&
          tolower((unsigned char)work[wlen - 2]) == 's' &&
          (work[wlen - 1] == '4' || work[wlen - 1] == '5')) {
        work[wlen - 4] = '\0';
      }
    }
  }

  size_t out_idx = 0;
  int last_dash = 1;
  for (size_t i = 0; work[i] != '\0' && out_idx + 1 < out_sz; i++) {
    unsigned char c = (unsigned char)work[i];
    if (isalnum(c)) {
      out_slug[out_idx++] = (char)tolower(c);
      last_dash = 0;
    } else if ((c == '.' || c == '_') && out_idx > 0 && out_slug[out_idx - 1] != '.') {
      out_slug[out_idx++] = (char)c;
      last_dash = 0;
    } else if (!last_dash) {
      out_slug[out_idx++] = '-';
      last_dash = 1;
    }
  }

  while (out_idx > 0 && (out_slug[out_idx - 1] == '-' || out_slug[out_idx - 1] == '.' ||
                         out_slug[out_idx - 1] == '_')) {
    out_idx--;
  }
  out_slug[out_idx] = '\0';

  if (out_idx == 0) {
    snprintf(out_slug, out_sz, "payload");
  }
}

static int has_elf_extension(const char *filename) {
  size_t len = strlen(filename);
  return len >= 4 && strcasecmp(filename + len - 4, ".elf") == 0;
}

static int is_valid_elf_magic(const uint8_t *data, size_t len) {
  return len >= 64 && data[0] == 0x7f && data[1] == 'E' && data[2] == 'L' && data[3] == 'F';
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

static int read_text_file_bounded(const char *path, char *out, size_t out_sz) {
  if (!path || !out || out_sz < 2) return -1;
  out[0] = '\0';

  int fd = open(path, O_RDONLY);
  if (fd < 0) return -1;

  size_t off = 0;
  while (off + 1 < out_sz) {
    ssize_t n = read(fd, out + off, out_sz - 1 - off);
    if (n < 0) {
      if (errno == EINTR) continue;
      close(fd);
      out[0] = '\0';
      return -1;
    }
    if (n == 0) break;
    off += (size_t)n;
  }
  close(fd);
  out[off] = '\0';
  return off > 0 ? 0 : -1;
}

static int has_payload_binary_ext(const char *filename) {
  size_t len = filename ? strlen(filename) : 0;
  return len >= 4 && (strcasecmp(filename + len - 4, ".elf") == 0 ||
                      strcasecmp(filename + len - 4, ".bin") == 0);
}

static int find_slot_binary(const char *slot_dir, char *out_name, size_t out_sz) {
  if (!slot_dir || !out_name || out_sz < 2) return -1;
  out_name[0] = '\0';

  DIR *d = opendir(slot_dir);
  if (!d) return -1;

  struct dirent *ent;
  while ((ent = readdir(d)) != NULL) {
    if (ent->d_name[0] == '.') continue;
    if (!has_payload_binary_ext(ent->d_name)) continue;

    char full_path[1024];
    if (snprintf(full_path, sizeof(full_path), "%s/%s", slot_dir, ent->d_name) >=
        (int)sizeof(full_path)) {
      continue;
    }
    struct stat st;
    if (stat(full_path, &st) == 0 && S_ISREG(st.st_mode)) {
      snprintf(out_name, out_sz, "%s", ent->d_name);
      closedir(d);
      return 0;
    }
  }

  closedir(d);
  return -1;
}

static int qb_append_str(query_builder_t *qb, const char *str) {
  if (!qb || !str) return -1;
  size_t add = strlen(str);
  if (qb->len + add + 1 > qb->cap) {
    size_t next_cap = qb->cap;
    while (next_cap < qb->len + add + 1) {
      if (next_cap >= 262144u) return -1;
      next_cap *= 2u;
    }
    char *nb = realloc(qb->buf, next_cap);
    if (!nb) return -1;
    qb->buf = nb;
    qb->cap = next_cap;
  }
  memcpy(qb->buf + qb->len, str, add);
  qb->len += add;
  qb->buf[qb->len] = '\0';
  return 0;
}

static enum MHD_Result handle_local_installed(struct MHD_Connection *conn) {
  query_builder_t slots_qb = { .buf = malloc(4096), .len = 0, .cap = 4096, .first = 1 };
  query_builder_t items_qb = { .buf = malloc(16384), .len = 0, .cap = 16384, .first = 1 };
  if (!slots_qb.buf || !items_qb.buf) {
    free(slots_qb.buf);
    free(items_qb.buf);
    return send_json_response(conn, 500, "{\"ok\":false,\"slots\":[],\"items\":[]}");
  }
  slots_qb.buf[0] = '\0';
  items_qb.buf[0] = '\0';

  DIR *d = opendir(PLDMGR_LOCAL_DIR);
  if (d) {
    struct dirent *ent;
    while ((ent = readdir(d)) != NULL) {
      if (ent->d_name[0] == '.') continue;
      char dir_path[512];
      if (snprintf(dir_path, sizeof(dir_path), "%s/%s", PLDMGR_LOCAL_DIR, ent->d_name) >=
          (int)sizeof(dir_path)) {
        continue;
      }
      struct stat st;
      if (stat(dir_path, &st) != 0 || !S_ISDIR(st.st_mode)) continue;

      char slot_esc[256];
      json_escape_str(ent->d_name, slot_esc, sizeof(slot_esc));

      if (!slots_qb.first && qb_append_str(&slots_qb, ",") != 0) break;
      if (qb_append_str(&slots_qb, "\"") != 0 ||
          qb_append_str(&slots_qb, slot_esc) != 0 ||
          qb_append_str(&slots_qb, "\"") != 0) {
        break;
      }
      slots_qb.first = 0;

      char hub_path[768];
      char meta_path[768];
      snprintf(hub_path, sizeof(hub_path), "%s/.hub.json", dir_path);
      snprintf(meta_path, sizeof(meta_path), "%s/meta.json", dir_path);

      char hub_raw[4096];
      char meta_raw[4096];
      int has_hub = (read_text_file_bounded(hub_path, hub_raw, sizeof(hub_raw)) == 0);
      int has_meta = (read_text_file_bounded(meta_path, meta_raw, sizeof(meta_raw)) == 0);

      char filename[256] = {0};
      char sha256[80] = {0};
      char version_tag[128] = {0};
      char canonical_slug[192] = {0};
      char origin_detail[1536] = {0};

      if (has_hub) {
        extract_json_string(hub_raw, "filename", filename, sizeof(filename));
        extract_json_string(hub_raw, "sha256", sha256, sizeof(sha256));
        extract_json_string(hub_raw, "versionTag", version_tag, sizeof(version_tag));
        extract_json_string(hub_raw, "canonicalSlug", canonical_slug, sizeof(canonical_slug));
      }
      if (has_meta) {
        if (!filename[0]) {
          extract_json_string(meta_raw, "filename", filename, sizeof(filename));
        }
        extract_json_string(meta_raw, "origin_detail", origin_detail, sizeof(origin_detail));
      }
      if (!filename[0]) {
        find_slot_binary(dir_path, filename, sizeof(filename));
      }
      if (!sha256[0] && filename[0]) {
        char bin_path[1024];
        if (snprintf(bin_path, sizeof(bin_path), "%s/%s", dir_path, filename) <
            (int)sizeof(bin_path)) {
          ps5_sha256_file_hex(bin_path, MAX_PAYLOAD_BYTES, sha256);
        }
      }

      char item_json[6144];
      size_t item_off = 0;
      item_off += (size_t)snprintf(item_json + item_off, sizeof(item_json) - item_off,
                                   "{\"slot\":\"%s\"", slot_esc);

      if (filename[0] && item_off + 300 < sizeof(item_json)) {
        char fn_esc[512];
        json_escape_str(filename, fn_esc, sizeof(fn_esc));
        item_off += (size_t)snprintf(item_json + item_off, sizeof(item_json) - item_off,
                                     ",\"filename\":\"%s\"", fn_esc);
      }
      if (sha256[0] && item_off + 128 < sizeof(item_json)) {
        char sha_esc[128];
        json_escape_str(sha256, sha_esc, sizeof(sha_esc));
        item_off += (size_t)snprintf(item_json + item_off, sizeof(item_json) - item_off,
                                     ",\"sha256\":\"%s\"", sha_esc);
      }
      if (version_tag[0] && item_off + 200 < sizeof(item_json)) {
        char tag_esc[256];
        json_escape_str(version_tag, tag_esc, sizeof(tag_esc));
        item_off += (size_t)snprintf(item_json + item_off, sizeof(item_json) - item_off,
                                     ",\"versionTag\":\"%s\"", tag_esc);
      }
      if (canonical_slug[0] && item_off + 260 < sizeof(item_json)) {
        char slug_esc[384];
        json_escape_str(canonical_slug, slug_esc, sizeof(slug_esc));
        item_off += (size_t)snprintf(item_json + item_off, sizeof(item_json) - item_off,
                                     ",\"canonicalSlug\":\"%s\"", slug_esc);
      }
      if (origin_detail[0] && item_off + 1600 < sizeof(item_json)) {
        char od_esc[2048];
        json_escape_str(origin_detail, od_esc, sizeof(od_esc));
        item_off += (size_t)snprintf(item_json + item_off, sizeof(item_json) - item_off,
                                     ",\"originDetail\":\"%s\"", od_esc);
      }
      snprintf(item_json + item_off, sizeof(item_json) - item_off, "}");

      if (!items_qb.first && qb_append_str(&items_qb, ",") != 0) break;
      if (qb_append_str(&items_qb, item_json) != 0) break;
      items_qb.first = 0;
    }
    closedir(d);
  }

  size_t total_sz = slots_qb.len + items_qb.len + 64u;
  char *out_buf = malloc(total_sz);
  if (!out_buf) {
    free(slots_qb.buf);
    free(items_qb.buf);
    return send_json_response(conn, 500, "{\"ok\":false,\"slots\":[],\"items\":[]}");
  }

  snprintf(out_buf, total_sz, "{\"ok\":true,\"slots\":[%s],\"items\":[%s]}", slots_qb.buf,
           items_qb.buf);
  free(slots_qb.buf);
  free(items_qb.buf);
  return send_buffer_response(conn, 200, "application/json; charset=utf-8", "no-store", out_buf,
                              strlen(out_buf), 0);
}

static enum MHD_Result handle_local_install(struct MHD_Connection *conn, const char *body) {
  char url[1536];
  char expected_sha[128];
  char req_name[128];
  char slot_name[128];
  char version_tag[128];
  char canonical_slug[192];

  if (extract_json_string(body, "url", url, sizeof(url)) != 0 || !is_allowed_payload_url(url)) {
    return send_json_response(conn, 400, "{\"ok\":false,\"error\":\"URL de payload invalida.\"}");
  }

  if (extract_json_string(body, "sha256", expected_sha, sizeof(expected_sha)) != 0) {
    expected_sha[0] = '\0';
  }
  if (extract_json_string(body, "name", req_name, sizeof(req_name)) != 0) {
    req_name[0] = '\0';
  }
  if (extract_json_string(body, "slotName", slot_name, sizeof(slot_name)) != 0) {
    slot_name[0] = '\0';
  }
  if (extract_json_string(body, "versionTag", version_tag, sizeof(version_tag)) != 0) {
    version_tag[0] = '\0';
  }
  if (extract_json_string(body, "canonicalSlug", canonical_slug, sizeof(canonical_slug)) != 0) {
    canonical_slug[0] = '\0';
  }

  char filename[128];
  sanitize_payload_filename(req_name, url, filename, sizeof(filename));

  char slot_slug[96];
  compute_slot_slug(slot_name, filename, slot_slug, sizeof(slot_slug));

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

  if (ensure_dir(PLDMGR_DIR) != 0 || ensure_dir(PLDMGR_PAYLOADS_DIR) != 0 ||
      ensure_dir(PLDMGR_LOCAL_DIR) != 0) {
    ps5_http_response_free(&dl);
    return send_json_response(
        conn, 500,
        "{\"ok\":false,\"error\":\"Nao foi possivel preparar /data/pldmgr/payloads/local.\"}");
  }

  char stage_dir[640];
  char backup_dir[640];
  char target_dir[640];
  snprintf(stage_dir, sizeof(stage_dir), "%s/.staging-%s", PLDMGR_LOCAL_DIR, slot_slug);
  snprintf(backup_dir, sizeof(backup_dir), "%s/.backup-%s", PLDMGR_LOCAL_DIR, slot_slug);
  snprintf(target_dir, sizeof(target_dir), "%s/%s", PLDMGR_LOCAL_DIR, slot_slug);

  remove_tree_recursive(stage_dir);
  remove_tree_recursive(backup_dir);
  if (ensure_dir(stage_dir) != 0) {
    ps5_http_response_free(&dl);
    return send_json_response(
        conn, 500, "{\"ok\":false,\"error\":\"Falha ao criar diretorio temporario do slot.\"}");
  }

  char stage_payload[768];
  char stage_meta[768];
  char stage_hub[768];
  snprintf(stage_payload, sizeof(stage_payload), "%s/%s", stage_dir, filename);
  snprintf(stage_meta, sizeof(stage_meta), "%s/meta.json", stage_dir);
  snprintf(stage_hub, sizeof(stage_hub), "%s/.hub.json", stage_dir);

  time_t now = time(NULL);
  struct tm utc;
  char iso_now[40] = "2026-01-01T00:00:00Z";
  if (gmtime_r(&now, &utc)) {
    strftime(iso_now, sizeof(iso_now), "%Y-%m-%dT%H:%M:%SZ", &utc);
  }

  char fn_esc[256];
  char url_esc[1536];
  char tag_esc[256];
  char slug_esc[384];
  json_escape_str(filename, fn_esc, sizeof(fn_esc));
  json_escape_str(url, url_esc, sizeof(url_esc));
  json_escape_str(version_tag, tag_esc, sizeof(tag_esc));
  json_escape_str(canonical_slug, slug_esc, sizeof(slug_esc));

  char meta_json[2048];
  snprintf(meta_json, sizeof(meta_json),
           "{\n"
           "  \"schema\": 2,\n"
           "  \"kind\": \"local\",\n"
           "  \"filename\": \"%s\",\n"
           "  \"installed_at\": \"%s\",\n"
           "  \"origin\": \"ps5_payload_hub\",\n"
           "  \"origin_detail\": \"%s\"\n"
           "}\n",
           fn_esc, iso_now, url_esc);

  char hub_json[2048];
  snprintf(hub_json, sizeof(hub_json),
           "{\n"
           "  \"schema\": 1,\n"
           "  \"canonicalSlug\": \"%s\",\n"
           "  \"versionTag\": \"%s\",\n"
           "  \"filename\": \"%s\",\n"
           "  \"sha256\": \"%s\"\n"
           "}\n",
           slug_esc, tag_esc, fn_esc, actual_sha);

  if (write_file_mode(stage_payload, dl.body, dl.body_len, 0644) != 0 ||
      write_file_mode(stage_meta, (const uint8_t *)meta_json, strlen(meta_json), 0644) != 0 ||
      write_file_mode(stage_hub, (const uint8_t *)hub_json, strlen(hub_json), 0644) != 0) {
    remove_tree_recursive(stage_dir);
    ps5_http_response_free(&dl);
    return send_json_response(
        conn, 500, "{\"ok\":false,\"error\":\"Falha ao gravar slot do Payload Manager.\"}");
  }

  struct stat st;
  int had_target = (lstat(target_dir, &st) == 0);
  if (had_target && rename(target_dir, backup_dir) != 0) {
    remove_tree_recursive(stage_dir);
    ps5_http_response_free(&dl);
    return send_json_response(
        conn, 500, "{\"ok\":false,\"error\":\"Falha ao atualizar slot existente.\"}");
  }

  if (rename(stage_dir, target_dir) != 0) {
    if (had_target) rename(backup_dir, target_dir);
    remove_tree_recursive(stage_dir);
    ps5_http_response_free(&dl);
    return send_json_response(
        conn, 500, "{\"ok\":false,\"error\":\"Falha ao publicar slot no Payload Manager.\"}");
  }

  if (had_target) {
    remove_tree_recursive(backup_dir);
  }

  size_t saved_bytes = dl.body_len;
  ps5_http_response_free(&dl);

  char final_path[768];
  snprintf(final_path, sizeof(final_path), "%s/%s", target_dir, filename);
  notify_ps5("Instalado no Payload Manager: %s", filename);

  char ok_json[1536];
  snprintf(ok_json, sizeof(ok_json),
           "{\"ok\":true,\"action\":\"installed\",\"slotSlug\":\"%s\",\"slotKey\":\"local/%s\","
           "\"name\":\"%s\",\"path\":\"%s\",\"bytes\":%zu,\"sha256\":\"%s\"}",
           slot_slug, slot_slug, fn_esc, final_path, saved_bytes, actual_sha);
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

    if (strcmp(url, "/api/local/install") == 0) {
      return handle_local_install(conn, pctx->body);
    }
    return send_json_response(conn, 404, "{\"ok\":false,\"error\":\"Rota local desconhecida.\"}");
  }

  if (strcmp(method, MHD_HTTP_METHOD_GET) != 0 && strcmp(method, MHD_HTTP_METHOD_HEAD) != 0) {
    return send_json_response(conn, 405, "{\"ok\":false,\"error\":\"Metodo nao permitido.\"}");
  }

  if (strcmp(url, "/api/local/status") == 0) {
    char status_json[256];
    snprintf(status_json, sizeof(status_json),
             "{\"ok\":true,\"mode\":\"ps5-console\",\"version\":\"%s\",\"storageDir\":\"%s\"}",
             APP_VERSION, PLDMGR_LOCAL_DIR);
    return send_json_response(conn, 200, status_json);
  }

  if (strcmp(url, "/api/local/installed") == 0) {
    return handle_local_installed(conn);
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
