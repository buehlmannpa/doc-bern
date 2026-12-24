"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import type { SiteTheme } from "@/lib/site-themes";

// Die Deko wird nur geladen, wenn das Theme eingeschaltet ist
const Christmas = dynamic(() => import("@/components/season/Christmas"), { ssr: false });

/** Zeigt das aktive Saison-Theme auf allen Mitglieder-Seiten, nie im Admin-Bereich. */
export default function SeasonLayer({ theme }: { theme: SiteTheme }) {
  const pathname = usePathname();
  const active: SiteTheme = pathname.startsWith("/admin") ? "none" : theme;

  // Beim Wechsel zwischen App und Admin wird das Layout nicht neu gerendert, darum hier nachführen
  useEffect(() => {
    document.documentElement.setAttribute("data-season", active);
  }, [active]);

  return active === "christmas" ? <Christmas /> : null;
}
