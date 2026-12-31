"use client";

import { useCallback, useMemo, useState } from "react";

import { FrameGlyph, type FrameGlyphProps } from "@fp/ui";
import type { CompItem, ScoreBarRow } from "@fp/ui";
import type { FrameChartConfig } from "@/lib/frameByPosition";
import { athleticRadar, measScoreRows } from "@/lib/playerDisplay";
import type { PlayerDetail } from "@/lib/types";

import { CompsWithOverlay, OVERLAY_COLORS } from "./comps-with-overlay";

const API_BASE =
  process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
  "http://localhost:8000/api/v1";

type OverlayLayer = {
  slug: string;
  fullName: string;
  heightIn: number;
  weightLb: number;
  athletic: number[];
  color: string;
};

type Props = {
  heightIn: number;
  weightLb: number;
  radar: number[];
  frameChart: FrameChartConfig;
  comps: CompItem[];
  caption?: string;
};

export function FrameAthleticismSection({
  heightIn,
  weightLb,
  radar,
  frameChart,
  comps,
  caption,
}: Props) {
  const [overlays, setOverlays] = useState<OverlayLayer[]>([]);
  const activeSlugs = useMemo(() => new Set(overlays.map((o) => o.slug)), [overlays]);

  const toggleOverlay = useCallback(
    async (slug: string) => {
      let removed = false;
      setOverlays((prev) => {
        if (prev.some((o) => o.slug === slug)) {
          removed = true;
          return prev.filter((o) => o.slug !== slug);
        }
        return prev;
      });
      if (removed) return;

      const idx = comps.findIndex((c) => c.slug === slug);
      const color = OVERLAY_COLORS[idx >= 0 ? idx % OVERLAY_COLORS.length : 0];

      try {
        const res = await fetch(`${API_BASE}/nfl/players/${slug}`);
        if (!res.ok) return;
        const body = (await res.json()) as { data?: PlayerDetail };
        const player = body.data;
        if (!player) return;

        const measRows: ScoreBarRow[] = measScoreRows(player);
        const compRadar = athleticRadar(player, measRows);
        const h = player.heightIn ?? (player.positionGroup === "QB" ? 75 : 72);
        const w = player.weightLb ?? (player.positionGroup === "QB" ? 221 : 210);

        setOverlays((prev) => {
          if (prev.some((o) => o.slug === slug)) return prev;
          return [
            ...prev,
            {
              slug,
              fullName: player.fullName,
              heightIn: h,
              weightLb: w,
              athletic: compRadar,
              color,
            },
          ];
        });
      } catch {
        /* ignore */
      }
    },
    [comps],
  );

  const glyphOverlays: NonNullable<FrameGlyphProps["overlays"]> = overlays.map((o) => ({
    heightIn: o.heightIn,
    weightLb: o.weightLb,
    athletic: o.athletic,
    color: o.color,
    label: o.fullName.split(" ").pop(),
  }));

  return (
    <div className="grid items-start gap-8 max-[900px]:grid-cols-1 md:grid-cols-[minmax(340px,1.35fr)_minmax(260px,1fr)]">
      <div className="flex justify-center md:justify-start">
        <FrameGlyph
          heightIn={heightIn}
          weightLb={weightLb}
          athletic={radar}
          displayWidth={450}
          overlays={glyphOverlays}
          {...frameChart}
          caption={caption}
        />
      </div>
      <CompsWithOverlay comps={comps} activeOverlays={activeSlugs} onToggleOverlay={toggleOverlay} />
    </div>
  );
}