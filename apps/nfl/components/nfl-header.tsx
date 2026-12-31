"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { nflPublicAsset } from "@/lib/paths";
import styles from "./nfl-header.module.css";

/** Light ink on dark chrome — matches Flutter `FpMarkLogo` on dark backgrounds. */
const BRAND_LOGO = nflPublicAsset("/fp-icon-light.png");

const NAV = [
  { href: "/", label: "Big Board", active: (p: string) => p === "/" },
  {
    href: "/players/search",
    label: "Players",
    active: (p: string) => p === "/players/search" || p.startsWith("/players/"),
  },
  { href: "/compare", label: "Compare", active: (p: string) => p === "/compare" || p.startsWith("/compare/") },
  { href: "/mock-draft", label: "Mock Draft", active: (p: string) => p.startsWith("/mock-draft") },
  {
    href: "/historical",
    label: "Historical",
    active: (p: string) => p.startsWith("/historical"),
  },
] as const;

export function NflHeader() {
  const pathname = usePathname() ?? "/";
  const path = pathname.replace(/\/$/, "") || "/";

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand}>
          <span className={styles.logo}>
            <Image
              src={BRAND_LOGO}
              alt=""
              width={36}
              height={28}
              className={styles.logoImg}
              priority
              unoptimized
            />
          </span>
          <span className={styles.brandText}>Franchise Player</span>
        </Link>
        <nav className={styles.nav} aria-label="NFL site">
          {NAV.map((item) => {
            const on = item.active(path);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.navLink} ${on ? styles.navLinkOn : ""}`}
                aria-current={on ? "page" : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}