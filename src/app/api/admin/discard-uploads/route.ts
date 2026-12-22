import { NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/session";
import { deleteUnusedBlobs } from "@/lib/blob-cleanup";

export const dynamic = "force-dynamic";

// Räumt Bilder auf, die im Editor hochgeladen, aber nicht gespeichert wurden (Abbrechen/Schliessen,
// ersetztes Bild vor dem Speichern). Gelöscht wird nur, was nirgends in der Datenbank verwendet wird.
export async function POST(request: Request): Promise<NextResponse> {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { urls?: unknown };
  const urls = Array.isArray(body.urls) ? body.urls.filter((u): u is string => typeof u === "string").slice(0, 200) : [];
  const result = await deleteUnusedBlobs(urls);
  return NextResponse.json({ ok: true, deleted: result.deleted });
}
