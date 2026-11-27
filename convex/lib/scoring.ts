export interface RecommendationInput {
  stars: number;
  upVotes: number;
  downVotes: number;
  latestReleaseAt?: number;
  sourceOpen: boolean;
  hasChecksum: boolean;
}

export interface RecommendationResult {
  recommendedScore: number;
  isRecommended: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Computes a 0-100 deterministic curation score and Recommended badge eligibility.
 */
export function computeRecommendation(
  input: RecommendationInput,
  now: number,
): RecommendationResult {
  const stars = Math.max(0, input.stars);
  const up = Math.max(0, input.upVotes);
  const down = Math.max(0, input.downVotes);
  const totalVotes = up + down;

  const starsScore = Math.min(40, Math.round(Math.log10(stars + 1) * 14));

  const approvalRatio = totalVotes === 0 ? 0.5 : (up + 1) / (totalVotes + 2);
  const voteScore = Math.round(approvalRatio * 30);

  let freshnessScore = 0;
  if (typeof input.latestReleaseAt === "number") {
    const ageDays = Math.max(0, (now - input.latestReleaseAt) / DAY_MS);
    if (ageDays <= 30) freshnessScore = 15;
    else if (ageDays <= 90) freshnessScore = 12;
    else if (ageDays <= 180) freshnessScore = 8;
    else if (ageDays <= 365) freshnessScore = 4;
  }

  const trustScore = (input.sourceOpen ? 8 : 0) + (input.hasChecksum ? 7 : 0);
  const negativeRatioPenalty = totalVotes >= 5 && down > up ? -25 : 0;

  const recommendedScore = Math.max(
    0,
    Math.min(100, starsScore + voteScore + freshnessScore + trustScore + negativeRatioPenalty),
  );

  const hasCommunityRejection = totalVotes >= 5 && down > up;
  const hasMinimumSignal = stars >= 15 || up >= 5;
  const isRecommended = recommendedScore >= 65 && !hasCommunityRejection && hasMinimumSignal;

  return {
    recommendedScore,
    isRecommended,
  };
}
