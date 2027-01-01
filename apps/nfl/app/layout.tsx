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

const themeBootScript = `(function(){try{var k=${JSON.stringify("fp-nfl-color-mode")};var v=localStorage.getItem(k);var lk=${JSON.stringify("fp-nfl-color-palette")};if(v!=="light"&&v!=="dark"){var leg=localStorage.getItem(lk);if(leg==="quartz"){v="light";try{localStorage.setItem(k,"light");localStorage.removeItem(lk);}catch(e2){}}}if(v==="light"){document.documentElement.dataset.theme="light";document.documentElement.style.colorScheme="light";}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className={`${inter.variable} ${jetbrains.variable} antialiased`}>
        <NflSiteChrome>{children}</NflSiteChrome>
      </body>
    </html>
  );
}