import type { Metadata } from "next";

import { PlayerSearchClient } from "./player-search-client";

export const metadata: Metadata = {
  title: "Search players — FP NFL",
};

export default function PlayerSearchPage() {
  return (
    <main className="mx-auto max-w-6xl px-7 py-10">
      <h1 className="mb-2 text-2xl font-black tracking-tight">Find a player</h1>
      <p className="mb-8 text-sm text-[var(--fp-txt-muted)]">
        Draft prospects and combine alumni — same profiles, same FP Score scale.
      </p>
      <PlayerSearchClient />
    </main>
  );
}