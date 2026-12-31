/**
 * Score breakdown for one team at one pick.
 * Usage: npx tsx scripts/debug-pick-score.ts LAC 3 smith stewart
 */

import {
  bestAiPick,
  buildPickScoreEnv,
  boardSlideBonus,
  pickCompositeScore,
  talentScore,
  type DraftPickSlot,
  type MockProspect,
  type MockTeam,
} from "../lib/mock-draft-engine";
import {
  buildBpaTalentOrder,
  consensusBoardReach,
  needTermReachModifier,
} from "../lib/mock-draft-need-proximity";
import { richHillCapitalWastePenalty } from "../lib/rich-hill-draft-chart";
import { teamNeedPullScale } from "../lib/position-franchise-value";

const API_BASE = (
  process.env.FP_API_URL ??
  process.env.NEXT_PUBLIC_FP_API_URL ??
  "http://localhost:8000/api/v1"
).replace(/\/$/, "");

const teamAbbr = (process.argv[2] ?? "LAC").toUpperCase();
const overall = Number(process.argv[3] ?? 3);
const slugA = process.argv[4] ?? "jeremiah-smith";
const slugB = process.argv[5] ?? "dylan-stewart";

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  const body = (await res.json()) as { data?: T };
  return (body.data ?? body) as T;
}

type Prospect = {
  slug: string;
  fullName: string;
  position: string;
  positionGroup?: string;
  consensusRank?: number | null;
  fvProjected?: number | null;
};

async function main() {
  const [prospects, teams, orderRows] = await Promise.all([
    fetchJson<Prospect[]>("/nfl/prospects?sort=board"),
    fetchJson<
      {
        id: string;
        abbr: string;
        name: string;
        needs: { positionGroup: string; needScore: number }[];
      }[]
    >("/nfl/teams"),
    fetchJson<
      {
        overallPick: number;
        round: number;
        pickInRound: number;
        teamAbbr: string;
      }[]
    >("/nfl/draft-order"),
  ]);

  const draftOrder: DraftPickSlot[] = [...orderRows]
    .sort((a, b) => a.overallPick - b.overallPick)
    .map((r) => ({
      overall: r.overallPick,
      round: r.round,
      pickInRound: r.pickInRound,
      teamAbbr: r.teamAbbr,
    }));

  const pickIndex = draftOrder.findIndex((s) => s.overall === overall);
  const slot = draftOrder[pickIndex];
  if (!slot || slot.teamAbbr.toUpperCase() !== teamAbbr) {
    console.log(
      `Pick ${overall} is ${slot?.teamAbbr ?? "?"}, not ${teamAbbr}. Using ${slot?.teamAbbr} at index ${pickIndex}.`,
    );
  }

  const teamRow = teams.find((t) => t.abbr.toUpperCase() === teamAbbr);
  if (!teamRow) throw new Error(`No team ${teamAbbr}`);

  const team: MockTeam = {
    id: teamRow.id,
    abbr: teamRow.abbr,
    name: teamRow.name,
    needs: teamRow.needs,
  };

  const taken = new Set<string>();
  for (let i = 0; i < pickIndex; i++) {
    const clock = draftOrder[i]!.teamAbbr;
    const choice = bestAiPick(
      teams.find((t) => t.abbr === clock)! as MockTeam,
      prospects.filter((p) => !taken.has(p.slug)) as MockProspect[],
      {
        round: draftOrder[i]!.round,
        overall: draftOrder[i]!.overall,
        pickIndex: i,
        teamAbbr: clock,
      },
      { draftOrder, availablePool: prospects.filter((p) => !taken.has(p.slug)) as MockProspect[] },
    );
    if (choice) taken.add(choice.slug);
  }

  const pool = prospects.filter((p) => !taken.has(p.slug)) as MockProspect[];
  const bpa = buildBpaTalentOrder(pool);
  const ctx = {
    round: slot?.round ?? 1,
    overall,
    pickIndex,
    teamAbbr,
  };
  const env = buildPickScoreEnv(team, pool, ctx, draftOrder, {});
  env.bpaRankBySlug = bpa.rankBySlug;
  env.topBpaTalent = bpa.topTalent;
  env.topBpaConsensusRank = bpa.topConsensusRank;

  console.log(`\n${teamAbbr} @ #${overall} (after ${pickIndex} picks)`);
  console.log("Needs:", team.needs.sort((a, b) => b.needScore - a.needScore).map((n) => `${n.positionGroup} ${n.needScore}`).join(", "));
  console.log(`Top BPA left: consensus #${bpa.topConsensusRank}, talent ${bpa.topTalent}`);
  console.log("Taken:", [...taken].join(", ") || "(none)");

  const slugs = [slugA, slugB];
  for (const slug of slugs) {
    const p = pool.find((x) => x.slug === slug || x.slug.includes(slug));
    if (!p) {
      console.log(`\n— ${slug}: not in pool`);
      continue;
    }
    const score = pickCompositeScore(p, env, { applyPickJitter: false });
    const g = p.positionGroup ?? p.position;
    const rawNeed = env.needMap[g] ?? 0;
    console.log(`\n${p.fullName} (${p.position}, board #${p.consensusRank}) slug=${p.slug}`);
    console.log(`  talentScore ${talentScore(p)} | bpaRank ${bpa.rankBySlug.get(p.slug)}`);
    console.log(`  composite ${score}`);
    console.log(`  reach ${consensusBoardReach(overall, p.consensusRank)} | needReachMod ${needTermReachModifier(overall, p.consensusRank, 1)}`);
    console.log(`  slideBonus ${boardSlideBonus(p.consensusRank, overall, 1)} | richHill penalty ${richHillCapitalWastePenalty(overall, p.consensusRank)}`);
    console.log(`  need pull scale (${g}) ${teamNeedPullScale(g)} | rawNeed ${rawNeed}`);
  }

  const top = [...pool]
    .map((p) => ({ p, s: pickCompositeScore(p, env, { applyPickJitter: false }) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 8);
  console.log("\nTop 8 at this pick (no jitter):");
  for (const { p, s } of top) {
    console.log(`  ${s.toFixed(1)} — ${p.fullName} (${p.position}) #${p.consensusRank}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});