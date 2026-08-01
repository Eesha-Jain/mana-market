import {
  compareProductTypes,
  inferProductTypeFromText,
  packQuantityFromTitle,
} from '@/utils/productType';

/**
 * Ranking for Amazon search results.
 *
 * Rainforest returns whatever Amazon's search relevance decides, which for MTG
 * is frequently a booster *box* when you asked for a booster *pack* — a 20x price
 * error. Scoring here is deliberately conservative: a candidate has to agree with
 * the query on product type and pack count before it can be auto-accepted, and
 * anything below that threshold is surfaced as ambiguous for the user to pick.
 */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'mtg', 'magic', 'gathering', 'wizards', 'coast',
  'tcg', 'card', 'cards', 'game', 'trading', 'new', 'sealed', 'official',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 3 && !STOP_WORDS.has(t));
}

export interface MatchScore {
  /** 0â€“1 overall confidence that the candidate is the queried product. */
  score: number;
  /** Share of meaningful query tokens present in the candidate title. */
  tokenOverlap: number;
  typeConflict: 'none' | 'subtype' | 'unit';
  quantityConflict: boolean;
  /** Why the candidate lost points, for logs and ambiguous-picker copy. */
  reasons: string[];
}

/** Auto-accept only at or above this score. */
export const AUTO_ACCEPT_SCORE = 0.6;

/**
 * Score how well a candidate title matches the query.
 * `upcMatches` is a strong signal: an exact barcode hit outranks title similarity.
 */
export function scoreTitleMatch(
  query: string,
  candidateTitle: string,
  options: { expectedType?: string | null; upcMatches?: boolean } = {},
): MatchScore {
  const reasons: string[] = [];
  const queryTokens = tokenize(query);
  const candidateTokens = new Set(tokenize(candidateTitle));

  const matched = queryTokens.filter(t => candidateTokens.has(t)).length;
  const tokenOverlap = queryTokens.length ? matched / queryTokens.length : 0;

  const expectedType = options.expectedType ?? inferProductTypeFromText(query);
  const actualType = inferProductTypeFromText(candidateTitle);
  const typeConflict = compareProductTypes(expectedType, actualType);

  const expectedQuantity = packQuantityFromTitle(query);
  const actualQuantity = packQuantityFromTitle(candidateTitle);
  const quantityConflict =
    expectedQuantity != null && actualQuantity != null && expectedQuantity !== actualQuantity;

  let score = tokenOverlap;

  if (options.upcMatches) {
    score = Math.max(score, 0.85);
  } else if (queryTokens.length && tokenOverlap < 0.4) {
    reasons.push('Title barely overlaps with what you entered');
  }

  if (typeConflict === 'unit') {
    // A pack/box mismatch is disqualifying no matter how well the words line up.
    score = Math.min(score, 0.25);
    reasons.push(`Matched a ${actualType} but you asked for a ${expectedType}`);
  } else if (typeConflict === 'subtype') {
    score -= 0.25;
    reasons.push(`Matched a ${actualType} rather than a ${expectedType}`);
  } else if (expectedType && actualType === expectedType) {
    score += 0.1;
  }

  if (quantityConflict) {
    score = Math.min(score, 0.3);
    reasons.push(
      `Match contains ${actualQuantity} pack(s) but you asked for ${expectedQuantity}`,
    );
  }

  return {
    score: Math.max(0, Math.min(1, score)),
    tokenOverlap,
    typeConflict,
    quantityConflict,
    reasons,
  };
}

export interface ScoredCandidate<T> {
  candidate: T;
  match: MatchScore;
}

/** Rank candidates best-first. */
export function rankCandidates<T>(
  candidates: T[],
  query: string,
  getTitle: (candidate: T) => string,
  options: { expectedType?: string | null; upcMatches?: (candidate: T) => boolean } = {},
): ScoredCandidate<T>[] {
  return candidates
    .map(candidate => ({
      candidate,
      match: scoreTitleMatch(query, getTitle(candidate), {
        expectedType: options.expectedType,
        upcMatches: options.upcMatches?.(candidate) ?? false,
      }),
    }))
    .sort((a, b) => b.match.score - a.match.score);
}
