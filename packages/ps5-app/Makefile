PS5_HOST ?= ps5
PS5_PORT ?= 9021

ifdef PS5_PAYLOAD_SDK
    include $(PS5_PAYLOAD_SDK)/toolchain/prospero.mk
else
    $(error PS5_PAYLOAD_SDK is undefined)
endif

TITLE_ID    := PSHB00001
APP_VERSION := $(shell tr -d '\r\n ' < VERSION)
BIN         := PS5-Payload-Hub-v$(APP_VERSION).elf
SRCS        := src/main.c
ASSETS      := assets/param.json assets/icon0.png VERSION

CFLAGS      := -Os -Wall -Werror -ffunction-sections -fdata-sections -DTITLE_ID=\"$(TITLE_ID)\" -DAPP_VERSION=\"$(APP_VERSION)\"
LDADD       := -lkernel_sys -lSceUserService -lSceIpmi -lSceAppInstUtil -Wl,--gc-sections

.PHONY: all clean install print-bin

all: $(BIN)

$(BIN): $(SRCS) $(ASSETS)
	$(CC) $(CFLAGS) -o $@ $(SRCS) $(LDADD)
	$(STRIP) --strip-all $@

clean:
	rm -f *.elf *.sha256

install: $(BIN)
	$(PS5_DEPLOY) -h $(PS5_HOST) -p $(PS5_PORT) $^

print-bin:
	@echo $(BIN)
