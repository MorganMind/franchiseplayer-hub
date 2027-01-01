export const PICKS_PER_ROUND = 32;
export const DEFAULT_ROUNDS = 7;
export const MAX_ROUNDS = 7;

export type DraftSpeed = "manual" | "slow" | "normal" | "fast" | "instant";

export const DRAFT_SPEED_MS: Record<DraftSpeed, number | null> = {
  manual: null,
  slow: 10_000,
  normal: 3_000,
  fast: 1_000,
  instant: 0,
};

/** One overall pick slot (Tankathon / API draft-order). */
export type DraftPickSlot = {
  overall: number;
  round: number;
  pickInRound: number;
  teamAbbr: string;
  compensatory?: boolean;
};

export type MockTeam = {
  id: string;
  abbr: string;
  name: string;
  draftOrderSlot?: number | null;
  logoUrl?: string | null;
  needs: { positionGroup: string; needScore: number }[];
};

export type MockProspect = {
  slug: string;
  fullName: string;
  position: string;
  positionGroup?: string;
  consensusRank?: number | null;
  fvProjected?: number | null;
};

export type AiPickContext = {
  round: number;
  overall: number;
  /** Index in draft order (0-based); enables next-pick survival estimates. */
  pickIndex?: number;
  teamAbbr?: string;
};

export type MockPick = {
  round: number;
  pick: number;
  overall: number;
  /** 0-based slot in live draft order when the pick was made (timeline source of truth). */
  pickIndex: number;
  teamId: string;
  teamAbbr: string;
  slug: string;
  name: string;
  compensatory?: boolean;
};

export { positionGroupForPick } from "./mock-draft-positions";
import { positionGroupForPick } from "./mock-draft-positions";
import {
  closePickSideBonus,
  closePickSideLeanBonus,
  offenseDefenseLeanFromSideWeakness,
  offenseDefenseSwingFromNeeds,
} from "./need-side-of-ball";
import { computeTeamSideWeaknessFromNeedMap } from "./team-side-weakness";
import {
  cpuCanDraftProspect,
  cpuScoringConsensusRank,
  pickOffScript,
  prospectEligibleForFirstOverall,
  CPU_ALWAYS_SHORTLIST_MAX_CONSENSUS,
  type DraftDiceState,
} from "./mock-draft-dice";

const CLOSE_PICK_SCORE_BAND = 4;

function applyClosePickSideNudges<T extends { score: number }>(
  scored: T[],
  needMap: Record<string, number>,
  round: number,
  groupFor: (row: T) => string,
): void {
  const odSwing = offenseDefenseSwingFromNeeds(needMap);
  const sideWeak = computeTeamSideWeaknessFromNeedMap(needMap);
  const odLean = offenseDefenseLeanFromSideWeakness(
    sideWeak.offense,
    sideWeak.defense,
  );
  const topRaw = scored.reduce((m, row) => Math.max(m, row.score), 0);
  for (const row of scored) {
    if (topRaw - row.score > CLOSE_PICK_SCORE_BAND) continue;
    const g = groupFor(row);
    row.score += closePickSideBonus(g, odSwing);
    row.score += closePickSideLeanBonus(
      g,
      odLean,
      round,
      sideWeak.offense,
      sideWeak.defense,
    );
    row.score = Math.round(row.score * 10) / 10;
  }
}
import {
  buildPositionDepthBoard,
  nextPickOverallForTeam,
  positionDepthNeedModifier,
  positionSurvivalAtNextPick,
  waitAtPositionNeedModifier,
} from "./mock-draft-position-market";
import { richHillCapitalWastePenalty } from "./rich-hill-draft-chart";
import {
  applyTalentTilt,
  pickTermJitter,
  type TeamDraftVariance,
} from "./mock-draft-variance";
import {
  buildBpaTalentOrder,
  eliteBpaNeedDampener,
  needCloseToBpaTalentBonus,
  needProximityToBpaBonus,
  needTermReachModifier,
} from "./mock-draft-need-proximity";
import { positionalValueByPick } from "./positional-value-by-pick";
import { teamNeedPullScale } from "./position-franchise-value";

