const SUPABASE_ORIGIN =
  process.env.NEXT_PUBLIC_FP_SUPABASE_URL?.replace(/\/$/, "") ??
  "https://qvgaoghojsmymfvwntfq.supabase.co";

const BUCKET = "player-headshots";

export type NflConference = "AFC" | "NFC";

/** Public AFC / NFC marks in the FP Supabase `player-headshots` bucket. */
export function conferenceLogoUrl(conf: NflConference): string {
  const file = conf === "AFC" ? "afc-logo.png" : "nfc-logo.png";
  return `${SUPABASE_ORIGIN}/storage/v1/object/public/${BUCKET}/conference-logos/${file}`;
}