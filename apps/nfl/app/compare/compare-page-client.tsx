"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SizeRadarVs, FVGauge } from "@fp/ui";
import { fetchPlayerDetailClient, fetchProspectsClient } from "@/lib/api-client";
import { playerProfileRoute } from "@/lib/paths";
import type { PlayerDetail } from "@/lib/types";
import type { ProspectSummary } from "@/lib/types";
import { FpPageLoader } from "@/components/fp-page-loader";
import { ComparePicker } from "./compare-picker";

export function ComparePageClient() {
  const searchParams = useSearchParams();
  const slugA = searchParams.get("a")?.trim() || undefined;
  const slugB = searchParams.get("b")?.trim() || undefined;

  const [suggestions, setSuggestions] = useState<ProspectSummary[]>([]);
  const [playerA, setPlayerA] = useState<PlayerDetail | null>(null);
  const [playerB, setPlayerB] = useState<PlayerDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      const prospects = await fetchProspectsClient();
      if (!cancelled) {
        setSuggestions(prospects.slice(0, 10));
      }
      const [a, b] = await Promise.all([
        slugA ? fetchPlayerDetailClient(slugA) : Promise.resolve(null),
        slugB && slugB !== slugA ? fetchPlayerDetailClient(slugB) : Promise.resolve(null),
      ]);
      if (!cancelled) {
        setPlayerA(a);
        setPlayerB(b);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slugA, slugB]);

  const slotA =
    slugA && playerA
      ? {
          slug: slugA,
          fullName: playerA.fullName,
          position: playerA.position,
          school: playerA.school,
        }
      : null;
  const slotB =
    slugB && playerB
      ? {
          slug: slugB,
          fullName: playerB.fullName,
          position: playerB.position,
          school: playerB.school,
        }
      : null;

  if (loading && !playerA && !playerB) {
    return (
      <main className="mx-auto max-w-6xl px-7 py-4">
        <FpPageLoader variant="generic" caption="Compare" sub="Loading players" inline />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-7 py-8">
      <h1 className="text-2xl font-bold text-[var(--fp-gold-pale)]">Head-to-head</h1>
      <p className="mt-2 max-w-2xl text-sm text-[var(--fp-txt-muted)]">
        Size-interaction radar compares raw vs size-adjusted athleticism — comparison only.
      </p>

      <ComparePicker
        slugA={slugA}
        slugB={slugB}
        playerA={slotA}
        playerB={slotB}
        suggestions={suggestions}
      />

      {playerA && playerB ? (
        <>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <CompareCard player={playerA} />
            <CompareCard player={playerB} />
          </div>
          <div className="mt-8">
            <SizeRadarVs
              a={{
                name: playerA.fullName,
                labels: ["40", "Vert", "Agility", "Size", "Production"],
                raw: scoresVec(playerA, false),
                sizeAdjusted: scoresVec(playerA, true),
              }}
              b={{
                name: playerB.fullName,
                labels: ["40", "Vert", "Agility", "Size", "Production"],
                raw: scoresVec(playerB, false),
                sizeAdjusted: scoresVec(playerB, true),
              }}
            />
          </div>
        </>
      ) : (
        <p className="mt-8 text-[var(--fp-txt-muted)]">Choose two players above to compare.</p>
      )}
    </main>
  );
}

function CompareCard({ player }: { player: PlayerDetail }) {
  return (
    <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4 text-center">
      <Link
        href={playerProfileRoute(player.slug)}
        className="text-lg font-semibold text-[var(--fp-gold-bright)]"
      >
        {player.fullName}
      </Link>
      <p className="text-sm text-[var(--fp-txt-muted)]">
        {player.position} · {player.school}
      </p>
      <div className="mt-4 flex justify-center">
        <FVGauge value={player.fv.projected ?? 0} />
      </div>
    </div>
  );
}

function scoresVec(player: PlayerDetail, adj: boolean) {
  const pick = (key: string) =>
    player.scores.find((s) => s.metricKey.includes(key))?.[adj ? "sizeAdjusted" : "score"] ??
    55;
  return [pick("forty"), pick("vertical"), pick("cone") || pick("shuttle"), 65, pick("prod") || 60];
}