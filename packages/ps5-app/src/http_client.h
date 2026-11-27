#ifndef PS5_HUB_HTTP_CLIENT_H
#define PS5_HUB_HTTP_CLIENT_H

#include <stddef.h>
#include <stdint.h>

typedef struct {
  int status_code;
  uint8_t *body;
  size_t body_len;
  char content_type[128];
  char cache_control[128];
} ps5_http_response_t;

int ps5_http_global_init(void);
void ps5_http_global_fini(void);
int ps5_http_get(const char *url, const char *accept_header, size_t max_bytes,
                 ps5_http_response_t *out);
void ps5_http_response_free(ps5_http_response_t *resp);

#endif
