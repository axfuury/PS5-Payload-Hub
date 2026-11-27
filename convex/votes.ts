import { ConvexError, v } from "convex/values";
import { env, mutation, query } from "./_generated/server";
import { rateLimiter } from "./lib/rateLimit";
import { computeRecommendation } from "./lib/scoring";

const MIN_TOKEN_LENGTH = 8;
const MAX_TOKEN_LENGTH = 128;

const voteDirectionValidator = v.union(v.literal("up"), v.literal("down"));

/**
 * Derives an irreversible SHA-256 hex voter hash from a validated client token and server salt.
 */
async function deriveVoterHash(clientToken: string): Promise<string> {
  const salt = env.VOTER_HASH_SALT ?? "ps5-hub-dev-salt";
  const encoded = new TextEncoder().encode(`${salt}:${clientToken}`);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(digest);

  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Toggles or switches an anonymous community vote for a repository with server-side rate limiting.
 */
export const votePayload = mutation({
  args: {
    repoId: v.id("repositories"),
    clientToken: v.string(),
    direction: voteDirectionValidator,
  },
  returns: v.object({
    activeVote: v.union(v.literal("up"), v.literal("down"), v.null()),
    upVotes: v.number(),
    downVotes: v.number(),
    recommendedScore: v.number(),
    isRecommended: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const trimmedToken = args.clientToken.trim();
    if (trimmedToken.length < MIN_TOKEN_LENGTH || trimmedToken.length > MAX_TOKEN_LENGTH) {
      throw new ConvexError("Token de dispositivo inválido.");
    }

    const voterHash = await deriveVoterHash(trimmedToken);

    const limit = await rateLimiter.limit(ctx, "votePayload", { key: voterHash });
    if (!limit.ok) {
      throw new ConvexError("Muitos votos em sequência. Aguarde alguns segundos.");
    }

    const repo = await ctx.db.get(args.repoId);
    if (!repo) {
      throw new ConvexError("Repositório não encontrado.");
    }

    const existing = await ctx.db
      .query("votes")
      .withIndex("by_repo_voter", (q) => q.eq("repoId", args.repoId).eq("voterHash", voterHash))
      .unique();

    const now = Date.now();
    let upVotes = repo.upVotes;
    let downVotes = repo.downVotes;
    let activeVote: "up" | "down" | null = args.direction;

    if (!existing) {
      await ctx.db.insert("votes", {
        repoId: args.repoId,
        voterHash,
        direction: args.direction,
        updatedAt: now,
      });
      if (args.direction === "up") {
        upVotes += 1;
      } else {
        downVotes += 1;
      }
    } else if (existing.direction === args.direction) {
      await ctx.db.delete(existing._id);
      if (args.direction === "up") {
        upVotes = Math.max(0, upVotes - 1);
      } else {
        downVotes = Math.max(0, downVotes - 1);
      }
      activeVote = null;
    } else {
      await ctx.db.patch(existing._id, {
        direction: args.direction,
        updatedAt: now,
      });
      if (args.direction === "up") {
        upVotes += 1;
        downVotes = Math.max(0, downVotes - 1);
      } else {
        downVotes += 1;
        upVotes = Math.max(0, upVotes - 1);
      }
    }

    const { recommendedScore, isRecommended } = computeRecommendation(
      {
        stars: repo.stars,
        upVotes,
        downVotes,
        latestReleaseAt: repo.latestReleaseAt,
        sourceOpen: repo.sourceOpen,
        hasChecksum: Boolean(repo.latestAssetSha256),
      },
      now,
    );

    await ctx.db.patch(args.repoId, {
      upVotes,
      downVotes,
      recommendedScore,
      isRecommended,
    });

    return {
      activeVote,
      upVotes,
      downVotes,
      recommendedScore,
      isRecommended,
    };
  },
});

/**
 * Returns a map of repository IDs to the caller's active vote direction.
 */
export const getMyVotes = query({
  args: {
    clientToken: v.string(),
  },
  returns: v.record(v.string(), voteDirectionValidator),
  handler: async (ctx, args) => {
    const trimmedToken = args.clientToken.trim();
    if (trimmedToken.length < MIN_TOKEN_LENGTH || trimmedToken.length > MAX_TOKEN_LENGTH) {
      return {};
    }

    const voterHash = await deriveVoterHash(trimmedToken);
    const votes = await ctx.db
      .query("votes")
      .withIndex("by_voter", (q) => q.eq("voterHash", voterHash))
      .take(200);

    const voteMap: Record<string, "up" | "down"> = {};
    for (const vote of votes) {
      voteMap[vote.repoId] = vote.direction;
    }
    return voteMap;
  },
});
