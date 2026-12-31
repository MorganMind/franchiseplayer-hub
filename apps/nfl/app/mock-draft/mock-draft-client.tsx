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
import { MockDraftLobby } from "./mock-draft-lobby";
import { MockDraftRoom } from "./mock-draft-room";

type Team = MockTeam;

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

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickSlots = useMemo(() => toPickSlots(draftOrder), [draftOrder]);
  const activeOrder = useMemo(
    () => draftOrderForRounds(pickSlots, rounds),
    [pickSlots, rounds],
  );
  const teamCount = teams.length || 32;
  const pickCap =
    activeOrder.length > 0 ? activeOrder.length : rounds * teamCount;
  const orderReady = teams.length >= 2 && activeOrder.length > 0;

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

  const onClock = teamOnClock(picks.length, teams, activeOrder);
  const done =
    started && (picks.length >= pickCap || (picks.length > 0 && available.length === 0));
  const isUserPick = onClock != null && userTeamIds.has(onClock.id);

  const makePick = useCallback(
    (slug: string) => {
      setPicks((prev) => {
        if (prev.length >= pickCap) return prev;
        const clock = teamOnClock(prev.length, teams, activeOrder);
        if (!clock || !slug) return prev;
        const p = prospects.find((x) => x.slug === slug);
        if (!p) return prev;
        const nums = pickNumbersAt(prev.length, activeOrder, teamCount);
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
    [activeOrder, pickCap, prospects, teamCount, teams],
  );

  const runAiOnce = useCallback(() => {
    if (!onClock || done || available.length === 0) return;
    if (userTeamIds.has(onClock.id)) return;
    const pickCtx = pickNumbersAt(picks.length, activeOrder, teamCount);
    const choice = bestAiPick(
      onClock,
      available.map((p) => ({
        slug: p.slug,
        fullName: p.fullName,
        position: p.position,
        positionGroup: p.positionGroup,
        consensusRank: p.consensusRank,
        fvProjected: p.fvProjected,
      })),
      {
        round: pickCtx.round,
        overall: pickCtx.overall,
        pickIndex: picks.length,
        teamAbbr: onClock.abbr,
      },
      {
        draftedByGroup: draftedByGroupForTeam(onClock.id, picks, prospectBySlug),
        availablePool: available.map((p) => ({
          slug: p.slug,
          fullName: p.fullName,
          position: p.position,
          positionGroup: p.positionGroup,
          consensusRank: p.consensusRank,
          fvProjected: p.fvProjected,
        })),
        draftOrder: activeOrder,
        teamVariance: onClock ? teamVarianceById.get(onClock.id) : undefined,
      },
    );
    if (choice) makePick(choice.slug);
  }, [
    activeOrder,
    available,
    done,
    makePick,
    onClock,
    picks,
    prospectBySlug,
    teamCount,
    teamVarianceById,
    userTeamIds,
  ]);

  const runToUserPick = useCallback(() => {
    setPicks((prev) => {
      const next = [...prev];
      const taken = new Set(next.map((x) => x.slug));
      let pool = prospects.filter((p) => !taken.has(p.slug));
      while (next.length < pickCap) {
        const clock = teamOnClock(next.length, teams, activeOrder);
        if (!clock) break;
        if (userTeamIds.has(clock.id)) break;
        const nums = pickNumbersAt(next.length, activeOrder, teamCount);
        const choice = bestAiPick(
          clock,
          pool.map((p) => ({
            slug: p.slug,
            fullName: p.fullName,
            position: p.position,
            positionGroup: p.positionGroup,
            consensusRank: p.consensusRank,
            fvProjected: p.fvProjected,
          })),
          {
            round: nums.round,
            overall: nums.overall,
            pickIndex: next.length,
            teamAbbr: clock.abbr,
          },
          {
            draftedByGroup: draftedByGroupForTeam(clock.id, next, prospectBySlug),
            availablePool: pool.map((p) => ({
              slug: p.slug,
              fullName: p.fullName,
              position: p.position,
              positionGroup: p.positionGroup,
              consensusRank: p.consensusRank,
              fvProjected: p.fvProjected,
            })),
            draftOrder: activeOrder,
            teamVariance: teamVarianceById.get(clock.id),
          },
        );
        if (!choice) break;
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
    activeOrder,
    pickCap,
    prospectBySlug,
    prospects,
    teamCount,
    teamVarianceById,
    teams,
    userTeamIds,
  ]);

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

  function startDraft() {
    if (selectedTeamId) {
      setUserTeamIds(new Set([selectedTeamId]));
    }
    setSimSeed((Math.random() * 0xffffffff) >>> 0);
    setPicks([]);
    setStarted(true);
    setPaused(false);
  }

  function quickSimAllCpu() {
    setSelectedTeamId(null);
    setUserTeamIds(new Set());
    setSpeed("instant");
    setSimSeed((Math.random() * 0xffffffff) >>> 0);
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
        onStart={startDraft}
        onQuickSim={quickSimAllCpu}
      />
    );
  }

  return (
    <MockDraftRoom
      teams={teams}
      prospects={prospects}
      picks={picks}
      activeOrder={activeOrder}
      pickCap={pickCap}
      teamCount={teamCount}
      userTeamIds={userTeamIds}
      done={done}
      isUserPick={isUserPick}
      onClock={onClock}
      available={availableSorted}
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