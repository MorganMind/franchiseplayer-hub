"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ProspectSummary } from "@/lib/types";
import {
  DRAFT_SPEED_MS,
  pickDisplayIndex,
  pickNumbersAt,
  type DraftPickSlot,
  type DraftSpeed,
  type MockPick,
  type MockTeam,
} from "@/lib/mock-draft-engine";
import { positionGroupForPick } from "@/lib/mock-draft-positions";
import { prefetchPlayerClient } from "@/lib/api";
import { FpPlayerSilhouette } from "@fp/ui";
import {
  formatPlayerName,
  formatPlayerNameBrief,
} from "@/lib/decode-html-entities";
import { PlayerPreviewModal } from "./player-preview-modal";
import type { TradeOffer, TradePickAsset } from "@/lib/draft-trade-types";
import {
  isOfferActionableAtPick,
  isOfferPendingBeforeUserPick,
} from "@/lib/draft-trade-engine";
import {
  DraftTradeRail,
  DraftTradeSidebar,
  tradeRailCounts,
} from "./draft-trade-sidebar";
import styles from "./mock-draft-room.module.css";

/** D-line: 4 men, `DL_GAP` between neighbors. O-line spans DL_ARM; steps `OL_STEP`; TE one step past RT. */
const DL_GAP = 13;
const DL_ARM = 1.5 * DL_GAP;
const OL_STEP = (2 * DL_ARM) / 4;

const OFF_FORMATION = [
  { pos: "WR", nm: "WR1", x: 8, y: 60, need: "WR" },
  { pos: "WR", nm: "WR3", x: 92, y: 68, need: "WR" },
  { pos: "WR", nm: "WR2", x: 8 + OL_STEP, y: 68, need: "WR" },
  { pos: "LT", nm: "LT", x: 50 - DL_ARM, y: 60, need: "OT" },
  { pos: "LG", nm: "LG", x: 50 - DL_ARM + OL_STEP, y: 60, need: "IOL" },
  { pos: "C", nm: "C", x: 50, y: 60, need: "IOL" },
  { pos: "RG", nm: "RG", x: 50 + DL_ARM - OL_STEP, y: 60, need: "IOL" },
  { pos: "RT", nm: "RT", x: 50 + DL_ARM, y: 60, need: "OT" },
  { pos: "TE", nm: "TE", x: 50 + DL_ARM + OL_STEP, y: 60, need: "TE" },
  { pos: "QB", nm: "QB", x: 50, y: 75, need: "QB" },
  { pos: "RB", nm: "RB", x: 50, y: 89, need: "RB" },
];

const DEF_FORMATION = [
  { pos: "S", nm: "S1", x: 38, y: 7, need: "S" },
  { pos: "S", nm: "S2", x: 62, y: 7, need: "S" },
  { pos: "CB", nm: "CB1", x: 8, y: 40, need: "CB" },
  { pos: "CB", nm: "CB2", x: 92, y: 40, need: "CB" },
  { pos: "LB", nm: "LB1", x: 28, y: 26, need: "LB" },
  { pos: "LB", nm: "MLB", x: 50, y: 22, need: "LB" },
  { pos: "LB", nm: "LB2", x: 72, y: 26, need: "LB" },
  { pos: "EDGE", nm: "EDGE", x: 50 - DL_ARM, y: 41, need: "EDGE" },
  { pos: "DT", nm: "IDL", x: 50 - 0.5 * DL_GAP, y: 41, need: "IDL" },
  { pos: "DT", nm: "NT", x: 50 + 0.5 * DL_GAP, y: 41, need: "IDL" },
  { pos: "EDGE", nm: "EDGE", x: 50 + DL_ARM, y: 41, need: "EDGE" },
];

const BOARD_FILTERS = [
  "All",
  "QB",
  "RB",
  "WR",
  "TE",
  "OL",
  "EDGE",
  "DT",
  "LB",
  "DB",
] as const;

type BoardFilter = (typeof BOARD_FILTERS)[number];

/** Must match `.tl { width }` + `.timeline { gap }` in CSS. */
const TL_CARD_W = 166;
const TL_GAP = 10;
const TL_STEP = TL_CARD_W + TL_GAP;
const TL_WINDOW = 32;

function computeTlWindowStart(centerOverall: number, pickCap: number): number {
  const size = Math.min(TL_WINDOW, Math.max(1, pickCap));
  const before = Math.min(16, size - 1);
  let start = centerOverall - before;
  if (start < 1) start = 1;
  if (start + size - 1 > pickCap) start = Math.max(1, pickCap - size + 1);
  return start;
}

function scrollTimelineToOverall(
  host: HTMLDivElement,
  overall: number,
) {
  const o = Math.max(1, overall);
  const target = (o - 1) * TL_STEP - host.clientWidth / 2 + TL_CARD_W / 2;
  const max = Math.max(0, host.scrollWidth - host.clientWidth);
  host.scrollLeft = Math.min(max, Math.max(0, target));
}

/** After manual timeline browse, resume tracking the live pick. */
const TL_FOLLOW_IDLE_MS = 2200;

const FILTER_GROUP: Partial<Record<BoardFilter, string[]>> = {
  OL: ["OT", "IOL"],
  DT: ["IDL", "DT"],
  DB: ["CB", "S"],
};

