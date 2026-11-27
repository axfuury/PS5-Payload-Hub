#include "http_client.h"

#include <arpa/inet.h>
#include <netdb.h>
#include <netinet/in.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

extern int sceNetInit(void);
extern int sceNetPoolCreate(const char *name, int size, int flags);
extern int sceNetPoolDestroy(int poolId);

extern int sceSslInit(size_t poolSize);
extern int sceSslTerm(int sslCtxId);

extern int sceHttpInit(int netPoolId, int sslCtxId, size_t poolSize);
extern int sceHttpTerm(int httpCtxId);
extern int sceHttpCreateTemplate(int httpCtxId, const char *userAgent, int httpVer,
                                 int autoProxyConf);
extern int sceHttpDeleteTemplate(int tmplId);
extern int sceHttpSetResponseHeaderMaxSize(int id, size_t headerSize);
extern int sceHttpSetAutoRedirect(int id, int enable);
extern int sceHttpsSetSslCallback(int id, void *callback, void *userArg);
extern int sceHttpSetResolveTimeOut(int id, unsigned int usec);
extern int sceHttpSetConnectTimeOut(int id, unsigned int usec);
extern int sceHttpSetSendTimeOut(int id, unsigned int usec);
extern int sceHttpSetRecvTimeOut(int id, unsigned int usec);
extern int sceHttpCreateConnectionWithURL(int tmplId, const char *url, int enableKeepAlive);
extern int sceHttpDeleteConnection(int connId);
extern int sceHttpCreateRequestWithURL(int connId, int method, const char *url,
                                       uint64_t contentLength);
extern int sceHttpAddRequestHeader(int reqId, const char *name, const char *value,
                                   unsigned int mode);
extern int sceHttpSendRequest(int reqId, const void *postData, size_t size);
extern int sceHttpGetStatusCode(int reqId, int *statusCode);
extern int sceHttpGetAllResponseHeaders(int reqId, char **header, size_t *headerSize);
extern int sceHttpGetResponseContentLength(int reqId, int *contentLengthType,
                                           uint64_t *contentLength);
extern int sceHttpReadData(int reqId, void *data, size_t size);
extern int sceHttpDeleteRequest(int reqId);

#define HTTP_METHOD_GET 0
#define HTTP_TIMEOUT_US (20u * 1000u * 1000u)
#define HTTP_MAX_REDIRECTS 6
#define DNS_CACHE_MAX 16

typedef struct {
  char host[128];
  char ip[64];
} dns_cache_entry_t;

static pthread_mutex_t g_http_mu = PTHREAD_MUTEX_INITIALIZER;
static int g_net_pool = -1;
static int g_ssl_ctx = -1;
static int g_http_ctx = -1;
static int g_tmpl = -1;
static dns_cache_entry_t g_dns_cache[DNS_CACHE_MAX];
static int g_dns_cache_count = 0;

static int http_ssl_cb(void) {
  return 0;
}

static void set_timeouts(int id) {
  sceHttpSetResolveTimeOut(id, HTTP_TIMEOUT_US);
  sceHttpSetConnectTimeOut(id, HTTP_TIMEOUT_US);
  sceHttpSetSendTimeOut(id, HTTP_TIMEOUT_US);
  sceHttpSetRecvTimeOut(id, HTTP_TIMEOUT_US);
}

static size_t dns_skip_name(const uint8_t *buf, size_t len, size_t pos) {
  while (pos < len) {
    uint8_t b = buf[pos];
    if (b == 0) return pos + 1;
    if ((b & 0xC0u) == 0xC0u) return pos + 2;
    pos += 1u + (size_t)b;
  }
  return len;
}

