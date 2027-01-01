"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { FP_COLOR_MODE_EVENT, isFpLightMode } from "@/lib/fp-color-mode";
import { nflPublicAsset } from "@/lib/paths";
import styles from "./nfl-header.module.css";

const BRAND_LOGO_DARK = nflPublicAsset("/fp-icon-light.png");
const BRAND_LOGO_LIGHT = nflPublicAsset("/fp-icon-dark.png");

const NAV = [
  {
    href: "/",
    label: "Mock Draft",
    active: (p: string) => p === "/" || p.startsWith("/mock-draft"),
  },
  {
    href: "/big-board",
    label: "Big Board",
    active: (p: string) => p === "/big-board",
  },
  {
    href: "/players/search",
    label: "Players",
    active: (p: string) => p === "/players/search" || p.startsWith("/players/"),
  },
  { href: "/compare", label: "Compare", active: (p: string) => p === "/compare" || p.startsWith("/compare/") },
] as const;

export function NflHeader() {
  const pathname = usePathname() ?? "/";
  const path = pathname.replace(/\/$/, "") || "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const [lightChrome, setLightChrome] = useState(false);
  const navId = useId();

  useEffect(() => {
    const sync = () => setLightChrome(isFpLightMode());
    sync();
    window.addEventListener(FP_COLOR_MODE_EVENT, sync);
    return () => window.removeEventListener(FP_COLOR_MODE_EVENT, sync);
  }, []);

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
              src={lightChrome ? BRAND_LOGO_LIGHT : BRAND_LOGO_DARK}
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