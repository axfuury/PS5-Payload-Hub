import { describe, expect, it } from "vitest";
import {
  executePayloadOnConsole,
  fetchConsoleBridgeStatus,
  isExecutablePayloadAsset,
  isPs5ConsoleLocation,
  savePayloadToManager,
} from "../ps5-console-bridge";

describe("PS5 console local bridge client", () => {
  it("detects console origin strictly on loopback port 9077", () => {
    expect(isPs5ConsoleLocation({ hostname: "127.0.0.1", port: "9077" })).toBe(true);
    expect(isPs5ConsoleLocation({ hostname: "localhost", port: "9077" })).toBe(true);
    expect(isPs5ConsoleLocation({ hostname: "ps-5-payload-hub.vercel.app", port: "" })).toBe(
      false,
    );
    expect(isPs5ConsoleLocation({ hostname: "localhost", port: "3001" })).toBe(false);
  });

  it("identifies executable ELF/BIN payload assets cleanly", () => {
    expect(isExecutablePayloadAsset("ps5upload-12.6.42.elf", "elf")).toBe(true);
    expect(isExecutablePayloadAsset("payload.bin", "bin")).toBe(true);
    expect(isExecutablePayloadAsset("neo-manager.elf.sha256", "other")).toBe(false);
    expect(isExecutablePayloadAsset("source.zip", "archive")).toBe(false);
  });

  it("reads /api/local/status safely and falls back inactive on errors", async () => {
    const active = await fetchConsoleBridgeStatus(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          mode: "ps5-console",
          version: "1.2.0",
          elfldrPort: 9021,
          storageDir: "/data/pldmgr/payloads",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    expect(active.active).toBe(true);
    expect(active.version).toBe("1.2.0");

    const inactive = await fetchConsoleBridgeStatus(async () => new Response(null, { status: 404 }));
    expect(inactive.active).toBe(false);
  });

  it("executes and saves payloads via same-origin local endpoints and surfaces friendly errors", async () => {
    const execOk = await executePayloadOnConsole(
      {
        url: "https://github.com/ps5-payload-dev/ftpsrv/releases/download/v0.11/ftpsrv.elf",
        sha256: "a".repeat(64),
        name: "ftpsrv.elf",
      },
      async (input, init) => {
        expect(input).toBe("/api/local/execute");
        expect(init?.method).toBe("POST");
        return new Response(
          JSON.stringify({ ok: true, action: "executed", name: "ftpsrv.elf", bytes: 65536 }),
          { status: 200 },
        );
      },
    );
    expect(execOk.name).toBe("ftpsrv.elf");
    expect(execOk.bytes).toBe(65536);

    await expect(
      savePayloadToManager(
        {
          url: "https://github.com/ps5-payload-dev/ftpsrv/releases/download/v0.11/ftpsrv.elf",
          name: "ftpsrv.elf",
        },
        async () =>
          new Response(JSON.stringify({ ok: false, error: "SHA-256 divergente do esperado." }), {
            status: 422,
          }),
      ),
    ).rejects.toThrow("SHA-256 divergente do esperado.");
  });
});
