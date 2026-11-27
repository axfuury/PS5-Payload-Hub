/// <reference types="vite/client" />
import { register as registerRateLimiter } from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";

const modules = import.meta.glob(["../**/*.ts", "!../__tests__/**"]);

function createTestConvex() {
  const t = convexTest(schema, modules);
  registerRateLimiter(t);
  return t;
}

async function seedRepository(
  t: ReturnType<typeof createTestConvex>,
  overrides: Partial<{
    canonicalSlug: string;
    stars: number;
    upVotes: number;
    downVotes: number;
    sourceOpen: boolean;
    latestAssetSha256: string;
  }> = {},
): Promise<Id<"repositories">> {
  const slug = overrides.canonicalSlug ?? "ps5-payload-dev/ftpsrv";
  const [owner = "ps5-payload-dev", name = "ftpsrv"] = slug.split("/");
  return await t.run(async (ctx) => {
    return await ctx.db.insert("repositories", {
      canonicalSlug: slug,
      owner,
      name,
      displayName: name,
      description: "PS5 FTP server payload",
      searchText: `${slug} ${name} PS5 FTP server payload`,
      repoUrl: `https://github.com/${slug}`,
      category: "servers",
      stars: overrides.stars ?? 120,
      forks: 15,
      openIssues: 2,
      defaultBranch: "main",
      sourceOpen: overrides.sourceOpen ?? true,
      licenseName: "GPL-3.0",
      firmwares: ["4.03", "4.51"],
      tags: ["ftp", "elf"],
      latestTag: "v0.11",
      latestReleaseTitle: "v0.11",
      latestReleaseNotes: "Initial release",
      latestReleaseAt: Date.now() - 5 * 24 * 60 * 60 * 1000,
      latestAssetName: `${name}.elf`,
      latestAssetUrl: `https://github.com/${slug}/releases/download/v0.11/${name}.elf`,
      latestAssetSha256: overrides.latestAssetSha256 ?? "a".repeat(64),
      latestAssetSize: 65536,
      upVotes: overrides.upVotes ?? 0,
      downVotes: overrides.downVotes ?? 0,
      recommendedScore: 50,
      isRecommended: false,
      syncStatus: "synced",
      submittedBy: "seed",
    });
  });
}

