"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DraftOrderPick } from "@/lib/api";
import type { ProspectSummary } from "@/lib/types";
import {
  conferenceFromAbbr,
  DIVISION_ORDER,
  TEAM_DIVISION,
} from "@/lib/nfl-divisions";
import type { DraftSpeed, MockTeam } from "@/lib/mock-draft-engine";
import type { CpuTradeFrequency } from "@/lib/draft-trade-types";
import { MAX_ROUNDS } from "@/lib/mock-draft-engine";
import { conferenceLogoUrl, type NflConference } from "@/lib/nfl-conference-logos";
import { DEF_FORMATION, OFF_FORMATION } from "@/lib/formation-layout";
import styles from "./mock-draft-lobby.module.css";

type Team = MockTeam;

type ViewMode = "conf" | "slot" | "capital";

const VIEW_CYCLE: ViewMode[] = ["conf", "slot", "capital"];

const VIEW_SORT: Record<ViewMode, { short: string; title: string }> = {
  conf: { short: "Div", title: "Conference" },
  slot: { short: "#", title: "Draft order" },
  capital: { short: "Cap", title: "Draft capital" },
};

const SPEED_OPTIONS: { id: DraftSpeed; label: string }[] = [
  { id: "manual", label: "Manual" },
  { id: "slow", label: "Slow" },
  { id: "normal", label: "Normal" },
  { id: "fast", label: "Fast" },
  { id: "instant", label: "Instant" },
];

function needTags(needs: string[], max = 3) {
  const slice = needs.slice(0, max);
  return (
    <div className={styles.needs}>
      {slice.map((n) => (
        <span key={n} className={styles.need}>
          {n}
        </span>
      ))}
      {needs.length > max ? (
        <span className={`${styles.need} ${styles.needMore}`}>+{needs.length - max}</span>
      ) : null}
    </div>
  );
}

function normAbbr(abbr: string): string {
  return abbr === "WSH" ? "WAS" : abbr;
}

function teamForAbbr(teams: Team[], abbr: string): Team | null {
  const key = normAbbr(abbr);
  return teams.find((t) => normAbbr(t.abbr) === key) ?? null;
}

function isTradedPick(p: DraftOrderPick): boolean {
  return Boolean(p.fromTeamAbbr && normAbbr(p.fromTeamAbbr) !== normAbbr(p.teamAbbr));
}

function pickCount(abbr: string, draftOrder: DraftOrderPick[], rounds: number) {
  return teamOwnedPicks(abbr, draftOrder, rounds).length;
}

function teamOwnedPicks(abbr: string, draftOrder: DraftOrderPick[], rounds: number) {
  const key = normAbbr(abbr);
  return draftOrder
    .filter((p) => p.round <= rounds && normAbbr(p.teamAbbr) === key)
    .sort((a, b) => a.overallPick - b.overallPick);
}

function firstOwnedPick(
  abbr: string,
  draftOrder: DraftOrderPick[],
  rounds: number,
): DraftOrderPick | null {
  return teamOwnedPicks(abbr, draftOrder, rounds)[0] ?? null;
}

function firstOverallForTeam(
  abbr: string,
  draftOrder: DraftOrderPick[],
  rounds: number,
): number | null {
  return firstOwnedPick(abbr, draftOrder, rounds)?.overallPick ?? null;
}

function picksGroupedByRound(picks: DraftOrderPick[]): { round: number; picks: DraftOrderPick[] }[] {
  const byRound = new Map<number, DraftOrderPick[]>();
  for (const p of picks) {
    const list = byRound.get(p.round) ?? [];
    list.push(p);
    byRound.set(p.round, list);
  }
  return [...byRound.entries()]
    .sort(([a], [b]) => a - b)
    .map(([round, roundPicks]) => ({ round, picks: roundPicks }));
}

