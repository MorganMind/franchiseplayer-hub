import type { PlayerDetail, ProspectSummary } from "./types";

export const SAMPLE_PROSPECTS: ProspectSummary[] = [
  {
    id: "1",
    slug: "marcus-ellison",
    fullName: "Marcus Ellison",
    position: "WR",
    positionGroup: "WR",
    school: "Georgia",
    classYear: "JR",
    draftYear: 2026,
    fvProjected: 88.4,
  },
  {
    id: "2",
    slug: "caleb-finch",
    fullName: "Caleb Finch",
    position: "QB",
    positionGroup: "QB",
    school: "Texas",
    classYear: "SR",
    draftYear: 2026,
    fvProjected: 81.2,
  },
  {
    id: "3",
    slug: "derrick-wolfe",
    fullName: "Derrick Wolfe",
    position: "EDGE",
    positionGroup: "EDGE",
    school: "Alabama",
    classYear: "JR",
    draftYear: 2026,
    fvProjected: 85.6,
  },
];

export function samplePlayer(slug: string): PlayerDetail | null {
  const base = SAMPLE_PROSPECTS.find((p) => p.slug === slug);
  if (!base) return null;
  return {
    ...base,
    heightIn: slug === "marcus-ellison" ? 74 : slug === "caleb-finch" ? 75 : 76,
    weightLb: slug === "marcus-ellison" ? 198 : slug === "caleb-finch" ? 221 : 252,
    fv: { projected: base.fvProjected, realized: null },
    measurables:
      slug === "marcus-ellison"
        ? { forty: 4.38, vertical: 39.5, broad: 132, threeCone: 6.92, shuttle: 4.05 }
        : slug === "caleb-finch"
          ? { forty: 4.71, vertical: 32, broad: 118, threeCone: 7.05 }
          : { forty: 4.58, vertical: 34, broad: 125, bench: 24 },
    scores: [
      { metricKey: "forty", score: 92, rawValue: 4.38, sizeAdjusted: 94 },
      { metricKey: "vertical", score: 84, rawValue: 39.5, sizeAdjusted: 86 },
      { metricKey: "prod_receiving_yards", score: 88, rawValue: 1182, sizeAdjusted: 88 },
    ],
    production: [
      { season: 2025, statKey: "receiving_yards", statValue: 1182 },
      { season: 2025, statKey: "dominator", statValue: 0.31 },
    ],
    comps: SAMPLE_PROSPECTS.filter((p) => p.slug !== slug)
      .slice(0, 2)
      .map((p, i) => ({ slug: p.slug, fullName: p.fullName, similarityPct: 76 - i * 8 })),
    scoutingReport:
      "Ellison profiles as a true vertical stressor: FP Score sits in the top tier for WRs, with a rare Mass×Speed corner placement and strong dominator production. Comps cluster around recent SEC separators with similar size-adjusted explosion.",
    highlights: [
      {
        title: "Georgia vs LSU — all targets",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        source: "YouTube",
        duration: "6:12",
      },
    ],
  };
}

export function sampleBoard(): ProspectSummary[] {
  return [...SAMPLE_PROSPECTS].sort(
    (a, b) => (b.fvProjected ?? 0) - (a.fvProjected ?? 0),
  );
}