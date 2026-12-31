"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FrameGlyph, PlayerSilhouette } from "@fp/ui";
import { fetchPlayerClient } from "@/lib/api";
import { formatPlayerName } from "@/lib/decode-html-entities";
import { frameChartForPosition } from "@/lib/frameByPosition";
import { playerProfilePath } from "@/lib/paths";
import {
  athleticRadar,
  formatHeight,
  heroMeas,
  measScoreRows,
  scoutingBody,
} from "@/lib/playerDisplay";
import type { PlayerDetail, ProspectSummary } from "@/lib/types";
import styles from "./player-preview-modal.module.css";

const SCOUT_PREVIEW_CHARS = 320;

function scoutPreview(text: string): string {
  const t = text.trim();
  if (t.length <= SCOUT_PREVIEW_CHARS) return t;
  return `${t.slice(0, SCOUT_PREVIEW_CHARS).trimEnd()}…`;
}

function defaultFrameForPosition(pg: string): { heightIn: number; weightLb: number } {
  const g = pg.toUpperCase();
  if (g === "QB") return { heightIn: 75, weightLb: 221 };
  if (g === "RB") return { heightIn: 70, weightLb: 210 };
  if (g === "OT" || g === "IOL" || g === "OL" || g === "TE") return { heightIn: 77, weightLb: 300 };
  if (g === "IDL" || g === "DT") return { heightIn: 76, weightLb: 296 };
  if (g === "CB" || g === "S" || g === "DB") return { heightIn: 72, weightLb: 195 };
  return { heightIn: 72, weightLb: 235 };
}