export function orderedTeams(teams: MockTeam[]): MockTeam[] {
  return [...teams].sort(
    (a, b) => (a.draftOrderSlot ?? 99) - (b.draftOrderSlot ?? 99),
  );
}

export function draftOrderForRounds(
  draftOrder: DraftPickSlot[],
  rounds: number,
): DraftPickSlot[] {
  if (draftOrder.length === 0) return [];
  const cap = rounds * PICKS_PER_ROUND;
  return draftOrder.filter((s) => s.round <= rounds).slice(0, cap);
}

export function teamOnClock(
  pickIndex: number,
  teams: MockTeam[],
  draftOrder: DraftPickSlot[],
): MockTeam | undefined {
  if (teams.length === 0) return undefined;

  const slot = draftOrder[pickIndex];
  if (slot) {
    return teams.find(
      (t) => t.abbr.toUpperCase() === slot.teamAbbr.toUpperCase(),
    );
  }

  const order = orderedTeams(teams);
  const n = order.length;
  if (n === 0) return undefined;
  return order[pickIndex % n];
}

/** Draft-order index for UI: on-clock slot while live, last slot when complete. */
export function pickDisplayIndex(
  picksMade: number,
  pickCap: number,
  complete: boolean,
): number {
  if (pickCap <= 0) return 0;
  if (complete) return Math.max(0, Math.min(picksMade, pickCap) - 1);
  return Math.min(picksMade, pickCap - 1);
}

export function pickNumbersAt(
  pickIndex: number,
  draftOrder: DraftPickSlot[],
  teamCount: number,
): { round: number; pick: number; overall: number } {
  const slot = draftOrder[pickIndex];
  if (slot) {
    return {
      round: slot.round,
      pick: slot.pickInRound,
      overall: slot.overall,
    };
  }
  const round = Math.floor(pickIndex / teamCount) + 1;
  return {
    round,
    pick: (pickIndex % teamCount) + 1,
    overall: pickIndex + 1,
  };
}

/** Maps consensus big-board slot to a 0–99 talent scale (rank 1 ≈ 99, ~224 ≈ 68). */
export function consensusTalentFromRank(rank: number | null | undefined): number {
  if (rank == null || rank <= 0) return 55;
  const capped = Math.min(rank, 400);
  const score = 99 - ((capped - 1) * 42) / 299;
  return Math.round(Math.max(48, Math.min(99, score)) * 10) / 10;
}

/** BPA talent layer; folds in projected FV when scored (combine/production later). */
export function talentScore(
  p: MockProspect,
  boardRank?: number | null,
): number {
  const board = consensusTalentFromRank(boardRank ?? p.consensusRank);
  if (p.fvProjected != null) {
    return Math.round((p.fvProjected * 0.45 + board * 0.55) * 10) / 10;
  }
  return board;
}

/** @deprecated Use `teamNeedPullScale` from `./position-franchise-value` (QB-anchored). */
export function positionNeedMultiplier(positionGroup: string): number {
  return teamNeedPullScale(positionGroup);
}

/**
 * Need vs BPA blend (Madden needs are stretched 0–100 per position each compute).
 * Round 1 still leans talent; need share rises through day three.
 */
export const ROUND_PICK_TUNING: ReadonlyArray<{
  round: number;
  needWeight: number;
  talentWeight: number;
  /** Scales how hard a big slide pulls toward that player this round. */
  slideRoundMultiplier: number;
}> = [
  { round: 1, needWeight: 0.4, talentWeight: 0.6, slideRoundMultiplier: 1 },
  { round: 2, needWeight: 0.43, talentWeight: 0.57, slideRoundMultiplier: 1.08 },
  { round: 3, needWeight: 0.46, talentWeight: 0.54, slideRoundMultiplier: 1.16 },
  { round: 4, needWeight: 0.48, talentWeight: 0.52, slideRoundMultiplier: 1.24 },
  { round: 5, needWeight: 0.5, talentWeight: 0.5, slideRoundMultiplier: 1.32 },
  { round: 6, needWeight: 0.52, talentWeight: 0.48, slideRoundMultiplier: 1.4 },
  { round: 7, needWeight: 0.54, talentWeight: 0.46, slideRoundMultiplier: 1.48 },
];

