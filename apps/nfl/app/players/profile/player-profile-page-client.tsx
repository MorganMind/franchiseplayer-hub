"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchPlayerDetailClient } from "@/lib/api-client";
import { buildPlayerProfileRenderProps } from "@/lib/player-profile-props";
import type { PlayerProfileRenderProps } from "@/lib/player-profile-props";
import { playerProfileRoute } from "@/lib/paths";
import { FpPageLoader } from "@/components/fp-page-loader";
import { PlayerProfileView } from "../player-profile-view";

function slugFromPathname(pathname: string): string | null {
  const match = pathname.match(/^\/players\/([^/]+)\/?$/);
  if (!match) return null;
  const slug = decodeURIComponent(match[1] ?? "");
  if (!slug || slug === "search" || slug === "profile") return null;
  return slug;
}

export function PlayerProfilePageClient() {
  const pathname = usePathname();
  const router = useRouter();
  const slug = useMemo(() => slugFromPathname(pathname), [pathname]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [render, setRender] = useState<PlayerProfileRenderProps | null>(null);

  const load = useCallback(async () => {
    if (!slug) {
      setRender(null);
      setError("Player not found.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const player = await fetchPlayerDetailClient(slug);
    if (!player) {
      setRender(null);
      setError("This profile isn’t available yet. Try search or the big board.");
      setLoading(false);
      return;
    }
    if (player.slug && player.slug !== slug) {
      router.replace(playerProfileRoute(player.slug));
      return;
    }
    setRender(buildPlayerProfileRenderProps(player, slug));
    setLoading(false);
  }, [slug, router]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !render) {
    return (
      <div className="min-h-screen bg-[var(--fp-page-bg)] px-5 py-6">
        <FpPageLoader variant="profile" caption="Player profile" sub="Loading measurables and scores" />
      </div>
    );
  }

  if (error && !render) {
    return (
      <div className="min-h-screen bg-[var(--fp-page-bg)] px-5 py-12">
        <p className="text-sm text-[var(--fp-txt-muted)]">{error}</p>
        <Link href="/players/search" className="mt-4 inline-block text-sm text-[var(--fp-gold-bright)]">
          Browse players
        </Link>
        <button
          type="button"
          onClick={() => void load()}
          className="ml-4 text-sm text-[var(--fp-gold-bright)]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!render) return null;
  return <PlayerProfileView {...render} />;
}