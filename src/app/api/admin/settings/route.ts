import { NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/session";
import { getMaintenance, setMaintenance, isDbConfigured } from "@/lib/db";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  try {
    const maintenance = await getMaintenance();
    return NextResponse.json({ maintenance });
  } catch (e) {
    return NextResponse.json({ error: `Datenbankfehler: ${(e as Error).message}` }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json(
      { error: "Keine Datenbank verbunden. Bitte Vercel Postgres verbinden und neu deployen." },
      { status: 503 }
    );
  }
  try {
    const body = await request.json();
    await setMaintenance(Boolean(body.maintenance));
    await logAudit(request, { action: "setting", entity: "settings", label: "Wartungsmodus", detail: body.maintenance ? "eingeschaltet" : "ausgeschaltet" });
    return NextResponse.json({ maintenance: Boolean(body.maintenance) });
  } catch (e) {
    return NextResponse.json({ error: `Speichern fehlgeschlagen: ${(e as Error).message}` }, { status: 500 });
  }
}
