import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { assetKindValidator, categoryValidator, syncStatusValidator } from "./schema";
import { extractGitHubSlug, normalizeFirmwares, type Category } from "./lib/normalize";
import { parseSearchQuery, scoreRepositorySearch } from "./lib/search";
import { rateLimiter } from "./lib/rateLimit";

const publicRepoCardValidator = v.object({
  _id: v.id("repositories"),
  canonicalSlug: v.string(),
  owner: v.string(),
  name: v.string(),
  displayName: v.string(),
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
  latestTag: v.optional(v.string()),
  latestReleaseTitle: v.optional(v.string()),
  latestReleaseAt: v.optional(v.number()),
  latestAssetName: v.optional(v.string()),
  latestAssetUrl: v.optional(v.string()),
  latestAssetSha256: v.optional(v.string()),
  latestAssetSize: v.optional(v.number()),
  upVotes: v.number(),
  downVotes: v.number(),
  recommendedScore: v.number(),
  isRecommended: v.boolean(),
  syncStatus: syncStatusValidator,
  lastSyncedAt: v.optional(v.number()),
  submittedBy: v.union(v.literal("seed"), v.literal("manifest"), v.literal("community")),
});

type PublicRepoCard = {
  _id: Doc<"repositories">["_id"];
  canonicalSlug: string;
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
  latestTag?: string;
  latestReleaseTitle?: string;
  latestReleaseAt?: number;
  latestAssetName?: string;
  latestAssetUrl?: string;
  latestAssetSha256?: string;
  latestAssetSize?: number;
  upVotes: number;
  downVotes: number;
  recommendedScore: number;
  isRecommended: boolean;
  syncStatus: Doc<"repositories">["syncStatus"];
  lastSyncedAt?: number;
  submittedBy: Doc<"repositories">["submittedBy"];
};

function toPublicRepoCard(doc: Doc<"repositories">): PublicRepoCard {
  return {
    _id: doc._id,
    canonicalSlug: doc.canonicalSlug,
    owner: doc.owner,
    name: doc.name,
    displayName: doc.displayName,
    description: doc.description,
    repoUrl: doc.repoUrl,
    category: doc.category,
    stars: doc.stars,
    forks: doc.forks,
    openIssues: doc.openIssues,
    defaultBranch: doc.defaultBranch,
    sourceOpen: doc.sourceOpen,
    avatarUrl: doc.avatarUrl ?? `https://avatars.githubusercontent.com/${doc.owner}?size=96`,
    licenseName: doc.licenseName,
    firmwares: doc.firmwares,
    tags: doc.tags,
    latestTag: doc.latestTag,
    latestReleaseTitle: doc.latestReleaseTitle,
    latestReleaseAt: doc.latestReleaseAt,
    latestAssetName: doc.latestAssetName,
    latestAssetUrl: doc.latestAssetUrl,
    latestAssetSha256: doc.latestAssetSha256,
    latestAssetSize: doc.latestAssetSize,
    upVotes: doc.upVotes,
    downVotes: doc.downVotes,
    recommendedScore: doc.recommendedScore,
    isRecommended: doc.isRecommended,
    syncStatus: doc.syncStatus,
    lastSyncedAt: doc.lastSyncedAt,
    submittedBy: doc.submittedBy,
  };
}

type SortBy = "recommended" | "stars" | "recent" | "votes";

function sortRepos(items: Doc<"repositories">[], sortBy: SortBy): Doc<"repositories">[] {
  return [...items].sort((a, b) => {
    if (sortBy === "stars") {
      return b.stars - a.stars || b.recommendedScore - a.recommendedScore;
    }
    if (sortBy === "recent") {
      const aTime = a.latestReleaseAt ?? a.lastSyncedAt ?? a._creationTime;
      const bTime = b.latestReleaseAt ?? b.lastSyncedAt ?? b._creationTime;
      return bTime - aTime || b.recommendedScore - a.recommendedScore;
    }
    if (sortBy === "votes") {
      const aNet = a.upVotes - a.downVotes;
      const bNet = b.upVotes - b.downVotes;
      return bNet - aNet || b.upVotes - a.upVotes || b.recommendedScore - a.recommendedScore;
    }
    return b.recommendedScore - a.recommendedScore || b.stars - a.stars;
  });
}

