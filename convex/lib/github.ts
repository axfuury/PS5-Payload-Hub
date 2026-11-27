import {
  type AssetKind,
  type Category,
  classifyAssetKind,
  extractGitHubSlug,
  normalizeCategory,
  normalizeFirmwares,
  resolveCuratedCategory,
} from "./normalize";

export interface GitHubReleaseAssetInput {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
  sha256?: string;
  kind: AssetKind;
  firmwareHint?: string;
}

export interface GitHubReleaseInput {
  tagName: string;
  title: string;
  notes: string;
  htmlUrl: string;
  publishedAt: number;
  isPrerelease: boolean;
  assets: GitHubReleaseAssetInput[];
}

export interface GitHubSyncedRepoPayload {
  canonicalSlug: string;
  requestedSlug?: string;
  githubRepoId?: number;
  owner: string;
  name: string;
  displayName: string;
  description: string;
  repoUrl: string;
  category: Category;
  stars: number;
  forks: number;
  openIssues: number;
  defaultBranch: string;
  sourceOpen: boolean;
  avatarUrl?: string;
  licenseName?: string;
  firmwares: string[];
  tags: string[];
  etag?: string;
  releases: GitHubReleaseInput[];
}

export type FetchGitHubResult =
  | { status: "ok"; data: GitHubSyncedRepoPayload }
  | { status: "not_modified"; etag?: string }
  | { status: "not_found"; httpStatus: number; message: string }
  | { status: "rate_limited"; httpStatus: number; retryAfterMs?: number; message: string }
  | { status: "error"; httpStatus?: number; message: string };

export interface ManifestRepoEntry {
  canonicalSlug: string;
  displayName?: string;
  description?: string;
  category?: Category;
  firmwares: string[];
  latestTag?: string;
  latestReleaseAt?: number;
  latestAssetName?: string;
  latestAssetUrl?: string;
  latestAssetSha256?: string;
}

const HEX_64_RE = /\b([a-fA-F0-9]{64})\b/g;
const MAX_SIDECAR_BYTES = 10 * 1024;
const MAX_SIDECARS_PER_REPO = 5;

const STANDARD_LOGO_PATHS = [
  "assets/icon0.png",
  "icon0.png",
  "assets/icon.png",
  "icon.png",
  "branding/png/icon-dark-1024.png",
  "branding/png/icon-1024.png",
  "branding/icon-dark.png",
  "branding/icon.png",
  "logo.png",
  "assets/logo.png",
] as const;

const IGNORED_LOGO_HOST_FRAGMENTS = [
  "shields.io",
  "badgen.net",
  "codecov.io",
  "coveralls.io",
  "star-history.com",
  "contrib.rocks",
  "skillicons.dev",
  "komarev.com",
  "ko-fi.com",
  "buymeacoffee.com",
  "patreon.com",
  "opencollective.com",
  "discord.com",
  "discordapp.com",
];

const IGNORED_LOGO_PATH_RE =
  /(screenshot|preview|demo|gameplay|banner|lockup|header|cover|webui|notification|paypal|kofi|badge|donate|\.(mp4|mov|webm|gif)$)/i;

