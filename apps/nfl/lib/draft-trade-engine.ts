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
  MAX_CHART_PICK,
  PICKS_PER_ROUND,
} from "./draft-charts";
import { pickAssetValue, tradeAssetsValue } from "./draft-trade-valuation";
import {
  MAX_TRADE_NEGOTIATION_ROUNDS,
  type CpuOfferPackageStyle,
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

/**
 * Team moving up must compensate the pick seller beyond chart parity (no free 52-for-53 swaps).
 * Seller value received minus pick traded must clear this bar.
 */
export const MOVE_UP_MIN_COMPENSATION_TO_USER = 20;

/** CPU trades: neither side above 53% of total chart value (47–53% band). */
export const OPENING_MIN_USER_VALUE_SHARE = 0.47;
export const OPENING_MAX_USER_VALUE_SHARE = 0.53;

/**
 * League-average trades per round (all teams), NFL drafts 2022–2026.
 * Realistic CPU↔CPU try rate ≈ value / picks per round (expected trades per round).
 */
export const NFL_AVG_TRADES_PER_ROUND_BY_ROUND: Readonly<
  Record<number, number>
> = {
  1: 6.4,
  2: 8.0,
  3: 5.2,
  4: 6.2,
  5: 6.8,
  6: 3.4,
  7: 1.0,
};

/** User-facing move-up offers in the draft room (chase targets). */
export const USER_TRADE_OFFER_MAX_ROUND = 3;

/** Background CPU↔CPU trades follow full draft trade pace through round 7. */
export const BACKGROUND_CPU_TRADE_MAX_ROUND = 7;

/** Scales per-round NFL pace for Frequent trades mode. */
export const FREQ_CPU_TRADE_RATE_MULTIPLIER = 1.45;

export function realisticBackgroundCpuTradeTryChance(
  round: number,
  picksPerRound: number,
): number {
  const avg = NFL_AVG_TRADES_PER_ROUND_BY_ROUND[round];
  if (avg == null || picksPerRound < 1) return 0;
  return Math.min(1, avg / picksPerRound);
}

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

function pickAlreadyListed(
  pick: TradePickAsset,
  seen: Set<string>,
): boolean {
  const key = pickAssetKey(pick);
  if (seen.has(key)) return true;
  seen.add(key);
  return false;
}

/**
 * Picks the user can ask the CPU to add in a counter — remaining slots this year
 * plus standard future-year sweeteners (same shapes the sim uses when building deals).
 */
export function counterAddOnPicksForTeam(
  moverAbbr: string,
  order: DraftPickSlot[],
  fromPickIndex: number,
  alreadyOffered: TradePickAsset[],
  userSlotPick: TradePickAsset,
): TradePickAsset[] {
  const exclude = new Set(alreadyOffered.map((p) => pickAssetKey(p)));
  const seen = new Set<string>();
  const out: TradePickAsset[] = [];

  const push = (p: TradePickAsset) => {
    const key = pickAssetKey(p);
    if (exclude.has(key)) return;
    if (pickAlreadyListed(p, seen)) return;
    out.push(p);
  };

  for (const p of upcomingPicksForTeam(moverAbbr, order, fromPickIndex)) {
    push(p);
  }

  const anchorOverall = userSlotPick.overall;
  const anchorRound = userSlotPick.round;
  for (let yearsOut = 1; yearsOut <= 3; yearsOut += 1) {
    const overall = Math.min(
      224,
      anchorOverall + PICKS_PER_ROUND * yearsOut,
    );
    push(
      pickAsset(
        overall,
        Math.min(7, anchorRound + yearsOut),
        moverAbbr,
        yearsOut,
      ),
    );
  }
  if (anchorRound === 1) {
    push(
      pickAsset(
        Math.min(224, anchorOverall + 64),
        3,
        moverAbbr,
        2,
      ),
    );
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

/** User-built offer on the board; GM has not replied yet. */
export function isUserProposalAwaitingGm(offer: TradeOffer): boolean {
  if (offer.initiatedBy !== "user") return false;
  if (offer.state !== "offered" && offer.state !== "countered") return false;
  if (offer.negotiation_round !== 0) return false;
  return !offer.thread.some((m) => m.author === "gm_team");
}

export function tradeOfferChaseStillValid(
  offer: TradeOffer,
  available: MockProspect[],
  order: DraftPickSlot[],
): boolean {
  if (isUserProposalAwaitingGm(offer)) return true;
  if (
    !moveUpTradeHasAdequatePremium(
      offer.give,
      offer.get,
      offer.engine.chart,
    )
  ) {
    return false;
  }
  if (
    offer.negotiation_round === 0 &&
    !openingOfferWithinFairBand(offer.give, offer.get, offer.engine.chart)
  ) {
    return false;
  }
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
  packageStyle?: CpuOfferPackageStyle,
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
    package_style: packageStyle,
  };
}

function pickAssetKey(p: TradePickAsset): string {
  return `${p.overall}:${p.yearsOut ?? 0}`;
}

export function moveUpCompensationPoints(
  moverGives: TradeAsset[],
  sellerSends: TradeAsset[],
  chartId: DraftChartId = DEFAULT_TRADE_CHART_ID,
): number {
  const receive = tradeAssetsValue(moverGives, { chartId });
  const send = tradeAssetsValue(sellerSends, { chartId });
  return Math.round((receive - send) * 10) / 10;
}

export function moveUpTradeHasAdequatePremium(
  moverGives: TradeAsset[],
  sellerSends: TradeAsset[],
  chartId: DraftChartId = DEFAULT_TRADE_CHART_ID,
): boolean {
  return (
    moveUpCompensationPoints(moverGives, sellerSends, chartId) >=
    MOVE_UP_MIN_COMPENSATION_TO_USER
  );
}

export function userValueShareInTrade(
  userReceives: TradeAsset[],
  userSends: TradeAsset[],
  chartId: DraftChartId = DEFAULT_TRADE_CHART_ID,
): number {
  const recv = tradeAssetsValue(userReceives, { chartId });
  const send = tradeAssetsValue(userSends, { chartId });
  const total = recv + send;
  if (total <= 0) return 0.5;
  return Math.round((recv / total) * 1000) / 1000;
}

export function openingOfferWithinFairBand(
  cpuGives: TradeAsset[],
  cpuGets: TradeAsset[],
  chartId: DraftChartId = DEFAULT_TRADE_CHART_ID,
): boolean {
  const share = userValueShareInTrade(cpuGives, cpuGets, chartId);
  return (
    share >= OPENING_MIN_USER_VALUE_SHARE - 0.001 &&
    share <= OPENING_MAX_USER_VALUE_SHARE + 0.001
  );
}

function openingReceiveValueBounds(
  userPickValue: number,
): { min: number; max: number } | null {
  const minFair =
    userPickValue *
    (OPENING_MIN_USER_VALUE_SHARE / (1 - OPENING_MIN_USER_VALUE_SHARE));
  const maxFair =
    userPickValue *
    (OPENING_MAX_USER_VALUE_SHARE / (1 - OPENING_MAX_USER_VALUE_SHARE));
  const min = Math.max(minFair, userPickValue + MOVE_UP_MIN_COMPENSATION_TO_USER);
  if (min > maxFair + 1) return null;
  return { min, max: maxFair };
}

function shrinkPackageToFairBand(
  give: TradeAsset[],
  chartId: DraftChartId,
  minValue: number,
  maxValue: number,
): TradeAsset[] {
  const picks = [...give];
  const total = () => tradeAssetsValue(picks, { chartId });
  while (total() > maxValue && picks.length > 0) {
    let bestIdx = -1;
    for (let i = 0; i < picks.length; i++) {
      const trial = picks.filter((_, j) => j !== i);
      const v = tradeAssetsValue(trial, { chartId });
      if (v >= minValue && v <= maxValue) {
        return trial;
      }
      if (v >= minValue) {
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    picks.splice(bestIdx, 1);
  }
  return picks;
}

/** Ceiling on seller surplus before the CPU pushes back with a firmer package. */
const MOVE_UP_COUNTER_ACCEPT_SLACK = 18;
const MOVE_UP_LAST_CALL_EXTRA_SLACK = 12;
const MOVE_UP_SAME_OFFER_TOLERANCE = 8;

function maxAcceptableMoveUpCompensation(
  needBoost: number,
  lastCall: boolean,
): number {
  const needSlack = Math.min(32, Math.max(0, (needBoost - 1) * 75));
  let max =
    MOVE_UP_MIN_COMPENSATION_TO_USER + MOVE_UP_COUNTER_ACCEPT_SLACK + needSlack;
  if (lastCall) max += MOVE_UP_LAST_CALL_EXTRA_SLACK;
  return max;
}

/** Move-up deals: CPU pays chart premium to the seller — not positive CPU margin. */
export function cpuAcceptsMoveUpDeal(
  cpuGives: TradeAsset[],
  cpuGets: TradeAsset[],
  chartId: DraftChartId,
  needBoost: number,
  lastCall: boolean,
  baselineCpuGives?: TradeAsset[],
): boolean {
  if (!moveUpTradeHasAdequatePremium(cpuGives, cpuGets, chartId)) {
    return false;
  }
  const comp = moveUpCompensationPoints(cpuGives, cpuGets, chartId);
  if (baselineCpuGives) {
    const baselineComp = moveUpCompensationPoints(
      baselineCpuGives,
      cpuGets,
      chartId,
    );
    if (comp <= baselineComp + MOVE_UP_SAME_OFFER_TOLERANCE) {
      return true;
    }
  }
  return comp <= maxAcceptableMoveUpCompensation(needBoost, lastCall);
}

export type BuildCpuGivePackageOptions = {
  /** Cap total value so packages stay within the 47–53% fair band. */
  fairOpeningBand?: boolean;
  rng?: () => number;
  packageStrategy?: CpuOfferPackageStyle;
};

const PACKAGE_STYLES: CpuOfferPackageStyle[] = [
  "sequential",
  "staggered",
  "future_lean",
  "sparse_current",
];

function pickMoveUpPackageStrategy(rng?: () => number): CpuOfferPackageStyle {
  const r = rng?.() ?? Math.random();
  if (r < 0.3) return "sequential";
  if (r < 0.55) return "staggered";
  if (r < 0.8) return "future_lean";
  return "sparse_current";
}

export function randomCpuOfferPackageStyle(
  rng?: () => number,
  exclude?: CpuOfferPackageStyle,
): CpuOfferPackageStyle {
  const pool = exclude
    ? PACKAGE_STYLES.filter((s) => s !== exclude)
    : PACKAGE_STYLES;
  const r = rng?.() ?? Math.random();
  return pool[Math.floor(r * pool.length)] ?? "staggered";
}

function currentYearByValueDesc(
  inventory: TradePickAsset[],
  chartId: DraftChartId,
): TradePickAsset[] {
  return [...inventory]
    .filter(isCurrentYearPick)
    .sort(
      (a, b) => pickAssetValue(b, chartId) - pickAssetValue(a, chartId),
    );
}

/** Shortfall after the mover's top-two current picks before leaning on future 1sts. */
const MOVE_UP_FUTURE_SHORTFALL = 380;
/** Large value drop from mover's best current pick to their second (e.g. mid-R1 vs early R2). */
const MOVE_UP_TOP_TWO_VALUE_DROP = 600;
/** Future-heavy move-up deals: cap how many extra current-year picks follow the top two. */
const MOVE_UP_MAX_EXTRA_CURRENT_AFTER_FUTURE_PREF = 2;

function isCurrentYearPick(p: TradePickAsset): boolean {
  return (p.yearsOut ?? 0) === 0;
}

function currentYearPicksInGive(give: TradeAsset[]): TradePickAsset[] {
  return give.filter(
    (a): a is TradePickAsset => a.kind === "pick" && isCurrentYearPick(a),
  );
}

function prefersFutureCapital(
  shortfall: number,
  minPackageValue: number,
  anchorPickValue: number,
  nextPickValue: number,
): boolean {
  if (shortfall < MOVE_UP_FUTURE_SHORTFALL) return false;
  if (anchorPickValue - nextPickValue >= MOVE_UP_TOP_TWO_VALUE_DROP) return true;
  return shortfall >= minPackageValue * 0.16;
}

/** Future 1st sweetener (valuation uses mid-R1 projection + yearsOut in pickAssetValue). */
function futureFirstRoundSweetener(
  moverAbbr: string,
  anchorOverall: number,
  yearsOut: number,
): TradePickAsset {
  const overall = Math.min(
    MAX_CHART_PICK,
    anchorOverall + PICKS_PER_ROUND * yearsOut,
  );
  return pickAsset(overall, 1, moverAbbr, yearsOut);
}

/** Build a pick package so the seller gains meaningful value for moving back. */
export function buildCpuGivePackageForTarget(
  moverAbbr: string,
  userPickOverall: number,
  userPickRound: number,
  inventory: TradePickAsset[],
  chartId: DraftChartId,
  _cpuDesiredMargin = CPU_TARGET_WIN_POINTS * 0.35,
  opts: BuildCpuGivePackageOptions = {},
): TradeAsset[] {
  void _cpuDesiredMargin;
  const fairOpeningBand = opts.fairOpeningBand !== false;
  const userPickValue = draftPickChartValue(userPickOverall, chartId);
  let minPackageValue = userPickValue + MOVE_UP_MIN_COMPENSATION_TO_USER;
  let maxPackageValue = Number.POSITIVE_INFINITY;
  if (fairOpeningBand) {
    const bounds = openingReceiveValueBounds(userPickValue);
    if (!bounds) return [];
    minPackageValue = bounds.min;
    maxPackageValue = bounds.max;
  }

  const give: TradeAsset[] = [];
  const used = new Set<string>();
  const sorted = [...inventory]
    .filter((p) => isCurrentYearPick(p))
    .sort((a, b) => a.overall - b.overall);

  const addPick = (p: TradePickAsset) => {
    const key = pickAssetKey(p);
    if (used.has(key)) return;
    used.add(key);
    give.push(p);
  };

  const packageValue = () =>
    tradeAssetsValue(give, { chartId });

  const byValue = currentYearByValueDesc(inventory, chartId);
  const moverOwn =
    sorted.find((p) => p.overall > userPickOverall) ?? sorted[0] ?? null;
  const strategy =
    opts.packageStrategy ?? pickMoveUpPackageStrategy(opts.rng);
  const roll = () => opts.rng?.() ?? Math.random();

  const tryAddPick = (p: TradePickAsset) => {
    const key = pickAssetKey(p);
    if (used.has(key)) return;
    const next = packageValue() + pickAssetValue(p, chartId);
    if (packageValue() >= minPackageValue && next > maxPackageValue) return;
    if (next > maxPackageValue) return;
    addPick(p);
  };

  const addPickUnchecked = (p: TradePickAsset) => {
    if (fairOpeningBand) {
      tryAddPick(p);
      return;
    }
    addPick(p);
  };

  const seedOpeningPicks = () => {
    const primary = moverOwn ?? byValue[0];
    if (primary) addPick(primary);
    if (!primary) return;

    if (strategy === "sequential") {
      return;
    }

    if (strategy === "staggered") {
      const third = byValue[2];
      const second = byValue[1];
      const skip =
        third && pickAssetKey(third) !== pickAssetKey(primary) ? third : second;
      if (skip && pickAssetKey(skip) !== pickAssetKey(primary)) {
        addPickUnchecked(skip);
      }
      return;
    }

    if (strategy === "future_lean") {
      if (roll() > 0.38 && byValue[1] && pickAssetKey(byValue[1]) !== pickAssetKey(primary)) {
        addPickUnchecked(byValue[1]);
      }
      return;
    }

    /* sparse_current — primary only */
  };

  seedOpeningPicks();

  const seeded = currentYearPicksInGive(give);
  const shortfall = minPackageValue - packageValue();
  const anchorVal = seeded[0]
    ? pickAssetValue(seeded[0], chartId)
    : draftPickChartValue(userPickOverall, chartId);
  const nextVal = seeded[1]
    ? pickAssetValue(seeded[1], chartId)
    : byValue.find((p) => !used.has(pickAssetKey(p)))
      ? pickAssetValue(
          byValue.find((p) => !used.has(pickAssetKey(p)))!,
          chartId,
        )
      : anchorVal * 0.25;

  let preferFuture =
    strategy === "future_lean" ||
    strategy === "sparse_current" ||
    (strategy === "staggered" && roll() > 0.42);

  if (
    !preferFuture &&
    shortfall > 0 &&
    prefersFutureCapital(shortfall, minPackageValue, anchorVal, nextVal)
  ) {
    preferFuture = strategy !== "sequential" || roll() > 0.5;
  }

  const futureAnchor = seeded[0]?.overall ?? userPickOverall;

  const addFutureFirsts = (maxYears = 3) => {
    for (let y = 1; y <= maxYears && packageValue() < minPackageValue; y += 1) {
      addPickUnchecked(futureFirstRoundSweetener(moverAbbr, futureAnchor, y));
    }
  };

  if (preferFuture && shortfall > 0) {
    addFutureFirsts(strategy === "sparse_current" ? 2 : 3);
  }

  const maxCurrentThisYear =
    strategy === "sequential"
      ? Number.POSITIVE_INFINITY
      : strategy === "sparse_current"
        ? 2 + Math.floor(roll() * 2)
        : 2 + MOVE_UP_MAX_EXTRA_CURRENT_AFTER_FUTURE_PREF;

  for (const p of sorted) {
    if (packageValue() >= minPackageValue) break;
    if (used.has(pickAssetKey(p))) continue;
    if (currentYearPicksInGive(give).length >= maxCurrentThisYear) break;
    addPickUnchecked(p);
  }

  if (strategy === "staggered" && packageValue() < minPackageValue) {
    for (const p of byValue) {
      if (packageValue() >= minPackageValue) break;
      addPickUnchecked(p);
    }
  }

  let futureYear = 1;
  while (packageValue() < minPackageValue && futureYear <= 3) {
    if (preferFuture) {
      addPickUnchecked(
        futureFirstRoundSweetener(moverAbbr, futureAnchor, futureYear),
      );
    } else {
      const overall = Math.min(
        MAX_CHART_PICK,
        userPickOverall + PICKS_PER_ROUND * futureYear,
      );
      addPickUnchecked(
        pickAsset(
          overall,
          Math.min(7, userPickRound + futureYear),
          moverAbbr,
          futureYear,
        ),
      );
    }
    futureYear += 1;
  }

  if (packageValue() < minPackageValue && userPickRound === 1 && !preferFuture) {
    addPickUnchecked(
      pickAsset(Math.min(MAX_CHART_PICK, userPickOverall + 64), 3, moverAbbr, 2),
    );
  }

  if (!fairOpeningBand) {
    return give;
  }

  const trimmed = shrinkPackageToFairBand(
    give,
    chartId,
    minPackageValue,
    maxPackageValue,
  );
  const finalValue = tradeAssetsValue(trimmed, { chartId });
  if (
    trimmed.length === 0 ||
    finalValue < minPackageValue - 0.5 ||
    finalValue > maxPackageValue + 0.5
  ) {
    return [];
  }
  return trimmed;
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
  /** Last round (1-based) for move-up offers; default {@link USER_TRADE_OFFER_MAX_ROUND}. */
  maxTradeRound?: number;
};

export function shouldConsiderTradeOffer(ctx: OfferTriggerContext): boolean {
  const { frequency, pickIndex, order } = ctx;
  if (frequency === "off") return false;
  const roundCap = ctx.maxTradeRound ?? USER_TRADE_OFFER_MAX_ROUND;

  if (ctx.targetUserPickIndex != null) {
    const targetSlot = order[ctx.targetUserPickIndex];
    return Boolean(targetSlot && targetSlot.round <= roundCap);
  }

  if (!order[pickIndex]) return false;

  const userNextIdx = order.findIndex(
    (s, i) =>
      i >= pickIndex &&
      s.teamAbbr.toUpperCase() === ctx.userTeamAbbr.toUpperCase(),
  );
  if (userNextIdx < 0) return false;
  const userSlot = order[userNextIdx];
  if (!userSlot || userSlot.round > roundCap) return false;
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

  const cpuGets: TradeAsset[] = [
    pickAsset(userSlot.overall, userSlot.round, ctx.userTeamAbbr, 0),
  ];
  const packageStrategy =
    pickMoveUpPackageStrategy(ctx.rng);
  const cpuGives = buildCpuGivePackageForTarget(
    mover.abbr,
    userSlot.overall,
    userSlot.round,
    inventory,
    chartId,
    CPU_TARGET_WIN_POINTS * 0.35,
    { rng: ctx.rng, packageStrategy },
  );
  if (
    cpuGives.length === 0 ||
    !openingOfferWithinFairBand(cpuGives, cpuGets, chartId)
  ) {
    return null;
  }

  const engine = buildEngineSnapshot(
    cpuGives,
    cpuGets,
    chartId,
    chase,
    mover,
    userSlot.round,
    0,
    Boolean(ctx.lastCall),
    undefined,
    packageStrategy,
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

  if (!moveUpTradeHasAdequatePremium(cpuGives, cpuGets, chartId)) {
    return null;
  }

  offer.thread.push(makeThreadMessage(offer, "gm_team", "offer"));
  return offer;
}

export type GenerateOffersOptions = {
  /** Teams that already have a live offer for this pick. */
  excludeFromTeams?: ReadonlySet<string>;
  /** Background CPU↔CPU only — never auto-move user-controlled franchises. */
  excludeMoverTeams?: ReadonlySet<string>;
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
    if (ctx.frequency === "real" && activityRoll > 0.52) return [];
    if (ctx.frequency === "freq" && activityRoll > 0.28) return [];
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
    if (opts.excludeMoverTeams?.has(abbrKey(team.abbr))) continue;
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
    if (opts.excludeMoverTeams?.has(abbrKey(team.abbr))) continue;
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
      (ctx.rng?.() ?? Math.random()) > 0.68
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

export function nextPickIndexForTeam(
  teamAbbr: string,
  order: DraftPickSlot[],
  fromPickIndex: number,
): number {
  const key = teamAbbr.toUpperCase();
  for (let i = Math.max(0, fromPickIndex); i < order.length; i++) {
    if (order[i]!.teamAbbr.toUpperCase() === key) return i;
  }
  return -1;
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
    rng?: () => number;
    consensusRankForPlayer?: (slug: string) => number | null | undefined;
    /** User already posted an opening line (propose-trade flow). */
    skipUserCounterBubble?: boolean;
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

  const youBubble = () =>
    opts.skipUserCounterBubble
      ? []
      : [makeThreadMessage(next, "you", "counter", "firm")];

  const needBoost = needBoostForChase(opts.team, opts.chase);
  if (
    openingOfferWithinFairBand(cpuGives, cpuGets, chartId) &&
    cpuAcceptsMoveUpDeal(
      cpuGives,
      cpuGets,
      chartId,
      needBoost,
      Boolean(opts.lastCall),
      offer.give,
    )
  ) {
    const accepted: TradeOffer = {
      ...next,
      state: "accepted",
      thread: [
        ...next.thread,
        ...youBubble(),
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
        ...youBubble(),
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
  const counterPackageStyle = randomCpuOfferPackageStyle(
    opts.rng,
    offer.engine.package_style,
  );
  const minGive = buildCpuGivePackageForTarget(
    offer.from_team,
    targetPick.overall,
    targetPick.round,
    moverInventory,
    chartId,
    CPU_MIN_WIN_POINTS,
    {
      fairOpeningBand: true,
      packageStrategy: counterPackageStyle,
    },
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
    counterPackageStyle,
  );

  next = {
    ...next,
    give: minGive,
    get: cpuGets,
    engine: counterEngine,
    thread: [
      ...next.thread,
      ...youBubble(),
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

export type UserProposalContext = {
  partnerTeam: MockTeam;
  userTeamAbbr: string;
  targetPickIndex: number;
  order: DraftPickSlot[];
  fromPickIndex: number;
  round: number;
  chase: MockProspect | null;
  draftClassYear?: number;
  lastCall?: boolean;
  rng?: () => number;
  consensusRankForPlayer?: (slug: string) => number | null | undefined;
};

/** Stage a user-built offer — GM reply comes after {@link evaluateGmResponseToUserProposal}. */
export function createUserProposalOffer(
  userGives: TradeAsset[],
  userGets: TradeAsset[],
  ctx: UserProposalContext,
): TradeOffer {
  const chartId = DEFAULT_TRADE_CHART_ID;
  const cpuGives = userGets;
  const cpuGets = userGives;
  const engine = buildEngineSnapshot(
    cpuGives,
    cpuGets,
    chartId,
    ctx.chase,
    ctx.partnerTeam,
    ctx.round,
    0,
    Boolean(ctx.lastCall),
    ctx.consensusRankForPlayer,
  );

  const offer: TradeOffer = {
    id: newId("offer"),
    draft_id: "mock",
    draftClassYear: resolveDraftClassYear(ctx.draftClassYear),
    from_team: ctx.partnerTeam.abbr,
    to_team: ctx.userTeamAbbr,
    give: cpuGives,
    get: cpuGets,
    engine,
    state: "offered",
    target_pick_index: ctx.targetPickIndex,
    negotiation_round: 0,
    thread: [],
    expires_at_pick_index: ctx.targetPickIndex,
    initiatedBy: "user",
  };

  offer.thread.push(makeThreadMessage(offer, "you", "line", "firm"));
  return offer;
}

export type GmResponseToUserProposalContext = {
  team: MockTeam;
  chase: MockProspect | null;
  round: number;
  order: DraftPickSlot[];
  fromPickIndex: number;
  lastCall?: boolean;
  rng?: () => number;
  consensusRankForPlayer?: (slug: string) => number | null | undefined;
};

/** After the user confirms "Send to GM" on a staged proposal. */
export function evaluateGmResponseToUserProposal(
  offer: TradeOffer,
  ctx: GmResponseToUserProposalContext,
): TradeResolution {
  if (!isUserProposalAwaitingGm(offer)) {
    return { outcome: "reject", offer, tone: "firm" };
  }
  const userGives = offer.get.filter((a): a is TradePickAsset => a.kind === "pick");
  const userGets = offer.give.filter((a): a is TradePickAsset => a.kind === "pick");
  return evaluateUserCounter(offer, userGives, userGets, {
    team: ctx.team,
    chase: ctx.chase,
    round: ctx.round,
    order: ctx.order,
    fromPickIndex: ctx.fromPickIndex,
    lastCall: ctx.lastCall,
    rng: ctx.rng,
    consensusRankForPlayer: ctx.consensusRankForPlayer,
    skipUserCounterBubble: true,
  });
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

/** Chart value the user receives minus what they send (higher = better for user). */
export function userNetTradeValue(offer: TradeOffer): number {
  return offer.engine.their_value - offer.engine.your_value;
}

function maxPickOverallInAssets(assets: TradeAsset[]): number | null {
  let max: number | null = null;
  for (const a of assets) {
    if (a.kind !== "pick") continue;
    max = max == null ? a.overall : Math.max(max, a.overall);
  }
  return max;
}

/**
 * How far back the user slides: latest overall among picks they receive.
 * Tie-break toward offers that move the user back the least.
 */
export function userTradeBackOverall(offer: TradeOffer): number {
  return maxPickOverallInAssets(offer.give) ?? offer.target_pick_index + 1;
}

export function compareTradeOffersForUser(a: TradeOffer, b: TradeOffer): number {
  const valueDelta = userNetTradeValue(b) - userNetTradeValue(a);
  if (valueDelta !== 0) return valueDelta;
  const backDelta = userTradeBackOverall(a) - userTradeBackOverall(b);
  if (backDelta !== 0) return backDelta;
  return a.target_pick_index - b.target_pick_index;
}

export function sortTradeOffersForSidebar(offers: TradeOffer[]): TradeOffer[] {
  return [...offers].sort(compareTradeOffersForUser);
}

/**
 * User cannot shop a pick to another CPU after accepting (or while holding) a deal
 * where a CPU committed to chase a prospect for that pick slot / overall.
 */
export function isUserPickShopBlocked(
  pickIndex: number,
  order: DraftPickSlot[],
  userTeamAbbr: string,
  offers: TradeOffer[],
  picksMade: number,
): boolean {
  const slot = order[pickIndex];
  if (!slot || abbrKey(slot.teamAbbr) !== abbrKey(userTeamAbbr)) return false;

  const draftedOveralls = new Set<number>();
  for (let i = 0; i < picksMade && i < order.length; i++) {
    draftedOveralls.add(order[i]!.overall);
  }

  for (const o of offers) {
    if (o.state !== "offered" && o.state !== "countered") continue;
    if (!o.engine.chasing_player_id) continue;
    if (o.target_pick_index !== pickIndex) continue;
    if (abbrKey(o.to_team) !== abbrKey(userTeamAbbr)) continue;
    return true;
  }

  const lockedOveralls = new Set<number>();
  for (const o of offers) {
    if (o.state !== "accepted" || !o.engine.chasing_player_id) continue;
    if (abbrKey(o.to_team) !== abbrKey(userTeamAbbr)) continue;
    for (const a of o.get) {
      if (a.kind === "pick" && !draftedOveralls.has(a.overall)) {
        lockedOveralls.add(a.overall);
      }
    }
    if (
      pickIndex >= picksMade &&
      pickIndex === o.target_pick_index &&
      !draftedOveralls.has(slot.overall)
    ) {
      return true;
    }
  }

  return lockedOveralls.has(slot.overall);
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
 * Only slots at or after [fromPickIndex] change — already-made picks stay as recorded.
 */
export function applyTradeToDraftOrder(
  order: DraftPickSlot[],
  offer: TradeOffer,
  fromPickIndex = 0,
): DraftPickSlot[] {
  const userPick = offer.get.find((a): a is TradePickAsset => a.kind === "pick");
  if (!userPick) return order;

  const cpuAbbr = offer.from_team.toUpperCase();
  const userAbbr = offer.to_team.toUpperCase();
  const start = Math.max(0, Math.min(fromPickIndex, order.length));

  const withCpuOnUserSlot = order.map((slot, index) => {
    if (index < start) return slot;
    if (slot.overall !== userPick.overall) return slot;
    return { ...slot, teamAbbr: cpuAbbr };
  });

  return withCpuOnUserSlot.map((slot, index) => {
    if (index < start) return slot;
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

export type BackgroundCpuTradeOptions = {
  frequency: CpuTradeFrequency;
  pickIndex: number;
  order: DraftPickSlot[];
  teams: MockTeam[];
  available: MockProspect[];
  chartId?: DraftChartId;
  rng?: () => number;
  teamVarianceForTeam?: (teamId: string) => TeamDraftVariance | undefined;
  /** User franchises — never auto-traded; only the trade sidebar can move these picks. */
  userControlledAbbrs?: ReadonlySet<string>;
};

function slotOwnerAbbr(
  order: DraftPickSlot[],
  overall: number,
  fromPickIndex: number,
): string | null {
  for (let i = fromPickIndex; i < order.length; i++) {
    const slot = order[i];
    if (slot?.overall === overall) {
      return slot.teamAbbr.toUpperCase();
    }
  }
  return null;
}

/** True if applying this offer would change any user-controlled pick slot. */
export function backgroundTradeWouldTouchUserTeam(
  order: DraftPickSlot[],
  offer: TradeOffer,
  fromPickIndex: number,
  userAbbrs: ReadonlySet<string>,
): boolean {
  if (!userAbbrs.size) return false;
  if (userAbbrs.has(offer.from_team.toUpperCase())) return true;
  if (userAbbrs.has(offer.to_team.toUpperCase())) return true;

  const sold = offer.get.find((a): a is TradePickAsset => a.kind === "pick");
  if (sold) {
    const owner = slotOwnerAbbr(order, sold.overall, fromPickIndex);
    if (owner && userAbbrs.has(owner)) return true;
  }
  for (const asset of offer.give) {
    if (asset.kind !== "pick" || (asset.yearsOut ?? 0) > 0) continue;
    const owner = slotOwnerAbbr(order, asset.overall, fromPickIndex);
    if (owner && userAbbrs.has(owner)) return true;
  }
  return false;
}

export type BackgroundCpuTradeResult = {
  order: DraftPickSlot[];
  offer: TradeOffer;
};

/** CPU↔CPU move-up before a pick (quick-sim / background). Respects the same fair band as user offers. */
export function maybeExecuteBackgroundCpuTrade(
  opts: BackgroundCpuTradeOptions,
): BackgroundCpuTradeResult | null {
  const { frequency, pickIndex, order, teams, available } = opts;
  if (frequency === "off") return null;
  const sellerSlot = order[pickIndex];
  if (!sellerSlot || sellerSlot.round > BACKGROUND_CPU_TRADE_MAX_ROUND) {
    return null;
  }

  const rng = opts.rng ?? Math.random;
  const picksPerRound = Math.max(1, teams.length);
  const nflPace = realisticBackgroundCpuTradeTryChance(
    sellerSlot.round,
    picksPerRound,
  );
  const tryChance =
    frequency === "freq"
      ? Math.min(1, nflPace * FREQ_CPU_TRADE_RATE_MULTIPLIER)
      : nflPace;
  if (tryChance <= 0 || rng() > tryChance) return null;

  const userAbbrs = opts.userControlledAbbrs;
  const sellerAbbr = sellerSlot.teamAbbr.toUpperCase();
  if (userAbbrs?.has(sellerAbbr)) return null;

  const seller = teams.find((t) => t.abbr.toUpperCase() === sellerAbbr);
  if (!seller) return null;

  const ctx: OfferTriggerContext = {
    draftId: "mock",
    frequency,
    pickIndex,
    order,
    teams,
    userTeamAbbr: seller.abbr,
    available,
    chartId: opts.chartId,
    rng,
    teamVarianceForTeam: opts.teamVarianceForTeam,
    targetUserPickIndex: pickIndex,
    maxTradeRound: BACKGROUND_CPU_TRADE_MAX_ROUND,
  };

  const offers = generateCpuMoveUpOffers(ctx, {
    maxNewOffers: 1,
    excludeMoverTeams: userAbbrs,
  });
  const offer = offers[0];
  if (
    !offer ||
    !openingOfferWithinFairBand(offer.give, offer.get, ctx.chartId ?? DEFAULT_TRADE_CHART_ID) ||
    (userAbbrs &&
      backgroundTradeWouldTouchUserTeam(order, offer, pickIndex, userAbbrs))
  ) {
    return null;
  }

  const accepted = acceptOffer(offer);
  return {
    order: applyTradeToDraftOrder(order, accepted, pickIndex),
    offer: accepted,
  };
}

/** Re-roll CPU `give` using another package style (same pick target / fair band). */
export function refreshCpuOfferPackage(
  offer: TradeOffer,
  opts: {
    order: DraftPickSlot[];
    fromPickIndex: number;
    team: MockTeam;
    chase: MockProspect | null;
    round: number;
    lastCall?: boolean;
    rng?: () => number;
    consensusRankForPlayer?: (slug: string) => number | null | undefined;
  },
): TradeOffer | null {
  if (offer.state !== "offered" && offer.state !== "countered") return null;

  const chartId = offer.engine.chart;
  const userPick = offer.get.find((a): a is TradePickAsset => a.kind === "pick");
  if (!userPick) return null;

  const inventory = upcomingPicksForTeam(
    offer.from_team,
    opts.order,
    opts.fromPickIndex,
  );
  if (inventory.length === 0) return null;

  const cpuGets: TradeAsset[] = [userPick];
  const excludeStyle = offer.engine.package_style;
  let cpuGives: TradeAsset[] = [];
  let packageStrategy: CpuOfferPackageStyle = "staggered";

  for (let attempt = 0; attempt < 8; attempt++) {
    packageStrategy = randomCpuOfferPackageStyle(
      opts.rng,
      attempt === 0 ? excludeStyle : undefined,
    );
    cpuGives = buildCpuGivePackageForTarget(
      offer.from_team,
      userPick.overall,
      userPick.round,
      inventory,
      chartId,
      CPU_TARGET_WIN_POINTS * 0.35,
      {
        rng: opts.rng,
        packageStrategy,
        fairOpeningBand: true,
      },
    );
    if (
      cpuGives.length > 0 &&
      openingOfferWithinFairBand(cpuGives, cpuGets, chartId) &&
      moveUpTradeHasAdequatePremium(cpuGives, cpuGets, chartId)
    ) {
      break;
    }
    cpuGives = [];
  }
  if (cpuGives.length === 0) return null;

  const engine = buildEngineSnapshot(
    cpuGives,
    cpuGets,
    chartId,
    opts.chase,
    opts.team,
    opts.round,
    offer.negotiation_round,
    Boolean(opts.lastCall),
    opts.consensusRankForPlayer,
    packageStrategy,
  );

  const refreshed: TradeOffer = {
    ...offer,
    give: cpuGives,
    engine,
    thread: [
      ...offer.thread,
      makeThreadMessage(
        { ...offer, give: cpuGives, engine },
        "gm_team",
        "line",
        engine.tone,
      ),
    ],
  };
  return refreshed;
}

export function finalizeOfferState(
  offer: TradeOffer,
  state: TradeOfferState,
): TradeOffer {
  return { ...offer, state };
}