import { computeSlotSlug, type ConsoleInstalledItem } from "./ps5-console-bridge";

const INSTALLED_STORAGE_KEY = "ps5_hub_installed_v1";
const INSTALLED_EVENT = "ps5-hub:installed-change";

const GITHUB_RELEASE_DOWNLOAD_TAG_RE = /github\.com\/[^/]+\/[^/]+\/releases\/download\/([^/]+)\//i;
const GITHUB_SLUG_FROM_URL_RE = /^https?:\/\/github\.com\/([^/]+\/[^/]+)(?:\/|$)/i;

export type InstallTrackingSource = "console" | "manual";

export interface InstalledPayloadRecord {
  versionTag: string;
  assetName?: string;
  sha256?: string;
  installedAt: number;
  source: InstallTrackingSource;
}

export type InstalledPayloadsMap = Record<string, InstalledPayloadRecord>;

export type PayloadInstallStatus =
  | { kind: "not_installed" }
  | { kind: "up_to_date"; installedTag: string; source: InstallTrackingSource }
  | {
      kind: "update_available";
      installedTag: string;
      latestTag: string;
      reason: "tag" | "sha256";
      source: InstallTrackingSource;
    }
  | { kind: "installed_untracked" };

const EMPTY_INSTALLED: InstalledPayloadsMap = {};
let cachedInstalled: InstalledPayloadsMap | null = null;
const installedListeners = new Set<() => void>();

function normalizeSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

function normalizeSha(sha?: string): string | undefined {
  const clean = sha?.trim().toLowerCase();
  return clean ? clean : undefined;
}

function notifyInstalledListeners(): void {
  for (const listener of installedListeners) {
    listener();
  }
}

export function subscribeInstalledPayloads(listener: () => void): () => void {
  installedListeners.add(listener);
  if (typeof window !== "undefined") {
    const onStorage = (event: StorageEvent) => {
      if (event.key === INSTALLED_STORAGE_KEY) {
        cachedInstalled = null;
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      installedListeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    installedListeners.delete(listener);
  };
}

export function getInstalledPayloadsServerSnapshot(): InstalledPayloadsMap {
  return EMPTY_INSTALLED;
}

export function loadInstalledPayloads(): InstalledPayloadsMap {
  if (typeof window === "undefined") {
    return EMPTY_INSTALLED;
  }

  try {
    const raw = window.localStorage.getItem(INSTALLED_STORAGE_KEY);
    if (!raw) return EMPTY_INSTALLED;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return EMPTY_INSTALLED;
    }

    const clean: InstalledPayloadsMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      const slug = normalizeSlug(key);
      if (!slug || !value || typeof value !== "object") continue;

      const entry = value as Record<string, unknown>;
      const versionTag = typeof entry.versionTag === "string" ? entry.versionTag.trim() : "";
      if (!versionTag) continue;

      const source: InstallTrackingSource =
        entry.source === "console" || entry.source === "manual" ? entry.source : "manual";

      clean[slug] = {
        versionTag,
        ...(typeof entry.assetName === "string" && entry.assetName.trim()
          ? { assetName: entry.assetName.trim() }
          : {}),
        ...(typeof entry.sha256 === "string" && normalizeSha(entry.sha256)
          ? { sha256: normalizeSha(entry.sha256) }
          : {}),
        installedAt:
          typeof entry.installedAt === "number" && Number.isFinite(entry.installedAt)
            ? entry.installedAt
            : 0,
        source,
      };
    }
    return clean;
  } catch {
    return EMPTY_INSTALLED;
  }
}

export function getInstalledPayloadsSnapshot(): InstalledPayloadsMap {
  if (typeof window === "undefined") {
    return EMPTY_INSTALLED;
  }
  if (!cachedInstalled) {
    cachedInstalled = loadInstalledPayloads();
  }
  return cachedInstalled;
}

function saveInstalledPayloads(next: InstalledPayloadsMap): void {
  cachedInstalled = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(INSTALLED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota or private-mode restrictions cleanly
    }
    try {
      window.dispatchEvent(new Event(INSTALLED_EVENT));
    } catch {
      // Ignore environments without Event constructor
    }
  }
  notifyInstalledListeners();
}

export function recordInstalledPayload(
  canonicalSlug: string,
  input: {
    versionTag: string;
    assetName?: string;
    sha256?: string;
    installedAt?: number;
    source: InstallTrackingSource;
  },
): InstalledPayloadsMap {
  const slug = normalizeSlug(canonicalSlug);
  const current = getInstalledPayloadsSnapshot();
  const versionTag = input.versionTag.trim();
  if (!slug || !versionTag) return current;

  const sha = normalizeSha(input.sha256);
  const next: InstalledPayloadsMap = {
    ...current,
    [slug]: {
      versionTag,
      ...(input.assetName?.trim() ? { assetName: input.assetName.trim() } : {}),
      ...(sha ? { sha256: sha } : {}),
      installedAt: input.installedAt ?? Date.now(),
      source: input.source,
    },
  };
  saveInstalledPayloads(next);
  return next;
}

