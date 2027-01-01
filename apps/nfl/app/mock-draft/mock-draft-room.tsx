"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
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
import { fetchTeamNflRosterClient } from "@/lib/api-client";
import {
  groupRosterByNeedGroup,
  type TeamNflRosterPayload,
} from "@/lib/team-nfl-roster";
import {
  RosterPositionTooltip,
  type RosterTipAnchor,
} from "./roster-position-tooltip";
import { FpPlayerSilhouette } from "@fp/ui";
import {
  formatPlayerName,
} from "@/lib/decode-html-entities";
import { formatProspectFrameLine } from "@/lib/playerDisplay";
import { PlayerPreviewModal } from "./player-preview-modal";
import { DraftRecapModal } from "./draft-recap-modal";
import { isCompensatoryPickSlot } from "@/lib/draft-pick-meta";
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
import {
  DEF_FORMATION,
  depthChartPickLabel,
  depthChartSlotWideCaption,
  formationSlotCaption,
  OFF_FORMATION,
  type FormationSlot,
} from "@/lib/formation-layout";
import styles from "./mock-draft-room.module.css";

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

/** Desktop defaults; mobile uses measured `.tl` width (see measureTimelineMetrics). */
const TL_CARD_W = 166;
const TL_GAP = 10;
const TL_STEP = TL_CARD_W + TL_GAP;

type TlMetrics = { step: number; cardWidth: number; paddingLeft: number };

function measureTimelineMetrics(host: HTMLDivElement): TlMetrics {
  const card = host.querySelector<HTMLElement>("[data-tl-overall]");
  const paddingLeft = parseFloat(getComputedStyle(host).paddingLeft) || 0;
  if (!card) {
    return { step: TL_STEP, cardWidth: TL_CARD_W, paddingLeft };
  }
  const cardWidth = card.getBoundingClientRect().width;
  const gap =
    parseFloat(getComputedStyle(host).columnGap) ||
    parseFloat(getComputedStyle(host).gap) ||
    TL_GAP;
  return { step: Math.max(1, cardWidth + gap), cardWidth, paddingLeft };
}
const TL_WINDOW = 32;
const TL_WINDOW_NARROW = 9;
const TL_WINDOW_COMPACT = 11;

function computeTlWindowStart(
  centerOverall: number,
  maxOverall: number,
  windowSize = TL_WINDOW,
  /** On narrow screens, keep the live pick nearer the leading edge so the strip advances each pick. */
  leadBias = false,
): number {
  const cap = Math.max(1, maxOverall);
  const size = Math.min(windowSize, cap);
  const before = leadBias
    ? Math.min(2, size - 1)
    : Math.min(Math.floor((size - 1) / 2), size - 1);
  let start = centerOverall - before;
  if (start < 1) start = 1;
  if (start + size - 1 > cap) start = Math.max(1, cap - size + 1);
  return start;
}

function scrollTimelineToOverall(
  host: HTMLDivElement,
  overall: number,
  metrics?: TlMetrics,
) {
  const m = metrics ?? measureTimelineMetrics(host);
  const o = Math.max(1, overall);
  const target =
    m.paddingLeft +
    (o - 1) * m.step -
    host.clientWidth / 2 +
    m.cardWidth / 2;
  const max = Math.max(0, host.scrollWidth - host.clientWidth);
  host.scrollLeft = Math.min(max, Math.max(0, target));
}

/** After manual timeline browse, resume tracking the live pick. */
const TL_FOLLOW_IDLE_MS = 10_000;

function IconPause() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="6" y="5" width="4" height="14" rx="0.75" />
      <rect x="14" y="5" width="4" height="14" rx="0.75" />
    </svg>
  );
}

function IconPlay() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8 5.5v13l11-6.5-11-6.5z" />
    </svg>
  );
}

function IconRestart() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
      <path d="M4 12a8 8 0 0 1 13.3-5.9" strokeLinecap="round" />
      <path d="M17.3 6.1 20 8.2V4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 12a8 8 0 0 1-13.3 5.9" strokeLinecap="round" />
      <path d="M6.7 17.9 4 15.8v4.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconStepForward() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M5 5.5v13l9-6.5-9-6.5zm11 0v13h2.5v-13H16z" />
    </svg>
  );
}

function IconRecap() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" strokeLinecap="round" />
    </svg>
  );
}

function IconBack() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
      <path d="M15 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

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
  plain,
}: {
  abbr: string;
  logoUrl?: string | null;
  className?: string;
  /** No tile border/background — for compact trade marks on timeline cards. */
  plain?: boolean;
}) {
  const tile = plain ? "" : styles.monoTile;
  const cn = [tile, className].filter(Boolean).join(" ");
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={44}
        height={44}
        className={cn}
        unoptimized
      />
    );
  }
  return <div className={cn}>{abbr}</div>;
}

function TimelinePickTradeMark({
  fromAbbr,
  toAbbr,
  teams,
}: {
  fromAbbr: string;
  toAbbr: string;
  teams: MockTeam[];
}) {
  const fromTeam = teams.find(
    (t) => t.abbr.toUpperCase() === fromAbbr.toUpperCase(),
  );
  const toTeam = teams.find(
    (t) => t.abbr.toUpperCase() === toAbbr.toUpperCase(),
  );
  return (
    <div
      className={styles.tlTradeMark}
      title={`Pick traded from ${fromTeam?.name ?? fromAbbr} to ${toTeam?.name ?? toAbbr}`}
      aria-label={`Pick traded from ${fromAbbr} to ${toAbbr}`}
    >
      <MonoLogo
        abbr={fromAbbr}
        logoUrl={fromTeam?.logoUrl}
        className={styles.tlTradeLogo}
        plain
      />
      <svg
        className={styles.tlTradeArrows}
        viewBox="0 0 18 12"
        aria-hidden
      >
        <path
          d="M1 3.5h10M8.5 1.5 11.5 3.5 8.5 5.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M17 8.5H7M9.5 6.5 6.5 8.5 9.5 10.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <MonoLogo
        abbr={toAbbr}
        logoUrl={toTeam?.logoUrl}
        className={styles.tlTradeLogo}
        plain
      />
    </div>
  );
}

