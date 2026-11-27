import { describe, expect, it } from "vitest";
import {
  parseGoogleTranslateGtxJson,
  translateTextsBatch,
} from "../lib/translate";

describe("stateless description translation", () => {
  it("reconstructs multi-segment GTX JSON responses cleanly", () => {
    const raw = [
      [
        ["Servidor FTP ", "FTP server ", null, null, 1],
        ["para consoles PS5.", "for PS5 consoles.", null, null, 1],
      ],
      null,
      "en",
    ];

    expect(parseGoogleTranslateGtxJson(raw)).toBe("Servidor FTP para consoles PS5.");
    expect(parseGoogleTranslateGtxJson(null)).toBeNull();
    expect(parseGoogleTranslateGtxJson({})).toBeNull();
  });

  it("translates batch items without altering blank entries and falls back safely on errors", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("FTP")) {
        return new Response(JSON.stringify([[["Servidor FTP para PS5", "FTP server for PS5"]]]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("FAIL")) {
        return new Response("Too Many Requests", { status: 429 });
      }
      return new Response("Bad Request", { status: 400 });
    };

    const result = await translateTextsBatch({
      targetLang: "pt",
      items: [
        { key: "k1", text: "FTP server for PS5" },
        { key: "k2", text: "FAIL payload description" },
        { key: "k3", text: "   " },
      ],
      fetchFn: mockFetch,
    });

    expect(result.partial).toBe(true);
    expect(result.translations).toEqual([
      { key: "k1", translatedText: "Servidor FTP para PS5", translated: true },
      { key: "k2", translatedText: "FAIL payload description", translated: false },
      { key: "k3", translatedText: "   ", translated: false },
    ]);
  });

  it("uses official v2 batch API when apiKey is provided and falls back if unavailable", async () => {
    const calls: string[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push(url);
      if (url.includes("translation.googleapis.com/language/translate/v2")) {
        expect(init?.method).toBe("POST");
        return new Response(
          JSON.stringify({
            data: {
              translations: [
                { translatedText: "Gerenciador de payloads para PS5" },
                { translatedText: "Depurador em modo usuário" },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(null, { status: 500 });
    };

    const result = await translateTextsBatch({
      targetLang: "pt",
      items: [
        { key: "a", text: "PS5 payload manager" },
        { key: "b", text: "Userland debugger" },
      ],
      apiKey: "test-key",
      fetchFn: mockFetch,
    });

    expect(calls[0]).toContain("translation.googleapis.com/language/translate/v2");
    expect(result.partial).toBe(false);
    expect(result.translations).toEqual([
      { key: "a", translatedText: "Gerenciador de payloads para PS5", translated: true },
      { key: "b", translatedText: "Depurador em modo usuário", translated: true },
    ]);
  });
});
