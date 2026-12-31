"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ProspectSummary } from "@/lib/types";
import {
  pickNumbersAt,
  type DraftPickSlot,
  type DraftSpeed,
  type MockPick,
  type MockTeam,
} from "@/lib/mock-draft-engine";
import { positionGroupForPick } from "@/lib/mock-draft-positions";
import { formatPlayerName } from "@/lib/decode-html-entities";
import styles from "./mock-draft-room.module.css";

const OFF_FORMATION = [
  { pos: "WR", nm: "WR1", x: 8, y: 26, need: "WR" },
  { pos: "WR", nm: "WR3", x: 92, y: 26, need: "WR" },
  { pos: "WR", nm: "WR2", x: 77, y: 41, need: "WR" },
  { pos: "LT", nm: "LT", x: 26, y: 60, need: "OT" },
  { pos: "LG", nm: "LG", x: 38, y: 60, need: "IOL" },
  { pos: "C", nm: "C", x: 50, y: 60, need: "IOL" },
  { pos: "RG", nm: "RG", x: 62, y: 60, need: "IOL" },
  { pos: "RT", nm: "RT", x: 74, y: 60, need: "OT" },
  { pos: "TE", nm: "TE", x: 88, y: 60, need: "TE" },
  { pos: "QB", nm: "QB", x: 50, y: 77, need: "QB" },
  { pos: "RB", nm: "RB", x: 50, y: 91, need: "RB" },
];