function shellFromProspect(prospect: ProspectSummary): PlayerDetail {
  return {
    id: prospect.id,
    slug: prospect.slug,
    fullName: prospect.fullName,
    position: prospect.position,
    positionGroup: prospect.positionGroup,
    school: prospect.school,
    classYear: prospect.classYear,
    draftYear: prospect.draftYear,
    headshotUrl: prospect.headshotUrl,
    fv: { projected: prospect.fvProjected ?? null },
    measurables: {},
    scores: [],
    production: [],
    comps: [],
    highlights: [],
  };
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

function PreviewHeadshot({ player }: { player: PlayerDetail }) {
  const url = usableHeadshotUrl(player.headshotUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    return (
      <div className={styles.shot}>
        <PlayerSilhouette positionLabel={player.position} className="h-full w-full" />
      </div>
    );
  }

  return (
    <div className={styles.shot}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" className={styles.shotImg} onError={() => setFailed(true)} />
    </div>
  );
}

type Props = {
  slug: string;
  prospect?: ProspectSummary | null;
  consensusRank?: number | null;
  onClose: () => void;
};

export function PlayerPreviewModal({ slug, prospect, consensusRank, onClose }: Props) {
  const [player, setPlayer] = useState<PlayerDetail | null>(() =>
    prospect ? shellFromProspect(prospect) : null,
  );
  const [enriching, setEnriching] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(false);
    if (prospect) {
      setPlayer(shellFromProspect(prospect));
    } else {
      setPlayer(null);
    }
    setEnriching(true);

    fetchPlayerClient(slug).then((p) => {
      if (cancelled) return;
      setEnriching(false);
      if (!p) {
        if (!prospect) setError(true);
        return;
      }
      setPlayer(p);
    });

    return () => {
      cancelled = true;
    };
  }, [slug, prospect?.id]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    },
    [onClose],
  );

  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [onKeyDown]);

  const fv = player?.fv.projected ?? null;
  const scout =
    player && scoutingBody(player) !== "No scouting report on file yet."
      ? scoutPreview(scoutingBody(player))
      : null;

  const frameVisual = useMemo(() => {
    if (!player) return null;
    const pg = player.positionGroup ?? player.position ?? "CB";
    const defaults = defaultFrameForPosition(pg);
    const heightIn = player.heightIn ?? defaults.heightIn;
    const weightLb = player.weightLb ?? defaults.weightLb;
    const measRows = measScoreRows(player);
    const athletic = athleticRadar(player, measRows);
    const frameChart = frameChartForPosition(pg, heightIn, weightLb);
    const hasSizedFrame = player.heightIn != null || player.weightLb != null;
    return {
      heightIn,
      weightLb,
      athletic,
      frameChart,
      hasSizedFrame,
    };
  }, [player]);

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-preview-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          ×
        </button>

        {error && !player ? (
          <div className={styles.loading}>Couldn’t load this player. Try again in a moment.</div>
        ) : player ? (
          <>
            {enriching ? <p className={styles.enriching}>Loading measurables & comps…</p> : null}
            <div className={styles.hero}>
              <PreviewHeadshot player={player} />
              <div className={styles.heroMain}>
                <p className={styles.eyebrow}>
                  {player.draftYear ?? 2027} draft
                  {consensusRank != null ? ` · Consensus #${consensusRank}` : ""}
                </p>
                <h2 id="player-preview-title" className={styles.name}>
                  {formatPlayerName(player.fullName)}
                </h2>
                <p className={styles.meta}>
                  <span className={styles.pos}>{player.position}</span>
                  {player.school ? ` · ${player.school}` : ""}
                  {player.classYear ? ` · ${player.classYear}` : ""}
                </p>
                {fv != null ? (
                  <div className={styles.fv}>
                    <span className={styles.fvNum}>{fv.toFixed(1)}</span>
                    <span className={styles.fvLbl}>projected FV</span>
                  </div>
                ) : null}
              </div>
            </div>

            {frameVisual ? (
              <div className={styles.frameSection}>
                <div className={styles.hwRow} aria-label="Height and weight">
                  <div className={styles.hwCell}>
                    <span className={styles.hwVal}>
                      {frameVisual.hasSizedFrame
                        ? formatHeight(frameVisual.heightIn)
                        : enriching
                          ? "…"
                          : "—"}
                    </span>
                    <span className={styles.hwLbl}>Height</span>
                  </div>
                  <div className={styles.hwCell}>
                    <span className={styles.hwVal}>
                      {player.weightLb != null
                        ? `${Math.round(frameVisual.weightLb)}`
                        : enriching
                          ? "…"
                          : "—"}
                    </span>
                    <span className={styles.hwLbl}>Weight (lbs)</span>
                  </div>
                </div>
                {enriching ? (
                  <div className={styles.radarPlaceholder} aria-hidden />
                ) : (
                  <div className={styles.radarWrap}>
                    <p className={styles.radarTitle}>Athletic profile</p>
                    <FrameGlyph
                      heightIn={frameVisual.heightIn}
                      weightLb={frameVisual.weightLb}
                      athletic={frameVisual.athletic}
                      heightMin={frameVisual.frameChart.heightMin}
                      heightMax={frameVisual.frameChart.heightMax}
                      weightMin={frameVisual.frameChart.weightMin}
                      weightMax={frameVisual.frameChart.weightMax}
                      avgHeightIn={frameVisual.frameChart.avgHeightIn}
                      avgWeightLb={frameVisual.frameChart.avgWeightLb}
                      displayWidth={248}
                    />
                  </div>
                )}
              </div>
            ) : null}

            {heroMeas(player).length > 0 ? (
              <div className={styles.meas} aria-label="Key measurables">
                {heroMeas(player).map((m) => (
                  <p key={m.l}>
                    <span className={styles.measV}>{m.v}</span>
                    <span className={styles.measL}>{m.l}</span>
                  </p>
                ))}
              </div>
            ) : enriching ? (
              <div className={styles.measPlaceholder} aria-hidden />
            ) : null}

            {scout ? <p className={styles.scout}>{scout}</p> : null}

            {player.comps.length > 0 ? (
              <p className={styles.comps}>
                <span className={styles.compsLbl}>Comps</span>
                {player.comps
                  .slice(0, 3)
                  .map((c) => formatPlayerName(c.fullName))
                  .join(" · ")}
              </p>
            ) : null}

            <div className={styles.actions}>
              <a
                href={playerProfilePath(slug)}
                className={styles.fullReport}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open full report
              </a>
            </div>
          </>
        ) : (
          <div className={styles.loading}>Loading profile…</div>
        )}
      </div>
    </div>
  );
}