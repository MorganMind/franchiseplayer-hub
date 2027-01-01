import type { DraftChartId } from "./draft-charts";
import {
  pickAssetValue,
  playerAssetValue,
} from "./draft-trade-valuation";
import type {
  CpuOfferPackageStyle,
  TradeAsset,
  TradeOffer,
  TradePickAsset,
} from "./draft-trade-types";

const PACKAGE_STYLE_LABELS: Record<CpuOfferPackageStyle, string> = {
  sequential: "Current-year focus",
  staggered: "Spread picks",
  future_lean: "Future picks",
  sparse_current: "Light this year",
};

export function cpuOfferPackageStyleLabel(
  style: CpuOfferPackageStyle | undefined,
): string | null {
  if (!style) return null;
  return PACKAGE_STYLE_LABELS[style] ?? null;
}

/** Fallback when draft class year is unknown (lobby default). */
export const DEFAULT_MOCK_DRAFT_CLASS_YEAR = 2027;

export function resolveDraftClassYear(
  draftClassYear: number | null | undefined,
  offer?: Pick<TradeOffer, "draftClassYear"> | null,
): number {
  const y = draftClassYear ?? offer?.draftClassYear;
  return y != null && Number.isFinite(y) ? y : DEFAULT_MOCK_DRAFT_CLASS_YEAR;
}

/** Calendar year for a pick in the mock (yearsOut 0 = current draft class). */
export function draftCalendarYear(
  yearsOut: number | undefined,
  draftClassYear: number,
): number {
  return draftClassYear + Math.max(0, yearsOut ?? 0);
}

/**
 * Future trade picks — user-facing copy:
 * - Always calendar year (never "next year" / "in 2y").
 * - yearsOut >= 1: calendar year + round (never "next year").
 */
export function formatTradePickAsset(
  asset: TradePickAsset,
  draftClassYear: number = DEFAULT_MOCK_DRAFT_CLASS_YEAR,
): string {
  const yearsOut = asset.yearsOut ?? 0;
  if (yearsOut <= 0) {
    return `R${asset.round} #${asset.overall}`;
  }
  const year = draftCalendarYear(yearsOut, draftClassYear);
  return `${year} R${asset.round}`;
}

export function formatTradeAsset(
  asset: TradeAsset,
  draftClassYear?: number,
): string {
  const year = resolveDraftClassYear(draftClassYear);
  if (asset.kind === "player") {
    return `${asset.position} ${asset.name}`;
  }
  return formatTradePickAsset(asset, year);
}

export function assetChartValue(
  asset: TradeAsset,
  chartId: DraftChartId,
): number {
  if (asset.kind === "pick") return pickAssetValue(asset, chartId);
  return playerAssetValue(asset, null, chartId);
}

/** User-facing sides (CPU offer is from their POV give/get). */
export function tradeSidesForUser(offer: TradeOffer): {
  youReceive: TradeAsset[];
  youSend: TradeAsset[];
} {
  return {
    youReceive: offer.give,
    youSend: offer.get,
  };
}