/** Drafted counts at/above soft cap → skip unless player has fallen far on the board. */
export const POSITION_SOFT_CAP: Record<string, number> = {
  QB: 1,
  RB: 2,
  WR: 5,
  TE: 2,
  OT: 4,
  IOL: 5,
  EDGE: 4,
  IDL: 4,
  LB: 4,
  CB: 4,
  S: 3,
};

export type AiPickOptions = {
  /** Position-group counts already drafted by this team in the sim. */
  draftedByGroup?: Record<string, number>;
  /** Full remaining pool (for position depth / next-pick odds). */
  availablePool?: MockProspect[];
  draftOrder?: DraftPickSlot[];
  /** Per-team sim variance (jitter + philosophy). */
  teamVariance?: TeamDraftVariance;
  /** Trade / pre-commit: draft this player if still available. */
  forcedPickSlug?: string;
  /** Stable board scoring (no pick jitter) — used when naming a trade target. */
  deterministicScoring?: boolean;
  /** Dice-roll off-script slots + combine-freak board boosts for this sim. */
  dice?: DraftDiceState;
};

export type TeamInternalBoardEntry = {
  slug: string;
  fullName: string;
  position: string;
  positionGroup?: string;
  consensusRank?: number | null;
  teamRank: number;
  score: number;
};

export type PickScoreMode = {
  applyPickJitter?: boolean;
  teamVariance?: TeamDraftVariance;
  combineFreakTier?: Map<string, number>;
  consensusSlideDelta?: Map<string, number>;
};

export function tuningForRound(round: number) {
  return (
    ROUND_PICK_TUNING.find((r) => r.round === round) ??
    ROUND_PICK_TUNING[ROUND_PICK_TUNING.length - 1]!
  );
}

export function needBlendWeight(round: number): number {
  return tuningForRound(round).needWeight;
}

/**
 * Bonus when a ranked player is still on the board later than their consensus slot.
 * Rank 5 at pick 30 → slide 25 → large pull; rank 5 at pick 5 → no slide bonus.
 */
export function boardSlideBonus(
  rank: number | null | undefined,
  overall: number,
  round: number,
): number {
  if (rank == null || rank <= 0) return 0;
  const slide = overall - rank;
  if (slide <= 0) return 0;
  const { slideRoundMultiplier } = tuningForRound(round);
  const capped = Math.min(slide, 100);
  let bonus = capped * 0.82 * slideRoundMultiplier;
  if (round === 1 && overall <= 20 && rank <= 15 && slide >= 2) {
    const tier = (16 - Math.min(rank, 15)) / 15;
    bonus += tier * Math.min(slide, 12) * 1.05;
  }
  if (round === 1 && overall <= 8 && rank === 1 && slide >= 2) {
    bonus += 4 + Math.min(slide, 4) * 0.75;
  }
  return Math.round(Math.min(52, bonus) * 10) / 10;
}

/** Pull consensus #1 toward early R1 picks 2–10 (1.01 scoring stays need/BPA-only). */
export function consensusPremiumPickPull(
  rank: number | null | undefined,
  overall: number,
  round: number,
): number {
  if (rank == null || rank <= 0 || round !== 1 || overall <= 1) return 0;
  if (rank === 1) {
    if (overall <= 3) return 11;
    if (overall <= 6) return 6;
    if (overall <= 10) return 3;
    return 0;
  }
  if (rank <= 3 && overall <= rank + 2) {
    return Math.round((4 - rank) * 3 * 10) / 10;
  }
  return 0;
}

