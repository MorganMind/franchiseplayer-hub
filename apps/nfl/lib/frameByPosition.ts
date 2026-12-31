/** Combine-era typical frame by position group — chart bounds + cohort center (not EDGE for everyone). */

export type FrameChartConfig = {
  heightMin: number;
  heightMax: number;
  weightMin: number;
  weightMax: number;
  avgHeightIn: number;
  avgWeightLb: number;
};

export type MassSpeedChartConfig = {
  weightMin: number;
  weightMax: number;
  fortyMin: number;
  fortyMax: number;
  avgWeightLb: number;
  avgForty: number;
};

const FRAME: Record<string, FrameChartConfig> = {
  QB: {
    avgHeightIn: 75.2,
    avgWeightLb: 221,
    heightMin: 69,
    heightMax: 81,
    weightMin: 180,
    weightMax: 280,
  },
  RB: {
    avgHeightIn: 70.2,
    avgWeightLb: 210,
    heightMin: 67,
    heightMax: 74,
    weightMin: 185,
    weightMax: 235,
  },
  WR: {
    avgHeightIn: 72.4,
    avgWeightLb: 201,
    heightMin: 69,
    heightMax: 78,
    weightMin: 175,
    weightMax: 225,
  },
  TE: {
    avgHeightIn: 76.4,
    avgWeightLb: 251,
    heightMin: 73,
    heightMax: 80,
    weightMin: 230,
    weightMax: 275,
  },
  OT: {
    avgHeightIn: 77.2,
    avgWeightLb: 305,
    heightMin: 74,
    heightMax: 81,
    weightMin: 275,
    weightMax: 335,
  },
  IOL: {
    avgHeightIn: 75.8,
    avgWeightLb: 318,
    heightMin: 73,
    heightMax: 79,
    weightMin: 290,
    weightMax: 350,
  },
  EDGE: {
    avgHeightIn: 76.2,
    avgWeightLb: 254,
    heightMin: 73,
    heightMax: 80,
    weightMin: 232,
    weightMax: 285,
  },
  IDL: {
    avgHeightIn: 74.8,
    avgWeightLb: 296,
    heightMin: 72,
    heightMax: 79,
    weightMin: 270,
    weightMax: 335,
  },
  LB: {
    avgHeightIn: 74.5,
    avgWeightLb: 238,
    heightMin: 71,
    heightMax: 78,
    weightMin: 215,
    weightMax: 265,
  },
  CB: {
    avgHeightIn: 71.2,
    avgWeightLb: 192,
    heightMin: 68,
    heightMax: 75,
    weightMin: 172,
    weightMax: 210,
  },
  S: {
    avgHeightIn: 72.2,
    avgWeightLb: 202,
    heightMin: 69,
    heightMax: 76,
    weightMin: 185,
    weightMax: 220,
  },
};

