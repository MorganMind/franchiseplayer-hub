"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { TradeCounterProposal, TradeOffer } from "@/lib/draft-trade-types";
import {
  isOfferActionableAtPick,
  isOfferPendingBeforeUserPick,
  isUserProposalAwaitingGm,
  sortTradeOffersForSidebar,
} from "@/lib/draft-trade-engine";
import type { DraftPickSlot, MockTeam } from "@/lib/mock-draft-engine";
import type { TradePickAsset } from "@/lib/draft-trade-types";
import { DraftTradeThread } from "./draft-trade-thread";
import { DraftTradePropose } from "./draft-trade-propose";
import styles from "./draft-trade-sidebar.module.css";

function isLiveOffer(offer: TradeOffer): boolean {
  return offer.state === "offered" || offer.state === "countered";
}

/** Keep sidebar order stable while open; sort only when the panel is opened fresh. */
function offersInSessionOrder(
  offers: TradeOffer[],
  orderRef: MutableRefObject<string[] | null>,
): TradeOffer[] {
  if (offers.length === 0) {
    orderRef.current = null;
    return [];
  }
  const sorted = sortTradeOffersForSidebar(offers);
  if (orderRef.current === null) {
    orderRef.current = sorted.map((o) => o.id);
    return sorted;
  }

  const byId = new Map(offers.map((o) => [o.id, o]));
  const liveIds = new Set(byId.keys());
  orderRef.current = orderRef.current.filter((id) => liveIds.has(id));

  const ordered: TradeOffer[] = [];
  for (const id of orderRef.current) {
    const o = byId.get(id);
    if (o) {
      ordered.push(o);
      byId.delete(id);
    }
  }
  for (const o of byId.values()) {
    ordered.push(o);
    orderRef.current.push(o.id);
  }
  return ordered;
}

