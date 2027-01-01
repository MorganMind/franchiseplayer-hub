"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import type { TradeOffer, TradePickAsset } from "@/lib/draft-trade-types";
import type { DraftPickSlot } from "@/lib/mock-draft-engine";
import { counterAddOnPicksForTeam } from "@/lib/draft-trade-engine";
import {
  formatTradeAsset,
  resolveDraftClassYear,
} from "@/lib/draft-trade-display";
import { tradeAssetsValue } from "@/lib/draft-trade-valuation";

import styles from "./draft-trade-counter.module.css";

export type TradeCounterPayload = {
  userGives: TradePickAsset[];
  userGets: TradePickAsset[];
};

type Props = {
  offer: TradeOffer;
  order: DraftPickSlot[];
  fromPickIndex: number;
  userPickIndex: number;
  onSubmit: (payload: TradeCounterPayload) => void;
  onCancel: () => void;
};

function pickKey(a: TradePickAsset): string {
  return `${a.overall}-${a.yearsOut ?? 0}`;
}

function sortCounterPicks(picks: TradePickAsset[]): TradePickAsset[] {
  return [...picks].sort((a, b) => {
    const ya = a.yearsOut ?? 0;
    const yb = b.yearsOut ?? 0;
    if (ya !== yb) return ya - yb;
    if (a.round !== b.round) return a.round - b.round;
    return a.overall - b.overall;
  });
}

/** Deal picks + add-ons in one list, chronological — not base-first. */
function mergeCounterPickOptions(
  base: TradePickAsset[],
  addOns: TradePickAsset[],
): TradePickAsset[] {
  const seen = new Set<string>();
  const merged: TradePickAsset[] = [];
  for (const p of [...base, ...addOns]) {
    const k = pickKey(p);
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(p);
  }
  return sortCounterPicks(merged);
}

function picksFromOffer(
  assets: TradeOffer["give"],
): TradePickAsset[] {
  return assets.filter((a): a is TradePickAsset => a.kind === "pick");
}

export function DraftTradeCounter({
  offer,
  order,
  fromPickIndex,
  userPickIndex,
  onSubmit,
  onCancel,
}: Props) {
  const year = resolveDraftClassYear(undefined, offer);

  const theirBase = useMemo(() => picksFromOffer(offer.give), [offer.give]);
  const yourBase = useMemo(() => picksFromOffer(offer.get), [offer.get]);
  const anchorPick = yourBase[0];
  const anchorKey = anchorPick ? pickKey(anchorPick) : "";

  const theirAddOns = useMemo(() => {
    if (!anchorPick) return [];
    return counterAddOnPicksForTeam(
      offer.from_team,
      order,
      fromPickIndex,
      theirBase,
      anchorPick,
    );
  }, [anchorPick, fromPickIndex, offer.from_team, order, theirBase]);

  const yourAddOns = useMemo(() => {
    if (!anchorPick) return [];
    return counterAddOnPicksForTeam(
      offer.to_team,
      order,
      userPickIndex,
      yourBase,
      anchorPick,
    );
  }, [anchorPick, offer.to_team, order, userPickIndex, yourBase]);

  const yourPickList = useMemo(
    () => mergeCounterPickOptions(yourBase, yourAddOns),
    [yourAddOns, yourBase],
  );
  const theirPickList = useMemo(
    () => mergeCounterPickOptions(theirBase, theirAddOns),
    [theirAddOns, theirBase],
  );

  const [receiveOn, setReceiveOn] = useState<Set<string>>(() =>
    new Set(theirBase.map(pickKey)),
  );
  const [sendOn, setSendOn] = useState<Set<string>>(() =>
    new Set(yourBase.map(pickKey)),
  );

  const toggle = (
    set: Dispatch<SetStateAction<Set<string>>>,
    p: TradePickAsset,
    locked?: boolean,
  ) => {
    if (locked) return;
    const k = pickKey(p);
    set((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const collectPicks = (
    base: TradePickAsset[],
    addOns: TradePickAsset[],
    selected: Set<string>,
  ): TradePickAsset[] => {
    const out: TradePickAsset[] = [];
    const seen = new Set<string>();
    for (const p of [...base, ...addOns]) {
      const k = pickKey(p);
      if (!selected.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(p);
    }
    return out;
  };

  const chartId = offer.engine.chart;

  const sendTotal = useMemo(() => {
    const picks = collectPicks(yourBase, yourAddOns, sendOn);
    return Math.round(tradeAssetsValue(picks, { chartId }));
  }, [chartId, sendOn, yourAddOns, yourBase]);

  const receiveTotal = useMemo(() => {
    const picks = collectPicks(theirBase, theirAddOns, receiveOn);
    return Math.round(tradeAssetsValue(picks, { chartId }));
  }, [chartId, receiveOn, theirAddOns, theirBase]);

  const sendCounter = () => {
    const userGets = collectPicks(theirBase, theirAddOns, receiveOn);
    const userGives = collectPicks(yourBase, yourAddOns, sendOn);
    if (anchorKey && !sendOn.has(anchorKey)) {
      return;
    }
    if (userGets.length === 0 || userGives.length === 0) return;
    onSubmit({ userGives, userGets });
  };

  const renderPickRow = (
    p: TradePickAsset,
    selected: Set<string>,
    onToggle: () => void,
    locked: boolean,
  ) => {
    const k = pickKey(p);
    const on = selected.has(k);
    return (
      <li key={k}>
        <button
          type="button"
          className={on ? styles.pickOn : styles.pickBtn}
          onClick={onToggle}
          disabled={locked && on}
          aria-pressed={on}
        >
          {on ? "✓ " : "○ "}
          {formatTradeAsset(p, year)}
          {locked ? " · slot" : ""}
        </button>
      </li>
    );
  };

  return (
    <div className={styles.counterPanel}>
      <div className={styles.counterCols}>
        <div className={styles.counterCol}>
          <div className={styles.counterColHead}>
            <span className={styles.counterColLabel}>Send</span>
            <span className={styles.counterColValue}>{sendTotal}</span>
          </div>
          <ul className={styles.pickList}>
            {yourPickList.map((p) => {
              const locked = pickKey(p) === anchorKey;
              return renderPickRow(
                p,
                sendOn,
                () => toggle(setSendOn, p, locked),
                locked,
              );
            })}
          </ul>
        </div>

        <div className={styles.counterCol}>
          <div className={styles.counterColHead}>
            <span className={styles.counterColLabel}>Receive</span>
            <span className={styles.counterColValue}>{receiveTotal}</span>
          </div>
          <ul className={styles.pickList}>
            {theirPickList.map((p) =>
              renderPickRow(p, receiveOn, () => toggle(setReceiveOn, p), false),
            )}
          </ul>
        </div>
      </div>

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