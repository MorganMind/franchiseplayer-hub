"use client";

import { useMemo, useState } from "react";
import type { TradeCounterProposal, TradePickAsset } from "@/lib/draft-trade-types";
import type { DraftPickSlot, MockTeam } from "@/lib/mock-draft-engine";
import {
  counterAddOnPicksForTeam,
  nextPickIndexForTeam,
  upcomingPicksForTeam,
} from "@/lib/draft-trade-engine";
import {
  formatTradeAsset,
  resolveDraftClassYear,
} from "@/lib/draft-trade-display";
import { tradeAssetsValue } from "@/lib/draft-trade-valuation";
import { DEFAULT_TRADE_CHART_ID } from "@/lib/draft-charts";

import styles from "./draft-trade-counter.module.css";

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

function mergePickOptions(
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

function pickListForTeam(
  teamAbbr: string,
  order: DraftPickSlot[],
  teamPickIndex: number,
  anchor: TradePickAsset | null,
): TradePickAsset[] {
  const base = upcomingPicksForTeam(teamAbbr, order, teamPickIndex);
  if (!anchor) return sortCounterPicks(base);
  const addOns = counterAddOnPicksForTeam(
    teamAbbr,
    order,
    teamPickIndex,
    [],
    anchor,
  );
  return mergePickOptions(base, addOns);
}

type Props = {
  teams: MockTeam[];
  userTeam: MockTeam;
  userControlledTeamIds: Set<string>;
  order: DraftPickSlot[];
  currentPickIndex: number;
  draftClassYear?: number;
  onSubmit: (partnerAbbr: string, payload: TradeCounterProposal) => void;
  onCancel: () => void;
};

export function DraftTradePropose({
  teams,
  userTeam,
  userControlledTeamIds,
  order,
  currentPickIndex,
  draftClassYear,
  onSubmit,
  onCancel,
}: Props) {
  const userNextIdx = useMemo(
    () => nextPickIndexForTeam(userTeam.abbr, order, currentPickIndex),
    [currentPickIndex, order, userTeam.abbr],
  );

  const userSlot = useMemo(
    () => (userNextIdx >= 0 ? order[userNextIdx] : undefined),
    [order, userNextIdx],
  );

  const userAnchor = useMemo((): TradePickAsset | null => {
    if (!userSlot) return null;
    return {
      kind: "pick",
      overall: userSlot.overall,
      round: userSlot.round,
      ownerAbbr: userTeam.abbr,
      yearsOut: 0,
    };
  }, [userSlot, userTeam.abbr]);

  const partnerOptions = useMemo(
    () =>
      teams
        .filter((t) => !userControlledTeamIds.has(t.id))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [teams, userControlledTeamIds],
  );

  const [partnerAbbr, setPartnerAbbr] = useState(
    () => partnerOptions[0]?.abbr ?? "",
  );

  const partnerTeam = useMemo(
    () =>
      teams.find((t) => t.abbr.toUpperCase() === partnerAbbr.toUpperCase()) ??
      null,
    [partnerAbbr, teams],
  );

  const partnerPickIndex = useMemo(() => {
    if (!partnerTeam) return -1;
    return nextPickIndexForTeam(partnerTeam.abbr, order, currentPickIndex);
  }, [currentPickIndex, order, partnerTeam]);

  const yourPickList = useMemo(() => {
    if (userNextIdx < 0) return [];
    return pickListForTeam(userTeam.abbr, order, userNextIdx, userAnchor);
  }, [order, userAnchor, userNextIdx, userTeam.abbr]);

  const theirPickList = useMemo(() => {
    if (!partnerTeam || partnerPickIndex < 0) return [];
    const anchor = userAnchor ?? yourPickList[0] ?? null;
    return pickListForTeam(
      partnerTeam.abbr,
      order,
      partnerPickIndex,
      anchor,
    );
  }, [
    order,
    partnerPickIndex,
    partnerTeam,
    userAnchor,
    yourPickList,
  ]);

  const [sendOn, setSendOn] = useState<Set<string>>(() => new Set());
  const [receiveOn, setReceiveOn] = useState<Set<string>>(() => new Set());

  const toggle = (key: string, selected: Set<string>, set: (s: Set<string>) => void) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    set(next);
  };

  const collect = (list: TradePickAsset[], selected: Set<string>) =>
    list.filter((p) => selected.has(pickKey(p)));

  const year = resolveDraftClassYear(draftClassYear);

  const sendPicks = collect(yourPickList, sendOn);
  const receivePicks = collect(theirPickList, receiveOn);
  const sendTotal = Math.round(
    tradeAssetsValue(sendPicks, { chartId: DEFAULT_TRADE_CHART_ID }),
  );
  const receiveTotal = Math.round(
    tradeAssetsValue(receivePicks, { chartId: DEFAULT_TRADE_CHART_ID }),
  );

  const canSubmit =
    partnerTeam != null &&
    userNextIdx >= 0 &&
    sendPicks.length > 0 &&
    receivePicks.length > 0;

  const submit = () => {
    if (!canSubmit || !partnerTeam) return;
    onSubmit(partnerTeam.abbr, {
      userGives: sendPicks,
      userGets: receivePicks,
    });
  };

  if (userNextIdx < 0) {
    return (
      <div className={styles.counterPanel}>
        <p className={styles.proposeHint}>
          No upcoming picks left on your draft card.
        </p>
        <button type="button" className={styles.cancel} onClick={onCancel}>
          Close
        </button>
      </div>
    );
  }

  return (
    <div className={styles.counterPanel}>
      <label className={styles.proposePartner}>
        <span className={styles.proposePartnerLabel}>Trade partner</span>
        <select
          value={partnerAbbr}
          onChange={(e) => {
            setPartnerAbbr(e.target.value);
            setReceiveOn(new Set());
          }}
          aria-label="Trade partner team"
        >
          {partnerOptions.map((t) => (
            <option key={t.id} value={t.abbr}>
              {t.name}
            </option>
          ))}
        </select>
      </label>

      <div className={styles.counterCols}>
        <div className={styles.counterCol}>
          <div className={styles.counterColHead}>
            <span className={styles.counterColLabel}>Send</span>
            <span className={styles.counterColValue}>{sendTotal}</span>
          </div>
          <ul className={styles.pickList}>
            {yourPickList.map((p) => {
              const k = pickKey(p);
              const on = sendOn.has(k);
              return (
                <li key={k}>
                  <button
                    type="button"
                    className={on ? styles.pickOn : styles.pickBtn}
                    onClick={() => toggle(k, sendOn, setSendOn)}
                    aria-pressed={on}
                  >
                    {on ? "✓ " : "○ "}
                    {formatTradeAsset(p, year)}
                  </button>
                </li>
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
            {theirPickList.map((p) => {
              const k = pickKey(p);
              const on = receiveOn.has(k);
              return (
                <li key={k}>
                  <button
                    type="button"
                    className={on ? styles.pickOn : styles.pickBtn}
                    onClick={() => toggle(k, receiveOn, setReceiveOn)}
                    aria-pressed={on}
                  >
                    {on ? "✓ " : "○ "}
                    {formatTradeAsset(p, year)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className={styles.counterActions}>
        <button
          type="button"
          className={styles.send}
          onClick={submit}
          disabled={!canSubmit}
        >
          Add offer
        </button>
        <button type="button" className={styles.cancel} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}