import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/nfl";

type RemotePattern = NonNullable<NextConfig["images"]> extends {
  remotePatterns?: (infer P)[];
}
  ? P
  : never;

function apiImagePatterns(): RemotePattern[] {
  const defaults: RemotePattern[] = [
    { protocol: "https", hostname: "**" },
    {
      protocol: "https",
      hostname: "a.espncdn.com",
      pathname: "/i/headshots/college-football/**",
    },
    {
      protocol: "http",
      hostname: "localhost",
      port: "8000",
      pathname: "/api/v1/**",
    },
    {
      protocol: "http",
      hostname: "127.0.0.1",
      port: "8000",
      pathname: "/api/v1/**",
    },
  ];
  const raw = process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "");
  if (!raw) return defaults;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return defaults;
    const pattern: RemotePattern = {
      protocol: u.protocol.replace(":", "") as "http" | "https",
      hostname: u.hostname,
      pathname: `${u.pathname.replace(/\/$/, "")}/**`,
    };
    if (u.port) pattern.port = u.port;
    return [...defaults, pattern];
  } catch {
    return defaults;
  }
}

const firebaseStaticExport = process.env.FP_NFL_FIREBASE_EXPORT === "1";

const nextConfig: NextConfig = {
  basePath,
  output: firebaseStaticExport ? "export" : undefined,
  transpilePackages: ["@fp/ui", "@fp/config"],
  images: {
    unoptimized: firebaseStaticExport,
    remotePatterns: apiImagePatterns(),
  },
};

export default nextConfig;