type Props = {
  teams: MockTeam[];
  prospects: ProspectSummary[];
  picks: MockPick[];
  activeOrder: DraftPickSlot[];
  /** Initial order before trades — used for pick trade indicators on timeline cards. */
  baseOrder: DraftPickSlot[];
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
  instantForwarding?: boolean;
  instantBursting?: boolean;
  paused: boolean;
  grade: number;
  onMakePick: (slug: string) => void;
  onSimToUser: () => void;
  onSimOne: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onReset: () => void;
  tradeOffers?: TradeOffer[];
  completedTrades?: TradeOffer[];
  tradeUserTeam?: MockTeam | null;
  onAcceptTrade?: (offerId: string) => void;
  onDeclineTrade?: (offerId: string) => void;
  onCounterTrade?: (
    offerId: string,
    payload: import("@/lib/draft-trade-types").TradeCounterProposal,
  ) => void;
  onRefreshTradePackage?: (offerId: string) => void;
  onProposeTrade?: (
    partnerAbbr: string,
    payload: import("@/lib/draft-trade-types").TradeCounterProposal,
  ) => void;
  onSendProposalToGm?: (offerId: string) => void;
  onRequestShopPick?: (pickIndex: number) => void;
  onRequestTradeForPick?: (targetPickIndex: number) => void;
  isPickShopBlocked?: (pickIndex: number) => boolean;
  tradesEnabled?: boolean;
  draftClassYear?: number;
  onShareDraft?: () => void;
  shareDraftBusy?: boolean;
};

