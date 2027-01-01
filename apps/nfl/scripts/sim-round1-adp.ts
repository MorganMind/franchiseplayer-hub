/**
 * Round 1 ADP from CPU sims (dice + variance). Sorted by R1 ADP.
 * Usage: npx tsx scripts/sim-round1-adp.ts [simCount] [rounds]
 */

import {
  applyUniqueConsensusRanks,
  sortProspectsByConsensus,
} from "../lib/dedupe-prospects";
import { createDraftDiceState } from "../lib/mock-draft-dice";
import {
  bestAiPick,
  DEFAULT_ROUNDS,
  draftOrderForRounds,
  pickNumbersAt,
  positionGroupForPick,
  teamOnClock,
  type DraftPickSlot,
  type MockPick,
  type MockProspect,
  type MockTeam,
} from "../lib/mock-draft-engine";
import { createTeamVarianceProfiles } from "../lib/mock-draft-variance";
import type { ProspectSummary } from "../lib/types";

const API_BASE = (
  process.env.FP_API_URL ??
  process.env.NEXT_PUBLIC_FP_API_URL ??
  "http://localhost:8000/api/v1"
).replace(/\/$/, "");

const SIM_COUNT = Math.max(1, Number(process.argv[2] ?? 100));
const ROUNDS = Math.max(1, Number(process.argv[3] ?? DEFAULT_ROUNDS));

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  const body = (await res.json()) as { data?: T };
  return (body.data ?? body) as T;
}

type ApiTeam = {
  id: string;
  abbr: string;
  name: string;
  draftOrderSlot?: number | null;
  needs: { positionGroup: string; needScore: number }[];
};

type ApiDraftPick = {
  overallPick: number;
  round: number;
  pickInRound: number;
  teamAbbr: string;
};

function toPickSlots(rows: ApiDraftPick[]): DraftPickSlot[] {
  return [...rows]
    .sort((a, b) => a.overallPick - b.overallPick)
    .map((r) => ({
      overall: r.overallPick,
      round: r.round,
      pickInRound: r.pickInRound,
      teamAbbr: r.teamAbbr,
    }));
}

function toMockProspect(p: ProspectSummary): MockProspect {
  return {
    slug: p.slug,
    fullName: p.fullName,
    position: p.position,
    positionGroup: p.positionGroup,
    consensusRank: p.consensusRank,
    fvProjected: p.fvProjected,
  };
}

function draftedByGroupForTeam(
  teamId: string,
  draftPicks: MockPick[],
  prospectBySlug: Map<string, MockProspect>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const pick of draftPicks) {
    if (pick.teamId !== teamId) continue;
    const prospect = prospectBySlug.get(pick.slug);
    if (!prospect) continue;
    const g = positionGroupForPick(prospect.position, prospect.positionGroup);
    counts[g] = (counts[g] ?? 0) + 1;
  }
  return counts;
}

