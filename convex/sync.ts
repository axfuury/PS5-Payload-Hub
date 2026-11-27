import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  env,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { assetKindValidator, categoryValidator, syncStatusValidator } from "./schema";
import {
  classifyAssetKind,
  extractGitHubSlug,
  normalizeFirmwares,
  resolveCuratedCategory,
  selectPrimaryAsset,
  type Category,
} from "./lib/normalize";
import { computeRecommendation } from "./lib/scoring";
import { fetchGitHubRepoAndReleases, parseManifestPayloadsJson } from "./lib/github";
import { rateLimiter } from "./lib/rateLimit";

const CURATED_MANIFEST_URL =
  "https://raw.githubusercontent.com/itsPLK/ps5-payloads-mirror/main/payloads.json";

interface CuratedRepoSeed {
  slug: string;
  displayName: string;
  category: Category;
  description: string;
}

const CURATED_GITHUB_REPOS: readonly CuratedRepoSeed[] = [
  {
    slug: "ps5-payload-dev/elfldr",
    displayName: "elfldr",
    category: "loaders",
    description: "PS5 ELF payload loader daemon listening on port 9021.",
  },
  {
    slug: "john-tornblom/ps5-payload-ftpsrv",
    displayName: "ps5-payload-ftpsrv",
    category: "servers",
    description: "FTP server payload for jailbroken PS5 consoles.",
  },
  {
    slug: "john-tornblom/ps5-payload-shsrv",
    displayName: "ps5-payload-shsrv",
    category: "servers",
    description: "Shell server payload for remote PS5 command execution.",
  },
  {
    slug: "john-tornblom/ps5-payload-sdk",
    displayName: "ps5-payload-sdk",
    category: "tools",
    description: "SDK and toolchain for building PS5 ELF payloads.",
  },
  {
    slug: "etaHEN/etaHEN",
    displayName: "etaHEN",
    category: "loaders",
    description: "All-in-one homebrew enabler, toolbox, and kstuff host for PS5.",
  },
  {
    slug: "itsPLK/ps5-payload-manager",
    displayName: "ps5-payload-manager",
    category: "homebrew",
    description: "PS5 payload manager with custom repository feed support.",
  },
  {
    slug: "ps5-payload-dev/websrv",
    displayName: "websrv",
    category: "servers",
    description: "HTTP web server payload for hosting homebrew and files on PS5.",
  },
  {
    slug: "HSgod/ps5-fpsunlocker-gta6",
    displayName: "ps5-fpsunlocker-gta6",
    category: "game_patches",
    description: "Unlock FPS on Grand Theft Auto VI for jailbroken PS5.",
  },
];

async function upsertRepoAlias(
  ctx: MutationCtx,
  aliasSlug: string,
  canonicalRepoId: Id<"repositories">,
  canonicalSlug: string,
): Promise<void> {
  const normalizedAlias = extractGitHubSlug(aliasSlug) ?? aliasSlug.trim().toLowerCase();
  if (!normalizedAlias || normalizedAlias === canonicalSlug) return;

  const existing = await ctx.db
    .query("repoAliases")
    .withIndex("by_alias_slug", (q) => q.eq("aliasSlug", normalizedAlias))
    .unique();

  if (existing) {
    if (
      existing.canonicalRepoId !== canonicalRepoId ||
      existing.canonicalSlug !== canonicalSlug
    ) {
      await ctx.db.patch(existing._id, {
        canonicalRepoId,
        canonicalSlug,
      });
    }
    return;
  }

  await ctx.db.insert("repoAliases", {
    aliasSlug: normalizedAlias,
    canonicalRepoId,
    canonicalSlug,
  });
}

async function disableAliasSource(ctx: MutationCtx, slug: string): Promise<void> {
  const normalized = extractGitHubSlug(slug) ?? slug.trim().toLowerCase();
  if (!normalized) return;

  const existingSource = await ctx.db
    .query("syncSources")
    .withIndex("by_url_or_slug", (q) => q.eq("urlOrSlug", normalized))
    .unique();

  if (existingSource && existingSource.kind === "github_repo" && existingSource.enabled) {
    await ctx.db.patch(existingSource._id, {
      enabled: false,
      lastStatus: "synced",
    });
  }
}

async function resolveRepoOrAliasBySlug(
  ctx: MutationCtx,
  canonicalSlug: string,
): Promise<Doc<"repositories"> | null> {
  const direct = await ctx.db
    .query("repositories")
    .withIndex("by_canonical_slug", (q) => q.eq("canonicalSlug", canonicalSlug))
    .unique();
  if (direct) return direct;

  const alias = await ctx.db
    .query("repoAliases")
    .withIndex("by_alias_slug", (q) => q.eq("aliasSlug", canonicalSlug))
    .unique();
  if (!alias) return null;

  return await ctx.db.get(alias.canonicalRepoId);
}

