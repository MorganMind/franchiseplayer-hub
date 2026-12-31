import type { DraftPickSlot } from "./mock-draft-engine";
import type { MockProspect, MockTeam } from "./mock-draft-engine";
import { bestAiPick } from "./mock-draft-engine";
import { positionGroupForPick } from "./mock-draft-positions";
import { positionSurvivalAtNextPick } from "./mock-draft-position-market";
import type { TeamDraftVariance } from "./mock-draft-variance";
import {
  type DraftChartId,
  DEFAULT_TRADE_CHART_ID,
  draftPickChartValue,
} from "./draft-charts";
import { tradeAssetsValue } from "./draft-trade-valuation";
import {
  MAX_TRADE_NEGOTIATION_ROUNDS,
  type CpuTradeFrequency,
  type GmTone,
  type TradeAsset,
  type TradeEngineSnapshot,
  type TradeMessage,
  type TradeOffer,
  type TradeOfferState,
  type TradePickAsset,
  type TradeResolution,
} from "./draft-trade-types";
import { resolveDraftClassYear } from "./draft-trade-display";
import { renderTradeMessage } from "./draft-trade-templates";

const CPU_MIN_WIN_POINTS = 8;
const CPU_TARGET_WIN_POINTS = 28;
const ACCEPT_SIGMOID_STEEPNESS = 0.22;

function newId(prefix: string): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function cpuWinMargin(
  cpuGives: TradeAsset[],
  cpuGets: TradeAsset[],
  chartId: DraftChartId,
  consensusRankForPlayer?: (slug: string) => number | null | undefined,
): { their_value: number; your_value: number; margin: number } {
  const their_value = tradeAssetsValue(cpuGives, {
    chartId,
    consensusRankForPlayer,
  });
  const your_value = tradeAssetsValue(cpuGets, {
    chartId,
    consensusRankForPlayer,
  });
  const margin = Math.round((your_value - their_value) * 10) / 10;
  return { their_value, your_value, margin };
}

export function acceptProbabilityForMargin(
  margin: number,
  needBoost = 1,
): number {
  const adjusted = margin - CPU_MIN_WIN_POINTS * 0.5;
  const x = ACCEPT_SIGMOID_STEEPNESS * adjusted * needBoost;
  const p = 1 / (1 + Math.exp(-x));
  return Math.round(Math.max(0.02, Math.min(0.98, p)) * 1000) / 1000;
}

export function toneForMargin(margin: number, lastCall: boolean): GmTone {
  if (lastCall) return "last_call";
  if (margin < CPU_MIN_WIN_POINTS - 12) return "testy";
  if (margin >= CPU_TARGET_WIN_POINTS + 15) return "eager";
  return "firm";
}

export function isInterestingOffer(
  margin: number,
  round: number,
  negotiationRound: number,
): boolean {
  if (negotiationRound >= 2) return true;
  if (round >= 3) return true;
  if (margin > CPU_TARGET_WIN_POINTS + 40) return true;
  return false;
}

function pickAsset(
  overall: number,
  round: number,
  ownerAbbr: string,
  yearsOut = 0,
): TradePickAsset {
  return { kind: "pick", overall, round, ownerAbbr, yearsOut };
}

export function moverPickIndexForOffer(
  offer: TradeOffer,
  order: DraftPickSlot[],
): number {
  for (let i = offer.target_pick_index; i < order.length; i++) {
    if (order[i].teamAbbr.toUpperCase() === offer.from_team.toUpperCase()) {
      return i;
    }
  }
  return Math.min(offer.target_pick_index + 1, Math.max(0, order.length - 1));
}

export function upcomingPicksForTeam(
  teamAbbr: string,
  order: DraftPickSlot[],
  fromPickIndex: number,
): TradePickAsset[] {
  const key = teamAbbr.toUpperCase();
  const out: TradePickAsset[] = [];
  for (let i = fromPickIndex; i < order.length; i++) {
    const slot = order[i];
    if (slot.teamAbbr.toUpperCase() !== key) continue;
    out.push(pickAsset(slot.overall, slot.round, slot.teamAbbr, 0));
  }
  return out;
}

