import { beforeEach, describe, expect, it } from "vitest";
import {
  clearInstalledPayloads,
  extractVersionTagFromUrl,
  findConsoleInstalledItem,
  getInstalledPayloadsSnapshot,
  recordInstalledPayload,
  removeInstalledPayload,
  resolvePayloadInstallStatus,
} from "../installed-payloads";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => [...store.keys()][index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

describe("installed-payloads store & update detection", () => {
  beforeEach(() => {
    const mockStorage = createMemoryStorage();
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: mockStorage,
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => true,
      },
      configurable: true,
      writable: true,
    });
    clearInstalledPayloads();
  });

  it("persists, updates, and removes installed payload records cleanly", () => {
    recordInstalledPayload("PhantomPtr/PS5Upload", {
      versionTag: "v12.6.42",
      assetName: "ps5upload-12.6.42.elf",
      sha256: "A".repeat(64),
      source: "console",
    });

    const snap = getInstalledPayloadsSnapshot();
    expect(snap["phantomptr/ps5upload"]).toMatchObject({
      versionTag: "v12.6.42",
      assetName: "ps5upload-12.6.42.elf",
      sha256: "a".repeat(64),
      source: "console",
    });

    removeInstalledPayload("phantomptr/ps5upload");
    expect(getInstalledPayloadsSnapshot()["phantomptr/ps5upload"]).toBeUndefined();
  });

  it("detects up_to_date vs update_available by tag and by SHA-256 (nightly)", () => {
    const upToDate = resolvePayloadInstallStatus({
      canonicalSlug: "phantomptr/ps5upload",
      latestTag: "v12.6.43",
      latestAssetSha256: "b".repeat(64),
      record: {
        versionTag: "v12.6.43",
        sha256: "b".repeat(64),
        installedAt: 1000,
        source: "console",
      },
    });
    expect(upToDate).toEqual({
      kind: "up_to_date",
      installedTag: "v12.6.43",
      source: "console",
    });

    const tagUpdate = resolvePayloadInstallStatus({
      canonicalSlug: "phantomptr/ps5upload",
      latestTag: "v12.6.43",
      latestAssetSha256: "b".repeat(64),
      record: {
        versionTag: "v12.6.42",
        sha256: "a".repeat(64),
        installedAt: 1000,
        source: "console",
      },
    });
    expect(tagUpdate).toEqual({
      kind: "update_available",
      installedTag: "v12.6.42",
      latestTag: "v12.6.43",
      reason: "tag",
      source: "console",
    });

    const nightlyShaUpdate = resolvePayloadInstallStatus({
      canonicalSlug: "aydencharles/onionhen",
      latestTag: "nightly",
      latestAssetSha256: "d".repeat(64),
      record: {
        versionTag: "nightly",
        sha256: "c".repeat(64),
        installedAt: 1000,
        source: "manual",
      },
    });
    expect(nightlyShaUpdate).toEqual({
      kind: "update_available",
      installedTag: "nightly",
      latestTag: "nightly",
      reason: "sha256",
      source: "manual",
    });
  });

  it("handles untracked console slots and detects deleted console slots on disk", () => {
    const untracked = resolvePayloadInstallStatus({
      canonicalSlug: "drakmor/shadowmountplus",
      latestTag: "1.7beta12",
      isConsoleSlotPresent: true,
      consoleSlotsLoaded: true,
    });
    expect(untracked).toEqual({ kind: "installed_untracked" });

    const deletedOnConsole = resolvePayloadInstallStatus({
      canonicalSlug: "drakmor/shadowmountplus",
      latestTag: "1.7beta12",
      isConsoleSlotPresent: false,
      consoleSlotsLoaded: true,
      record: {
        versionTag: "1.7beta11",
        installedAt: 1000,
        source: "console",
      },
    });
    expect(deletedOnConsole).toEqual({ kind: "not_installed" });

    const manualSurvivesOutsideConsole = resolvePayloadInstallStatus({
      canonicalSlug: "drakmor/shadowmountplus",
      latestTag: "1.7beta12",
      isConsoleSlotPresent: false,
      consoleSlotsLoaded: false,
      record: {
        versionTag: "1.7beta11",
        installedAt: 1000,
        source: "manual",
      },
    });
    expect(manualSurvivesOutsideConsole).toMatchObject({
      kind: "update_available",
      installedTag: "1.7beta11",
      latestTag: "1.7beta12",
    });
  });

  it("detects installed version and updates directly from PS5 disk metadata without localStorage", () => {
    expect(
      extractVersionTagFromUrl(
        "https://github.com/phantomptr/ps5upload/releases/download/v12.6.42/ps5upload-12.6.42.elf",
      ),
    ).toBe("v12.6.42");

    const matched = findConsoleInstalledItem(
      [
        {
          slot: "ps5upload",
          filename: "ps5upload-12.6.42.elf",
          sha256: "a".repeat(64),
          originDetail:
            "https://github.com/phantomptr/ps5upload/releases/download/v12.6.42/ps5upload-12.6.42.elf",
        },
      ],
      {
        canonicalSlug: "phantomptr/ps5upload",
        name: "ps5upload",
        displayName: "ps5upload",
      },
    );
    expect(matched?.slot).toBe("ps5upload");

    const diskUpdateFromOrigin = resolvePayloadInstallStatus({
      canonicalSlug: "phantomptr/ps5upload",
      latestTag: "v12.6.43",
      latestAssetSha256: "b".repeat(64),
      consoleItem: matched,
      isConsoleSlotPresent: true,
      consoleSlotsLoaded: true,
    });
    expect(diskUpdateFromOrigin).toEqual({
      kind: "update_available",
      installedTag: "v12.6.42",
      latestTag: "v12.6.43",
      reason: "tag",
      source: "console",
    });

    const ftpExactShaMatch = resolvePayloadInstallStatus({
      canonicalSlug: "ps5-payload-dev/ftpsrv",
      latestTag: "v0.22",
      latestAssetSha256: "c".repeat(64),
      consoleItem: { slot: "ftpsrv", filename: "ftpsrv-ps5.elf", sha256: "c".repeat(64) },
      isConsoleSlotPresent: true,
      consoleSlotsLoaded: true,
    });
    expect(ftpExactShaMatch).toEqual({
      kind: "up_to_date",
      installedTag: "v0.22",
      source: "console",
    });

    const ftpOutdatedSha = resolvePayloadInstallStatus({
      canonicalSlug: "ps5-payload-dev/ftpsrv",
      latestTag: "v0.22",
      latestAssetSha256: "d".repeat(64),
      consoleItem: { slot: "ftpsrv", filename: "ftpsrv-ps5.elf", sha256: "c".repeat(64) },
      isConsoleSlotPresent: true,
      consoleSlotsLoaded: true,
    });
    expect(ftpOutdatedSha).toEqual({
      kind: "update_available",
      installedTag: "no console",
      latestTag: "v0.22",
      reason: "sha256",
      source: "console",
    });

    const ftpNoCatalogSha = resolvePayloadInstallStatus({
      canonicalSlug: "custom/no-sha",
      latestTag: "v1.0",
      consoleItem: { slot: "no-sha", filename: "no-sha.elf", sha256: "f".repeat(64) },
      isConsoleSlotPresent: true,
      consoleSlotsLoaded: true,
    });
    expect(ftpNoCatalogSha).toEqual({ kind: "installed_untracked" });
  });
});
