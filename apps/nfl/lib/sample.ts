import type { PlayerDetail, ProspectSummary } from "./types";

export const SAMPLE_PROSPECTS: ProspectSummary[] = [
  {
    id: "1",
    slug: "marcus-ellison",
    fullName: "Marcus Ellison",
    position: "EDGE",
    positionGroup: "EDGE",
    school: "Georgia",
    classYear: "JR",
    draftYear: 2026,
    fvProjected: 91,
    consensusRank: 1,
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
    consensusRank: 2,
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
    consensusRank: 3,
  },
];

export function samplePlayer(slug: string): PlayerDetail | null {
  const base = SAMPLE_PROSPECTS.find((p) => p.slug === slug);
  if (!base) return null;
  if (slug === "marcus-ellison") {
    return {
      ...base,
      heightIn: 76,
      weightLb: 254,
      fv: { projected: 91, realized: null },
      measurables: {
        forty: 4.49,
        ten_split: 1.56,
        vertical: 39.5,
        three_cone: 6.98,
        bench: 24,
      },
      scores: [],
      production: [],
      comps: [],
      highlights: [],
    };
  }
  return {
    ...base,
    heightIn: slug === "caleb-finch" ? 75 : 76,
    weightLb: slug === "caleb-finch" ? 221 : 252,
    fv: { projected: base.fvProjected, realized: null },
    measurables:
      slug === "caleb-finch"
        ? { forty: 4.71, vertical: 32, broad: 118, three_cone: 7.05 }
        : { forty: 4.58, vertical: 34, broad: 125, bench: 24 },
    scores: [],
    production: [],
    comps: SAMPLE_PROSPECTS.filter((p) => p.slug !== slug)
      .slice(0, 2)
      .map((p, i) => ({ slug: p.slug, fullName: p.fullName, similarityPct: 76 - i * 8 })),
    highlights: [],
  };
}

export function sampleBoard(): ProspectSummary[] {
  return [...SAMPLE_PROSPECTS].sort(
    (a, b) => (b.fvProjected ?? 0) - (a.fvProjected ?? 0),
  );
}