const MASS_SPEED: Record<string, MassSpeedChartConfig> = {
  QB: {
    avgWeightLb: 221,
    avgForty: 4.85,
    weightMin: 198,
    weightMax: 245,
    fortyMin: 4.68,
    fortyMax: 5.05,
  },
  RB: {
    avgWeightLb: 210,
    avgForty: 4.55,
    weightMin: 185,
    weightMax: 235,
    fortyMin: 4.35,
    fortyMax: 4.75,
  },
  WR: {
    avgWeightLb: 201,
    avgForty: 4.52,
    weightMin: 175,
    weightMax: 225,
    fortyMin: 4.32,
    fortyMax: 4.72,
  },
  TE: {
    avgWeightLb: 251,
    avgForty: 4.72,
    weightMin: 230,
    weightMax: 275,
    fortyMin: 4.55,
    fortyMax: 4.95,
  },
  OT: {
    avgWeightLb: 305,
    avgForty: 5.18,
    weightMin: 275,
    weightMax: 335,
    fortyMin: 5,
    fortyMax: 5.38,
  },
  IOL: {
    avgWeightLb: 318,
    avgForty: 5.28,
    weightMin: 290,
    weightMax: 350,
    fortyMin: 5.08,
    fortyMax: 5.48,
  },
  EDGE: {
    avgWeightLb: 254,
    avgForty: 4.68,
    weightMin: 232,
    weightMax: 285,
    fortyMin: 4.45,
    fortyMax: 4.95,
  },
  IDL: {
    avgWeightLb: 296,
    avgForty: 5.05,
    weightMin: 270,
    weightMax: 335,
    fortyMin: 4.85,
    fortyMax: 5.25,
  },
  LB: {
    avgWeightLb: 238,
    avgForty: 4.62,
    weightMin: 215,
    weightMax: 265,
    fortyMin: 4.45,
    fortyMax: 4.85,
  },
  CB: {
    avgWeightLb: 192,
    avgForty: 4.45,
    weightMin: 172,
    weightMax: 210,
    fortyMin: 4.3,
    fortyMax: 4.62,
  },
  S: {
    avgWeightLb: 202,
    avgForty: 4.52,
    weightMin: 185,
    weightMax: 220,
    fortyMin: 4.35,
    fortyMax: 4.68,
  },
};

/** Extend chart bounds 20% beyond the nominal band (outlier breathing room). */
function expandBand(min: number, max: number, ratio = 0.2): [number, number] {
  const span = max - min || 1;
  return [min - span * ratio, max + span * ratio];
}

function pad(value: number, min: number, max: number, padRatio = 0.2): [number, number] {
  const span = max - min || 1;
  const margin = span * padRatio;
  let lo = min - margin;
  let hi = max + margin;
  if (value < lo) lo = value - margin;
  if (value > hi) hi = value + margin;
  return [lo, hi];
}

export function frameChartForPosition(
  positionGroup: string | undefined,
  heightIn?: number | null,
  weightLb?: number | null,
): FrameChartConfig {
  const raw = (positionGroup ?? "CB").toUpperCase();
  let key = raw;
  if (key === "OL") key = "IOL";
  if (key === "DB") key = "CB";
  const base = FRAME[key] ?? FRAME.CB;
  const avgHeightIn = base.avgHeightIn;
  const avgWeightLb = base.avgWeightLb;
  const useExplicitBand = key === "QB";
  let [heightMin, heightMax] = useExplicitBand
    ? [base.heightMin, base.heightMax]
    : expandBand(base.heightMin, base.heightMax);
  let [weightMin, weightMax] = useExplicitBand
    ? [base.weightMin, base.weightMax]
    : expandBand(base.weightMin, base.weightMax);

  if (heightIn != null && Number.isFinite(heightIn)) {
    [heightMin, heightMax] = pad(heightIn, heightMin, heightMax);
  }
  if (weightLb != null && Number.isFinite(weightLb)) {
    [weightMin, weightMax] = pad(weightLb, weightMin, weightMax);
  }

  return { heightMin, heightMax, weightMin, weightMax, avgHeightIn, avgWeightLb };
}

export function massSpeedChartForPosition(
  positionGroup: string | undefined,
  weightLb?: number | null,
  forty?: number | null,
): MassSpeedChartConfig {
  const raw = (positionGroup ?? "CB").toUpperCase();
  let key = raw;
  if (key === "OL") key = "IOL";
  if (key === "DB") key = "CB";
  const base = MASS_SPEED[key] ?? MASS_SPEED.CB;
  let { weightMin, weightMax, fortyMin, fortyMax } = base;
  const { avgWeightLb, avgForty } = base;

  if (weightLb != null && Number.isFinite(weightLb)) {
    [weightMin, weightMax] = pad(weightLb, weightMin, weightMax, 0.08);
  }
  if (forty != null && Number.isFinite(forty)) {
    [fortyMin, fortyMax] = pad(forty, fortyMin, fortyMax, 0.12);
  }

  return { weightMin, weightMax, fortyMin, fortyMax, avgWeightLb, avgForty };
}