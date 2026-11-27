PS5_HOST ?= ps5
PS5_PORT ?= 9021

ifdef PS5_PAYLOAD_SDK
    include $(PS5_PAYLOAD_SDK)/toolchain/prospero.mk
else
    $(error PS5_PAYLOAD_SDK is undefined)
endif

TITLE_ID := PSHB00001
BIN      := ps5-payload-hub.elf
SRCS     := src/main.c
ASSETS   := assets/param.json assets/icon0.png

CFLAGS   := -Os -Wall -Werror -ffunction-sections -fdata-sections -DTITLE_ID=\"$(TITLE_ID)\"
LDADD    := -lkernel_sys -lSceAppInstUtil -Wl,--gc-sections

.PHONY: all clean install

all: $(BIN)

$(BIN): $(SRCS) $(ASSETS)
	$(CC) $(CFLAGS) -o $@ $(SRCS) $(LDADD)
	$(STRIP) --strip-all $@

clean:
	rm -f $(BIN)

install: $(BIN)
	$(PS5_DEPLOY) -h $(PS5_HOST) -p $(PS5_PORT) $^
