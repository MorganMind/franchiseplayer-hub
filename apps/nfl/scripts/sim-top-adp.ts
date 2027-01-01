/**
 * Full CPU mock drafts — ADP for top-N consensus prospects.
 * Usage: npx tsx scripts/sim-top-adp.ts [simCount] [topN] [rounds]
 */

import {
  applyUniqueConsensusRanks,
  sortProspectsByConsensus,
} from "../lib/dedupe-prospects";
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
import { createDraftDiceState } from "../lib/mock-draft-dice";
import { createTeamVarianceProfiles } from "../lib/mock-draft-variance";
import type { ProspectSummary } from "../lib/types";

const API_BASE = (
  process.env.FP_API_URL ??
  process.env.NEXT_PUBLIC_FP_API_URL ??
  "http://localhost:8000/api/v1"
).replace(/\/$/, "");

const SIM_COUNT = Math.max(1, Number(process.argv[2] ?? 100));
const TOP_N = Math.max(1, Number(process.argv[3] ?? 20));
const ROUNDS = Math.max(1, Number(process.argv[4] ?? DEFAULT_ROUNDS));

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
  if (xs.length === 0) return NaN;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const v = xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(v);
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
  const top = [...normalized]
    .filter((p) => p.consensusRank != null)
    .sort(sortProspectsByConsensus)
    .slice(0, TOP_N);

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

  const overallsBySlug = new Map<string, number[]>();
  for (const p of top) overallsBySlug.set(p.slug, []);

  for (let sim = 0; sim < SIM_COUNT; sim++) {
    const seed = 10_000 + sim;
    const picks = runSim(teams, prospects, draftOrder, seed, pickCap);
    for (const pick of picks) {
      const bucket = overallsBySlug.get(pick.slug);
      if (bucket) bucket.push(pick.overall);
    }
  }

  console.log(
    `\nADP — top ${TOP_N} consensus · ${SIM_COUNT} full CPU sims (${ROUNDS} rds, ${pickCap} picks)\nAPI: ${API_BASE}\n`,
  );
  console.log(
    "cons".padStart(4) +
      "  " +
      "ADP".padStart(6) +
      "  " +
      "min".padStart(4) +
      "  " +
      "max".padStart(4) +
      "  " +
      "σ".padStart(5) +
      "  player",
  );
  console.log("-".repeat(72));

  for (const p of top) {
    const xs = overallsBySlug.get(p.slug) ?? [];
    if (xs.length === 0) {
      console.log(
        `${String(p.consensusRank).padStart(4)}  ` +
          "   —   —   —     —  " +
          `${p.fullName} (${p.position}) — not drafted`,
      );
      continue;
    }
    const adp = mean(xs);
    const mn = Math.min(...xs);
    const mx = Math.max(...xs);
    const sd = stdev(xs);
    console.log(
      `${String(p.consensusRank).padStart(4)}  ` +
        `${adp.toFixed(1).padStart(6)}  ` +
        `${String(mn).padStart(4)}  ` +
        `${String(mx).padStart(4)}  ` +
        `${sd.toFixed(1).padStart(5)}  ` +
        `${p.fullName} (${p.position})`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});