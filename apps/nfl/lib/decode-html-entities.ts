/** Decode HTML entities in API/display names (e.g. `Trey&#x27;Dez` → `Trey'Dez`). */
export function decodeHtmlEntities(text: string): string {
  if (!text.includes("&")) return text;
  let out = text;
  out = out.replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
    String.fromCodePoint(parseInt(hex, 16)),
  );
  out = out.replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)));
  return out
    .replace(/&apos;/g, "'")
    .replace(/&#0*39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function formatPlayerName(name: string): string {
  return decodeHtmlEntities(name).replace(/\s+/g, " ").trim();
}

/** First initial + remaining name (e.g. `Amon-Ra St. Brown` → `A. St. Brown`). */
export function formatPlayerNameBrief(name: string): string {
  const full = formatPlayerName(name);
  const parts = full.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return full;
  const firstChar = parts[0]!.replace(/^[^A-Za-z]*/, "").charAt(0);
  if (!firstChar) return parts.slice(1).join(" ");
  return `${firstChar}. ${parts.slice(1).join(" ")}`;
}

export function formatPlayerLastName(name: string): string {
  const full = formatPlayerName(name);
  const parts = full.split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1]! : full;
}