/**
 * Who this team would draft at a specific slot — same logic as the sim uses on the clock.
 * Trade offers use this so the named target matches the actual CPU pick.
 */
export function tradeTargetProspectAtSlot(
  team: MockTeam,
  available: MockProspect[],
  targetPickIndex: number,
  order: DraftPickSlot[],
  teamVariance?: TeamDraftVariance,
): MockProspect | null {
  const slot = order[targetPickIndex];
  if (!slot || available.length === 0) return null;
  return (
    bestAiPick(
      team,
      available,
      {
        round: slot.round,
        overall: slot.overall,
        pickIndex: targetPickIndex,
        teamAbbr: team.abbr,
      },
      {
        availablePool: available,
        draftOrder: order,
        teamVariance,
        deterministicScoring: true,
      },
    ) ?? null
  );
}

/** Chase must still be in the live pool (never name a drafted player). */
export function chaseProspectOnBoard(
  chase: MockProspect,
  available: MockProspect[],
): boolean {
  return available.some((p) => p.slug === chase.slug);
}

export function chaseProspectPlausibleAtOverall(
  chase: MockProspect,
  targetOverall: number,
): boolean {
  const rank = chase.consensusRank;
  if (rank == null || rank <= 0) return true;
  // Top-of-board names should not be promised at a much later slot.
  if (rank < targetOverall - 12) return false;
  return true;
}

/** Skip offers when the target would likely be gone before the slot they'd move into. */
export function prospectLikelyReachesTradeSlot(
  chase: MockProspect,
  available: MockProspect[],
  currentPickIndex: number,
  targetPickIndex: number,
  order: DraftPickSlot[],
): boolean {
  if (!chaseProspectOnBoard(chase, available)) return false;
  const currentSlot = order[currentPickIndex];
  const targetSlot = order[targetPickIndex];
  if (!targetSlot) return false;
  if (!chaseProspectPlausibleAtOverall(chase, targetSlot.overall)) return false;

  const picksAway = Math.max(0, targetPickIndex - currentPickIndex);
  if (picksAway === 0) {
    return true;
  }

  const currentOverall = currentSlot?.overall ?? currentPickIndex + 1;
  const grp = positionGroupForPick(chase.position, chase.positionGroup);
  const survival = positionSurvivalAtNextPick(
    grp,
    currentOverall,
    targetSlot.overall,
    available,
    chase.consensusRank,
  );
  const floor = picksAway <= 1 ? 0.32 : 0.42;
  return survival >= floor;
}

export function tradeOfferChaseStillValid(
  offer: TradeOffer,
  available: MockProspect[],
  order: DraftPickSlot[],
): boolean {
  const slug = offer.engine.chasing_player_id;
  if (!slug) return true;
  const chase = available.find((p) => p.slug === slug);
  if (!chase) return false;
  const slot = order[offer.target_pick_index];
  if (!slot) return false;
  return chaseProspectPlausibleAtOverall(chase, slot.overall);
}

function needBoostForChase(
  team: MockTeam,
  chase: MockProspect | null,
): number {
  if (!chase) return 1;
  const grp = positionGroupForPick(chase.position, chase.positionGroup);
  const row = team.needs.find(
    (n) => n.positionGroup.toUpperCase() === grp.toUpperCase(),
  );
  const need = row?.needScore ?? 40;
  return 1 + Math.min(0.35, need / 200);
}

export function buildEngineSnapshot(
  cpuGives: TradeAsset[],
  cpuGets: TradeAsset[],
  chartId: DraftChartId,
  chase: MockProspect | null,
  team: MockTeam,
  round: number,
  negotiationRound: number,
  lastCall: boolean,
  consensusRankForPlayer?: (slug: string) => number | null | undefined,
): TradeEngineSnapshot {
  const { their_value, your_value, margin } = cpuWinMargin(
    cpuGives,
    cpuGets,
    chartId,
    consensusRankForPlayer,
  );
  const needBoost = needBoostForChase(team, chase);
  const accept_prob = acceptProbabilityForMargin(margin, needBoost);
  const tone = toneForMargin(margin, lastCall);
  return {
    chart: chartId,
    their_value,
    your_value,
    margin,
    accept_prob,
    chasing_player_id: chase?.slug ?? null,
    chasing_player_name: chase?.fullName ?? null,
    chasing_position: chase?.position ?? null,
    tone,
    interesting: isInterestingOffer(margin, round, negotiationRound),
  };
}

