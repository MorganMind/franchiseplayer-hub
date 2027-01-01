import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/** Dev/SSR: serve profile shell for /players/:slug (Firebase uses hosting rewrites). */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const match = pathname.match(/^\/players\/([^/]+)\/?$/);
  if (!match) return NextResponse.next();
  const segment = match[1];
  if (!segment || segment === "search" || segment === "profile") {
    return NextResponse.next();
  }
  const url = request.nextUrl.clone();
  url.pathname = "/players/profile";
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/players/:path*"],
};