/**
 * User-only mock-draft ADP decay (mirrors franchise-player-api
 * fp_nfl_user_mock_draft_adp_service.USER_MOCK_DRAFT_DECAY_WEIGHTS).
 */

/** Seven-day buckets; weight = 0.5^bucket (matches API service). */
export const USER_MOCK_DRAFT_DECAY_WEIGHTS = [
  1,
  0.5,
  0.25,
  0.125,
  0.0625,
  0.03125,
  0.015625,
] as const;

/** Max age included in user ADP (days). */
export const USER_MOCK_DRAFT_ADP_MAX_AGE_DAYS = 49;

/** Weight for a pick that occurred `ageDays` ago. */
export function userMockDraftDecayWeight(ageDays: number): number {
  if (ageDays < 0) ageDays = 0;
  if (ageDays >= USER_MOCK_DRAFT_ADP_MAX_AGE_DAYS) return 0;
  const bucket = Math.floor(ageDays / 7);
  if (bucket >= USER_MOCK_DRAFT_DECAY_WEIGHTS.length) return 0;
  return USER_MOCK_DRAFT_DECAY_WEIGHTS[bucket]!;
}

export type UserMockDraftAdpEntry = {
  slug: string;
  adp: number;
  weightedSample: number;
  pickCount: number;
};

export type UserMockDraftAdpResponse = {
  draftYear: number;
  /** ISO timestamp when ADP was last materialized (typically refreshed once per day). */
  computedAt: string | null;
  entries: UserMockDraftAdpEntry[];
};