function TradeFooter({
  pick,
  teams,
  variant = "block",
}: {
  pick: DraftOrderPick;
  teams?: Team[];
  /** Inline with stat row (first pick) — smaller logos, no top rule. */
  variant?: "block" | "inline";
}) {
  if (!isTradedPick(pick)) return null;
  const fromAbbr = pick.fromTeamAbbr!;
  const toAbbr = pick.teamAbbr;
  const fromTeam = teams ? teamForAbbr(teams, fromAbbr) : null;
  const toTeam = teams ? teamForAbbr(teams, toAbbr) : null;
  const tileSize = variant === "inline" ? "xs" : "small";
  return (
    <div
      className={`${styles.tcardTrade} ${variant === "inline" ? styles.tcardTradeInline : ""}`}
    >
      {fromTeam ? (
        <TeamMonoTile
          abbr={fromTeam.abbr}
          logoUrl={fromTeam.logoUrl}
          size={tileSize}
        />
      ) : (
        <span className={styles.tcardTradeFrom}>{fromAbbr}</span>
      )}
      <span className={styles.tcardTradeArrow} aria-hidden>
        →
      </span>
      {toTeam ? (
        <TeamMonoTile
          abbr={toTeam.abbr}
          logoUrl={toTeam.logoUrl}
          size={tileSize}
        />
      ) : (
        <span className={styles.tcardTradeTo}>{toAbbr}</span>
      )}
    </div>
  );
}

function topNeedGroups(team: Team, max = 5): string[] {
  return [...team.needs]
    .filter((n) => n.needScore >= 8)
    .sort((a, b) => b.needScore - a.needScore)
    .slice(0, max)
    .map((n) => n.positionGroup);
}

function ConferenceHeader({ conf }: { conf: NflConference }) {
  return (
    <div className={styles.confhd}>
      <Image
        src={conferenceLogoUrl(conf)}
        alt={conf}
        width={60}
        height={16}
        className={styles.confLogo}
        unoptimized
      />
    </div>
  );
}

function TeamMonoTile({
  abbr,
  logoUrl,
  size = "md",
}: {
  abbr: string;
  logoUrl?: string | null;
  size?: "xs" | "small" | "md";
}) {
  const dim = size === "xs" ? 20 : size === "small" ? 34 : 40;
  const sizeClass =
    size === "xs"
      ? styles.monoTileXs
      : size === "small"
        ? styles.monoTileSm
        : "";
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={dim}
        height={dim}
        className={`${styles.monoTile} ${sizeClass}`}
        style={{ objectFit: "contain", padding: size === "xs" ? 2 : 4 }}
        unoptimized
      />
    );
  }
  return (
    <div className={`${styles.monoTile} ${sizeClass}`}>{abbr}</div>
  );
}