export const listPublic = query({
  args: {
    category: v.optional(categoryValidator),
    search: v.optional(v.string()),
    firmware: v.optional(v.string()),
    recommendedOnly: v.optional(v.boolean()),
    sortBy: v.optional(
      v.union(
        v.literal("recommended"),
        v.literal("stars"),
        v.literal("recent"),
        v.literal("votes"),
      ),
    ),
    limit: v.optional(v.number()),
  },
  returns: v.array(publicRepoCardValidator),
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(100, args.limit ?? 60));
    const sortBy: SortBy = args.sortBy ?? "recommended";
    const searchTerm = args.search?.trim();
    const fetchCap = Math.min(250, Math.max(limit * 3, 120));

    let candidates: Doc<"repositories">[];

    let ordered: Doc<"repositories">[];

    if (searchTerm) {
      const parsedSearch = parseSearchQuery(searchTerm);
      if (parsedSearch.tokens.length === 0) {
        return [];
      }

      if (args.category) {
        const category = args.category;
        candidates = await ctx.db
          .query("repositories")
          .withIndex("by_category_score", (q) => q.eq("category", category))
          .order("desc")
          .take(300);
      } else {
        candidates = await ctx.db
          .query("repositories")
          .withIndex("by_recommended_score")
          .order("desc")
          .take(300);
      }

      const firmwareFilter = args.firmware?.trim();
      const applyFirmwareFilter =
        Boolean(firmwareFilter) &&
        firmwareFilter?.toLowerCase() !== "todos" &&
        firmwareFilter?.toLowerCase() !== "all";

      const ranked: Array<{ repo: Doc<"repositories">; relevance: number }> = [];
      for (const repo of candidates) {
        if (args.category && repo.category !== args.category) continue;
        if (args.recommendedOnly && !repo.isRecommended) continue;
        if (applyFirmwareFilter && firmwareFilter) {
          const lowerFw = firmwareFilter.toLowerCase();
          if (!repo.firmwares.some((fw) => fw.toLowerCase() === lowerFw)) continue;
        }

        const relevance = scoreRepositorySearch(repo, parsedSearch);
        if (relevance > 0) {
          ranked.push({ repo, relevance });
        }
      }

      ranked.sort((a, b) => {
        if (b.relevance !== a.relevance) return b.relevance - a.relevance;
        return sortRepos([a.repo, b.repo], sortBy)[0]._id === a.repo._id ? -1 : 1;
      });
      ordered = ranked.map((entry) => entry.repo);
    } else {
      if (args.category && sortBy === "recommended") {
        const category = args.category;
        candidates = await ctx.db
          .query("repositories")
          .withIndex("by_category_score", (q) => q.eq("category", category))
          .order("desc")
          .take(fetchCap);
      } else if (sortBy === "stars") {
        candidates = await ctx.db
          .query("repositories")
          .withIndex("by_stars")
          .order("desc")
          .take(fetchCap);
      } else if (sortBy === "recent") {
        candidates = await ctx.db
          .query("repositories")
          .withIndex("by_latest_release")
          .order("desc")
          .take(fetchCap);
      } else {
        candidates = await ctx.db
          .query("repositories")
          .withIndex("by_recommended_score")
          .order("desc")
          .take(fetchCap);
      }

      const firmwareFilter = args.firmware?.trim();
      const applyFirmwareFilter =
        Boolean(firmwareFilter) &&
        firmwareFilter?.toLowerCase() !== "todos" &&
        firmwareFilter?.toLowerCase() !== "all";

      const filtered = candidates.filter((repo) => {
        if (args.category && repo.category !== args.category) return false;
        if (args.recommendedOnly && !repo.isRecommended) return false;
        if (applyFirmwareFilter && firmwareFilter) {
          const lowerFw = firmwareFilter.toLowerCase();
          const matchesFw = repo.firmwares.some((fw) => fw.toLowerCase() === lowerFw);
          if (!matchesFw) return false;
        }
        return true;
      });

      ordered = sortRepos(filtered, sortBy);
    }

    const deduped: Doc<"repositories">[] = [];
    const seenSlugs = new Set<string>();
    const seenGithubIds = new Set<number>();

    for (const repo of ordered) {
      if (seenSlugs.has(repo.canonicalSlug)) continue;
      if (typeof repo.githubRepoId === "number" && seenGithubIds.has(repo.githubRepoId)) continue;
      seenSlugs.add(repo.canonicalSlug);
      if (typeof repo.githubRepoId === "number") {
        seenGithubIds.add(repo.githubRepoId);
      }
      deduped.push(repo);
      if (deduped.length >= limit) break;
    }

    return deduped.map(toPublicRepoCard);
  },
});

