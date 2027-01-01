"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import type { ProspectSummary } from "@/lib/types";
import type { DraftOrderPick } from "@/lib/api";
import {
  bestAiPick,
  DEFAULT_ROUNDS,
  draftOrderForRounds,
  DRAFT_SPEED_MS,
  MAX_ROUNDS,
  pickDisplayIndex,
  pickNumbersAt,
  teamOnClock,
  type DraftPickSlot,
  type DraftSpeed,
  type MockPick,
  type MockTeam,
  positionGroupForPick,
} from "@/lib/mock-draft-engine";
import type { TeamDraftBoardEntry } from "@/lib/api";
import { draftPickSlotFromOrderRow } from "@/lib/draft-pick-meta";
import { createDraftDiceState } from "@/lib/mock-draft-dice";
import { createTeamVarianceProfiles } from "@/lib/mock-draft-variance";
import type {
  CpuTradeFrequency,
  TradeAsset,
  TradeOffer,
  TradeCounterProposal,
} from "@/lib/draft-trade-types";
import {
  acceptOffer,
  applyTradeToDraftOrder,
  declineOffer,
  evaluateUserCounter,
  createUserProposalOffer,
  evaluateGmResponseToUserProposal,
  expireOffer,
  isUserProposalAwaitingGm,
  nextPickIndexForTeam,
  tradeTargetProspectAtSlot,
  expireOfferChaseUnavailable,
  isOfferActionableAtPick,
  isUserPickShopBlocked,
  generateCpuMoveUpOffers,
  generateShopPickOffers,
  generateUserTradeDownOffer,
  maxOffersPerTarget,
  maybeExecuteBackgroundCpuTrade,
  moverPickIndexForOffer,
  refreshCpuOfferPackage,
  tradeOfferChaseStillValid,
  type OfferTriggerContext,
} from "@/lib/draft-trade-engine";
import {
  applyUniqueConsensusRanks,
  sortProspectsByConsensus,
} from "@/lib/dedupe-prospects";
import { recordUserMockDraftPick } from "@/lib/api";
import { persistMockDraftForShare } from "@/lib/mock-draft-persist";
import { MockDraftLobby } from "./mock-draft-lobby";
import { MockDraftRoom } from "./mock-draft-room";

type Team = MockTeam;

const REFRESH_PACKAGE_USER_LINES = [
  "Can you put a different package on the table?",
  "Show me another way to structure this.",
  "What else can you offer for that pick?",
  "I'm open to a different mix of picks — try again.",
  "Run another package by me.",
] as const;

function pickRefreshPackageUserLine(rng: () => number): string {
  const i = Math.floor(rng() * REFRESH_PACKAGE_USER_LINES.length);
  return REFRESH_PACKAGE_USER_LINES[i] ?? REFRESH_PACKAGE_USER_LINES[0];
}

function prependUserLine(offer: TradeOffer, body: string): TradeOffer {
  return {
    ...offer,
    thread: [
      {
        id: `user_${offer.id}_${offer.thread.length}`,
        author: "you",
        kind: "line",
        body,
        tone: "firm",
        created_at: new Date().toISOString(),
      },
      ...offer.thread,
    ],
  };
}

function appendUserLine(offer: TradeOffer, body: string): TradeOffer {
  const line = {
    id: `user_${offer.id}_${offer.thread.length}_${Date.now()}`,
    author: "you" as const,
    kind: "line" as const,
    body,
    tone: "firm" as const,
    created_at: new Date().toISOString(),
  };
  return { ...offer, thread: [...offer.thread, line] };
}

type Props = {
  prospects: ProspectSummary[];
  teams: Team[];
  draftOrder: DraftOrderPick[];
  teamDraftBoards: Record<string, TeamDraftBoardEntry[]>;
  teamBoardsComputedAt?: string | null;
};

function toPickSlots(rows: DraftOrderPick[]): DraftPickSlot[] {
  return [...rows]
    .sort((a, b) => a.overallPick - b.overallPick)
    .map((r) => draftPickSlotFromOrderRow(r));
}