function packageValueGap(
  targetCpuReceiveValue: number,
  gives: TradeAsset[],
  chartId: DraftChartId,
): number {
  return targetCpuReceiveValue - tradeAssetsValue(gives, { chartId });
}

/** Build a pick package the CPU can send to reach ~target value for the user's pick. */
export function buildCpuGivePackageForTarget(
  moverAbbr: string,
  userPickOverall: number,
  userPickRound: number,
  inventory: TradePickAsset[],
  chartId: DraftChartId,
  cpuDesiredMargin: number,
): TradeAsset[] {
  const targetReceive = draftPickChartValue(userPickOverall, chartId);
  const targetGive =
    targetReceive - cpuDesiredMargin - CPU_MIN_WIN_POINTS;

  const give: TradeAsset[] = [];
  const sorted = [...inventory].sort((a, b) => a.overall - b.overall);

  const moverOwn = sorted.find((p) => p.overall > userPickOverall);
  if (moverOwn) {
    give.push(moverOwn);
  } else if (sorted[0]) {
    give.push(sorted[0]);
  }

  let gap = packageValueGap(targetGive, give, chartId);
  if (gap > 6 && userPickRound <= 2) {
    const yr2 = Math.min(224, userPickOverall + 32);
    give.push(
      pickAsset(yr2, 2, moverAbbr, 1),
    );
    gap = packageValueGap(targetGive, give, chartId);
  }
  if (gap > 10 && userPickRound === 1) {
    give.push(pickAsset(Math.min(224, userPickOverall + 64), 3, moverAbbr, 2));
  }

  return give;
}

export type OfferTriggerContext = {
  draftId: string;
  /** Calendar year of the draft being simulated (future picks label off this). */
  draftClassYear?: number;
  frequency: CpuTradeFrequency;
  pickIndex: number;
  order: DraftPickSlot[];
  teams: MockTeam[];
  userTeamAbbr: string;
  available: MockProspect[];
  chartId?: DraftChartId;
  lastCall?: boolean;
  rng?: () => number;
  teamVarianceForTeam?: (teamId: string) => TeamDraftVariance | undefined;
  /** When set, offers target this user pick slot instead of the next chronological one. */
  targetUserPickIndex?: number;
};

export function shouldConsiderTradeOffer(ctx: OfferTriggerContext): boolean {
  const { frequency, pickIndex, order } = ctx;
  if (frequency === "off") return false;

  if (ctx.targetUserPickIndex != null) {
    const targetSlot = order[ctx.targetUserPickIndex];
    return Boolean(targetSlot && targetSlot.round <= 3);
  }

  if (!order[pickIndex]) return false;

  const userNextIdx = order.findIndex(
    (s, i) =>
      i >= pickIndex &&
      s.teamAbbr.toUpperCase() === ctx.userTeamAbbr.toUpperCase(),
  );
  if (userNextIdx < 0) return false;
  const userSlot = order[userNextIdx];
  if (!userSlot || userSlot.round > 3) return false;
  const dist = userNextIdx - pickIndex;
  if (dist < 0 || dist > 10) return false;
  if (frequency === "real" && dist > 6 && pickIndex !== userNextIdx) {
    return (ctx.rng?.() ?? Math.random()) < 0.35;
  }
  if (frequency === "freq" && dist > 8 && pickIndex !== userNextIdx) {
    return (ctx.rng?.() ?? Math.random()) < 0.6;
  }
  return true;
}

export const MAX_OFFERS_PER_TARGET_REAL = 2;
export const MAX_OFFERS_PER_TARGET_FREQ = 4;

export function maxOffersPerTarget(frequency: CpuTradeFrequency): number {
  if (frequency === "freq") return MAX_OFFERS_PER_TARGET_FREQ;
  if (frequency === "real") return MAX_OFFERS_PER_TARGET_REAL;
  return 0;
}

function abbrKey(abbr: string): string {
  return abbr.toUpperCase();
}

