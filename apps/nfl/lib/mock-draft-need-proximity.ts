import { positionGroupForPick } from "./mock-draft-positions";
import { positionalValueByPick } from "./positional-value-by-pick";
import { teamNeedPullScale } from "./position-franchise-value";

export type BpaSortable = {
  slug: string;
  fullName: string;
  position: string;
  positionGroup?: string;
  consensusRank?: number | null;
  fvProjected?: number | null;
};

/** Keep in sync with fp-nfl-service / stretched Madden needs (0–100 league band). */
export const NEED_SCORE_MEANINGFUL = 40;
export const NEED_SCORE_COMPETITIVE_GAP = 15;
export const NEED_SCORE_SECONDARY_CAP = 55;

/** Max board slots above pick before need-proximity bonuses apply (consensus rank). */
export const NEED_PROXIMITY_MAX_CONSENSUS_REACH = 4;

const NEED_TERM_REACH_FLOOR = 0.15;

export function consensusBoardReach(
  overallPick: number,
  consensusRank: number | null | undefined,
): number {
  if (consensusRank == null || consensusRank <= 0) return 0;
  return Math.max(0, Math.round(consensusRank) - overallPick);
}

/** Scales need term down when drafting well above consensus board slot (round-aware). */
export function needTermReachModifier(
  overallPick: number,
  consensusRank: number | null | undefined,
  round: number,
): number {
  if (consensusRank == null || consensusRank <= 0) return 0.85;
  const reach = consensusBoardReach(overallPick, consensusRank);
  if (reach <= 0) return 1;

  const r = Math.max(1, Math.min(7, Math.round(round)));
  const freeBand =
    r === 1 ? (overallPick <= 15 ? 3 : 4) : r === 2 ? 5 : 6;
  if (reach <= freeBand) return 1;

  let fadeSpan = r === 1 ? (overallPick <= 15 ? 9 : 12) : 14;
  if (r === 1 && overallPick >= 4 && overallPick <= 12) {
    fadeSpan = 7;
  }
  const excess = reach - freeBand;
  if (excess >= fadeSpan) return NEED_TERM_REACH_FLOOR;

  const t = excess / fadeSpan;
  return 1 - (1 - NEED_TERM_REACH_FLOOR) * t * t;
}

function allowsNeedProximityBonus(
  overallPick: number,
  consensusRank: number | null | undefined,
): boolean {
  return consensusBoardReach(overallPick, consensusRank) <= NEED_PROXIMITY_MAX_CONSENSUS_REACH;
}

function consensusTalentFromRank(rank: number | null | undefined): number {
  if (rank == null || rank <= 0) return 55;
  const capped = Math.min(rank, 400);
  const score = 99 - ((capped - 1) * 42) / 299;
  return Math.round(Math.max(48, Math.min(99, score)) * 10) / 10;
}

function pureTalentScore(
  p: BpaSortable,
  boardRank?: number | null,
): number {
  const board = consensusTalentFromRank(boardRank ?? p.consensusRank);
  if (p.fvProjected != null) {
    return Math.round((p.fvProjected * 0.45 + board * 0.55) * 10) / 10;
  }
  return board;
}

/** Farthest 1-based slot on the remaining BPA list (1 = best talent left). Rd 1 → 5, rd 6–7 → 30. */
export function bpaNeedReachForRound(round: number): number {
  const r = Math.max(1, Math.min(7, Math.round(round)));
  return Math.round(5 + ((r - 1) * (30 - 5)) / 5);
}

export type BpaRankOptions = {
  /** CPU board rank (e.g. sim consensus slide); defaults to `consensusRank`. */
  rankFor?: (p: BpaSortable) => number | null | undefined;
};