function draftedByGroupForTeam(
  teamId: string,
  draftPicks: MockPick[],
  prospectBySlug: Map<string, ProspectSummary>,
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

export function MockDraftClient({
  prospects: prospectsRaw,
  teams,
  draftOrder,
  teamDraftBoards: _teamDraftBoards,
  teamBoardsComputedAt: _teamBoardsComputedAt,
}: Props) {
  const router = useRouter();
  const [shareBusy, setShareBusy] = useState(false);
  const prospects = useMemo(
    () => applyUniqueConsensusRanks(prospectsRaw),
    [prospectsRaw],
  );

  const sortedTeams = useMemo(
    () =>
      [...teams].sort(
        (a, b) => (a.draftOrderSlot ?? 99) - (b.draftOrderSlot ?? 99),
      ),
    [teams],
  );

  const [userTeamIds, setUserTeamIds] = useState<Set<string>>(() => new Set());
  const [selectedTeamIds, setSelectedTeamIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [focusTeamId, setFocusTeamId] = useState<string | null>(null);
  const [rounds, setRounds] = useState(DEFAULT_ROUNDS);
  const [speed, setSpeed] = useState<DraftSpeed>("normal");
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [picks, setPicks] = useState<MockPick[]>([]);
  const [simSeed, setSimSeed] = useState<number | null>(null);
  const [tradeFrequency, setTradeFrequency] =
    useState<CpuTradeFrequency>("real");
  const [activeOrder, setActiveOrder] = useState<DraftPickSlot[]>([]);
  const [tradeOffers, setTradeOffers] = useState<TradeOffer[]>([]);
  const [completedTrades, setCompletedTrades] = useState<TradeOffer[]>([]);
  const [instantForwarding, setInstantForwarding] = useState(false);
  const [instantBursting, setInstantBursting] = useState(false);
  const tradeRngRef = useRef<() => number>(() => Math.random());
  /** CPU team abbr → prospect slug promised in an active trade offer. */
  const cpuPickLocksRef = useRef<Map<string, string>>(new Map());

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Pick index trade flow paused for — auto-resume when no open offers remain on it. */
  const tradePauseAtPickIndexRef = useRef<number | null>(null);
  /** Skip CPU↔CPU background trades during instant burst-to-user for speed. */
  const runBurstSkipBgTradesRef = useRef(false);
  const instantBurstingRef = useRef(false);
  instantBurstingRef.current = instantBursting;
  const pickSlots = useMemo(() => toPickSlots(draftOrder), [draftOrder]);
  const baseOrder = useMemo(
    () => draftOrderForRounds(pickSlots, rounds),
    [pickSlots, rounds],
  );
  const teamCount = teams.length || 32;
  const draftOrderActive =
    activeOrder.length > 0 ? activeOrder : baseOrder;
  const draftOrderActiveRef = useRef(draftOrderActive);
  draftOrderActiveRef.current = draftOrderActive;
  const pickCap =
    draftOrderActive.length > 0 ? draftOrderActive.length : rounds * teamCount;
  const orderReady = teams.length >= 2 && baseOrder.length > 0;

  const available = useMemo(() => {
    const taken = new Set(picks.map((p) => p.slug));
    return prospects.filter((p) => !taken.has(p.slug));
  }, [picks, prospects]);

  const prospectBySlug = useMemo(
    () => new Map(prospects.map((p) => [p.slug, p])),
    [prospects],
  );

  const teamVarianceById = useMemo(() => {
    if (simSeed == null) return new Map();
    return createTeamVarianceProfiles(teams, simSeed);
  }, [simSeed, teams]);

  const draftDice = useMemo(() => {
    if (simSeed == null) return undefined;
    const pool = prospects.map((p) => ({
      slug: p.slug,
      fullName: p.fullName,
      position: p.position,
      positionGroup: p.positionGroup,
      consensusRank: p.consensusRank,
      fvProjected: p.fvProjected,
    }));
    return createDraftDiceState(simSeed, pool, pickCap);
  }, [simSeed, prospects, pickCap]);

  const availableSorted = useMemo(
    () => [...available].sort(sortProspectsByConsensus),
    [available],
  );

  const availableSlugs = useMemo(
    () => new Set(available.map((p) => p.slug)),
    [available],
  );

  const done =
    started && (picks.length >= pickCap || (picks.length > 0 && available.length === 0));
  const onClock = teamOnClock(
    pickDisplayIndex(picks.length, pickCap, done),
    teams,
    draftOrderActive,
  );
  const isUserPick = onClock != null && userTeamIds.has(onClock.id);

  const makePick = useCallback(
    (slug: string) => {
      setPicks((prev) => {
        const order = draftOrderActiveRef.current;
        const cap =
          order.length > 0 ? order.length : pickCap;
        if (prev.length >= cap) return prev;
        const pickIdx = prev.length;
        const clock = teamOnClock(pickIdx, teams, order);
        if (!clock || !slug) return prev;
        if (!userTeamIds.has(clock.id)) return prev;
        const p = prospects.find((x) => x.slug === slug);
        if (!p) return prev;
        const nums = pickNumbersAt(pickIdx, order, teamCount);
        const slot = order[pickIdx];
        const draftClassYear = draftOrder[0]?.draftYear ?? undefined;
        if (draftClassYear != null) {
          recordUserMockDraftPick({
            draftClassYear,
            prospectSlug: p.slug,
            overallPick: nums.overall,
          });
        }
        cpuPickLocksRef.current.delete(clock.abbr.toUpperCase());
        return [
          ...prev,
          {
            round: nums.round,
            pick: nums.pick,
            overall: nums.overall,
            pickIndex: pickIdx,
            teamId: clock.id,
            teamAbbr: clock.abbr,
            slug: p.slug,
            name: p.fullName,
            compensatory: slot?.compensatory,
          },
        ];
      });
    },
    [draftOrder, pickCap, prospects, teamCount, teams, userTeamIds],
  );

  const toMockPool = useCallback(
    (list: ProspectSummary[]) =>
      list.map((p) => ({
        slug: p.slug,
        fullName: p.fullName,
        position: p.position,
        positionGroup: p.positionGroup,
        consensusRank: p.consensusRank,
        fvProjected: p.fvProjected,
      })),
    [],
  );

  const aiPickForClock = useCallback(
    (
      clock: MockTeam,
      pool: ReturnType<typeof toMockPool>,
      pickIndex: number,
      draftPicks: MockPick[],
    ) => {
      const order = draftOrderActiveRef.current;
      const pickCtx = pickNumbersAt(pickIndex, order, teamCount);
      const forcedPickSlug = cpuPickLocksRef.current.get(
        clock.abbr.toUpperCase(),
      );
      return bestAiPick(
        clock,
        pool,
        {
          round: pickCtx.round,
          overall: pickCtx.overall,
          pickIndex,
          teamAbbr: clock.abbr,
        },
        {
          draftedByGroup: draftedByGroupForTeam(
            clock.id,
            draftPicks,
            prospectBySlug,
          ),
          availablePool: pool,
          draftOrder: order,
          teamVariance: teamVarianceById.get(clock.id),
          forcedPickSlug,
          dice: draftDice,
        },
      );
    },
    [
      draftDice,
      prospectBySlug,
      teamCount,
      teamVarianceById,
      toMockPool,
    ],
  );

  const userControlledAbbrs = useMemo(() => {
    const s = new Set<string>();
    for (const t of teams) {
      if (userTeamIds.has(t.id)) s.add(t.abbr.toUpperCase());
    }
    return s;
  }, [teams, userTeamIds]);

  const tryBackgroundCpuTrade = useCallback(
    (pickIndex: number, pool: ReturnType<typeof toMockPool>) => {
      if (tradeFrequency === "off") return;
      const bg = maybeExecuteBackgroundCpuTrade({
        frequency: tradeFrequency,
        pickIndex,
        order: draftOrderActiveRef.current,
        teams,
        available: pool,
        rng: tradeRngRef.current,
        teamVarianceForTeam: (teamId) => teamVarianceById.get(teamId),
        userControlledAbbrs,
      });
      if (bg) {
        draftOrderActiveRef.current = bg.order;
        setActiveOrder(bg.order);
        setCompletedTrades((h) => [...h, bg.offer]);
      }
    },
    [teamVarianceById, teams, tradeFrequency, userControlledAbbrs],
  );

  const CPU_PICK_CHUNK = 28;

  const runCpuPickChunk = useCallback(
    (maxPicks: number) => {
      setPicks((prev) => {
        const order = draftOrderActiveRef.current;
        const cap = order.length > 0 ? order.length : pickCap;
        const next = [...prev];
        const taken = new Set(next.map((x) => x.slug));
        let pool = prospects.filter((p) => !taken.has(p.slug));
        let added = 0;
        while (next.length < cap && added < maxPicks) {
          const pickIdx = next.length;
          const mockPool = toMockPool(pool);
          if (!runBurstSkipBgTradesRef.current) {
            tryBackgroundCpuTrade(pickIdx, mockPool);
          }
          const liveOrder = draftOrderActiveRef.current;
          const clock = teamOnClock(pickIdx, teams, liveOrder);
          if (!clock) break;
          if (userTeamIds.has(clock.id)) break;
          const nums = pickNumbersAt(pickIdx, liveOrder, teamCount);
          const slot = liveOrder[pickIdx];
          const choice = aiPickForClock(clock, mockPool, pickIdx, next);
          if (!choice) {
            const abbr = clock.abbr.toUpperCase();
            if (cpuPickLocksRef.current.has(abbr)) {
              cpuPickLocksRef.current.delete(abbr);
              continue;
            }
            break;
          }
          cpuPickLocksRef.current.delete(clock.abbr.toUpperCase());
          next.push({
            round: nums.round,
            pick: nums.pick,
            overall: nums.overall,
            pickIndex: pickIdx,
            teamId: clock.id,
            teamAbbr: clock.abbr,
            slug: choice.slug,
            name: choice.fullName,
            compensatory: slot?.compensatory,
          });
          taken.add(choice.slug);
          pool = pool.filter((p) => p.slug !== choice.slug);
          added++;
        }
        return next.length === prev.length ? prev : next;
      });
    },
    [
      aiPickForClock,
      pickCap,
      prospects,
      teamCount,
      teams,
      toMockPool,
      tryBackgroundCpuTrade,
      userTeamIds,
    ],
  );

  const runToUserPick = useCallback(() => {
    runBurstSkipBgTradesRef.current = true;
    runCpuPickChunk(Number.MAX_SAFE_INTEGER);
    runBurstSkipBgTradesRef.current = false;
  }, [runCpuPickChunk]);

  const runAiOnce = useCallback(() => {
    if (done || available.length === 0) return;
    const order = draftOrderActiveRef.current;
    const clock = teamOnClock(picks.length, teams, order);
    if (!clock || userTeamIds.has(clock.id)) return;
    runCpuPickChunk(1);
  }, [available.length, done, picks.length, runCpuPickChunk, teams, userTeamIds]);

  const userTeamForTrades = useMemo(() => {
    if (onClock && userTeamIds.has(onClock.id)) return onClock;
    for (let i = picks.length; i < draftOrderActive.length; i++) {
      const slot = draftOrderActive[i];
      if (!slot) continue;
      const t = teams.find(
        (x) => x.abbr.toUpperCase() === slot.teamAbbr.toUpperCase(),
      );
      if (t && userTeamIds.has(t.id)) return t;
    }
    for (const t of teams) {
      if (userTeamIds.has(t.id)) return t;
    }
    return null;
  }, [draftOrderActive, onClock, picks.length, teams, userTeamIds]);

  /** Pause CPU picks only while negotiating the pick currently on the clock. */
  const pauseDraftForTrade = useCallback(
    (targetPickIndex: number) => {
      const onClockIdx = picks.length;
      if (targetPickIndex !== onClockIdx) return;
      const slot = draftOrderActive[onClockIdx];
      const clockTeam = slot
        ? teams.find(
            (t) => t.abbr.toUpperCase() === slot.teamAbbr.toUpperCase(),
          )
        : undefined;
      if (clockTeam && userTeamIds.has(clockTeam.id)) {
        return;
      }
      tradePauseAtPickIndexRef.current = targetPickIndex;
      setPaused(true);
    },
    [draftOrderActive, picks.length, teams, userTeamIds],
  );

  const handleTogglePause = useCallback(() => {
    tradePauseAtPickIndexRef.current = null;
    setPaused((p) => !p);
  }, []);

  useEffect(() => {
    const pauseIdx = tradePauseAtPickIndexRef.current;
    if (pauseIdx == null || !paused) return;

    const hasOpenTrade = tradeOffers.some(
      (o) =>
        (o.state === "offered" || o.state === "countered") &&
        o.target_pick_index === pauseIdx,
    );
    if (!hasOpenTrade) {
      tradePauseAtPickIndexRef.current = null;
      setPaused(false);
    }
  }, [paused, tradeOffers]);

  useEffect(() => {
    if (!isUserPick || !paused) return;
    const pauseIdx = tradePauseAtPickIndexRef.current;
    if (pauseIdx != null && pauseIdx === picks.length) {
      tradePauseAtPickIndexRef.current = null;
      setPaused(false);
    }
  }, [isUserPick, paused, picks.length]);

  /** Don't keep a trade pause before or after the shopped pick index. */
  useEffect(() => {
    const pauseIdx = tradePauseAtPickIndexRef.current;
    if (pauseIdx == null || !paused) return;
    if (picks.length !== pauseIdx) {
      tradePauseAtPickIndexRef.current = null;
      setPaused(false);
    }
  }, [paused, picks.length]);

  const mockAvailablePool = useMemo(
    () =>
      available.map((p) => ({
        slug: p.slug,
        fullName: p.fullName,
        position: p.position,
        positionGroup: p.positionGroup,
        consensusRank: p.consensusRank,
        fvProjected: p.fvProjected,
      })),
    [available],
  );

  useEffect(() => {
    if (!started || tradeFrequency === "off" || userTeamIds.size === 0) return;

    const pickIndex = picks.length;
    const clockTeam = teamOnClock(pickIndex, teams, draftOrderActive);
    let userNextIdx = -1;
    let userAbbr = "";
    if (clockTeam && userTeamIds.has(clockTeam.id)) {
      userNextIdx = pickIndex;
      userAbbr = clockTeam.abbr;
    } else {
      for (let i = pickIndex; i < draftOrderActive.length; i++) {
        const slot = draftOrderActive[i];
        if (!slot) continue;
        const t = teams.find(
          (x) => x.abbr.toUpperCase() === slot.teamAbbr.toUpperCase(),
        );
        if (t && userTeamIds.has(t.id)) {
          userNextIdx = i;
          userAbbr = t.abbr;
          break;
        }
      }
    }
    if (userNextIdx < 0 || !userAbbr) return;

    const cap = maxOffersPerTarget(tradeFrequency);

    setTradeOffers((prev) => {
      const activeForPick = prev.filter(
        (o) =>
          o.target_pick_index === userNextIdx &&
          (o.state === "offered" || o.state === "countered"),
      );
      if (activeForPick.length >= cap) return prev;

      const exclude = new Set(
        activeForPick.map((o) => o.from_team.toUpperCase()),
      );

      const newOnes = generateCpuMoveUpOffers(
        {
          draftId: "mock",
          frequency: tradeFrequency,
          pickIndex,
          order: draftOrderActive,
          teams,
          userTeamAbbr: userAbbr,
          available: mockAvailablePool,
          rng: tradeRngRef.current,
          lastCall: pickIndex === userNextIdx,
          teamVarianceForTeam: (teamId) => teamVarianceById.get(teamId),
        },
        {
          excludeFromTeams: exclude,
          excludeMoverTeams: userControlledAbbrs,
          maxNewOffers: cap - activeForPick.length,
        },
      );
      if (newOnes.length === 0) return prev;

      const ids = new Set(prev.map((o) => o.id));
      const merged = [...prev];
      for (const offer of newOnes) {
        if (ids.has(offer.id)) continue;
        if (
          !tradeOfferChaseStillValid(offer, mockAvailablePool, draftOrderActive)
        ) {
          continue;
        }
        merged.push(offer);
        const slug = offer.engine.chasing_player_id;
        if (slug) {
          cpuPickLocksRef.current.set(offer.from_team.toUpperCase(), slug);
        }
      }
      return merged.length === prev.length ? prev : merged;
    });
  }, [
    draftOrderActive,
    mockAvailablePool,
    picks.length,
    started,
    teamVarianceById,
    teams,
    tradeFrequency,
    userControlledAbbrs,
    userTeamIds,
  ]);

  useEffect(() => {
    setTradeOffers((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((o) => {
        if (o.state !== "offered" && o.state !== "countered") {
          return o;
        }
        if (!tradeOfferChaseStillValid(o, mockAvailablePool, draftOrderActive)) {
          changed = true;
          cpuPickLocksRef.current.delete(o.from_team.toUpperCase());
          return expireOfferChaseUnavailable(o);
        }
        if (picks.length > o.target_pick_index) {
          changed = true;
          return expireOffer(o);
        }
        return o;
      });
      const pruned = next.filter(
        (o) =>
          o.state === "offered" ||
          o.state === "countered" ||
          o.state === "accepted" ||
          picks.length <= o.target_pick_index + 2,
      );
      if (pruned.length !== next.length) changed = true;
      return changed ? pruned : prev;
    });
  }, [draftOrderActive, mockAvailablePool, picks.length]);

  const handleAcceptTrade = useCallback(
    (offerId: string) => {
      setTradeOffers((prev) => {
        const offer = prev.find((o) => o.id === offerId);
        if (!offer) return prev;
        if (!isOfferActionableAtPick(offer, picks.length)) return prev;
        const accepted = acceptOffer(offer);
        setCompletedTrades((h) => [...h, accepted]);
        setActiveOrder((orderPrev) => {
          const base = orderPrev.length > 0 ? orderPrev : baseOrder;
          return applyTradeToDraftOrder(base, accepted, picks.length);
        });
        return prev.map((o) => {
          if (o.id === offerId) return accepted;
          if (o.state === "offered" || o.state === "countered") {
            cpuPickLocksRef.current.delete(o.from_team.toUpperCase());
            return expireOffer(o);
          }
          return o;
        });
      });
    },
    [baseOrder, picks.length],
  );

  const handleDeclineTrade = useCallback((offerId: string) => {
    setTradeOffers((prev) =>
      prev.map((o) => {
        if (o.id !== offerId) return o;
        if (!isOfferActionableAtPick(o, picks.length)) return o;
        cpuPickLocksRef.current.delete(o.from_team.toUpperCase());
        return declineOffer(o);
      }),
    );
  }, [picks.length]);

  const applyAcceptedTrade = useCallback(
    (accepted: TradeOffer) => {
      setActiveOrder((orderPrev) => {
        const base = orderPrev.length > 0 ? orderPrev : baseOrder;
        return applyTradeToDraftOrder(base, accepted, picks.length);
      });
    },
    [baseOrder, picks.length],
  );

  const handleCounterTrade = useCallback(
    (offerId: string, payload: TradeCounterProposal) => {
      setTradeOffers((prev) => {
        const offer = prev.find((o) => o.id === offerId);
        if (!offer || !isOfferActionableAtPick(offer, picks.length)) return prev;

        const fromTeam = teams.find(
          (t) => t.abbr.toUpperCase() === offer.from_team.toUpperCase(),
        );
        const slot = draftOrderActive[offer.target_pick_index];
        if (!fromTeam || !slot) return prev;

        const chaseSlug = offer.engine.chasing_player_id;
        const chase =
          chaseSlug != null
            ? mockAvailablePool.find((p) => p.slug === chaseSlug) ?? null
            : null;

        const userGives: TradeAsset[] = [...payload.userGives];
        const userGets: TradeAsset[] = [...payload.userGets];
        if (userGives.length === 0 || userGets.length === 0) return prev;

        const slotPick = offer.get.find((a) => a.kind === "pick");
        if (slotPick?.kind === "pick") {
          const slotKey = `${slotPick.overall}-${slotPick.yearsOut ?? 0}`;
          const stillSendingSlot = userGives.some(
            (a) =>
              a.kind === "pick" &&
              `${a.overall}-${a.yearsOut ?? 0}` === slotKey,
          );
          if (!stillSendingSlot) return prev;
        }

        const resolution = evaluateUserCounter(offer, userGives, userGets, {
          team: fromTeam,
          chase,
          round: slot.round,
          order: draftOrderActive,
          fromPickIndex: moverPickIndexForOffer(offer, draftOrderActive),
          lastCall: picks.length === offer.target_pick_index,
          rng: tradeRngRef.current,
          consensusRankForPlayer: (slug) =>
            prospects.find((p) => p.slug === slug)?.consensusRank,
        });

        if (resolution.outcome === "accept") {
          applyAcceptedTrade(resolution.offer);
          setCompletedTrades((h) => [...h, resolution.offer]);
        }

        return prev.map((o) => {
          if (o.id === offerId) {
            if (resolution.outcome === "accept") {
              cpuPickLocksRef.current.delete(o.from_team.toUpperCase());
            }
            return resolution.offer;
          }
          if (
            resolution.outcome === "accept" &&
            (o.state === "offered" || o.state === "countered")
          ) {
            cpuPickLocksRef.current.delete(o.from_team.toUpperCase());
            return expireOffer(o);
          }
          return o;
        });
      });
    },
    [
      applyAcceptedTrade,
      draftOrderActive,
      mockAvailablePool,
      picks.length,
      prospects,
      teams,
    ],
  );

  const handleProposeTrade = useCallback(
    (partnerAbbr: string, payload: TradeCounterProposal) => {
      if (!userTeamForTrades || tradeFrequency === "off") return;

      const userNextIdx = nextPickIndexForTeam(
        userTeamForTrades.abbr,
        draftOrderActive,
        picks.length,
      );
      if (userNextIdx < 0) return;

      const partnerTeam = teams.find(
        (t) => t.abbr.toUpperCase() === partnerAbbr.toUpperCase(),
      );
      const slot = draftOrderActive[userNextIdx];
      if (!partnerTeam || !slot) return;

      const userGives: TradeAsset[] = [...payload.userGives];
      const userGets: TradeAsset[] = [...payload.userGets];
      if (userGives.length === 0 || userGets.length === 0) return;

      const fromPickIndex = nextPickIndexForTeam(
        partnerTeam.abbr,
        draftOrderActive,
        picks.length,
      );
      const chase =
        tradeTargetProspectAtSlot(
          partnerTeam,
          mockAvailablePool,
          userNextIdx,
          draftOrderActive,
          teamVarianceById.get(partnerTeam.id),
        ) ?? null;

      const staged = createUserProposalOffer(userGives, userGets, {
        partnerTeam,
        userTeamAbbr: userTeamForTrades.abbr,
        targetPickIndex: userNextIdx,
        order: draftOrderActive,
        fromPickIndex: fromPickIndex >= 0 ? fromPickIndex : userNextIdx,
        round: slot.round,
        chase,
        draftClassYear: draftOrder[0]?.draftYear ?? undefined,
        lastCall: picks.length === userNextIdx,
        rng: tradeRngRef.current,
        consensusRankForPlayer: (slug) =>
          prospects.find((p) => p.slug === slug)?.consensusRank,
      });

      setTradeOffers((prev) => [...prev, staged]);
    },
    [
      applyAcceptedTrade,
      draftOrder,
      draftOrderActive,
      mockAvailablePool,
      picks.length,
      prospects,
      teamVarianceById,
      teams,
      tradeFrequency,
      userTeamForTrades,
    ],
  );

  const handleSendProposalToGm = useCallback(
    (offerId: string) => {
      let pauseAt: number | null = null;
      setTradeOffers((prev) => {
        const offer = prev.find((o) => o.id === offerId);
        if (!offer || !isUserProposalAwaitingGm(offer)) return prev;
        pauseAt = offer.target_pick_index;

        const partnerTeam = teams.find(
          (t) => t.abbr.toUpperCase() === offer.from_team.toUpperCase(),
        );
        const slot = draftOrderActive[offer.target_pick_index];
        if (!partnerTeam || !slot) return prev;

        const fromPickIndex = nextPickIndexForTeam(
          partnerTeam.abbr,
          draftOrderActive,
          picks.length,
        );
        const chaseSlug = offer.engine.chasing_player_id;
        const chase =
          chaseSlug != null
            ? (mockAvailablePool.find((p) => p.slug === chaseSlug) ?? null)
            : tradeTargetProspectAtSlot(
                partnerTeam,
                mockAvailablePool,
                offer.target_pick_index,
                draftOrderActive,
                teamVarianceById.get(partnerTeam.id),
              );

        const resolution = evaluateGmResponseToUserProposal(offer, {
          team: partnerTeam,
          chase,
          round: slot.round,
          order: draftOrderActive,
          fromPickIndex: fromPickIndex >= 0 ? fromPickIndex : offer.target_pick_index,
          lastCall: picks.length === offer.target_pick_index,
          rng: tradeRngRef.current,
          consensusRankForPlayer: (slug) =>
            prospects.find((p) => p.slug === slug)?.consensusRank,
        });

        if (resolution.outcome === "accept") {
          applyAcceptedTrade(resolution.offer);
          setCompletedTrades((h) => [...h, resolution.offer]);
        }

        const partnerKey = partnerTeam.abbr.toUpperCase();
        return prev.map((o) => {
          if (o.id !== offerId) {
            if (
              resolution.outcome === "accept" &&
              (o.state === "offered" || o.state === "countered")
            ) {
              cpuPickLocksRef.current.delete(o.from_team.toUpperCase());
              return expireOffer(o);
            }
            return o;
          }
          if (resolution.outcome === "accept") {
            cpuPickLocksRef.current.delete(partnerKey);
          }
          return resolution.offer;
        });
      });
      if (pauseAt != null) {
        pauseDraftForTrade(pauseAt);
      }
    },
    [
      applyAcceptedTrade,
      draftOrderActive,
      mockAvailablePool,
      pauseDraftForTrade,
      picks.length,
      prospects,
      teamVarianceById,
      teams,
    ],
  );

  const handleRefreshTradePackage = useCallback(
    (offerId: string) => {
      setTradeOffers((prev) => {
        const offer = prev.find((o) => o.id === offerId);
        if (!offer || !isOfferActionableAtPick(offer, picks.length)) return prev;

        const fromTeam = teams.find(
          (t) => t.abbr.toUpperCase() === offer.from_team.toUpperCase(),
        );
        const slot = draftOrderActive[offer.target_pick_index];
        if (!fromTeam || !slot) return prev;

        const chaseSlug = offer.engine.chasing_player_id;
        const chase =
          chaseSlug != null
            ? mockAvailablePool.find((p) => p.slug === chaseSlug) ?? null
            : null;

        const asked = appendUserLine(
          offer,
          pickRefreshPackageUserLine(tradeRngRef.current),
        );
        const refreshed = refreshCpuOfferPackage(asked, {
          order: draftOrderActive,
          fromPickIndex: moverPickIndexForOffer(offer, draftOrderActive),
          team: fromTeam,
          chase,
          round: slot.round,
          lastCall: picks.length === offer.target_pick_index,
          rng: tradeRngRef.current,
          consensusRankForPlayer: (slug) =>
            prospects.find((p) => p.slug === slug)?.consensusRank,
        });
        if (!refreshed) return prev;

        return prev.map((o) => (o.id === offerId ? refreshed : o));
      });
    },
    [
      draftOrderActive,
      mockAvailablePool,
      picks.length,
      prospects,
      teams,
    ],
  );

  const tradeOfferContext = useCallback((): OfferTriggerContext | null => {
    if (!userTeamForTrades || tradeFrequency === "off") return null;
    const draftClassYear = draftOrder[0]?.draftYear ?? undefined;
    return {
      draftId: "mock",
      draftClassYear,
      frequency: tradeFrequency,
      pickIndex: picks.length,
      order: draftOrderActive,
      teams,
      userTeamAbbr: userTeamForTrades.abbr,
      available: mockAvailablePool,
      rng: tradeRngRef.current,
      lastCall: false,
      teamVarianceForTeam: (teamId) => teamVarianceById.get(teamId),
    };
  }, [
    draftOrder,
    draftOrderActive,
    mockAvailablePool,
    picks.length,
    teamVarianceById,
    teams,
    tradeFrequency,
    userTeamForTrades,
  ]);

  const handleRequestShopPick = useCallback(
    (userPickIdx: number) => {
      if (
        !userTeamForTrades ||
        isUserPickShopBlocked(
          userPickIdx,
          draftOrderActive,
          userTeamForTrades.abbr,
          tradeOffers,
          picks.length,
        )
      ) {
        return;
      }
      pauseDraftForTrade(userPickIdx);
      const ctx = tradeOfferContext();
      if (!ctx) return;
      const cap = maxOffersPerTarget(tradeFrequency);
      setTradeOffers((prev) => {
        const active = prev.filter(
          (o) =>
            o.target_pick_index === userPickIdx &&
            (o.state === "offered" || o.state === "countered"),
        );
        const exclude = new Set(active.map((o) => o.from_team.toUpperCase()));
        const newOnes = generateShopPickOffers(ctx, userPickIdx, {
          excludeFromTeams: exclude,
          excludeMoverTeams: userControlledAbbrs,
          maxNewOffers: Math.max(1, cap - active.length),
        });
        if (newOnes.length === 0) return prev;
        const ids = new Set(prev.map((o) => o.id));
        const merged = [...prev];
        for (const offer of newOnes) {
          if (ids.has(offer.id)) continue;
          if (
            !tradeOfferChaseStillValid(offer, mockAvailablePool, draftOrderActive)
          ) {
            continue;
          }
          const overall =
            draftOrderActive[userPickIdx]?.overall ?? userPickIdx + 1;
          const tagged = prependUserLine(
            offer,
            `I'm listening on pick #${overall} — send your best.`,
          );
          merged.push(tagged);
          const slug = offer.engine.chasing_player_id;
          if (slug) {
            cpuPickLocksRef.current.set(offer.from_team.toUpperCase(), slug);
          }
        }
        return merged.length === prev.length ? prev : merged;
      });
    },
    [
      draftOrderActive,
      mockAvailablePool,
      pauseDraftForTrade,
      picks.length,
      tradeFrequency,
      tradeOfferContext,
      tradeOffers,
      userControlledAbbrs,
      userTeamForTrades,
    ],
  );

  const handleRequestTradeForPick = useCallback(
    (laterPickIdx: number) => {
      const ctx = tradeOfferContext();
      if (!ctx || !userTeamForTrades) return;

      let userPickIdx: number | null = null;
      for (let i = picks.length; i < laterPickIdx; i++) {
        const slot = draftOrderActive[i];
        if (!slot) continue;
        const t = teams.find(
          (x) => x.abbr.toUpperCase() === slot.teamAbbr.toUpperCase(),
        );
        if (t && userTeamIds.has(t.id)) {
          userPickIdx = i;
          break;
        }
      }
      if (userPickIdx == null) return;

      pauseDraftForTrade(userPickIdx);

      const fromAbbr = draftOrderActive[laterPickIdx]?.teamAbbr.toUpperCase();
      setTradeOffers((prev) => {
        if (
          prev.some(
            (o) =>
              (o.state === "offered" || o.state === "countered") &&
              o.from_team.toUpperCase() === fromAbbr &&
              o.target_pick_index === userPickIdx,
          )
        ) {
          return prev;
        }
        const offer = generateUserTradeDownOffer(ctx, userPickIdx, laterPickIdx);
        if (
          !offer ||
          !tradeOfferChaseStillValid(offer, mockAvailablePool, draftOrderActive)
        ) {
          return prev;
        }
        const slug = offer.engine.chasing_player_id;
        if (slug) {
          cpuPickLocksRef.current.set(offer.from_team.toUpperCase(), slug);
        }
        const tagged = prependUserLine(
          offer,
          `Open to moving back — I'd trade #${draftOrderActive[userPickIdx]?.overall ?? userPickIdx + 1} if ${offer.from_team} wants up.`,
        );
        return [...prev, tagged];
      });
    },
    [
      draftOrderActive,
      mockAvailablePool,
      pauseDraftForTrade,
      picks.length,
      tradeOfferContext,
      userTeamForTrades,
    ],
  );

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!started || done || paused || speed === "manual") return;
    if (!onClock || isUserPick) return;
    if (available.length === 0) return;

    const delay = DRAFT_SPEED_MS[speed];

    if (delay == null) {
      return;
    }

    if (delay === 0) {
      timerRef.current = setTimeout(() => {
        if (instantBurstingRef.current) return;
        flushSync(() => {
          setInstantForwarding(true);
          setInstantBursting(true);
        });
      }, 0);
    } else {
      timerRef.current = setTimeout(() => runAiOnce(), delay);
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [
    available.length,
    done,
    isUserPick,
    onClock,
    paused,
    runAiOnce,
    speed,
    started,
    picks.length,
    instantBursting,
  ]);

  useEffect(() => {
    if (!instantBursting || !started) return;
    if (done) {
      setInstantBursting(false);
      setInstantForwarding(false);
      return;
    }
    const order = draftOrderActiveRef.current;
    const clock = teamOnClock(picks.length, teams, order);
    if (clock && userTeamIds.has(clock.id)) {
      setInstantBursting(false);
      requestAnimationFrame(() => setInstantForwarding(false));
      return;
    }

    const frame = requestAnimationFrame(() => {
      runBurstSkipBgTradesRef.current = true;
      runCpuPickChunk(CPU_PICK_CHUNK);
      runBurstSkipBgTradesRef.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [
    CPU_PICK_CHUNK,
    done,
    instantBursting,
    picks.length,
    runCpuPickChunk,
    started,
    teams,
    userTeamIds,
  ]);

  const grade =
    picks
      .filter((p) => userTeamIds.has(p.teamId))
      .reduce((sum, p) => {
        const prospect = prospects.find((x) => x.slug === p.slug);
        return sum + (prospect?.fvProjected ?? 0);
      }, 0) /
    Math.max(1, picks.filter((p) => userTeamIds.has(p.teamId)).length);

  function startDraft(opts: { tradesMode: CpuTradeFrequency }) {
    if (selectedTeamIds.size > 0) {
      setUserTeamIds(new Set(selectedTeamIds));
    }
    const seed = (Math.random() * 0xffffffff) >>> 0;
    setSimSeed(seed);
    let s = seed;
    tradeRngRef.current = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    setTradeFrequency(opts.tradesMode);
    setActiveOrder(draftOrderForRounds(pickSlots, rounds));
    setTradeOffers([]);
    setCompletedTrades([]);
    setInstantForwarding(false);
    setInstantBursting(false);
    cpuPickLocksRef.current = new Map();
    tradePauseAtPickIndexRef.current = null;
    setPicks([]);
    setStarted(true);
    setPaused(false);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    });
  }

  function quickSimAllCpu(opts: { tradesMode: CpuTradeFrequency }) {
    setSelectedTeamIds(new Set());
    setFocusTeamId(null);
    setUserTeamIds(new Set());
    setSpeed("instant");
    const seed = (Math.random() * 0xffffffff) >>> 0;
    setSimSeed(seed);
    let s = seed;
    tradeRngRef.current = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    setTradeFrequency(opts.tradesMode);
    setActiveOrder(draftOrderForRounds(pickSlots, rounds));
    setTradeOffers([]);
    setCompletedTrades([]);
    setInstantForwarding(false);
    setInstantBursting(false);
    cpuPickLocksRef.current = new Map();
    tradePauseAtPickIndexRef.current = null;
    setPicks([]);
    setStarted(true);
    setPaused(false);
  }

  const selectLobbyTeam = (id: string) => {
    setFocusTeamId(id);
    setSelectedTeamIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllLobbyTeams = () => {
    setSelectedTeamIds((prev) => {
      if (prev.size >= teams.length) {
        setFocusTeamId(null);
        return new Set();
      }
      const all = new Set(teams.map((t) => t.id));
      setFocusTeamId(teams[0]?.id ?? null);
      return all;
    });
  };

  const draftYear = draftOrder[0]?.draftYear ?? null;

  const hasUserTeams = userTeamIds.size > 0;

  const handleShareDraft = useCallback(async () => {
    if (shareBusy) return;
    setShareBusy(true);
    try {
      const team = userTeamForTrades;
      const saved = await persistMockDraftForShare({
        picks,
        completedTrades,
        draftClassYear: draftYear,
        userTeamId: team?.id ?? null,
        userTeamAbbr: team?.abbr ?? null,
        grade,
      });
      if (saved?.shareSlug) {
        router.push(`/mock/${saved.shareSlug}`);
      }
    } finally {
      setShareBusy(false);
    }
  }, [
    completedTrades,
    draftYear,
    grade,
    picks,
    router,
    shareBusy,
    userTeamForTrades,
  ]);

  function resetDraft() {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStarted(false);
    setSimSeed(null);
    setActiveOrder([]);
    setTradeOffers([]);
    setCompletedTrades([]);
    setInstantForwarding(false);
    setInstantBursting(false);
    cpuPickLocksRef.current = new Map();
    tradePauseAtPickIndexRef.current = null;
    setPicks([]);
    setPaused(false);
  }

  function restartDraft() {
    if (timerRef.current) clearTimeout(timerRef.current);
    const seed = (Math.random() * 0xffffffff) >>> 0;
    setSimSeed(seed);
    let s = seed;
    tradeRngRef.current = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    setActiveOrder(draftOrderForRounds(pickSlots, rounds));
    setTradeOffers([]);
    setCompletedTrades([]);
    setInstantForwarding(false);
    setInstantBursting(false);
    cpuPickLocksRef.current = new Map();
    tradePauseAtPickIndexRef.current = null;
    setPicks([]);
    setPaused(false);
  }

  if (!orderReady) {
    return (
      <div className="mt-6 max-w-3xl rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-6 text-sm text-[var(--fp-txt-muted)]">
        Current draft pick order is not available yet. Try again in a few minutes after the latest
        standings update, or refresh this page.
      </div>
    );
  }

  if (!started) {
    return (
      <MockDraftLobby
        teams={sortedTeams}
        prospects={prospects}
        draftOrder={draftOrder}
        draftYear={draftYear}
        selectedTeamIds={selectedTeamIds}
        focusTeamId={focusTeamId}
        onSelectTeam={selectLobbyTeam}
        onSelectAllTeams={selectAllLobbyTeams}
        rounds={rounds}
        onRounds={setRounds}
        speed={speed}
        onSpeed={setSpeed}
        onStart={(opts) => startDraft(opts)}
        onQuickSim={quickSimAllCpu}
      />
    );
  }

  return (
    <MockDraftRoom
      teams={teams}
      prospects={prospects}
      picks={picks}
      activeOrder={draftOrderActive}
      baseOrder={baseOrder}
      tradeOffers={tradeOffers}
      completedTrades={completedTrades}
      tradeUserTeam={userTeamForTrades}
      onAcceptTrade={handleAcceptTrade}
      onDeclineTrade={handleDeclineTrade}
      onCounterTrade={handleCounterTrade}
      onProposeTrade={handleProposeTrade}
      onSendProposalToGm={handleSendProposalToGm}
      onRefreshTradePackage={handleRefreshTradePackage}
      onRequestShopPick={handleRequestShopPick}
      onRequestTradeForPick={handleRequestTradeForPick}
      isPickShopBlocked={(pickIndex) =>
        userTeamForTrades != null &&
        isUserPickShopBlocked(
          pickIndex,
          draftOrderActive,
          userTeamForTrades.abbr,
          tradeOffers,
          picks.length,
        )
      }
      tradesEnabled={tradeFrequency !== "off"}
      pickCap={pickCap}
      teamCount={teamCount}
      userTeamIds={userTeamIds}
      done={done}
      isUserPick={isUserPick}
      onClock={onClock}
      available={availableSorted}
      availableSlugs={availableSlugs}
      hasUserTeams={hasUserTeams}
      speed={speed}
      instantForwarding={instantForwarding}
      instantBursting={instantBursting}
      paused={paused}
      grade={grade}
      onMakePick={makePick}
      onSimToUser={runToUserPick}
      onSimOne={runAiOnce}
      onTogglePause={handleTogglePause}
      onRestart={restartDraft}
      onReset={resetDraft}
      draftClassYear={draftYear ?? undefined}
      onShareDraft={hasUserTeams && done ? handleShareDraft : undefined}
      shareDraftBusy={shareBusy}
    />
  );
}