import { unstable_cache } from "next/cache";
import { getSetting, setSetting } from "@/lib/db";
import { toSiteTheme, type SiteTheme } from "@/lib/site-themes";

// Aktives Saison-Theme (Tabelle app_settings, Schlüssel "site_theme").
// Gecacht, weil es auf jeder Seite gelesen wird. setSetting löst über den "settings"-Tag sofort eine Aktualisierung aus.
export const getSiteTheme = unstable_cache(
  async (): Promise<SiteTheme> => {
    try {
      return toSiteTheme(await getSetting("site_theme"));
    } catch {
      return "none";
    }
  },
  ["site-theme-v1"],
  { revalidate: 60, tags: ["settings"] }
);

export async function saveSiteTheme(theme: SiteTheme): Promise<void> {
  await setSetting("site_theme", theme);
}