async function mergeDuplicateRepoIntoCanonical(
  ctx: MutationCtx,
  duplicateId: Id<"repositories">,
  canonicalId: Id<"repositories">,
  canonicalSlug: string,
): Promise<{ addedUp: number; addedDown: number }> {
  if (duplicateId === canonicalId) {
    return { addedUp: 0, addedDown: 0 };
  }

  const dupDoc = await ctx.db.get(duplicateId);
  if (!dupDoc) {
    return { addedUp: 0, addedDown: 0 };
  }

  const pointingAliases = await ctx.db
    .query("repoAliases")
    .withIndex("by_canonical_repo", (q) => q.eq("canonicalRepoId", duplicateId))
    .take(50);
  for (const alias of pointingAliases) {
    await ctx.db.patch(alias._id, {
      canonicalRepoId: canonicalId,
      canonicalSlug,
    });
  }

  const dupVotes = await ctx.db
    .query("votes")
    .withIndex("by_repo", (q) => q.eq("repoId", duplicateId))
    .take(500);

  let addedUp = 0;
  let addedDown = 0;
  for (const vote of dupVotes) {
    const conflict = await ctx.db
      .query("votes")
      .withIndex("by_repo_voter", (q) =>
        q.eq("repoId", canonicalId).eq("voterHash", vote.voterHash),
      )
      .unique();
    if (!conflict) {
      await ctx.db.insert("votes", {
        repoId: canonicalId,
        voterHash: vote.voterHash,
        direction: vote.direction,
        updatedAt: vote.updatedAt,
      });
      if (vote.direction === "up") addedUp += 1;
      else addedDown += 1;
    }
    await ctx.db.delete(vote._id);
  }

  if (dupVotes.length === 0 && (dupDoc.upVotes > 0 || dupDoc.downVotes > 0)) {
    addedUp += dupDoc.upVotes;
    addedDown += dupDoc.downVotes;
  }

  const dupAssets = await ctx.db
    .query("releaseAssets")
    .withIndex("by_repo", (q) => q.eq("repoId", duplicateId))
    .take(250);
  for (const asset of dupAssets) {
    await ctx.db.delete(asset._id);
  }

  const dupReleases = await ctx.db
    .query("releases")
    .withIndex("by_repo_published", (q) => q.eq("repoId", duplicateId))
    .take(100);
  for (const release of dupReleases) {
    await ctx.db.delete(release._id);
  }

  await upsertRepoAlias(ctx, dupDoc.canonicalSlug, canonicalId, canonicalSlug);
  await disableAliasSource(ctx, dupDoc.canonicalSlug);
  await ctx.db.delete(duplicateId);

  return { addedUp, addedDown };
}

function buildSearchText(parts: {
  canonicalSlug: string;
  displayName: string;
  description: string;
  category: Category;
  tags: string[];
  firmwares: string[];
}): string {
  return [
    parts.canonicalSlug,
    parts.displayName,
    parts.description,
    parts.category,
    ...parts.tags,
    ...parts.firmwares,
  ]
    .join(" ")
    .toLowerCase();
}

async function seedDefaultsHelper(
  ctx: MutationCtx,
): Promise<{ sourcesInserted: number; reposInserted: number }> {
  let sourcesInserted = 0;
  let reposInserted = 0;

  const existingManifest = await ctx.db
    .query("syncSources")
    .withIndex("by_url_or_slug", (q) => q.eq("urlOrSlug", CURATED_MANIFEST_URL))
    .unique();

  if (!existingManifest) {
    await ctx.db.insert("syncSources", {
      kind: "manifest_json",
      urlOrSlug: CURATED_MANIFEST_URL,
      label: "PS5 Payloads Mirror",
      enabled: true,
      lastStatus: "queued",
    });
    sourcesInserted += 1;
  }

  for (const seed of CURATED_GITHUB_REPOS) {
    const canonicalSlug = extractGitHubSlug(seed.slug);
    if (!canonicalSlug) continue;

    const [owner, name] = canonicalSlug.split("/");

    const existingRepo = await resolveRepoOrAliasBySlug(ctx, canonicalSlug);

    if (!existingRepo) {
      const existingSource = await ctx.db
        .query("syncSources")
        .withIndex("by_url_or_slug", (q) => q.eq("urlOrSlug", canonicalSlug))
        .unique();

      if (!existingSource) {
        await ctx.db.insert("syncSources", {
          kind: "github_repo",
          urlOrSlug: canonicalSlug,
          label: seed.displayName,
          enabled: true,
          defaultCategory: seed.category,
          lastStatus: "queued",
        });
        sourcesInserted += 1;
      }

      const firmwares = ["Todos"];
      const tags: string[] = [];
      await ctx.db.insert("repositories", {
        canonicalSlug,
        owner,
        name,
        displayName: seed.displayName,
        description: seed.description,
        searchText: buildSearchText({
          canonicalSlug,
          displayName: seed.displayName,
          description: seed.description,
          category: seed.category,
          tags,
          firmwares,
        }),
        repoUrl: `https://github.com/${seed.slug}`,
        category: seed.category,
        stars: 0,
        forks: 0,
        openIssues: 0,
        defaultBranch: "main",
        sourceOpen: true,
        firmwares,
        tags,
        upVotes: 0,
        downVotes: 0,
        recommendedScore: 0,
        isRecommended: false,
        syncStatus: "queued",
        submittedBy: "seed",
      });
      reposInserted += 1;
    }
  }

  return { sourcesInserted, reposInserted };
}

