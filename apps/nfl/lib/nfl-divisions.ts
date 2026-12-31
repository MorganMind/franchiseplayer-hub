/** Division labels for mock-draft conference grid (abbr → division). */
export const TEAM_DIVISION: Record<string, string> = {
  BUF: "AFC East",
  MIA: "AFC East",
  NE: "AFC East",
  NYJ: "AFC East",
  BAL: "AFC North",
  CIN: "AFC North",
  CLE: "AFC North",
  PIT: "AFC North",
  HOU: "AFC South",
  IND: "AFC South",
  JAX: "AFC South",
  TEN: "AFC South",
  DEN: "AFC West",
  KC: "AFC West",
  LV: "AFC West",
  LAC: "AFC West",
  DAL: "NFC East",
  NYG: "NFC East",
  PHI: "NFC East",
  WAS: "NFC East",
  CHI: "NFC North",
  DET: "NFC North",
  GB: "NFC North",
  MIN: "NFC North",
  ATL: "NFC South",
  CAR: "NFC South",
  NO: "NFC South",
  TB: "NFC South",
  ARI: "NFC West",
  LAR: "NFC West",
  SF: "NFC West",
  SEA: "NFC West",
};

export const DIVISION_ORDER = [
  "AFC East",
  "AFC North",
  "AFC South",
  "AFC West",
  "NFC East",
  "NFC North",
  "NFC South",
  "NFC West",
] as const;

export function conferenceFromAbbr(abbr: string): "AFC" | "NFC" {
  const div = TEAM_DIVISION[abbr.toUpperCase()] ?? "";
  return div.startsWith("NFC") ? "NFC" : "AFC";
}