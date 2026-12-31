"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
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
] as const;

export function NflHeader() {
  const pathname = usePathname() ?? "/";
  const path = pathname.replace(/\/$/, "") || "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const navId = useId();

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <header className={`${styles.header} ${menuOpen ? styles.headerMenuOpen : ""}`}>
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

        <button
          type="button"
          className={styles.menuBtn}
          aria-expanded={menuOpen}
          aria-controls={navId}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className={styles.menuIcon} aria-hidden>
            <span className={styles.menuLine} />
            <span className={styles.menuLine} />
          </span>
        </button>

        <nav
          id={navId}
          className={`${styles.nav} ${menuOpen ? styles.navOpen : ""}`}
          aria-label="NFL site"
        >
          {NAV.map((item) => {
            const on = item.active(path);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.navLink} ${on ? styles.navLinkOn : ""}`}
                aria-current={on ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <button
        type="button"
        className={styles.navBackdrop}
        aria-label="Close menu"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />
    </header>
  );
}