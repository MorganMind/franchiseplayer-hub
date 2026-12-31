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