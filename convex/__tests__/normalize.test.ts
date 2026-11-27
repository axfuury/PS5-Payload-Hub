import { describe, expect, it } from "vitest";
import {
  classifyAssetKind,
  extractGitHubSlug,
  normalizeCategory,
  normalizeFirmwares,
  resolveCuratedCategory,
  selectPrimaryAsset,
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
    expect(normalizeCategory("Networking & Servers")).toBe("servers");
    expect(normalizeCategory("Tools & Utilities")).toBe("tools");
    expect(normalizeCategory("Utilities & Tools")).toBe("tools");
    expect(normalizeCategory("Homebrew")).toBe("homebrew");
    expect(normalizeCategory("System & Jailbreak")).toBe("loaders");
    expect(normalizeCategory("unknown-stuff")).toBe("other");
  });

  it("avoids false positives on file managers, backup mounters, exporters, and NTP utilities", () => {
    expect(
      normalizeCategory("ps5-web-file-manager A file manager for PS5 with a web UI."),
    ).toBe("tools");
    expect(
      normalizeCategory("file-manager homebrew payload ps5 web-ui BFpilot Lightweight PS5 file manager"),
    ).toBe("tools");
    expect(
      normalizeCategory(
        "homebrew ps5 ps5upload Send games, apps and homebrew to a jailbroken PS5, and manage the console",
      ),
    ).toBe("tools");
    expect(
      normalizeCategory("homebrew ps5 ps5-dump-forge A toolkit for working with PS5 game dumps."),
    ).toBe("tools");
    expect(
      normalizeCategory(
        "ShadowMountPlus Automated background auto-mounter payload for jailbroken PS5 consoles. Detects, mounts, and installs game backups",
      ),
    ).toBe("tools");
    expect(
      normalizeCategory(
        "homebrew ps5 ps5-jailbreak PS5Save USB save backup utility for jailbroken PS5",
      ),
    ).toBe("tools");
    expect(
      normalizeCategory(
        "ps5-date-time-sync Standalone PS5 payload that automatically restores the system date and time using public NTP servers.",
      ),
    ).toBe("tools");
    expect(
      normalizeCategory(
        "ps5-exporter Prometheus exporter payload for a jailbroken PS5: ShadowMountPlus game state on /metrics",
      ),
    ).toBe("servers");
    expect(
      normalizeCategory(
        "ps5-fpsunlocker-gta6 Unlock FPS on Grand Theft Auto VI for jailbroken PS5",
      ),
    ).toBe("game_patches");
  });

  it("resolves curated category overrides by canonical slug", () => {
    expect(resolveCuratedCategory("HSgod/ps5-fpsunlocker-gta6")).toBe("game_patches");
    expect(resolveCuratedCategory("owendswang/ps5-web-file-manager")).toBe("tools");
    expect(resolveCuratedCategory("marice/ps5-exporter")).toBe("servers");
    expect(resolveCuratedCategory("itsplk/ps5-payload-manager")).toBe("homebrew");
    expect(resolveCuratedCategory("unknown/custom-repo")).toBeUndefined();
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

describe("selectPrimaryAsset", () => {
  it("prefers ps5 ELF binaries over ps4 ELF binaries and installer wrappers", () => {
    const picked = selectPrimaryAsset([
      { name: "ftpsrv-ps4.elf", kind: "elf", sizeBytes: 100 },
      { name: "ftpsrv-ps5-install.elf", kind: "elf", sizeBytes: 120 },
      { name: "ftpsrv-ps5.elf", kind: "elf", sizeBytes: 95 },
    ]);
    expect(picked?.name).toBe("ftpsrv-ps5.elf");

    const ps4mountPicked = selectPrimaryAsset([
      { name: "ps4mount.elf", kind: "elf", sizeBytes: 100 },
      { name: "source.zip", kind: "archive", sizeBytes: 200 },
    ]);
    expect(ps4mountPicked?.name).toBe("ps4mount.elf");
  });
});