const releaseAssetInputValidator = v.object({
  name: v.string(),
  downloadUrl: v.string(),
  sizeBytes: v.number(),
  sha256: v.optional(v.string()),
  kind: assetKindValidator,
  firmwareHint: v.optional(v.string()),
});

const releaseInputValidator = v.object({
  tagName: v.string(),
  title: v.string(),
  notes: v.string(),
  htmlUrl: v.string(),
  publishedAt: v.number(),
  isPrerelease: v.boolean(),
  assets: v.array(releaseAssetInputValidator),
});

export const seedDefaultSources = internalMutation({
  args: {},
  returns: v.object({
    sourcesInserted: v.number(),
    reposInserted: v.number(),
  }),
  handler: async (ctx) => {
    return await seedDefaultsHelper(ctx);
  },
});

export const ensureSeeded = mutation({
  args: {},
  returns: v.object({
    sourcesInserted: v.number(),
    reposInserted: v.number(),
  }),
  handler: async (ctx) => {
    return await seedDefaultsHelper(ctx);
  },
});

export const upsertSyncedRepo = internalMutation({
  args: {
    sourceRepoId: v.optional(v.id("repositories")),
    requestedSlug: v.optional(v.string()),
    canonicalSlug: v.string(),
    githubRepoId: v.optional(v.number()),
    owner: v.string(),
    name: v.string(),
    displayName: v.optional(v.string()),
    description: v.string(),
    repoUrl: v.string(),
    category: categoryValidator,
    stars: v.number(),
    forks: v.number(),
    openIssues: v.number(),
    defaultBranch: v.string(),
    sourceOpen: v.boolean(),
    avatarUrl: v.optional(v.string()),
    licenseName: v.optional(v.string()),
    firmwares: v.array(v.string()),
    tags: v.array(v.string()),
    etag: v.optional(v.string()),
    submittedBy: v.optional(
      v.union(v.literal("seed"), v.literal("manifest"), v.literal("community")),
    ),
    releases: v.array(releaseInputValidator),
  },
  returns: v.id("repositories"),
  handler: async (ctx, args) => {
    const now = Date.now();
    const canonicalSlug = extractGitHubSlug(args.canonicalSlug) ?? args.canonicalSlug.toLowerCase();
    const bySlug = await ctx.db
      .query("repositories")
      .withIndex("by_canonical_slug", (q) => q.eq("canonicalSlug", canonicalSlug))
      .unique();
    const byGithubId =
      typeof args.githubRepoId === "number"
        ? await ctx.db
            .query("repositories")
            .withIndex("by_github_repo_id", (q) => q.eq("githubRepoId", args.githubRepoId))
            .first()
        : null;
    const bySource = args.sourceRepoId ? await ctx.db.get(args.sourceRepoId) : null;

    const existing = bySlug ?? byGithubId ?? bySource;
    let upVotes = existing?.upVotes ?? 0;
    let downVotes = existing?.downVotes ?? 0;
    let etagFallback = existing?.etag;

    if (existing) {
      const mergedIds = new Set<Id<"repositories">>([existing._id]);
      for (const candidate of [bySlug, byGithubId, bySource]) {
        if (!candidate || mergedIds.has(candidate._id)) continue;
        mergedIds.add(candidate._id);
        etagFallback ??= candidate.etag;
        const delta = await mergeDuplicateRepoIntoCanonical(
          ctx,
          candidate._id,
          existing._id,
          canonicalSlug,
        );
        upVotes += delta.addedUp;
        downVotes += delta.addedDown;
      }
    }

    const resolvedCategory =
      existing && existing.category !== "other" && args.category === "other"
        ? existing.category
        : args.category;

    const normalizedIncomingFw = normalizeFirmwares(args.firmwares);
    const resolvedFirmwares =
      existing && existing.firmwares[0] !== "Todos" && normalizedIncomingFw[0] === "Todos"
        ? existing.firmwares
        : normalizedIncomingFw;

    const sortedReleases = [...args.releases].sort((a, b) => b.publishedAt - a.publishedAt);
    const latestRelease = sortedReleases[0];
    const primaryAsset = latestRelease ? selectPrimaryAsset(latestRelease.assets) : undefined;
    const hasChecksum = sortedReleases.some((rel) => rel.assets.some((asset) => Boolean(asset.sha256)));

    const { recommendedScore, isRecommended } = computeRecommendation(
      {
        stars: args.stars,
        upVotes,
        downVotes,
        latestReleaseAt: latestRelease?.publishedAt,
        sourceOpen: args.sourceOpen,
        hasChecksum,
      },
      now,
    );

    const displayName = args.displayName ?? existing?.displayName ?? args.name;
    const searchText = buildSearchText({
      canonicalSlug,
      displayName,
      description: args.description,
      category: resolvedCategory,
      tags: args.tags,
      firmwares: resolvedFirmwares,
    });

    const repoFields = {
      canonicalSlug,
      owner: args.owner.toLowerCase(),
      name: args.name.toLowerCase(),
      displayName,
      description: args.description,
      searchText,
      repoUrl: args.repoUrl,
      category: resolvedCategory,
      stars: args.stars,
      forks: args.forks,
      openIssues: args.openIssues,
      defaultBranch: args.defaultBranch,
      sourceOpen: args.sourceOpen,
      avatarUrl:
        args.avatarUrl ??
        existing?.avatarUrl ??
        `https://avatars.githubusercontent.com/${args.owner.toLowerCase()}?size=96`,
      licenseName: args.licenseName,
      firmwares: resolvedFirmwares,
      tags: args.tags,
      latestTag: latestRelease?.tagName ?? existing?.latestTag,
      latestReleaseTitle: latestRelease?.title ?? existing?.latestReleaseTitle,
      latestReleaseNotes: latestRelease?.notes ?? existing?.latestReleaseNotes,
      latestReleaseAt: latestRelease?.publishedAt ?? existing?.latestReleaseAt,
      latestAssetName: primaryAsset?.name ?? existing?.latestAssetName,
      latestAssetUrl: primaryAsset?.downloadUrl ?? existing?.latestAssetUrl,
      latestAssetSha256: primaryAsset?.sha256 ?? existing?.latestAssetSha256,
      latestAssetSize: primaryAsset?.sizeBytes ?? existing?.latestAssetSize,
      upVotes,
      downVotes,
      recommendedScore,
      isRecommended,
      syncStatus: "synced" as const,
      githubRepoId: args.githubRepoId ?? existing?.githubRepoId,
      lastSyncedAt: now,
      etag: args.etag ?? etagFallback,
      lastSyncError: undefined,
      submittedBy: existing?.submittedBy ?? args.submittedBy ?? ("seed" as const),
    };

    let repoId: Id<"repositories">;
    if (existing) {
      if (existing.canonicalSlug !== canonicalSlug) {
        await upsertRepoAlias(ctx, existing.canonicalSlug, existing._id, canonicalSlug);
        await disableAliasSource(ctx, existing.canonicalSlug);
      }
      await ctx.db.patch(existing._id, repoFields);
      repoId = existing._id;
    } else {
      repoId = await ctx.db.insert("repositories", repoFields);
    }

    if (args.requestedSlug && args.requestedSlug !== canonicalSlug) {
      await upsertRepoAlias(ctx, args.requestedSlug, repoId, canonicalSlug);
      await disableAliasSource(ctx, args.requestedSlug);
    }

    for (const rel of sortedReleases) {
      const existingRelease = await ctx.db
        .query("releases")
        .withIndex("by_repo_tag", (q) => q.eq("repoId", repoId).eq("tagName", rel.tagName))
        .unique();

      let releaseId: Id<"releases">;
      if (existingRelease) {
        await ctx.db.patch(existingRelease._id, {
          title: rel.title,
          notes: rel.notes,
          htmlUrl: rel.htmlUrl,
          publishedAt: rel.publishedAt,
          isPrerelease: rel.isPrerelease,
        });
        releaseId = existingRelease._id;
      } else {
        releaseId = await ctx.db.insert("releases", {
          repoId,
          tagName: rel.tagName,
          title: rel.title,
          notes: rel.notes,
          htmlUrl: rel.htmlUrl,
          publishedAt: rel.publishedAt,
          isPrerelease: rel.isPrerelease,
        });
      }

      const existingAssets = await ctx.db
        .query("releaseAssets")
        .withIndex("by_release", (q) => q.eq("releaseId", releaseId))
        .take(100);

      const existingByName = new Map(existingAssets.map((a) => [a.name, a]));
      const seenNames = new Set<string>();

      for (const asset of rel.assets) {
        seenNames.add(asset.name);
        const match = existingByName.get(asset.name);
        if (match) {
          await ctx.db.patch(match._id, {
            downloadUrl: asset.downloadUrl,
            sizeBytes: asset.sizeBytes,
            sha256: asset.sha256,
            kind: asset.kind,
            firmwareHint: asset.firmwareHint,
          });
        } else {
          await ctx.db.insert("releaseAssets", {
            repoId,
            releaseId,
            name: asset.name,
            downloadUrl: asset.downloadUrl,
            sizeBytes: asset.sizeBytes,
            sha256: asset.sha256,
            kind: asset.kind,
            firmwareHint: asset.firmwareHint,
          });
        }
      }

      for (const oldAsset of existingAssets) {
        if (!seenNames.has(oldAsset.name)) {
          await ctx.db.delete(oldAsset._id);
        }
      }
    }

    return repoId;
  },
});

