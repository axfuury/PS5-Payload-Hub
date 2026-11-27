#ifndef PS5_HUB_SHA256_H
#define PS5_HUB_SHA256_H

#include <stddef.h>
#include <stdint.h>

void ps5_sha256_hex(const uint8_t *data, size_t len, char out_hex[65]);
int ps5_sha256_file_hex(const char *path, size_t max_bytes, char out_hex[65]);
int ps5_sha256_matches_hex(const uint8_t *data, size_t len, const char *expected_hex,
                           char actual_hex_out[65]);

#endif
