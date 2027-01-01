/** Draft pick value charts for mock-draft CPU trades. */
import {
  draftPickValue as richHillPickValue,
  RICH_HILL_CHART_VERSION,
} from "./rich-hill-draft-chart";

export const JIMMY_JOHNSON_CHART_VERSION = "jimmy_johnson_v1";
const JIMMY_JOHNSON_CHART: Record<number, number> = {
  1: 3000, 2: 2600, 3: 2200, 4: 1800, 5: 1700, 6: 1600, 7: 1500, 8: 1400,
  9: 1350, 10: 1300, 11: 1250, 12: 1200, 13: 1150, 14: 1100, 15: 1050, 16: 1000,
  17: 950, 18: 900, 19: 875, 20: 850, 21: 800, 22: 780, 23: 760, 24: 740,
  25: 720, 26: 700, 27: 680, 28: 660, 29: 640, 30: 620, 31: 600, 32: 590,
  33: 580, 34: 560, 35: 550, 36: 540, 37: 530, 38: 520, 39: 510, 40: 500,
  41: 490, 42: 480, 43: 470, 44: 460, 45: 450, 46: 440, 47: 430, 48: 420,
  49: 410, 50: 400, 51: 390, 52: 380, 53: 370, 54: 360, 55: 350, 56: 340,
  57: 330, 58: 320, 59: 310, 60: 300, 61: 292, 62: 284, 63: 276, 64: 270,
  65: 265, 66: 260, 67: 255, 68: 250, 69: 245, 70: 240, 71: 235, 72: 230,
  73: 225, 74: 220, 75: 215, 76: 210, 77: 205, 78: 200, 79: 195, 80: 190,
  81: 185, 82: 180, 83: 175, 84: 170, 85: 165, 86: 160, 87: 155, 88: 150,
  89: 145, 90: 140, 91: 136, 92: 132, 93: 128, 94: 124, 95: 120, 96: 116,
  97: 112, 98: 108, 99: 104, 100: 100, 101: 96, 102: 92, 103: 88, 104: 86,
  105: 84, 106: 82, 107: 80, 108: 78, 109: 76, 110: 74, 111: 72, 112: 70,
  113: 68, 114: 66, 115: 64, 116: 62, 117: 60, 118: 58, 119: 56, 120: 54,
  121: 52, 122: 50, 123: 49, 124: 48, 125: 47, 126: 46, 127: 45, 128: 44,
  129: 43, 130: 42, 131: 41, 132: 40, 133: 39.5, 134: 39, 135: 38.5, 136: 38,
  137: 37.5, 138: 37, 139: 36.5, 140: 36, 141: 35.5, 142: 35, 143: 34.5, 144: 34,
  145: 33.5, 146: 33, 147: 32.6, 148: 32.2, 149: 31.8, 150: 31.4, 151: 31, 152: 31.8,
  153: 31.2, 154: 30.8, 155: 30.4, 156: 30, 157: 29.6, 158: 29.2, 159: 28.8, 160: 28.4,
  161: 28, 162: 27.6, 163: 27.2, 164: 26.8, 165: 26.4, 166: 26, 167: 25.6, 168: 25.2,
  169: 24.8, 170: 24.4, 171: 24, 172: 23.6, 173: 23.2, 174: 22.8, 175: 22.4, 176: 22,
  177: 21.6, 178: 21.2, 179: 20.8, 180: 20.4, 181: 20, 182: 19.6, 183: 19.2, 184: 18.8,
  185: 18.4, 186: 18, 187: 17.6, 188: 17.2, 189: 16.8, 190: 16.4, 191: 16, 192: 15.6,
  193: 15.2, 194: 14.8, 195: 14.4, 196: 14, 197: 13.6, 198: 13.2, 199: 12.8, 200: 12.4,
  201: 12, 202: 11.6, 203: 11.2, 204: 10.8, 205: 10.4, 206: 10, 207: 9.6, 208: 9.2,
  209: 8.8, 210: 8.4, 211: 8, 212: 7.6, 213: 7.2, 214: 6.8, 215: 6.4, 216: 6,
  217: 5.6, 218: 5.2, 219: 4.8, 220: 4.4, 221: 4, 222: 3.6, 223: 3.3, 224: 3
};

export type DraftChartId = "jimmy_johnson" | "rich_hill";
export const DEFAULT_TRADE_CHART_ID: DraftChartId = "jimmy_johnson";
export const PICKS_PER_ROUND = 32;
export const MAX_CHART_PICK = 224;

export function chartVersion(id: DraftChartId): string {
  return id === "rich_hill" ? RICH_HILL_CHART_VERSION : JIMMY_JOHNSON_CHART_VERSION;
}

export function draftPickChartValue(pick: number, chartId: DraftChartId = DEFAULT_TRADE_CHART_ID): number {
  if (chartId === "rich_hill") return richHillPickValue(pick);
  const p = Math.max(1, Math.min(224, Math.round(pick)));
  return JIMMY_JOHNSON_CHART[p] ?? 3;
}

const CHART_TAIL_DECAY = 0.5;

/** Unplaced future 1sts — chart slot before time discount (≈ middle of round 1). */
export const FUTURE_ROUND1_PROJECTED_PICK = 16;

export function futurePickSlot(pickNumber: number, yearsInFuture: number): number {
  if (yearsInFuture <= 0) return pickNumber;
  return Math.min(MAX_CHART_PICK, pickNumber + PICKS_PER_ROUND * yearsInFuture);
}

/**
 * Future-year round-1 value: project to `FUTURE_ROUND1_PROJECTED_PICK`, then one
 * chart slot (32 picks) per calendar year out — no anchor pick, no second pass.
 */
export function futureRound1ProjectedValue(
  yearsOut: number,
  chartId: DraftChartId = DEFAULT_TRADE_CHART_ID,
): number {
  if (yearsOut <= 0) {
    return draftPickChartValue(FUTURE_ROUND1_PROJECTED_PICK, chartId);
  }
  const slot = futurePickSlot(FUTURE_ROUND1_PROJECTED_PICK, yearsOut);
  return draftPickChartValue(slot, chartId);
}

/** One-round-per-year discount vs the same anchor slot (later-round future picks). */
export function futurePickRatio(
  pickNumber: number,
  yearsInFuture: number,
  chartId: DraftChartId = DEFAULT_TRADE_CHART_ID,
): number {
  if (yearsInFuture <= 0) return 1;
  const base = draftPickChartValue(pickNumber, chartId);
  if (base <= 0) return 1;
  const target = pickNumber + PICKS_PER_ROUND * yearsInFuture;
  const clamped = Math.min(MAX_CHART_PICK, target);
  let value = draftPickChartValue(clamped, chartId);
  const overflow = target - clamped;
  if (overflow > 0) {
    value *= CHART_TAIL_DECAY ** (overflow / PICKS_PER_ROUND);
  }
  return Math.min(1, value / base);
}
