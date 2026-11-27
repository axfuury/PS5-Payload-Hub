import { describe, expect, it } from "vitest";
import {
  classifyAssetKind,
  extractGitHubSlug,
  normalizeCategory,
  normalizeFirmwares,
} from "../lib/normalize";

describe("extractGitHubSlug", () => {
  it("extracts canonical lowercase owner/repo from full URLs and release URLs", () => {
    expect(extractGitHubSlug("https://github.com/ps5-payload-dev/elfldr")).toBe(
      "ps5-payload-dev/elfldr",
    );
    expect(
      extractGitHubSlug("https://github.com/itsPLK/ps5-payload-manager/releases/download/v1.0/x.elf"),
    ).toBe("itsplk/ps5-payload-manager");
    expect(extractGitHubSlug("  john-tornblom/ps5-payload-shsrv  ")).toBe(
      "john-tornblom/ps5-payload-shsrv",
    );
  });

  it("rejects non-GitHub or malformed repository references", () => {
    expect(extractGitHubSlug("https://evil.example.com/a/b")).toBeNull();
    expect(extractGitHubSlug("only-owner")).toBeNull();
    expect(extractGitHubSlug("")).toBeNull();
  });
});

describe("normalizeCategory", () => {
  it("maps varied manifest category strings into official taxonomy", () => {
    expect(normalizeCategory("Game Patches")).toBe("game_patches");
    expect(normalizeCategory("patch")).toBe("game_patches");
    expect(normalizeCategory("ELF Loader")).toBe("loaders");
    expect(normalizeCategory("FTP Server")).toBe("servers");
    expect(normalizeCategory("Tools & Utilities")).toBe("tools");
    expect(normalizeCategory("Homebrew")).toBe("homebrew");
    expect(normalizeCategory("unknown-stuff")).toBe("other");
  });
});

describe("normalizeFirmwares", () => {
  it("deduplicates, trims, and sorts firmware tags cleanly", () => {
    expect(normalizeFirmwares(["4.51", " 4.03 ", "4.51", "5.xx"])).toEqual([
      "4.03",
      "4.51",
      "5.xx",
    ]);
    expect(normalizeFirmwares([])).toEqual(["Todos"]);
  });
});

describe("classifyAssetKind", () => {
  it("classifies PS5 payload asset extensions", () => {
    expect(classifyAssetKind("ftpsrv-ps5.elf")).toBe("elf");
    expect(classifyAssetKind("hen.bin")).toBe("bin");
    expect(classifyAssetKind("bloodborne-60fps.json")).toBe("patch");
    expect(classifyAssetKind("release.zip")).toBe("archive");
    expect(classifyAssetKind("README.txt")).toBe("other");
  });
});
