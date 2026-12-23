import { NextResponse } from "next/server";
import { createEvent, getAdminEvents, getAdminEventsOfYear, getAdminPastYears, updateEvent, deleteEvent, isDbConfigured } from "@/lib/db";
import { endTimeProblem, zurichToday } from "@/lib/event-dates";
import { currentUsername, denyUnlessAdmin } from "@/lib/session";
import type { EventItem, NewsBlock } from "@/lib/types";
import { blocksToPlainText, collectImageUrls, parseBlocks } from "@/lib/blocks";
import { deleteUnusedBlobs, deleteReplacedBlobs } from "@/lib/blob-cleanup";
import { getStoredImageUrls } from "@/lib/db";
import { logAudit, auditDiff } from "@/lib/audit";
import { getAuditSnapshot } from "@/lib/db";

export const dynamic = "force-dynamic";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// Optionales Enddatum prüfen: leer = eintägig. Muss ein gültiger Tag nach dem Starttag sein.
function parseEndDate(date: string, raw: unknown): { endDate: string | null } | { error: string } {
  if (raw === undefined || raw === null || raw === "") return { endDate: null };
  if (typeof raw !== "string" || !DAY_RE.test(raw) || Number.isNaN(Date.parse(raw))) {
    return { error: "Das Enddatum ist ungültig." };
  }
  if (raw < date) return { error: "Das Enddatum darf nicht vor dem Startdatum liegen." };
  return { endDate: raw === date ? null : raw };
}

// Optionale Endzeit prüfen (nach dem Enddatum, weil sie sich auf den letzten Tag bezieht)
function parseEndTime(e: { date: string; endDate: string | null; time?: string; endTime?: unknown }): { endTime: string } | { error: string } {
  const raw = e.endTime;
  if (raw === undefined || raw === null || raw === "") return { endTime: "" };
  if (typeof raw !== "string") return { error: "Die Endzeit ist ungültig." };
  const problem = endTimeProblem({ date: e.date, endDate: e.endDate, time: e.time, endTime: raw });
  return problem ? { error: problem } : { endTime: raw };
}

