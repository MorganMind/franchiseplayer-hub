export type HistoricalPlayerSummary = {
  id: string;
  fullName: string;
  position?: string | null;
  positionGroup?: string | null;
  school?: string | null;
  draftClassYear?: number | null;
  pfrId?: string | null;
};

export type HistoricalPlayerDetail = HistoricalPlayerSummary & {
  draft?: {
    draftYear?: number | null;
    round?: number | null;
    pickOverall?: number | null;
    teamAbbr?: string | null;
  } | null;
  measurables?: {
    eventYear?: number | null;
    heightIn?: number | null;
    weightLb?: number | null;
    forty?: number | null;
    vertical?: number | null;
    broad?: number | null;
    bench?: number | null;
    shuttle?: number | null;
    threeCone?: number | null;
  } | null;
};

export function formatHeight(inches?: number | null): string {
  if (inches == null) return "—";
  const total = Math.round(inches);
  const ft = Math.floor(total / 12);
  const inch = total % 12;
  return `${ft}-${inch}`;
}