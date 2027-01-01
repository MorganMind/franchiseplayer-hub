import {
  type DraftChartId,
  DEFAULT_TRADE_CHART_ID,
  draftPickChartValue,
  futurePickRatio,
  futureRound1ProjectedValue,
} from "./draft-charts";
import type { TradeAsset, TradePickAsset, TradePlayerAsset } from "./draft-trade-types";

/** Premium on traded player value vs consensus pick slot (QB first among positions). */
const PLAYER_POSITION_PREMIUM: Record<string, number> = {
  QB: 1.18,
  EDGE: 1.06,
  OT: 1.05,
  WR: 1.04,
  CB: 1.03,
};

export function pickAssetValue(
  pick: TradePickAsset,
  chartId: DraftChartId = DEFAULT_TRADE_CHART_ID,
): number {
  const years = pick.yearsOut ?? 0;
  if (years <= 0) {
    return draftPickChartValue(pick.overall, chartId);
  }
  if (pick.round === 1) {
    return futureRound1ProjectedValue(years, chartId);
  }
  const base = draftPickChartValue(pick.overall, chartId);
  return base * futurePickRatio(pick.overall, years, chartId);
}

export function playerAssetValue(
  player: TradePlayerAsset,
  consensusRank: number | null | undefined,
  chartId: DraftChartId = DEFAULT_TRADE_CHART_ID,
): number {
  const slot = consensusRank != null && consensusRank > 0 ? consensusRank : 120;
  const fair = draftPickChartValue(Math.min(224, slot), chartId);
  const pos = player.position.toUpperCase();
  const prem = PLAYER_POSITION_PREMIUM[pos] ?? 1;
  return fair * prem;
}

export function tradeAssetsValue(
  assets: TradeAsset[],
  opts: {
    chartId?: DraftChartId;
    consensusRankForPlayer?: (slug: string) => number | null | undefined;
  } = {},
): number {
  const chartId = opts.chartId ?? DEFAULT_TRADE_CHART_ID;
  let total = 0;
  for (const a of assets) {
    if (a.kind === "pick") {
      total += pickAssetValue(a, chartId);
    } else {
      total += playerAssetValue(
        a,
        opts.consensusRankForPlayer?.(a.slug),
        chartId,
      );
    }
  }
  return Math.round(total * 10) / 10;
}