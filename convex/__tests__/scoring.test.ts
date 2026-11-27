import { describe, expect, it } from "vitest";
import { computeRecommendation } from "../lib/scoring";

describe("computeRecommendation", () => {
  const now = 1_764_000_000_000;

  it("marks well-starred, positively voted, recently active open-source repo with checksum as recommended", () => {
    const res = computeRecommendation(
      {
        stars: 420,
        upVotes: 38,
        downVotes: 2,
        latestReleaseAt: now - 10 * 24 * 60 * 60 * 1000,
        sourceOpen: true,
        hasChecksum: true,
      },
      now,
    );

    expect(res.isRecommended).toBe(true);
    expect(res.recommendedScore).toBeGreaterThanOrEqual(65);
  });

  it("rejects recommendation when community downvote ratio is heavily negative", () => {
    const res = computeRecommendation(
      {
        stars: 300,
        upVotes: 2,
        downVotes: 18,
        latestReleaseAt: now - 5 * 24 * 60 * 60 * 1000,
        sourceOpen: true,
        hasChecksum: true,
      },
      now,
    );

    expect(res.isRecommended).toBe(false);
  });

  it("scores higher for recent releases and verified checksums when stars are equal", () => {
    const recentVerified = computeRecommendation(
      {
        stars: 80,
        upVotes: 10,
        downVotes: 0,
        latestReleaseAt: now - 7 * 24 * 60 * 60 * 1000,
        sourceOpen: true,
        hasChecksum: true,
      },
      now,
    );
    const staleUnverified = computeRecommendation(
      {
        stars: 80,
        upVotes: 10,
        downVotes: 0,
        latestReleaseAt: now - 400 * 24 * 60 * 60 * 1000,
        sourceOpen: false,
        hasChecksum: false,
      },
      now,
    );

    expect(recentVerified.recommendedScore).toBeGreaterThan(staleUnverified.recommendedScore);
  });
});
