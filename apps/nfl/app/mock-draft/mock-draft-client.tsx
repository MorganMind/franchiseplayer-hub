"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { createTeamVarianceProfiles } from "@/lib/mock-draft-variance";
import type {
  CpuTradeFrequency,
  TradeAsset,
  TradeOffer,
  TradePickAsset,
} from "@/lib/draft-trade-types";
import {
  acceptOffer,
  applyTradeToDraftOrder,
  declineOffer,
  evaluateUserCounter,
  expireOffer,
  expireOfferChaseUnavailable,
  isOfferActionableAtPick,
  generateCpuMoveUpOffers,
  generateShopPickOffers,
  generateUserTradeDownOffer,
  maxOffersPerTarget,
  moverPickIndexForOffer,
  tradeOfferChaseStillValid,
  type OfferTriggerContext,
} from "@/lib/draft-trade-engine";
import { MockDraftLobby } from "./mock-draft-lobby";
import { MockDraftRoom } from "./mock-draft-room";

type Team = MockTeam;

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
    .map((r) => ({
      overall: r.overallPick,
      round: r.round,
      pickInRound: r.pickInRound,
      teamAbbr: r.teamAbbr,
    }));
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

function sortByConsensus(a: ProspectSummary, b: ProspectSummary): number {
  const ra = a.consensusRank ?? 9_999;
  const rb = b.consensusRank ?? 9_999;
  if (ra !== rb) return ra - rb;
  return a.fullName.localeCompare(b.fullName);
}

