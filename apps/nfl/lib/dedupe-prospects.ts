import type { ProspectSummary } from "./types";
import { formatPlayerName } from "./decode-html-entities";

export function normalizeProspectName(name: string): string {
  return formatPlayerName(name)
    .toLowerCase()
    .replace(/[.'’`-]/g, "")
    .replace(/\s+(jr|sr|ii|iii|iv|v)\.?$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Collapse legacy HTML-entity duplicate rows (e.g. `trey-x27-dez` vs `trey-dez`). */
export function dedupeProspects(prospects: ProspectSummary[]): ProspectSummary[] {
  const best = new Map<string, ProspectSummary>();

  const sortKey = (p: ProspectSummary): [number, number, number] => {
    const rank = p.consensusRank ?? 10_000;
    const sources = p.boardSourceCount ?? 0;
    const legacySlug = p.slug.includes("x27") ? 1 : 0;
    return [rank, -sources, legacySlug];
  };

  for (const raw of prospects) {
    const p = { ...raw, fullName: formatPlayerName(raw.fullName) };
    const key = normalizeProspectName(p.fullName);
    const prev = best.get(key);
    if (!prev || sortKey(p) < sortKey(prev)) best.set(key, p);
  }
  return [...best.values()];
}

/** Sort key for big-board ordering (matches mock draft list). */
export function sortProspectsByConsensus(
  a: ProspectSummary,
  b: ProspectSummary,
): number {
  const ra = a.consensusRank ?? 9_999;
  const rb = b.consensusRank ?? 9_999;
  if (ra !== rb) return ra - rb;
  return a.fullName.localeCompare(b.fullName);
}

/**
 * Unique 1…N ordinals for ranked prospects — fixes duplicate consensus_big_board_rank rows in data.
 */
export function buildUniqueConsensusDisplayRanks(
  prospects: ProspectSummary[],
): Map<string, number> {
  const sorted = [...prospects].sort(sortProspectsByConsensus);
  const out = new Map<string, number>();
  let n = 0;
  for (const p of sorted) {
    if (p.consensusRank == null) continue;
    n += 1;
    out.set(p.slug, n);
  }
  return out;
}

export function applyUniqueConsensusRanks(
  prospects: ProspectSummary[],
): ProspectSummary[] {
  const ranks = buildUniqueConsensusDisplayRanks(prospects);
  return prospects.map((p) => {
    const next = ranks.get(p.slug);
    if (next == null || next === p.consensusRank) return p;
    return { ...p, consensusRank: next };
  });
}