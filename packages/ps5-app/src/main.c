/*
 * PS5 Payload Hub — Media Tab App Installer Payload
 *
 * Installs or updates the PSHB00001 Media shortcut pointing to the live
 * PS5 Payload Hub web interface and notifies the console screen cleanly.
 */

#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#include <ps5/kernel.h>

#ifndef TITLE_ID
#define TITLE_ID "PSHB00001"
#endif

#ifndef APP_VERSION
#define APP_VERSION "1.1.0"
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

static int ensure_dir(const char *path) {
  if (mkdir(path, 0755) != 0 && errno != EEXIST) {
    perror("mkdir");
    return -1;
  }
  return 0;
}

static int install_file(const char *path, const uint8_t *data, size_t size) {
  int fd = open(path, O_WRONLY | O_CREAT | O_TRUNC, 0644);
  if (fd < 0) {
    perror("open");
    return -1;
  }

  size_t offset = 0;
  while (offset < size) {
    ssize_t written = write(fd, data + offset, size - offset);
    if (written < 0) {
      if (errno == EINTR) continue;
      perror("write");
      close(fd);
      return -1;
    }
    if (written == 0) {
      close(fd);
      return -1;
    }
    offset += (size_t)written;
  }

  if (close(fd) != 0) {
    perror("close");
    return -1;
  }

  return 0;
}

static int install_app(const char *title_id, const char *dir) {
  int (*install_title_dir)(const char *, const char *, void *) = 0;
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
    return install_title_dir(title_id, dir, 0);
  }

  return sceAppInstUtilAppInstallAll(0);
}

int main(void) {
  int err;
  int user_init = sceUserServiceInitialize(0);

  kernel_set_ucred_authid(-1, 0x4801000000000013L);

  if ((err = sceAppInstUtilInitialize())) {
    printf("sceAppInstUtilInitialize: error 0x%08X\n", err);
    notify_ps5("PS5 Payload Hub: erro ao iniciar instalador (0x%08X)", err);
    if (user_init == 0) sceUserServiceTerminate();
    return -1;
  }

  /* Clear any prior registration (e.g. if previously registered outside Media) */
  sceAppInstUtilAppUnInstall(TITLE_ID);

  if (ensure_dir("/user/app/" TITLE_ID) != 0 ||
      ensure_dir("/user/app/" TITLE_ID "/sce_sys") != 0) {
    notify_ps5("PS5 Payload Hub: falha ao criar diretorio em /user/app/");
    sceAppInstUtilTerminate();
    if (user_init == 0) sceUserServiceTerminate();
    return -1;
  }

  if (install_file("/user/app/" TITLE_ID "/sce_sys/param.json", param_json, param_json_size) != 0 ||
      install_file("/user/app/" TITLE_ID "/sce_sys/icon0.png", icon0_png, icon0_png_size) != 0) {
    notify_ps5("PS5 Payload Hub: falha ao gravar param.json/icon0.png");
    sceAppInstUtilTerminate();
    if (user_init == 0) sceUserServiceTerminate();
    return -1;
  }

  err = install_app(TITLE_ID, "/user/app/");
  sceAppInstUtilTerminate();
  if (user_init == 0) sceUserServiceTerminate();

  if (err != 0 && (uint32_t)err != 0x80990002u) {
    printf("install_app: error 0x%08X\n", err);
    notify_ps5("PS5 Payload Hub: erro na instalacao (0x%08X)", err);
    return -1;
  }

  notify_ps5("PS5 Payload Hub v" APP_VERSION " instalado na aba Midia!");
  return 0;
}