function resolveRepoImageUrl(
  rawSrc: string,
  canonicalSlug: string,
  defaultBranch: string,
): string | undefined {
  const cleaned = rawSrc.trim().replace(/^['"]|['"]$/g, "");
  if (!cleaned || cleaned.startsWith("data:") || cleaned.startsWith("#")) {
    return undefined;
  }

  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      const host = parsed.hostname.toLowerCase();
      if (IGNORED_LOGO_HOST_FRAGMENTS.some((frag) => host.includes(frag))) {
        return undefined;
      }
      if (host === "github.com") {
        const blobMatch = parsed.pathname.match(/^\/([^/]+\/[^/]+)\/(?:blob|raw)\/([^/]+)\/(.+)$/);
        if (blobMatch) {
          return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}`;
        }
      }
      return cleaned;
    } catch {
      return undefined;
    }
  }

  const relativePath = cleaned.replace(/^\.\//, "").replace(/^\/+/, "");
  if (!relativePath) return undefined;
  return `https://raw.githubusercontent.com/${canonicalSlug}/${defaultBranch}/${relativePath}`;
}

/**
 * Extracts a likely project icon/logo URL from the top of a repository README,
 * filtering out badges, donation buttons, banners, and screenshots.
 */
export function extractLogoFromReadme(
  readmeText: string,
  canonicalSlug: string,
  defaultBranch: string,
): string | undefined {
  if (!readmeText) return undefined;
  const topLines = readmeText.split(/\r?\n/).slice(0, 50).join("\n");

  const rawCandidates: string[] = [];
  const darkSourceRe =
    /<source\b[^>]*prefers-color-scheme:\s*dark[^>]*\bsrcset\s*=\s*["']([^"'\s,]+)[^"']*["'][^>]*>/gi;
  const htmlImgRe = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  const mdImgRe = /!\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;

  for (const match of topLines.matchAll(darkSourceRe)) {
    if (match[1]) rawCandidates.push(match[1]);
  }
  for (const match of topLines.matchAll(htmlImgRe)) {
    if (match[1]) rawCandidates.push(match[1]);
  }
  for (const match of topLines.matchAll(mdImgRe)) {
    if (match[1]) rawCandidates.push(match[1]);
  }

  for (const candidate of rawCandidates) {
    if (IGNORED_LOGO_PATH_RE.test(candidate)) continue;
    const resolved = resolveRepoImageUrl(candidate, canonicalSlug, defaultBranch);
    if (!resolved || IGNORED_LOGO_PATH_RE.test(resolved)) continue;
    return resolved;
  }

  return undefined;
}

async function isReachableImageUrl(url: string, fetchImpl: typeof fetch): Promise<boolean> {
  try {
    const res = await fetchImpl(url, {
      method: "HEAD",
      headers: {
        "User-Agent": "PS5-Payload-Hub/1.0",
      },
    });
    if (!res.ok) return false;
    const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
    return contentType === "" || contentType.startsWith("image/");
  } catch {
    return false;
  }
}

/**
 * Resolves the best repository project icon via:
 * 1) standard repo icon paths (`assets/icon0.png`, `logo.png`, etc.),
 * 2) filtered README top logo extraction,
 * 3) GitHub owner avatar fallback.
 */
export async function resolveProjectLogoUrl(params: {
  canonicalSlug: string;
  defaultBranch: string;
  ownerAvatarUrl: string;
  fetchFn?: typeof fetch;
}): Promise<string> {
  const fetchImpl = params.fetchFn ?? globalThis.fetch;
  const baseRaw = `https://raw.githubusercontent.com/${params.canonicalSlug}/${params.defaultBranch}`;

  const standardCandidates = STANDARD_LOGO_PATHS.map((p) => `${baseRaw}/${p}`);
  const standardChecks = await Promise.all(
    standardCandidates.map(async (url) => ({
      url,
      ok: await isReachableImageUrl(url, fetchImpl),
    })),
  );
  const firstStandard = standardChecks.find((check) => check.ok);
  if (firstStandard) {
    return firstStandard.url;
  }

  for (const readmeName of ["README.md", "readme.md"]) {
    try {
      const readmeRes = await fetchImpl(`${baseRaw}/${readmeName}`, {
        headers: {
          "User-Agent": "PS5-Payload-Hub/1.0",
        },
      });
      if (!readmeRes.ok) continue;
      const text = await readmeRes.text();
      const candidate = extractLogoFromReadme(text, params.canonicalSlug, params.defaultBranch);
      if (candidate && (await isReachableImageUrl(candidate, fetchImpl))) {
        return candidate;
      }
      break;
    } catch {
      // Ignore README fetch error and continue to fallback
    }
  }

  return params.ownerAvatarUrl;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isSidecarChecksumAsset(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  return (
    lower.endsWith(".sha256") ||
    lower.endsWith(".sha256sum") ||
    lower === "sha256sums" ||
    lower === "sha256sums.txt" ||
    lower === "checksums.txt" ||
    lower === "sha256.txt"
  );
}

/**
 * Parses `.sha256` or `sha256sums.txt` sidecar content into a filename -> sha256 map.
 */
export function parseSha256SidecarText(
  text: string,
  sidecarAssetName?: string,
): Map<string, string> {
  const map = new Map<string, string>();
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const standardMatch = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (standardMatch) {
      const hash = standardMatch[1].toLowerCase();
      const targetName = standardMatch[2].trim().replace(/^\.\//, "");
      map.set(targetName.toLowerCase(), hash);
      continue;
    }

    const colonMatch = line.match(/^([^\s:]+)\s*[:=]\s*([a-fA-F0-9]{64})$/);
    if (colonMatch) {
      map.set(colonMatch[1].trim().toLowerCase(), colonMatch[2].toLowerCase());
      continue;
    }

    if (lines.length === 1 && sidecarAssetName) {
      const soloMatch = line.match(/^([a-fA-F0-9]{64})$/);
      if (soloMatch) {
        const stripped = sidecarAssetName
          .trim()
          .toLowerCase()
          .replace(/\.(sha256sum|sha256)$/i, "");
        if (stripped) {
          map.set(stripped, soloMatch[1].toLowerCase());
        }
      }
    }
  }

  return map;
}

/**
 * Extracts a 64-char SHA-256 hex digest associated with `assetName` from release notes.
 */
export function extractSha256FromReleaseBody(
  body: string,
  assetName: string,
  totalBinaryAssets = 1,
): string | undefined {
  if (!body || !assetName) return undefined;

  const lines = body.split(/\r?\n/);
  const lowerAsset = assetName.trim().toLowerCase();
  const baseName = lowerAsset.replace(/\.[^.]+$/, "");
  const assetPattern = new RegExp(escapeRegExp(lowerAsset), "i");
  const basePattern = baseName.length >= 3 ? new RegExp(`\\b${escapeRegExp(baseName)}\\b`, "i") : null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const matchesAsset = assetPattern.test(line) || (basePattern !== null && basePattern.test(line));
    if (!matchesAsset) continue;

    const windowText = lines.slice(i, Math.min(lines.length, i + 3)).join(" ");
    const match = windowText.match(/\b([a-fA-F0-9]{64})\b/);
    if (match) {
      return match[1].toLowerCase();
    }
  }

  if (totalBinaryAssets === 1) {
    const allMatches = [...body.matchAll(HEX_64_RE)].map((m) => m[1].toLowerCase());
    const uniqueHashes = new Set(allMatches);
    if (uniqueHashes.size === 1 && /sha-?256|checksum|digest/i.test(body)) {
      return [...uniqueHashes][0];
    }
  }

  return undefined;
}

/**
 * Extracts PS5 firmware hints (e.g. `4.03`, `4.51`, `5.xx`) from freeform text.
 */
export function extractFirmwareHints(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];

  const fwContextRe =
    /\b(?:fw|firmware|ps5(?:\s+fw)?)\s*[:=]?\s*([1-9]\.[0-9xX]{2}(?:\s*[-–/]\s*[1-9]\.[0-9xX]{2})?)/gi;
  for (const match of text.matchAll(fwContextRe)) {
    const segment = match[1];
    for (const part of segment.split(/[-–/]/)) {
      const clean = part.trim().toLowerCase();
      if (clean) found.push(clean);
    }
  }

  const wildcardFwRe = /\b([3-9]\.xx)\b/gi;
  for (const match of text.matchAll(wildcardFwRe)) {
    found.push(match[1].toLowerCase());
  }

  return found;
}

function parseAssetDigest(digest: unknown): string | undefined {
  const raw = asString(digest);
  if (!raw) return undefined;
  const match = raw.trim().match(/^sha256:([a-fA-F0-9]{64})$/i);
  return match ? match[1].toLowerCase() : undefined;
}

function parseRetryAfterMs(headers: Headers): number | undefined {
  const retryAfter = headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.round(seconds * 1000);
    }
  }

  const resetEpoch = headers.get("x-ratelimit-reset");
  if (resetEpoch) {
    const resetSec = Number(resetEpoch);
    if (Number.isFinite(resetSec)) {
      return Math.max(0, resetSec * 1000 - Date.now());
    }
  }

  return undefined;
}

function buildGitHubHeaders(token?: string, etag?: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "PS5-Payload-Hub/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  if (etag?.trim()) {
    headers["If-None-Match"] = etag.trim();
  }
  return headers;
}