static int build_dns_query(const char *hostname, uint8_t *buf, size_t buf_sz, uint16_t id) {
  if (buf_sz < 18) return -1;
  size_t pos = 0;

  buf[pos++] = (uint8_t)(id >> 8);
  buf[pos++] = (uint8_t)(id & 0xffu);
  buf[pos++] = 0x01;
  buf[pos++] = 0x00;
  buf[pos++] = 0x00;
  buf[pos++] = 0x01;
  buf[pos++] = 0x00;
  buf[pos++] = 0x00;
  buf[pos++] = 0x00;
  buf[pos++] = 0x00;
  buf[pos++] = 0x00;
  buf[pos++] = 0x00;

  const char *p = hostname;
  while (*p) {
    const char *dot = p;
    while (*dot && *dot != '.') dot++;
    size_t label_len = (size_t)(dot - p);
    if (label_len == 0 || label_len > 63 || pos + label_len + 2 >= buf_sz) return -1;
    buf[pos++] = (uint8_t)label_len;
    memcpy(buf + pos, p, label_len);
    pos += label_len;
    p = *dot ? dot + 1 : dot;
  }

  buf[pos++] = 0x00;
  buf[pos++] = 0x00;
  buf[pos++] = 0x01;
  buf[pos++] = 0x00;
  buf[pos++] = 0x01;
  return (int)pos;
}

static int parse_dns_response(const uint8_t *buf, size_t len, uint16_t id, char *ip_out,
                              size_t ip_out_sz) {
  if (len < 12) return -1;
  if ((((uint16_t)buf[0] << 8) | buf[1]) != id) return -1;
  if (!(buf[2] & 0x80u)) return -1;

  uint16_t ancount = (uint16_t)(((uint16_t)buf[6] << 8) | buf[7]);
  if (ancount == 0) return -1;

  size_t pos = 12;
  pos = dns_skip_name(buf, len, pos);
  pos += 4;

  for (uint16_t i = 0; i < ancount && pos < len; i++) {
    pos = dns_skip_name(buf, len, pos);
    if (pos + 10 > len) return -1;
    uint16_t type = (uint16_t)(((uint16_t)buf[pos] << 8) | buf[pos + 1]);
    uint16_t rdlength = (uint16_t)(((uint16_t)buf[pos + 8] << 8) | buf[pos + 9]);
    pos += 10;
    if (type == 1 && rdlength == 4 && pos + 4 <= len) {
      snprintf(ip_out, ip_out_sz, "%u.%u.%u.%u", buf[pos], buf[pos + 1], buf[pos + 2],
               buf[pos + 3]);
      return 0;
    }
    pos += rdlength;
  }
  return -1;
}

static int system_dns_resolve(const char *hostname, char *ip_out, size_t ip_out_sz) {
  struct addrinfo hints;
  struct addrinfo *res = NULL;
  memset(&hints, 0, sizeof(hints));
  hints.ai_family = AF_INET;
  hints.ai_socktype = SOCK_STREAM;

  if (getaddrinfo(hostname, NULL, &hints, &res) != 0 || !res) {
    return -1;
  }

  struct sockaddr_in *addr = (struct sockaddr_in *)res->ai_addr;
  const char *ok = inet_ntop(AF_INET, &addr->sin_addr, ip_out, (socklen_t)ip_out_sz);
  freeaddrinfo(res);
  return ok ? 0 : -1;
}

