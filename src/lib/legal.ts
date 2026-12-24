import { unstable_cache } from "next/cache";
import { getSetting, setSetting } from "@/lib/db";
import { cleanLegal, EMPTY_LEGAL, type LegalInfo } from "@/lib/legal-info";

// Angaben für Impressum und Datenschutz, im Admin pflegbar (Tabelle app_settings, Schlüssel "legal").

// Gecacht, weil die Fusszeile auf jeder Seite steht. setSetting löst über den "settings"-Tag sofort eine Aktualisierung aus.
export const getLegal = unstable_cache(
  async (): Promise<LegalInfo> => {
    try {
      const raw = await getSetting("legal");
      return raw ? cleanLegal(JSON.parse(raw)) : EMPTY_LEGAL;
    } catch {
      return EMPTY_LEGAL;
    }
  },
  ["legal-v1"],
  { revalidate: 60, tags: ["settings"] }
);

export async function saveLegal(info: LegalInfo): Promise<void> {
  await setSetting("legal", JSON.stringify(info));
}