export function rosterSaturationPenalty(
  positionGroup: string,
  draftedCount: number,
  rank: number | null | undefined,
  overall: number,
): number {
  const g = positionGroup.trim().toUpperCase();
  const cap = POSITION_SOFT_CAP[g] ?? 4;
  if (draftedCount < cap) return 0;
  const slide = rank != null && rank > 0 ? Math.max(0, overall - rank) : 0;
  const overflow = draftedCount - cap + 1;
  let penalty = overflow * 14;
  if (slide >= 18) penalty *= 0.2;
  else if (slide >= 10) penalty *= 0.5;
  else if (slide >= 5) penalty *= 0.75;
  return Math.round(penalty * 10) / 10;
}

export type PickScoreEnv = {
  needMap: Record<string, number>;
  ctx: AiPickContext;
  draftedByGroup: Record<string, number>;
  depthBoard: ReturnType<typeof buildPositionDepthBoard>;
  nextOverall: number | null;
  availablePool: MockProspect[];
  bpaRankBySlug?: Map<string, number>;
  topBpaTalent?: number;
  topBpaConsensusRank?: number | null;
};

export function buildPickScoreEnv(
  team: MockTeam,
  availablePool: MockProspect[],
  ctx: AiPickContext,
  draftOrder: DraftPickSlot[] | undefined,
  draftedByGroup: Record<string, number>,
): PickScoreEnv {
  const needMap = Object.fromEntries(team.needs.map((n) => [n.positionGroup, n.needScore]));
  const nextOverall =
    draftOrder != null && ctx.pickIndex != null && ctx.teamAbbr != null
      ? nextPickOverallForTeam(ctx.teamAbbr, ctx.pickIndex, draftOrder)
      : null;
  return {
    needMap,
    ctx,
    draftedByGroup,
    depthBoard: buildPositionDepthBoard(availablePool),
    nextOverall,
    availablePool,
  };
}

export function pickCompositeScore(
  p: MockProspect,
  env: PickScoreEnv,
  mode: PickScoreMode = {},
): number {
  const scoringRank = cpuScoringConsensusRank(
    p,
    env.ctx.round,
    mode.combineFreakTier,
    mode.consensusSlideDelta,
  );
  const g = positionGroupForPick(p.position, p.positionGroup);
  const rawNeed = env.needMap[g] ?? 0;
  const posValue = positionalValueByPick(env.ctx.overall);
  const baseNeed =
    rawNeed * teamNeedPullScale(g) * posValue * 0.85;
  const depthMod = positionDepthNeedModifier(
    g,
    env.ctx.overall,
    env.depthBoard,
    scoringRank,
  );
  const survival = positionSurvivalAtNextPick(
    g,
    env.ctx.overall,
    env.nextOverall,
    env.availablePool,
    scoringRank,
  );
  const waitMod = waitAtPositionNeedModifier(survival);
  const reachMod = needTermReachModifier(
    env.ctx.overall,
    scoringRank,
    env.ctx.round,
  );
  const needBase = baseNeed * depthMod * waitMod * reachMod;
  const tuning = tuningForRound(env.ctx.round);
  const tilt = mode.teamVariance?.needWeightTilt ?? 0;
  const needWeight = Math.max(0.22, Math.min(0.58, tuning.needWeight + tilt));
  const talentWeight = 1 - needWeight;

  const pickIdx = env.ctx.pickIndex ?? 0;
  const jitterNeed =
    mode.applyPickJitter && mode.teamVariance
      ? pickTermJitter(mode.teamVariance, pickIdx, "need")
      : 0;
  const jitterBpa =
    mode.applyPickJitter && mode.teamVariance
      ? pickTermJitter(mode.teamVariance, pickIdx, "bpa")
      : 0;

  const talentBase = applyTalentTilt(
    talentScore(p, scoringRank),
    mode.teamVariance,
  );
  const talentTerm = talentBase * talentWeight * (1 + jitterBpa);
  let needTerm = needBase * needWeight * (1 + jitterNeed);

  const drafted = env.draftedByGroup[g] ?? 0;
  const bpaRank = env.bpaRankBySlug?.get(p.slug);
  let needProximity =
    needProximityToBpaBonus(
      g,
      env.needMap,
      bpaRank,
      env.ctx.round,
      env.ctx.overall,
      scoringRank,
    ) +
    (env.topBpaTalent != null
      ? needCloseToBpaTalentBonus(p, env.needMap, env.topBpaTalent, env.ctx.overall)
      : 0);

  const needDamp = eliteBpaNeedDampener(
    env.ctx.overall,
    env.ctx.round,
    scoringRank,
    bpaRank,
    env.topBpaConsensusRank,
  );
  needTerm *= needDamp;
  needProximity *= needDamp;

  return (
    talentTerm +
    needTerm +
    needProximity +
    boardSlideBonus(scoringRank, env.ctx.overall, env.ctx.round) +
    consensusPremiumPickPull(p.consensusRank, env.ctx.overall, env.ctx.round) -
    rosterSaturationPenalty(g, drafted, scoringRank, env.ctx.overall) -
    richHillCapitalWastePenalty(env.ctx.overall, scoringRank)
  );
}

