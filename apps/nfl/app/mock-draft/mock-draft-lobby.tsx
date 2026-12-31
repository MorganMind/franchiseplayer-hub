"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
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
import { formatPlayerName } from "@/lib/decode-html-entities";
import { positionGroupForPick } from "@/lib/mock-draft-positions";
import { conferenceLogoUrl, type NflConference } from "@/lib/nfl-conference-logos";
import styles from "./mock-draft-lobby.module.css";

type Team = MockTeam;

type ViewMode = "conf" | "slot" | "capital";

const VIEW_CYCLE: ViewMode[] = ["conf", "slot", "capital"];

const VIEW_SORT: Record<ViewMode, { short: string; title: string }> = {
  conf: { short: "Div", title: "Conference" },
  slot: { short: "#", title: "Draft order" },
  capital: { short: "Cap", title: "Draft capital" },
};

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

function TradeFooter({ pick }: { pick: DraftOrderPick }) {
  if (!isTradedPick(pick)) return null;
  const from = pick.fromTeamAbbr!;
  const to = pick.teamAbbr;
  return (
    <div className={styles.tcardTrade}>
      <span className={styles.tcardTradeFrom}>{from}</span>
      <span className={styles.tcardTradeArrow} aria-hidden>
        →
      </span>
      <span className={styles.tcardTradeTo}>{to}</span>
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
  small,
}: {
  abbr: string;
  logoUrl?: string | null;
  small?: boolean;
}) {
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={small ? 34 : 40}
        height={small ? 34 : 40}
        className={`${styles.monoTile} ${small ? styles.monoTileSm : ""}`}
        style={{ objectFit: "contain", padding: 4 }}
        unoptimized
      />
    );
  }
  return (
    <div className={`${styles.monoTile} ${small ? styles.monoTileSm : ""}`}>{abbr}</div>
  );
}

