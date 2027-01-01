"use client";

import Image from "next/image";
import { useState } from "react";
import type { TradeOffer, TradePickAsset } from "@/lib/draft-trade-types";
import {
  isOfferActionableAtPick,
  isUserProposalAwaitingGm,
  moverPickIndexForOffer,
} from "@/lib/draft-trade-engine";
import type { DraftPickSlot } from "@/lib/mock-draft-engine";
import { DraftTradeCounter } from "./draft-trade-counter";
import {
  cpuOfferPackageStyleLabel,
  formatTradeAsset,
  resolveDraftClassYear,
  tradeSidesForUser,
} from "@/lib/draft-trade-display";
import type { TradeCounterProposal } from "@/lib/draft-trade-types";
import type { MockTeam } from "@/lib/mock-draft-engine";
import { DraftTradeSheet } from "./draft-trade-sheet";
import styles from "./draft-trade-thread.module.css";

type Props = {
  offer: TradeOffer | null;
  fromTeam: MockTeam | null;
  userTeam?: MockTeam | null;
  availableSlugs?: Set<string>;
  disabled?: boolean;
  currentPickIndex?: number;
  draftOrder?: DraftPickSlot[];
  onAccept: () => void;
  onDecline: () => void;
  onCounter?: (payload: TradeCounterProposal) => void;
  onRefreshPackage?: () => void;
  onSendProposalToGm?: () => void;
};

function MonoLogo({
  abbr,
  logoUrl,
}: {
  abbr: string;
  logoUrl?: string | null;
}) {
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={28}
        height={28}
        className={styles.logo}
        unoptimized
      />
    );
  }
  return <div className={styles.logoMono}>{abbr}</div>;
}

export function DraftTradeThread({
  offer,
  fromTeam,
  userTeam = null,
  availableSlugs,
  disabled,
  currentPickIndex = 0,
  draftOrder = [],
  onAccept,
  onDecline,
  onCounter,
  onRefreshPackage,
  onSendProposalToGm,
}: Props) {
  const [counterOpen, setCounterOpen] = useState(false);
  if (!offer) {
    return (
      <div className={styles.empty}>
        Trade offers from other GMs will show up here when the sim is set to Realistic or
        Heavy.
      </div>
    );
  }

  if (offer.state === "expired") {
    const last = offer.thread.at(-1);
    return (
      <div className={styles.empty}>
        {last?.body ?? "This offer is no longer on the table."}
      </div>
    );
  }

  if (offer.state === "accepted") {
    const year = resolveDraftClassYear(undefined, offer);
    const { youReceive, youSend } = tradeSidesForUser(offer);
    const withTeam = fromTeam?.abbr ?? offer.from_team;
    return (
      <div className={styles.completed} aria-label="Completed trade">
        <div className={styles.completedHd}>
          <MonoLogo abbr={withTeam} logoUrl={fromTeam?.logoUrl} />
          <span className={styles.completedTitle}>Trade completed</span>
          <span className={styles.completedWith}>with {withTeam}</span>
        </div>
        <div className={styles.swapRows}>
          <div className={styles.swapRow}>
            <span className={styles.swapLabel}>You sent</span>
            <span className={styles.swapPicks}>
              {youSend.map((a) => formatTradeAsset(a, year)).join(", ")}
            </span>
          </div>
          <div className={styles.swapRow}>
            <span className={styles.swapLabel}>You received</span>
            <span className={styles.swapPicks}>
              {youReceive.map((a) => formatTradeAsset(a, year)).join(", ")}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const closed = offer.state === "declined";
  const live = offer.state === "offered" || offer.state === "countered";
  const pending =
    live && currentPickIndex < offer.target_pick_index;
  const actionable =
    live && isOfferActionableAtPick(offer, currentPickIndex) && !disabled;
  const packageLabel = cpuOfferPackageStyleLabel(offer.engine.package_style);
  const awaitingGm = isUserProposalAwaitingGm(offer);

  return (
    <div className={styles.thread}>
      <div className={styles.threadHd}>
        <MonoLogo abbr={fromTeam?.abbr ?? offer.from_team} logoUrl={fromTeam?.logoUrl} />
        <span className={styles.threadTeam}>
          {fromTeam?.name ?? offer.from_team}
        </span>
        {pending ? (
          <span className={styles.badgePending}>Pending</span>
        ) : null}
      </div>
      <DraftTradeSheet
        offer={offer}
        userTeam={userTeam}
        fromTeam={fromTeam}
        availableSlugs={availableSlugs}
      />
      {actionable && onRefreshPackage && offer.initiatedBy !== "user" ? (
        <div className={styles.packageRow}>
          {packageLabel ? (
            <span className={styles.packageTag}>{packageLabel}</span>
          ) : null}
          <button
            type="button"
            className={styles.refreshPkg}
            onClick={onRefreshPackage}
          >
            Another package
          </button>
        </div>
      ) : packageLabel ? (
        <span className={styles.packageTagStatic}>{packageLabel}</span>
      ) : null}
      <div className={styles.msgLabel}>GM message</div>
      <div className={styles.messages}>
        {offer.thread.map((m) => (
          <div
            key={m.id}
            className={`${styles.bubble} ${m.author === "you" ? styles.bubbleYou : styles.bubbleGm}`}
          >
            {m.body}
          </div>
        ))}
      </div>
      {awaitingGm ? (
        <p className={styles.pendingNote}>
          Your offer is ready. Send it to their GM to get a response — it stays on
          your list until they accept, counter, or pass.
        </p>
      ) : pending ? (
        <p className={styles.pendingNote}>
          This offer locks in when you&apos;re on the clock. If their target is drafted
          before your pick, it&apos;ll drop automatically.
        </p>
      ) : null}
      {closed ? (
        <p className={styles.pendingNote}>This offer is closed.</p>
      ) : null}
      {awaitingGm && onSendProposalToGm ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.accept}
            onClick={onSendProposalToGm}
          >
            Send to GM
          </button>
        </div>
      ) : null}
      {counterOpen && actionable && onCounter && draftOrder.length > 0 ? (
        <DraftTradeCounter
          offer={offer}
          order={draftOrder}
          fromPickIndex={moverPickIndexForOffer(offer, draftOrder)}
          userPickIndex={offer.target_pick_index}
          onSubmit={(payload) => {
            onCounter(payload);
            setCounterOpen(false);
          }}
          onCancel={() => setCounterOpen(false)}
        />
      ) : null}
      {actionable && !closed && !awaitingGm ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.accept}
            onClick={onAccept}
            disabled={counterOpen}
          >
            Accept
          </button>
          <button
            type="button"
            className={styles.counter}
            onClick={() => setCounterOpen(true)}
            disabled={!onCounter || counterOpen}
          >
            Counter
          </button>
          <button type="button" className={styles.decline} onClick={onDecline}>
            Decline
          </button>
        </div>
      ) : null}
    </div>
  );
}