/**
 * Parses `itsPLK/ps5-payload-manager` / `ps5-payloads-mirror` payloads.json shapes
 * into deduplicated canonical GitHub repository entries.
 */
export function parseManifestPayloadsJson(rawJson: unknown): ManifestRepoEntry[] {
  let rawItems: unknown[] = [];

  if (Array.isArray(rawJson)) {
    rawItems = rawJson;
  } else if (isRecord(rawJson)) {
    if (Array.isArray(rawJson.payloads)) {
      rawItems = rawJson.payloads;
    } else if (Array.isArray(rawJson.repositories)) {
      rawItems = rawJson.repositories;
    } else if (Array.isArray(rawJson.items)) {
      rawItems = rawJson.items;
    }
  }

  const bySlug = new Map<string, ManifestRepoEntry>();

  for (const item of rawItems) {
    if (!isRecord(item)) continue;

    const candidateFields = [
      item.canonicalSlug,
      item.slug,
      item.repo,
      item.github,
      item.source,
      item.source_direct,
      item.repoUrl,
      item.html_url,
      item.url,
      item.downloadUrl,
      item.download_url,
    ];

    let canonicalSlug: string | null = null;
    for (const candidate of candidateFields) {
      if (typeof candidate !== "string") continue;
      const extracted = extractGitHubSlug(candidate);
      if (extracted) {
        canonicalSlug = extracted;
        break;
      }
    }

    if (!canonicalSlug) continue;

    const displayName = asString(item.name) ?? asString(item.title);
    const description = asString(item.description);
    const categoryRaw = asString(item.category);
    const category =
      resolveCuratedCategory(canonicalSlug) ??
      (categoryRaw ? normalizeCategory(categoryRaw) : undefined);

    const rawFirmwares: string[] = [];
    if (Array.isArray(item.firmwares)) {
      rawFirmwares.push(...asStringArray(item.firmwares));
    }
    const singleFw = asString(item.firmware) ?? asString(item.fw);
    if (singleFw) {
      rawFirmwares.push(...singleFw.split(/[,/]/));
    }

    const firmwares = normalizeFirmwares(rawFirmwares);
    const latestTag = asString(item.version)?.trim() || undefined;
    const lastUpdateStr = asString(item.last_update)?.trim();
    const parsedDate = lastUpdateStr ? Date.parse(lastUpdateStr) : Number.NaN;
    const latestReleaseAt = Number.isFinite(parsedDate) ? parsedDate : undefined;

    const rawUrl =
      asString(item.source_direct) ??
      asString(item.downloadUrl) ??
      asString(item.download_url) ??
      asString(item.url);
    const latestAssetUrl =
      rawUrl && /^https:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : undefined;

    const latestAssetName =
      asString(item.filename)?.trim() ||
      (latestAssetUrl ? latestAssetUrl.split("/").pop()?.split("?")[0] : undefined);

    const rawSha = (asString(item.checksum) ?? asString(item.sha256))?.trim().toLowerCase();
    const latestAssetSha256 = rawSha && /^[a-f0-9]{64}$/.test(rawSha) ? rawSha : undefined;

    const existing = bySlug.get(canonicalSlug);
    if (!existing) {
      bySlug.set(canonicalSlug, {
        canonicalSlug,
        displayName,
        description,
        category,
        firmwares,
        latestTag,
        latestReleaseAt,
        latestAssetName,
        latestAssetUrl,
        latestAssetSha256,
      });
    } else {
      bySlug.set(canonicalSlug, {
        canonicalSlug,
        displayName: existing.displayName ?? displayName,
        description: existing.description ?? description,
        category: existing.category ?? category,
        firmwares:
          existing.firmwares[0] === "Todos" && firmwares[0] !== "Todos"
            ? firmwares
            : existing.firmwares,
        latestTag: existing.latestTag ?? latestTag,
        latestReleaseAt: existing.latestReleaseAt ?? latestReleaseAt,
        latestAssetName: existing.latestAssetName ?? latestAssetName,
        latestAssetUrl: existing.latestAssetUrl ?? latestAssetUrl,
        latestAssetSha256: existing.latestAssetSha256 ?? latestAssetSha256,
      });
    }
  }

  return [...bySlug.values()];
}

