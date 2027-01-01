"use client";

import { createPortal } from "react-dom";
import { useLayoutEffect, useRef, useState } from "react";
import type { NflTeamRosterPlayer } from "@/lib/team-nfl-roster";
import { formatRosterPlayerDetail } from "@/lib/team-nfl-roster";
import { formatPlayerNameBrief } from "@/lib/decode-html-entities";
import styles from "./roster-position-tooltip.module.css";

export type RosterTipAnchor = {
  positionGroup: string;
  rect: DOMRect;
};

type Props = {
  anchor: RosterTipAnchor | null;
  players: NflTeamRosterPlayer[];
  teamAbbr: string;
  rosterSeasonYear?: number | null;
  loading?: boolean;
};

const VIEWPORT_PAD = 8;
const ANCHOR_GAP = 8;

type TipPlacement = {
  top: number;
  left: number;
  placement: "above" | "below";
};

function placeTip(anchor: RosterTipAnchor, el: HTMLElement): TipPlacement {
  const pad = VIEWPORT_PAD;
  const gap = ANCHOR_GAP;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = el.offsetWidth;
  const h = el.offsetHeight;

  const anchorCx = anchor.rect.left + anchor.rect.width / 2;
  let left = anchorCx;
  const half = w / 2;
  if (left - half < pad) left = pad + half;
  if (left + half > vw - pad) left = vw - pad - half;

  const aboveTop = anchor.rect.top - gap - h;
  const belowTop = anchor.rect.bottom + gap;

  if (aboveTop >= pad) {
    return { top: anchor.rect.top - gap, left, placement: "above" };
  }
  if (belowTop + h <= vh - pad) {
    return { top: belowTop, left, placement: "below" };
  }

  const clampedTop = Math.min(
    Math.max(pad, anchor.rect.top - gap - h),
    vh - pad - h,
  );
  return { top: clampedTop + h, left, placement: "above" };
}

export function RosterPositionTooltip({
  anchor,
  players,
  teamAbbr,
  rosterSeasonYear,
  loading,
}: Props) {
  const tipRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<TipPlacement | null>(null);

  useLayoutEffect(() => {
    if (!anchor) {
      setPlacement(null);
      return;
    }

    const run = () => {
      const el = tipRef.current;
      if (!el) return;
      setPlacement(placeTip(anchor, el));
    };

    run();
    window.addEventListener("resize", run);
    window.addEventListener("scroll", run, true);
    return () => {
      window.removeEventListener("resize", run);
      window.removeEventListener("scroll", run, true);
    };
  }, [anchor, players, loading]);

  if (typeof document === "undefined" || !anchor) return null;

  const transform =
    placement?.placement === "below"
      ? "translate(-50%, 0)"
      : "translate(-50%, -100%)";

  const top =
    placement?.top ?? Math.max(VIEWPORT_PAD, anchor.rect.top - ANCHOR_GAP);
  const left = placement?.left ?? anchor.rect.left + anchor.rect.width / 2;

  return createPortal(
    <div
      ref={tipRef}
      className={styles.tip}
      role="tooltip"
      style={{
        top,
        left,
        transform,
        visibility: placement ? "visible" : "hidden",
      }}
    >
      <div className={styles.hd}>
        <span>
          {teamAbbr} · {anchor.positionGroup}
          {rosterSeasonYear != null ? (
            <span className={styles.season}> · {rosterSeasonYear} roster</span>
          ) : null}
        </span>
        {players.length > 0 ? (
          <span className={styles.count}>{players.length}</span>
        ) : null}
      </div>
      {loading ? (
        <div className={styles.muted}>Loading roster…</div>
      ) : players.length === 0 ? (
        <div className={styles.muted}>No players in this group.</div>
      ) : (
        <ul className={styles.list}>
          {players.map((p) => (
            <li key={`${p.fullName}-${p.position}`} className={styles.row}>
              <span className={styles.name}>
                {formatPlayerNameBrief(p.fullName)}
              </span>
              <span className={styles.meta}>{formatRosterPlayerDetail(p)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>,
    document.body,
  );
}