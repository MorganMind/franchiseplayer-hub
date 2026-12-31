"use client";

import type { TradeOffer } from "@/lib/draft-trade-types";
import {
  isOfferActionableAtPick,
  isOfferPendingBeforeUserPick,
} from "@/lib/draft-trade-engine";
import type { DraftPickSlot, MockTeam } from "@/lib/mock-draft-engine";
import type { TradePickAsset } from "@/lib/draft-trade-types";
import { DraftTradeThread } from "./draft-trade-thread";
import styles from "./draft-trade-sidebar.module.css";

function isLiveOffer(offer: TradeOffer): boolean {
  return offer.state === "offered" || offer.state === "countered";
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
};

/** Compact tab in the draft hero strip (clock + timeline). */
export function DraftTradeRail({ readyCount, pendingCount, onOpen }: RailProps) {
  return (
    <div className={styles.heroTradeSlot}>
      <button
        type="button"
        className={styles.heroTab}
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
  onCounter?: (offerId: string, extraPicks: TradePickAsset[]) => void;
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
}: Props) {
  const liveOffers = offers.filter(isLiveOffer);
  const readyOffers = liveOffers.filter((o) =>
    isOfferActionableAtPick(o, currentPickIndex),
  );
  const pendingOffers = liveOffers.filter((o) =>
    isOfferPendingBeforeUserPick(o, currentPickIndex),
  );
  const acceptedOffers = offers.filter((o) => o.state === "accepted");
  const liveDisplay = [...readyOffers, ...pendingOffers];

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
            <button
              type="button"
              className={styles.closeBtn}
              aria-label="Close trades panel"
              onClick={() => onOpenChange(false)}
            >
              ×
            </button>
          </header>
          <div className={styles.panelBody}>
            {liveDisplay.length === 0 && acceptedOffers.length === 0 ? (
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
                          ? (extras) => onCounter(offer.id, extras)
                          : undefined
                      }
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