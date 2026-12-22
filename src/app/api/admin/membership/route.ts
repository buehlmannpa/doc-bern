import { NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/session";
import { isDbConfigured } from "@/lib/db";
import { getMembership, saveMembership, cleanMembership } from "@/lib/membership";
import { logAudit } from "@/lib/audit";
import { deleteReplacedBlobs } from "@/lib/blob-cleanup";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  return NextResponse.json({ membership: await getMembership() });
}

export async function PUT(request: Request) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  if (!isDbConfigured()) return NextResponse.json({ error: "Keine Datenbank verbunden." }, { status: 503 });
  try {
    const next = cleanMembership(await request.json());
    const before = await getMembership();
    await saveMembership(next);
    // Ersetztes oder entferntes QR-Bild aus dem Bildspeicher löschen
    await deleteReplacedBlobs(before.twintQrUrl ? [before.twintQrUrl] : [], next.twintQrUrl ? [next.twintQrUrl] : []);
    const labels: Record<string, string> = {
      amount: "Betrag", dueNote: "Frist", twintNumber: "Twint-Nummer", twintQrUrl: "Twint-QR", iban: "IBAN", recipient: "Empfänger", street: "Strasse", city: "PLZ/Ort", bank: "Bank", reference: "Zahlungszweck", notice: "Hinweis",
    };
    const changed = (Object.keys(labels) as (keyof typeof next)[]).filter((k) => before[k] !== next[k]).map((k) => labels[k]);
    await logAudit(request, { action: "setting", entity: "settings", label: "Mitgliederbeitrag", detail: changed.length ? `geändert: ${changed.join(", ")}` : "unverändert" });
    return NextResponse.json({ membership: next });
  } catch (e) {
    return NextResponse.json({ error: `Speichern fehlgeschlagen: ${(e as Error).message}` }, { status: 500 });
  }
}