export const markRepoSyncFailed = internalMutation({
  args: {
    repoId: v.id("repositories"),
    errorMessage: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.repoId);
    if (!existing) return null;
    await ctx.db.patch(args.repoId, {
      syncStatus: "failed",
      lastSyncError: args.errorMessage.slice(0, 500),
    });
    return null;
  },
});

export const markRepoSyncing = internalMutation({
  args: {
    repoId: v.id("repositories"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.repoId);
    if (!existing) return null;
    await ctx.db.patch(args.repoId, {
      syncStatus: "syncing",
      lastSyncError: undefined,
    });
    return null;
  },
});

export const markRepoNotModified = internalMutation({
  args: {
    repoId: v.id("repositories"),
    etag: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.repoId);
    if (!existing) return null;
    await ctx.db.patch(args.repoId, {
      syncStatus: "synced",
      lastSyncedAt: Date.now(),
      lastSyncError: undefined,
      etag: args.etag ?? existing.etag,
    });
    return null;
  },
});

export const getRepoForSync = internalQuery({
  args: {
    repoId: v.id("repositories"),
  },
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("repositories"),
      canonicalSlug: v.string(),
      etag: v.optional(v.string()),
      category: categoryValidator,
      submittedBy: v.union(v.literal("seed"), v.literal("manifest"), v.literal("community")),
    }),
  ),
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.repoId);
    if (!doc) return null;
    return {
      _id: doc._id,
      canonicalSlug: doc.canonicalSlug,
      etag: doc.etag,
      category: doc.category,
      submittedBy: doc.submittedBy,
    };
  },
});

