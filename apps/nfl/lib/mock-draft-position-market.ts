import type { DraftPickSlot, MockProspect } from "./mock-draft-engine";
import { positionGroupForPick } from "./mock-draft-positions";

export type SkillTier = "r1" | "r2" | "r3" | "later";

export type PositionDepthBoard = Record<string, Record<SkillTier, number>>;

const EMPTY_TIERS: Record<SkillTier, number> = { r1: 0, r2: 0, r3: 0, later: 0 };

/** Rough share of draft picks at each position group (32 picks / round). */
export const POSITION_PICK_RATE: Record<string, number> = {
  WR: 0.14,
  CB: 0.08,
  S: 0.04,
  OT: 0.06,
  IOL: 0.05,
  EDGE: 0.1,
  LB: 0.09,
  RB: 0.08,
  IDL: 0.07,
  TE: 0.06,
  QB: 0.05,
};

export function skillTierFromRank(rank: number | null | undefined): SkillTier {
  if (rank == null || rank <= 0) return "later";
  if (rank <= 32) return "r1";
  if (rank <= 64) return "r2";
  if (rank <= 96) return "r3";
  return "later";
}

export function buildPositionDepthBoard(available: MockProspect[]): PositionDepthBoard {
  const board: PositionDepthBoard = {};
  for (const p of available) {
    const g = positionGroupForPick(p.position, p.positionGroup);
    if (!board[g]) board[g] = { ...EMPTY_TIERS };
    const tier = skillTierFromRank(p.consensusRank);
    board[g][tier] += 1;
  }
  return board;
}

export function nextPickOverallForTeam(
  teamAbbr: string,
  pickIndex: number,
  draftOrder: DraftPickSlot[],
): number | null {
  const team = teamAbbr.toUpperCase();
  for (let i = pickIndex + 1; i < draftOrder.length; i++) {
    const slot = draftOrder[i];
    if (slot.teamAbbr.toUpperCase() === team) return slot.overall;
  }
  return null;
}

/**
 * Likelihood a useful player at `positionGroup` is still there at the team's next pick.
 * Uses remaining board depth vs picks until next selection.
 */
export function positionSurvivalAtNextPick(
  positionGroup: string,
  overall: number,
  nextOverall: number | null,
  available: MockProspect[],
  forRank: number | null | undefined,
): number {
  if (nextOverall == null || nextOverall <= overall) return 0.15;
  const picksUntil = nextOverall - overall;
  const g = positionGroup.toUpperCase();
  const pool = available.filter((p) => {
    if (positionGroupForPick(p.position, p.positionGroup) !== g) return false;
    const r = p.consensusRank ?? 9_999;
    return r <= nextOverall + 40;
  });
  const rank = forRank ?? 9_999;
  const betterOrSimilar = pool.filter((p) => (p.consensusRank ?? 9_999) <= rank + 8).length;
  const demand = picksUntil * (POSITION_PICK_RATE[g] ?? 0.08);
  const surplus = betterOrSimilar - demand;
  if (surplus >= 4) return 0.92;
  if (surplus >= 2) return 0.75;
  if (surplus >= 0) return 0.55;
  if (surplus >= -2) return 0.35;
  return 0.18;
}

/**
 * When many 1st/2nd-round talents remain at a position, dampen need-based reaches.
 */
export function positionDepthNeedModifier(
  positionGroup: string,
  overall: number,
  depth: PositionDepthBoard,
  playerRank: number | null | undefined,
): number {
  const tiers = depth[positionGroup.toUpperCase()] ?? EMPTY_TIERS;
  const r1r2 = tiers.r1 + tiers.r2;
  let mod = 1;
  if (overall <= 32 && r1r2 >= 8) mod *= 0.92;
  else if (overall <= 48 && r1r2 >= 6) mod *= 0.94;
  else if (overall <= 64 && r1r2 >= 5) mod *= 0.96;
  else if (r1r2 >= 4) mod *= 0.97;

  const reach =
    playerRank != null && playerRank > 0 ? Math.max(0, playerRank - overall) : 0;
  if (reach >= 12 && r1r2 >= 3) mod *= 0.96;
  else if (reach >= 6 && r1r2 >= 4) mod *= 0.98;
  return mod;
}

/** High survival → patience; low → take now. */
export function waitAtPositionNeedModifier(survivalProbability: number): number {
  const s = Math.max(0, Math.min(1, survivalProbability));
  return 0.88 + (1 - s) * 0.12;
}