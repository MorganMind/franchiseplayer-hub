export type ProspectSummary = {
  id: string;
  slug: string;
  fullName: string;
  position: string;
  positionGroup: string;
  school?: string;
  classYear?: string;
  draftYear?: number;
  fvProjected?: number | null;
  consensusRank?: number | null;
  boardSourceCount?: number | null;
  headshotUrl?: string | null;
  heightIn?: number | null;
  weightLb?: number | null;
};

export type PlayerDetail = {
  id: string;
  slug: string;
  fullName: string;
  position: string;
  positionGroup: string;
  school?: string;
  classYear?: string;
  draftYear?: number;
  status?: "historical" | "prospect" | "nfl_roster";
  heightIn?: number;
  weightLb?: number;
  headshotUrl?: string | null;
  fv: { projected?: number | null; realized?: number | null };
  measurables: Record<string, number>;
  scores: {
    metricKey: string;
    score: number;
    rawValue?: number;
    sizeAdjusted: number;
  }[];
  production: { season: number; statKey: string; statValue: number }[];
  comps: {
    slug: string;
    fullName: string;
    similarityPct: number;
    draftYear?: number | null;
    fvProjected?: number | null;
    fvRealized?: number | null;
  }[];
  scoutingReport?: string | null;
  highlights: { title: string; url: string; source?: string; duration?: string }[];
};