type MoverCandidate = {
  team: MockTeam;
  moverPickIdx: number;
  boost: number;
};

function buildCpuMoveUpOfferForMover(
  ctx: OfferTriggerContext,
  mover: MockTeam,
  moverPickIdx: number,
  userNextIdx: number,
  userSlot: DraftPickSlot,
): TradeOffer | null {
  const chartId = ctx.chartId ?? DEFAULT_TRADE_CHART_ID;
  const inventory = upcomingPicksForTeam(mover.abbr, ctx.order, moverPickIdx);
  if (inventory.length === 0) return null;

  const chase = tradeTargetProspectAtSlot(
    mover,
    ctx.available,
    userNextIdx,
    ctx.order,
    ctx.teamVarianceForTeam?.(mover.id),
  );
  if (
    !chase ||
    !prospectLikelyReachesTradeSlot(
      chase,
      ctx.available,
      ctx.pickIndex,
      userNextIdx,
      ctx.order,
    ) ||
    !chaseProspectOnBoard(chase, ctx.available) ||
    !chaseProspectPlausibleAtOverall(chase, userSlot.overall)
  ) {
    return null;
  }

  const cpuGives = buildCpuGivePackageForTarget(
    mover.abbr,
    userSlot.overall,
    userSlot.round,
    inventory,
    chartId,
    CPU_TARGET_WIN_POINTS * 0.35,
  );
  const cpuGets: TradeAsset[] = [
    pickAsset(userSlot.overall, userSlot.round, ctx.userTeamAbbr, 0),
  ];

  const engine = buildEngineSnapshot(
    cpuGives,
    cpuGets,
    chartId,
    chase,
    mover,
    userSlot.round,
    0,
    Boolean(ctx.lastCall),
  );

  const offer: TradeOffer = {
    id: newId("offer"),
    draft_id: ctx.draftId,
    draftClassYear: resolveDraftClassYear(ctx.draftClassYear),
    from_team: mover.abbr,
    to_team: ctx.userTeamAbbr,
    give: cpuGives,
    get: cpuGets,
    engine,
    state: "offered",
    target_pick_index: userNextIdx,
    negotiation_round: 0,
    thread: [],
    expires_at_pick_index: userNextIdx,
  };

  offer.thread.push(makeThreadMessage(offer, "gm_team", "offer"));
  return offer;
}

export type GenerateOffersOptions = {
  /** Teams that already have a live offer for this pick. */
  excludeFromTeams?: ReadonlySet<string>;
  maxNewOffers?: number;
};

