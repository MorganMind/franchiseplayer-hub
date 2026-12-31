/**
 * Relative roster value by position (QB = 1). Same shape as FP valuation `pos_offsets` defaults.
 * Scales how hard Madden team need pulls in the mock draft — QB full strength, others discounted.
 */
export const POSITION_FRANCHISE_VALUE: Record<string, number> = {
  QB: 1,
  EDGE: 0.6,
  WR: 0.55,
  CB: 0.5,
  S: 0.45,
  OT: 0.5,
  IOL: 0.35,
  IDL: 0.4,
  TE: 0.4,
  RB: 0.35,
  LB: 0.3,
};

const QB_ANCHOR = POSITION_FRANCHISE_VALUE.QB;

/** Need-term scale vs QB (1.0). Same raw need score pulls less at lower franchise value. */
export function teamNeedPullScale(positionGroup: string): number {
  const g = positionGroup.trim().toUpperCase();
  const value = POSITION_FRANCHISE_VALUE[g] ?? 0.45;
  return value / QB_ANCHOR;
}