describe("votes", () => {
  it("increments upVotes, updates recommendation, and returns activeVote 'up'", async () => {
    const t = createTestConvex();
    const repoId = await seedRepository(t);
    const clientToken = "device-token-alpha-1234";

    const result = await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken,
      direction: "up",
    });

    expect(result.activeVote).toBe("up");
    expect(result.upVotes).toBe(1);
    expect(result.downVotes).toBe(0);
    expect(result.recommendedScore).toBeGreaterThan(50);
    expect(typeof result.isRecommended).toBe("boolean");

    const repo = await t.run(async (ctx) => ctx.db.get(repoId));
    expect(repo?.upVotes).toBe(1);
    expect(repo?.downVotes).toBe(0);
    expect(repo?.recommendedScore).toBe(result.recommendedScore);
    expect(repo?.isRecommended).toBe(result.isRecommended);

    const myVotes = await t.query(api.votes.getMyVotes, { clientToken });
    expect(myVotes).toEqual({ [repoId]: "up" });
  });

  it("toggles off when clicking the same direction again", async () => {
    const t = createTestConvex();
    const repoId = await seedRepository(t);
    const clientToken = "device-token-toggle-1234";

    await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken,
      direction: "up",
    });

    const toggled = await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken,
      direction: "up",
    });

    expect(toggled.activeVote).toBeNull();
    expect(toggled.upVotes).toBe(0);
    expect(toggled.downVotes).toBe(0);

    const myVotes = await t.query(api.votes.getMyVotes, { clientToken });
    expect(myVotes).toEqual({});

    const storedVotes = await t.run(async (ctx) => ctx.db.query("votes").collect());
    expect(storedVotes).toHaveLength(0);
  });

  it("switches from up to down atomically", async () => {
    const t = createTestConvex();
    const repoId = await seedRepository(t);
    const clientToken = "device-token-switch-1234";

    await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken,
      direction: "up",
    });

    const switched = await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken,
      direction: "down",
    });

    expect(switched.activeVote).toBe("down");
    expect(switched.upVotes).toBe(0);
    expect(switched.downVotes).toBe(1);

    const repo = await t.run(async (ctx) => ctx.db.get(repoId));
    expect(repo?.upVotes).toBe(0);
    expect(repo?.downVotes).toBe(1);

    const myVotes = await t.query(api.votes.getMyVotes, { clientToken });
    expect(myVotes).toEqual({ [repoId]: "down" });
  });

  it("prevents duplicate votes from the same clientToken while allowing distinct tokens to vote independently", async () => {
    const t = createTestConvex();
    const repoId = await seedRepository(t);
    const tokenA = "device-token-user-aaaa";
    const tokenB = "device-token-user-bbbb";

    const firstA = await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken: tokenA,
      direction: "up",
    });
    expect(firstA.upVotes).toBe(1);

    const secondA = await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken: tokenA,
      direction: "up",
    });
    expect(secondA.upVotes).toBe(0);
    expect(secondA.activeVote).toBeNull();

    const thirdA = await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken: tokenA,
      direction: "up",
    });
    expect(thirdA.upVotes).toBe(1);
    expect(thirdA.activeVote).toBe("up");

    const firstB = await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken: tokenB,
      direction: "up",
    });
    expect(firstB.upVotes).toBe(2);
    expect(firstB.activeVote).toBe("up");

    const storedVotes = await t.run(async (ctx) => ctx.db.query("votes").collect());
    expect(storedVotes).toHaveLength(2);
    expect(storedVotes.every((vote) => vote.voterHash !== tokenA && vote.voterHash !== tokenB)).toBe(
      true,
    );
  });

  it("rejects burst voting exceeding rate limit with ConvexError", async () => {
    const t = createTestConvex();
    const repoId = await seedRepository(t);
    const clientToken = "device-token-burst-1234";

    for (let i = 0; i < 6; i += 1) {
      await t.mutation(api.votes.votePayload, {
        repoId,
        clientToken,
        direction: "up",
      });
    }

    await expect(
      t.mutation(api.votes.votePayload, {
        repoId,
        clientToken,
        direction: "up",
      }),
    ).rejects.toThrowError(ConvexError);

    // A separate clientToken retains its own bucket
    const otherUserVote = await t.mutation(api.votes.votePayload, {
      repoId,
      clientToken: "device-token-other-9999",
      direction: "up",
    });
    expect(otherUserVote.activeVote).toBe("up");
  });

  it("fails cleanly on invalid clientToken or missing repository", async () => {
    const t = createTestConvex();
    const repoId = await seedRepository(t);

    await expect(
      t.mutation(api.votes.votePayload, {
        repoId,
        clientToken: "short",
        direction: "up",
      }),
    ).rejects.toThrowError(ConvexError);

    await expect(
      t.mutation(api.votes.votePayload, {
        repoId,
        clientToken: "   1234567   ",
        direction: "up",
      }),
    ).rejects.toThrowError(ConvexError);

    await expect(
      t.mutation(api.votes.votePayload, {
        repoId,
        clientToken: "x".repeat(129),
        direction: "up",
      }),
    ).rejects.toThrowError(ConvexError);

    const shortVotes = await t.query(api.votes.getMyVotes, { clientToken: "short" });
    expect(shortVotes).toEqual({});

    await t.run(async (ctx) => {
      await ctx.db.delete(repoId);
    });

    await expect(
      t.mutation(api.votes.votePayload, {
        repoId,
        clientToken: "device-token-valid-1234",
        direction: "up",
      }),
    ).rejects.toThrowError(ConvexError);
  });
});
