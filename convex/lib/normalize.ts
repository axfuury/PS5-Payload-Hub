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

/**
 * Maps arbitrary category strings from manifests/topics into the official Hub taxonomy.
 */
export function normalizeCategory(raw?: string | null): Category {
  if (!raw) return "other";
  const value = raw.trim().toLowerCase();
  if (/patch|cheat|60fps|fps|game/.test(value)) return "game_patches";
  if (/loader|elfldr|hen|payload-loader|jb|jailbreak/.test(value)) return "loaders";
  if (/server|ftp|ssh|telnet|rpc|http|daemon/.test(value)) return "servers";
  if (/homebrew|emu|port|store|manager/.test(value)) return "homebrew";
  if (/tool|util|debug|dump|shell|network/.test(value)) return "tools";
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
