/**
 * Side weakness from stored need map (keep in sync with fp-nfl-service/src/domain/team-side-weakness.ts).
 */

import {
  DEFENSE_NEED_GROUPS,
  NEED_BASE_LINEUP_SLOTS,
  OFFENSE_NEED_GROUPS,
  type SideOfBall,
} from "./need-side-of-ball";

const ALL_GROUPS = [...OFFENSE_NEED_GROUPS, ...DEFENSE_NEED_GROUPS] as const;

const DEFAULT_POSITIONAL_LINEUP_WEIGHT = 0.5;
const GROUP_STRESS_WEAKNESS_FLOOR = 11;
const SPREAD_FULL_LINEUP_THRESHOLD = 0.5;

function sideForGroup(group: string): SideOfBall {
  return (DEFENSE_NEED_GROUPS as readonly string[]).includes(group)
    ? "defense"
    : "offense";
}

function groupCountOnSide(side: SideOfBall): number {
  return side === "offense"
    ? OFFENSE_NEED_GROUPS.length
    : DEFENSE_NEED_GROUPS.length;
}

function weaknessSpreadOnSide(
  rows: { side: SideOfBall; groupWeakness: number }[],
  side: SideOfBall,
  stressFloor = GROUP_STRESS_WEAKNESS_FLOOR,
): number {
  const onSide = rows.filter((r) => r.side === side);
  if (!onSide.length) return 0;
  const stressed = onSide.filter((r) => r.groupWeakness >= stressFloor).length;
  return stressed / groupCountOnSide(side);
}

function effectivePositionalLineupWeight(
  baseWeight: number,
  spread: number,
): number {
  const b = Math.max(0, Math.min(1, baseWeight));
  const s = Math.max(0, Math.min(1, spread));
  if (s >= SPREAD_FULL_LINEUP_THRESHOLD) return 1;
  const t = SPREAD_FULL_LINEUP_THRESHOLD;
  const scaled = b * (s / t);
  return Math.round(Math.max(0, Math.min(1, scaled)) * 1000) / 1000;
}

function blendedGroupSideShare(
  lineupSlots: number,
  positionalEmphasis: number,
): number {
  const w = Math.max(0, Math.min(1, positionalEmphasis));
  return (lineupSlots / 11) * w;
}

export function computeTeamSideWeaknessFromNeedMap(
  needMap: Record<string, number>,
  positionalLineupWeight = DEFAULT_POSITIONAL_LINEUP_WEIGHT,
): { offense: number; defense: number } {
  const basePositional = positionalLineupWeight;

  const draft: {
    group: string;
    side: SideOfBall;
    lineupSlots: number;
    groupWeakness: number;
  }[] = [];

  for (const pg of ALL_GROUPS) {
    draft.push({
      group: pg,
      side: sideForGroup(pg),
      lineupSlots: NEED_BASE_LINEUP_SLOTS[pg] ?? 0,
      groupWeakness: Math.max(0, needMap[pg] ?? 0),
    });
  }

  const offSpread = weaknessSpreadOnSide(draft, "offense");
  const defSpread = weaknessSpreadOnSide(draft, "defense");

  const offEmphasis =
    basePositional >= 1
      ? 1
      : effectivePositionalLineupWeight(basePositional, offSpread);
  const defEmphasis =
    basePositional >= 1
      ? 1
      : effectivePositionalLineupWeight(basePositional, defSpread);

  let offense = 0;
  let defense = 0;
  for (const row of draft) {
    const emphasis = row.side === "offense" ? offEmphasis : defEmphasis;
    const sideShare = blendedGroupSideShare(row.lineupSlots, emphasis);
    const contribution = row.groupWeakness * sideShare;
    if (row.side === "offense") offense += contribution;
    else defense += contribution;
  }

  return {
    offense: Math.round(offense * 10) / 10,
    defense: Math.round(defense * 10) / 10,
  };
}