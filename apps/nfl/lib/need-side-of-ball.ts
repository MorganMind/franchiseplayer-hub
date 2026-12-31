/**
 * Offense vs defense for mock-draft tiebreaks (keep in sync with fp-nfl-service/src/domain/need-side-of-ball.ts).
 */

export const OFFENSE_NEED_GROUPS = ["QB", "RB", "WR", "TE", "OT", "IOL"] as const;
export const DEFENSE_NEED_GROUPS = ["EDGE", "IDL", "LB", "CB", "S"] as const;

export type SideOfBall = "offense" | "defense";

export const NEED_BASE_LINEUP_SLOTS: Record<string, number> = {
  QB: 1,
  RB: 1,
  WR: 3,
  TE: 1,
  OT: 2,
  IOL: 3,
  EDGE: 2,
  IDL: 2,
  LB: 2,
  CB: 3,
  S: 2,
};

const OFFENSE_SET = new Set<string>(OFFENSE_NEED_GROUPS);
const DEFENSE_SET = new Set<string>(DEFENSE_NEED_GROUPS);

export function sideOfBallForNeedGroup(group: string): SideOfBall | null {
  const g = group.trim().toUpperCase();
  if (OFFENSE_SET.has(g)) return "offense";
  if (DEFENSE_SET.has(g)) return "defense";
  return null;
}

export function baseLineupSlotsForGroup(group: string): number {
  return NEED_BASE_LINEUP_SLOTS[group.trim().toUpperCase()] ?? 0;
}

export function needLineupHoleSlotsBySide(
  needMap: Record<string, number>,
  meaningfulFloor = 40,
): { offense: number; defense: number } {
  let offense = 0;
  let defense = 0;
  for (const [group, raw] of Object.entries(needMap)) {
    if (raw < meaningfulFloor) continue;
    const slots = baseLineupSlotsForGroup(group);
    if (slots <= 0) continue;
    const side = sideOfBallForNeedGroup(group);
    if (side === "offense") offense += slots;
    else if (side === "defense") defense += slots;
  }
  return { offense, defense };
}

export type OffenseDefenseSwing = {
  favoredSide: SideOfBall | null;
  closePickBonus: number;
};

export function offenseDefenseSwingFromNeeds(
  needMap: Record<string, number>,
): OffenseDefenseSwing {
  const { offense, defense } = needLineupHoleSlotsBySide(needMap);
  const hi = Math.max(offense, defense);
  const lo = Math.min(offense, defense);
  const diff = hi - lo;

  const MIN_LINEUP_SLOTS_HEAVY_SIDE = 6;
  const MIN_LINEUP_SLOT_GAP = 4;
  const MIN_RATIO = 2.5;

  if (hi < MIN_LINEUP_SLOTS_HEAVY_SIDE || diff < MIN_LINEUP_SLOT_GAP) {
    return { favoredSide: null, closePickBonus: 0 };
  }
  if (lo > 0 && hi / lo < MIN_RATIO) {
    return { favoredSide: null, closePickBonus: 0 };
  }
  if (lo === 0 && diff < MIN_LINEUP_SLOT_GAP + 2) {
    return { favoredSide: null, closePickBonus: 0 };
  }

  const favoredSide: SideOfBall = defense > offense ? "defense" : "offense";
  const disparity = Math.min(1, diff / 9);
  const closePickBonus = Math.round(disparity * 2.4 * 10) / 10;

  return { favoredSide, closePickBonus };
}

export function closePickSideBonus(
  group: string,
  swing: OffenseDefenseSwing,
): number {
  if (!swing.favoredSide || swing.closePickBonus <= 0) return 0;
  const side = sideOfBallForNeedGroup(group);
  if (side !== swing.favoredSide) return 0;
  return swing.closePickBonus;
}

const SIDE_WEAKNESS_LEAN_BY_DIFF = [0, 6, 12, 18, 21, 27, 33] as const;

export function sideWeaknessDiffLeanPercent(absDiff: number): number {
  if (absDiff < 1) return 0;
  const d = Math.min(6, absDiff);
  const lo = Math.floor(d);
  const hi = Math.min(6, Math.ceil(d));
  const loPct = SIDE_WEAKNESS_LEAN_BY_DIFF[lo] ?? 0;
  const hiPct = SIDE_WEAKNESS_LEAN_BY_DIFF[hi] ?? 33;
  if (lo === hi) return loPct;
  const t = d - lo;
  return Math.round((loPct * (1 - t) + hiPct * t) * 10) / 10;
}

export type SideWeaknessLean = {
  favoredSide: SideOfBall | null;
  leanPercent: number;
};

export function offenseDefenseLeanFromSideWeakness(
  offenseAdj: number,
  defenseAdj: number,
): SideWeaknessLean {
  const leanPercent = sideWeaknessDiffLeanPercent(
    Math.abs(offenseAdj - defenseAdj),
  );
  if (leanPercent <= 0) return { favoredSide: null, leanPercent: 0 };
  const favoredSide: SideOfBall =
    offenseAdj > defenseAdj ? "offense" : "defense";
  return { favoredSide, leanPercent };
}

export const SIDE_LEAN_MAX_CLOSE_SCORE_NUDGE = 2;

export function sideLeanRoundMultiplier(round: number): number {
  const r = Math.max(1, Math.min(7, Math.round(round)));
  return Math.round((1 - ((r - 1) * 0.8) / 6) * 1000) / 1000;
}

export function closePickSideLeanBonus(
  group: string,
  lean: SideWeaknessLean,
  round: number,
  offenseAdj: number,
  defenseAdj: number,
): number {
  if (!lean.favoredSide || lean.leanPercent <= 0) return 0;
  const side = sideOfBallForNeedGroup(group);
  if (side !== lean.favoredSide) return 0;
  const roundMult = sideLeanRoundMultiplier(round);
  const peakWeakness = Math.max(offenseAdj, defenseAdj);
  const magnitudeDecay = Math.min(1, peakWeakness / 6);
  if (magnitudeDecay <= 0) return 0;
  const bonus =
    (lean.leanPercent / 33) *
    SIDE_LEAN_MAX_CLOSE_SCORE_NUDGE *
    roundMult *
    magnitudeDecay;
  return Math.round(bonus * 10) / 10;
}