export function removeInstalledPayload(canonicalSlug: string): InstalledPayloadsMap {
  const slug = normalizeSlug(canonicalSlug);
  const current = getInstalledPayloadsSnapshot();
  if (!slug || !Object.prototype.hasOwnProperty.call(current, slug)) {
    return current;
  }

  const next = { ...current };
  delete next[slug];
  saveInstalledPayloads(next);
  return next;
}

export function clearInstalledPayloads(): void {
  saveInstalledPayloads(EMPTY_INSTALLED);
}

export function extractVersionTagFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const match = url.trim().match(GITHUB_RELEASE_DOWNLOAD_TAG_RE);
  if (!match?.[1]) return undefined;
  try {
    return decodeURIComponent(match[1]).trim() || undefined;
  } catch {
    return match[1].trim() || undefined;
  }
}

export function findConsoleInstalledItem(
  items: readonly ConsoleInstalledItem[],
  repo: { canonicalSlug: string; name?: string; displayName?: string },
): ConsoleInstalledItem | undefined {
  if (items.length === 0) return undefined;
  const canonical = normalizeSlug(repo.canonicalSlug);

  const bySlug = items.find(
    (item) => item.canonicalSlug && normalizeSlug(item.canonicalSlug) === canonical,
  );
  if (bySlug) return bySlug;

  const byOrigin = items.find((item) => {
    const match = item.originDetail?.trim().match(GITHUB_SLUG_FROM_URL_RE);
    return match?.[1] ? normalizeSlug(match[1]) === canonical : false;
  });
  if (byOrigin) return byOrigin;

  const targetSlot = computeSlotSlug(repo.name || repo.displayName || canonical.split("/")[1] || "");
  return items.find((item) => computeSlotSlug(item.slot) === targetSlot);
}

/**
 * Resolves the installation & update status of a repository by combining
 * live PS5 disk metadata (`consoleItem` / `isConsoleSlotPresent`) with locally tracked history.
 */
export function resolvePayloadInstallStatus(params: {
  canonicalSlug: string;
  latestTag?: string;
  latestAssetSha256?: string;
  record?: InstalledPayloadRecord;
  consoleItem?: ConsoleInstalledItem;
  isConsoleSlotPresent?: boolean;
  consoleSlotsLoaded?: boolean;
}): PayloadInstallStatus {
  const { record, consoleItem, isConsoleSlotPresent = false, consoleSlotsLoaded = false } = params;
  const latestTag = params.latestTag?.trim() || "";
  const latestSha = normalizeSha(params.latestAssetSha256);

  if (consoleItem) {
    const diskTag =
      consoleItem.versionTag?.trim() ||
      extractVersionTagFromUrl(consoleItem.originDetail) ||
      (record?.source === "console" ? record.versionTag.trim() : "");
    const diskSha = normalizeSha(consoleItem.sha256);

    if (diskTag) {
      if (latestTag && diskTag !== latestTag) {
        return {
          kind: "update_available",
          installedTag: diskTag,
          latestTag,
          reason: "tag",
          source: "console",
        };
      }
      if (diskSha && latestSha && diskSha !== latestSha) {
        return {
          kind: "update_available",
          installedTag: diskTag,
          latestTag: latestTag || "nova versão",
          reason: "sha256",
          source: "console",
        };
      }
      return {
        kind: "up_to_date",
        installedTag: diskTag,
        source: "console",
      };
    }

    if (diskSha && latestSha) {
      if (diskSha === latestSha) {
        return {
          kind: "up_to_date",
          installedTag: latestTag || "atual",
          source: "console",
        };
      }
      return {
        kind: "update_available",
        installedTag: "no console",
        latestTag: latestTag || "nova versão",
        reason: "sha256",
        source: "console",
      };
    }

    return { kind: "installed_untracked" };
  }

  if (!record) {
    return isConsoleSlotPresent ? { kind: "installed_untracked" } : { kind: "not_installed" };
  }

  if (consoleSlotsLoaded && record.source === "console" && !isConsoleSlotPresent) {
    return { kind: "not_installed" };
  }

  const installedTag = record.versionTag.trim();
  const installedSha = normalizeSha(record.sha256);

  if (latestTag && installedTag && installedTag !== latestTag) {
    return {
      kind: "update_available",
      installedTag,
      latestTag,
      reason: "tag",
      source: record.source,
    };
  }

  if (installedSha && latestSha && installedSha !== latestSha) {
    return {
      kind: "update_available",
      installedTag: installedTag || "atual",
      latestTag: latestTag || "nova versão",
      reason: "sha256",
      source: record.source,
    };
  }

  return {
    kind: "up_to_date",
    installedTag: installedTag || latestTag || "atual",
    source: record.source,
  };
}