export function MockDraftRoom({
  teams,
  prospects,
  picks,
  activeOrder,
  baseOrder,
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
  instantForwarding = false,
  instantBursting = false,
  paused,
  grade,
  onMakePick,
  onSimToUser,
  onSimOne,
  onTogglePause,
  onRestart,
  onReset,
  tradeOffers = [],
  completedTrades = [],
  tradeUserTeam = null,
  onAcceptTrade,
  onDeclineTrade,
  onCounterTrade,
  onRefreshTradePackage,
  onProposeTrade,
  onSendProposalToGm,
  onRequestShopPick,
  onRequestTradeForPick,
  isPickShopBlocked,
  tradesEnabled = false,
  draftClassYear,
  onShareDraft,
  shareDraftBusy = false,
}: Props) {
  const [side, setSide] = useState<RosterSide>("all");
  const [posFilter, setPosFilter] = useState<BoardFilter>("All");
  const [search, setSearch] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [previewSlug, setPreviewSlug] = useState<string | null>(null);
  const [tradeLabel, setTradeLabel] = useState<string | null>(null);
  const [tradeSidebarOpen, setTradeSidebarOpen] = useState(false);
  const [mobileTrayOpen, setMobileTrayOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [tlManualBrowse, setTlManualBrowse] = useState(false);
  const [tlCarouselExpanded, setTlCarouselExpanded] = useState(true);
  const [tlNarrowViewport, setTlNarrowViewport] = useState(false);
  const [tlFrozenCenter, setTlFrozenCenter] = useState<number | null>(null);
  const tradeSidebarManualRef = useRef(false);
  const timelineRef = useRef<HTMLDivElement>(null);
  const tlScrollLockRef = useRef(false);
  const tlStepRef = useRef(TL_STEP);
  const [tlStep, setTlStep] = useState(TL_STEP);
  const tlFollowLiveRef = useRef(true);
  const tlInteractingRef = useRef(false);
  const tlIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickCapRef = useRef(pickCap);
  const doneRef = useRef(done);
  const [tlWindowStart, setTlWindowStart] = useState(() => {
    const maxO =
      pickCap > 0
        ? (activeOrder[pickCap - 1]?.overall ?? pickCap)
        : 1;
    const center = done
      ? maxO
      : Math.min(maxO, picks.length > 0 ? picks[picks.length - 1]!.overall : 1);
    return computeTlWindowStart(center, maxO);
  });

  const multiUserTeams = userTeamIds.size > 1;

  const displayTeam = useMemo(() => {
    if (onClock && userTeamIds.has(onClock.id)) return onClock;
    for (const t of teams) {
      if (userTeamIds.has(t.id)) return t;
    }
    return null;
  }, [onClock, teams, userTeamIds]);

  const prospectBySlug = useMemo(
    () => new Map(prospects.map((p) => [p.slug, p])),
    [prospects],
  );

  const lastSlotOverall = useMemo(() => {
    if (pickCap <= 0) return 1;
    return activeOrder[pickCap - 1]?.overall ?? pickCap;
  }, [activeOrder, pickCap]);

  const pickIndex = picks.length;
  const displayIdx = pickDisplayIndex(pickIndex, pickCap, done);
  const currentNums = pickNumbersAt(displayIdx, activeOrder, teamCount);
  const pickNo = done ? currentNums.overall : pickNumbersAt(pickIndex, activeOrder, teamCount).overall;
  const timelineTrackOverall = pickNo;
  const instantSimBusy = instantForwarding || instantBursting;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1080px)");
    const sync = () => setTlNarrowViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (instantSimBusy) {
      setTlFrozenCenter((prev) => prev ?? pickNo);
      setTlCarouselExpanded(false);
      return;
    }
    setTlFrozenCenter(null);
    const id = window.setTimeout(() => setTlCarouselExpanded(true), 50);
    return () => window.clearTimeout(id);
  }, [instantSimBusy, pickNo]);

  const tlCenterOverall = tlFrozenCenter ?? timelineTrackOverall;
  const tlExpandedWindow = tlNarrowViewport ? TL_WINDOW_NARROW : TL_WINDOW;
  const tlRenderWindow = tlCarouselExpanded ? tlExpandedWindow : TL_WINDOW_COMPACT;
  const tlLeadBias = tlNarrowViewport && !tlManualBrowse && tlCarouselExpanded;
  const effectiveTlStart = tlManualBrowse
    ? tlWindowStart
    : computeTlWindowStart(
        tlCenterOverall,
        lastSlotOverall,
        tlRenderWindow,
        tlLeadBias,
      );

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

  const [cpuPickTimeLeft, setCpuPickTimeLeft] = useState<{
    ratio: number;
    seconds: number;
  } | null>(null);

  useEffect(() => {
    if (!showCpuPickTimer) {
      setCpuPickTimeLeft(null);
      return;
    }
    const ms = DRAFT_SPEED_MS[speed];
    if (ms == null || ms <= 0) {
      setCpuPickTimeLeft(null);
      return;
    }
    const deadline = Date.now() + ms;
    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      setCpuPickTimeLeft({
        ratio: left / ms,
        seconds: Math.max(0, Math.ceil(left / 1000)),
      });
    };
    tick();
    const id = window.setInterval(tick, 50);
    return () => window.clearInterval(id);
  }, [pickIndex, paused, showCpuPickTimer, speed]);
  const pickNoRef = useRef(pickNo);
  pickNoRef.current = pickNo;
  pickCapRef.current = pickCap;
  doneRef.current = done;
  const instantSimBusyRef = useRef(instantSimBusy);
  instantSimBusyRef.current = instantSimBusy;
  const tlCarouselExpandedRef = useRef(tlCarouselExpanded);
  tlCarouselExpandedRef.current = tlCarouselExpanded;

  const userNeeds = useMemo(
    () => (displayTeam ? userNeedTags(displayTeam) : []),
    [displayTeam],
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

  const rosterPicks = useMemo(() => {
    if (!multiUserTeams || !displayTeam) return userPicks;
    return picks.filter((p) => p.teamId === displayTeam.id);
  }, [displayTeam, multiUserTeams, picks, userPicks]);

  const filledOff = useMemo(
    () => fillFormationByPicks(OFF_FORMATION, rosterPicks, prospectBySlug),
    [prospectBySlug, rosterPicks],
  );
  const filledDef = useMemo(
    () => fillFormationByPicks(DEF_FORMATION, rosterPicks, prospectBySlug),
    [prospectBySlug, rosterPicks],
  );

  const [rosterTip, setRosterTip] = useState<RosterTipAnchor | null>(null);
  const [nflRoster, setNflRoster] = useState<TeamNflRosterPayload | null>(null);
  const [nflRosterLoading, setNflRosterLoading] = useState(false);

  useEffect(() => {
    if (!displayTeam?.abbr) {
      setNflRoster(null);
      setNflRosterLoading(false);
      return;
    }
    let cancelled = false;
    setNflRosterLoading(true);
    void fetchTeamNflRosterClient(displayTeam.abbr, {
      draftYear: draftClassYear,
    }).then((data) => {
      if (cancelled) return;
      setNflRoster(data);
      setNflRosterLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [displayTeam?.abbr, draftClassYear]);

  const rosterByGroup = useMemo(
    () => groupRosterByNeedGroup(nflRoster?.players ?? []),
    [nflRoster],
  );

  const showRosterTip = useCallback((need: string, el: HTMLElement) => {
    setRosterTip({ positionGroup: need, rect: el.getBoundingClientRect() });
  }, []);

  const hideRosterTip = useCallback(() => setRosterTip(null), []);

  const openPlayerPreview = useCallback((slug: string) => {
    prefetchPlayerClient(slug);
    setPreviewSlug(slug);
    setMobileTrayOpen(false);
  }, []);

  const renderFormationMarkers = (
    formation: FormationSlot[],
    filled: Record<number, ProspectSummary>,
    keyPrefix: string,
  ) =>
    formation.map((p, i) => {
      const rookie = filled[i];
      const need = !rookie && userNeeds.includes(p.need);
      const safetySlot = p.nm === "FS" || p.nm === "SS";
      const slotLabel = rookie ? formationSlotCaption(p.nm) : null;
      const wideCaption = depthChartSlotWideCaption(p);

      const rosterHover = {
        onMouseEnter: (e: MouseEvent<HTMLDivElement>) =>
          showRosterTip(p.need, e.currentTarget),
        onMouseLeave: hideRosterTip,
      };

      if (!rookie) {
        return (
          <div
            key={`${keyPrefix}-${p.nm}-${i}`}
            className={`${styles.pl} ${styles.plRosterHover} ${need ? styles.plNeed : ""} ${safetySlot ? styles.plSafetyDown : ""}`}
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            {...rosterHover}
          >
            <div className={styles.plBubbleCol}>
              <div className={styles.plPh}>{p.pos}</div>
            </div>
          </div>
        );
      }

      return (
        <div
          key={`${keyPrefix}-${p.nm}-${i}`}
          className={`${styles.pl} ${styles.plRosterHover} ${need ? styles.plNeed : ""} ${styles.plRookie} ${wideCaption ? styles.plWideCaption : ""} ${safetySlot ? styles.plSafetyDown : ""}`}
          style={{ left: `${p.x}%`, top: `${p.y}%` }}
          {...rosterHover}
        >
          <button
            type="button"
            className={styles.plBubbleCol}
            aria-label={`Scout ${formatPlayerName(rookie.fullName)}`}
            onClick={() => openPlayerPreview(rookie.slug)}
          >
            <span className={styles.tagNew}>PICK</span>
            <FormationSlotPhoto headshotUrl={rookie.headshotUrl} />
          </button>
          <div className={styles.plCaptionCol}>
            <div className={styles.plNm}>
              {depthChartPickLabel(p, rookie.fullName)}
            </div>
            {slotLabel ? <div className={styles.plPo}>{slotLabel}</div> : null}
          </div>
        </div>
      );
    });

  const takenNeedGroups = useMemo(() => {
    return rosterPicks.map((p) => {
      const pl = prospectBySlug.get(p.slug);
      if (!pl) return "";
      return positionGroupForPick(pl.position, pl.positionGroup);
    });
  }, [prospectBySlug, rosterPicks]);

  useEffect(() => {
    if (!isUserPick) setSelectedSlug(null);
  }, [isUserPick, pickIndex]);

  const tlWindowSize = Math.min(tlRenderWindow, Math.max(1, lastSlotOverall));
  const tlWindowSizeRef = useRef(tlWindowSize);
  tlWindowSizeRef.current = tlWindowSize;
  const tlUseLiteCards = !tlCarouselExpanded;
  const tlWindowEnd = Math.min(
    lastSlotOverall,
    effectiveTlStart + tlWindowSize - 1,
  );

  useLayoutEffect(() => {
    const host = timelineRef.current;
    if (!host) return;
    const measure = () => {
      const m = measureTimelineMetrics(host);
      if (Math.abs(m.step - tlStepRef.current) > 0.5) {
        tlStepRef.current = m.step;
        setTlStep(m.step);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    return () => ro.disconnect();
  }, [effectiveTlStart, tlWindowEnd, tlCarouselExpanded, pickIndex]);

  useLayoutEffect(() => {
    if (pickIndex !== 0 || done) return;
    const host = timelineRef.current;
    if (!host) return;
    host.scrollLeft = 0;
    host.style.scrollBehavior = "auto";
  }, [done, pickIndex]);

  const overallToPickIndex = useMemo(() => {
    const m = new Map<number, number>();
    activeOrder.forEach((s, i) => m.set(s.overall, i));
    return m;
  }, [activeOrder]);

  const timelineSimActive =
    !done && !paused && speed !== "manual" && !isUserPick && !hasUserTeams;
  const showInstantForwardOverlay =
    instantSimBusy && hasUserTeams && !done && !paused;

  const animateTimelineToOverall = useCallback((overall: number, smooth: boolean) => {
    const host = timelineRef.current;
    if (!host) return;
    tlScrollLockRef.current = true;
    if (smooth) host.style.scrollBehavior = "smooth";
    scrollTimelineToOverall(host, overall);
    const releaseMs = smooth ? 520 : 80;
    window.setTimeout(() => {
      host.style.scrollBehavior = "";
      tlScrollLockRef.current = false;
    }, releaseMs);
  }, []);

  const lastOverallRef = useRef(lastSlotOverall);
  lastOverallRef.current = lastSlotOverall;

  const scheduleTimelineFollowResume = useCallback(() => {
    if (tlIdleTimerRef.current) clearTimeout(tlIdleTimerRef.current);
    tlIdleTimerRef.current = setTimeout(() => {
      tlInteractingRef.current = false;
      tlFollowLiveRef.current = true;
      setTlManualBrowse(false);
    }, TL_FOLLOW_IDLE_MS);
  }, []);

  useEffect(() => {
    if (!done || pickCap < 1) return;
    tlFollowLiveRef.current = true;
    tlInteractingRef.current = false;
    setTlManualBrowse(false);
    const last = lastSlotOverall;
    setTlWindowStart(computeTlWindowStart(last, last));
    const id = requestAnimationFrame(() => animateTimelineToOverall(last, true));
    return () => cancelAnimationFrame(id);
  }, [done, pickCap, lastSlotOverall, animateTimelineToOverall]);

  useLayoutEffect(() => {
    if (instantSimBusy || tlManualBrowse || done) return;
    if (!tlFollowLiveRef.current || tlInteractingRef.current) return;
    const host = timelineRef.current;
    if (!host) return;

    const overall = timelineTrackOverall;
    const smooth =
      !tlNarrowViewport && speed !== "instant" && speed !== "fast" && pickIndex > 0;

    const run = () => {
      tlScrollLockRef.current = true;
      if (smooth) host.style.scrollBehavior = "smooth";
      const metrics = measureTimelineMetrics(host);
      scrollTimelineToOverall(host, overall, metrics);
      const releaseMs = smooth ? 520 : 48;
      window.setTimeout(() => {
        host.style.scrollBehavior = "";
        tlScrollLockRef.current = false;
      }, releaseMs);
    };

    run();
    const retryId = requestAnimationFrame(run);
    return () => cancelAnimationFrame(retryId);
  }, [
    done,
    instantSimBusy,
    isUserPick,
    pickIndex,
    speed,
    tlManualBrowse,
    timelineTrackOverall,
    effectiveTlStart,
    tlCarouselExpanded,
    tlNarrowViewport,
    tlStep,
  ]);

  useEffect(() => {
    const host = timelineRef.current;
    if (!host) return;

    const pauseFollow = () => {
      tlInteractingRef.current = true;
      tlFollowLiveRef.current = false;
      setTlManualBrowse(true);
      if (tlIdleTimerRef.current) clearTimeout(tlIdleTimerRef.current);
    };

    const onScroll = () => {
      if (
        tlScrollLockRef.current ||
        instantSimBusyRef.current ||
        !tlCarouselExpandedRef.current
      ) {
        return;
      }
      if (!tlInteractingRef.current) pauseFollow();
      scheduleTimelineFollowResume();

      const step = tlStepRef.current;
      const pad = parseFloat(getComputedStyle(host).paddingLeft) || 0;
      const sl = host.scrollLeft;
      const inner = Math.max(0, sl - pad);
      const firstOverall = Math.max(1, Math.floor(inner / step) + 1);
      const maxO = lastOverallRef.current;
      const lastOverall = Math.min(
        maxO,
        Math.ceil((inner + host.clientWidth) / step),
      );
      const windowSize = tlWindowSizeRef.current;

      setTlWindowStart((start) => {
        const end = Math.min(maxO, start + windowSize - 1);
        let next = start;
        if (firstOverall < start + 4 && start > 1) {
          next = computeTlWindowStart(Math.max(1, firstOverall + 8), maxO);
        } else if (lastOverall > end - 4 && end < maxO) {
          next = computeTlWindowStart(Math.min(maxO, lastOverall - 8), maxO);
        }
        if (next === start) return start;

        tlScrollLockRef.current = true;
        const delta = start - next;
        requestAnimationFrame(() => {
          host.scrollLeft = sl + delta * step;
          window.setTimeout(() => {
            tlScrollLockRef.current = false;
          }, 80);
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

  const pickAtSlotIndex = (index: number): MockPick | undefined =>
    index >= 0 && index < picks.length ? picks[index] : undefined;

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

  const handleSimToUser = useCallback(() => {
    setMobileTrayOpen(false);
    onSimToUser();
  }, [onSimToUser]);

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
    if (
      hasUserTeams &&
      tradesEnabled &&
      isUserPick &&
      !done &&
      !(isPickShopBlocked?.(picks.length) ?? false)
    ) {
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
          <div className={styles.btnrow} style={{ marginTop: 12 }}>
            <button
              type="button"
              className={styles.draftCta}
              onClick={() => setRecapOpen(true)}
            >
              Draft recap
            </button>
            {onShareDraft ? (
              <button
                type="button"
                className={styles.draftCta}
                disabled={shareDraftBusy}
                onClick={() => void onShareDraft()}
              >
                {shareDraftBusy ? "Saving…" : "Share"}
              </button>
            ) : null}
            <button type="button" className={styles.scoutBtn} onClick={onRestart}>
              Restart
            </button>
          </div>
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
      const noUserPicksLeft = nextUserOverall == null;
      const picksAway =
        nextUserOverall != null ? Math.max(0, nextUserOverall - pickNo) : null;
      return (
        <div className={`${styles.action} ${styles.actionWait}`}>
          <div className={`${styles.aRow} ${styles.aRowCenter}`}>
            <div>
              <p className={styles.nextPickLine}>
                {noUserPicksLeft ? (
                  <>
                    You&apos;re finished in this draft. Fast-forward through the
                    remaining picks to <b>#{lastSlotOverall}</b>.
                  </>
                ) : (
                  <>
                    Your next pick is <b>#{nextUserOverall}</b>
                    {picksAway != null && picksAway > 0
                      ? ` — ${picksAway} pick${picksAway === 1 ? "" : "s"} away.`
                      : " — up next."}
                  </>
                )}
              </p>
            </div>
            <button type="button" className={styles.simbtn} onClick={handleSimToUser}>
              {noUserPicksLeft ? "Sim to end of draft →" : "Sim to my pick →"}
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
            Tap a name on the board to scout them, or select a player here to see
            value before you draft.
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
              <small className={styles.selpMeas}>
                {formatProspectFrameLine(selected)}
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
            <button
              type="button"
              className={styles.scoutBtn}
              onClick={() => openPlayerPreview(selected.slug)}
            >
              <ProspectScoutIcon />
              Scout
            </button>
            <button type="button" className={styles.tradeBtn} onClick={handleTrade}>
              {tradeLabel ?? "Trade down"}
            </button>
            <button type="button" className={styles.draftCta} onClick={draftSelected}>
              Draft {lastName}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const cpuPickTimer =
    showCpuPickTimer && cpuPickTimeLeft != null ? (
      <CpuPickTimerRing
        ratio={cpuPickTimeLeft.ratio}
        seconds={cpuPickTimeLeft.seconds}
      />
    ) : null;

  const draftControlButtons = done ? (
    <>
      <button
        type="button"
        className={`${styles.utilBtn} ${styles.utilBtnPrimary}`}
        onClick={() => setRecapOpen(true)}
        aria-label="Draft recap"
        title="Draft recap"
      >
        <IconRecap />
        <span className={styles.utilBtnLabel}>Draft recap</span>
      </button>
      <button
        type="button"
        className={styles.utilBtn}
        onClick={onRestart}
        aria-label="Restart draft"
        title="Start a new draft with the same teams, rounds, speed, and trade settings"
      >
        <IconRestart />
        <span className={styles.utilBtnLabel}>Restart</span>
      </button>
    </>
  ) : (
    <>
      {speed !== "manual" ? (
        <button
          type="button"
          className={styles.utilBtn}
          onClick={onTogglePause}
          aria-label={paused ? "Resume draft" : "Pause draft"}
          title={paused ? "Resume" : "Pause"}
        >
          {paused ? <IconPlay /> : <IconPause />}
          <span className={styles.utilBtnLabel}>{paused ? "Resume" : "Pause"}</span>
        </button>
      ) : null}
      {!isUserPick ? (
        <button
          type="button"
          className={styles.utilBtn}
          onClick={onSimOne}
          aria-label="Sim one pick"
          title="Sim one pick"
        >
          <IconStepForward />
          <span className={styles.utilBtnLabel}>Sim one</span>
        </button>
      ) : null}
      <button
        type="button"
        className={styles.utilBtn}
        onClick={onRestart}
        aria-label="Restart draft"
        title="Start a new draft with the same teams, rounds, speed, and trade settings"
      >
        <IconRestart />
        <span className={styles.utilBtnLabel}>Restart</span>
      </button>
      {picks.length === 0 ? (
        <button
          type="button"
          className={styles.utilBtn}
          onClick={onReset}
          aria-label="Back to lobby"
          title="Back to lobby"
        >
          <IconBack />
          <span className={styles.utilBtnLabel}>Back to lobby</span>
        </button>
      ) : null}
    </>
  );

  const draftControlsWithTimer = (
    <div className={styles.clockUtilRow}>
      {draftControlButtons}
      {cpuPickTimer}
    </div>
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
      <div
        className={`${styles.status} ${timelineSimActive ? styles.statusCpuSim : ""} ${done ? styles.statusComplete : ""}`}
      >
        <div className={`${styles.clock} ${isUserPick && !done ? styles.clockYou : ""}`}>
          {!done ? (
            <div className={styles.clockLbl}>
              <span className={styles.pulse} />
              <span>{isUserPick ? "Your pick" : "On the clock"}</span>
            </div>
          ) : (
            <div className={styles.clockLbl}>
              <span>Draft complete</span>
            </div>
          )}
          {!done && onClock && onClockNeeds.length > 0 ? (
            <div className={styles.clockNeedsSlot}>
              <div className={styles.clockNeeds}>
                {onClockNeeds.map((n) => (
                  <span key={n} className={styles.nd}>
                    {n}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.clockNeedsSlot} aria-hidden />
          )}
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
          <div className={styles.clockUtilSlot}>
            <div className={styles.clockUtil}>{draftControlsWithTimer}</div>
          </div>
        </div>
        <div
          className={`${styles.timelineWrap} ${showInstantForwardOverlay ? styles.timelineWrapForwarding : ""}`}
        >
          {showInstantForwardOverlay ? (
            <div className={styles.timelineForwardOverlay} aria-live="polite">
              <span className={styles.timelineForwardLabel}>
                Simulating to your pick…
              </span>
            </div>
          ) : null}
        <div
          className={`${styles.timeline} ${timelineSimActive ? styles.timelineCpuSim : ""}`}
          ref={timelineRef}
        >
          {effectiveTlStart > 1 ? (
            <div
              className={styles.timelineSpacer}
              style={{ width: (effectiveTlStart - 1) * tlStep }}
              aria-hidden
            />
          ) : null}
          {Array.from({ length: tlWindowEnd - effectiveTlStart + 1 }, (_, i) => {
            const overall = effectiveTlStart + i;
            const idx = overallToPickIndex.get(overall);
            if (idx === undefined) return null;
            const drafted = pickAtSlotIndex(idx);
            const team = drafted
              ? teams.find((t) => t.id === drafted.teamId) ?? teamAtPickIndex(idx)
              : teamAtPickIndex(idx);
            const nums = pickNumbersAt(idx, activeOrder, teamCount);
            const origAbbr = baseOrder[idx]?.teamAbbr;
            const curAbbr = activeOrder[idx]?.teamAbbr;
            const pickTraded =
              Boolean(origAbbr && curAbbr) &&
              origAbbr!.toUpperCase() !== curAbbr!.toUpperCase();
            const isNow = idx === pickIndex && !done;
            const isMine = team != null && userTeamIds.has(team.id);
            const isUserTurn = isMine && isNow;
            const isUserNext =
              isMine &&
              !isNow &&
              !drafted &&
              nextUserOverall != null &&
              overall === nextUserOverall;
            const needs = team ? topNeedTags(team) : [];
            const isMrIrrelevant = idx === pickCap - 1;
            const isCompPick =
              drafted?.compensatory ??
              activeOrder[idx]?.compensatory ??
              isCompensatoryPickSlot(nums.pick);
            const cls = [
              styles.tl,
              drafted ? styles.tlDone : "",
              isNow ? styles.tlNow : "",
              isUserTurn ? styles.tlMine : "",
              isUserNext ? styles.tlMyNext : "",
              drafted && isMrIrrelevant ? styles.tlMrIrrelevant : "",
            ]
              .filter(Boolean)
              .join(" ");

            if (drafted) {
              const pl = prospectBySlug.get(drafted.slug);
              const playerName = formatPlayerName(pl?.fullName ?? drafted.name);
              if (tlUseLiteCards && !isNow && !isUserNext) {
                return (
                  <div
                    key={overall}
                    className={`${cls} ${styles.tlLite}`}
                    data-tl-overall={overall}
                  >
                    <div className={styles.tlPk}>
                      #{overall} · R{nums.round}
                      {isCompPick ? (
                        <span
                          className={`${styles.compPickBadge} ${styles.tlPkComp}`}
                          title="Compensatory selection"
                        >
                          Comp
                        </span>
                      ) : null}
                    </div>
                    <div className={styles.uHead}>
                      <MonoLogo
                        abbr={team?.abbr ?? drafted.teamAbbr}
                        logoUrl={team?.logoUrl}
                        className={styles.tlLogoSm}
                      />
                      <span className={styles.tName}>{playerName}</span>
                    </div>
                  </div>
                );
              }
              return (
                <div key={overall} className={cls} data-tl-overall={overall}>
                  {pickTraded && origAbbr && curAbbr ? (
                    <TimelinePickTradeMark
                      fromAbbr={origAbbr}
                      toAbbr={curAbbr}
                      teams={teams}
                    />
                  ) : null}
                  <div className={styles.tlPk}>
                    #{overall} · R{nums.round}
                    {isCompPick ? (
                      <span
                        className={`${styles.compPickBadge} ${styles.tlPkComp}`}
                        title="Compensatory selection"
                      >
                        Comp
                      </span>
                    ) : null}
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
                    <div className={styles.pickPhotoWrap}>
                      <TimelinePickPhoto headshotUrl={pl?.headshotUrl} />
                      {isMrIrrelevant ? (
                        <span
                          className={`${styles.mrIrrelevantBadge} ${styles.mrIrrelevantBadgeOnPhoto}`}
                        >
                          Mr. Irrelevant
                        </span>
                      ) : null}
                    </div>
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

            const showTlClock = isNow && !done;
            const shopBlocked = isPickShopBlocked?.(idx) ?? false;

            const showTradeAway =
              tradesEnabled &&
              hasUserTeams &&
              !done &&
              isMine &&
              idx >= picks.length &&
              !shopBlocked;
            const userFromIdx = findUserPickBefore(idx);
            const showTradeFor =
              tradesEnabled &&
              hasUserTeams &&
              !done &&
              !isMine &&
              userFromIdx != null &&
              idx > userFromIdx;

            return (
              <div
                key={overall}
                className={`${cls} ${styles.tlUpcoming}`}
                data-tl-overall={overall}
              >
                {pickTraded && origAbbr && curAbbr ? (
                  <TimelinePickTradeMark
                    fromAbbr={origAbbr}
                    toAbbr={curAbbr}
                    teams={teams}
                  />
                ) : null}
                <div className={styles.tlPk}>
                  #{overall} · R{nums.round}
                  {isCompPick ? (
                    <span
                      className={`${styles.compPickBadge} ${styles.tlPkComp}`}
                      title="Compensatory selection"
                    >
                      Comp
                    </span>
                  ) : null}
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
                        {!isMine && cpuPickTimeLeft != null ? (
                          <CpuPickTimerRing
                            ratio={cpuPickTimeLeft.ratio}
                            seconds={cpuPickTimeLeft.seconds}
                            size={22}
                            className={styles.tlClockRing}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  {isUserNext ? (
                    <div className={styles.tlYourNextFoot}>Your next pick</div>
                  ) : null}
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
          {tlWindowEnd < lastSlotOverall ? (
            <div
              className={styles.timelineSpacer}
              style={{ width: (lastSlotOverall - tlWindowEnd) * tlStep }}
              aria-hidden
            />
          ) : null}
        </div>
        {hasUserTeams && !done && !tradeSidebarOpen ? (
          <div className={styles.tradeFabHost}>
            <DraftTradeRail
              readyCount={tradeCounts.ready}
              pendingCount={tradeCounts.pending}
              onOpen={openTradeSidebarManually}
              slotClassName={styles.tradeFabSlot}
              tabClassName={[
                styles.tradeFabBtn,
                tradeCounts.ready + tradeCounts.pending > 0
                  ? styles.tradeFabBtnLive
                  : "",
              ]
                .filter(Boolean)
                .join(" ")}
            />
          </div>
        ) : null}
        </div>
      </div>

      <div className={styles.grid}>
        <div className={styles.team}>
          {hasUserTeams && displayTeam ? (
            <>
              <div className={`${styles.card} ${styles.cField}`}>
                <div className={styles.cardHd}>
                  <span className={styles.dot} />
                  <h3>
                    Your roster
                    {multiUserTeams ? (
                      <span className={styles.rosterTeamTag}>{displayTeam.abbr}</span>
                    ) : null}
                  </h3>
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
                <RosterPositionTooltip
                  anchor={rosterTip}
                  players={
                    rosterTip
                      ? (rosterByGroup.get(rosterTip.positionGroup) ?? [])
                      : []
                  }
                  teamAbbr={displayTeam.abbr}
                  rosterSeasonYear={nflRoster?.seasonYear}
                  loading={nflRosterLoading}
                />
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
                          <button
                            key={d.overall}
                            type="button"
                            className={styles.pkrow}
                            onClick={() => openPlayerPreview(d.slug)}
                          >
                            <div className={styles.pkRd}>
                              {multiUserTeams ? (
                                <span className={styles.pkTeam}>{d.teamAbbr}</span>
                              ) : null}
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
                          </button>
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
              <CpuDraftResultsPanel
                picks={picks}
                pickCap={pickCap}
                teams={teams}
                prospectBySlug={prospectBySlug}
                done={done}
              />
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
                const fit = displayTeam ? prospectFillsNeed(p, userNeeds) : false;
                const sel = selectedSlug === p.slug;
                return (
                  <BoardRow
                    key={p.slug}
                    p={p}
                    sel={sel}
                    fit={fit}
                    disabled={done || (hasUserTeams && !isUserPick)}
                    onSelect={() => {
                      openPlayerPreview(p.slug);
                      if (isUserPick && !done) setSelectedSlug(p.slug);
                    }}
                    onView={() => openPlayerPreview(p.slug)}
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
    </div>

      {previewSlug ? (
        <PlayerPreviewModal
          slug={previewSlug}
          prospect={prospectBySlug.get(previewSlug)}
          consensusRank={prospectBySlug.get(previewSlug)?.consensusRank}
          onClose={() => setPreviewSlug(null)}
        />
      ) : null}
      <DraftRecapModal
        open={recapOpen}
        onClose={() => setRecapOpen(false)}
        picks={picks}
        baseOrder={baseOrder}
        activeOrder={activeOrder}
        teams={teams}
        prospectBySlug={prospectBySlug}
        tradeOffers={tradeOffers}
        completedTrades={completedTrades}
        draftClassYear={draftClassYear}
        onShare={onShareDraft}
        shareBusy={shareDraftBusy}
      />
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
        onCounter={(id, payload) => onCounterTrade?.(id, payload)}
        onRefreshPackage={(id) => onRefreshTradePackage?.(id)}
        onPropose={onProposeTrade}
        onSendProposalToGm={onSendProposalToGm}
        tradesEnabled={tradesEnabled}
        userTeamIds={userTeamIds}
        draftClassYear={draftClassYear}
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
      displayHeight={100}
    />
  );
}

function CpuDraftResultsPanel({
  picks,
  pickCap,
  teams,
  prospectBySlug,
  done,
}: {
  picks: MockPick[];
  pickCap: number;
  teams: MockTeam[];
  prospectBySlug: Map<string, ProspectSummary>;
  done: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el || picks.length === 0) return;
    el.scrollTop = el.scrollHeight;
  }, [picks.length]);

  return (
    <div className={`${styles.card} ${styles.cpuResultsCard}`}>
      <div className={styles.cardHd}>
        <span className={styles.dot} />
        <h3>Draft results</h3>
        <span className={styles.cpuResultsCount}>
          {picks.length}
          {pickCap > 0 ? ` / ${pickCap}` : ""}
        </span>
      </div>
      <div className={styles.cpuResultsList} ref={listRef}>
        {picks.length === 0 ? (
          <div className={styles.empty}>
            Picks will appear here as the sim runs.
          </div>
        ) : (
          picks.map((pick, idx) => {
            const team =
              teams.find((t) => t.id === pick.teamId) ??
              teams.find(
                (t) => t.abbr.toUpperCase() === pick.teamAbbr.toUpperCase(),
              );
            const pl = prospectBySlug.get(pick.slug);
            const isLast = idx === pickCap - 1 && done;
            return (
              <div
                key={`${pick.overall}-${pick.slug}`}
                className={`${styles.cpuResultRow} ${isLast ? styles.cpuResultRowLast : ""}`}
              >
                <div className={styles.cpuResultPick}>
                  <span className={styles.cpuResultOverall}>#{pick.overall}</span>
                  <span className={styles.cpuResultRound}>
                    R{pick.round}
                    {pick.compensatory ? (
                      <span
                        className={styles.compPickBadge}
                        title="Compensatory selection"
                      >
                        {" "}
                        Comp
                      </span>
                    ) : null}
                  </span>
                </div>
                <MonoLogo
                  abbr={team?.abbr ?? pick.teamAbbr}
                  logoUrl={team?.logoUrl}
                  className={styles.cpuResultLogo}
                />
                <div className={styles.cpuResultMain}>
                  <div className={styles.cpuResultName}>
                    {formatPlayerName(pl?.fullName ?? pick.name)}
                    {isLast ? (
                      <span className={styles.mrIrrelevantBadge}>
                        Mr. Irrelevant
                      </span>
                    ) : null}
                  </div>
                  <div className={styles.cpuResultSub}>
                    {team?.name ?? pick.teamAbbr}
                    {pl?.position ? ` · ${pl.position}` : ""}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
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
          <span className={styles.prowMetaMob}>
            <span className={styles.prowFpMob}>FP {fpScore(p)}</span>
            {fit ? <span className={styles.npMob}>NEED</span> : null}
          </span>
        </div>
      </div>
      <div className={styles.prowActions}>
        <div className={styles.prowRt}>
          <div className={styles.prowCon}>
            FP {fpScore(p)}
          </div>
          {fit ? <span className={styles.np}>NEED</span> : null}
        </div>
        <button
          type="button"
          className={styles.prowView}
          aria-label={`Scout ${formatPlayerName(p.fullName)}`}
          onMouseEnter={() => prefetchPlayerClient(p.slug)}
          onFocus={() => prefetchPlayerClient(p.slug)}
          onClick={(e) => {
            e.stopPropagation();
            onView();
          }}
        >
          <ProspectScoutIcon />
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
    </div>
  );
}

function ProspectScoutIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <rect
        x="9"
        y="3"
        width="6"
        height="4"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M9 12h6M9 16h4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

const CPU_TIMER_RING_STROKE = 3;

function CpuPickTimerRing({
  ratio,
  seconds,
  size = 28,
  className,
}: {
  ratio: number;
  seconds: number;
  size?: number;
  className?: string;
}) {
  const clamped = Math.min(1, Math.max(0, ratio));
  const r = (size - CPU_TIMER_RING_STROKE) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - clamped);
  const c = size / 2;

  return (
    <span
      className={`${styles.clockTimerRing}${className ? ` ${className}` : ""}`}
      role="timer"
      aria-label={`Next pick in ${seconds} seconds`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle
          className={styles.clockTimerRingTrack}
          cx={c}
          cy={c}
          r={r}
        />
        <circle
          className={styles.clockTimerRingFill}
          cx={c}
          cy={c}
          r={r}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${c} ${c})`}
        />
      </svg>
    </span>
  );
}