function runSim(
  teams: MockTeam[],
  prospects: MockProspect[],
  draftOrder: DraftPickSlot[],
  simSeed: number,
  pickCap: number,
): MockPick[] {
  const teamCount = teams.length || 32;
  const variances = createTeamVarianceProfiles(teams, simSeed);
  const dice = createDraftDiceState(simSeed, prospects, pickCap);
  const prospectBySlug = new Map(prospects.map((p) => [p.slug, p]));
  const picks: MockPick[] = [];
  let pool = [...prospects];

  while (picks.length < pickCap) {
    const clock = teamOnClock(picks.length, teams, draftOrder);
    if (!clock) break;
    const nums = pickNumbersAt(picks.length, draftOrder, teamCount);
    const choice = bestAiPick(
      clock,
      pool,
      {
        round: nums.round,
        overall: nums.overall,
        pickIndex: picks.length,
        teamAbbr: clock.abbr,
      },
      {
        draftedByGroup: draftedByGroupForTeam(clock.id, picks, prospectBySlug),
        availablePool: pool,
        draftOrder,
        teamVariance: variances.get(clock.id),
        dice,
      },
    );
    if (!choice) break;
    picks.push({
      round: nums.round,
      pick: nums.pick,
      overall: nums.overall,
      pickIndex: picks.length,
      teamId: clock.id,
      teamAbbr: clock.abbr,
      slug: choice.slug,
      name: choice.fullName,
    });
    pool = pool.filter((p) => p.slug !== choice.slug);
  }
  return picks;
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

async function main() {
  const [prospectRows, teamRows, orderRows] = await Promise.all([
    fetchJson<ProspectSummary[]>("/nfl/prospects?sort=board"),
    fetchJson<ApiTeam[]>("/nfl/teams"),
    fetchJson<ApiDraftPick[]>("/nfl/draft-order"),
  ]);

  if (!prospectRows.length || !teamRows.length || !orderRows.length) {
    throw new Error("Missing prospects, teams, or draft order from API");
  }

  const normalized = applyUniqueConsensusRanks(prospectRows);
  const prospectBySlug = new Map(normalized.map((p) => [p.slug, p]));

  const teams: MockTeam[] = teamRows.map((t) => ({
    id: t.id,
    abbr: t.abbr,
    name: t.name,
    draftOrderSlot: t.draftOrderSlot,
    needs: t.needs ?? [],
  }));
  const prospects = normalized.map(toMockProspect);
  const draftOrder = draftOrderForRounds(toPickSlots(orderRows), ROUNDS);
  const pickCap = draftOrder.length;

  const r1OverallsBySlug = new Map<string, number[]>();

  for (let sim = 0; sim < SIM_COUNT; sim++) {
    const seed = 10_000 + sim;
    const picks = runSim(teams, prospects, draftOrder, seed, pickCap);
    for (const pick of picks) {
      if (pick.round !== 1) continue;
      const list = r1OverallsBySlug.get(pick.slug) ?? [];
      list.push(pick.overall);
      r1OverallsBySlug.set(pick.slug, list);
    }
  }

  type Row = {
    slug: string;
    cons: number | null;
    name: string;
    pos: string;
    r1Pct: number;
    adp: number;
    low: number;
    high: number;
  };

  const rows: Row[] = [];
  for (const [slug, overalls] of r1OverallsBySlug) {
    const meta = prospectBySlug.get(slug);
    if (!meta || overalls.length === 0) continue;
    rows.push({
      slug,
      cons: meta.consensusRank ?? null,
      name: meta.fullName,
      pos: meta.position,
      r1Pct: (overalls.length / SIM_COUNT) * 100,
      adp: mean(overalls),
      low: Math.min(...overalls),
      high: Math.max(...overalls),
    });
  }

  rows.sort((a, b) => {
    if (a.adp !== b.adp) return a.adp - b.adp;
    return b.r1Pct - a.r1Pct;
  });

  console.log(
    `\nRound 1 ADP · ${SIM_COUNT} CPU sims · ${ROUNDS} rounds · dice on\nAPI: ${API_BASE}\n`,
  );
  console.log(
    "R1%".padStart(5) +
      "  " +
      "ADP".padStart(5) +
      "  " +
      "Low".padStart(4) +
      "  " +
      "High".padStart(4) +
      "  " +
      "cons".padStart(4) +
      "  player",
  );
  console.log("-".repeat(78));

  for (const r of rows) {
    const cons = r.cons != null ? String(r.cons) : "—";
    console.log(
      `${r.r1Pct.toFixed(0).padStart(4)}%` +
        `  ${r.adp.toFixed(1).padStart(5)}` +
        `  ${String(r.low).padStart(4)}` +
        `  ${String(r.high).padStart(4)}` +
        `  ${cons.padStart(4)}` +
        `  ${r.name} (${r.pos})`,
    );
  }

  console.log(`\n${rows.length} players with ≥1 round-1 selection.\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});