export const listEnabledSources = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("syncSources"),
      kind: v.union(v.literal("manifest_json"), v.literal("github_repo")),
      urlOrSlug: v.string(),
      label: v.string(),
      defaultCategory: v.optional(categoryValidator),
    }),
  ),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("syncSources")
      .withIndex("by_enabled", (q) => q.eq("enabled", true))
      .take(50);

    return rows.map((row) => ({
      _id: row._id,
      kind: row.kind,
      urlOrSlug: row.urlOrSlug,
      label: row.label,
      defaultCategory: row.defaultCategory,
    }));
  },
});

export const listReposNeedingSync = internalQuery({
  args: {
    staleBefore: v.number(),
    limit: v.number(),
  },
  returns: v.array(v.id("repositories")),
  handler: async (ctx, args) => {
    const cap = Math.max(1, Math.min(50, args.limit));
    const selected: Id<"repositories">[] = [];
    const seen = new Set<Id<"repositories">>();

    const queued = await ctx.db
      .query("repositories")
      .withIndex("by_sync_status", (q) => q.eq("syncStatus", "queued"))
      .take(cap);
    for (const repo of queued) {
      if (!seen.has(repo._id)) {
        seen.add(repo._id);
        selected.push(repo._id);
      }
    }

    if (selected.length < cap) {
      const failed = await ctx.db
        .query("repositories")
        .withIndex("by_sync_status", (q) => q.eq("syncStatus", "failed"))
        .take(cap - selected.length);
      for (const repo of failed) {
        if (!seen.has(repo._id)) {
          seen.add(repo._id);
          selected.push(repo._id);
        }
      }
    }

    if (selected.length < cap) {
      const synced = await ctx.db
        .query("repositories")
        .withIndex("by_sync_status", (q) => q.eq("syncStatus", "synced"))
        .take(50);
      for (const repo of synced) {
        if (selected.length >= cap) break;
        if ((repo.lastSyncedAt ?? 0) < args.staleBefore && !seen.has(repo._id)) {
          seen.add(repo._id);
          selected.push(repo._id);
        }
      }
    }

    return selected;
  },
});