function firstPickContextForTeam(
  team: MockTeam,
  draftOrder: DraftPickSlot[],
): AiPickContext {
  const pickIndex = draftOrder.findIndex(
    (s) => s.teamAbbr.toUpperCase() === team.abbr.toUpperCase(),
  );
  const slot = pickIndex >= 0 ? draftOrder[pickIndex]! : { overall: 1, round: 1 };
  return {
    round: slot.round,
    overall: slot.overall,
    pickIndex: pickIndex >= 0 ? pickIndex : 0,
    teamAbbr: team.abbr,
  };
}

/** Pre-draft ranking: how this team would stack the class at their first pick. */
export function buildTeamInternalBigBoard(
  team: MockTeam,
  prospects: MockProspect[],
  draftOrder: DraftPickSlot[],
  teamVariance?: TeamDraftVariance,
): TeamInternalBoardEntry[] {
  const ctx = firstPickContextForTeam(team, draftOrder);
  const bpa = buildBpaTalentOrder(prospects);
  const env = buildPickScoreEnv(team, prospects, ctx, draftOrder, {});
  env.bpaRankBySlug = bpa.rankBySlug;
  env.topBpaTalent = bpa.topTalent;
  env.topBpaConsensusRank = bpa.topConsensusRank;
  const mode: PickScoreMode = { applyPickJitter: false, teamVariance };
  const scored = prospects.map((p) => ({
    p,
    score: pickCompositeScore(p, env, mode),
  }));
  applyClosePickSideNudges(scored, env.needMap, ctx.round, (row) =>
    positionGroupForPick(row.p.position, row.p.positionGroup),
  );
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const ra = a.p.consensusRank ?? 9_999;
    const rb = b.p.consensusRank ?? 9_999;
    if (ra !== rb) return ra - rb;
    return a.p.fullName.localeCompare(b.p.fullName);
  });
  return scored.map((row, idx) => ({
    slug: row.p.slug,
    fullName: row.p.fullName,
    position: row.p.position,
    positionGroup: row.p.positionGroup,
    consensusRank: row.p.consensusRank,
    teamRank: idx + 1,
    score: Math.round(row.score * 10) / 10,
  }));
}

export function buildAllTeamInternalBigBoards(
  teams: MockTeam[],
  prospects: MockProspect[],
  draftOrder: DraftPickSlot[],
  variances: Map<string, TeamDraftVariance>,
): Map<string, TeamInternalBoardEntry[]> {
  const out = new Map<string, TeamInternalBoardEntry[]>();
  for (const team of teams) {
    out.set(
      team.id,
      buildTeamInternalBigBoard(team, prospects, draftOrder, variances.get(team.id)),
    );
  }
  return out;
}

