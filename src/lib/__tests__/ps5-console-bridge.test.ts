import { describe, expect, it } from "vitest";
import {
  computeSlotSlug,
  fetchConsoleBridgeStatus,
  fetchInstalledSlots,
  installPayloadToManager,
  isExecutablePayloadAsset,
  isPs5ConsoleLocation,
} from "../ps5-console-bridge";

describe("PS5 console store bridge client", () => {
  it("detects console origin strictly on loopback port 9077", () => {
    expect(isPs5ConsoleLocation({ hostname: "127.0.0.1", port: "9077" })).toBe(true);
    expect(isPs5ConsoleLocation({ hostname: "localhost", port: "9077" })).toBe(true);
    expect(isPs5ConsoleLocation({ hostname: "ps-5-payload-hub.vercel.app", port: "" })).toBe(
      false,
    );
    expect(isPs5ConsoleLocation({ hostname: "localhost", port: "3001" })).toBe(false);
  });

  it("identifies executable ELF/BIN payload assets and computes deterministic slot slugs", () => {
    expect(isExecutablePayloadAsset("ps5upload-12.6.42.elf", "elf")).toBe(true);
    expect(isExecutablePayloadAsset("payload.bin", "bin")).toBe(true);
    expect(isExecutablePayloadAsset("neo-manager.elf.sha256", "other")).toBe(false);
    expect(isExecutablePayloadAsset("source.zip", "archive")).toBe(false);

    expect(computeSlotSlug("ShadowMountPlus")).toBe("shadowmountplus");
    expect(computeSlotSlug("ps5-dump-forge")).toBe("ps5-dump-forge");
    expect(computeSlotSlug("ps5upload")).toBe("ps5upload");
  });

  it("reads /api/local/status and /api/local/installed safely", async () => {
    const active = await fetchConsoleBridgeStatus(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          mode: "ps5-console",
          version: "1.3.0",
          storageDir: "/data/pldmgr/payloads/local",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    expect(active.active).toBe(true);
    expect(active.version).toBe("1.3.0");

    const slots = await fetchInstalledSlots(async () =>
      new Response(JSON.stringify({ ok: true, slots: ["ftpsrv", "ps5upload"] }), { status: 200 }),
    );
    expect(slots).toEqual(["ftpsrv", "ps5upload"]);

    const inactive = await fetchConsoleBridgeStatus(async () => new Response(null, { status: 404 }));
    expect(inactive.active).toBe(false);
  });

  it("installs payloads into Payload Manager slot format and surfaces validation errors", async () => {
    const ok = await installPayloadToManager(
      {
        url: "https://github.com/ps5-payload-dev/ftpsrv/releases/download/v0.11/ftpsrv.elf",
        sha256: "a".repeat(64),
        name: "ftpsrv.elf",
        slotName: "ftpsrv",
      },
      async (input, init) => {
        expect(input).toBe("/api/local/install");
        expect(init?.method).toBe("POST");
        return new Response(
          JSON.stringify({
            ok: true,
            action: "installed",
            slotSlug: "ftpsrv",
            slotKey: "local/ftpsrv",
            name: "ftpsrv.elf",
            bytes: 65536,
          }),
          { status: 200 },
        );
      },
    );
    expect(ok.slotSlug).toBe("ftpsrv");
    expect(ok.name).toBe("ftpsrv.elf");

    await expect(
      installPayloadToManager(
        {
          url: "https://github.com/ps5-payload-dev/ftpsrv/releases/download/v0.11/ftpsrv.elf",
          name: "ftpsrv.elf",
          slotName: "ftpsrv",
        },
        async () =>
          new Response(JSON.stringify({ ok: false, error: "SHA-256 divergente do esperado." }), {
            status: 422,
          }),
      ),
    ).rejects.toThrow("SHA-256 divergente do esperado.");
  });
});