export const ingestManifestRepos = internalMutation({
  args: {
    entries: v.array(
      v.object({
        canonicalSlug: v.string(),
        displayName: v.optional(v.string()),
        description: v.optional(v.string()),
        category: v.optional(categoryValidator),
        firmwares: v.array(v.string()),
        latestTag: v.optional(v.string()),
        latestReleaseAt: v.optional(v.number()),
        latestAssetName: v.optional(v.string()),
        latestAssetUrl: v.optional(v.string()),
        latestAssetSha256: v.optional(v.string()),
      }),
    ),
  },
  returns: v.object({
    insertedCount: v.number(),
  }),
  handler: async (ctx, args) => {
    let insertedCount = 0;
    const now = Date.now();

    for (const entry of args.entries.slice(0, 100)) {
      const canonicalSlug = extractGitHubSlug(entry.canonicalSlug);
      if (!canonicalSlug) continue;

      const existingRepo = await resolveRepoOrAliasBySlug(ctx, canonicalSlug);

      if (!existingRepo) {
        const existingSource = await ctx.db
          .query("syncSources")
          .withIndex("by_url_or_slug", (q) => q.eq("urlOrSlug", canonicalSlug))
          .unique();

        if (!existingSource) {
          await ctx.db.insert("syncSources", {
            kind: "github_repo",
            urlOrSlug: canonicalSlug,
            label: entry.displayName ?? canonicalSlug,
            enabled: true,
            defaultCategory: entry.category,
            lastStatus: "queued",
          });
        }
      }

      const tag = entry.latestTag ?? (entry.latestAssetUrl ? "latest" : undefined);
      const releaseAt = entry.latestReleaseAt ?? (entry.latestAssetUrl ? now : undefined);

      if (!existingRepo) {
        const [owner, name] = canonicalSlug.split("/");
        const displayName = entry.displayName?.trim() || name;
        const description = entry.description?.trim() || "Indexado via manifest comunitário.";
        const category = entry.category ?? "other";
        const firmwares = normalizeFirmwares(entry.firmwares);
        const tags: string[] = [];
        const score = computeRecommendation(
          {
            stars: 0,
            upVotes: 0,
            downVotes: 0,
            latestReleaseAt: releaseAt,
            sourceOpen: true,
            hasChecksum: Boolean(entry.latestAssetSha256),
          },
          now,
        );

        const repoId = await ctx.db.insert("repositories", {
          canonicalSlug,
          owner,
          name,
          displayName,
          description,
          searchText: buildSearchText({
            canonicalSlug,
            displayName,
            description,
            category,
            tags,
            firmwares,
          }),
          repoUrl: `https://github.com/${canonicalSlug}`,
          category,
          stars: 0,
          forks: 0,
          openIssues: 0,
          defaultBranch: "main",
          sourceOpen: true,
          firmwares,
          tags,
          latestTag: tag,
          latestReleaseTitle: tag,
          latestReleaseAt: releaseAt,
          latestAssetName: entry.latestAssetName,
          latestAssetUrl: entry.latestAssetUrl,
          latestAssetSha256: entry.latestAssetSha256,
          upVotes: 0,
          downVotes: 0,
          recommendedScore: score.recommendedScore,
          isRecommended: score.isRecommended,
          syncStatus: "queued",
          submittedBy: "manifest",
        });

        if (entry.latestAssetUrl && tag && releaseAt) {
          const releaseId = await ctx.db.insert("releases", {
            repoId,
            tagName: tag,
            title: tag,
            notes: description,
            htmlUrl: `https://github.com/${canonicalSlug}/releases`,
            publishedAt: releaseAt,
            isPrerelease: false,
          });
          await ctx.db.insert("releaseAssets", {
            repoId,
            releaseId,
            name: entry.latestAssetName ?? "payload.elf",
            downloadUrl: entry.latestAssetUrl,
            sizeBytes: 0,
            sha256: entry.latestAssetSha256,
            kind: classifyAssetKind(entry.latestAssetName ?? entry.latestAssetUrl),
          });
        }
        insertedCount += 1;
      } else if (!existingRepo.latestAssetUrl && entry.latestAssetUrl) {
        const score = computeRecommendation(
          {
            stars: existingRepo.stars,
            upVotes: existingRepo.upVotes,
            downVotes: existingRepo.downVotes,
            latestReleaseAt: releaseAt ?? existingRepo.latestReleaseAt,
            sourceOpen: existingRepo.sourceOpen,
            hasChecksum: Boolean(entry.latestAssetSha256),
          },
          now,
        );
        await ctx.db.patch(existingRepo._id, {
          latestTag: tag ?? existingRepo.latestTag,
          latestReleaseTitle: tag ?? existingRepo.latestReleaseTitle,
          latestReleaseAt: releaseAt ?? existingRepo.latestReleaseAt,
          latestAssetName: entry.latestAssetName,
          latestAssetUrl: entry.latestAssetUrl,
          latestAssetSha256: entry.latestAssetSha256,
          recommendedScore: score.recommendedScore,
          isRecommended: score.isRecommended,
        });
        if (tag && releaseAt) {
          const releaseId = await ctx.db.insert("releases", {
            repoId: existingRepo._id,
            tagName: tag,
            title: tag,
            notes: existingRepo.description,
            htmlUrl: `https://github.com/${canonicalSlug}/releases`,
            publishedAt: releaseAt,
            isPrerelease: false,
          });
          await ctx.db.insert("releaseAssets", {
            repoId: existingRepo._id,
            releaseId,
            name: entry.latestAssetName ?? "payload.elf",
            downloadUrl: entry.latestAssetUrl,
            sizeBytes: 0,
            sha256: entry.latestAssetSha256,
            kind: classifyAssetKind(entry.latestAssetName ?? entry.latestAssetUrl),
          });
        }
      }
    }

    return { insertedCount };
  },
});

