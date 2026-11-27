export type Category =
  | "tools"
  | "game_patches"
  | "loaders"
  | "servers"
  | "homebrew"
  | "other";

export type AssetKind = "elf" | "bin" | "patch" | "archive" | "other";

const SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;

/**
 * Extracts a canonical lowercase `owner/repo` slug from a GitHub URL or shorthand.
 */
export function extractGitHubSlug(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let pathPart = trimmed;
  if (/^https?:\/\//i.test(trimmed) || /^github\.com\//i.test(trimmed)) {
    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const url = new URL(normalizedUrl);
      if (url.hostname.toLowerCase() !== "github.com") return null;
      pathPart = url.pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  } else if (trimmed.includes("://")) {
    return null;
  }

  const parts = pathPart.split("/").filter(Boolean);
  if (parts.length < 2) return null;

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  if (!owner || !repo || owner === "." || owner === ".." || repo === "." || repo === "..") {
    return null;
  }
  if (!SEGMENT_RE.test(owner) || !SEGMENT_RE.test(repo)) {
    return null;
  }

  return `${owner.toLowerCase()}/${repo.toLowerCase()}`;
}

const CURATED_CATEGORY_OVERRIDES: Readonly<Record<string, Category>> = {
  // Patches de Jogos
  "hsgod/ps5-fpsunlocker-gta6": "game_patches",
  "illusionyy/ps-patch-system": "game_patches",
  "gasb07/neoenabler": "game_patches",
  "notmaj0r/cheatrunner": "game_patches",
  "bestpig/backpork": "game_patches",

  // Loaders & HEN / Jailbreak daemons
  "ps5-payload-dev/elfldr": "loaders",
  "itsplk/ps5-webkit-autoloader": "loaders",
  "ps5-linux/ps5-linux-loader": "loaders",
  "etahen/etahen": "loaders",
  "aydencharles/onionhen": "loaders",
  "echostretch/kstuff-lite": "loaders",
  "itsplk/ps5-lapy-jb-daemon": "loaders",

  // Servidores & Daemons de rede/telemetria/debug
  "ps5-payload-dev/ftpsrv": "servers",
  "john-tornblom/ps5-payload-ftpsrv": "servers",
  "drakmor/ftpsrv": "servers",
  "ps5-payload-dev/shsrv": "servers",
  "john-tornblom/ps5-payload-shsrv": "servers",
  "ps5-payload-dev/websrv": "servers",
  "ps5-payload-dev/klogsrv": "servers",
  "seregonwar/zftpd": "servers",
  "drakmor/nanodns": "servers",
  "pharaoh2k/ps5debug-ng": "servers",
  "marice/ps5-exporter": "servers",

  // Homebrew (apps e gestores de console)
  "itsplk/ps5-payload-manager": "homebrew",
  "itsplk/ps5-pkg-manager": "homebrew",
  "zizc3/liveshell": "homebrew",

  // Ferramentas & Utilitários
  "owendswang/ps5-web-file-manager": "tools",
  "itsblurf/bfpilot": "tools",
  "phantomptr/ps5upload": "tools",
  "quer3q/ps5-dump-forge": "tools",
  "echostretch/ps5-app-dumper": "tools",
  "drakmor/shadowmountplus": "tools",
  "gasb07/ps4mount": "tools",
  "heni0xyz/ps5save": "tools",
  "kerrdec97/ps5-date-time-sync": "tools",
  "ghost1372/welcomehubactivator": "tools",
  "john-tornblom/ps5-payload-sdk": "tools",
  "itsplk/ps5-payloads-mirror": "tools",
};

/**
 * Returns an authoritative curated category for known repositories when available.
 */
export function resolveCuratedCategory(rawSlug?: string | null): Category | undefined {
  if (!rawSlug) return undefined;
  const canonical = extractGitHubSlug(rawSlug) ?? rawSlug.trim().toLowerCase();
  return CURATED_CATEGORY_OVERRIDES[canonical];
}

/**
 * Maps arbitrary category strings from manifests/topics into the official Hub taxonomy.
 */
