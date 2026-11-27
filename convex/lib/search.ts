export interface SearchableRepoFields {
  canonicalSlug: string;
  displayName: string;
  name: string;
  owner: string;
  description: string;
  tags: readonly string[];
  latestAssetName?: string;
}

export interface ParsedSearchQuery {
  normalizedPhrase: string;
  spacedPhrase: string;
  tokens: string[];
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Splits a raw search query into a normalized phrase and unique lowercase tokens.
 */
export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  const normalizedPhrase = normalizeSearchText(rawQuery).replace(/\s+/g, " ");
  const spacedPhrase = normalizedPhrase.replace(/[/._-]+/g, " ").replace(/\s+/g, " ").trim();
  const splitTokens = normalizedPhrase.split(/[\s/._-]+/).filter(Boolean);
  const tokens: string[] = [];
  const seen = new Set<string>();

  for (const token of splitTokens) {
    if (!seen.has(token)) {
      seen.add(token);
      tokens.push(token);
    }
  }

  return {
    normalizedPhrase,
    spacedPhrase,
    tokens,
  };
}

function splitWords(text: string): string[] {
  return text.split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Computes a deterministic relevance score (> 0) only when ALL query tokens match.
 * Returns 0 when any token is missing, eliminating OR false positives.
 */
export function scoreRepositorySearch(
  repo: SearchableRepoFields,
  parsed: ParsedSearchQuery,
): number {
  if (parsed.tokens.length === 0) return 0;

  const display = normalizeSearchText(repo.displayName);
  const name = normalizeSearchText(repo.name);
  const slug = normalizeSearchText(repo.canonicalSlug);
  const owner = normalizeSearchText(repo.owner);
  const description = normalizeSearchText(repo.description);
  const tags = normalizeSearchText(repo.tags.join(" "));
  const asset = normalizeSearchText(repo.latestAssetName ?? "");

  const primaryText = `${display} ${name} ${slug} ${owner}`;
  const visibleText = `${primaryText} ${description} ${asset}`;

  for (const token of parsed.tokens) {
    if (!visibleText.includes(token)) {
      return 0;
    }
  }

  let score = 0;

  if (display === parsed.normalizedPhrase || name === parsed.normalizedPhrase) {
    score += 1800;
  } else if (slug === parsed.normalizedPhrase) {
    score += 1600;
  }

  const phrases = [parsed.normalizedPhrase, parsed.spacedPhrase].filter(Boolean);
  const matchesPrimaryPhrase = phrases.some(
    (phrase) =>
      display.includes(phrase) ||
      name.includes(phrase) ||
      slug.includes(phrase) ||
      display.replace(/[-_]+/g, " ").includes(phrase),
  );
  if (matchesPrimaryPhrase) {
    score += 1200;
  } else if (phrases.some((phrase) => description.includes(phrase))) {
    score += 180;
  }

  const displayWords = splitWords(`${display} ${name} ${slug}`);
  let allTokensInPrimary = true;

  for (const token of parsed.tokens) {
    if (displayWords.includes(token)) {
      score += 240;
    } else if (displayWords.some((word) => word.startsWith(token))) {
      score += 180;
    } else if (display.includes(token) || slug.includes(token)) {
      score += 130;
    } else if (tags.includes(token) || owner.includes(token)) {
      score += 80;
    } else {
      allTokensInPrimary = false;
      if (asset.includes(token)) {
        score += 45;
      } else {
        score += 25;
      }
    }
  }

  if (allTokensInPrimary) {
    score += 400;
  }

  return score;
}