export const updateSourceStatus = internalMutation({
  args: {
    sourceId: v.id("syncSources"),
    status: syncStatusValidator,
    errorMessage: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.sourceId);
    if (!existing) return null;
    await ctx.db.patch(args.sourceId, {
      lastSyncedAt: Date.now(),
      lastStatus: args.status,
      lastError: args.errorMessage,
    });
    return null;
  },
});

export const startSyncRun = internalMutation({
  args: {
    trigger: v.union(v.literal("cron"), v.literal("manual"), v.literal("suggestion")),
    sourceId: v.optional(v.id("syncSources")),
  },
  returns: v.id("syncRuns"),
  handler: async (ctx, args) => {
    return await ctx.db.insert("syncRuns", {
      sourceId: args.sourceId,
      trigger: args.trigger,
      status: "syncing",
      startedAt: Date.now(),
      processedCount: 0,
    });
  },
});

export const finishSyncRun = internalMutation({
  args: {
    runId: v.id("syncRuns"),
    status: syncStatusValidator,
    processedCount: v.number(),
    errorMessage: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.runId);
    if (!existing) return null;
    await ctx.db.patch(args.runId, {
      status: args.status,
      finishedAt: Date.now(),
      processedCount: args.processedCount,
      errorMessage: args.errorMessage,
    });
    return null;
  },
});

export const checkTriggerSyncRateLimit = internalMutation({
  args: {},
  returns: v.object({
    ok: v.boolean(),
    retryAfter: v.optional(v.number()),
  }),
  handler: async (ctx) => {
    const result = await rateLimiter.limit(ctx, "triggerSync", { key: "global" });
    return {
      ok: result.ok,
      retryAfter: result.retryAfter,
    };
  },
});

type SyncSingleRepoResult = {
  status: "synced" | "not_modified" | "rate_limited" | "failed" | "skipped";
  error?: string;
};

export const syncSingleRepoById = internalAction({
  args: {
    repoId: v.id("repositories"),
    ignoreEtag: v.optional(v.boolean()),
  },
  returns: v.object({
    status: v.union(
      v.literal("synced"),
      v.literal("not_modified"),
      v.literal("rate_limited"),
      v.literal("failed"),
      v.literal("skipped"),
    ),
    error: v.optional(v.string()),
  }),
  handler: async (ctx, args): Promise<SyncSingleRepoResult> => {
    const repo: {
      _id: Id<"repositories">;
      canonicalSlug: string;
      etag?: string;
      category: Category;
      submittedBy: "seed" | "manifest" | "community";
    } | null = await ctx.runQuery(internal.sync.getRepoForSync, {
      repoId: args.repoId,
    });

    if (!repo) {
      return { status: "skipped" };
    }

    await ctx.runMutation(internal.sync.markRepoSyncing, { repoId: args.repoId });

    try {
      const token = env.GITHUB_TOKEN;
      const result = await fetchGitHubRepoAndReleases(repo.canonicalSlug, {
        token,
        etag: args.ignoreEtag ? undefined : repo.etag,
      });

      if (result.status === "not_modified") {
        await ctx.runMutation(internal.sync.markRepoNotModified, {
          repoId: args.repoId,
          etag: result.etag,
        });
        return { status: "not_modified" };
      }

      if (result.status === "rate_limited") {
        await ctx.runMutation(internal.sync.markRepoSyncFailed, {
          repoId: args.repoId,
          errorMessage: result.message,
        });
        return { status: "rate_limited", error: result.message };
      }

      if (result.status === "not_found" || result.status === "error") {
        await ctx.runMutation(internal.sync.markRepoSyncFailed, {
          repoId: args.repoId,
          errorMessage: result.message,
        });
        return { status: "failed", error: result.message };
      }

      const curatedCategory = resolveCuratedCategory(result.data.canonicalSlug);
      const finalCategory =
        curatedCategory ??
        (repo.submittedBy === "community" && repo.category !== "other"
          ? repo.category
          : result.data.category);

      await ctx.runMutation(internal.sync.upsertSyncedRepo, {
        ...result.data,
        category: finalCategory,
        sourceRepoId: args.repoId,
      });
      return { status: "synced" };
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "Unexpected error syncing GitHub repository";
      await ctx.runMutation(internal.sync.markRepoSyncFailed, {
        repoId: args.repoId,
        errorMessage,
      });
      return { status: "failed", error: errorMessage };
    }
  },
});