const DEF_FORMATION = [
  { pos: "S", nm: "S1", x: 38, y: 12, need: "S" },
  { pos: "S", nm: "S2", x: 62, y: 12, need: "S" },
  { pos: "CB", nm: "CB1", x: 8, y: 33, need: "CB" },
  { pos: "CB", nm: "CB2", x: 92, y: 33, need: "CB" },
  { pos: "LB", nm: "LB1", x: 28, y: 34, need: "LB" },
  { pos: "LB", nm: "MLB", x: 50, y: 30, need: "LB" },
  { pos: "LB", nm: "LB2", x: 72, y: 34, need: "LB" },
  { pos: "EDGE", nm: "EDGE", x: 22, y: 54, need: "EDGE" },
  { pos: "DT", nm: "IDL", x: 42, y: 56, need: "IDL" },
  { pos: "DT", nm: "NT", x: 58, y: 56, need: "IDL" },
  { pos: "EDGE", nm: "EDGE", x: 78, y: 54, need: "EDGE" },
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
  hasUserTeams: boolean;
  speed: DraftSpeed;
  paused: boolean;
  grade: number;
  onMakePick: (slug: string) => void;
  onSimToUser: () => void;
  onSimOne: () => void;
  onTogglePause: () => void;
  onReset: () => void;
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
  hasUserTeams,
  speed,
  paused,
  grade,
  onMakePick,
  onSimToUser,
  onSimOne,
  onTogglePause,
  onReset,
}: Props) {
  const [side, setSide] = useState<"off" | "def">("off");
  const [posFilter, setPosFilter] = useState<BoardFilter>("All");
  const [search, setSearch] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [tradeLabel, setTradeLabel] = useState<string | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);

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
  const currentNums = pickNumbersAt(pickIndex, activeOrder, teamCount);
  const pickNo = done ? pickCap : currentNums.overall;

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

  const filledFormation = useMemo(() => {
    const set = side === "off" ? OFF_FORMATION : DEF_FORMATION;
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
  }, [prospectBySlug, side, userPicks]);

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

  useEffect(() => {
    const host = timelineRef.current;
    if (!host) return;
    const now = host.querySelector(`.${styles.tlNow}`);
    if (now instanceof HTMLElement) {
      now.scrollIntoView({ inline: "center", block: "nearest" });
    }
  }, [pickNo]);

  const teamAtPickIndex = (index: number): MockTeam | undefined => {
    const slot = activeOrder[index];
    if (!slot) return undefined;
    return teams.find((t) => t.abbr.toUpperCase() === slot.teamAbbr.toUpperCase());
  };

  const pickByOverall = (overall: number) =>
    picks.find((p) => p.overall === overall);

  const timelineStart = Math.max(1, pickNo - 4);
  const timelineEnd = Math.min(pickCap, pickNo + 7);

  const valueAtPick = (overall: number, rank: number | null | undefined) => {
    if (rank == null) return null;
    return overall - rank;
  };

  const handleTrade = () => {
    setTradeLabel("No offers");
    setTimeout(() => setTradeLabel(null), 1100);
  };

  const draftSelected = () => {
    if (!selectedSlug || !isUserPick) return;
    onMakePick(selectedSlug);
    setSelectedSlug(null);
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
            <div className={styles.av}>{initials(selected.fullName)}</div>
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
            <span>
              {selected.consensusRank != null ? `Big board #${selected.consensusRank}` : "Unranked"}
              {" · "}
              FP {fpScore(selected)}
              {fit ? " · fills a need" : ""}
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

  return (
    <div className={styles.wrap}>
      <div className={styles.status}>
        <div className={`${styles.clock} ${isUserPick && !done ? styles.clockYou : ""}`}>
          <div className={styles.clockLbl}>
            <span className={styles.pulse} />
            {done
              ? "Draft complete"
              : isUserPick
                ? "You're on the clock"
                : "On the clock"}
          </div>
          <div className={styles.teamRow}>
            <MonoLogo
              abbr={onClock?.abbr ?? "—"}
              logoUrl={onClock?.logoUrl}
              className={styles.clockLogo}
            />
            <div className={styles.clockTeam}>{onClock?.name ?? "—"}</div>
          </div>
          <div className={styles.clockMeta}>
            Pick {Math.min(pickNo, pickCap)} · Round {currentNums.round}
          </div>
          <div className={styles.clockUtil}>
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
          </div>
        </div>
        <div className={styles.timeline} ref={timelineRef}>
          {Array.from({ length: timelineEnd - timelineStart + 1 }, (_, i) => {
            const overall = timelineStart + i;
            const idx =
              activeOrder.findIndex((s) => s.overall === overall) >= 0
                ? activeOrder.findIndex((s) => s.overall === overall)
                : overall - 1;
            const team = teamAtPickIndex(idx);
            const drafted = pickByOverall(overall);
            const nums = pickNumbersAt(idx, activeOrder, teamCount);
            const isNow = overall === pickNo && !done;
            const isMine = team != null && userTeamIds.has(team.id);
            const needs = team ? topNeedTags(team) : [];
            const cls = [
              styles.tl,
              drafted ? styles.tlDone : "",
              isNow ? styles.tlNow : "",
              isMine ? styles.tlMine : "",
            ]
              .filter(Boolean)
              .join(" ");

            if (drafted) {
              const pl = prospectBySlug.get(drafted.slug);
              return (
                <div key={overall} className={cls}>
                  <div className={styles.tlPk}>
                    #{overall} · R{nums.round}
                  </div>
                  <div className={styles.tlBody}>
                    <div className={styles.pPhoto}>
                      {initials(pl?.fullName ?? drafted.name)}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className={styles.plName}>
                        {formatPlayerName(pl?.fullName ?? drafted.name)}
                      </div>
                      <div className={styles.plTeam}>
                        <MonoLogo
                          abbr={team?.abbr ?? drafted.teamAbbr}
                          logoUrl={team?.logoUrl}
                          className={styles.tlLogoSm}
                        />
                        {team?.name ?? drafted.teamAbbr}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            const lbl =
              isNow && team
                ? isMine
                  ? " · you're up"
                  : " · on the clock"
                : "";

            return (
              <div key={overall} className={cls}>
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
                <div className={styles.needRow}>
                  {needs.map((n) => (
                    <span key={n} className={styles.nd}>
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={styles.grid}>
        <div className={styles.team}>
          <div className={`${styles.card} ${styles.cAction}`}>{renderAction()}</div>

          {hasUserTeams && userTeam ? (
            <>
              <div className={`${styles.card} ${styles.cField}`}>
                <div className={styles.cardHd}>
                  <span className={styles.dot} />
                  <h3>Your roster</h3>
                  <div className={styles.sideSeg}>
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
                  <div
                    className={styles.los}
                    style={{ top: side === "off" ? "60%" : "55%" }}
                  />
                  {(side === "off" ? OFF_FORMATION : DEF_FORMATION).map((p, i) => {
                    const rookie = filledFormation[i];
                    const need =
                      !rookie &&
                      userNeeds.includes(p.need);
                    const label = rookie
                      ? formatPlayerName(rookie.fullName)
                      : p.nm;
                    const po = rookie ? rookie.position : p.pos;
                    return (
                      <div
                        key={`${p.pos}-${p.x}`}
                        className={`${styles.pl} ${need ? styles.plNeed : ""} ${rookie ? styles.plRookie : ""}`}
                        style={{ left: `${p.x}%`, top: `${p.y}%` }}
                      >
                        {rookie ? <span className={styles.tagNew}>PICK</span> : null}
                        <div className={styles.plPh}>{initials(label)}</div>
                        <div className={styles.plPo}>{po}</div>
                        <div className={styles.plNm}>{label}</div>
                      </div>
                    );
                  })}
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
          )}
        </div>

        <div className={`${styles.card} ${isUserPick && !done ? "yourturn" : ""}`}>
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
                    onDraft={() => {
                      if (isUserPick && !done) onMakePick(p.slug);
                    }}
                  />
                );
              })
            )}
          </div>
        </div>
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
  onDraft,
}: {
  p: ProspectSummary;
  sel: boolean;
  fit: boolean;
  disabled: boolean;
  onSelect: () => void;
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