export function generateCpuMoveUpOffers(
  ctx: OfferTriggerContext,
  opts: GenerateOffersOptions = {},
): TradeOffer[] {
  if (!shouldConsiderTradeOffer(ctx)) return [];

  const userNextIdx =
    ctx.targetUserPickIndex ??
    ctx.order.findIndex(
      (s, i) =>
        i >= ctx.pickIndex &&
        s.teamAbbr.toUpperCase() === ctx.userTeamAbbr.toUpperCase(),
    );
  if (userNextIdx < 0) return [];

  const userSlot = ctx.order[userNextIdx];
  if (!userSlot) return [];
  if (
    ctx.targetUserPickIndex != null &&
    abbrKey(userSlot.teamAbbr) !== abbrKey(ctx.userTeamAbbr)
  ) {
    return [];
  }

  const userTeam = ctx.teams.find(
    (t) => t.abbr.toUpperCase() === ctx.userTeamAbbr.toUpperCase(),
  );
  if (!userTeam) return [];

  const userInitiated = ctx.targetUserPickIndex != null;
  if (!userInitiated) {
    const activityRoll = ctx.rng?.() ?? Math.random();
    if (ctx.frequency === "real" && activityRoll > 0.4) return [];
    if (ctx.frequency === "freq" && activityRoll > 0.2) return [];
  }

  const exclude = opts.excludeFromTeams ?? new Set<string>();
  const maxNew = Math.max(1, opts.maxNewOffers ?? maxOffersPerTarget(ctx.frequency));
  const candidates: MoverCandidate[] = [];

  for (let i = ctx.pickIndex; i < userNextIdx; i++) {
    const slot = ctx.order[i];
    const team = ctx.teams.find(
      (t) => t.abbr.toUpperCase() === slot.teamAbbr.toUpperCase(),
    );
    if (!team || team.id === userTeam.id) continue;
    if (exclude.has(abbrKey(team.abbr))) continue;
    if (userNextIdx - i > 8) continue;

    const variance = ctx.teamVarianceForTeam?.(team.id);
    const chasePreview = tradeTargetProspectAtSlot(
      team,
      ctx.available,
      userNextIdx,
      ctx.order,
      variance,
    );
    const boost = needBoostForChase(team, chasePreview);
    if (!chasePreview || boost < 1.02) continue;
    if (
      !prospectLikelyReachesTradeSlot(
        chasePreview,
        ctx.available,
        ctx.pickIndex,
        userNextIdx,
        ctx.order,
      )
    ) {
      continue;
    }
    if (boost < 1.06 && (ctx.rng?.() ?? Math.random()) > 0.15) continue;
    candidates.push({ team, moverPickIdx: i, boost });
  }

  const laterEnd = Math.min(userNextIdx + 9, ctx.order.length);
  for (let i = userNextIdx + 1; i < laterEnd; i++) {
    const slot = ctx.order[i];
    const team = ctx.teams.find(
      (t) => t.abbr.toUpperCase() === slot.teamAbbr.toUpperCase(),
    );
    if (!team || team.id === userTeam.id) continue;
    if (exclude.has(abbrKey(team.abbr))) continue;
    if (i - userNextIdx > 8) continue;

    const variance = ctx.teamVarianceForTeam?.(team.id);
    const chasePreview = tradeTargetProspectAtSlot(
      team,
      ctx.available,
      userNextIdx,
      ctx.order,
      variance,
    );
    const boost = needBoostForChase(team, chasePreview);
    if (!chasePreview || boost < 1.02) continue;
    if (
      !prospectLikelyReachesTradeSlot(
        chasePreview,
        ctx.available,
        ctx.pickIndex,
        userNextIdx,
        ctx.order,
      )
    ) {
      continue;
    }
    if (!userInitiated && boost < 1.06 && (ctx.rng?.() ?? Math.random()) > 0.2) {
      continue;
    }
    candidates.push({ team, moverPickIdx: i, boost });
  }

  candidates.sort((a, b) => b.boost - a.boost);

  const offers: TradeOffer[] = [];
  for (const c of candidates) {
    if (offers.length >= maxNew) break;
    if (
      !userInitiated &&
      ctx.frequency === "real" &&
      (ctx.rng?.() ?? Math.random()) > 0.58
    ) {
      continue;
    }
    const offer = buildCpuMoveUpOfferForMover(
      ctx,
      c.team,
      c.moverPickIdx,
      userNextIdx,
      userSlot,
    );
    if (offer && tradeOfferChaseStillValid(offer, ctx.available, ctx.order)) {
      offers.push(offer);
    }
  }

  return offers;
}

export function maybeGenerateCpuMoveUpOffer(
  ctx: OfferTriggerContext,
): TradeOffer | null {
  const batch = generateCpuMoveUpOffers(ctx, { maxNewOffers: 1 });
  return batch[0] ?? null;
}

/** User shops an owned pick — CPU teams behind that slot can move up. */
export function generateShopPickOffers(
  ctx: OfferTriggerContext,
  userPickIdx: number,
  opts: GenerateOffersOptions = {},
): TradeOffer[] {
  const targetSlot = ctx.order[userPickIdx];
  if (!targetSlot || targetSlot.round > 3) return [];
  return generateCpuMoveUpOffers(
    {
      ...ctx,
      targetUserPickIndex: userPickIdx,
      pickIndex: Math.min(ctx.pickIndex, userPickIdx),
    },
    { ...opts, maxNewOffers: opts.maxNewOffers ?? maxOffersPerTarget(ctx.frequency) },
  );
}

