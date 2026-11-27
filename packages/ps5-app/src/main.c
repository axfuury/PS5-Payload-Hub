/*
 * PS5 Payload Hub — Home Screen App Installer Payload
 *
 * Installs or updates the PSHB00001 Home Screen tile pointing to the live
 * PS5 Payload Hub web interface and notifies the console screen cleanly.
 */

#include <errno.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>

#include <ps5/kernel.h>

#ifndef TITLE_ID
#define TITLE_ID "PSHB00001"
#endif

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

int sceKernelSendNotificationRequest(int device, notify_request_t *req, size_t size, int unused);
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

static int ensure_dir(const char *path) {
  if (mkdir(path, 0755) != 0 && errno != EEXIST) {
    perror("mkdir");
    return -1;
  }
  return 0;
}

static int install_file(const char *path, const uint8_t *data, size_t size) {
  FILE *f = fopen(path, "wb");
  if (!f) {
    perror("fopen");
    return -1;
  }

  if (size > 0 && fwrite(data, 1, size, f) != size) {
    perror("fwrite");
    fclose(f);
    return -1;
  }

  fclose(f);
  return 0;
}

static int install_app(const char *title_id, const char *dir) {
  int (*sceAppInstUtilAppInstallTitleDir)(const char *, const char *, void *) = 0;
  const char *nid = "Wudg3Xe3heE";
  uint32_t handle = 0;

  if (!kernel_dynlib_handle(-1, "libSceAppInstUtil.sprx", &handle)) {
    sceAppInstUtilAppInstallTitleDir = (void *)kernel_dynlib_resolve(-1, handle, nid);
  }

  if (sceAppInstUtilAppInstallTitleDir) {
    return sceAppInstUtilAppInstallTitleDir(title_id, dir, 0);
  }

  return sceAppInstUtilAppInstallAll(0);
}

int main(void) {
  int err;

  kernel_set_ucred_authid(-1, 0x4801000000000013L);

  if ((err = sceAppInstUtilInitialize())) {
    printf("sceAppInstUtilInitialize: error 0x%08X\n", err);
    notify_ps5("PS5 Payload Hub: erro ao iniciar instalador (0x%08X)", err);
    return -1;
  }

  sceAppInstUtilAppUnInstall(TITLE_ID);

  if (ensure_dir("/user/app/" TITLE_ID) != 0 ||
      ensure_dir("/user/app/" TITLE_ID "/sce_sys") != 0) {
    notify_ps5("PS5 Payload Hub: falha ao criar diretório em /user/app/");
    sceAppInstUtilTerminate();
    return -1;
  }

  if (install_file("/user/app/" TITLE_ID "/sce_sys/param.json", param_json, param_json_size) != 0 ||
      install_file("/user/app/" TITLE_ID "/sce_sys/icon0.png", icon0_png, icon0_png_size) != 0) {
    notify_ps5("PS5 Payload Hub: falha ao gravar arquivos do atalho");
    sceAppInstUtilTerminate();
    return -1;
  }

  if ((err = install_app(TITLE_ID, "/user/app/"))) {
    printf("install_app: error 0x%08X\n", err);
    notify_ps5("PS5 Payload Hub: erro na instalação (0x%08X)", err);
    sceAppInstUtilTerminate();
    return -1;
  }

  sceAppInstUtilTerminate();
  notify_ps5("PS5 Payload Hub instalado na Home!");
  return 0;
}