function initials(name: string): string {
  return name
    .split(" ")
    .map((w) => w.replace(/[^A-Za-z]/g, "")[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("");
}

function topNeedTags(team: MockTeam, max = 3): string[] {
  return [...team.needs]
    .filter((n) => n.needScore >= 8)
    .sort((a, b) => b.needScore - a.needScore)
    .slice(0, max)
    .map((n) => n.positionGroup);
}

function userNeedTags(team: MockTeam, max = 5): string[] {
  return [...team.needs]
    .filter((n) => n.needScore >= 8)
    .sort((a, b) => b.needScore - a.needScore)
    .slice(0, max)
    .map((n) => n.positionGroup);
}

type FormationSlot = (typeof OFF_FORMATION)[number];
type RosterSide = "off" | "def" | "all";

function fillFormationByPicks(
  set: FormationSlot[],
  userPicks: MockPick[],
  prospectBySlug: Map<string, ProspectSummary>,
): Record<number, ProspectSummary> {
  const filled: Record<number, ProspectSummary> = {};
  const used = new Set<number>();
  for (const pick of userPicks) {
    const pl = prospectBySlug.get(pick.slug);
    if (!pl) continue;
    const grp = positionGroupForPick(pl.position, pl.positionGroup);
    for (let i = 0; i < set.length; i++) {
      if (used.has(i)) continue;
      const need = set[i]!.need;
      if (need === grp || need === pl.position.toUpperCase()) {
        filled[i] = pl;
        used.add(i);
        break;
      }
    }
  }
  return filled;
}

function prospectMatchesFilter(p: ProspectSummary, filter: BoardFilter): boolean {
  if (filter === "All") return true;
  const pos = p.position.trim().toUpperCase();
  const grp = positionGroupForPick(p.position, p.positionGroup);
  const group = FILTER_GROUP[filter];
  if (group) return group.includes(grp) || group.some((g) => pos === g || grp === g);
  return pos === filter || grp === filter;
}

function prospectFillsNeed(p: ProspectSummary, needs: string[]): boolean {
  const grp = positionGroupForPick(p.position, p.positionGroup);
  return needs.includes(grp) || needs.includes(p.position.toUpperCase());
}

function fpScore(p: ProspectSummary): string {
  if (p.fvProjected != null) return p.fvProjected.toFixed(1);
  if (p.consensusRank != null) return (99 - (p.consensusRank - 1) * 0.72).toFixed(1);
  return "—";
}

function MonoLogo({
  abbr,
  logoUrl,
  className,
}: {
  abbr: string;
  logoUrl?: string | null;
  className?: string;
}) {
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={44}
        height={44}
        className={`${styles.monoTile} ${className ?? ""}`}
        unoptimized
      />
    );
  }
  return <div className={`${styles.monoTile} ${className ?? ""}`}>{abbr}</div>;
}

type Props = {
  teams: MockTeam[];
  prospects: ProspectSummary[];
  picks: MockPick[];
  activeOrder: DraftPickSlot[];
  pickCap: number;
  teamCount: number;
  userTeamIds: Set<string>;
  done: boolean;
  isUserPick: boolean;
  onClock: MockTeam | undefined;
  available: ProspectSummary[];
  availableSlugs?: Set<string>;
  hasUserTeams: boolean;
  speed: DraftSpeed;
  paused: boolean;
  grade: number;
  onMakePick: (slug: string) => void;
  onSimToUser: () => void;
  onSimOne: () => void;
  onTogglePause: () => void;
  onReset: () => void;
  tradeOffers?: TradeOffer[];
  tradeUserTeam?: MockTeam | null;
  onAcceptTrade?: (offerId: string) => void;
  onDeclineTrade?: (offerId: string) => void;
  onCounterTrade?: (offerId: string, extraPicks: TradePickAsset[]) => void;
  onRequestShopPick?: (pickIndex: number) => void;
  onRequestTradeForPick?: (targetPickIndex: number) => void;
  tradesEnabled?: boolean;
};