/** User trades down: swap their earlier pick for a later slot (+ CPU sweetener). */
export function generateUserTradeDownOffer(
  ctx: OfferTriggerContext,
  userPickIdx: number,
  laterPickIdx: number,
): TradeOffer | null {
  if (laterPickIdx <= userPickIdx) return null;
  const userSlot = ctx.order[userPickIdx];
  const laterSlot = ctx.order[laterPickIdx];
  if (!userSlot || !laterSlot) return null;
  if (abbrKey(userSlot.teamAbbr) !== abbrKey(ctx.userTeamAbbr)) return null;

  const mover = ctx.teams.find(
    (t) => abbrKey(t.abbr) === abbrKey(laterSlot.teamAbbr),
  );
  if (!mover) return null;

  return buildCpuMoveUpOfferForMover(
    { ...ctx, targetUserPickIndex: userPickIdx },
    mover,
    laterPickIdx,
    userPickIdx,
    userSlot,
  );
}

export function makeThreadMessage(
  offer: TradeOffer,
  author: TradeMessage["author"],
  kind: TradeMessage["kind"],
  tone?: GmTone,
): TradeMessage {
  const t = tone ?? offer.engine.tone;
  return {
    id: newId("msg"),
    author,
    kind,
    body: renderTradeMessage(offer, kind, t, author),
    tone: t,
    created_at: new Date().toISOString(),
  };
}

export function evaluateUserCounter(
  offer: TradeOffer,
  userGives: TradeAsset[],
  userGets: TradeAsset[],
  opts: {
    team: MockTeam;
    chase: MockProspect | null;
    round: number;
    order: DraftPickSlot[];
    fromPickIndex: number;
    lastCall?: boolean;
    consensusRankForPlayer?: (slug: string) => number | null | undefined;
  },
): TradeResolution {
  const chartId = offer.engine.chart;
  const negotiation = offer.negotiation_round + 1;

  const cpuGives = userGets;
  const cpuGets = userGives;
  const engine = buildEngineSnapshot(
    cpuGives,
    cpuGets,
    chartId,
    opts.chase,
    opts.team,
    opts.round,
    negotiation,
    Boolean(opts.lastCall),
    opts.consensusRankForPlayer,
  );

  let next: TradeOffer = {
    ...offer,
    give: cpuGives,
    get: cpuGets,
    engine,
    state: "countered",
    negotiation_round: negotiation,
    thread: [...offer.thread],
  };

  if (engine.margin >= CPU_MIN_WIN_POINTS) {
    const accepted: TradeOffer = {
      ...next,
      state: "accepted",
      thread: [
        ...next.thread,
        makeThreadMessage(next, "you", "counter", "firm"),
        makeThreadMessage(next, "gm_team", "accept", "firm"),
      ],
    };
    return { outcome: "accept", offer: accepted };
  }

  if (negotiation >= MAX_TRADE_NEGOTIATION_ROUNDS) {
    const walked: TradeOffer = {
      ...next,
      state: "declined",
      engine: { ...engine, tone: "testy" },
      thread: [
        ...next.thread,
        makeThreadMessage(next, "you", "counter", "firm"),
        makeThreadMessage(
          { ...next, engine: { ...engine, tone: "testy" } },
          "gm_team",
          "decline",
          "testy",
        ),
      ],
    };
    return { outcome: "reject", offer: walked, tone: "testy" };
  }

  const inventory = cpuGives.filter((a): a is TradePickAsset => a.kind === "pick");
  const targetPick = cpuGets.find((a): a is TradePickAsset => a.kind === "pick");
  if (!targetPick) {
    return {
      outcome: "reject",
      offer: {
        ...next,
        state: "declined",
        thread: [
          ...next.thread,
          makeThreadMessage(next, "gm_team", "decline", "testy"),
        ],
      },
      tone: "testy",
    };
  }

  const moverInventory =
    inventory.length > 0
      ? inventory
      : upcomingPicksForTeam(offer.from_team, opts.order, opts.fromPickIndex);
  const minGive = buildCpuGivePackageForTarget(
    offer.from_team,
    targetPick.overall,
    targetPick.round,
    moverInventory,
    chartId,
    CPU_MIN_WIN_POINTS,
  );

  const counterEngine = buildEngineSnapshot(
    minGive,
    cpuGets,
    chartId,
    opts.chase,
    opts.team,
    opts.round,
    negotiation,
    false,
    opts.consensusRankForPlayer,
  );

  next = {
    ...next,
    give: minGive,
    get: cpuGets,
    engine: counterEngine,
    thread: [
      ...next.thread,
      makeThreadMessage(next, "you", "counter", "firm"),
      makeThreadMessage(
        { ...next, give: minGive, engine: counterEngine },
        "gm_team",
        "counter",
        counterEngine.tone,
      ),
    ],
  };

  return { outcome: "cpu_counter", offer: next, cpu_min_give: minGive };
}

