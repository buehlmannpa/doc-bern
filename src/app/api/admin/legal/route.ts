import { NextResponse } from "next/server";
import { requireSuperadmin } from "@/lib/session";
import { getSetting, isDbConfigured } from "@/lib/db";
import { saveLegal } from "@/lib/legal";
import { cleanLegal, LEGAL_LABELS, type LegalInfo } from "@/lib/legal-info";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Angaben für Impressum und Datenschutz: nur für Super-Admins.
const stored = async () => cleanLegal(JSON.parse((await getSetting("legal")) || "{}"));

export async function GET() {
  if (!(await requireSuperadmin())) return NextResponse.json({ error: "Nur für Super-Admins." }, { status: 403 });
  try {
    return NextResponse.json({ legal: await stored() });
  } catch (e) {
    return NextResponse.json({ error: `Laden fehlgeschlagen: ${(e as Error).message}` }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!(await requireSuperadmin())) return NextResponse.json({ error: "Nur für Super-Admins." }, { status: 403 });
  if (!isDbConfigured()) return NextResponse.json({ error: "Keine Datenbank verbunden." }, { status: 503 });
  try {
    const next = cleanLegal(await request.json());
    const before = await stored();
    await saveLegal(next);
    const changed = (Object.keys(LEGAL_LABELS) as (keyof LegalInfo)[]).filter((k) => before[k] !== next[k]).map((k) => LEGAL_LABELS[k]);
    await logAudit(request, { action: "setting", entity: "settings", label: "Rechtliches", detail: changed.length ? `geändert: ${changed.join(", ")}` : "unverändert" });
    return NextResponse.json({ legal: next });
  } catch (e) {
    return NextResponse.json({ error: `Speichern fehlgeschlagen: ${(e as Error).message}` }, { status: 500 });
  }
}