export function MockDraftLobby({
  teams,
  prospects,
  draftOrder,
  draftYear,
  selectedTeamId,
  onSelectTeam,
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
  selectedTeamId: string | null;
  onSelectTeam: (id: string) => void;
  rounds: number;
  onRounds: (n: number) => void;
  speed: DraftSpeed;
  onSpeed: (s: DraftSpeed) => void;
  onStart: (opts: { tradesMode: CpuTradeFrequency }) => void;
  onQuickSim: () => void;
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
  const [curSide, setCurSide] = useState<"off" | "def" | "all">("all");
  const [boardMode, setBoardMode] = useState<"FP" | "CON">("FP");
  const [tradesMode, setTradesMode] = useState("real");

  const selected = teams.find((t) => t.id === selectedTeamId) ?? null;

  const enriched = useMemo(
    () =>
      teams.map((t) => ({
        team: t,
        slot: t.draftOrderSlot ?? 99,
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

  const leaderAtPick = useMemo(() => {
    if (!selected?.draftOrderSlot) return null;
    const slot = selected.draftOrderSlot;
    const sorted = [...prospects].sort(
      (a, b) => (a.consensusRank ?? 9_999) - (b.consensusRank ?? 9_999),
    );
    return sorted.find((p) => (p.consensusRank ?? 9_999) >= slot - 2) ?? sorted[0] ?? null;
  }, [prospects, selected]);

  const needSet = useMemo(
    () => new Set(selected?.needs.filter((n) => n.needScore >= 20).map((n) => n.positionGroup) ?? []),
    [selected],
  );

  const leaderGroup = leaderAtPick
    ? positionGroupForPick(leaderAtPick.position, leaderAtPick.positionGroup)
    : null;
  const needHit = leaderGroup != null && needSet.has(leaderGroup);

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
    const sel = selectedTeamId === owner.id;
    return (
      <button
        key={`pick-${pick.overallPick}`}
        type="button"
        className={`${styles.tcard} ${sel ? styles.tcardSel : ""}`}
        onClick={() => onSelectTeam(owner.id)}
      >
        <div className={styles.tcardTop}>
          <TeamMonoTile abbr={owner.abbr} logoUrl={owner.logoUrl} small />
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
        <TradeFooter pick={pick} />
      </button>
    );
  };

  const renderTeamCard = (
    row: (typeof enriched)[0],
    confCompact: boolean,
    showTradeFooters = false,
  ) => {
    const { team: t, slot, picks, needs } = row;
    const sel = selectedTeamId === t.id;
    const traded = showTradeFooters ? tradedPicksForTeam(t.abbr) : [];
    if (confCompact) {
      return (
        <button
          key={t.id}
          type="button"
          className={`${styles.tcard} ${styles.confcard} ${sel ? styles.tcardSel : ""}`}
          onClick={() => onSelectTeam(t.id)}
        >
          <TeamMonoTile abbr={t.abbr} logoUrl={t.logoUrl} small />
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
          <TeamMonoTile abbr={t.abbr} logoUrl={t.logoUrl} small />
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
              <TradeFooter key={p.overallPick} pick={p} />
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
          {list.map((r) => renderTeamCard(r, false, view === "capital"))}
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
              <div className={styles.divhd}>{div}</div>
              <div className={`${styles.divgrid} ${styles.divgridFour}`}>
                {list.map((r) => renderTeamCard(r, true))}
              </div>
            </div>
          );
        });
      return (
        <div className={styles.confwrap}>
          <div>
            <ConferenceHeader conf="AFC" />
            {renderConf("AFC")}
          </div>
          <div>
            <ConferenceHeader conf="NFC" />
            {renderConf("NFC")}
          </div>
        </div>
      );
    }
    const list = [...filtered].sort((a, b) => b.picks - a.picks || a.slot - b.slot);
    return (
      <div className={styles.divgrid}>
        {list.map((r) => renderTeamCard(r, false, true))}
      </div>
    );
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.titlerow}>
        <h1>
          {draftYear ?? "2027"} NFL <b>Mock Draft</b>
        </h1>
      </div>

      <div className={styles.hero}>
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
                disabled={!selectedTeamId}
                onClick={() =>
                  onStart({ tradesMode: tradesMode as CpuTradeFrequency })
                }
              >
                {selectedTeamId ? "Start draft" : "Select a team to start"}
                <span className={styles.startSub}>
                  {selected
                    ? `On the clock at #${selected.draftOrderSlot ?? "—"} overall`
                    : "Pick a team below"}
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
            <button type="button" className={styles.quickSide} onClick={onQuickSim}>
              Quick-sim (all CPU) →
            </button>
          </div>
        </div>
        <div className={`${styles.advBody} ${advOpen ? styles.advBodyOpen : ""}`}>
          <div className={styles.setgrp}>
            <span className={styles.setgrpLabel}>Trades</span>
            <div className={styles.mini}>
              {(["off", "real", "freq"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={tradesMode === v ? styles.miniOn : ""}
                  onClick={() => setTradesMode(v)}
                >
                  {v === "off" ? "Off" : v === "real" ? "Realistic" : "Frequent"}
                </button>
              ))}
            </div>
            <span className={styles.mockBadge}>
              {tradesMode === "off"
                ? "CPU offers off for this mock"
                : "CPU trade offers in the draft room"}
            </span>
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

      <div className={styles.grid}>
        <div className={styles.rail}>
          {!selected ? (
            <div className={styles.outlookPick}>
              <div className={styles.outlookPickArena}>
                <p className={styles.outlookPickEyebrow}>Mock draft</p>
                <p className={styles.outlookPickTitle}>Select a team</p>
                <p className={styles.outlookPickTagline}>Become the GM</p>
                <p className={styles.outlookPickHint}>
                  Pick a franchise on the right to preview picks, capital, and needs
                </p>
              </div>
            </div>
          ) : (
            <div className={styles.card}>
              <div className={styles.sum}>
                <div className={styles.outlookTeamRow}>
                  <TeamMonoTile abbr={selected.abbr} logoUrl={selected.logoUrl} />
                  <div>
                    <div className={styles.outlookTeamName}>{selected.name}</div>
                    <small className={styles.outlookTeamMeta}>
                      {conferenceFromAbbr(selected.abbr)} · drafting as GM
                    </small>
                  </div>
                </div>
                <div className={styles.stat2}>
                  <div className={styles.stat}>
                    <div className={styles.statL}>First pick</div>
                    <div className={styles.statV}>
                      #{selected.draftOrderSlot ?? "—"}
                      <small> overall</small>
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
                                      from {p.fromTeamAbbr}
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
                {leaderAtPick ? (
                  <div className={styles.leader}>
                    <div className={styles.leaderL}>
                      <span>Best available at #{selected.draftOrderSlot}</span>
                      <span className={styles.leaderLb}>
                        {leaderAtPick.fvProjected != null
                          ? `FV ${leaderAtPick.fvProjected.toFixed(1)}`
                          : "Consensus"}
                      </span>
                    </div>
                    <div className={styles.leaderMain}>
                      <div className={styles.leaderRow}>
                        <div className={styles.leaderRank}>{leaderAtPick.consensusRank ?? "—"}</div>
                        <div className={styles.leaderPn}>
                          <span className={styles.leaderName}>
                            {formatPlayerName(leaderAtPick.fullName)}
                          </span>
                          <small>
                            {leaderAtPick.position}
                            {leaderAtPick.school ? ` · ${leaderAtPick.school}` : ""}
                          </small>
                        </div>
                      </div>
                      <div
                        className={`${styles.matchline} ${needHit ? styles.matchHit : styles.matchMiss}`}
                      >
                        <span className={styles.pip}>{needHit ? "✓" : "!"}</span>
                        {needHit ? (
                          <span>
                            Fits a top need at <b>{leaderGroup}</b>
                          </span>
                        ) : (
                          <span>
                            Off your need board — a <b>BPA</b> lean
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {selected ? (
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
                  (p) => {
                    const isNeed = needSet.has(p.need);
                    const ini = p.nm
                      .replace(/[0-9]/g, "")
                      .slice(0, 2)
                      .toUpperCase();
                    return (
                      <div
                        key={`off-${p.pos}-${p.x}`}
                        className={`${styles.pl} ${isNeed ? styles.plNeed : ""}`}
                        style={{ left: `${p.x}%`, top: `${p.y}%` }}
                      >
                        <div className={styles.plPh}>{ini}</div>
                        <div className={styles.plPo}>{p.pos}</div>
                        <div className={styles.plNm}>{p.nm}</div>
                      </div>
                    );
                  },
                )}
                {(curSide === "def" || curSide === "all" ? DEF_FORMATION : []).map(
                  (p) => {
                    const isNeed = needSet.has(p.need);
                    const ini = p.nm
                      .replace(/[0-9]/g, "")
                      .slice(0, 2)
                      .toUpperCase();
                    return (
                      <div
                        key={`def-${p.pos}-${p.x}`}
                        className={`${styles.pl} ${isNeed ? styles.plNeed : ""}`}
                        style={{ left: `${p.x}%`, top: `${p.y}%` }}
                      >
                        <div className={styles.plPh}>{ini}</div>
                        <div className={styles.plPo}>{p.pos}</div>
                        <div className={styles.plNm}>{p.nm}</div>
                      </div>
                    );
                  },
                )}
              </div>
              <div className={styles.dclegend}>
                <span className={styles.ring} />
                dashed = live need · sample alignment
              </div>
            </div>
          ) : null}
        </div>

        <div>
          <div className={styles.teamToolbar}>
            <div className={styles.kicker}>
              <span className={styles.kickerNum}>1</span>
              <h2>Choose your team</h2>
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

          {renderGrid()}
        </div>
      </div>
    </div>
  );
}