static int public_dns_resolve(const char *hostname, char *ip_out, size_t ip_out_sz) {
  static const char *const servers[] = {"8.8.8.8", "1.1.1.1", NULL};
  uint16_t qid = (uint16_t)arc4random();
  uint8_t query[512];
  uint8_t resp[4096];
  int qlen = build_dns_query(hostname, query, sizeof(query), qid);
  if (qlen < 0) return -1;

  for (int i = 0; servers[i]; i++) {
    int sock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (sock < 0) continue;

    struct timeval tv = {4, 0};
    setsockopt(sock, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(sock, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    struct sockaddr_in dns_addr;
    memset(&dns_addr, 0, sizeof(dns_addr));
    dns_addr.sin_family = AF_INET;
    dns_addr.sin_port = htons(53);
    dns_addr.sin_addr.s_addr = inet_addr(servers[i]);

    if (connect(sock, (struct sockaddr *)&dns_addr, sizeof(dns_addr)) != 0) {
      close(sock);
      continue;
    }

    if (send(sock, query, (size_t)qlen, 0) != qlen) {
      close(sock);
      continue;
    }

    ssize_t n = recv(sock, resp, sizeof(resp), 0);
    close(sock);
    if (n >= 12 && parse_dns_response(resp, (size_t)n, qid, ip_out, ip_out_sz) == 0) {
      return 0;
    }
  }
  return -1;
}

static int resolve_host_ipv4(const char *hostname, char *ip_out, size_t ip_out_sz) {
  int is_ip = 1;
  for (const char *p = hostname; *p; p++) {
    if (*p != '.' && (*p < '0' || *p > '9')) {
      is_ip = 0;
      break;
    }
  }
  if (is_ip) {
    snprintf(ip_out, ip_out_sz, "%s", hostname);
    return 0;
  }

  for (int i = 0; i < g_dns_cache_count; i++) {
    if (strcmp(g_dns_cache[i].host, hostname) == 0) {
      snprintf(ip_out, ip_out_sz, "%s", g_dns_cache[i].ip);
      return 0;
    }
  }

  if (system_dns_resolve(hostname, ip_out, ip_out_sz) != 0 &&
      public_dns_resolve(hostname, ip_out, ip_out_sz) != 0) {
    return -1;
  }

  if (g_dns_cache_count < DNS_CACHE_MAX) {
    snprintf(g_dns_cache[g_dns_cache_count].host, sizeof(g_dns_cache[0].host), "%s", hostname);
    snprintf(g_dns_cache[g_dns_cache_count].ip, sizeof(g_dns_cache[0].ip), "%s", ip_out);
    g_dns_cache_count++;
  }
  return 0;
}

static const char *build_ip_url(const char *url, char *resolved_url, size_t resolved_sz,
                                char *orig_host, size_t orig_host_sz) {
  orig_host[0] = '\0';
  const char *scheme = strstr(url, "://");
  if (!scheme) return url;

  const char *host_start = scheme + 3;
  const char *host_end = host_start;
  while (*host_end && *host_end != '/' && *host_end != ':' && *host_end != '?') {
    host_end++;
  }

  size_t host_len = (size_t)(host_end - host_start);
  if (host_len == 0 || host_len >= orig_host_sz) return url;

  char hostname[256];
  if (host_len >= sizeof(hostname)) return url;
  memcpy(hostname, host_start, host_len);
  hostname[host_len] = '\0';

  char ip[64];
  if (resolve_host_ipv4(hostname, ip, sizeof(ip)) != 0) {
    return url;
  }

  snprintf(orig_host, orig_host_sz, "%s", hostname);
  size_t scheme_prefix_len = (size_t)(host_start - url);
  snprintf(resolved_url, resolved_sz, "%.*s%s%s", (int)scheme_prefix_len, url, ip, host_end);
  return resolved_url;
}

static void extract_header_value(int req_id, const char *header_name, char *out, size_t out_sz) {
  char *headers = NULL;
  size_t headers_len = 0;
  out[0] = '\0';

  if (sceHttpGetAllResponseHeaders(req_id, &headers, &headers_len) != 0 || !headers) {
    return;
  }

  size_t name_len = strlen(header_name);
  const char *end = headers + headers_len;
  for (const char *line = headers; line < end;) {
    const char *eol = memchr(line, '\n', (size_t)(end - line));
    size_t line_len = eol ? (size_t)(eol - line) : (size_t)(end - line);
    while (line_len && (line[line_len - 1] == '\r' || line[line_len - 1] == ' ')) {
      line_len--;
    }

    if (line_len > name_len + 1 && strncasecmp(line, header_name, name_len) == 0 &&
        line[name_len] == ':') {
      const char *val = line + name_len + 1;
      size_t val_len = line_len - (name_len + 1);
      while (val_len && (*val == ' ' || *val == '\t')) {
        val++;
        val_len--;
      }
      if (val_len > 0) {
        size_t copy_len = val_len < out_sz - 1 ? val_len : out_sz - 1;
        memcpy(out, val, copy_len);
        out[copy_len] = '\0';
        return;
      }
    }

    if (!eol) break;
    line = eol + 1;
  }
}

static void resolve_redirect_url(const char *base_url, const char *location, char *out,
                                 size_t out_sz) {
  if (strncasecmp(location, "http://", 7) == 0 || strncasecmp(location, "https://", 8) == 0) {
    snprintf(out, out_sz, "%s", location);
    return;
  }
  const char *scheme = strstr(base_url, "://");
  if (!scheme) {
    snprintf(out, out_sz, "%s", location);
    return;
  }
  const char *host_end = scheme + 3;
  while (*host_end && *host_end != '/') host_end++;
  size_t origin_len = (size_t)(host_end - base_url);
  if (location[0] == '/') {
    snprintf(out, out_sz, "%.*s%s", (int)origin_len, base_url, location);
  } else {
    snprintf(out, out_sz, "%.*s/%s", (int)origin_len, base_url, location);
  }
}

int ps5_http_global_init(void) {
  pthread_mutex_lock(&g_http_mu);
  if (g_tmpl >= 0) {
    pthread_mutex_unlock(&g_http_mu);
    return 0;
  }

  if (sceNetInit() < 0) goto fail;
  if ((g_net_pool = sceNetPoolCreate("ps5hub_net", 512 * 1024, 0)) < 0) goto fail;
  if ((g_ssl_ctx = sceSslInit(384 * 1024)) < 0) goto fail;
  if ((g_http_ctx = sceHttpInit(g_net_pool, g_ssl_ctx, 256 * 1024)) < 0) goto fail;
  if ((g_tmpl = sceHttpCreateTemplate(g_http_ctx, "PS5-Payload-Hub/1.2", 2, 1)) < 0) goto fail;

  sceHttpSetResponseHeaderMaxSize(g_tmpl, 0x4000);
  sceHttpSetAutoRedirect(g_tmpl, 0);
  set_timeouts(g_tmpl);
  sceHttpsSetSslCallback(g_tmpl, (void *)http_ssl_cb, 0);

  pthread_mutex_unlock(&g_http_mu);
  return 0;

fail:
  if (g_tmpl >= 0) sceHttpDeleteTemplate(g_tmpl);
  if (g_http_ctx >= 0) sceHttpTerm(g_http_ctx);
  if (g_ssl_ctx >= 0) sceSslTerm(g_ssl_ctx);
  if (g_net_pool >= 0) sceNetPoolDestroy(g_net_pool);
  g_tmpl = g_http_ctx = g_ssl_ctx = g_net_pool = -1;
  pthread_mutex_unlock(&g_http_mu);
  return -1;
}

void ps5_http_global_fini(void) {
  pthread_mutex_lock(&g_http_mu);
  if (g_tmpl >= 0) sceHttpDeleteTemplate(g_tmpl);
  if (g_http_ctx >= 0) sceHttpTerm(g_http_ctx);
  if (g_ssl_ctx >= 0) sceSslTerm(g_ssl_ctx);
  if (g_net_pool >= 0) sceNetPoolDestroy(g_net_pool);
  g_tmpl = g_http_ctx = g_ssl_ctx = g_net_pool = -1;
  pthread_mutex_unlock(&g_http_mu);
}

int ps5_http_get(const char *url, const char *accept_header, size_t max_bytes,
                 ps5_http_response_t *out) {
  if (!url || !out || max_bytes == 0) return -1;
  memset(out, 0, sizeof(*out));

  if (g_tmpl < 0 && ps5_http_global_init() != 0) {
    return -1;
  }

  pthread_mutex_lock(&g_http_mu);

  char current_url[2048];
  snprintf(current_url, sizeof(current_url), "%s", url);

  int final_rc = -1;
  for (int hop = 0; hop < HTTP_MAX_REDIRECTS; hop++) {
    int conn_id = -1;
    int req_id = -1;
    int status = 0;
    int opened = 0;

    for (int mode = 0; mode < 2; mode++) {
      char resolved_url[2048];
      char orig_host[256];
      const char *connect_url = current_url;
      orig_host[0] = '\0';

      if (mode == 1) {
        connect_url = build_ip_url(current_url, resolved_url, sizeof(resolved_url), orig_host,
                                   sizeof(orig_host));
        if (!orig_host[0]) break;
      }

      conn_id = sceHttpCreateConnectionWithURL(g_tmpl, connect_url, 0);
      if (conn_id < 0) continue;
      set_timeouts(conn_id);

      req_id = sceHttpCreateRequestWithURL(conn_id, HTTP_METHOD_GET, connect_url, 0);
      if (req_id < 0) {
        sceHttpDeleteConnection(conn_id);
        conn_id = -1;
        continue;
      }
      set_timeouts(req_id);

      if (orig_host[0]) {
        sceHttpAddRequestHeader(req_id, "Host", orig_host, 0);
      }
      sceHttpAddRequestHeader(req_id, "Accept-Encoding", "identity", 0);
      if (accept_header && accept_header[0]) {
        sceHttpAddRequestHeader(req_id, "Accept", accept_header, 0);
      }

      if (sceHttpSendRequest(req_id, NULL, 0) == 0 &&
          sceHttpGetStatusCode(req_id, &status) == 0) {
        opened = 1;
        break;
      }

      sceHttpDeleteRequest(req_id);
      sceHttpDeleteConnection(conn_id);
      req_id = -1;
      conn_id = -1;
    }

    if (!opened) {
      break;
    }

    if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
      char location[2048];
      extract_header_value(req_id, "Location", location, sizeof(location));
      sceHttpDeleteRequest(req_id);
      sceHttpDeleteConnection(conn_id);

      if (!location[0]) {
        out->status_code = status;
        final_rc = 0;
        break;
      }
      char next_url[2048];
      resolve_redirect_url(current_url, location, next_url, sizeof(next_url));
      snprintf(current_url, sizeof(current_url), "%s", next_url);
      continue;
    }

    out->status_code = status;
    extract_header_value(req_id, "Content-Type", out->content_type, sizeof(out->content_type));
    extract_header_value(req_id, "Cache-Control", out->cache_control, sizeof(out->cache_control));

    int cl_type = 1;
    uint64_t cl_val = 0;
    size_t cap = 65536;
    if (sceHttpGetResponseContentLength(req_id, &cl_type, &cl_val) == 0 && cl_type == 0 &&
        cl_val > 0) {
      if (cl_val > max_bytes) {
        sceHttpDeleteRequest(req_id);
        sceHttpDeleteConnection(conn_id);
        break;
      }
      cap = (size_t)cl_val + 1;
    }

    uint8_t *buf = malloc(cap);
    if (!buf) {
      sceHttpDeleteRequest(req_id);
      sceHttpDeleteConnection(conn_id);
      break;
    }

    size_t off = 0;
    int read_ok = 1;
    for (;;) {
      if (off + 32768 > cap) {
        size_t next_cap = cap * 2;
        if (next_cap > max_bytes + 1) next_cap = max_bytes + 1;
        if (next_cap <= off) {
          read_ok = 0;
          break;
        }
        uint8_t *nb = realloc(buf, next_cap);
        if (!nb) {
          read_ok = 0;
          break;
        }
        buf = nb;
        cap = next_cap;
      }

      int n = sceHttpReadData(req_id, buf + off, cap - off);
      if (n < 0) {
        read_ok = 0;
        break;
      }
      if (n == 0) {
        break;
      }
      off += (size_t)n;
      if (off > max_bytes) {
        read_ok = 0;
        break;
      }
    }

    sceHttpDeleteRequest(req_id);
    sceHttpDeleteConnection(conn_id);

    if (!read_ok) {
      free(buf);
      break;
    }

    out->body = buf;
    out->body_len = off;
    final_rc = 0;
    break;
  }

  pthread_mutex_unlock(&g_http_mu);
  return final_rc;
}

void ps5_http_response_free(ps5_http_response_t *resp) {
  if (!resp) return;
  free(resp->body);
  resp->body = NULL;
  resp->body_len = 0;
}
