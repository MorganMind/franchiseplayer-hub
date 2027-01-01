import type { Metadata } from "next";
import { PlayerProfilePageClient } from "./player-profile-page-client";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Player profile — FP NFL",
  description: "Draft prospect and alumni FP Score profile.",
};

export default function PlayerProfileShellPage() {
  return <PlayerProfilePageClient />;
}