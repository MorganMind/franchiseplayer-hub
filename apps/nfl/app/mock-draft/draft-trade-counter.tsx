"use client";

import { useMemo, useState } from "react";
import type { TradeOffer, TradePickAsset } from "@/lib/draft-trade-types";
import type { DraftPickSlot } from "@/lib/mock-draft-engine";
import { upcomingPicksForTeam } from "@/lib/draft-trade-engine";
import {
  formatTradeAsset,
  resolveDraftClassYear,
  tradeSidesForUser,
} from "@/lib/draft-trade-display";
import styles from "./draft-trade-counter.module.css";

type Props = {
  offer: TradeOffer;
  order: DraftPickSlot[];
  fromPickIndex: number;
  onSubmit: (extraPicks: TradePickAsset[]) => void;
  onCancel: () => void;
};

function pickKey(a: TradePickAsset): string {
  return `${a.overall}-${a.yearsOut ?? 0}`;
}

export function DraftTradeCounter({
  offer,
  order,
  fromPickIndex,
  onSubmit,
  onCancel,
}: Props) {
  const year = resolveDraftClassYear(undefined, offer);
  const { youReceive, youSend } = tradeSidesForUser(offer);

  const addOnPicks = useMemo(() => {
    const inOffer = new Set(
      offer.give
        .filter((a): a is TradePickAsset => a.kind === "pick")
        .map(pickKey),
    );
    return upcomingPicksForTeam(offer.from_team, order, fromPickIndex).filter(
      (p) => !inOffer.has(pickKey(p)),
    );
  }, [offer.from_team, offer.give, fromPickIndex, order]);

  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const toggle = (p: TradePickAsset) => {
    const k = pickKey(p);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const sendCounter = () => {
    const extras = addOnPicks.filter((p) => selected.has(pickKey(p)));
    if (extras.length === 0 && addOnPicks.length > 0) {
      onSubmit([addOnPicks[0]]);
      return;
    }
    onSubmit(extras);
  };

  return (
    <div className={styles.counterPanel}>
      <p className={styles.counterLead}>
        You send{" "}
        <strong>{youSend.map((a) => formatTradeAsset(a, year)).join(", ")}</strong>
        . Ask for more from {offer.from_team}:
      </p>
      <p className={styles.counterRecv}>
        Currently receiving:{" "}
        {youReceive.map((a) => formatTradeAsset(a, year)).join(", ")}
      </p>
      {addOnPicks.length > 0 ? (
        <ul className={styles.pickList}>
          {addOnPicks.map((p) => {
            const k = pickKey(p);
            const on = selected.has(k);
            return (
              <li key={k}>
                <button
                  type="button"
                  className={on ? styles.pickOn : styles.pickBtn}
                  onClick={() => toggle(p)}
                >
                  + {formatTradeAsset(p, year)}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.counterHint}>
          No extra picks on the table — we&apos;ll push for a better package on
          the same terms.
        </p>
      )}
      <div className={styles.counterActions}>
        <button type="button" className={styles.send} onClick={sendCounter}>
          Send counter
        </button>
        <button type="button" className={styles.cancel} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}