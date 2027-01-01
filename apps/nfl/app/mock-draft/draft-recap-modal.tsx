"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import type { ProspectSummary } from "@/lib/types";
import type { DraftPickSlot, MockPick, MockTeam } from "@/lib/mock-draft-engine";
import type { TradeOffer } from "@/lib/draft-trade-types";
import { formatPlayerName } from "@/lib/decode-html-entities";
import {
  formatTradeAsset,
  resolveDraftClassYear,
} from "@/lib/draft-trade-display";
import styles from "./draft-recap-modal.module.css";
import roomStyles from "./mock-draft-room.module.css";
import { isCompensatoryPickSlot } from "@/lib/draft-pick-meta";

type Tab = "picks" | "trades";

type Props = {
  open: boolean;
  onClose: () => void;
  picks: MockPick[];
  baseOrder: DraftPickSlot[];
  activeOrder: DraftPickSlot[];
  teams: MockTeam[];
  prospectBySlug: Map<string, ProspectSummary>;
  tradeOffers: TradeOffer[];
  completedTrades?: TradeOffer[];
  draftClassYear?: number;
  initialTab?: Tab;
  onShare?: () => void;
  shareBusy?: boolean;
};

function TeamLogo({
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
        width={36}
        height={36}
        className={className ?? styles.logo}
        unoptimized
      />
    );
  }
  return <div className={styles.logoMono}>{abbr}</div>;
}

function RecapTradeMark({
  fromAbbr,
  toAbbr,
  teams,
}: {
  fromAbbr: string;
  toAbbr: string;
  teams: MockTeam[];
}) {
  const from = teams.find((t) => t.abbr.toUpperCase() === fromAbbr.toUpperCase());
  const to = teams.find((t) => t.abbr.toUpperCase() === toAbbr.toUpperCase());
  return (
    <div
      className={styles.tradeMark}
      title={`Traded from ${from?.name ?? fromAbbr} to ${to?.name ?? toAbbr}`}
      aria-label={`Pick traded from ${fromAbbr} to ${toAbbr}`}
    >
      {from?.logoUrl ? (
        <Image
          src={from.logoUrl}
          alt=""
          width={17}
          height={17}
          className={styles.tradeLogo}
          unoptimized
        />
      ) : (
        <span className={styles.tradeLogoMono}>{fromAbbr}</span>
      )}
      <svg className={styles.tradeArrows} viewBox="0 0 18 12" aria-hidden>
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
      {to?.logoUrl ? (
        <Image
          src={to.logoUrl}
          alt=""
          width={17}
          height={17}
          className={styles.tradeLogo}
          unoptimized
        />
      ) : (
        <span className={styles.tradeLogoMono}>{toAbbr}</span>
      )}
    </div>
  );
}

function offerTouchesTeam(offer: TradeOffer, abbr: string): boolean {
  const u = abbr.toUpperCase();
  if (offer.from_team.toUpperCase() === u || offer.to_team.toUpperCase() === u) {
    return true;
  }
  return [...offer.give, ...offer.get].some(
    (a) => a.kind === "pick" && a.ownerAbbr.toUpperCase() === u,
  );
}