/**
 * Fetches GitHub repository metadata and up to 5 latest releases (plus small SHA-256 sidecars).
 */
export async function fetchGitHubRepoAndReleases(
  slug: string,
  options?: { token?: string; etag?: string; fetchFn?: typeof fetch },
): Promise<FetchGitHubResult> {
  const canonicalSlug = extractGitHubSlug(slug);
  if (!canonicalSlug) {
    return {
      status: "error",
      message: `Invalid GitHub slug: ${slug}`,
    };
  }

  const fetchImpl = options?.fetchFn ?? globalThis.fetch;
  const repoEndpoint = `https://api.github.com/repos/${canonicalSlug}`;

  let repoResponse: Response;
  try {
    repoResponse = await fetchImpl(repoEndpoint, {
      headers: buildGitHubHeaders(options?.token, options?.etag),
    });
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Network error fetching GitHub repository",
    };
  }

  if (repoResponse.status === 304) {
    return {
      status: "not_modified",
      etag: repoResponse.headers.get("etag") ?? options?.etag,
    };
  }

  if (repoResponse.status === 404) {
    return {
      status: "not_found",
      httpStatus: 404,
      message: `Repository ${canonicalSlug} not found on GitHub`,
    };
  }

  if (repoResponse.status === 403 || repoResponse.status === 429) {
    return {
      status: "rate_limited",
      httpStatus: repoResponse.status,
      retryAfterMs: parseRetryAfterMs(repoResponse.headers),
      message: `GitHub API rate limit (${repoResponse.status}) for ${canonicalSlug}`,
    };
  }

  if (!repoResponse.ok) {
    return {
      status: "error",
      httpStatus: repoResponse.status,
      message: `GitHub API returned HTTP ${repoResponse.status} for ${canonicalSlug}`,
    };
  }

  let repoRaw: unknown;
  try {
    repoRaw = await repoResponse.json();
  } catch {
    return {
      status: "error",
      message: `Invalid JSON response for ${canonicalSlug}`,
    };
  }

  if (!isRecord(repoRaw)) {
    return {
      status: "error",
      message: `Unexpected repository payload for ${canonicalSlug}`,
    };
  }

  const etag = repoResponse.headers.get("etag") ?? undefined;
  const ownerObj = isRecord(repoRaw.owner) ? repoRaw.owner : null;
  const licenseObj = isRecord(repoRaw.license) ? repoRaw.license : null;

  const resolvedFullName = asString(repoRaw.full_name);
  const actualCanonicalSlug =
    (resolvedFullName ? extractGitHubSlug(resolvedFullName) : null) ?? canonicalSlug;
  const requestedSlug = actualCanonicalSlug !== canonicalSlug ? canonicalSlug : undefined;
  const githubRepoId = asNumber(repoRaw.id);

  const owner = asString(ownerObj?.login)?.toLowerCase() ?? actualCanonicalSlug.split("/")[0];
  const ownerAvatarUrl =
    asString(ownerObj?.avatar_url) ?? `https://avatars.githubusercontent.com/${owner}?size=96`;
  const displayName = asString(repoRaw.name) ?? actualCanonicalSlug.split("/")[1];
  const name = displayName.toLowerCase();
  const description = asString(repoRaw.description)?.trim() || "Sem descrição informada no GitHub.";
  const repoUrl = asString(repoRaw.html_url) ?? `https://github.com/${actualCanonicalSlug}`;
  const stars = Math.max(0, asNumber(repoRaw.stargazers_count) ?? 0);
  const forks = Math.max(0, asNumber(repoRaw.forks_count) ?? 0);
  const openIssues = Math.max(0, asNumber(repoRaw.open_issues_count) ?? 0);
  const defaultBranch = asString(repoRaw.default_branch) ?? "main";

  const avatarUrl = await resolveProjectLogoUrl({
    canonicalSlug: actualCanonicalSlug,
    defaultBranch,
    ownerAvatarUrl,
    fetchFn: fetchImpl,
  });
  const sourceOpen = !(asBoolean(repoRaw.private) ?? false);
  const licenseRaw = asString(licenseObj?.spdx_id) ?? asString(licenseObj?.name);
  const licenseName = licenseRaw && licenseRaw !== "NOASSERTION" ? licenseRaw : undefined;
  const topics = asStringArray(repoRaw.topics).map((t) => t.toLowerCase());

  const releasesEndpoint = `https://api.github.com/repos/${actualCanonicalSlug}/releases?per_page=5`;
  let releasesRaw: unknown = [];

  try {
    const releasesResponse = await fetchImpl(releasesEndpoint, {
      headers: buildGitHubHeaders(options?.token),
    });

    if (releasesResponse.status === 403 || releasesResponse.status === 429) {
      return {
        status: "rate_limited",
        httpStatus: releasesResponse.status,
        retryAfterMs: parseRetryAfterMs(releasesResponse.headers),
        message: `GitHub API rate limit (${releasesResponse.status}) fetching releases for ${canonicalSlug}`,
      };
    }

    if (releasesResponse.ok) {
      releasesRaw = await releasesResponse.json();
    } else if (releasesResponse.status !== 404) {
      return {
        status: "error",
        httpStatus: releasesResponse.status,
        message: `GitHub releases API returned HTTP ${releasesResponse.status} for ${canonicalSlug}`,
      };
    }
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Network error fetching GitHub releases",
    };
  }

  const releaseList = Array.isArray(releasesRaw) ? releasesRaw.slice(0, 5) : [];
  const releases: GitHubReleaseInput[] = [];
  const firmwareTextParts: string[] = [description, ...topics];
  let sidecarFetches = 0;

  for (const relItem of releaseList) {
    if (!isRecord(relItem)) continue;
    if (asBoolean(relItem.draft) === true) continue;

    const tagName = asString(relItem.tag_name)?.trim();
    if (!tagName) continue;

    const title = asString(relItem.name)?.trim() || tagName;
    const notes = asString(relItem.body) ?? "";
    const htmlUrl =
      asString(relItem.html_url) ?? `${repoUrl}/releases/tag/${encodeURIComponent(tagName)}`;
    const publishedIso = asString(relItem.published_at) ?? asString(relItem.created_at);
    const parsedTime = publishedIso ? Date.parse(publishedIso) : Number.NaN;
    const publishedAt = Number.isFinite(parsedTime) ? parsedTime : Date.now();
    const isPrerelease = asBoolean(relItem.prerelease) ?? false;

    firmwareTextParts.push(title, notes);

    const rawAssets = Array.isArray(relItem.assets) ? relItem.assets : [];
    const sidecarHashes = new Map<string, string>();

    for (const rawAsset of rawAssets) {
      if (sidecarFetches >= MAX_SIDECARS_PER_REPO) break;
      if (!isRecord(rawAsset)) continue;

      const assetName = asString(rawAsset.name);
      const downloadUrl = asString(rawAsset.browser_download_url);
      const sizeBytes = asNumber(rawAsset.size) ?? 0;
      if (!assetName || !downloadUrl) continue;
      if (!isSidecarChecksumAsset(assetName)) continue;
      if (sizeBytes <= 0 || sizeBytes >= MAX_SIDECAR_BYTES) continue;

      sidecarFetches += 1;
      try {
        const sidecarRes = await fetchImpl(downloadUrl, {
          headers: {
            "User-Agent": "PS5-Payload-Hub/1.0",
          },
        });
        if (sidecarRes.ok) {
          const text = await sidecarRes.text();
          if (text.length <= MAX_SIDECAR_BYTES) {
            const parsed = parseSha256SidecarText(text, assetName);
            for (const [targetName, hash] of parsed.entries()) {
              sidecarHashes.set(targetName, hash);
            }
          }
        }
      } catch {
        // Sidecar fetch failure is non-fatal; release sync continues.
      }
    }

    const validAssets = rawAssets.filter((item) => {
      if (!isRecord(item)) return false;
      const assetName = asString(item.name);
      return Boolean(assetName && asString(item.browser_download_url));
    });

    const binaryAssetCount = validAssets.filter((item) => {
      if (!isRecord(item)) return false;
      const assetName = asString(item.name) ?? "";
      const kind = classifyAssetKind(assetName);
      return kind === "elf" || kind === "bin" || kind === "patch";
    }).length;

    const assets: GitHubReleaseAssetInput[] = [];
    for (const rawAsset of validAssets) {
      if (!isRecord(rawAsset)) continue;
      const assetName = asString(rawAsset.name);
      const downloadUrl = asString(rawAsset.browser_download_url);
      const sizeBytes = Math.max(0, asNumber(rawAsset.size) ?? 0);
      if (!assetName || !downloadUrl) continue;

      const kind = classifyAssetKind(assetName);
      const digestSha = parseAssetDigest(rawAsset.digest);
      const sidecarSha = sidecarHashes.get(assetName.toLowerCase());
      const bodySha = extractSha256FromReleaseBody(notes, assetName, binaryAssetCount);
      const sha256 = digestSha ?? sidecarSha ?? bodySha;

      const assetHints = extractFirmwareHints(`${assetName} ${title}`);
      assets.push({
        name: assetName,
        downloadUrl,
        sizeBytes,
        sha256,
        kind,
        firmwareHint: assetHints[0],
      });
    }

    releases.push({
      tagName,
      title,
      notes,
      htmlUrl,
      publishedAt,
      isPrerelease,
      assets,
    });
  }

  const category =
    resolveCuratedCategory(actualCanonicalSlug) ??
    normalizeCategory([...topics, displayName, description].join(" "));
  const firmwares = normalizeFirmwares(extractFirmwareHints(firmwareTextParts.join("\n")));

  return {
    status: "ok",
    data: {
      canonicalSlug: actualCanonicalSlug,
      requestedSlug,
      githubRepoId,
      owner,
      name,
      displayName,
      description,
      repoUrl,
      category,
      stars,
      forks,
      openIssues,
      defaultBranch,
      sourceOpen,
      avatarUrl,
      licenseName,
      firmwares,
      tags: topics.slice(0, 12),
      etag,
      releases,
    },
  };
}