export function MockDraftClient({
  prospects,
  teams,
  draftOrder,
  teamDraftBoards: _teamDraftBoards,
  teamBoardsComputedAt: _teamBoardsComputedAt,
}: Props) {
  const sortedTeams = useMemo(
    () =>
      [...teams].sort(
        (a, b) => (a.draftOrderSlot ?? 99) - (b.draftOrderSlot ?? 99),
      ),
    [teams],
  );

  const [userTeamIds, setUserTeamIds] = useState<Set<string>>(() => new Set());
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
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
  const tradeRngRef = useRef<() => number>(() => Math.random());
  /** CPU team abbr → prospect slug promised in an active trade offer. */
  const cpuPickLocksRef = useRef<Map<string, string>>(new Map());

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickSlots = useMemo(() => toPickSlots(draftOrder), [draftOrder]);
  const baseOrder = useMemo(
    () => draftOrderForRounds(pickSlots, rounds),
    [pickSlots, rounds],
  );
  const teamCount = teams.length || 32;
  const draftOrderActive =
    activeOrder.length > 0 ? activeOrder : baseOrder;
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

  const availableSorted = useMemo(
    () => [...available].sort(sortByConsensus),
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
        if (prev.length >= pickCap) return prev;
        const clock = teamOnClock(prev.length, teams, draftOrderActive);
        if (!clock || !slug) return prev;
        const p = prospects.find((x) => x.slug === slug);
        if (!p) return prev;
        const nums = pickNumbersAt(prev.length, draftOrderActive, teamCount);
        cpuPickLocksRef.current.delete(clock.abbr.toUpperCase());
        return [
          ...prev,
          {
            round: nums.round,
            pick: nums.pick,
            overall: nums.overall,
            teamId: clock.id,
            teamAbbr: clock.abbr,
            slug: p.slug,
            name: p.fullName,
          },
        ];
      });
    },
    [draftOrderActive, pickCap, prospects, teamCount, teams],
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
      const pickCtx = pickNumbersAt(pickIndex, draftOrderActive, teamCount);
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
          draftOrder: draftOrderActive,
          teamVariance: teamVarianceById.get(clock.id),
          forcedPickSlug,
        },
      );
    },
    [draftOrderActive, prospectBySlug, teamCount, teamVarianceById, toMockPool],
  );

  const runAiOnce = useCallback(() => {
    if (!onClock || done || available.length === 0) return;
    if (userTeamIds.has(onClock.id)) return;
    const pool = toMockPool(available);
    const choice = aiPickForClock(onClock, pool, picks.length, picks);
    if (choice) makePick(choice.slug);
  }, [
    aiPickForClock,
    available,
    done,
    makePick,
    onClock,
    picks,
    toMockPool,
    userTeamIds,
  ]);

  const runToUserPick = useCallback(() => {
    setPicks((prev) => {
      const next = [...prev];
      const taken = new Set(next.map((x) => x.slug));
      let pool = prospects.filter((p) => !taken.has(p.slug));
      while (next.length < pickCap) {
        const clock = teamOnClock(next.length, teams, draftOrderActive);
        if (!clock) break;
        if (userTeamIds.has(clock.id)) break;
        const nums = pickNumbersAt(next.length, draftOrderActive, teamCount);
        const mockPool = toMockPool(pool);
        const choice = aiPickForClock(clock, mockPool, next.length, next);
        if (!choice) break;
        cpuPickLocksRef.current.delete(clock.abbr.toUpperCase());
        next.push({
          round: nums.round,
          pick: nums.pick,
          overall: nums.overall,
          teamId: clock.id,
          teamAbbr: clock.abbr,
          slug: choice.slug,
          name: choice.fullName,
        });
        taken.add(choice.slug);
        pool = pool.filter((p) => p.slug !== choice.slug);
      }
      return next.length === prev.length ? prev : next;
    });
  }, [
    aiPickForClock,
    draftOrderActive,
    pickCap,
    prospects,
    teamCount,
    teams,
    toMockPool,
    userTeamIds,
  ]);

  const userTeamForTrades = useMemo(() => {
    for (const t of teams) {
      if (userTeamIds.has(t.id)) return t;
    }
    return null;
  }, [teams, userTeamIds]);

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
    if (!started || tradeFrequency === "off" || !userTeamForTrades) return;

    const userAbbr = userTeamForTrades.abbr;
    const pickIndex = picks.length;
    const userNextIdx = draftOrderActive.findIndex(
      (s, i) => i >= pickIndex && s.teamAbbr.toUpperCase() === userAbbr.toUpperCase(),
    );
    if (userNextIdx < 0) return;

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
    userTeamForTrades,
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
        setActiveOrder((orderPrev) => {
          const base = orderPrev.length > 0 ? orderPrev : baseOrder;
          return applyTradeToDraftOrder(base, accepted);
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
        return applyTradeToDraftOrder(base, accepted);
      });
    },
    [baseOrder],
  );

  const handleCounterTrade = useCallback(
    (offerId: string, extraPicks: TradePickAsset[]) => {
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

        const userGives: TradeAsset[] = [...offer.get];
        const userGets: TradeAsset[] = [...offer.give, ...extraPicks];

        const resolution = evaluateUserCounter(offer, userGives, userGets, {
          team: fromTeam,
          chase,
          round: slot.round,
          order: draftOrderActive,
          fromPickIndex: moverPickIndexForOffer(offer, draftOrderActive),
          lastCall: picks.length === offer.target_pick_index,
          consensusRankForPlayer: (slug) =>
            prospects.find((p) => p.slug === slug)?.consensusRank,
        });

        if (resolution.outcome === "accept") {
          applyAcceptedTrade(resolution.offer);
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
    [draftOrderActive, mockAvailablePool, tradeFrequency, tradeOfferContext],
  );

  const handleRequestTradeForPick = useCallback(
    (laterPickIdx: number) => {
      const ctx = tradeOfferContext();
      if (!ctx || !userTeamForTrades) return;

      let userPickIdx: number | null = null;
      for (let i = picks.length; i < laterPickIdx; i++) {
        const slot = draftOrderActive[i];
        if (!slot) continue;
        if (
          slot.teamAbbr.toUpperCase() === userTeamForTrades.abbr.toUpperCase()
        ) {
          userPickIdx = i;
          break;
        }
      }
      if (userPickIdx == null) return;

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
    const step =
      delay === 0
        ? () => runToUserPick()
        : () => runAiOnce();

    if (delay === 0) {
      timerRef.current = setTimeout(step, 0);
    } else if (delay == null) {
      return;
    } else {
      timerRef.current = setTimeout(step, delay);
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
    runToUserPick,
    speed,
    started,
    picks.length,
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
    if (selectedTeamId) {
      setUserTeamIds(new Set([selectedTeamId]));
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
    cpuPickLocksRef.current = new Map();
    setPicks([]);
    setStarted(true);
    setPaused(false);
  }

  function quickSimAllCpu() {
    setSelectedTeamId(null);
    setUserTeamIds(new Set());
    setSpeed("instant");
    setSimSeed((Math.random() * 0xffffffff) >>> 0);
    setTradeFrequency("off");
    setActiveOrder(draftOrderForRounds(pickSlots, rounds));
    setTradeOffers([]);
    cpuPickLocksRef.current = new Map();
    setPicks([]);
    setStarted(true);
    setPaused(false);
  }

  const selectLobbyTeam = (id: string) => {
    setSelectedTeamId((prev) => (prev === id ? null : id));
  };

  const draftYear = draftOrder[0]?.draftYear ?? null;

  const hasUserTeams = userTeamIds.size > 0;

  function resetDraft() {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStarted(false);
    setSimSeed(null);
    setActiveOrder([]);
    setTradeOffers([]);
    cpuPickLocksRef.current = new Map();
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
        selectedTeamId={selectedTeamId}
        onSelectTeam={selectLobbyTeam}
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
      tradeOffers={tradeOffers}
      tradeUserTeam={userTeamForTrades}
      onAcceptTrade={handleAcceptTrade}
      onDeclineTrade={handleDeclineTrade}
      onCounterTrade={handleCounterTrade}
      onRequestShopPick={handleRequestShopPick}
      onRequestTradeForPick={handleRequestTradeForPick}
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
      paused={paused}
      grade={grade}
      onMakePick={makePick}
      onSimToUser={runToUserPick}
      onSimOne={runAiOnce}
      onTogglePause={() => setPaused((p) => !p)}
      onReset={resetDraft}
    />
  );
}