export function MockDraftLobby({
  teams,
  prospects,
  draftOrder,
  draftYear,
  selectedTeamIds,
  focusTeamId,
  onSelectTeam,
  onSelectAllTeams,
  rounds,
  onRounds,
  speed,
  onSpeed,
  onStart,
  onQuickSim,
}: {
  teams: Team[];
  prospects: ProspectSummary[];
  draftOrder: DraftOrderPick[];
  draftYear: number | null;
  selectedTeamIds: Set<string>;
  focusTeamId: string | null;
  onSelectTeam: (id: string) => void;
  onSelectAllTeams: () => void;
  rounds: number;
  onRounds: (n: number) => void;
  speed: DraftSpeed;
  onSpeed: (s: DraftSpeed) => void;
  onStart: (opts: { tradesMode: CpuTradeFrequency }) => void;
  onQuickSim: (opts: { tradesMode: CpuTradeFrequency }) => void;
}) {
  const [view, setView] = useState<ViewMode>("conf");

  const cycleView = () => {
    setView((v) => {
      const i = VIEW_CYCLE.indexOf(v);
      return VIEW_CYCLE[(i + 1) % VIEW_CYCLE.length] ?? "conf";
    });
  };
  const [query, setQuery] = useState("");
  const [advOpen, setAdvOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [curSide, setCurSide] = useState<"off" | "def" | "all">("all");
  const [boardMode, setBoardMode] = useState<"FP" | "CON">("FP");
  const [tradesMode, setTradesMode] = useState("real");
  const heroRef = useRef<HTMLDivElement>(null);

  const allTeamsSelected =
    teams.length > 0 && selectedTeamIds.size >= teams.length;
  const selectedCount = selectedTeamIds.size;
  const selected =
    teams.find((t) => t.id === focusTeamId) ??
    teams.find((t) => selectedTeamIds.has(t.id)) ??
    null;

  const enriched = useMemo(
    () =>
      teams.map((t) => ({
        team: t,
        slot: firstOverallForTeam(t.abbr, draftOrder, rounds) ?? t.draftOrderSlot ?? 99,
        picks: pickCount(t.abbr, draftOrder, rounds),
        needs: topNeedGroups(t),
        conf: conferenceFromAbbr(t.abbr),
      })),
    [draftOrder, rounds, teams],
  );

  const picksInDraft = useMemo(
    () =>
      [...draftOrder]
        .filter((p) => p.round <= rounds)
        .sort((a, b) => a.overallPick - b.overallPick),
    [draftOrder, rounds],
  );

  const matchQ = (t: Team) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return t.name.toLowerCase().includes(q) || t.abbr.toLowerCase().includes(q);
  };

  const matchPickQ = (pick: DraftOrderPick) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const owner = teamForAbbr(teams, pick.teamAbbr);
    const from = pick.fromTeamAbbr ? teamForAbbr(teams, pick.fromTeamAbbr) : null;
    const hay = [
      pick.teamAbbr,
      pick.fromTeamAbbr ?? "",
      owner?.name ?? "",
      from?.name ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  };

  const selectedFirstPick = useMemo(
    () => (selected ? firstOwnedPick(selected.abbr, draftOrder, rounds) : null),
    [draftOrder, rounds, selected],
  );

  const selectedFirstOverall = selectedFirstPick?.overallPick ?? null;

  const needSet = useMemo(
    () => new Set(selected?.needs.filter((n) => n.needScore >= 20).map((n) => n.positionGroup) ?? []),
    [selected],
  );

  const selectedCapitalPicks = useMemo(
    () => (selected ? teamOwnedPicks(selected.abbr, draftOrder, rounds) : []),
    [draftOrder, rounds, selected],
  );

  const selectedCapitalByRound = useMemo(
    () => picksGroupedByRound(selectedCapitalPicks),
    [selectedCapitalPicks],
  );

  const tradedPicksForTeam = (abbr: string) =>
    picksInDraft.filter((p) => normAbbr(p.teamAbbr) === normAbbr(abbr) && isTradedPick(p));

  const renderPickCard = (pick: DraftOrderPick) => {
    const owner = teamForAbbr(teams, pick.teamAbbr);
    if (!owner) return null;
    const sel = selectedTeamIds.has(owner.id);
    return (
      <button
        key={`pick-${pick.overallPick}`}
        type="button"
        className={`${styles.tcard} ${sel ? styles.tcardSel : ""}`}
        onClick={() => onSelectTeam(owner.id)}
      >
        <div className={styles.tcardTop}>
          <TeamMonoTile abbr={owner.abbr} logoUrl={owner.logoUrl} size="small" />
          <div className={styles.tcardMeta}>
            <div className={styles.tcardNm}>{owner.name}</div>
            <div className={styles.tcardPk}>
              Round {pick.round} · {pick.round}.{pick.pickInRound}
            </div>
          </div>
          <div className={styles.tcardSlot}>
            #{pick.overallPick}
            <br />
            <small>overall</small>
          </div>
        </div>
        <TradeFooter pick={pick} teams={teams} />
      </button>
    );
  };

  const [tabletLayout, setTabletLayout] = useState(false);
  const [mobileLayout, setMobileLayout] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1100px)");
    const sync = () => setTabletLayout(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const sync = () => {
      setMobileLayout(mq.matches);
      if (!mq.matches) setMobileMenuOpen(false);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!mobileLayout || selectedCount === 0) return;
    const t = window.setTimeout(() => {
      heroRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => window.clearTimeout(t);
  }, [mobileLayout, selectedCount, focusTeamId]);

  /** Logo-only rail only on tablet; desktop always shows full team cards. */
  const teamPickerCompact = selectedCount > 0 && tabletLayout;

  const renderTeamCard = (
    row: (typeof enriched)[0],
    confCompact: boolean,
    showTradeFooters = false,
    iconOnly = false,
  ) => {
    const { team: t, slot, picks, needs } = row;
    const sel = selectedTeamIds.has(t.id);
    const traded = showTradeFooters ? tradedPicksForTeam(t.abbr) : [];

    if (iconOnly) {
      return (
        <button
          key={t.id}
          type="button"
          title={t.name}
          aria-label={t.name}
          className={`${styles.tcard} ${styles.tcardIconOnly} ${sel ? styles.tcardSel : ""}`}
          onClick={() => onSelectTeam(t.id)}
        >
          <TeamMonoTile abbr={t.abbr} logoUrl={t.logoUrl} size="small" />
        </button>
      );
    }

    if (confCompact) {
      return (
        <button
          key={t.id}
          type="button"
          className={`${styles.tcard} ${styles.confcard} ${sel ? styles.tcardSel : ""}`}
          onClick={() => onSelectTeam(t.id)}
        >
          <TeamMonoTile abbr={t.abbr} logoUrl={t.logoUrl} size="small" />
          <div className={styles.confcardLines}>
            <div className={styles.tcardNm}>{t.name.split(" ").slice(-1)[0]}</div>
            <div className={styles.tcardPk}>{picks} picks</div>
          </div>
        </button>
      );
    }
    return (
      <button
        key={t.id}
        type="button"
        className={`${styles.tcard} ${sel ? styles.tcardSel : ""}`}
        onClick={() => onSelectTeam(t.id)}
      >
        <div className={styles.tcardTop}>
          <TeamMonoTile abbr={t.abbr} logoUrl={t.logoUrl} size="small" />
          <div className={styles.tcardMeta}>
            <div className={styles.tcardNm}>{t.name}</div>
            <div className={styles.tcardPk}>{picks} picks</div>
          </div>
          <div className={styles.tcardSlot}>
            #{slot}
            <br />
            <small>overall</small>
          </div>
        </div>
        {traded.length > 0 ? (
          <div className={styles.tcardTradeStack}>
            {traded.slice(0, 4).map((p) => (
              <TradeFooter key={p.overallPick} pick={p} teams={teams} />
            ))}
            {traded.length > 4 ? (
              <div className={styles.tcardTradeMore}>+{traded.length - 4} more traded</div>
            ) : null}
          </div>
        ) : null}
        {needTags(needs)}
      </button>
    );
  };

  const renderGrid = () => {
    const filtered = enriched.filter((r) => matchQ(r.team));
    const searching = query.trim().length > 0;

    if (view === "slot") {
      const picks = picksInDraft.filter((p) => (searching ? matchPickQ(p) : true));
      return <div className={`${styles.divgrid} ${styles.divgridOne}`}>{picks.map(renderPickCard)}</div>;
    }

    if (searching) {
      const list = [...filtered].sort((a, b) =>
        view === "capital" ? b.picks - a.picks || a.slot - b.slot : a.slot - b.slot,
      );
      return (
        <div className={styles.divgrid}>
          {list.map((r) =>
            renderTeamCard(r, false, view === "capital", teamPickerCompact),
          )}
        </div>
      );
    }

    if (view === "conf") {
      const renderConf = (prefix: "AFC" | "NFC") =>
        DIVISION_ORDER.filter((d) => d.startsWith(prefix)).map((div) => {
          const list = filtered
            .filter((r) => TEAM_DIVISION[r.team.abbr] === div)
            .sort((a, b) => a.slot - b.slot);
          if (!list.length) return null;
          return (
            <div key={div} className={styles.divsec}>
              {!teamPickerCompact ? <div className={styles.divhd}>{div}</div> : null}
              <div
                className={`${styles.divgrid} ${teamPickerCompact ? styles.divgridIcons : styles.divgridFour}`}
              >
                {list.map((r) => renderTeamCard(r, !teamPickerCompact, false, teamPickerCompact))}
              </div>
            </div>
          );
        });
      return (
        <div className={`${styles.confwrap} ${teamPickerCompact ? styles.confwrapCompact : ""}`}>
          <div>
            {!teamPickerCompact ? <ConferenceHeader conf="AFC" /> : null}
            {renderConf("AFC")}
          </div>
          <div>
            {!teamPickerCompact ? <ConferenceHeader conf="NFC" /> : null}
            {renderConf("NFC")}
          </div>
        </div>
      );
    }
    const list = [...filtered].sort((a, b) => b.picks - a.picks || a.slot - b.slot);
    return (
      <div className={`${styles.divgrid} ${teamPickerCompact ? styles.divgridIcons : ""}`}>
        {list.map((r) => renderTeamCard(r, false, true, teamPickerCompact))}
      </div>
    );
  };

  const runQuickSim = () => {
    onQuickSim({ tradesMode: tradesMode as CpuTradeFrequency });
    setMobileMenuOpen(false);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.titlerow}>
        <h1>
          {draftYear ?? "2027"} NFL <b>Mock Draft</b>
        </h1>
        <div className={styles.mobileMenuWrap}>
          <button
            type="button"
            className={`${styles.mobileMenuBtn} ${mobileMenuOpen ? styles.mobileMenuBtnOpen : ""}`}
            aria-label="Draft options"
            aria-expanded={mobileMenuOpen}
            aria-haspopup="menu"
            onClick={() => setMobileMenuOpen((o) => !o)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <circle cx="5" cy="12" r="1.75" fill="currentColor" />
              <circle cx="12" cy="12" r="1.75" fill="currentColor" />
              <circle cx="19" cy="12" r="1.75" fill="currentColor" />
            </svg>
          </button>
          {mobileMenuOpen ? (
            <>
              <button
                type="button"
                className={styles.mobileMenuBackdrop}
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
              />
              <div className={styles.mobileMenuPanel} role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.mobileMenuItem}
                  onClick={runQuickSim}
                >
                  Quick-sim (all CPU)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={`${styles.mobileMenuItem} ${advOpen ? styles.mobileMenuItemOn : ""}`}
                  onClick={() => {
                    setAdvOpen((o) => !o);
                    setMobileMenuOpen(false);
                  }}
                >
                  Advanced options
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className={styles.hero} ref={heroRef}>
        <div className={styles.heroMain}>
          <div className={styles.heroSets}>
            <div className={styles.setgrp}>
              <span className={styles.setgrpLabel}>Rounds</span>
              <select
                className={styles.speedSelect}
                value={rounds}
                onChange={(e) => onRounds(Number(e.target.value))}
                aria-label="Rounds"
              >
                {Array.from({ length: MAX_ROUNDS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} round{n === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.setgrp}>
              <span className={styles.setgrpLabel}>Board</span>
              <div className={styles.mini}>
                <button
                  type="button"
                  className={boardMode === "FP" ? styles.miniOn : ""}
                  onClick={() => setBoardMode("FP")}
                >
                  FP Score
                </button>
                <button
                  type="button"
                  className={boardMode === "CON" ? styles.miniOn : ""}
                  onClick={() => setBoardMode("CON")}
                  title="Coming soon"
                >
                  Consensus
                </button>
              </div>
            </div>
            <div className={styles.setgrp}>
              <span className={styles.setgrpLabel}>Pick speed</span>
              <select
                className={styles.speedSelect}
                value={speed}
                onChange={(e) => onSpeed(e.target.value as DraftSpeed)}
                aria-label="Pick speed"
              >
                {SPEED_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.startGrp}>
              <button
                type="button"
                className={styles.start}
                disabled={selectedCount === 0}
                onClick={() =>
                  onStart({ tradesMode: tradesMode as CpuTradeFrequency })
                }
              >
                {selectedCount === 0
                  ? "Select a team to start"
                  : selectedCount === 1
                    ? "Start draft"
                    : `Start draft · ${selectedCount} teams`}
                <span className={styles.startSub}>
                  {selectedCount === 0
                    ? "Pick one or more teams below"
                    : selectedCount > 1
                      ? `You control ${selectedCount} franchises`
                      : `On the clock at #${selectedFirstOverall ?? "—"} overall`}
                </span>
              </button>
            </div>
          </div>
          <div className={styles.heroSide}>
            <button
              type="button"
              className={`${styles.advTog} ${advOpen ? styles.advTogOpen : ""}`}
              onClick={() => setAdvOpen((o) => !o)}
            >
              Advanced options
            </button>
            <button
              type="button"
              className={styles.quickSide}
              onClick={() =>
                onQuickSim({ tradesMode: tradesMode as CpuTradeFrequency })
              }
            >
              Quick-sim (all CPU) →
            </button>
          </div>
        </div>
        <div className={`${styles.advBody} ${advOpen ? styles.advBodyOpen : ""}`}>
          <div className={`${styles.setgrp} ${styles.setgrpTrades}`}>
            <span className={styles.setgrpLabel}>Trades</span>
            <div className={styles.mini}>
              {(["off", "real", "freq"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={tradesMode === v ? styles.miniOn : ""}
                  onClick={() => setTradesMode(v)}
                >
                  {v === "off" ? "Off" : v === "real" ? "Realistic" : "Heavy"}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.setgrp}>
            <span className={styles.setgrpLabel}>Order format</span>
            <div className={styles.mini}>
              <button type="button" className={styles.miniOn}>
                Linear
              </button>
              <button type="button" title="Coming soon">
                Snake
              </button>
            </div>
          </div>
          <div className={styles.setgrp}>
            <span className={styles.setgrpLabel}>GM need-weighting</span>
            <div className={styles.mini}>
              <button type="button">Low</button>
              <button type="button" className={styles.miniOn}>
                Balanced
              </button>
              <button type="button">High</button>
            </div>
          </div>
          <div className={styles.setgrp}>
            <span className={styles.setgrpLabel}>AI trade-downs</span>
            <div className={styles.mini}>
              <button type="button" className={styles.miniOn}>
                On
              </button>
              <button type="button">Off</button>
            </div>
          </div>
        </div>
      </div>

      <div
        className={`${styles.grid} ${selectedCount === 0 ? styles.gridEmpty : ""} ${
          mobileLayout && selectedCount === 0 ? styles.gridEmptyMobile : ""
        }`}
      >
        <div className={styles.rail}>
          {selectedCount === 0 && !mobileLayout ? (
            <div className={styles.outlookPick}>
              <div className={styles.outlookPickArena}>
                <p className={styles.outlookPickEyebrow}>Mock draft</p>
                <p className={styles.outlookPickTitle}>Select a team</p>
                <p className={styles.outlookPickTagline}>Become the GM</p>
                <p className={styles.outlookPickHint}>
                  Pick one or more franchises on the right to preview picks, capital, and
                  needs
                </p>
              </div>
            </div>
          ) : selected ? (
            <div className={styles.card}>
              <div className={styles.sum}>
                <div className={styles.outlookTeamRow}>
                  <TeamMonoTile abbr={selected.abbr} logoUrl={selected.logoUrl} />
                  <div>
                    <div className={styles.outlookTeamName}>{selected.name}</div>
                    <small className={styles.outlookTeamMeta}>
                      {conferenceFromAbbr(selected.abbr)}
                      {selectedCount > 1
                        ? ` · ${selectedCount} teams selected`
                        : " · drafting as GM"}
                    </small>
                  </div>
                </div>
                <div className={styles.stat2}>
                  <div className={styles.stat}>
                    <div className={styles.statL}>First pick</div>
                    <div className={styles.statVRow}>
                      <div className={styles.statV}>
                        #{selectedFirstOverall ?? "—"}
                        <small> overall</small>
                      </div>
                      {selectedFirstPick && isTradedPick(selectedFirstPick) ? (
                        <TradeFooter
                          pick={selectedFirstPick}
                          teams={teams}
                          variant="inline"
                        />
                      ) : null}
                    </div>
                  </div>
                  <div
                    className={`${styles.stat} ${styles.statCapital}`}
                    tabIndex={0}
                    aria-label={`Draft capital, ${selectedCapitalPicks.length} picks`}
                  >
                    <div className={styles.statL}>Draft capital</div>
                    <div className={styles.statV}>
                      {selectedCapitalPicks.length}
                      <small> picks</small>
                    </div>
                    <div className={styles.capitalPopover} role="tooltip">
                      <p className={styles.capitalPopoverHd}>Picks by round</p>
                      <ul className={styles.capitalPopoverList}>
                        {selectedCapitalByRound.map(({ round, picks }) => (
                          <li key={round} className={styles.capitalPopoverRound}>
                            <span className={styles.capitalPopoverR}>Round {round}</span>
                            <ul className={styles.capitalPopoverPicks}>
                              {picks.map((p) => (
                                <li key={p.overallPick} className={styles.capitalPopoverPick}>
                                  <span className={styles.capitalPopoverNum}>#{p.overallPick}</span>
                                  {isTradedPick(p) ? (
                                    <span className={styles.capitalPopoverTrade}>
                                      <TradeFooter pick={p} teams={teams} />
                                    </span>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {selectedCount > 0 && selected ? (
            <div className={`${styles.card} ${styles.rosterChart}`} style={{ marginTop: 14 }}>
              <div className={styles.cardHd}>
                <span className={styles.dot} />
                <h3>Roster needs</h3>
                <div className={styles.seg} style={{ marginLeft: "auto", padding: 2 }}>
                  <button
                    type="button"
                    className={curSide === "all" ? styles.segOn : ""}
                    onClick={() => setCurSide("all")}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    className={curSide === "off" ? styles.segOn : ""}
                    onClick={() => setCurSide("off")}
                  >
                    Offense
                  </button>
                  <button
                    type="button"
                    className={curSide === "def" ? styles.segOn : ""}
                    onClick={() => setCurSide("def")}
                  >
                    Defense
                  </button>
                </div>
              </div>
              <div className={styles.field}>
                <div className={styles.los} style={{ top: "50%" }} />
                {(curSide === "off" || curSide === "all" ? OFF_FORMATION : []).map(
                  (p, i) => {
                    const isNeed = needSet.has(p.need);
                    return (
                      <div
                        key={`off-${p.nm}-${i}`}
                        className={`${styles.pl} ${isNeed ? styles.plNeed : ""}`}
                        style={{ left: `${p.x}%`, top: `${p.y}%` }}
                      >
                        <div className={styles.plPh}>{p.pos}</div>
                      </div>
                    );
                  },
                )}
                {(curSide === "def" || curSide === "all" ? DEF_FORMATION : []).map(
                  (p, i) => {
                    const isNeed = needSet.has(p.need);
                    return (
                      <div
                        key={`def-${p.nm}-${i}`}
                        className={`${styles.pl} ${isNeed ? styles.plNeed : ""}`}
                        style={{ left: `${p.x}%`, top: `${p.y}%` }}
                      >
                        <div className={styles.plPh}>{p.pos}</div>
                      </div>
                    );
                  },
                )}
              </div>
              <div className={styles.dclegend}>
                <span className={styles.ring} />
                dashed = live need
              </div>
            </div>
          ) : null}
        </div>

        <div className={teamPickerCompact ? styles.teamPanelCompact : undefined}>
          <div
            className={`${styles.teamToolbar} ${teamPickerCompact ? styles.teamToolbarCompact : ""}`}
          >
            <div className={styles.kicker}>
              {!teamPickerCompact ? <span className={styles.kickerNum}>1</span> : null}
              <h2>{teamPickerCompact ? "Teams" : "Choose your team"}</h2>
            </div>
            <div className={styles.teamActions}>
              <button
                type="button"
                className={styles.sortBtn}
                onClick={cycleView}
                title={`Sort: ${VIEW_SORT[view].title} (click to change)`}
                aria-label={`Team sort: ${VIEW_SORT[view].title}. Click to change.`}
              >
                <span className={styles.sortIcon} aria-hidden>
                  ⇅
                </span>
                {VIEW_SORT[view].short}
              </button>
              <label className={styles.search}>
                <span className={styles.searchIcon} aria-hidden>
                  ⌕
                </span>
                <span className="sr-only">Search team</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search team"
                />
              </label>
            </div>
          </div>

          <div className={styles.teamSelectorBody}>
            {renderGrid()}
            <div className={styles.teamSelectorFooter}>
              <button
                type="button"
                className={styles.selectAllTeamsBtn}
                onClick={onSelectAllTeams}
                aria-pressed={allTeamsSelected}
              >
                {allTeamsSelected ? "Clear all teams" : "Select all teams"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}