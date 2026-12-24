// Saison-Themes der App. Neues Theme (z.B. Silvester, Ostern): hier eintragen, Deko in src/components/season
// ergänzen (SeasonLayer.tsx) und Farben in globals.css unter [data-season="…"] festlegen.
export const SITE_THEMES = [
  {
    id: "christmas",
    label: "Weihnachten",
    description: "Es schneit dezent, der Schnee bleibt auf den Kacheln liegen. Dazu Lichterkette, Tannenzweige und eine Winterlandschaft.",
  },
] as const;

export type SiteThemeId = (typeof SITE_THEMES)[number]["id"];
export type SiteTheme = SiteThemeId | "none";

export function toSiteTheme(v: unknown): SiteTheme {
  return SITE_THEMES.find((t) => t.id === v)?.id ?? "none";
}