export function acceptOffer(offer: TradeOffer): TradeOffer {
  return {
    ...offer,
    state: "accepted",
    thread: [
      ...offer.thread,
      makeThreadMessage(offer, "you", "accept", "firm"),
      makeThreadMessage(offer, "gm_team", "accept", "firm"),
    ],
  };
}

export function declineOffer(offer: TradeOffer): TradeOffer {
  const tone: GmTone =
    offer.engine.tone === "eager" ? "firm" : offer.engine.tone;
  return {
    ...offer,
    state: "declined",
    thread: [
      ...offer.thread,
      makeThreadMessage(offer, "you", "decline", "firm"),
      makeThreadMessage(
        { ...offer, engine: { ...offer.engine, tone } },
        "gm_team",
        "decline",
        tone,
      ),
    ],
  };
}

/** Offer exists but user's target pick is not on the clock yet. */
export function isOfferPendingBeforeUserPick(
  offer: TradeOffer,
  currentPickIndex: number,
): boolean {
  if (offer.state !== "offered" && offer.state !== "countered") return false;
  return currentPickIndex < offer.target_pick_index;
}

/** User may accept/decline — only when their pick is up and offer is still live. */
export function isOfferActionableAtPick(
  offer: TradeOffer,
  currentPickIndex: number,
): boolean {
  if (offer.state !== "offered" && offer.state !== "countered") return false;
  return currentPickIndex === offer.target_pick_index;
}

export function expireOffer(offer: TradeOffer): TradeOffer {
  return {
    ...offer,
    state: "expired",
    engine: { ...offer.engine, tone: "last_call" },
    thread: [
      ...offer.thread,
      makeThreadMessage(
        { ...offer, engine: { ...offer.engine, tone: "last_call" } },
        "gm_team",
        "line",
        "last_call",
      ),
    ],
  };
}

/** Chase player was drafted while the offer was open. */
export function expireOfferChaseUnavailable(offer: TradeOffer): TradeOffer {
  const line: TradeMessage = {
    id: newId("msg"),
    author: "gm_team",
    kind: "line",
    body: `${offer.from_team}: He’s off the board — I’m pulling this offer.`,
    tone: "firm",
    created_at: new Date().toISOString(),
  };
  return {
    ...offer,
    state: "expired",
    engine: {
      ...offer.engine,
      chasing_player_id: null,
      chasing_player_name: null,
      chasing_position: null,
      tone: "firm",
    },
    thread: [...offer.thread, line],
  };
}

/**
 * Swap pick ownership for a completed trade: user receives `give`, CPU receives `get`.
 */
export function applyTradeToDraftOrder(
  order: DraftPickSlot[],
  offer: TradeOffer,
): DraftPickSlot[] {
  const userPick = offer.get.find((a): a is TradePickAsset => a.kind === "pick");
  if (!userPick) return order;

  const cpuAbbr = offer.from_team.toUpperCase();
  const userAbbr = offer.to_team.toUpperCase();

  return order.map((slot) => {
    if (slot.overall !== userPick.overall) return slot;
    return { ...slot, teamAbbr: cpuAbbr };
  }).map((slot) => {
    for (const asset of offer.give) {
      if (asset.kind !== "pick" || (asset.yearsOut ?? 0) > 0) continue;
      if (slot.overall === asset.overall) {
        return { ...slot, teamAbbr: userAbbr };
      }
    }
    return slot;
  });
}

export function rollCpuAcceptsOffer(
  offer: TradeOffer,
  rng: () => number = Math.random,
): boolean {
  return rng() < offer.engine.accept_prob;
}

export function finalizeOfferState(
  offer: TradeOffer,
  state: TradeOfferState,
): TradeOffer {
  return { ...offer, state };
}