export function MockDraftRoom({
  teams,
  prospects,
  picks,
  activeOrder,
  pickCap,
  teamCount,
  userTeamIds,
  done,
  isUserPick,
  onClock,
  available,
  availableSlugs,
  hasUserTeams,
  speed,
  paused,
  grade,
  onMakePick,
  onSimToUser,
  onSimOne,
  onTogglePause,
  onReset,
  tradeOffers = [],
  tradeUserTeam = null,
  onAcceptTrade,
  onDeclineTrade,
  onCounterTrade,
  onRequestShopPick,
  onRequestTradeForPick,
  tradesEnabled = false,
}: Props) {
  const [side, setSide] = useState<RosterSide>("all");
  const [posFilter, setPosFilter] = useState<BoardFilter>("All");
  const [search, setSearch] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [previewSlug, setPreviewSlug] = useState<string | null>(null);
  const [tradeLabel, setTradeLabel] = useState<string | null>(null);
  const [tradeSidebarOpen, setTradeSidebarOpen] = useState(false);
  const [mobileTrayOpen, setMobileTrayOpen] = useState(false);
  const tradeSidebarManualRef = useRef(false);
  const timelineRef = useRef<HTMLDivElement>(null);
  const tlScrollLockRef = useRef(false);
  const tlFollowLiveRef = useRef(true);
  const tlInteractingRef = useRef(false);
  const tlIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickCapRef = useRef(pickCap);
  const doneRef = useRef(done);
  const [tlWindowStart, setTlWindowStart] = useState(() =>
    computeTlWindowStart(
      done ? pickCap : Math.min(pickCap, picks.length + 1),
      pickCap,
    ),
  );

  const userTeam = useMemo(() => {
    for (const t of teams) {
      if (userTeamIds.has(t.id)) return t;
    }
    return null;
  }, [teams, userTeamIds]);

  const prospectBySlug = useMemo(
    () => new Map(prospects.map((p) => [p.slug, p])),
    [prospects],
  );

  const pickIndex = picks.length;
  const displayIdx = pickDisplayIndex(pickIndex, pickCap, done);
  const currentNums = pickNumbersAt(displayIdx, activeOrder, teamCount);
  const pickNo = done ? currentNums.overall : pickNumbersAt(pickIndex, activeOrder, teamCount).overall;

  const clockTeam = useMemo(() => {
    if (!done) return onClock;
    if (picks.length > 0) {
      const last = picks[picks.length - 1]!;
      return teams.find((t) => t.id === last.teamId) ?? onClock;
    }
    const slot = activeOrder[displayIdx];
    if (!slot) return onClock;
    return teams.find(
      (t) => t.abbr.toUpperCase() === slot.teamAbbr.toUpperCase(),
    );
  }, [activeOrder, displayIdx, done, onClock, picks, teams]);

  const onClockNeeds = useMemo(
    () => (onClock ? topNeedTags(onClock) : []),
    [onClock],
  );

  const showCpuPickTimer =
    !done &&
    !paused &&
    !isUserPick &&
    speed !== "manual" &&
    speed !== "instant";

  const [cpuPickSecondsLeft, setCpuPickSecondsLeft] = useState<number | null>(
    null,
  );

  useEffect(() => {
    if (!showCpuPickTimer) {
      setCpuPickSecondsLeft(null);
      return;
    }
    const ms = DRAFT_SPEED_MS[speed];
    if (ms == null || ms <= 0) {
      setCpuPickSecondsLeft(null);
      return;
    }
    const deadline = Date.now() + ms;
    const tick = () => {
      setCpuPickSecondsLeft(
        Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
      );
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [pickIndex, paused, showCpuPickTimer, speed]);
  const pickNoRef = useRef(pickNo);
  pickNoRef.current = pickNo;
  pickCapRef.current = pickCap;
  doneRef.current = done;

  const userNeeds = useMemo(
    () => (userTeam ? userNeedTags(userTeam) : []),
    [userTeam],
  );

  const nextUserOverall = useMemo(() => {
    if (!hasUserTeams) return null;
    for (let i = pickIndex; i < pickCap; i++) {
      const slot = activeOrder[i];
      const t = slot
        ? teams.find((x) => x.abbr.toUpperCase() === slot.teamAbbr.toUpperCase())
        : undefined;
      if (t && userTeamIds.has(t.id)) return pickNumbersAt(i, activeOrder, teamCount).overall;
    }
    return null;
  }, [activeOrder, hasUserTeams, pickCap, pickIndex, teamCount, teams, userTeamIds]);

  const filteredBoard = useMemo(() => {
    const q = search.trim().toLowerCase();
    return available.filter((p) => {
      if (!prospectMatchesFilter(p, posFilter)) return false;
      if (!q) return true;
      const hay = [p.fullName, p.school ?? "", p.position].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [available, posFilter, search]);

  const selected = selectedSlug ? prospectBySlug.get(selectedSlug) : null;

  const userPicks = useMemo(
    () => picks.filter((p) => userTeamIds.has(p.teamId)),
    [picks, userTeamIds],
  );

  const filledOff = useMemo(
    () => fillFormationByPicks(OFF_FORMATION, userPicks, prospectBySlug),
    [prospectBySlug, userPicks],
  );
  const filledDef = useMemo(
    () => fillFormationByPicks(DEF_FORMATION, userPicks, prospectBySlug),
    [prospectBySlug, userPicks],
  );

  const renderFormationMarkers = (
    formation: FormationSlot[],
    filled: Record<number, ProspectSummary>,
    keyPrefix: string,
  ) =>
    formation.map((p, i) => {
      const rookie = filled[i];
      const need = !rookie && userNeeds.includes(p.need);
      const label = rookie
        ? formatPlayerNameBrief(rookie.fullName)
        : p.nm;
      const po = rookie ? rookie.position : p.pos;
      return (
        <div
          key={`${keyPrefix}-${p.nm}-${i}`}
          className={`${styles.pl} ${need ? styles.plNeed : ""} ${rookie ? styles.plRookie : ""}`}
          style={{ left: `${p.x}%`, top: `${p.y}%` }}
        >
          {rookie ? <span className={styles.tagNew}>PICK</span> : null}
          {rookie ? (
            <FormationSlotPhoto headshotUrl={rookie.headshotUrl} />
          ) : (
            <div className={styles.plPh}>{p.pos}</div>
          )}
          <div className={styles.plPo}>{po}</div>
          <div className={styles.plNm}>{label}</div>
        </div>
      );
    });

  const takenNeedGroups = useMemo(() => {
    return userPicks.map((p) => {
      const pl = prospectBySlug.get(p.slug);
      if (!pl) return "";
      return positionGroupForPick(pl.position, pl.positionGroup);
    });
  }, [prospectBySlug, userPicks]);

  useEffect(() => {
    if (!isUserPick) setSelectedSlug(null);
  }, [isUserPick, pickIndex]);

  const tlWindowSize = Math.min(TL_WINDOW, Math.max(1, pickCap));
  const tlWindowEnd = Math.min(pickCap, tlWindowStart + tlWindowSize - 1);

  const overallToPickIndex = useMemo(() => {
    const m = new Map<number, number>();
    activeOrder.forEach((s, i) => m.set(s.overall, i));
    return m;
  }, [activeOrder]);

  const animateTimelineToOverall = useCallback((overall: number, smooth: boolean) => {
    const host = timelineRef.current;
    if (!host) return;
    tlScrollLockRef.current = true;
    if (smooth) host.style.scrollBehavior = "smooth";
    scrollTimelineToOverall(host, overall);
    window.setTimeout(() => {
      host.style.scrollBehavior = "";
      tlScrollLockRef.current = false;
    }, smooth ? 520 : 0);
  }, []);

  const followLivePick = useCallback((overall: number) => {
    const cap = pickCapRef.current;
    setTlWindowStart(computeTlWindowStart(overall, cap));
  }, []);

  const timelineTrackOverall = pickNo;

  const scheduleTimelineFollowResume = useCallback(() => {
    if (tlIdleTimerRef.current) clearTimeout(tlIdleTimerRef.current);
    tlIdleTimerRef.current = setTimeout(() => {
      tlInteractingRef.current = false;
      tlFollowLiveRef.current = true;
      followLivePick(pickNoRef.current);
    }, TL_FOLLOW_IDLE_MS);
  }, [followLivePick]);

  useEffect(() => {
    if (!tlFollowLiveRef.current || tlInteractingRef.current) return;
    followLivePick(timelineTrackOverall);
  }, [timelineTrackOverall, pickCap, followLivePick]);

  useEffect(() => {
    if (!tlFollowLiveRef.current || tlInteractingRef.current) return;
    const overall = timelineTrackOverall;
    if (overall < tlWindowStart || overall > tlWindowEnd) return;
    const smooth = pickIndex > 0;
    requestAnimationFrame(() => animateTimelineToOverall(overall, smooth));
  }, [
    animateTimelineToOverall,
    pickIndex,
    timelineTrackOverall,
    tlWindowEnd,
    tlWindowStart,
  ]);

  useEffect(() => {
    const host = timelineRef.current;
    if (!host) return;

    const pauseFollow = () => {
      tlInteractingRef.current = true;
      tlFollowLiveRef.current = false;
      if (tlIdleTimerRef.current) clearTimeout(tlIdleTimerRef.current);
    };

    const onScroll = () => {
      if (tlScrollLockRef.current) return;
      if (!tlInteractingRef.current) pauseFollow();
      scheduleTimelineFollowResume();

      const sl = host.scrollLeft;
      const firstOverall = Math.max(1, Math.floor(sl / TL_STEP) + 1);
      const lastOverall = Math.min(
        pickCap,
        Math.ceil((sl + host.clientWidth) / TL_STEP),
      );

      setTlWindowStart((start) => {
        const end = Math.min(pickCap, start + tlWindowSize - 1);
        let next = start;
        if (firstOverall < start + 4 && start > 1) {
          next = computeTlWindowStart(Math.max(1, firstOverall + 8), pickCap);
        } else if (lastOverall > end - 4 && end < pickCap) {
          next = computeTlWindowStart(Math.min(pickCap, lastOverall - 8), pickCap);
        }
        if (next === start) return start;

        tlScrollLockRef.current = true;
        const delta = start - next;
        requestAnimationFrame(() => {
          host.scrollLeft = sl + delta * TL_STEP;
          tlScrollLockRef.current = false;
        });
        return next;
      });
    };

    const onPointerDown = () => pauseFollow();

    const endInteraction = () => scheduleTimelineFollowResume();

    host.addEventListener("scroll", onScroll, { passive: true });
    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointerup", endInteraction);
    host.addEventListener("pointercancel", endInteraction);
    const onWheel = () => {
      pauseFollow();
      scheduleTimelineFollowResume();
    };
    host.addEventListener("wheel", onWheel, { passive: true });

    return () => {
      host.removeEventListener("scroll", onScroll);
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointerup", endInteraction);
      host.removeEventListener("pointercancel", endInteraction);
      host.removeEventListener("wheel", onWheel);
      if (tlIdleTimerRef.current) clearTimeout(tlIdleTimerRef.current);
    };
  }, [pickCap, tlWindowSize, scheduleTimelineFollowResume]);

  const teamAtPickIndex = (index: number): MockTeam | undefined => {
    const slot = activeOrder[index];
    if (!slot) return undefined;
    return teams.find((t) => t.abbr.toUpperCase() === slot.teamAbbr.toUpperCase());
  };

  const pickByOverall = (overall: number) =>
    picks.find((p) => p.overall === overall);

  const findUserPickBefore = (targetIdx: number): number | null => {
    for (let i = picks.length; i < targetIdx; i++) {
      const team = teamAtPickIndex(i);
      if (team != null && userTeamIds.has(team.id)) return i;
    }
    return null;
  };

  const openTradeSidebarManually = useCallback(() => {
    tradeSidebarManualRef.current = true;
    setMobileTrayOpen(false);
    setTradeSidebarOpen(true);
  }, []);

  useEffect(() => {
    if (!mobileTrayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileTrayOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileTrayOpen]);

  const setTradeSidebarOpenFromUI = useCallback((open: boolean) => {
    if (!open) tradeSidebarManualRef.current = false;
    setTradeSidebarOpen(open);
  }, []);

  const openTradeForPick = (mode: "shop" | "acquire", idx: number) => {
    if (mode === "shop") {
      onRequestShopPick?.(idx);
    } else {
      onRequestTradeForPick?.(idx);
    }
    openTradeSidebarManually();
  };

  const valueAtPick = (overall: number, rank: number | null | undefined) => {
    if (rank == null) return null;
    return overall - rank;
  };

  const currentPickIndex = picks.length;
  const tradeCounts = useMemo(
    () => tradeRailCounts(tradeOffers, currentPickIndex),
    [tradeOffers, currentPickIndex],
  );
  const actionableTradeOffers = useMemo(
    () =>
      tradeOffers.filter(
        (o) =>
          (o.state === "offered" || o.state === "countered") &&
          currentPickIndex === o.target_pick_index,
      ),
    [tradeOffers, currentPickIndex],
  );
  const hasActionableTrade = actionableTradeOffers.length > 0;
  const prevActionableCountRef = useRef(0);

  useEffect(() => {
    const n = actionableTradeOffers.length;
    if (n > prevActionableCountRef.current) {
      tradeSidebarManualRef.current = false;
      setTradeSidebarOpen(true);
    }
    prevActionableCountRef.current = n;
  }, [actionableTradeOffers.length]);

  useEffect(() => {
    if (!tradeSidebarOpen || !hasUserTeams || tradeSidebarManualRef.current) return;
    const live = tradeOffers.filter(
      (o) => o.state === "offered" || o.state === "countered",
    );
    if (live.length === 0) {
      setTradeSidebarOpen(false);
      return;
    }
    const hasReady = live.some((o) =>
      isOfferActionableAtPick(o, currentPickIndex),
    );
    const hasPending = live.some((o) =>
      isOfferPendingBeforeUserPick(o, currentPickIndex),
    );
    if (isUserPick && !hasReady && !hasPending) {
      setTradeSidebarOpen(false);
    }
  }, [
    currentPickIndex,
    hasUserTeams,
    isUserPick,
    tradeOffers,
    tradeSidebarOpen,
  ]);

  const handleTrade = () => {
    openTradeSidebarManually();
    if (hasUserTeams && tradesEnabled && isUserPick && !done) {
      onRequestShopPick?.(picks.length);
      return;
    }
    if (!hasActionableTrade) {
      setTradeLabel("No offers yet");
      setTimeout(() => setTradeLabel(null), 1400);
    }
  };

  const draftPlayer = (slug: string) => {
    if (done || (hasUserTeams && !isUserPick)) return;
    onMakePick(slug);
    setSearch("");
    setSelectedSlug(null);
  };

  const draftSelected = () => {
    if (!selectedSlug || !isUserPick) return;
    draftPlayer(selectedSlug);
  };

  const renderAction = () => {
    if (done) {
      return (
        <div className={`${styles.action} ${styles.actionWait}`}>
          <div className={styles.miniL} style={{ color: "var(--fp-gold-bright)" }}>
            Draft complete
          </div>
          <p style={{ color: "var(--fp-txt-muted)", fontSize: 13 }}>
            {hasUserTeams
              ? `You made ${userPicks.length} picks · class avg ${grade.toFixed(1)} FP`
              : "CPU-only sim finished."}
          </p>
        </div>
      );
    }

    if (!hasUserTeams) {
      return (
        <div className={`${styles.action} ${styles.actionWait}`}>
          <div className={styles.aRow} style={{ justifyContent: "center" }}>
            <div>
              <div className={styles.miniL}>{onClock?.name ?? "Team"} on the clock</div>
              <p style={{ fontSize: 13, color: "var(--fp-txt-muted)" }}>
                All teams are CPU-controlled. Picks advance automatically.
              </p>
            </div>
            <button type="button" className={styles.simbtn} onClick={onSimOne}>
              Sim one pick
            </button>
          </div>
        </div>
      );
    }

    if (!isUserPick && onClock) {
      return (
        <div className={`${styles.action} ${styles.actionWait}`}>
          <div className={`${styles.aRow} ${styles.aRowCenter}`}>
            <div>
              <div className={styles.miniL}>{onClock.name} on the clock</div>
              <p style={{ fontSize: 13, color: "var(--fp-txt-muted)" }}>
                Your next pick is{" "}
                <b style={{ color: "var(--fp-gold-pale)" }}>#{nextUserOverall ?? "—"}</b>
                {nextUserOverall != null ? ` — ${nextUserOverall - pickNo} away.` : "."}
              </p>
            </div>
            <button type="button" className={styles.simbtn} onClick={onSimToUser}>
              Sim to my pick →
            </button>
          </div>
        </div>
      );
    }

    if (!selected) {
      return (
        <div className={styles.action}>
          <div className={styles.miniL}>You&apos;re on the clock · pick #{pickNo}</div>
          <p style={{ color: "var(--fp-txt-muted)", fontSize: 13 }}>
            Pick a player from the board — or click a name to preview value here.
          </p>
        </div>
      );
    }

    const val = valueAtPick(pickNo, selected.consensusRank);
    const fit = prospectFillsNeed(selected, userNeeds);
    const vtxt =
      val == null ? "—" : val > 0 ? `+${val} value` : val < 0 ? `${val} reach` : "on value";
    const lastName = selected.fullName.split(" ").slice(-1)[0] ?? selected.fullName;

    return (
      <div className={styles.action}>
        <div className={styles.miniL}>Draft at pick #{pickNo}</div>
        <div className={styles.aRow}>
          <div className={styles.selp}>
            <ProspectPhoto
              headshotUrl={selected.headshotUrl}
              className={styles.actionAvatar}
              imgClassName={styles.actionAvatarImg}
              displayWidth={44}
              displayHeight={44}
            />
            <div className={styles.selpNm}>
              {formatPlayerName(selected.fullName)}
              <small>
                {selected.position}
                {selected.school ? ` · ${selected.school}` : ""}
              </small>
            </div>
          </div>
          <div className={styles.valbar}>
            <span
              className={`${styles.vp} ${val != null && val >= 0 ? styles.vpGood : styles.vpBad}`}
            >
              {vtxt}
            </span>
            <span className={styles.valMeta}>
              {selected.consensusRank != null ? `Big board #${selected.consensusRank}` : "Unranked"}
              {" · "}
              FP {fpScore(selected)}
              {fit ? <span className={styles.np}>NEED</span> : null}
            </span>
          </div>
          <div className={styles.btnrow}>
            <button type="button" className={styles.draftCta} onClick={draftSelected}>
              Draft {lastName}
            </button>
            <button type="button" className={styles.tradeBtn} onClick={handleTrade}>
              {tradeLabel ?? "Trade down"}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const draftControlButtons = (
    <>
      {speed !== "manual" && !done ? (
        <button type="button" className={styles.utilBtn} onClick={onTogglePause}>
          {paused ? "Resume" : "Pause"}
        </button>
      ) : null}
      {!done && !isUserPick ? (
        <button type="button" className={styles.utilBtn} onClick={onSimOne}>
          Sim one
        </button>
      ) : null}
      <button type="button" className={styles.utilBtn} onClick={onReset}>
        Back to lobby
      </button>
    </>
  );

  return (
    <div
      className={`${styles.draftShell} ${
        tradeSidebarOpen && hasUserTeams ? styles.draftShellTradesOpen : ""
      }`}
    >
    <div
      className={`${styles.wrap} ${mobileTrayOpen ? styles.teamTrayOpen : ""}`}
    >
      <div className={styles.status}>
        <div className={`${styles.clock} ${isUserPick && !done ? styles.clockYou : ""}`}>
          <div className={styles.clockHead}>
            {!done ? (
              <div className={styles.clockLbl}>
                <span className={styles.pulse} />
                <span>{isUserPick ? "Your pick" : "On the clock"}</span>
                {showCpuPickTimer && cpuPickSecondsLeft != null ? (
                  <span className={styles.clockTimerInline}>
                    {cpuPickSecondsLeft}s
                  </span>
                ) : null}
              </div>
            ) : (
              <div className={styles.clockLbl}>
                <span>Draft complete</span>
              </div>
            )}
            <div className={styles.clockHeadTrail}>
              {!done && onClock && onClockNeeds.length > 0 ? (
                <div className={styles.clockNeeds}>
                  {onClockNeeds.map((n) => (
                    <span key={n} className={styles.nd}>
                      {n}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className={`${styles.clockUtil} ${styles.clockUtilMobile}`}>
                {draftControlButtons}
              </div>
            </div>
          </div>
          <div className={styles.teamRow}>
            <MonoLogo
              abbr={clockTeam?.abbr ?? "—"}
              logoUrl={clockTeam?.logoUrl}
              className={styles.clockLogo}
            />
            <div className={styles.clockTeamBlock}>
              <div className={styles.clockTeam}>{clockTeam?.name ?? "—"}</div>
              <div className={styles.clockMeta}>
                Pick {pickNo} · Round {currentNums.round}
              </div>
            </div>
          </div>
          <div className={`${styles.clockUtil} ${styles.clockUtilDesktop}`}>
            {draftControlButtons}
          </div>
        </div>
        <div className={styles.timeline} ref={timelineRef}>
          {tlWindowStart > 1 ? (
            <div
              className={styles.timelineSpacer}
              style={{ width: (tlWindowStart - 1) * TL_STEP }}
              aria-hidden
            />
          ) : null}
          {Array.from({ length: tlWindowEnd - tlWindowStart + 1 }, (_, i) => {
            const overall = tlWindowStart + i;
            const idx = overallToPickIndex.get(overall) ?? overall - 1;
            const team = teamAtPickIndex(idx);
            const drafted = pickByOverall(overall);
            const nums = pickNumbersAt(idx, activeOrder, teamCount);
            const isNow = overall === pickNo && !done;
            const isMine = team != null && userTeamIds.has(team.id);
            const isUserTurn = isMine && isNow;
            const isUserNext =
              isMine &&
              !isNow &&
              !drafted &&
              nextUserOverall != null &&
              overall === nextUserOverall;
            const needs = team ? topNeedTags(team) : [];
            const cls = [
              styles.tl,
              drafted ? styles.tlDone : "",
              isNow ? styles.tlNow : "",
              isUserTurn ? styles.tlMine : "",
              isUserNext ? styles.tlMyNext : "",
            ]
              .filter(Boolean)
              .join(" ");

            if (drafted) {
              const pl = prospectBySlug.get(drafted.slug);
              const playerName = formatPlayerName(pl?.fullName ?? drafted.name);
              return (
                <div key={overall} className={cls}>
                  <div className={styles.tlPk}>
                    #{overall} · R{nums.round}
                  </div>
                  <div className={styles.uHead}>
                    <MonoLogo
                      abbr={team?.abbr ?? drafted.teamAbbr}
                      logoUrl={team?.logoUrl}
                      className={styles.tlLogoMd}
                    />
                    <span className={styles.tName}>{team?.name ?? drafted.teamAbbr}</span>
                  </div>
                  <div className={styles.pickPlayer}>
                    <TimelinePickPhoto headshotUrl={pl?.headshotUrl} />
                    <div className={styles.pickMeta}>
                      <div className={styles.pickName}>{playerName}</div>
                      <div className={styles.pickSub}>
                        <span className={styles.pickPos}>
                          {pl?.position ?? "—"}
                        </span>
                        {pl?.school ? (
                          <>
                            <span className={styles.pickDot}>·</span>
                            {pl.school}
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            const lbl = isUserNext ? " · your next pick" : "";
            const showTlClock = isNow && !done;

            const showTradeAway =
              tradesEnabled &&
              hasUserTeams &&
              !done &&
              isMine &&
              idx >= picks.length;
            const userFromIdx = findUserPickBefore(idx);
            const showTradeFor =
              tradesEnabled &&
              hasUserTeams &&
              !done &&
              !isMine &&
              userFromIdx != null &&
              idx > userFromIdx;

            return (
              <div key={overall} className={`${cls} ${styles.tlUpcoming}`}>
                <div className={styles.tlPk}>
                  #{overall} · R{nums.round}
                  {lbl}
                </div>
                <div className={styles.uHead}>
                  <MonoLogo
                    abbr={team?.abbr ?? "—"}
                    logoUrl={team?.logoUrl}
                    className={styles.tlLogoMd}
                  />
                  <span className={styles.tName}>{team?.name ?? "TBD"}</span>
                </div>
                <div className={styles.pickPlayer}>
                  <div
                    className={`${styles.pickPhoto} ${styles.pickPhotoUpcoming}`}
                  >
                    <div className={styles.needRow}>
                      {needs.map((n) => (
                        <span key={n} className={styles.nd}>
                          {n}
                        </span>
                      ))}
                    </div>
                    {showTlClock ? (
                      <div className={styles.tlClockFoot}>
                        <span
                          className={
                            isMine ? styles.tlClockLblYou : styles.tlClockLbl
                          }
                        >
                          {isMine ? "You're up" : "On the clock"}
                        </span>
                        {!isMine && cpuPickSecondsLeft != null ? (
                          <span className={styles.tlClockTimer}>
                            {cpuPickSecondsLeft}s
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div className={styles.pickMeta} aria-hidden />
                </div>
                {showTradeAway || showTradeFor ? (
                  <div className={styles.tlTradeOverlay}>
                    {showTradeAway ? (
                      <button
                        type="button"
                        className={styles.tlTradeBtn}
                        onClick={() => openTradeForPick("shop", idx)}
                      >
                        Trade this pick
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.tlTradeBtn}
                        onClick={() => openTradeForPick("acquire", idx)}
                      >
                        Trade for #{overall}
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
          {tlWindowEnd < pickCap ? (
            <div
              className={styles.timelineSpacer}
              style={{ width: (pickCap - tlWindowEnd) * TL_STEP }}
              aria-hidden
            />
          ) : null}
        </div>
        {hasUserTeams && !tradeSidebarOpen ? (
          <DraftTradeRail
            readyCount={tradeCounts.ready}
            pendingCount={tradeCounts.pending}
            onOpen={openTradeSidebarManually}
          />
        ) : null}
      </div>

      <div className={styles.grid}>
        <div className={styles.team}>
          {hasUserTeams && userTeam ? (
            <>
              <div className={`${styles.card} ${styles.cField}`}>
                <div className={styles.cardHd}>
                  <span className={styles.dot} />
                  <h3>Your roster</h3>
                  <div className={styles.sideSeg}>
                    <button
                      type="button"
                      className={side === "all" ? styles.sideSegOn : ""}
                      onClick={() => setSide("all")}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      className={side === "off" ? styles.sideSegOn : ""}
                      onClick={() => setSide("off")}
                    >
                      Offense
                    </button>
                    <button
                      type="button"
                      className={side === "def" ? styles.sideSegOn : ""}
                      onClick={() => setSide("def")}
                    >
                      Defense
                    </button>
                  </div>
                </div>
                <div className={styles.field}>
                  <div className={styles.los} style={{ top: "50%" }} />
                  {side === "off" || side === "all"
                    ? renderFormationMarkers(OFF_FORMATION, filledOff, "off")
                    : null}
                  {side === "def" || side === "all"
                    ? renderFormationMarkers(DEF_FORMATION, filledDef, "def")
                    : null}
                </div>
                <div className={styles.dcleg}>
                  <span>
                    <span className={styles.dclegR1} />
                    roster need
                  </span>
                  <span>
                    <span className={styles.dclegR2} />
                    your pick
                  </span>
                </div>
              </div>

              <div className={styles.cSide}>
                <div className={`${styles.card} ${styles.cAction}`}>{renderAction()}</div>
                <div className={styles.card}>
                  <div className={styles.cardHd}>
                    <span className={styles.dot} />
                    <h3>Your picks</h3>
                  </div>
                  <div className={styles.picks}>
                    {!userPicks.length ? (
                      <div className={styles.empty}>No picks yet.</div>
                    ) : (
                      userPicks.map((d) => {
                        const pl = prospectBySlug.get(d.slug);
                        const rank = pl?.consensusRank;
                        const val = valueAtPick(d.overall, rank);
                        return (
                          <div key={d.overall} className={styles.pkrow}>
                            <div className={styles.pkRd}>
                              R{d.round} #{d.overall}
                            </div>
                            <div className={styles.pkNm}>
                              {formatPlayerName(pl?.fullName ?? d.name)}{" "}
                              <small>{pl?.position ?? ""}</small>
                            </div>
                            <div
                              className={`${styles.pkVal} ${val != null && val >= 0 ? styles.vpGood : styles.vpBad}`}
                            >
                              {val == null ? "—" : val >= 0 ? `+${val}` : `${val}`}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
                <div className={styles.card}>
                  <div className={styles.cardHd}>
                    <span className={styles.dot} />
                    <h3>Needs</h3>
                  </div>
                  <div className={styles.needsrow}>
                    {userNeeds.map((n) => (
                      <span
                        key={n}
                        className={`${styles.nd2} ${takenNeedGroups.includes(n) ? styles.nd2Filled : ""}`}
                      >
                        {n}
                      </span>
                    ))}
                    {userNeeds.length > 0 &&
                    userNeeds.every((n) => takenNeedGroups.includes(n)) ? (
                      <span
                        style={{
                          fontSize: 11,
                          color: "var(--fp-gold)",
                          alignSelf: "center",
                          marginLeft: 4,
                        }}
                      >
                        all addressed ✓
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className={`${styles.card} ${styles.cActionSpan}`}>{renderAction()}</div>
              <div className={`${styles.card} ${styles.cField}`}>
              <div className={styles.cardHd}>
                <span className={styles.dot} />
                <h3>War room</h3>
              </div>
              <div className={styles.empty} style={{ padding: 24 }}>
                Watching the board — select your team before the draft to see your roster, picks,
                and needs here.
              </div>
            </div>
            </>
          )}
        </div>

        <div
          className={`${styles.card} ${styles.boardCard} ${isUserPick && !done ? styles.boardYourTurn : ""}`}
        >
          <div className={styles.cardHd}>
            <span className={styles.dot} />
            <h3>Available</h3>
            <label className={styles.bsearch}>
              <span className={styles.bsearchIcon} aria-hidden>
                ⌕
              </span>
              <span className="sr-only">Search players</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search"
              />
            </label>
          </div>
          <div className={styles.bfilters}>
            {BOARD_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                className={`${styles.chip} ${posFilter === f ? styles.chipOn : ""}`}
                onClick={() => setPosFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>
          <div className={styles.board}>
            {filteredBoard.length === 0 ? (
              <div className={styles.empty}>No players match.</div>
            ) : (
              filteredBoard.map((p) => {
                const fit = userTeam ? prospectFillsNeed(p, userNeeds) : false;
                const sel = selectedSlug === p.slug;
                return (
                  <BoardRow
                    key={p.slug}
                    p={p}
                    sel={sel}
                    fit={fit}
                    disabled={done || (hasUserTeams && !isUserPick)}
                    onSelect={() => {
                      if (isUserPick && !done) setSelectedSlug(p.slug);
                    }}
                    onView={() => setPreviewSlug(p.slug)}
                    onDraft={() => draftPlayer(p.slug)}
                  />
                );
              })
            )}
          </div>
        </div>
      </div>

      <button
        type="button"
        className={styles.mobileTrayBackdrop}
        aria-label="Close roster tray"
        tabIndex={mobileTrayOpen ? 0 : -1}
        onClick={() => setMobileTrayOpen(false)}
      />

      <div className={styles.mobileTrayDock}>
        <button
          type="button"
          className={styles.mobileTrayBtn}
          aria-expanded={mobileTrayOpen}
          onClick={() => setMobileTrayOpen((open) => !open)}
        >
          {mobileTrayOpen ? "Close" : "Roster · Picks · Needs"}
        </button>
        {hasUserTeams && isUserPick && !done ? (
          <span className={styles.mobileTrayHint}>Your pick</span>
        ) : null}
      </div>

      {previewSlug ? (
        <PlayerPreviewModal
          slug={previewSlug}
          prospect={prospectBySlug.get(previewSlug)}
          consensusRank={prospectBySlug.get(previewSlug)?.consensusRank}
          onClose={() => setPreviewSlug(null)}
        />
      ) : null}
    </div>
      <DraftTradeSidebar
        open={tradeSidebarOpen}
        onOpenChange={setTradeSidebarOpenFromUI}
        visible={hasUserTeams}
        offers={tradeOffers}
        teams={teams}
        userTeam={tradeUserTeam}
        availableSlugs={availableSlugs}
        disabled={done}
        currentPickIndex={currentPickIndex}
        draftOrder={activeOrder}
        onAccept={(id) => onAcceptTrade?.(id)}
        onDecline={(id) => onDeclineTrade?.(id)}
        onCounter={(id, extras) => onCounterTrade?.(id, extras)}
      />
    </div>
  );
}

function usableHeadshotUrl(raw: string | null | undefined): string | null {
  const url = raw?.trim();
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  } catch {
    return null;
  }
  return url;
}

/** Native img so failed URLs reliably fall back; load source at display size (2× for retina). */
function ProspectPhoto({
  headshotUrl,
  className,
  imgClassName,
  displayWidth,
  displayHeight,
}: {
  headshotUrl?: string | null;
  className: string;
  imgClassName: string;
  displayWidth: number;
  displayHeight: number;
}) {
  const url = usableHeadshotUrl(headshotUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    return (
      <FpPlayerSilhouette
        framed={false}
        className={className}
        imgClassName={imgClassName}
      />
    );
  }

  return (
    <div className={className}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        width={displayWidth * 2}
        height={displayHeight * 2}
        className={imgClassName}
        onError={() => setFailed(true)}
        decoding="async"
        loading="lazy"
      />
    </div>
  );
}

function FormationSlotPhoto({ headshotUrl }: { headshotUrl?: string | null }) {
  return (
    <ProspectPhoto
      headshotUrl={headshotUrl}
      className={`${styles.plPh} ${styles.plPhPhoto} ${styles.plPhSilhouette}`}
      imgClassName={styles.plPhImg}
      displayWidth={32}
      displayHeight={32}
    />
  );
}

function TimelinePickPhoto({ headshotUrl }: { headshotUrl?: string | null }) {
  return (
    <ProspectPhoto
      headshotUrl={headshotUrl}
      className={styles.pickPhoto}
      imgClassName={styles.pickPhotoImg}
      displayWidth={142}
      displayHeight={72}
    />
  );
}

function BoardRow({
  p,
  sel,
  fit,
  disabled,
  onSelect,
  onView,
  onDraft,
}: {
  p: ProspectSummary;
  sel: boolean;
  fit: boolean;
  disabled: boolean;
  onSelect: () => void;
  onView: () => void;
  onDraft: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      className={`${styles.prow} ${sel ? styles.prowSel : ""}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onSelect();
      }}
    >
      <div className={styles.prowFp}>
        {p.consensusRank ?? "—"}
        <small>cons</small>
      </div>
      <ProspectPhoto
        headshotUrl={p.headshotUrl}
        className={styles.prowAvatar}
        imgClassName={styles.prowAvatarImg}
        displayWidth={36}
        displayHeight={44}
      />
      <div className={styles.prowWho}>
        <div className={styles.prowNm}>{formatPlayerName(p.fullName)}</div>
        <div className={styles.prowSub}>
          <span className={styles.prowPos}>{p.position}</span>
          {p.school ? ` · ${p.school}` : ""}
        </div>
      </div>
      <div className={styles.prowRt}>
        <div className={styles.prowCon}>
          FP {fpScore(p)}
        </div>
        {fit ? <span className={styles.np}>NEED</span> : null}
      </div>
      <button
        type="button"
        className={styles.prowView}
        aria-label={`View ${formatPlayerName(p.fullName)}`}
        onMouseEnter={() => prefetchPlayerClient(p.slug)}
        onFocus={() => prefetchPlayerClient(p.slug)}
        onClick={(e) => {
          e.stopPropagation();
          onView();
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
          <path
            d="M12 11v5M12 8h.01"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <button
        type="button"
        className={styles.prowDb}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          onDraft();
        }}
      >
        Draft
      </button>
    </div>
  );
}