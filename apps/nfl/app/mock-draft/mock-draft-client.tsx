"use client";

import { useMemo, useState } from "react";
import type { ProspectSummary } from "@/lib/types";

const ROUNDS = 7;
const PICKS_PER_ROUND = 32;

type Team = { id: string; abbr: string; name: string; draftOrderSlot?: number; needs: { positionGroup: string; needScore: number }[] };

type Props = {
  prospects: ProspectSummary[];
  teams: Team[];
};

export function MockDraftClient({ prospects, teams }: Props) {
  const [userTeamId, setUserTeamId] = useState(teams[0]?.id ?? "");
  const [picks, setPicks] = useState<{ round: number; pick: number; teamAbbr: string; slug: string; name: string }[]>([]);
  const [done, setDone] = useState(false);

  const available = useMemo(() => {
    const taken = new Set(picks.map((p) => p.slug));
    return prospects.filter((p) => !taken.has(p.slug));
  }, [picks, prospects]);

  const order = useMemo(
    () => [...teams].sort((a, b) => (a.draftOrderSlot ?? 99) - (b.draftOrderSlot ?? 99)),
    [teams],
  );

  const currentPickIndex = picks.length;
  const round = Math.floor(currentPickIndex / Math.min(order.length, PICKS_PER_ROUND)) + 1;
  const pickInRound = (currentPickIndex % Math.min(order.length, PICKS_PER_ROUND)) + 1;
  const onClock = order[currentPickIndex % order.length];

  function aiPick(team: Team) {
    const needMap = Object.fromEntries(team.needs.map((n) => [n.positionGroup, n.needScore]));
    const ranked = [...available].sort((a, b) => {
      const needA = needMap[a.positionGroup] ?? 40;
      const needB = needMap[b.positionGroup] ?? 40;
      const scoreA = (a.fvProjected ?? 50) * 0.65 + needA * 0.35;
      const scoreB = (b.fvProjected ?? 50) * 0.65 + needB * 0.35;
      return scoreB - scoreA;
    });
    return ranked[0];
  }

  function makePick(slug: string) {
    if (!onClock || !slug || done) return;
    const p = prospects.find((x) => x.slug === slug);
    if (!p) return;
    setPicks((prev) => [
      ...prev,
      {
        round,
        pick: pickInRound,
        teamAbbr: onClock.abbr,
        slug: p.slug,
        name: p.fullName,
      },
    ]);
    if (picks.length + 1 >= ROUNDS * order.length) setDone(true);
  }

  function advanceAi() {
    if (!onClock || done || available.length === 0) return;
    if (onClock.id === userTeamId) return;
    const choice = aiPick(onClock);
    if (choice) makePick(choice.slug);
  }

  const grade =
    picks
      .filter((p) => p.teamAbbr === teams.find((t) => t.id === userTeamId)?.abbr)
      .reduce((sum, p) => {
        const prospect = prospects.find((x) => x.slug === p.slug);
        return sum + (prospect?.fvProjected ?? 0);
      }, 0) / 10;

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
      <section className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4">
        <p className="text-xs uppercase tracking-wide text-[var(--fp-gold-muted)]">On the clock</p>
        <p className="mt-1 text-xl font-bold text-[var(--fp-gold-bright)]">
          {done ? "Draft complete" : `${onClock?.abbr ?? "—"} — Round ${round}, Pick ${pickInRound}`}
        </p>
        {!done && onClock?.id !== userTeamId ? (
          <button
            type="button"
            onClick={advanceAi}
            className="mt-4 rounded-lg bg-[var(--fp-gold)] px-4 py-2 text-sm font-semibold text-[var(--fp-bg)]"
          >
            Sim next pick
          </button>
        ) : null}
        {done ? (
          <p className="mt-4 font-mono text-[var(--fp-gold-pale)]">Class grade: {grade.toFixed(1)}</p>
        ) : null}
        <ol className="mt-6 max-h-96 space-y-1 overflow-y-auto text-sm">
          {picks.map((p, i) => (
            <li key={i} className="flex justify-between border-b border-[var(--fp-border)] py-1">
              <span className="font-mono text-[var(--fp-txt-muted)]">
                {p.round}.{p.pick}
              </span>
              <span>{p.teamAbbr}</span>
              <span className="text-[var(--fp-gold-bright)]">{p.name}</span>
            </li>
          ))}
        </ol>
      </section>

      <aside className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4">
        <label className="text-xs text-[var(--fp-txt-muted)]">Your team</label>
        <select
          className="mt-1 w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-bg)] p-2 text-sm"
          value={userTeamId}
          onChange={(e) => setUserTeamId(e.target.value)}
        >
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <h3 className="mt-4 text-xs uppercase tracking-wide text-[var(--fp-gold-muted)]">Best available</h3>
        <ul className="mt-2 space-y-2">
          {available.slice(0, 8).map((p) => (
            <li key={p.slug}>
              <button
                type="button"
                disabled={done || onClock?.id !== userTeamId}
                onClick={() => makePick(p.slug)}
                className="w-full rounded-lg border border-[var(--fp-border)] px-2 py-2 text-left text-sm hover:border-[var(--fp-gold)] disabled:opacity-40"
              >
                <span className="font-mono text-[var(--fp-gold-bright)]">
                  {p.fvProjected?.toFixed(1)}
                </span>{" "}
                {p.fullName}{" "}
                <span className="text-[var(--fp-txt-muted)]">{p.position}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
