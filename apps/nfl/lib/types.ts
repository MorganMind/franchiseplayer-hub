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
  heightIn?: number;
  weightLb?: number;
  headshotUrl?: string;
  fv: { projected?: number | null; realized?: number | null };
  measurables: Record<string, number>;
  scores: {
    metricKey: string;
    score: number;
    rawValue?: number;
    sizeAdjusted: number;
  }[];
  production: { season: number; statKey: string; statValue: number }[];
  comps: { slug: string; fullName: string; similarityPct: number }[];
  scoutingReport?: string | null;
  highlights: { title: string; url: string; source?: string; duration?: string }[];
};