export function normalizeCategory(raw?: string | null): Category {
  if (!raw) return "other";
  const value = raw.trim().toLowerCase();

  if (/\b(patch|patches|patching|cheat|cheats|trainer|60fps|fps|fpsunlocker|unlocker|backport)\b/.test(value)) {
    return "game_patches";
  }

  if (
    /\b(file[\s_-]*manager|save\s*backup|save\s*manager|dumper|dump\s*forge|auto-?mounter|mounter|ps4mount|shadowmount|backup|transfer|ps5upload|date[\s_-]*time[\s_-]*sync|welcomehub|sdk|toolchain|toolkit)\b/.test(
      value,
    )
  ) {
    return "tools";
  }

  if (
    /\b(loader|elfldr|autoloader|bootloader|kstuff|payload-loader|jb-daemon)\b|\bhen\b|\bhenenabler\b|\bsystem\s*&\s*jailbreak\b|\bjailbreak\s*daemon\b/.test(
      value,
    )
  ) {
    return "loaders";
  }

  if (
    /\b(ftpsrv|shsrv|websrv|klogsrv|zftpd|nanodns|dns\s*proxy|prometheus\s*exporter|exporter|debugger|ssh|telnet|rpc)\b|\b(ftp|http|web|shell|socket|dns|wire-protocol)\s*server\b|\bnetworking\s*&\s*servers\b|\bserver\b(?!.*\bntp\s+servers?\b)/.test(
      value,
    )
  ) {
    return "servers";
  }

  if (/\b(homebrew|emu|emulator|port|store|payload-manager|pkg-manager|package\s*manager|liveshell)\b/.test(value)) {
    return "homebrew";
  }

  if (/\b(tool|tools|util|utils|utility|utilities|debug|dump|shell|network)\b/.test(value)) {
    return "tools";
  }

  return "other";
}

/**
 * Trims, deduplicates, and sorts firmware tags; falls back to `["Todos"]`.
 */
export function normalizeFirmwares(items: readonly string[]): string[] {
  const unique = new Set<string>();
  for (const item of items) {
    const clean = item.trim();
    if (clean) unique.add(clean);
  }
  if (unique.size === 0) return ["Todos"];
  return [...unique].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/**
 * Classifies a release asset filename by extension.
 */
export function classifyAssetKind(filename: string): AssetKind {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".elf")) return "elf";
  if (lower.endsWith(".bin")) return "bin";
  if (/\.(json|patch|ips|bps|xml)$/.test(lower)) return "patch";
  if (/\.(zip|tar\.gz|tgz|tar|7z|rar)$/.test(lower)) return "archive";
  return "other";
}

const ASSET_KIND_PRIORITY: Record<AssetKind, number> = {
  elf: 0,
  bin: 1,
  patch: 2,
  archive: 3,
  other: 4,
};

const EXPLICIT_PS5_RE = /(?:^|[-_.])ps5(?:[-_.]|$)/i;
const EXPLICIT_PS4_RE = /(?:^|[-_.])ps4(?:[-_.]|$)/i;
const INSTALLER_WRAPPER_RE = /(?:^|[-_.])install(?:[-_.]|$)/i;

function getPlatformPriority(name: string): number {
  const base = name.replace(/\.(elf|bin|zip|tar\.gz)$/i, "");
  if (EXPLICIT_PS5_RE.test(base)) return 0;
  if (EXPLICIT_PS4_RE.test(base)) return 2;
  return 1;
}

/**
 * Selects the best primary release asset for PS5 users (prefers .elf/.bin, explicit ps5 over ps4,
 * direct payloads over installer wrappers, and assets with SHA-256).
 */
export function selectPrimaryAsset<
  T extends { kind: AssetKind; sha256?: string; sizeBytes: number; name: string },
>(assets: readonly T[]): T | undefined {
  if (assets.length === 0) return undefined;
  return [...assets].sort((a, b) => {
    const kindDiff = ASSET_KIND_PRIORITY[a.kind] - ASSET_KIND_PRIORITY[b.kind];
    if (kindDiff !== 0) return kindDiff;

    const platformDiff = getPlatformPriority(a.name) - getPlatformPriority(b.name);
    if (platformDiff !== 0) return platformDiff;

    const installerDiff =
      (INSTALLER_WRAPPER_RE.test(a.name) ? 1 : 0) -
      (INSTALLER_WRAPPER_RE.test(b.name) ? 1 : 0);
    if (installerDiff !== 0) return installerDiff;

    const shaDiff = (b.sha256 ? 1 : 0) - (a.sha256 ? 1 : 0);
    if (shaDiff !== 0) return shaDiff;

    return a.name.localeCompare(b.name);
  })[0];
}