/** Score only plausible candidates; full pool still used for depth / survival math. */
export function shortlistForPick(
  available: MockProspect[],
  overall: number,
): MockProspect[] {
  if (available.length <= 140) return available;
  const sorted = [...available].sort((a, b) => {
    const ra = a.consensusRank ?? 9_999;
    const rb = b.consensusRank ?? 9_999;
    if (ra !== rb) return ra - rb;
    return a.fullName.localeCompare(b.fullName);
  });
  const rankCutoff = overall + 56;
  const inBand = sorted.filter((p) => (p.consensusRank ?? 9_999) <= rankCutoff);
  const cap = Math.min(sorted.length, Math.max(100, overall + 40));
  if (inBand.length >= 72) return inBand;
  return sorted.slice(0, cap);
}

export function bestAiPick(
  team: MockTeam,
  available: MockProspect[],
  ctx: AiPickContext,
  options?: AiPickOptions,
): MockProspect | undefined {
  if (available.length === 0) return undefined;
  if (options?.forcedPickSlug) {
    const forced = available.find((p) => p.slug === options.forcedPickSlug);
    if (forced) return forced;
  }
  const draftedByGroup = options?.draftedByGroup ?? {};
  const availablePool = options?.availablePool ?? available;
  const freak = options?.dice?.combineFreakTier;
  let candidates = shortlistForPick(available, ctx.overall).filter((p) =>
    cpuCanDraftProspect(p, freak),
  );
  if (candidates.length === 0) {
    candidates = available.filter((p) => cpuCanDraftProspect(p, freak));
  }
  for (const p of available) {
    const rank = p.consensusRank ?? 9_999;
    if (
      rank > 0 &&
      rank <= CPU_ALWAYS_SHORTLIST_MAX_CONSENSUS &&
      cpuCanDraftProspect(p, freak) &&
      !candidates.some((c) => c.slug === p.slug)
    ) {
      candidates.push(p);
    }
  }
  const scoreMode: PickScoreMode = {
    applyPickJitter: !options?.deterministicScoring,
    teamVariance: options?.teamVariance,
    combineFreakTier: options?.dice?.combineFreakTier,
    consensusSlideDelta: options?.deterministicScoring
      ? undefined
      : options?.dice?.consensusSlideDelta,
  };
  const bpaRankFor = (row: MockProspect) =>
    cpuScoringConsensusRank(
      row,
      ctx.round,
      scoreMode.combineFreakTier,
      scoreMode.consensusSlideDelta,
    );
  const bpa = buildBpaTalentOrder(availablePool, { rankFor: bpaRankFor });
  const env = buildPickScoreEnv(
    team,
    availablePool,
    ctx,
    options?.draftOrder,
    draftedByGroup,
  );
  env.bpaRankBySlug = bpa.rankBySlug;
  env.topBpaTalent = bpa.topTalent;
  env.topBpaConsensusRank = bpa.topConsensusRank;
  const ranked = candidates.map((p) => ({
    p,
    score: pickCompositeScore(p, env, scoreMode),
  }));
  applyClosePickSideNudges(ranked, env.needMap, ctx.round, (row) =>
    positionGroupForPick(row.p.position, row.p.positionGroup),
  );
  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const ra = a.p.consensusRank ?? 9_999;
    const rb = b.p.consensusRank ?? 9_999;
    if (ra !== rb) return ra - rb;
    return a.p.fullName.localeCompare(b.p.fullName);
  });

  const pickIdx = ctx.pickIndex ?? 0;
  if (
    options?.dice &&
    !options.deterministicScoring &&
    options.dice.offScriptPickIndices.has(pickIdx)
  ) {
    const surprise = pickOffScript(
      ranked.filter((r) => cpuCanDraftProspect(r.p, freak)),
      env.needMap,
      { round: ctx.round, overall: ctx.overall },
      options.dice.rng,
    );
    if (surprise) {
      if (
        ctx.overall === 1 &&
        !prospectEligibleForFirstOverall(surprise)
      ) {
        const safe = ranked.find((r) =>
          prospectEligibleForFirstOverall(r.p),
        )?.p;
        return safe ?? ranked[0]?.p;
      }
      if (cpuCanDraftProspect(surprise, freak)) {
        return surprise;
      }
    }
  }

  return ranked[0]?.p;
}

export function totalPicks(rounds: number, teamCount: number): number {
  return rounds * teamCount;
}