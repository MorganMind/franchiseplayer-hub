/**
 * CPU mock draft: first N picks × many sims (same engine as mock-draft UI).
 * Usage: npx tsx scripts/sim-first-picks.ts [pickCount] [simCount]
 * Env: FP_API_URL or NEXT_PUBLIC_FP_API_URL (default http://localhost:8000/api/v1)
 */

import {
  bestAiPick,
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

const PICK_COUNT = Math.max(1, Number(process.argv[2] ?? 10));
const SIM_COUNT = Math.max(1, Number(process.argv[3] ?? 100));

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

async function main() {
  const [prospectRows, teamRows, orderRows] = await Promise.all([
    fetchJson<ProspectSummary[]>("/nfl/prospects?sort=board"),
    fetchJson<ApiTeam[]>("/nfl/teams"),
    fetchJson<ApiDraftPick[]>("/nfl/draft-order"),
  ]);

  if (!prospectRows.length || !teamRows.length || !orderRows.length) {
    throw new Error("Missing prospects, teams, or draft order from API");
  }

  const teams: MockTeam[] = teamRows.map((t) => ({
    id: t.id,
    abbr: t.abbr,
    name: t.name,
    draftOrderSlot: t.draftOrderSlot,
    needs: t.needs ?? [],
  }));
  const prospects = prospectRows.map(toMockProspect);
  const pickSlots = toPickSlots(orderRows);
  const draftOrder = draftOrderForRounds(pickSlots, 7).slice(0, PICK_COUNT);
  if (draftOrder.length < PICK_COUNT) {
    console.warn(`Draft order only has ${draftOrder.length} slots (wanted ${PICK_COUNT})`);
  }
  const pickCap = draftOrder.length;

  const freqByOverall = new Map<number, Map<string, number>>();
  const labelBySlug = new Map<string, string>();

  for (let sim = 0; sim < SIM_COUNT; sim++) {
    const seed = 10_000 + sim;
    const picks = runSim(teams, prospects, draftOrder, seed, pickCap);
    for (const p of picks) {
      labelBySlug.set(p.slug, p.name);
      let m = freqByOverall.get(p.overall);
      if (!m) {
        m = new Map();
        freqByOverall.set(p.overall, m);
      }
      m.set(p.slug, (m.get(p.slug) ?? 0) + 1);
    }
  }

  console.log(
    `\nCPU mock — first ${pickCap} picks × ${SIM_COUNT} sims (API ${API_BASE})\n`,
  );

  for (let o = 1; o <= pickCap; o++) {
    const slot = draftOrder.find((s) => s.overall === o) ?? draftOrder[o - 1];
    const team = slot?.teamAbbr ?? "?";
    const m = freqByOverall.get(o);
    if (!m || m.size === 0) {
      console.log(`#${o} ${team}: —`);
      continue;
    }
    const rows = [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([slug, n]) => {
        const pct = ((n / SIM_COUNT) * 100).toFixed(0);
        const pos =
          prospects.find((x) => x.slug === slug)?.position ?? "";
        return `${labelBySlug.get(slug) ?? slug} (${pos}) ${pct}%`;
      });
    const top = rows[0];
    const rest =
      rows.length > 1 ? ` | also: ${rows.slice(1, 4).join("; ")}` : "";
    console.log(`#${o} ${team}: ${top}${rest}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});