function TradeTabIcon() {
  return (
    <svg
      className={styles.heroTabIcon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m16 3 4 4-4 4" />
      <path d="M20 7H4" />
      <path d="m8 21-4-4 4-4" />
      <path d="M4 17h16" />
    </svg>
  );
}

type RailProps = {
  readyCount: number;
  pendingCount: number;
  onOpen: () => void;
  slotClassName?: string;
  tabClassName?: string;
};

/** Compact tab in the draft hero strip (clock + timeline). */
export function DraftTradeRail({
  readyCount,
  pendingCount,
  onOpen,
  slotClassName,
  tabClassName,
}: RailProps) {
  return (
    <div className={[styles.heroTradeSlot, slotClassName].filter(Boolean).join(" ")}>
      <button
        type="button"
        className={[styles.heroTab, tabClassName].filter(Boolean).join(" ")}
        onClick={onOpen}
        aria-label="Open trades"
      >
        <TradeTabIcon />
        <span className={styles.heroTabLabel}>Trades</span>
        {readyCount > 0 ? (
          <span className={styles.heroTabBadge} aria-hidden>
            {readyCount}
          </span>
        ) : pendingCount > 0 ? (
          <span className={`${styles.heroTabBadge} ${styles.heroTabBadgePending}`} aria-hidden>
            {pendingCount}
          </span>
        ) : null}
      </button>
    </div>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  visible: boolean;
  offers: TradeOffer[];
  teams: MockTeam[];
  userTeam: MockTeam | null;
  availableSlugs?: Set<string>;
  disabled?: boolean;
  /** Index of the next pick on the clock (`picks.length`). */
  currentPickIndex: number;
  draftOrder: DraftPickSlot[];
  onAccept: (offerId: string) => void;
  onDecline: (offerId: string) => void;
  onCounter?: (
    offerId: string,
    payload: import("@/lib/draft-trade-types").TradeCounterProposal,
  ) => void;
  onRefreshPackage?: (offerId: string) => void;
  onPropose?: (partnerAbbr: string, payload: TradeCounterProposal) => void;
  onSendProposalToGm?: (offerId: string) => void;
  tradesEnabled?: boolean;
  userTeamIds?: Set<string>;
  draftClassYear?: number;
};

export function DraftTradeSidebar({
  open,
  onOpenChange,
  visible,
  offers,
  teams,
  userTeam,
  availableSlugs,
  disabled,
  currentPickIndex,
  draftOrder,
  onAccept,
  onDecline,
  onCounter,
  onRefreshPackage,
  onPropose,
  onSendProposalToGm,
  tradesEnabled = false,
  userTeamIds = new Set(),
  draftClassYear,
}: Props) {
  const [proposeOpen, setProposeOpen] = useState(false);
  const liveOrderRef = useRef<string[] | null>(null);
  const acceptedOrderRef = useRef<string[] | null>(null);

  useEffect(() => {
    if (!open) {
      liveOrderRef.current = null;
      acceptedOrderRef.current = null;
    }
  }, [open]);

  const liveOffers = offers.filter(isLiveOffer);
  const readyOffers = liveOffers.filter((o) =>
    isOfferActionableAtPick(o, currentPickIndex),
  );
  const pendingOffers = liveOffers.filter((o) =>
    isOfferPendingBeforeUserPick(o, currentPickIndex),
  );
  const acceptedRaw = offers.filter((o) => o.state === "accepted");
  const userClosedOffers = offers.filter(
    (o) =>
      o.initiatedBy === "user" &&
      (o.state === "declined" || o.state === "expired"),
  );

  const liveDisplay = open
    ? offersInSessionOrder([...readyOffers, ...pendingOffers], liveOrderRef)
    : [];
  const acceptedOffers = open
    ? offersInSessionOrder(acceptedRaw, acceptedOrderRef)
    : [];

  const teamFor = (abbr: string) =>
    teams.find((t) => t.abbr.toUpperCase() === abbr.toUpperCase()) ?? null;

  if (!visible || !open) return null;

  return (
    <aside className={styles.dock} aria-label="Trade offers">
        <div className={styles.panel}>
          <header className={styles.panelHd}>
            <div className={styles.panelHdMain}>
              <h2 className={styles.panelTitle}>Trades</h2>
              {readyOffers.length > 0 ? (
                <span className={styles.panelBadge}>
                  {readyOffers.length} ready
                </span>
              ) : null}
              {pendingOffers.length > 0 ? (
                <span className={styles.panelBadgePending}>
                  {pendingOffers.length} pending
                </span>
              ) : null}
            </div>
            {tradesEnabled && onPropose && userTeam && !disabled ? (
              <button
                type="button"
                className={styles.proposeBtn}
                onClick={() => setProposeOpen((o) => !o)}
                aria-expanded={proposeOpen}
              >
                {proposeOpen ? "Close builder" : "Propose trade"}
              </button>
            ) : null}
            <button
              type="button"
              className={styles.closeBtn}
              aria-label="Close trades panel"
              onClick={() => {
                setProposeOpen(false);
                onOpenChange(false);
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M6 6l12 12M18 6L6 18"
                  stroke="currentColor"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </header>
          <div className={styles.panelBody}>
            {proposeOpen && userTeam && onPropose ? (
              <DraftTradePropose
                teams={teams}
                userTeam={userTeam}
                userControlledTeamIds={userTeamIds}
                order={draftOrder}
                currentPickIndex={currentPickIndex}
                draftClassYear={draftClassYear}
                onSubmit={(partner, payload) => {
                  onPropose(partner, payload);
                  setProposeOpen(false);
                }}
                onCancel={() => setProposeOpen(false)}
              />
            ) : null}
            {liveDisplay.length === 0 &&
            acceptedOffers.length === 0 &&
            userClosedOffers.length === 0 ? (
              proposeOpen ? null : (
                <DraftTradeThread
                  offer={null}
                  fromTeam={null}
                  userTeam={userTeam}
                  availableSlugs={availableSlugs}
                  disabled={disabled}
                  currentPickIndex={currentPickIndex}
                  onAccept={() => {}}
                  onDecline={() => {}}
                />
              )
            ) : (
              <div className={styles.offerStack}>
                {liveDisplay.map((offer) => (
                  <div key={offer.id} className={styles.offerCard}>
                    <DraftTradeThread
                      offer={offer}
                      fromTeam={teamFor(offer.from_team)}
                      userTeam={userTeam}
                      availableSlugs={availableSlugs}
                      disabled={disabled}
                      currentPickIndex={currentPickIndex}
                      draftOrder={draftOrder}
                      onAccept={() => onAccept(offer.id)}
                      onDecline={() => onDecline(offer.id)}
                      onCounter={
                        onCounter
                          ? (payload) => onCounter(offer.id, payload)
                          : undefined
                      }
                      onRefreshPackage={
                        onRefreshPackage
                          ? () => onRefreshPackage(offer.id)
                          : undefined
                      }
                      onSendProposalToGm={
                        onSendProposalToGm
                          ? () => onSendProposalToGm(offer.id)
                          : undefined
                      }
                    />
                  </div>
                ))}
                {userClosedOffers.map((offer) => (
                  <div key={offer.id} className={styles.offerCard}>
                    <DraftTradeThread
                      offer={offer}
                      fromTeam={teamFor(offer.from_team)}
                      userTeam={userTeam}
                      availableSlugs={availableSlugs}
                      disabled
                      currentPickIndex={currentPickIndex}
                      draftOrder={draftOrder}
                      onAccept={() => {}}
                      onDecline={() => {}}
                    />
                  </div>
                ))}
                {acceptedOffers.length > 0 ? (
                  <div className={styles.completedStack}>
                    {acceptedOffers.map((offer) => (
                      <div key={offer.id} className={styles.completedCard}>
                        <DraftTradeThread
                          offer={offer}
                          fromTeam={teamFor(offer.from_team)}
                          userTeam={userTeam}
                          currentPickIndex={currentPickIndex}
                          onAccept={() => {}}
                          onDecline={() => {}}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
    </aside>
  );
}

export function tradeRailCounts(
  offers: TradeOffer[],
  currentPickIndex: number,
): { ready: number; pending: number } {
  const live = offers.filter(isLiveOffer);
  return {
    ready: live.filter((o) => isOfferActionableAtPick(o, currentPickIndex)).length,
    pending: live.filter((o) => isOfferPendingBeforeUserPick(o, currentPickIndex))
      .length,
  };
}