export function buildBpaTalentOrder(
  available: BpaSortable[],
  options?: BpaRankOptions,
): {
  rankBySlug: Map<string, number>;
  topTalent: number;
  /** Consensus rank of the best talent still available (null if unknown). */
  topConsensusRank: number | null;
} {
  const rankFor = options?.rankFor ?? ((p) => p.consensusRank);
  const sorted = [...available].sort((a, b) => {
    const d =
      pureTalentScore(b, rankFor(b)) - pureTalentScore(a, rankFor(a));
    if (d !== 0) return d;
    const ra = rankFor(a) ?? 9_999;
    const rb = rankFor(b) ?? 9_999;
    if (ra !== rb) return ra - rb;
    return a.fullName.localeCompare(b.fullName);
  });
  const rankBySlug = new Map(sorted.map((p, i) => [p.slug, i]));
  const top = sorted[0];
  const topRank = top ? rankFor(top) : null;
  return {
    rankBySlug,
    topTalent: top ? pureTalentScore(top, rankFor(top)) : 0,
    topConsensusRank:
      topRank != null && topRank > 0 ? Math.round(topRank) : null,
  };
}

/**
 * When a true BPA (consensus at/above this pick) is still on the board, damp need on lesser talents.
 * Mirror of need reach fade — keeps premium picks from passing Jefferson/Smith for a need nudge.
 */
export function eliteBpaNeedDampener(
  overallPick: number,
  round: number,
  prospectConsensusRank: number | null | undefined,
  prospectBpaRank: number | undefined,
  topAvailableConsensusRank: number | null | undefined,
): number {
  if (round !== 1 || overallPick > 14) return 1;
  if (topAvailableConsensusRank == null || topAvailableConsensusRank <= 0) return 1;
  if (topAvailableConsensusRank > overallPick) return 1;
  if (prospectBpaRank == null || prospectBpaRank === 0) return 1;
  const rank = prospectConsensusRank ?? 9_999;
  if (rank <= topAvailableConsensusRank + 4) return 1;
  if (topAvailableConsensusRank <= 3 && rank >= topAvailableConsensusRank + 2) return 0.32;
  return 0.5;
}

export function needProximityToBpaBonus(
  positionGroup: string,
  needMap: Record<string, number>,
  bpaRank: number | undefined,
  round: number,
  overallPick: number,
  consensusRank: number | null | undefined,
): number {
  if (!allowsNeedProximityBonus(overallPick, consensusRank)) return 0;
  const maxSlot = bpaNeedReachForRound(round);
  const maxBpaRank = maxSlot - 1;
  if (bpaRank == null || bpaRank <= 0 || bpaRank > maxBpaRank) return 0;
  const g = positionGroup.trim().toUpperCase();
  const rawNeed = needMap[g] ?? 0;
  const maxNeed = Math.max(0, ...Object.values(needMap));
  if (rawNeed < NEED_SCORE_MEANINGFUL || maxNeed < NEED_SCORE_MEANINGFUL) return 0;
  if (
    rawNeed < maxNeed - NEED_SCORE_COMPETITIVE_GAP &&
    rawNeed < NEED_SCORE_SECONDARY_CAP
  )
    return 0;

  const needStrength = Math.min(1, rawNeed / Math.max(maxNeed, 1));
  const denom = Math.max(1, maxBpaRank - 1);
  const proximity = ((maxBpaRank - bpaRank) / denom) * 4;
  const mult = teamNeedPullScale(g) * positionalValueByPick(overallPick);
  return Math.round(proximity * needStrength * mult * 1.45 * 10) / 10;
}

export function needCloseToBpaTalentBonus(
  prospect: BpaSortable,
  needMap: Record<string, number>,
  topBpaTalent: number,
  overallPick: number,
): number {
  if (!allowsNeedProximityBonus(overallPick, prospect.consensusRank)) return 0;
  const g = positionGroupForPick(prospect.position, prospect.positionGroup);
  const rawNeed = needMap[g] ?? 0;
  const maxNeed = Math.max(0, ...Object.values(needMap));
  if (rawNeed < NEED_SCORE_MEANINGFUL || maxNeed < NEED_SCORE_MEANINGFUL) return 0;
  if (
    rawNeed < maxNeed - NEED_SCORE_COMPETITIVE_GAP &&
    rawNeed < NEED_SCORE_SECONDARY_CAP
  )
    return 0;

  const gap = topBpaTalent - pureTalentScore(prospect);
  if (gap <= 0 || gap > 5) return 0;

  const closeness = (5 - gap) / 5;
  const needStrength = Math.min(1, rawNeed / Math.max(maxNeed, 1));
  return Math.round(closeness * needStrength * 4.2 * 10) / 10;
}