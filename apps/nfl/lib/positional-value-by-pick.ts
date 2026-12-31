/**
 * Scales position-need multipliers by pick slot.
 * +16% at pick 1, −0.5% per pick through round 1 → 0% at round-2 pick 1 (overall 33).
 * From there −0.1% per pick (~3% per round).
 */
export function positionalValueByPick(overallPick: number): number {
  const o = Math.max(1, Math.round(overallPick));
  if (o < 33) {
    const boostPct = 16 - (o - 1) * 0.5;
    return 1 + boostPct / 100;
  }
  const trimPct = (o - 33) * 0.1;
  return 1 - trimPct / 100;
}

/** Sample points for docs / UI (overall pick → multiplier). */
export const POSITIONAL_VALUE_SAMPLE_PICKS = [
  { overall: 1, label: "R1 #1" },
  { overall: 16, label: "R1 #16" },
  { overall: 32, label: "R1 #32" },
  { overall: 33, label: "R2 #1" },
  { overall: 64, label: "R2 #32" },
  { overall: 97, label: "R3 #32" },
  { overall: 224, label: "R7 #32" },
] as const;