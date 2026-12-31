"use client";

import Image from "next/image";
import type { TradeAsset, TradeOffer } from "@/lib/draft-trade-types";
import {
  assetChartValue,
  formatTradeAsset,
  resolveDraftClassYear,
  tradeSidesForUser,
} from "@/lib/draft-trade-display";
import { formatPlayerName } from "@/lib/decode-html-entities";
import type { MockTeam } from "@/lib/mock-draft-engine";
import styles from "./draft-trade-sheet.module.css";

type Props = {
  offer: TradeOffer;
  userTeam: MockTeam | null;
  fromTeam: MockTeam | null;
  /** Live available slugs — hides target name if he's already drafted. */
  availableSlugs?: Set<string>;
};

function TeamMark({
  team,
  fallbackAbbr,
}: {
  team: MockTeam | null;
  fallbackAbbr: string;
}) {
  const abbr = team?.abbr ?? fallbackAbbr;
  if (team?.logoUrl) {
    return (
      <Image
        src={team.logoUrl}
        alt=""
        width={28}
        height={28}
        className={styles.teamLogo}
        unoptimized
      />
    );
  }
  return <div className={styles.teamMono}>{abbr}</div>;
}

function AssetRow({
  asset,
  chartId,
  draftClassYear,
}: {
  asset: TradeAsset;
  chartId: TradeOffer["engine"]["chart"];
  draftClassYear: number;
}) {
  const pts = assetChartValue(asset, chartId);
  return (
    <li className={styles.assetRow}>
      <span className={styles.assetLabel}>
        {formatTradeAsset(asset, draftClassYear)}
      </span>
      <span className={styles.assetPts}>{Math.round(pts)}</span>
    </li>
  );
}

function TradeSide({
  team,
  fallbackAbbr,
  sendLabel,
  assets,
  total,
  chartId,
  draftClassYear,
}: {
  team: MockTeam | null;
  fallbackAbbr: string;
  sendLabel: string;
  assets: TradeAsset[];
  total: number;
  chartId: TradeOffer["engine"]["chart"];
  draftClassYear: number;
}) {
  const abbr = (team?.abbr ?? fallbackAbbr).toUpperCase();
  return (
    <div className={styles.side}>
      <div className={styles.sideTop}>
        <TeamMark team={team} fallbackAbbr={fallbackAbbr} />
        <div className={styles.sideMeta}>
          <span className={styles.teamAbbr}>{abbr}</span>
          <span className={styles.sideTotal}>Sending {Math.round(total)}</span>
        </div>
      </div>
      <p className={styles.sendCaption}>{sendLabel}</p>
      <ul className={styles.assetList}>
        {assets.map((a, i) => (
          <AssetRow
            key={`${a.kind}-${i}`}
            asset={a}
            chartId={chartId}
            draftClassYear={draftClassYear}
          />
        ))}
      </ul>
    </div>
  );
}

export function DraftTradeSheet({
  offer,
  userTeam,
  fromTeam,
  availableSlugs,
}: Props) {
  const { youReceive, youSend } = tradeSidesForUser(offer);
  const draftClassYear = resolveDraftClassYear(undefined, offer);
  const chartId = offer.engine.chart;
  const youSendTotal = offer.engine.your_value;
  const theySendTotal = offer.engine.their_value;
  const pool = youSendTotal + theySendTotal;
  const getShare = pool > 0 ? (theySendTotal / pool) * 100 : 50;
  const giveShare = pool > 0 ? (youSendTotal / pool) * 100 : 50;

  const chaseSlug = offer.engine.chasing_player_id;
  const chaseOnBoard =
    !chaseSlug || !availableSlugs || availableSlugs.has(chaseSlug);
  const targetName = chaseOnBoard ? offer.engine.chasing_player_name : null;
  const targetPos = chaseOnBoard ? offer.engine.chasing_position : null;

  return (
    <div className={styles.sheet}>
      <div className={styles.targetCallout} aria-label="Trade target player">
        <span className={styles.targetLabel}>They&apos;re moving up for</span>
        <span className={styles.targetPlayer}>
          {!chaseOnBoard
            ? "whoever’s left at your pick"
            : (
              <>
                {targetPos ? `${targetPos} ` : ""}
                {targetName ? formatPlayerName(targetName) : "their top board fit"}
              </>
            )}
        </span>
      </div>

      <div className={styles.columns}>
        <TradeSide
          team={userTeam}
          fallbackAbbr={offer.to_team}
          sendLabel="You send"
          assets={youSend}
          total={youSendTotal}
          chartId={chartId}
          draftClassYear={draftClassYear}
        />

        <div className={styles.mid} aria-hidden>
          <span className={styles.arrows}>⇄</span>
        </div>

        <TradeSide
          team={fromTeam}
          fallbackAbbr={offer.from_team}
          sendLabel="They send"
          assets={youReceive}
          total={theySendTotal}
          chartId={chartId}
          draftClassYear={draftClassYear}
        />
      </div>

      <div className={styles.valueBar} aria-label="Trade value split">
        <div className={styles.valueHd}>
          <span>
            You get <strong>{Math.round(theySendTotal)}</strong>
          </span>
          <span>
            You give <strong>{Math.round(youSendTotal)}</strong>
          </span>
        </div>
        <div className={styles.valueTrack}>
          <div className={styles.valueGet} style={{ width: `${getShare}%` }}>
            {getShare >= 18 ? (
              <span className={styles.valuePct}>{getShare.toFixed(1)}%</span>
            ) : null}
          </div>
          <div className={styles.valueGive} style={{ width: `${giveShare}%` }}>
            {giveShare >= 18 ? (
              <span className={styles.valuePct}>{giveShare.toFixed(1)}%</span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}