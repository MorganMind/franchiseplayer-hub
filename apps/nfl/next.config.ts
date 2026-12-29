import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/nfl";

const nextConfig: NextConfig = {
  basePath,
  transpilePackages: ["@fp/ui", "@fp/config"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
    ],
  },
};

export default nextConfig;