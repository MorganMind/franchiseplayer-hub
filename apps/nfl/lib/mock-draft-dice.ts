import type { MockProspect } from "./mock-draft-engine";
import { positionGroupForPick } from "./mock-draft-positions";
import { mulberry32 } from "./mock-draft-variance";

const PICKS_PER_ROUND = 32;

function boardTalentFromRank(rank: number | null | undefined): number {
  if (rank == null || rank <= 0) return 55;
  const capped = Math.min(rank, 400);
  return Math.round(Math.max(48, Math.min(99, 99 - ((capped - 1) * 42) / 299)) * 10) / 10;
}

function athleticProxy(p: MockProspect): number {
  const board = boardTalentFromRank(p.consensusRank);
  const fv = p.fvProjected ?? board;
  return fv * 0.6 + board * 0.4;
}

export type DraftDiceState = {
  offScriptPickIndices: Set<number>;
  /** Extra consensus slots CPUs add for slid prospects this sim (slug → +spots). */
  consensusSlideDelta: Map<string, number>;
  combineFreakTier: Map<string, number>;
  rng: () => number;
};

const SLIDE_FRAC_MIN = 0.15;
const SLIDE_FRAC_MAX = 0.33;

export function slideDeltaFromConsensusRank(
  rank: number,
  rng: () => number,
): number {
  const frac =
    SLIDE_FRAC_MIN + rng() * (SLIDE_FRAC_MAX - SLIDE_FRAC_MIN);
  return Math.max(1, Math.round(rank * frac));
}

function slideCandidatePool(
  prospects: MockProspect[],
  round: number,
): MockProspect[] {
  const lo = Math.max(1, (round - 1) * PICKS_PER_ROUND + 1);
  const hi = round * PICKS_PER_ROUND * 2;
  return prospects.filter((p) => {
    const r = p.consensusRank;
    return r != null && r > 0 && r >= lo && r <= hi;
  });
}

/** Per sim: round `r` marks `r` prospects whose CPU board slot slides down (higher rank number). */
export function buildConsensusSlideDelta(
  simSeed: number,
  prospects: MockProspect[],
): Map<string, number> {
  const rng = mulberry32(simSeed ^ 0x5121de);
  const used = new Set<string>();
  const delta = new Map<string, number>();

  const rankedFallback = prospects.filter(
    (p) => p.consensusRank != null && p.consensusRank > 0,
  );

  for (let round = 1; round <= 7; round++) {
    let pool = slideCandidatePool(prospects, round).filter(
      (p) => !used.has(p.slug),
    );
    for (let n = 0; n < round; n++) {
      if (pool.length === 0) {
        pool = rankedFallback.filter((p) => !used.has(p.slug));
      }
      if (pool.length === 0) break;
      const idx = Math.floor(rng() * pool.length);
      const p = pool[idx]!;
      pool = pool.filter((_, i) => i !== idx);
      used.add(p.slug);
      const rank = Math.round(p.consensusRank!);
      delta.set(p.slug, slideDeltaFromConsensusRank(rank, rng));
    }
  }

  return delta;
}

export function applyConsensusSlide(
  rank: number | null | undefined,
  slug: string,
  slideDelta: Map<string, number> | undefined,
): number | null | undefined {
  if (rank == null || rank <= 0) return rank;
  const d = slideDelta?.get(slug) ?? 0;
  if (d <= 0) return rank;
  return rank + d;
}

/** Consensus rank CPUs use for value / need / BPA (UI keeps `p.consensusRank`). */
export function cpuScoringConsensusRank(
  p: Pick<MockProspect, "slug" | "consensusRank">,
  round: number,
  freakTiers: Map<string, number> | undefined,
  slideDelta: Map<string, number> | undefined,
): number | null | undefined {
  const slid = applyConsensusSlide(p.consensusRank, p.slug, slideDelta);
  return consensusRankWithCombineBoost(slid, round, p.slug, freakTiers);
}

/** Pre-mark pick indices where the on-clock team goes off script (one sim, stable RNG). */
export function buildDiceOffScriptPlan(simSeed: number, pickCap: number): Set<number> {
  const rng = mulberry32(simSeed ^ 0xd1ce);
  const indices = new Set<number>();

  const draw = (start: number, want: number, slots: number) => {
    if (slots <= 0 || want <= 0) return;
    const local = new Set<number>();
    for (let n = 0; n < want; n++) {
      for (let attempt = 0; attempt < 96; attempt++) {
        const idx = start + Math.floor(rng() * slots);
        if (idx >= pickCap) continue;
        if (local.has(idx) || indices.has(idx)) continue;
        local.add(idx);
        indices.add(idx);
        break;
      }
    }
  };

  draw(0, 1, Math.min(10, pickCap));
  if (pickCap > 10) {
    draw(10, 1, Math.min(22, pickCap - 10));
  }

  for (let round = 2; round <= 7; round++) {
    const start = (round - 1) * PICKS_PER_ROUND;
    if (start >= pickCap) break;
    const slots = Math.min(PICKS_PER_ROUND, pickCap - start);
    draw(start, round + 1, slots);
  }

  return indices;
}

