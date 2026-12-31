/** App routes — include basePath for plain <a href> (Next Link adds basePath itself). */

const BASE = (process.env.NEXT_PUBLIC_BASE_PATH ?? "/nfl").replace(/\/$/, "");

/** `public/` file URL (includes basePath). Use for `next/image` `src`. */
export function nflPublicAsset(assetPath: string): string {
  const segment = assetPath.startsWith("/") ? assetPath : `/${assetPath}`;
  return nflPath(segment);
}

export function nflPath(path: string): string {
  const segment = path.startsWith("/") ? path : `/${path}`;
  if (!BASE || BASE === "/") return segment;
  return `${BASE}${segment}`;
}

/** Plain `<a href>` — includes basePath. */
export function playerProfilePath(slug: string): string {
  return nflPath(`/players/${slug}`);
}

/** `next/link` href — omit basePath (Next adds it). */
export function playerProfileRoute(slug: string): string {
  return `/players/${slug}`;
}

export function playerSearchPath(): string {
  return nflPath("/players/search");
}