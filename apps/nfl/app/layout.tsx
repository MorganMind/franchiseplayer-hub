import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { NflSiteChrome } from "@/components/nfl-site-chrome";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: {
    default: "NFL Draft Intelligence | Franchise Player",
    template: "%s | Franchise Player NFL",
  },
  description:
    "FP Score, measurables, and draft tools for NFL prospects — built for shareable, SEO-first discovery.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${jetbrains.variable} antialiased`}>
        <NflSiteChrome>{children}</NflSiteChrome>
      </body>
    </html>
  );
}