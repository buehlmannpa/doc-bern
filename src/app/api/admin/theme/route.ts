import { NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/session";
import { getSetting, isDbConfigured } from "@/lib/db";
import { saveSiteTheme } from "@/lib/site-theme";
import { SITE_THEMES, toSiteTheme } from "@/lib/site-themes";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  try {
    return NextResponse.json({ theme: toSiteTheme(await getSetting("site_theme")) });
  } catch (e) {
    return NextResponse.json({ error: `Laden fehlgeschlagen: ${(e as Error).message}` }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  if (!isDbConfigured()) return NextResponse.json({ error: "Keine Datenbank verbunden." }, { status: 503 });
  try {
    const raw = (await request.json())?.theme;
    const theme = toSiteTheme(raw);
    if (raw !== "none" && theme === "none") return NextResponse.json({ error: "Dieses Design gibt es nicht." }, { status: 400 });
    await saveSiteTheme(theme);
    const label = SITE_THEMES.find((t) => t.id === theme)?.label;
    await logAudit(request, { action: "setting", entity: "settings", label: "Design", detail: label ? `${label} eingeschaltet` : "Standard (ohne Saison-Design)" });
    return NextResponse.json({ theme });
  } catch (e) {
    return NextResponse.json({ error: `Speichern fehlgeschlagen: ${(e as Error).message}` }, { status: 500 });
  }
}
