import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const categoryValidator = v.union(
  v.literal("tools"),
  v.literal("game_patches"),
  v.literal("loaders"),
  v.literal("servers"),
  v.literal("homebrew"),
  v.literal("other"),
);

export const syncStatusValidator = v.union(
  v.literal("queued"),
  v.literal("syncing"),
  v.literal("synced"),
  v.literal("failed"),
);

export const assetKindValidator = v.union(
  v.literal("elf"),
  v.literal("bin"),
  v.literal("patch"),
  v.literal("archive"),
  v.literal("other"),
);

export default defineSchema({
  repositories: defineTable({
    canonicalSlug: v.string(),
    owner: v.string(),
    name: v.string(),
    displayName: v.string(),
    description: v.string(),
    searchText: v.string(),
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
    githubRepoId: v.optional(v.number()),
    lastSyncedAt: v.optional(v.number()),
    etag: v.optional(v.string()),
    lastSyncError: v.optional(v.string()),
    submittedBy: v.union(v.literal("seed"), v.literal("manifest"), v.literal("community")),
  })
    .index("by_canonical_slug", ["canonicalSlug"])
    .index("by_github_repo_id", ["githubRepoId"])
    .index("by_recommended_score", ["recommendedScore"])
    .index("by_category_score", ["category", "recommendedScore"])
    .index("by_stars", ["stars"])
    .index("by_latest_release", ["latestReleaseAt"])
    .index("by_sync_status", ["syncStatus"])
    .searchIndex("search_repositories", {
      searchField: "searchText",
      filterFields: ["category", "isRecommended"],
    }),

  releases: defineTable({
    repoId: v.id("repositories"),
    tagName: v.string(),
    title: v.string(),
    notes: v.string(),
    htmlUrl: v.string(),
    publishedAt: v.number(),
    isPrerelease: v.boolean(),
  })
    .index("by_repo_published", ["repoId", "publishedAt"])
    .index("by_repo_tag", ["repoId", "tagName"]),

  releaseAssets: defineTable({
    repoId: v.id("repositories"),
    releaseId: v.id("releases"),
    name: v.string(),
    downloadUrl: v.string(),
    sizeBytes: v.number(),
    sha256: v.optional(v.string()),
    kind: assetKindValidator,
    firmwareHint: v.optional(v.string()),
  })
    .index("by_release", ["releaseId"])
    .index("by_repo", ["repoId"]),

  votes: defineTable({
    repoId: v.id("repositories"),
    voterHash: v.string(),
    direction: v.union(v.literal("up"), v.literal("down")),
    updatedAt: v.number(),
  })
    .index("by_repo_voter", ["repoId", "voterHash"])
    .index("by_repo", ["repoId"])
    .index("by_voter", ["voterHash"]),

  repoAliases: defineTable({
    aliasSlug: v.string(),
    canonicalRepoId: v.id("repositories"),
    canonicalSlug: v.string(),
  })
    .index("by_alias_slug", ["aliasSlug"])
    .index("by_canonical_repo", ["canonicalRepoId"]),

  syncSources: defineTable({
    kind: v.union(v.literal("manifest_json"), v.literal("github_repo")),
    urlOrSlug: v.string(),
    label: v.string(),
    enabled: v.boolean(),
    defaultCategory: v.optional(categoryValidator),
    lastSyncedAt: v.optional(v.number()),
    lastStatus: syncStatusValidator,
    lastError: v.optional(v.string()),
  })
    .index("by_url_or_slug", ["urlOrSlug"])
    .index("by_enabled", ["enabled"]),

  syncRuns: defineTable({
    sourceId: v.optional(v.id("syncSources")),
    trigger: v.union(v.literal("cron"), v.literal("manual"), v.literal("suggestion")),
    status: syncStatusValidator,
    startedAt: v.number(),
    finishedAt: v.optional(v.number()),
    processedCount: v.number(),
    errorMessage: v.optional(v.string()),
  }).index("by_started_at", ["startedAt"]),
});
