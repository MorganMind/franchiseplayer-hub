import type { Metadata } from "next";

import { getPlayersDirectoryFeatured } from "@/lib/api";
import { PlayersHubClient } from "./players-hub-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Players — FP NFL",
  description:
    "Search draft prospects and combine alumni. Consensus top prospects and 99+ FP profiles on one scale.",
};

export default async function PlayerSearchPage() {
  const featured = await getPlayersDirectoryFeatured();

  return (
    <main>
      <PlayersHubClient featured={featured} />
    </main>
  );
}