export const getBySlug = query({
  args: {
    canonicalSlug: v.string(),
  },
  returns: v.union(
    v.null(),
    v.object({
      repository: v.object({
        _id: v.id("repositories"),
        canonicalSlug: v.string(),
        owner: v.string(),
        name: v.string(),
        displayName: v.string(),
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
        latestTag: v.optional(v.string()),
        latestReleaseTitle: v.optional(v.string()),
        latestReleaseNotes: v.optional(v.string()),
        latestReleaseAt: v.optional(v.number()),
        latestAssetName: v.optional(v.string()),
        latestAssetUrl: v.optional(v.string()),
        latestAssetSha256: v.optional(v.string()),
        latestAssetSize: v.optional(v.number()),
        upVotes: v.number(),
        downVotes: v.number(),
        recommendedScore: v.number(),
        isRecommended: v.boolean(),
        syncStatus: syncStatusValidator,
        lastSyncedAt: v.optional(v.number()),
        submittedBy: v.union(v.literal("seed"), v.literal("manifest"), v.literal("community")),
      }),
      releases: v.array(
        v.object({
          _id: v.id("releases"),
          tagName: v.string(),
          title: v.string(),
          notes: v.string(),
          htmlUrl: v.string(),
          publishedAt: v.number(),
          isPrerelease: v.boolean(),
        }),
      ),
      assets: v.array(
        v.object({
          _id: v.id("releaseAssets"),
          releaseId: v.id("releases"),
          name: v.string(),
          downloadUrl: v.string(),
          sizeBytes: v.number(),
          sha256: v.optional(v.string()),
          kind: assetKindValidator,
          firmwareHint: v.optional(v.string()),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const normalized =
      extractGitHubSlug(args.canonicalSlug) ?? args.canonicalSlug.trim().toLowerCase();
    const direct = await ctx.db
      .query("repositories")
      .withIndex("by_canonical_slug", (q) => q.eq("canonicalSlug", normalized))
      .unique();
    const alias = direct
      ? null
      : await ctx.db
          .query("repoAliases")
          .withIndex("by_alias_slug", (q) => q.eq("aliasSlug", normalized))
          .unique();
    const repo = direct ?? (alias ? await ctx.db.get(alias.canonicalRepoId) : null);

    if (!repo) return null;

    const releases = await ctx.db
      .query("releases")
      .withIndex("by_repo_published", (q) => q.eq("repoId", repo._id))
      .order("desc")
      .take(10);

    const assetGroups = await Promise.all(
      releases.map((rel) =>
        ctx.db
          .query("releaseAssets")
          .withIndex("by_release", (q) => q.eq("releaseId", rel._id))
          .take(50),
      ),
    );
    const assets = assetGroups.flat();

    return {
      repository: {
        ...toPublicRepoCard(repo),
        latestReleaseNotes: repo.latestReleaseNotes,
      },
      releases: releases.map((rel) => ({
        _id: rel._id,
        tagName: rel.tagName,
        title: rel.title,
        notes: rel.notes,
        htmlUrl: rel.htmlUrl,
        publishedAt: rel.publishedAt,
        isPrerelease: rel.isPrerelease,
      })),
      assets: assets.map((asset) => ({
        _id: asset._id,
        releaseId: asset.releaseId,
        name: asset.name,
        downloadUrl: asset.downloadUrl,
        sizeBytes: asset.sizeBytes,
        sha256: asset.sha256,
        kind: asset.kind,
        firmwareHint: asset.firmwareHint,
      })),
    };
  },
});

export const listBySlugs = query({
  args: {
    slugs: v.array(v.string()),
  },
  returns: v.array(
    v.object({
      _id: v.id("repositories"),
      canonicalSlug: v.string(),
      displayName: v.string(),
      category: categoryValidator,
      latestTag: v.optional(v.string()),
      latestReleaseAt: v.optional(v.number()),
      latestAssetName: v.optional(v.string()),
      latestAssetUrl: v.optional(v.string()),
      latestAssetSha256: v.optional(v.string()),
      recommendedScore: v.number(),
      isRecommended: v.boolean(),
      syncStatus: syncStatusValidator,
    }),
  ),
  handler: async (ctx, args) => {
    const uniqueSlugs: string[] = [];
    const seen = new Set<string>();

    for (const raw of args.slugs.slice(0, 50)) {
      const slug = extractGitHubSlug(raw) ?? raw.trim().toLowerCase();
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      uniqueSlugs.push(slug);
    }

    const results = [];
    const seenRepoIds = new Set<string>();
    for (const slug of uniqueSlugs) {
      const direct = await ctx.db
        .query("repositories")
        .withIndex("by_canonical_slug", (q) => q.eq("canonicalSlug", slug))
        .unique();
      const alias = direct
        ? null
        : await ctx.db
            .query("repoAliases")
            .withIndex("by_alias_slug", (q) => q.eq("aliasSlug", slug))
            .unique();
      const repo = direct ?? (alias ? await ctx.db.get(alias.canonicalRepoId) : null);
      if (!repo || seenRepoIds.has(repo._id)) continue;
      seenRepoIds.add(repo._id);
      results.push({
        _id: repo._id,
        canonicalSlug: repo.canonicalSlug,
        displayName: repo.displayName,
        category: repo.category,
        latestTag: repo.latestTag,
        latestReleaseAt: repo.latestReleaseAt,
        latestAssetName: repo.latestAssetName,
        latestAssetUrl: repo.latestAssetUrl,
        latestAssetSha256: repo.latestAssetSha256,
        recommendedScore: repo.recommendedScore,
        isRecommended: repo.isRecommended,
        syncStatus: repo.syncStatus,
      });
    }

    return results;
  },
});

export const getCatalogStats = query({
  args: {},
  returns: v.object({
    totalRepos: v.number(),
    recommendedCount: v.number(),
    lastSyncedAt: v.union(v.number(), v.null()),
  }),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("repositories")
      .withIndex("by_recommended_score")
      .order("desc")
      .take(500);

    let recommendedCount = 0;
    let lastSyncedAt: number | null = null;

    for (const row of rows) {
      if (row.isRecommended) recommendedCount += 1;
      if (typeof row.lastSyncedAt === "number") {
        if (lastSyncedAt === null || row.lastSyncedAt > lastSyncedAt) {
          lastSyncedAt = row.lastSyncedAt;
        }
      }
    }

    return {
      totalRepos: rows.length,
      recommendedCount,
      lastSyncedAt,
    };
  },
});

export const suggestRepository = mutation({
  args: {
    repoInput: v.string(),
    category: v.optional(categoryValidator),
    firmwares: v.optional(v.array(v.string())),
  },
  returns: v.object({
    status: v.union(v.literal("created"), v.literal("existing")),
    canonicalSlug: v.string(),
    repoId: v.id("repositories"),
  }),
  handler: async (ctx, args) => {
    const canonicalSlug = extractGitHubSlug(args.repoInput);
    if (!canonicalSlug) {
      throw new ConvexError("Invalid GitHub repository URL or owner/repo slug.");
    }

    const rate = await rateLimiter.limit(ctx, "suggestRepo", { key: "global" });
    if (!rate.ok) {
      throw new ConvexError("Submission rate limit reached. Please try again later.");
    }

    const directExisting = await ctx.db
      .query("repositories")
      .withIndex("by_canonical_slug", (q) => q.eq("canonicalSlug", canonicalSlug))
      .unique();
    const aliasMatch = directExisting
      ? null
      : await ctx.db
          .query("repoAliases")
          .withIndex("by_alias_slug", (q) => q.eq("aliasSlug", canonicalSlug))
          .unique();
    const existing =
      directExisting ?? (aliasMatch ? await ctx.db.get(aliasMatch.canonicalRepoId) : null);

    if (existing) {
      return {
        status: "existing" as const,
        canonicalSlug: existing.canonicalSlug,
        repoId: existing._id,
      };
    }

    const [owner, name] = canonicalSlug.split("/");
    const category = args.category ?? "other";
    const firmwares = normalizeFirmwares(args.firmwares ?? []);
    const description = "Repositório sugerido pela comunidade; aguardando sincronização.";
    const tags: string[] = [];

    const repoId = await ctx.db.insert("repositories", {
      canonicalSlug,
      owner,
      name,
      displayName: name,
      description,
      searchText: [canonicalSlug, name, description, category, ...firmwares].join(" ").toLowerCase(),
      repoUrl: `https://github.com/${canonicalSlug}`,
      category,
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
      submittedBy: "community",
    });

    const existingSource = await ctx.db
      .query("syncSources")
      .withIndex("by_url_or_slug", (q) => q.eq("urlOrSlug", canonicalSlug))
      .unique();

    if (!existingSource) {
      await ctx.db.insert("syncSources", {
        kind: "github_repo",
        urlOrSlug: canonicalSlug,
        label: name,
        enabled: true,
        defaultCategory: category,
        lastStatus: "queued",
      });
    }

    await ctx.scheduler.runAfter(0, internal.sync.syncSingleRepoById, { repoId });

    return {
      status: "created" as const,
      canonicalSlug,
      repoId,
    };
  },
});

export const listForFeed = query({
  args: {
    limit: v.optional(v.number()),
  },
  returns: v.array(
    v.object({
      name: v.string(),
      canonicalSlug: v.string(),
      description: v.string(),
      version: v.string(),
      category: categoryValidator,
      firmwares: v.array(v.string()),
      author: v.string(),
      repoUrl: v.string(),
      downloadUrl: v.string(),
      assetName: v.optional(v.string()),
      sha256: v.union(v.string(), v.null()),
      sizeBytes: v.union(v.number(), v.null()),
      updatedAt: v.number(),
      stars: v.number(),
      recommended: v.boolean(),
      recommendedScore: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(200, args.limit ?? 100));
    const repos = await ctx.db
      .query("repositories")
      .withIndex("by_recommended_score")
      .order("desc")
      .take(limit);

    const payloads = [];
    for (const repo of repos) {
      if (!repo.latestAssetUrl) continue;
      payloads.push({
        name: repo.displayName,
        canonicalSlug: repo.canonicalSlug,
        description: repo.description,
        version: repo.latestTag ?? "latest",
        category: repo.category,
        firmwares: repo.firmwares,
        author: repo.owner,
        repoUrl: repo.repoUrl,
        downloadUrl: repo.latestAssetUrl,
        assetName: repo.latestAssetName,
        sha256: repo.latestAssetSha256 ?? null,
        sizeBytes: repo.latestAssetSize ?? null,
        updatedAt: repo.latestReleaseAt ?? repo.lastSyncedAt ?? repo._creationTime,
        stars: repo.stars,
        recommended: repo.isRecommended,
        recommendedScore: repo.recommendedScore,
      });
    }

    return payloads;
  },
});
