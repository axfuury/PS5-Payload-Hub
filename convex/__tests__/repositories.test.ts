/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import schema from "../schema";
import { api, internal } from "../_generated/api";
import {
  extractLogoFromReadme,
  extractSha256FromReleaseBody,
  fetchGitHubRepoAndReleases,
  parseManifestPayloadsJson,
  resolveProjectLogoUrl,
} from "../lib/github";

const modules = import.meta.glob("../**/*.ts");

function createTestHarness() {
  const t = convexTest(schema, modules);
  rateLimiterTest.register(t);
  return t;
}

describe("convex repositories & sync", () => {
  it("suggestRepository validates GitHub URLs, rejects non-GitHub URLs, and deduplicates canonical slugs", async () => {
    const t = createTestHarness();

    await expect(
      t.mutation(api.repositories.suggestRepository, {
        repoInput: "https://gitlab.com/user/payload",
      }),
    ).rejects.toThrow();

    await expect(
      t.mutation(api.repositories.suggestRepository, {
        repoInput: "not-a-valid-repo",
      }),
    ).rejects.toThrow();

    const first = await t.mutation(api.repositories.suggestRepository, {
      repoInput: "https://github.com/PS5-Payload-Dev/elfldr",
      category: "loaders",
      firmwares: ["4.51", "4.03"],
    });

    expect(first.status).toBe("created");
    expect(first.canonicalSlug).toBe("ps5-payload-dev/elfldr");

    const duplicateWithReleases = await t.mutation(api.repositories.suggestRepository, {
      repoInput: "https://github.com/ps5-payload-dev/ELFLDR/releases/tag/v0.19",
    });

    expect(duplicateWithReleases.status).toBe("existing");
    expect(duplicateWithReleases.canonicalSlug).toBe("ps5-payload-dev/elfldr");
    expect(duplicateWithReleases.repoId).toBe(first.repoId);

    const detail = await t.query(api.repositories.getBySlug, {
      canonicalSlug: "ps5-payload-dev/elfldr",
    });
    expect(detail).not.toBeNull();
    expect(detail?.repository.firmwares).toEqual(["4.03", "4.51"]);
    expect(detail?.repository.category).toBe("loaders");
  });

  it("upsertSyncedRepo preserves existing upVotes and downVotes and computes isRecommended", async () => {
    const t = createTestHarness();
    const now = Date.now();

    const suggested = await t.mutation(api.repositories.suggestRepository, {
      repoInput: "john-tornblom/ps5-payload-ftpsrv",
      category: "servers",
    });

    await t.run(async (ctx) => {
      await ctx.db.patch(suggested.repoId, {
        upVotes: 25,
        downVotes: 1,
      });
    });

    await t.mutation(internal.sync.upsertSyncedRepo, {
      canonicalSlug: "john-tornblom/ps5-payload-ftpsrv",
      owner: "john-tornblom",
      name: "ps5-payload-ftpsrv",
      displayName: "ps5-payload-ftpsrv",
      description: "FTP server payload for PS5",
      repoUrl: "https://github.com/john-tornblom/ps5-payload-ftpsrv",
      category: "servers",
      stars: 420,
      forks: 35,
      openIssues: 2,
      defaultBranch: "main",
      sourceOpen: true,
      licenseName: "GPL-3.0",
      firmwares: ["4.03", "4.51"],
      tags: ["ftp", "server", "ps5"],
      etag: 'W/"abc123"',
      releases: [
        {
          tagName: "v0.10",
          title: "v0.10",
          notes: "SHA256 ftpsrv-ps5.elf: " + "a".repeat(64),
          htmlUrl: "https://github.com/john-tornblom/ps5-payload-ftpsrv/releases/tag/v0.10",
          publishedAt: now - 3 * 24 * 60 * 60 * 1000,
          isPrerelease: false,
          assets: [
            {
              name: "ftpsrv-ps5.elf",
              downloadUrl:
                "https://github.com/john-tornblom/ps5-payload-ftpsrv/releases/download/v0.10/ftpsrv-ps5.elf",
              sizeBytes: 65536,
              sha256: "a".repeat(64),
              kind: "elf",
            },
          ],
        },
      ],
    });

    const detail = await t.query(api.repositories.getBySlug, {
      canonicalSlug: "john-tornblom/ps5-payload-ftpsrv",
    });

    expect(detail).not.toBeNull();
    expect(detail?.repository.upVotes).toBe(25);
    expect(detail?.repository.downVotes).toBe(1);
    expect(detail?.repository.isRecommended).toBe(true);
    expect(detail?.repository.recommendedScore).toBeGreaterThanOrEqual(65);
    expect(detail?.repository.latestAssetName).toBe("ftpsrv-ps5.elf");
    expect(detail?.repository.latestAssetSha256).toBe("a".repeat(64));
    expect(detail?.releases).toHaveLength(1);
    expect(detail?.assets).toHaveLength(1);
  });

  it("listPublic filters by category, firmware, recommendedOnly, and sorts properly", async () => {
    const t = createTestHarness();
    const now = Date.now();

    await t.mutation(internal.sync.upsertSyncedRepo, {
      canonicalSlug: "etahen/etahen",
      owner: "etahen",
      name: "etahen",
      displayName: "etaHEN",
      description: "All-in-one homebrew enabler",
      repoUrl: "https://github.com/etaHEN/etaHEN",
      category: "homebrew",
      stars: 1200,
      forks: 90,
      openIssues: 12,
      defaultBranch: "main",
      sourceOpen: true,
      firmwares: ["4.03", "4.51"],
      tags: ["homebrew", "hen"],
      releases: [
        {
          tagName: "v1.9b",
          title: "etaHEN 1.9b",
          notes: "Release notes",
          htmlUrl: "https://github.com/etaHEN/etaHEN/releases/tag/v1.9b",
          publishedAt: now - 2 * 24 * 60 * 60 * 1000,
          isPrerelease: false,
          assets: [
            {
              name: "etaHEN.bin",
              downloadUrl: "https://github.com/etaHEN/etaHEN/releases/download/v1.9b/etaHEN.bin",
              sizeBytes: 250000,
              sha256: "b".repeat(64),
              kind: "bin",
            },
          ],
        },
      ],
    });

    await t.mutation(internal.sync.upsertSyncedRepo, {
      canonicalSlug: "ps5-payload-dev/elfldr",
      owner: "ps5-payload-dev",
      name: "elfldr",
      displayName: "elfldr",
      description: "ELF payload loader daemon",
      repoUrl: "https://github.com/ps5-payload-dev/elfldr",
      category: "loaders",
      stars: 600,
      forks: 40,
      openIssues: 1,
      defaultBranch: "main",
      sourceOpen: true,
      firmwares: ["4.51", "5.xx"],
      tags: ["loader", "elf"],
      releases: [
        {
          tagName: "v0.19",
          title: "v0.19",
          notes: "Release notes",
          htmlUrl: "https://github.com/ps5-payload-dev/elfldr/releases/tag/v0.19",
          publishedAt: now - 10 * 24 * 60 * 60 * 1000,
          isPrerelease: false,
          assets: [
            {
              name: "elfldr-ps5.elf",
              downloadUrl:
                "https://github.com/ps5-payload-dev/elfldr/releases/download/v0.19/elfldr-ps5.elf",
              sizeBytes: 42000,
              kind: "elf",
            },
          ],
        },
      ],
    });

    await t.mutation(internal.sync.upsertSyncedRepo, {
      canonicalSlug: "community/experimental-tool",
      owner: "community",
      name: "experimental-tool",
      displayName: "experimental-tool",
      description: "Tiny experimental utility",
      repoUrl: "https://github.com/community/experimental-tool",
      category: "tools",
      stars: 4,
      forks: 0,
      openIssues: 0,
      defaultBranch: "main",
      sourceOpen: true,
      firmwares: ["5.xx"],
      tags: ["tool"],
      releases: [
        {
          tagName: "v0.1",
          title: "v0.1",
          notes: "Initial",
          htmlUrl: "https://github.com/community/experimental-tool/releases/tag/v0.1",
          publishedAt: now - 1 * 24 * 60 * 60 * 1000,
          isPrerelease: true,
          assets: [],
        },
      ],
    });

    const loaders = await t.query(api.repositories.listPublic, {
      category: "loaders",
    });
    expect(loaders.map((r) => r.canonicalSlug)).toEqual(["ps5-payload-dev/elfldr"]);

    const fw451 = await t.query(api.repositories.listPublic, {
      firmware: "4.51",
      sortBy: "stars",
    });
    expect(fw451.map((r) => r.canonicalSlug)).toEqual([
      "etahen/etahen",
      "ps5-payload-dev/elfldr",
    ]);

    const recommended = await t.query(api.repositories.listPublic, {
      recommendedOnly: true,
      sortBy: "recommended",
    });
    expect(recommended.every((r) => r.isRecommended)).toBe(true);
    expect(recommended.map((r) => r.canonicalSlug)).not.toContain("community/experimental-tool");

    const recent = await t.query(api.repositories.listPublic, {
      sortBy: "recent",
    });
    expect(recent[0]?.canonicalSlug).toBe("community/experimental-tool");
  });

  it("listBySlugs returns matching watchlist summaries and listForFeed formats payload feed", async () => {
    const t = createTestHarness();

    await t.mutation(internal.sync.seedDefaultSources, {});

    const statsBeforeSync = await t.query(api.repositories.getCatalogStats, {});
    expect(statsBeforeSync.totalRepos).toBeGreaterThanOrEqual(8);

    const fpsUnlocker = await t.query(api.repositories.getBySlug, {
      canonicalSlug: "hsgod/ps5-fpsunlocker-gta6",
    });
    expect(fpsUnlocker?.repository.category).toBe("game_patches");

    const watchlist = await t.query(api.repositories.listBySlugs, {
      slugs: ["PS5-Payload-Dev/elfldr", "etaHEN/etaHEN", "nonexistent/repo"],
    });
    expect(watchlist.map((item) => item.canonicalSlug)).toEqual([
      "ps5-payload-dev/elfldr",
      "etahen/etahen",
    ]);

    await t.mutation(internal.sync.upsertSyncedRepo, {
      canonicalSlug: "ps5-payload-dev/elfldr",
      owner: "ps5-payload-dev",
      name: "elfldr",
      displayName: "elfldr",
      description: "PS5 ELF payload loader",
      repoUrl: "https://github.com/ps5-payload-dev/elfldr",
      category: "loaders",
      stars: 500,
      forks: 30,
      openIssues: 0,
      defaultBranch: "main",
      sourceOpen: true,
      firmwares: ["4.03", "4.51"],
      tags: ["loader"],
      releases: [
        {
          tagName: "v0.19",
          title: "v0.19",
          notes: "Release",
          htmlUrl: "https://github.com/ps5-payload-dev/elfldr/releases/tag/v0.19",
          publishedAt: Date.now() - 1000,
          isPrerelease: false,
          assets: [
            {
              name: "elfldr.elf",
              downloadUrl:
                "https://github.com/ps5-payload-dev/elfldr/releases/download/v0.19/elfldr.elf",
              sizeBytes: 32768,
              sha256: "c".repeat(64),
              kind: "elf",
            },
          ],
        },
      ],
    });

    const feed = await t.query(api.repositories.listForFeed, {});
    expect(feed).toHaveLength(1);
    expect(feed[0]?.canonicalSlug).toBe("ps5-payload-dev/elfldr");
    expect(feed[0]?.downloadUrl).toContain("elfldr.elf");
    expect(feed[0]?.sha256).toBe("c".repeat(64));
  });

  it("parseManifestPayloadsJson extracts and deduplicates canonical GitHub slugs from mirror manifests", () => {
    const entries = parseManifestPayloadsJson({
      payloads: [
        {
          name: "FTP Server",
          filename: "ftpsrv.elf",
          version: "v0.10",
          last_update: "2026-11-20",
          checksum: "f".repeat(64),
          source: "https://github.com/john-tornblom/ps5-payload-ftpsrv/releases",
          source_direct: "https://github.com/john-tornblom/ps5-payload-ftpsrv/releases/download/v0.10/ftpsrv.elf",
          url: "https://github.com/itsPLK/ps5-payloads-mirror/releases/download/payloads-mirror/ftpsrv.elf",
          category: "Servers",
          firmwares: ["4.03", "4.51"],
        },
        {
          name: "FTP Server Duplicate",
          repo: "John-Tornblom/ps5-payload-ftpsrv",
        },
        {
          name: "Non-GitHub",
          url: "https://example.com/payload.elf",
        },
      ],
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      canonicalSlug: "john-tornblom/ps5-payload-ftpsrv",
      displayName: "FTP Server",
      category: "servers",
      firmwares: ["4.03", "4.51"],
      latestTag: "v0.10",
      latestAssetName: "ftpsrv.elf",
      latestAssetUrl:
        "https://github.com/john-tornblom/ps5-payload-ftpsrv/releases/download/v0.10/ftpsrv.elf",
      latestAssetSha256: "f".repeat(64),
    });
  });

  it("extractSha256FromReleaseBody and fetchGitHubRepoAndReleases handle sidecars, 304, 403/429, and 404", async () => {
    const bodyHash = "d".repeat(64);
    const sidecarHash = "e".repeat(64);
    const body = `## Checksums\n- \`ftpsrv.elf\`: \`${bodyHash}\``;
    expect(extractSha256FromReleaseBody(body, "ftpsrv.elf")).toBe(bodyHash);

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "https://api.github.com/repos/ps5-payload-dev/elfldr") {
        return new Response(
          JSON.stringify({
            name: "elfldr",
            owner: { login: "ps5-payload-dev" },
            description: "PS5 ELF loader for fw 4.03-4.51",
            html_url: "https://github.com/ps5-payload-dev/elfldr",
            stargazers_count: 500,
            forks_count: 30,
            open_issues_count: 2,
            default_branch: "main",
            private: false,
            license: { spdx_id: "GPL-3.0" },
            topics: ["ps5", "loader"],
          }),
          { status: 200, headers: { etag: 'W/"etag-1"' } },
        );
      }
      if (url === "https://api.github.com/repos/ps5-payload-dev/elfldr/releases?per_page=5") {
        return new Response(
          JSON.stringify([
            {
              tag_name: "v0.19",
              name: "v0.19",
              body: "Release notes",
              html_url: "https://github.com/ps5-payload-dev/elfldr/releases/tag/v0.19",
              published_at: "2026-10-01T00:00:00Z",
              prerelease: false,
              draft: false,
              assets: [
                {
                  name: "elfldr.elf",
                  browser_download_url: "https://example.com/elfldr.elf",
                  size: 32000,
                },
                {
                  name: "elfldr.elf.sha256",
                  browser_download_url: "https://example.com/elfldr.elf.sha256",
                  size: 65,
                },
              ],
            },
          ]),
          { status: 200 },
        );
      }
      if (url === "https://example.com/elfldr.elf.sha256") {
        return new Response(`${sidecarHash}  elfldr.elf\n`, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    };

    const okResult = await fetchGitHubRepoAndReleases("ps5-payload-dev/elfldr", {
      fetchFn: mockFetch,
    });
    expect(okResult.status).toBe("ok");
    if (okResult.status === "ok") {
      expect(okResult.data.etag).toBe('W/"etag-1"');
      expect(okResult.data.releases[0]?.assets[0]?.sha256).toBe(sidecarHash);
    }

    const notModifiedResult = await fetchGitHubRepoAndReleases("ps5-payload-dev/elfldr", {
      etag: 'W/"etag-1"',
      fetchFn: async () => new Response(null, { status: 304 }),
    });
    expect(notModifiedResult.status).toBe("not_modified");

    const rateLimitedResult = await fetchGitHubRepoAndReleases("ps5-payload-dev/elfldr", {
      fetchFn: async () =>
        new Response("rate limit", { status: 403, headers: { "retry-after": "60" } }),
    });
    expect(rateLimitedResult.status).toBe("rate_limited");

    const notFoundResult = await fetchGitHubRepoAndReleases("ps5-payload-dev/missing", {
      fetchFn: async () => new Response("missing", { status: 404 }),
    });
    expect(notFoundResult.status).toBe("not_found");
  });

  it("extractLogoFromReadme skips badges/donations/screenshots and resolves real project icons", () => {
    const neoReadme = `# NeoEnabler\n\n<p align="center"><img src="assets/icon0.png" width="128" alt="NeoEnabler"></p>\n\n![Games](docs/panel-games.jpg)`;
    expect(extractLogoFromReadme(neoReadme, "gasb07/neoenabler", "main")).toBe(
      "https://raw.githubusercontent.com/gasb07/neoenabler/main/assets/icon0.png",
    );

    const noisyReadme = [
      "[![Release](https://img.shields.io/github/v/release/phantomptr/ps5upload)](https://github.com)",
      "[![Ko-fi](https://storage.ko-fi.com/cdn/kofi3.png)](https://ko-fi.com/foo)",
      "![Banner](branding/lockup-horizontal-white.png)",
      "![Preview](docs/screenshot-main.png)",
      '<img src="logo.png" alt="PS5Upload" width="440" />',
    ].join("\n");
    expect(extractLogoFromReadme(noisyReadme, "phantomptr/ps5upload", "main")).toBe(
      "https://raw.githubusercontent.com/phantomptr/ps5upload/main/logo.png",
    );

    const badgeOnlyReadme =
      "![License](https://img.shields.io/badge/license-MIT-green)\n![Demo](docs/demo-screen.png)\n![UI](docs/webui.png)\n![Notice](notification.png)";
    expect(extractLogoFromReadme(badgeOnlyReadme, "owner/repo", "main")).toBeUndefined();

    const pictureDarkReadme = `<picture><source media="(prefers-color-scheme: dark)" srcset="branding/logo-white.png" /><img src="logo.png" /></picture>`;
    expect(extractLogoFromReadme(pictureDarkReadme, "owner/repo", "main")).toBe(
      "https://raw.githubusercontent.com/owner/repo/main/branding/logo-white.png",
    );
  });

  it("resolveProjectLogoUrl follows standard icon paths -> README -> owner avatar fallback", async () => {
    const fromDarkBrandingIcon = await resolveProjectLogoUrl({
      canonicalSlug: "phantomptr/ps5upload",
      defaultBranch: "main",
      ownerAvatarUrl: "https://avatars.githubusercontent.com/u/10?v=4",
      fetchFn: async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (
          url.endsWith("/branding/png/icon-dark-1024.png") ||
          url.endsWith("/logo.png")
        ) {
          return new Response(null, { status: 200, headers: { "content-type": "image/png" } });
        }
        return new Response(null, { status: 404 });
      },
    });
    expect(fromDarkBrandingIcon).toBe(
      "https://raw.githubusercontent.com/phantomptr/ps5upload/main/branding/png/icon-dark-1024.png",
    );

    const fromStandardPath = await resolveProjectLogoUrl({
      canonicalSlug: "gasb07/neoenabler",
      defaultBranch: "main",
      ownerAvatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      fetchFn: async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.endsWith("/assets/icon0.png")) {
          return new Response(null, { status: 200, headers: { "content-type": "image/png" } });
        }
        return new Response(null, { status: 404 });
      },
    });
    expect(fromStandardPath).toBe(
      "https://raw.githubusercontent.com/gasb07/neoenabler/main/assets/icon0.png",
    );

    const fromReadme = await resolveProjectLogoUrl({
      canonicalSlug: "dev/my-tool",
      defaultBranch: "main",
      ownerAvatarUrl: "https://avatars.githubusercontent.com/u/2?v=4",
      fetchFn: async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.endsWith("/README.md")) {
          return new Response('![App](./media/app-icon.png)\n', { status: 200 });
        }
        if (url.endsWith("/media/app-icon.png")) {
          return new Response(null, { status: 200, headers: { "content-type": "image/png" } });
        }
        return new Response(null, { status: 404 });
      },
    });
    expect(fromReadme).toBe(
      "https://raw.githubusercontent.com/dev/my-tool/main/media/app-icon.png",
    );

    const fallbackAvatar = await resolveProjectLogoUrl({
      canonicalSlug: "dev/no-logo",
      defaultBranch: "main",
      ownerAvatarUrl: "https://avatars.githubusercontent.com/u/3?v=4",
      fetchFn: async () => new Response(null, { status: 404 }),
    });
    expect(fallbackAvatar).toBe("https://avatars.githubusercontent.com/u/3?v=4");
  });

  it("deduplicates renamed/redirected GitHub repos and records slug aliases", async () => {
    const t = createTestHarness();
    const now = Date.now();

    const canonicalId = await t.mutation(internal.sync.upsertSyncedRepo, {
      canonicalSlug: "itsplk/ps5-payload-manager",
      requestedSlug: "itsplk/ps5-payload-manager",
      githubRepoId: 1215068800,
      owner: "itsplk",
      name: "ps5-payload-manager",
      displayName: "ps5-payload-manager",
      description: "PS5 payload manager",
      repoUrl: "https://github.com/itsPLK/ps5-payload-manager",
      category: "homebrew",
      stars: 843,
      forks: 20,
      openIssues: 1,
      defaultBranch: "main",
      sourceOpen: true,
      firmwares: ["Todos"],
      tags: ["ps5"],
      releases: [],
    });

    await t.run(async (ctx) => {
      const legacyId = await ctx.db.insert("repositories", {
        canonicalSlug: "itsplk/pldmgr",
        owner: "itsplk",
        name: "pldmgr",
        displayName: "ps5-payload-manager",
        description: "Legacy alias row",
        searchText: "itsplk/pldmgr ps5-payload-manager",
        repoUrl: "https://github.com/itsPLK/pldmgr",
        category: "homebrew",
        stars: 843,
        forks: 20,
        openIssues: 1,
        defaultBranch: "main",
        sourceOpen: true,
        firmwares: ["Todos"],
        tags: [],
        upVotes: 1,
        downVotes: 0,
        recommendedScore: 60,
        isRecommended: false,
        syncStatus: "synced",
        lastSyncedAt: now,
        submittedBy: "manifest",
      });
      await ctx.db.insert("votes", {
        repoId: legacyId,
        voterHash: "voter-legacy-1",
        direction: "up",
        updatedAt: now,
      });

      await ctx.db.insert("syncSources", {
        kind: "github_repo",
        urlOrSlug: "itsplk/pldmgr",
        label: "pldmgr",
        enabled: true,
        lastStatus: "queued",
      });
    });

    const legacyBefore = await t.query(api.repositories.getBySlug, {
      canonicalSlug: "itsplk/pldmgr",
    });
    expect(legacyBefore).not.toBeNull();

    const mergedId = await t.mutation(internal.sync.upsertSyncedRepo, {
      sourceRepoId: legacyBefore!.repository._id,
      requestedSlug: "itsplk/pldmgr",
      canonicalSlug: "itsplk/ps5-payload-manager",
      githubRepoId: 1215068800,
      owner: "itsplk",
      name: "ps5-payload-manager",
      displayName: "ps5-payload-manager",
      description: "PS5 payload manager",
      repoUrl: "https://github.com/itsPLK/ps5-payload-manager",
      category: "homebrew",
      stars: 845,
      forks: 20,
      openIssues: 1,
      defaultBranch: "main",
      sourceOpen: true,
      firmwares: ["Todos"],
      tags: ["ps5"],
      releases: [],
    });

    expect(mergedId).toBe(canonicalId);

    const list = await t.query(api.repositories.listPublic, {});
    expect(list.filter((r) => r.displayName === "ps5-payload-manager")).toHaveLength(1);
    expect(list[0]?.upVotes).toBe(1);

    const viaAliasLookup = await t.query(api.repositories.getBySlug, {
      canonicalSlug: "itsplk/pldmgr",
    });
    expect(viaAliasLookup?.repository._id).toBe(canonicalId);
    expect(viaAliasLookup?.repository.canonicalSlug).toBe("itsplk/ps5-payload-manager");

    const suggestOldSlug = await t.mutation(api.repositories.suggestRepository, {
      repoInput: "https://github.com/itsPLK/pldmgr",
    });
    expect(suggestOldSlug.status).toBe("existing");
    expect(suggestOldSlug.repoId).toBe(canonicalId);
    expect(suggestOldSlug.canonicalSlug).toBe("itsplk/ps5-payload-manager");

    await t.mutation(internal.sync.ingestManifestRepos, {
      entries: [
        {
          canonicalSlug: "itsplk/pldmgr",
          displayName: "pldmgr",
          firmwares: ["Todos"],
        },
      ],
    });
    const listAfterManifest = await t.query(api.repositories.listPublic, {});
    expect(listAfterManifest).toHaveLength(1);
  });
});