export const syncAllSources = internalAction({
  args: {
    trigger: v.optional(v.union(v.literal("cron"), v.literal("manual"), v.literal("suggestion"))),
    force: v.optional(v.boolean()),
  },
  returns: v.object({
    processedCount: v.number(),
    rateLimited: v.boolean(),
  }),
  handler: async (ctx, args): Promise<{ processedCount: number; rateLimited: boolean }> => {
    const trigger = args.trigger ?? "cron";
    const force = args.force ?? false;
    const runId: Id<"syncRuns"> = await ctx.runMutation(internal.sync.startSyncRun, {
      trigger,
    });

    let processedCount = 0;
    let rateLimited = false;

    try {
      const sources: Array<{
        _id: Id<"syncSources">;
        kind: "manifest_json" | "github_repo";
        urlOrSlug: string;
        label: string;
        defaultCategory?: Category;
      }> = await ctx.runQuery(internal.sync.listEnabledSources, {});

      const token = env.GITHUB_TOKEN;

      for (const source of sources) {
        if (source.kind !== "manifest_json") continue;
        try {
          const headers: Record<string, string> = {
            Accept: "application/json",
            "User-Agent": "PS5-Payload-Hub/1.0",
          };
          if (token?.trim() && source.urlOrSlug.includes("github.com")) {
            headers.Authorization = `Bearer ${token.trim()}`;
          }
          const res = await fetch(source.urlOrSlug, { headers });
          if (!res.ok) {
            await ctx.runMutation(internal.sync.updateSourceStatus, {
              sourceId: source._id,
              status: "failed",
              errorMessage: `Manifest returned HTTP ${res.status}`,
            });
            continue;
          }
          const json: unknown = await res.json();
          const entries = parseManifestPayloadsJson(json);
          await ctx.runMutation(internal.sync.ingestManifestRepos, { entries });
          await ctx.runMutation(internal.sync.updateSourceStatus, {
            sourceId: source._id,
            status: "synced",
          });
        } catch (err) {
          await ctx.runMutation(internal.sync.updateSourceStatus, {
            sourceId: source._id,
            status: "failed",
            errorMessage: err instanceof Error ? err.message : "Failed to fetch manifest",
          });
        }
      }

      const staleBefore = force ? Date.now() + 60_000 : Date.now() - 4 * 60 * 60 * 1000;
      const syncBatchLimit = force ? 50 : token?.trim() ? 30 : 12;
      const repoIds: Id<"repositories">[] = await ctx.runQuery(
        internal.sync.listReposNeedingSync,
        {
          staleBefore,
          limit: syncBatchLimit,
        },
      );

      for (const repoId of repoIds) {
        const res: SyncSingleRepoResult = await ctx.runAction(
          internal.sync.syncSingleRepoById,
          { repoId, ignoreEtag: force },
        );
        if (res.status === "rate_limited") {
          rateLimited = true;
          break;
        }
        if (res.status === "synced" || res.status === "not_modified") {
          processedCount += 1;
        }
      }

      await ctx.runMutation(internal.sync.finishSyncRun, {
        runId,
        status: rateLimited && processedCount === 0 ? "failed" : "synced",
        processedCount,
        errorMessage: rateLimited ? "GitHub API rate limit reached mid-sync." : undefined,
      });

      return { processedCount, rateLimited };
    } catch (err) {
      await ctx.runMutation(internal.sync.finishSyncRun, {
        runId,
        status: "failed",
        processedCount,
        errorMessage: err instanceof Error ? err.message : "Sync run failed",
      });
      return { processedCount, rateLimited };
    }
  },
});

export const triggerSyncNow = action({
  args: {
    force: v.optional(v.boolean()),
  },
  returns: v.object({
    ok: v.boolean(),
    retryAfterMs: v.optional(v.number()),
    processedCount: v.optional(v.number()),
    rateLimited: v.optional(v.boolean()),
    message: v.optional(v.string()),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    ok: boolean;
    retryAfterMs?: number;
    processedCount?: number;
    rateLimited?: boolean;
    message?: string;
  }> => {
    const rateCheck: { ok: boolean; retryAfter?: number } = await ctx.runMutation(
      internal.sync.checkTriggerSyncRateLimit,
      {},
    );

    if (!rateCheck.ok) {
      return {
        ok: false,
        retryAfterMs: rateCheck.retryAfter,
        message: "Sync rate limit active. Try again shortly.",
      };
    }

    await ctx.runMutation(internal.sync.seedDefaultSources, {});
    const result: { processedCount: number; rateLimited: boolean } = await ctx.runAction(
      internal.sync.syncAllSources,
      { trigger: "manual", force: args.force },
    );

    return {
      ok: true,
      processedCount: result.processedCount,
      rateLimited: result.rateLimited,
    };
  },
});