// Ohne Parameter: Entwürfe und Events ab dem aktuellen Jahr, dazu die Liste früherer Jahre (nur Jahr und Anzahl).
// Mit ?year=YYYY: die Events dieses früheren Jahres (wird beim Aufklappen geladen).
export async function GET(request: Request) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  try {
    const yearStart = `${zurichToday().slice(0, 4)}-01-01`;
    const rawYear = new URL(request.url).searchParams.get("year");
    if (rawYear !== null) {
      const year = Number(rawYear);
      if (!/^\d{4}$/.test(rawYear) || year < 1990 || year > 2200) {
        return NextResponse.json({ error: "Ungültiges Jahr." }, { status: 400 });
      }
      return NextResponse.json({ events: await getAdminEventsOfYear(year, yearStart) });
    }
    const [events, pastYears] = await Promise.all([getAdminEvents(yearStart), getAdminPastYears(yearStart)]);
    return NextResponse.json({ events, pastYears });
  } catch (e) {
    return NextResponse.json(
      { error: `Datenbankfehler: ${(e as Error).message}` },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json(
      { error: "Keine Datenbank verbunden. Bitte Vercel Postgres verbinden und neu deployen." },
      { status: 503 }
    );
  }
  try {
    const body = (await request.json()) as Omit<EventItem, "id">;
    if (!body.title || !body.date) {
      return NextResponse.json({ error: "Titel und Datum sind erforderlich." }, { status: 400 });
    }
    let blocks: NewsBlock[] | null | undefined;
    try {
      blocks = parseBlocks((body as { blocks?: unknown }).blocks);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
    // Reiner Text zusätzlich in "description" ablegen (Rückfall, Kalender-Export)
    const description = blocks && blocks.length > 0 ? blocksToPlainText(blocks) : body.description || "";
    const end = parseEndDate(body.date, body.endDate);
    if ("error" in end) return NextResponse.json({ error: end.error }, { status: 400 });
    const endTime = parseEndTime({ date: body.date, endDate: end.endDate, time: body.time, endTime: body.endTime });
    if ("error" in endTime) return NextResponse.json({ error: endTime.error }, { status: 400 });
    const event = await createEvent({
      title: body.title,
      date: body.date,
      endDate: end.endDate,
      time: body.time || "",
      endTime: endTime.endTime,
      location: body.location || "",
      description,
      blocks,
      imageUrl: body.imageUrl ?? null,
      links: body.links ?? [],
      badge: body.badge ?? null,
      status: body.status === "draft" ? "draft" : "published",
      publishAt: body.publishAt || new Date().toISOString(),
      updatedBy: await currentUsername(),
    });
    await logAudit(request, { action: "create", entity: "event", id: event.id, label: event.title });
    return NextResponse.json({ event });
  } catch (e) {
    return NextResponse.json(
      { error: `Speichern fehlgeschlagen: ${(e as Error).message}` },
      { status: 500 }
    );
  }
}

// Bearbeiten – id kommt im Body (dynamische [id]-Route wird auf Vercel umgangen)
export async function PUT(request: Request) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  try {
    const body = (await request.json()) as (Omit<EventItem, "id"> & { id?: string });
    if (!body.id) {
      return NextResponse.json({ error: "Keine id angegeben." }, { status: 400 });
    }
    let blocks: NewsBlock[] | null | undefined;
    try {
      blocks = parseBlocks((body as { blocks?: unknown }).blocks);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
    // Reiner Text zusätzlich in "description" ablegen (Rückfall, Kalender-Export)
    const description = blocks && blocks.length > 0 ? blocksToPlainText(blocks) : body.description || "";
    const end = parseEndDate(body.date, body.endDate);
    if ("error" in end) return NextResponse.json({ error: end.error }, { status: 400 });
    const endTime = parseEndTime({ date: body.date, endDate: end.endDate, time: body.time, endTime: body.endTime });
    if ("error" in endTime) return NextResponse.json({ error: endTime.error }, { status: 400 });
    const snap = await getAuditSnapshot("event", body.id);
    const before = await getStoredImageUrls("events", body.id);
    const event = await updateEvent(body.id, {
      title: body.title,
      date: body.date,
      endDate: end.endDate,
      time: body.time || "",
      endTime: endTime.endTime,
      location: body.location || "",
      description,
      blocks,
      imageUrl: body.imageUrl ?? null,
      links: body.links ?? [],
      badge: body.badge ?? null,
      status: body.status === "draft" ? "draft" : "published",
      publishAt: body.publishAt || new Date().toISOString(),
      updatedBy: await currentUsername(),
    });
    await deleteReplacedBlobs(before, collectImageUrls(event.imageUrl, event.blocks));
    await logAudit(request, { action: "update", entity: "event", id: event.id, label: event.title, detail: auditDiff("event", snap, event as unknown as Record<string, unknown>) });
    return NextResponse.json({ event });
  } catch (e) {
    return NextResponse.json(
      { error: `Speichern fehlgeschlagen: ${(e as Error).message}` },
      { status: 500 }
    );
  }
}

// Löschen – id als Query-Parameter (?id=...)
export async function DELETE(request: Request) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Keine id angegeben." }, { status: 400 });
    }
    const snap = await getAuditSnapshot("event", id);
    const urls = await deleteEvent(id);
    const cleanup = await deleteUnusedBlobs(urls);
    if (snap) await logAudit(request, { action: "delete", entity: "event", id, label: String(snap.title) });
    return NextResponse.json({ ok: true, deletedImages: cleanup.deleted, imageCleanupFailed: cleanup.failed });
  } catch (e) {
    return NextResponse.json(
      { error: `Löschen fehlgeschlagen: ${(e as Error).message}` },
      { status: 500 }
    );
  }
}