export function DraftRecapModal({
  open,
  onClose,
  picks,
  baseOrder,
  activeOrder,
  teams,
  prospectBySlug,
  tradeOffers,
  completedTrades = [],
  draftClassYear,
  initialTab = "picks",
  onShare,
  shareBusy = false,
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [teamAbbr, setTeamAbbr] = useState<string>("ALL");
  const year = resolveDraftClassYear(draftClassYear);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [initialTab, onClose, open]);

  const teamOptions = useMemo(() => {
    const sorted = [...teams].sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
  }, [teams]);

  const acceptedTrades = useMemo(() => {
    const byId = new Map<string, TradeOffer>();
    for (const o of completedTrades) {
      if (o.state === "accepted") byId.set(o.id, o);
    }
    for (const o of tradeOffers) {
      if (o.state === "accepted") byId.set(o.id, o);
    }
    return [...byId.values()].sort(
      (a, b) => a.target_pick_index - b.target_pick_index,
    );
  }, [completedTrades, tradeOffers]);

  const filteredPicks = useMemo(() => {
    if (teamAbbr === "ALL") return picks;
    const u = teamAbbr.toUpperCase();
    return picks.filter((p) => p.teamAbbr.toUpperCase() === u);
  }, [picks, teamAbbr]);

  const filteredTrades = useMemo(() => {
    if (teamAbbr === "ALL") return acceptedTrades;
    return acceptedTrades.filter((o) => offerTouchesTeam(o, teamAbbr));
  }, [acceptedTrades, teamAbbr]);

  if (!open) return null;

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
        aria-modal
        aria-labelledby="draft-recap-title"
      >
        <header className={styles.hd}>
          <div className={styles.titleRow}>
            <h2 id="draft-recap-title" className={styles.title}>
              Draft recap
            </h2>
            <div className={styles.titleActions}>
              {onShare ? (
                <button
                  type="button"
                  className={styles.shareBtn}
                  disabled={shareBusy}
                  onClick={() => void onShare()}
                >
                  {shareBusy ? "Saving…" : "Share"}
                </button>
              ) : null}
              <button
                type="button"
                className={styles.close}
                aria-label="Close draft recap"
                onClick={onClose}
              >
                ×
              </button>
            </div>
          </div>
          <div className={styles.toolbar}>
            <div className={styles.seg} role="tablist" aria-label="Recap view">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "picks"}
                className={tab === "picks" ? styles.segOn : undefined}
                onClick={() => setTab("picks")}
              >
                Picks
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "trades"}
                className={tab === "trades" ? styles.segOn : undefined}
                onClick={() => setTab("trades")}
              >
                Trades
                {acceptedTrades.length > 0 ? ` (${acceptedTrades.length})` : ""}
              </button>
            </div>
            <label className={styles.teamFilter}>
              <span className="sr-only">Filter by team</span>
              <select
                value={teamAbbr}
                onChange={(e) => setTeamAbbr(e.target.value)}
                aria-label="Filter by team"
              >
                <option value="ALL">All teams</option>
                {teamOptions.map((t) => (
                  <option key={t.id} value={t.abbr}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {tab === "picks" && acceptedTrades.length > 0 ? (
            <button
              type="button"
              className={styles.tradesLink}
              onClick={() => setTab("trades")}
            >
              View all trades ({acceptedTrades.length})
            </button>
          ) : null}
        </header>

        <div className={styles.body}>
          {tab === "picks" ? (
            filteredPicks.length === 0 ? (
              <p className={styles.empty}>No picks for this filter.</p>
            ) : (
              filteredPicks.map((pick) => {
                const idx = pick.pickIndex;
                const pl = prospectBySlug.get(pick.slug);
                const team = teams.find((t) => t.id === pick.teamId);
                const origAbbr = baseOrder[idx]?.teamAbbr;
                const slotAbbr = activeOrder[idx]?.teamAbbr;
                const pickTraded =
                  Boolean(origAbbr && slotAbbr) &&
                  origAbbr!.toUpperCase() !== slotAbbr!.toUpperCase();
                const isCompPick =
                  pick.compensatory ??
                  activeOrder[idx]?.compensatory ??
                  isCompensatoryPickSlot(pick.pick);
                return (
                  <div key={`${pick.overall}-${pick.slug}`} className={styles.pickRow}>
                    <div className={styles.pickMetaCol}>
                      <span className={styles.pickOverall}>#{pick.overall}</span>
                      <span className={styles.pickRound}>
                        R{pick.round}
                        {isCompPick ? (
                          <span
                            className={roomStyles.compPickBadge}
                            title="Compensatory selection"
                          >
                            {" "}
                            Comp
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <TeamLogo abbr={team?.abbr ?? pick.teamAbbr} logoUrl={team?.logoUrl} />
                    <div className={styles.pickMetaCol}>
                      <span className={styles.pickWho}>{team?.name ?? pick.teamAbbr}</span>
                      <span className={styles.pickName}>
                        {formatPlayerName(pl?.fullName ?? pick.name)}
                      </span>
                      <span className={styles.pickSub}>
                        {pl?.position ?? "—"}
                        {pl?.school ? ` · ${pl.school}` : ""}
                      </span>
                    </div>
                    <div className={styles.tradeSlot}>
                      {pickTraded && origAbbr && slotAbbr ? (
                        <RecapTradeMark
                          fromAbbr={origAbbr}
                          toAbbr={slotAbbr}
                          teams={teams}
                        />
                      ) : null}
                    </div>
                  </div>
                );
              })
            )
          ) : filteredTrades.length === 0 ? (
            <p className={styles.empty}>
              {acceptedTrades.length === 0
                ? "No trades were completed in this draft."
                : "No trades match this team filter."}
            </p>
          ) : (
            filteredTrades.map((offer) => {
              const fromName =
                teams.find(
                  (t) => t.abbr.toUpperCase() === offer.from_team.toUpperCase(),
                )?.name ?? offer.from_team;
              const toName =
                teams.find(
                  (t) => t.abbr.toUpperCase() === offer.to_team.toUpperCase(),
                )?.name ?? offer.to_team;
              const gives = offer.give.map((a) => formatTradeAsset(a, year)).join(", ");
              const gets = offer.get.map((a) => formatTradeAsset(a, year)).join(", ");
              return (
                <article key={offer.id} className={styles.tradeRow}>
                  <div className={styles.tradeHd}>
                    <span className={styles.tradeTeams}>
                      {fromName} ↔ {toName}
                    </span>
                  </div>
                  <p className={styles.tradeLine}>
                    <b>{offer.from_team}</b> sent {gives || "—"}
                  </p>
                  <p className={styles.tradeLine}>
                    <b>{offer.to_team}</b> sent {gets || "—"}
                  </p>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}