/** Top five per position group — proxy until full combine rows land. */
export function buildCombineFreakTiers(
  prospects: MockProspect[],
): Map<string, number> {
  const byGroup = new Map<string, MockProspect[]>();
  for (const p of prospects) {
    const g = positionGroupForPick(p.position, p.positionGroup);
    const list = byGroup.get(g) ?? [];
    list.push(p);
    byGroup.set(g, list);
  }
  const tiers = new Map<string, number>();
  for (const list of byGroup.values()) {
    const sorted = [...list].sort((a, b) => athleticProxy(b) - athleticProxy(a));
    for (let i = 0; i < Math.min(5, sorted.length); i++) {
      tiers.set(sorted[i]!.slug, 5 - i);
    }
  }
  return tiers;
}

/** Rounds 3–7: athletic leaders slot ~one round earlier on the board. */
export function consensusRankWithCombineBoost(
  rank: number | null | undefined,
  round: number,
  slug: string,
  freakTiers: Map<string, number> | undefined,
): number | null | undefined {
  if (rank == null || rank <= 0 || round < 3 || round > 7) return rank;
  const tier = freakTiers?.get(slug) ?? 0;
  if (tier <= 0) return rank;
  const slide = Math.round((PICKS_PER_ROUND * tier) / 5);
  return Math.max(1, rank - slide);
}

export function createDraftDiceState(
  simSeed: number,
  prospects: MockProspect[],
  pickCap: number,
): DraftDiceState {
  return {
    offScriptPickIndices: buildDiceOffScriptPlan(simSeed, pickCap),
    consensusSlideDelta: buildConsensusSlideDelta(simSeed, prospects),
    combineFreakTier: buildCombineFreakTiers(prospects),
    rng: mulberry32(simSeed ^ 0xab51),
  };
}

const LOW_NEED = 12;

/** Off-script or dice at #1 overall may only select from this consensus band. */
export const FIRST_OVERALL_MAX_CONSENSUS = 5;

/** CPUs won’t draft prospects ranked this far unless combine-freak tier applies. */
export const CPU_MAX_CONSENSUS_RANK_WITHOUT_FREAK = 360;

/** Top board always stays in the CPU candidate pool (inverse of the deep-rank floor). */
export const CPU_ALWAYS_SHORTLIST_MAX_CONSENSUS = 32;

export function cpuCanDraftProspect(
  p: MockProspect,
  combineFreakTier: Map<string, number> | undefined,
): boolean {
  const rank = p.consensusRank;
  if (rank == null || rank <= 0) return true;
  if (rank <= CPU_ALWAYS_SHORTLIST_MAX_CONSENSUS) return true;
  if (rank > CPU_MAX_CONSENSUS_RANK_WITHOUT_FREAK) {
    return (combineFreakTier?.get(p.slug) ?? 0) > 0;
  }
  return true;
}

export function prospectEligibleForFirstOverall(p: MockProspect): boolean {
  const rank = p.consensusRank ?? 9_999;
  return rank > 0 && rank <= FIRST_OVERALL_MAX_CONSENSUS;
}

function isLuxuryNoNeed(
  p: MockProspect,
  needMap: Record<string, number>,
  overall: number,
): boolean {
  const g = positionGroupForPick(p.position, p.positionGroup);
  const need = needMap[g] ?? 0;
  const rank = p.consensusRank ?? 9_999;
  return need < LOW_NEED && rank > overall + 22;
}

/** Surprise pick: talent lean, not a glaring no-need reach. */
export function pickOffScript(
  ranked: { p: MockProspect; score: number }[],
  needMap: Record<string, number>,
  ctx: { round: number; overall: number },
  rng: () => number,
): MockProspect | undefined {
  if (ranked.length === 0) return undefined;
  const eligibleRanked =
    ctx.overall === 1
      ? ranked.filter((r) => prospectEligibleForFirstOverall(r.p))
      : ranked;
  if (eligibleRanked.length === 0) {
    return undefined;
  }
  const chalk = eligibleRanked[0]!;

  let pool = eligibleRanked.slice(1, 16).filter(
    (row) => !isLuxuryNoNeed(row.p, needMap, ctx.overall),
  );

  if (ctx.round === 1 && ctx.overall <= 10) {
    pool = pool.filter((row) => {
      const g = positionGroupForPick(row.p.position, row.p.positionGroup);
      return (needMap[g] ?? 0) >= LOW_NEED;
    });
  }

  if (pool.length === 0) {
    pool = eligibleRanked.slice(1, 6).filter(
      (row) => !isLuxuryNoNeed(row.p, needMap, ctx.overall),
    );
  }
  if (pool.length === 0) {
    return chalk.p;
  }

  const floor = pool[pool.length - 1]!.score;
  const weights = pool.map((r) => Math.max(0.15, r.score - floor + 0.35));
  let roll = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return pool[i]!.p;
  }
  return pool[pool.length - 1]!.p;
}