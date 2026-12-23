import { sql } from "@vercel/postgres";
import { unstable_cache, revalidateTag } from "next/cache";
import type { EventItem, EventListItem, EventDetail, NewsItem, NewsListItem, NewsDetail, NewsBlock, NewsCategory, ActionItem, PartnerItem, BoardMemberItem } from "./types";
import { seedEvents, seedNews, demoNewsWithBlocks } from "./seed";
import { toNewsListItem, toEventListItem, collectImageUrls } from "./blocks";
import { partners as seedPartners, board as seedBoard } from "@/data/content";
import type { AdminRole } from "./auth";
import { hashPasswordSecure, verifyPassword, dummyVerify } from "./password";

export type AdminUser = { username: string; name: string; role: AdminRole };

// In der Preview-Umgebung (Dev/Staging + Feature-Previews) auf eine GETRENNTE
// Datenbank zeigen, falls POSTGRES_DEV_URL gesetzt ist. Die von der Neon-
// Integration verwaltete POSTGRES_URL (= Produktion) bleibt unangetastet.
// Wirkt nur, wenn VERCEL_ENV === "preview" UND POSTGRES_DEV_URL vorhanden ist –
// in Produktion und lokal passiert nichts. @vercel/postgres liest POSTGRES_URL
// erst bei der ersten Abfrage, daher genügt es, sie hier beim Laden zu setzen.
if (process.env.VERCEL_ENV === "preview" && process.env.POSTGRES_DEV_URL) {
  process.env.POSTGRES_URL = process.env.POSTGRES_DEV_URL;
  if (process.env.POSTGRES_DEV_URL_NON_POOLING) {
    process.env.POSTGRES_URL_NON_POOLING = process.env.POSTGRES_DEV_URL_NON_POOLING;
  }
}

// Öffentliche Inhalte werden zwischengespeichert, damit nicht jeder Seitenaufruf
// die (im Gratis-Tarif oft "schlafende") Datenbank aufwecken muss. Änderungen im
// CMS lösen über revalidateTag(...) sofort eine Aktualisierung aus.
const PUBLIC_REVALIDATE = 60; // Sekunden
const TAGS = {
  events: "events",
  news: "news",
  partners: "partners",
  board: "board",
  actions: "actions",
  settings: "settings",
} as const;

export function isDbConfigured(): boolean {
  return Boolean(
    process.env.POSTGRES_URL ||
      process.env.POSTGRES_PRISMA_URL ||
      process.env.DATABASE_URL
  );
}

let schemaReady = false;

async function ensureSchema() {
  if (schemaReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      date DATE NOT NULL,
      time TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      links JSONB NOT NULL DEFAULT '[]'::jsonb,
      badge TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS news (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      links JSONB NOT NULL DEFAULT '[]'::jsonb,
      category TEXT NOT NULL DEFAULT 'news',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_archived BOOLEAN NOT NULL DEFAULT false,
      published_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS actions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      discount TEXT NOT NULL DEFAULT '',
      period_label TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS partners (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      address TEXT,
      phone TEXT,
      email TEXT,
      website TEXT,
      discount TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS board_members (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      description TEXT,
      image_url TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS admin_users (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      name TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `;

  // Migrationen für bestehende Tabellen (Entwürfe/Planung, Audit)
  await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published';`;
  await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS publish_at TIMESTAMPTZ NOT NULL DEFAULT now();`;
  await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS updated_by TEXT;`;
  await sql`ALTER TABLE news ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published';`;
  await sql`ALTER TABLE news ADD COLUMN IF NOT EXISTS updated_by TEXT;`;
  await sql`ALTER TABLE news ADD COLUMN IF NOT EXISTS blocks JSONB;`;
  await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS blocks JSONB;`;
  await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS end_date DATE;`;
  await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS end_time TEXT NOT NULL DEFAULT '';`;

  // Einmaliges Seeding, falls die Tabellen leer sind
  const ev = await sql`SELECT COUNT(*)::int AS c FROM events;`;
  if (ev.rows[0].c === 0) {
    for (const e of seedEvents) {
      await sql`
        INSERT INTO events (id, title, date, time, location, description, image_url, links, badge)
        VALUES (${e.id}, ${e.title}, ${e.date}, ${e.time}, ${e.location}, ${e.description},
                ${e.imageUrl ?? null}, ${JSON.stringify(e.links)}::jsonb, ${e.badge ?? null});
      `;
    }
  }
  const nw = await sql`SELECT COUNT(*)::int AS c FROM news;`;
  if (nw.rows[0].c === 0) {
    for (const n of seedNews) {
      await sql`
        INSERT INTO news (id, title, summary, content, image_url, links, category, sort_order, is_archived, published_at)
        VALUES (${n.id}, ${n.title}, ${n.summary}, ${n.content}, ${n.imageUrl ?? null},
                ${JSON.stringify(n.links)}::jsonb, ${n.category}, ${n.sortOrder}, ${n.isArchived}, ${n.publishedAt});
      `;
    }
  }
  const pt = await sql`SELECT COUNT(*)::int AS c FROM partners;`;
  if (pt.rows[0].c === 0) {
    for (let i = 0; i < seedPartners.length; i++) {
      const p = seedPartners[i];
      await sql`
        INSERT INTO partners (id, name, category, description, address, phone, email, website, discount, sort_order)
        VALUES (${p.id}, ${p.name}, ${p.category}, ${p.description}, ${p.address ?? null},
                ${p.phone ?? null}, ${p.email ?? null}, ${p.website ?? null}, ${p.discount ?? null}, ${i});
      `;
    }
  }
  const bd = await sql`SELECT COUNT(*)::int AS c FROM board_members;`;
  if (bd.rows[0].c === 0) {
    for (let i = 0; i < seedBoard.length; i++) {
      const b = seedBoard[i];
      await sql`
        INSERT INTO board_members (id, name, role, description, image_url, sort_order)
        VALUES (${`brd_${i}`}, ${b.name}, ${b.role}, ${b.description ?? null}, ${b.imageUrl ?? null}, ${i});
      `;
    }
  }

  // Super-Admins patrick & luca initial mit dem bisherigen Admin-Passwort anlegen
  const au = await sql`SELECT COUNT(*)::int AS c FROM admin_users;`;
  if (au.rows[0].c === 0 && process.env.ADMIN_PASSWORD) {
    const h = await hashPasswordSecure(process.env.ADMIN_PASSWORD);
    await sql`INSERT INTO admin_users (username, password_hash, role, name) VALUES ('patrick', ${h}, 'superadmin', 'Patrick');`;
    await sql`INSERT INTO admin_users (username, password_hash, role, name) VALUES ('luca', ${h}, 'superadmin', 'Luca');`;
  }

  schemaReady = true;
}

// Lesezugriffe sollen NICHT bei jedem (Kalt-)Start das komplette Schema
// sicherstellen (~20 SQL-Befehle gegen eine evtl. ebenfalls kalte DB).
// Stattdessen die Abfrage direkt ausführen und nur im Fehlerfall (Tabelle oder
// Spalte fehlt noch) einmalig das Schema anlegen und erneut versuchen.
function isMissingSchema(e: unknown): boolean {
  const err = e as { code?: string; message?: string } | null;
  if (err?.code === "42P01" /* undefined_table */ || err?.code === "42703" /* undefined_column */) return true;
  // Zusätzlich am Meldungstext erkennen, falls der Treiber den Fehlercode nicht mitliefert
  return /(column|relation) .*does not exist/i.test(err?.message ?? "");
}

async function readQuery<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (isMissingSchema(e)) {
      schemaReady = false;
      await ensureSchema();
      return run();
    }
    throw e;
  }
}

function genId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// Kalendertag aus einer Datenbank-Zeile ("YYYY-MM-DD" als Text oder Date); leer = null
function dateOnly(v: any): string | null {
  if (!v) return null;
  if (typeof v === "string") return v.slice(0, 10);
  return (v instanceof Date ? v : new Date(v)).toISOString().slice(0, 10);
}

function rowToEvent(r: any): EventItem {
  const d = r.date instanceof Date ? r.date : new Date(r.date);
  return {
    id: r.id,
    title: r.title,
    date: d.toISOString().slice(0, 10),
    endDate: dateOnly(r.end_date),
    time: r.time || "",
    endTime: r.end_time || "",
    location: r.location || "",
    description: r.description || "",
    imageUrl: r.image_url,
    links: Array.isArray(r.links) ? r.links : [],
    badge: r.badge,
    status: (r.status as EventItem["status"]) || "published",
    publishAt: (r.publish_at instanceof Date ? r.publish_at : new Date(r.publish_at || Date.now())).toISOString(),
    updatedBy: r.updated_by ?? null,
    blocks: Array.isArray(r.blocks) ? (r.blocks as NewsBlock[]) : null,
  };
}

// Leichte Zeile für die öffentliche Liste (ohne description/links/blocks)
function rowToEventListItem(r: any): EventListItem {
  const d = r.date instanceof Date ? r.date : new Date(r.date);
  return {
    id: r.id,
    title: r.title,
    date: d.toISOString().slice(0, 10),
    endDate: dateOnly(r.end_date),
    time: r.time || "",
    endTime: r.end_time || "",
    location: r.location || "",
    imageUrl: r.image_url,
    badge: r.badge,
    status: (r.status as EventItem["status"]) || "published",
    publishAt: (r.publish_at instanceof Date ? r.publish_at : new Date(r.publish_at || Date.now())).toISOString(),
    updatedBy: r.updated_by ?? null,
  };
}

function rowToNews(r: any): NewsItem {
  const d = r.published_at instanceof Date ? r.published_at : new Date(r.published_at);
  return {
    id: r.id,
    title: r.title,
    summary: r.summary || "",
    content: r.content || "",
    imageUrl: r.image_url,
    links: Array.isArray(r.links) ? r.links : [],
    category: (r.category as NewsCategory) || "news",
    sortOrder: r.sort_order ?? 0,
    isArchived: Boolean(r.is_archived),
    publishedAt: d.toISOString(),
    status: (r.status as NewsItem["status"]) || "published",
    updatedBy: r.updated_by ?? null,
    blocks: Array.isArray(r.blocks) ? (r.blocks as NewsBlock[]) : null,
  };
}

// Leichte Zeile für die öffentliche Liste (ohne content/links/blocks)
function rowToNewsListItem(r: any): NewsListItem {
  const d = r.published_at instanceof Date ? r.published_at : new Date(r.published_at);
  return {
    id: r.id,
    title: r.title,
    summary: r.summary || "",
    imageUrl: r.image_url,
    category: (r.category as NewsCategory) || "news",
    sortOrder: r.sort_order ?? 0,
    isArchived: Boolean(r.is_archived),
    publishedAt: d.toISOString(),
    status: (r.status as NewsItem["status"]) || "published",
    updatedBy: r.updated_by ?? null,
    hasContent: Boolean(r.has_content),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------- EVENTS ----------

// Alle Events (Admin) – inkl. Entwürfe/geplante. Nicht gecacht: Admin sieht stets frisch.
export async function getEvents(): Promise<EventItem[]> {
  if (!isDbConfigured()) return seedEvents;
  const { rows } = await readQuery(() => sql`SELECT * FROM events ORDER BY date ASC, time ASC;`);
  return rows.map(rowToEvent);
}

const lastDayOfSeed = (e: EventItem) => (e.endDate && e.endDate > e.date ? e.endDate : e.date);

// Admin-Liste: alle Entwürfe sowie alle Events des aktuellen Jahres und später (ab `yearStart`, "YYYY-01-01").
// Frühere Jahre werden erst beim Aufklappen geladen (getAdminEventsOfYear).
export async function getAdminEvents(yearStart: string): Promise<EventItem[]> {
  if (!isDbConfigured()) return seedEvents.filter((e) => e.status === "draft" || lastDayOfSeed(e) >= yearStart);
  const { rows } = await readQuery(() => sql`
    SELECT * FROM events
    WHERE status = 'draft' OR COALESCE(end_date, date) >= ${yearStart}::date
    ORDER BY date ASC, time ASC;
  `);
  return rows.map(rowToEvent);
}

// Frühere Jahre (vor `yearStart`): nur Jahr und Anzahl der Events, ohne Entwürfe (die stehen in der Hauptliste).
export async function getAdminPastYears(yearStart: string): Promise<{ year: number; count: number }[]> {
  if (!isDbConfigured()) {
    const counts = new Map<number, number>();
    for (const e of seedEvents) {
      if (e.status !== "draft" && lastDayOfSeed(e) < yearStart) {
        const y = Number(e.date.slice(0, 4));
        counts.set(y, (counts.get(y) ?? 0) + 1);
      }
    }
    return [...counts].map(([year, count]) => ({ year, count })).sort((a, b) => b.year - a.year);
  }
  const { rows } = await readQuery(() => sql`
    SELECT EXTRACT(YEAR FROM date)::int AS year, COUNT(*)::int AS count
    FROM events
    WHERE status <> 'draft' AND COALESCE(end_date, date) < ${yearStart}::date
    GROUP BY 1
    ORDER BY 1 DESC;
  `);
  return rows.map((r: any) => ({ year: Number(r.year), count: Number(r.count) }));
}

// Events eines früheren Jahres (nach Starttag), wird beim Aufklappen des Jahres geladen.
export async function getAdminEventsOfYear(year: number, yearStart: string): Promise<EventItem[]> {
  if (!isDbConfigured()) {
    return seedEvents.filter((e) => e.status !== "draft" && Number(e.date.slice(0, 4)) === year && lastDayOfSeed(e) < yearStart);
  }
  const { rows } = await readQuery(() => sql`
    SELECT * FROM events
    WHERE status <> 'draft' AND EXTRACT(YEAR FROM date)::int = ${year}
      AND COALESCE(end_date, date) < ${yearStart}::date
    ORDER BY date ASC, time ASC;
  `);
  return rows.map(rowToEvent);
}

// Öffentlich sichtbare Events (veröffentlicht und Publikationszeitpunkt erreicht). Gecacht.
// Liefert nur die leichten Felder; der Inhalt kommt über getPublishedEventDetail.
export const getPublishedEvents = unstable_cache(
  async (): Promise<EventListItem[]> => {
    if (!isDbConfigured()) return seedEvents.map(toEventListItem);
    const { rows } = await readQuery(() => sql`
      SELECT id, title, to_char(date, 'YYYY-MM-DD') AS date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
             time, end_time, location, image_url, badge, status, publish_at, updated_by
      FROM events
      WHERE status = 'published' AND publish_at <= now()
      ORDER BY date ASC, time ASC;
    `);
    return rows.map(rowToEventListItem);
  },
  ["published-events-v3"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.events] }
);

// Zeitstrahl: Events, die im aktuellen Monat oder später noch stattfinden (ab `monthStart`, "YYYY-MM-01").
// Alles davor ("vergangen") wird erst auf Klick pro Jahr nachgeladen.
export const getUpcomingEvents = unstable_cache(
  async (monthStart: string): Promise<EventListItem[]> => {
    if (!isDbConfigured()) {
      return seedEvents.filter((e) => (e.endDate && e.endDate > e.date ? e.endDate : e.date) >= monthStart).map(toEventListItem);
    }
    const { rows } = await readQuery(() => sql`
      SELECT id, title, to_char(date, 'YYYY-MM-DD') AS date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
             time, end_time, location, image_url, badge, status, publish_at, updated_by
      FROM events
      WHERE status = 'published' AND publish_at <= now()
        AND COALESCE(end_date, date) >= ${monthStart}::date
      ORDER BY date ASC, time ASC;
    `);
    return rows.map(rowToEventListItem);
  },
  ["upcoming-events-v1"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.events] }
);

// Vergangene Events (vor `monthStart`): nur Jahr und Anzahl, damit die Seite leicht bleibt.
export const getPastYearSummary = unstable_cache(
  async (monthStart: string): Promise<{ year: number; count: number }[]> => {
    if (!isDbConfigured()) {
      const counts = new Map<number, number>();
      for (const e of seedEvents) {
        if ((e.endDate && e.endDate > e.date ? e.endDate : e.date) < monthStart) {
          const y = Number(e.date.slice(0, 4));
          counts.set(y, (counts.get(y) ?? 0) + 1);
        }
      }
      return [...counts].map(([year, count]) => ({ year, count })).sort((a, b) => b.year - a.year);
    }
    const { rows } = await readQuery(() => sql`
      SELECT EXTRACT(YEAR FROM date)::int AS year, COUNT(*)::int AS count
      FROM events
      WHERE status = 'published' AND publish_at <= now()
        AND COALESCE(end_date, date) < ${monthStart}::date
      GROUP BY 1
      ORDER BY 1 DESC;
    `);
    return rows.map((r: any) => ({ year: Number(r.year), count: Number(r.count) }));
  },
  ["past-event-years-v1"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.events] }
);

// Vergangene Events eines Jahres (nach Starttag), werden beim Aufklappen des Jahres geladen.
export const getPastEvents = unstable_cache(
  async (year: number, monthStart: string): Promise<EventListItem[]> => {
    if (!isDbConfigured()) {
      return seedEvents
        .filter((e) => Number(e.date.slice(0, 4)) === year && (e.endDate && e.endDate > e.date ? e.endDate : e.date) < monthStart)
        .map(toEventListItem);
    }
    const { rows } = await readQuery(() => sql`
      SELECT id, title, to_char(date, 'YYYY-MM-DD') AS date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
             time, end_time, location, image_url, badge, status, publish_at, updated_by
      FROM events
      WHERE status = 'published' AND publish_at <= now()
        AND EXTRACT(YEAR FROM date)::int = ${year}
        AND COALESCE(end_date, date) < ${monthStart}::date
      ORDER BY date ASC, time ASC;
    `);
    return rows.map(rowToEventListItem);
  },
  ["past-events-v1"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.events] }
);

const getEventDetailCached = unstable_cache(
  async (id: string): Promise<EventDetail | null> => {
    if (!isDbConfigured()) {
      const e = seedEvents.find((x) => x.id === id && x.status === "published");
      return e ? { description: e.description, links: e.links, blocks: e.blocks ?? null } : null;
    }
    const { rows } = await readQuery(() => sql`
      SELECT description, links, blocks FROM events
      WHERE id = ${id} AND status = 'published' AND publish_at <= now();
    `);
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      description: r.description || "",
      links: Array.isArray(r.links) ? r.links : [],
      blocks: Array.isArray(r.blocks) ? (r.blocks as NewsBlock[]) : null,
    };
  },
  ["published-event-detail-v1"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.events] }
);

// Inhalt EINES öffentlich sichtbaren Events (wird beim Aufklappen geladen).
// Entwürfe, geplante und unbekannte IDs liefern null und erzeugen keine Zwischenspeicher-Einträge.
export async function getPublishedEventDetail(id: string): Promise<EventDetail | null> {
  const list = await getPublishedEvents();
  if (!list.some((e) => e.id === id)) return null;
  return getEventDetailCached(id);
}

export async function createEvent(input: Omit<EventItem, "id">): Promise<EventItem> {
  await ensureSchema();
  const id = genId("evt");
  const res = await sql`
    INSERT INTO events (id, title, date, end_date, time, end_time, location, description, image_url, links, badge, status, publish_at, updated_by, blocks)
    VALUES (${id}, ${input.title}, ${input.date}, ${input.endDate || null}, ${input.time}, ${input.endTime ?? ""}, ${input.location},
            ${input.description}, ${input.imageUrl ?? null},
            ${JSON.stringify(input.links ?? [])}::jsonb, ${input.badge ?? null},
            ${input.status ?? "published"}, ${input.publishAt ?? new Date().toISOString()}, ${input.updatedBy ?? null},
            ${input.blocks ? JSON.stringify(input.blocks) : null}::jsonb)
    RETURNING *;
  `;
  revalidateTag(TAGS.events);
  return rowToEvent(res.rows[0]);
}

export async function updateEvent(id: string, input: Omit<EventItem, "id">): Promise<EventItem> {
  await ensureSchema();
  const res = await sql`
    UPDATE events SET
      title = ${input.title},
      date = ${input.date},
      end_date = ${input.endDate || null},
      time = ${input.time ?? ""},
      end_time = ${input.endTime ?? ""},
      location = ${input.location ?? ""},
      description = ${input.description ?? ""},
      image_url = ${input.imageUrl ?? null},
      links = ${JSON.stringify(input.links ?? [])}::jsonb,
      badge = ${input.badge ?? null},
      status = ${input.status ?? "published"},
      publish_at = ${input.publishAt ?? new Date().toISOString()},
      updated_by = ${input.updatedBy ?? null}
    WHERE id = ${id}
    RETURNING *;
  `;
  if (res.rows.length === 0) {
    throw new Error(`Event nicht gefunden (id=${id}).`);
  }
  // Bausteine nur ändern, wenn sie mitgeschickt wurden (undefined = unverändert lassen).
  let row = res.rows[0];
  if (input.blocks !== undefined) {
    const upd = await sql`
      UPDATE events SET blocks = ${input.blocks ? JSON.stringify(input.blocks) : null}::jsonb
      WHERE id = ${id}
      RETURNING *;
    `;
    row = upd.rows[0] ?? row;
  }
  revalidateTag(TAGS.events);
  return rowToEvent(row);
}

// Löscht das Event und gibt die Adressen der zugehörigen Bilder zurück (zum Aufräumen im Blob-Speicher)
export async function deleteEvent(id: string): Promise<string[]> {
  await ensureSchema();
  const res = await sql`DELETE FROM events WHERE id = ${id} RETURNING image_url, blocks;`;
  revalidateTag(TAGS.events);
  return res.rows.flatMap((r) => collectImageUrls(r.image_url, r.blocks));
}

// ---------- NEWS ----------

// Alle News (Admin) – inkl. Entwürfe/geplante. Nicht gecacht: Admin sieht stets frisch.
export async function getNews(): Promise<NewsItem[]> {
  if (!isDbConfigured()) return fallbackNews();
  const { rows } = await readQuery(() => sql`SELECT * FROM news ORDER BY sort_order ASC, published_at DESC;`);
  return rows.map(rowToNews);
}

// Ohne Datenbank (lokale Tests) werden die Beispieldaten verwendet. Der Beispielbeitrag mit
// Bausteinen erscheint nur, wenn DOC_DEMO_BLOCKS=1 gesetzt ist (nie in Produktion).
function fallbackNews(): NewsItem[] {
  return process.env.DOC_DEMO_BLOCKS === "1" ? [...seedNews, demoNewsWithBlocks] : seedNews;
}

// Öffentlich sichtbare News (veröffentlicht und Publikationszeitpunkt erreicht). Gecacht.
// LEICHTE Liste: ohne Inhalt. Tabellen, Galerien und Text werden erst beim Öffnen eines
// Beitrags über getPublishedNewsDetail nachgeladen.
export const getPublishedNews = unstable_cache(
  async (): Promise<NewsListItem[]> => {
    if (!isDbConfigured()) return fallbackNews().map(toNewsListItem);
    const { rows } = await readQuery(() => sql`
      SELECT id, title, summary, image_url, category, sort_order, is_archived, published_at, status, updated_by,
             (COALESCE(content, '') <> ''
              OR COALESCE(jsonb_array_length(links), 0) > 0
              OR CASE WHEN jsonb_typeof(blocks) = 'array' THEN jsonb_array_length(blocks) > 0 ELSE false END) AS has_content
      FROM news
      WHERE status = 'published' AND published_at <= now()
      ORDER BY sort_order ASC, published_at DESC;
    `);
    return rows.map(rowToNewsListItem);
  },
  ["published-news-list-v2"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.news] }
);

const getNewsDetailCached = unstable_cache(
  async (id: string): Promise<NewsDetail | null> => {
    if (!isDbConfigured()) {
      const n = fallbackNews().find((x) => x.id === id && x.status === "published");
      return n ? { content: n.content, links: n.links, blocks: n.blocks ?? null } : null;
    }
    const { rows } = await readQuery(() => sql`
      SELECT content, links, blocks FROM news
      WHERE id = ${id} AND status = 'published' AND published_at <= now();
    `);
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      content: r.content || "",
      links: Array.isArray(r.links) ? r.links : [],
      blocks: Array.isArray(r.blocks) ? (r.blocks as NewsBlock[]) : null,
    };
  },
  ["published-news-detail-v1"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.news] }
);

// Inhalt EINES öffentlich sichtbaren Beitrags (wird beim Öffnen geladen).
// Prüft zuerst die veröffentlichte Liste: Entwürfe/geplante/unbekannte IDs liefern null
// und erzeugen keine Zwischenspeicher-Einträge.
export async function getPublishedNewsDetail(id: string): Promise<NewsDetail | null> {
  const list = await getPublishedNews();
  if (!list.some((n) => n.id === id)) return null;
  return getNewsDetailCached(id);
}

export async function createNews(
  input: Omit<NewsItem, "id" | "sortOrder">
): Promise<NewsItem> {
  await ensureSchema();
  const id = genId("news");
  const { rows: minRows } = await sql`SELECT COALESCE(MIN(sort_order), 0) - 1 AS next FROM news;`;
  const sortOrder = minRows[0].next;
  const res = await sql`
    INSERT INTO news (id, title, summary, content, image_url, links, category, sort_order, is_archived, published_at, status, updated_by, blocks)
    VALUES (${id}, ${input.title}, ${input.summary}, ${input.content}, ${input.imageUrl ?? null},
            ${JSON.stringify(input.links ?? [])}::jsonb, ${input.category}, ${sortOrder},
            ${input.isArchived ?? false}, ${input.publishedAt ?? new Date().toISOString()},
            ${input.status ?? "published"}, ${input.updatedBy ?? null},
            ${input.blocks ? JSON.stringify(input.blocks) : null}::jsonb)
    RETURNING *;
  `;
  revalidateTag(TAGS.news);
  return rowToNews(res.rows[0]);
}

export async function updateNews(
  id: string,
  input: Omit<NewsItem, "id" | "sortOrder">
): Promise<NewsItem> {
  await ensureSchema();
  const res = await sql`
    UPDATE news SET
      title = ${input.title},
      summary = ${input.summary ?? ""},
      content = ${input.content ?? ""},
      image_url = ${input.imageUrl ?? null},
      links = ${JSON.stringify(input.links ?? [])}::jsonb,
      category = ${input.category ?? "news"},
      is_archived = ${input.isArchived ?? false},
      published_at = ${input.publishedAt ?? new Date().toISOString()},
      status = ${input.status ?? "published"},
      updated_by = ${input.updatedBy ?? null}
    WHERE id = ${id}
    RETURNING *;
  `;
  if (res.rows.length === 0) {
    throw new Error(`Newsbeitrag nicht gefunden (id=${id}).`);
  }
  // Bausteine nur ändern, wenn sie mitgeschickt wurden (undefined = unverändert lassen).
  let row = res.rows[0];
  if (input.blocks !== undefined) {
    const upd = await sql`
      UPDATE news SET blocks = ${input.blocks ? JSON.stringify(input.blocks) : null}::jsonb
      WHERE id = ${id}
      RETURNING *;
    `;
    row = upd.rows[0] ?? row;
  }
  revalidateTag(TAGS.news);
  return rowToNews(row);
}

// Löscht den Beitrag und gibt die Adressen aller zugehörigen Bilder zurück (Titelbild, Bild- und Galerie-Bausteine)
export async function deleteNews(id: string): Promise<string[]> {
  await ensureSchema();
  const res = await sql`DELETE FROM news WHERE id = ${id} RETURNING image_url, blocks;`;
  revalidateTag(TAGS.news);
  return res.rows.flatMap((r) => collectImageUrls(r.image_url, r.blocks));
}

// Bildadressen, die ein Eintrag aktuell in der Datenbank hat (vor dem Speichern abfragen, um danach Ersetztes aufzuräumen)
export async function getStoredImageUrls(kind: "news" | "events" | "board", id: string): Promise<string[]> {
  await ensureSchema();
  if (kind === "news") {
    const r = await sql`SELECT image_url, blocks FROM news WHERE id = ${id};`;
    return r.rows.flatMap((x) => collectImageUrls(x.image_url, x.blocks));
  }
  if (kind === "events") {
    const r = await sql`SELECT image_url, blocks FROM events WHERE id = ${id};`;
    return r.rows.flatMap((x) => collectImageUrls(x.image_url, x.blocks));
  }
  const r = await sql`SELECT image_url FROM board_members WHERE id = ${id};`;
  return r.rows.flatMap((x) => (x.image_url ? [x.image_url as string] : []));
}

// Stand eines Eintrags vor einer Änderung oder vor dem Löschen (für das Protokoll: Titel und geänderte Felder).
export async function getAuditSnapshot(entity: "event" | "news" | "action" | "partner" | "board", id: string): Promise<Record<string, unknown> | null> {
  if (!isDbConfigured()) return null;
  await ensureSchema();
  switch (entity) {
    case "event": { const r = await sql`SELECT * FROM events WHERE id = ${id};`; return r.rows[0] ? (rowToEvent(r.rows[0]) as unknown as Record<string, unknown>) : null; }
    case "news": { const r = await sql`SELECT * FROM news WHERE id = ${id};`; return r.rows[0] ? (rowToNews(r.rows[0]) as unknown as Record<string, unknown>) : null; }
    case "action": { const r = await sql`SELECT * FROM actions WHERE id = ${id};`; return r.rows[0] ? (rowToAction(r.rows[0]) as unknown as Record<string, unknown>) : null; }
    case "partner": { const r = await sql`SELECT * FROM partners WHERE id = ${id};`; return r.rows[0] ? (rowToPartner(r.rows[0]) as unknown as Record<string, unknown>) : null; }
    case "board": { const r = await sql`SELECT * FROM board_members WHERE id = ${id};`; return r.rows[0] ? (rowToBoard(r.rows[0]) as unknown as Record<string, unknown>) : null; }
  }
}

export async function getAdminUserSnapshot(username: string): Promise<AdminUser | null> {
  if (!isDbConfigured()) return null;
  const { rows } = await readQuery(() => sql`SELECT username, name, role FROM admin_users WHERE username = ${username};`);
  return rows[0] ? { username: rows[0].username, name: rows[0].name, role: rows[0].role as AdminRole } : null;
}

// Wie ein Bild verwendet wird: bestimmt, auf welche Grösse es verkleinert wird
export type ImageRole = "standard" | "galerie" | "vorschau";
const ROLE_RANK: Record<ImageRole, number> = { vorschau: 0, standard: 1, galerie: 2 };

// Alle Bilder, die in News, Events (Titelbild, Bild- und Galerie-Bausteine) und beim Vorstand verwendet werden.
// Ein Bild, das mehrfach vorkommt, erscheint einmal, mit der grosszügigsten Verwendung.
export async function getImageReferences(): Promise<{ url: string; role: ImageRole }[]> {
  if (!isDbConfigured()) return [];
  await ensureSchema();
  const found = new Map<string, ImageRole>();
  const add = (url: unknown, role: ImageRole) => {
    if (typeof url !== "string" || !url.trim()) return;
    const u = url.trim();
    const cur = found.get(u);
    if (!cur || ROLE_RANK[role] > ROLE_RANK[cur]) found.set(u, role);
  };
  const fromBlocks = (blocks: unknown) => {
    if (!Array.isArray(blocks)) return;
    for (const b of blocks as Record<string, any>[]) {
      if (!b || typeof b !== "object") continue;
      if (b.type === "image") add(b.url, "standard");
      if (b.type === "gallery" && Array.isArray(b.images)) {
        for (const im of b.images as Record<string, any>[]) {
          add(im?.url, "galerie");
          add(im?.thumbUrl, "vorschau");
        }
      }
    }
  };
  for (const table of ["news", "events"] as const) {
    const { rows } = table === "news"
      ? await sql`SELECT image_url, blocks FROM news;`
      : await sql`SELECT image_url, blocks FROM events;`;
    for (const r of rows) {
      add(r.image_url, "standard");
      fromBlocks(r.blocks);
    }
  }
  const board = await sql`SELECT image_url FROM board_members;`;
  for (const r of board.rows) add(r.image_url, "standard");
  return [...found].map(([url, role]) => ({ url, role }));
}

// Ersetzt eine Bildadresse überall (Titelbilder, Bild- und Galerie-Bausteine, Vorstand). Gibt die Anzahl geänderter Zeilen zurück.
export async function replaceImageUrl(oldUrl: string, newUrl: string): Promise<number> {
  await ensureSchema();
  const oldQ = JSON.stringify(oldUrl); // Adresse so, wie sie im JSON steht (mit Anführungszeichen)
  const newQ = JSON.stringify(newUrl);
  const like = `%${oldQ.replace(/[\\%_]/g, "\\$&")}%`;
  let changed = 0;
  const n1 = await sql`UPDATE news SET image_url = ${newUrl} WHERE image_url = ${oldUrl};`;
  const n2 = await sql`
    UPDATE news SET blocks = replace(blocks::text, ${oldQ}, ${newQ})::jsonb
    WHERE blocks IS NOT NULL AND blocks::text LIKE ${like};`;
  const e1 = await sql`UPDATE events SET image_url = ${newUrl} WHERE image_url = ${oldUrl};`;
  const e2 = await sql`
    UPDATE events SET blocks = replace(blocks::text, ${oldQ}, ${newQ})::jsonb
    WHERE blocks IS NOT NULL AND blocks::text LIKE ${like};`;
  const b1 = await sql`UPDATE board_members SET image_url = ${newUrl} WHERE image_url = ${oldUrl};`;
  changed = (n1.rowCount ?? 0) + (n2.rowCount ?? 0) + (e1.rowCount ?? 0) + (e2.rowCount ?? 0) + (b1.rowCount ?? 0);
  if (changed > 0) {
    revalidateTag(TAGS.news);
    revalidateTag(TAGS.events);
    revalidateTag(TAGS.board);
  }
  return changed;
}

// Prüft, ob eine Bildadresse noch irgendwo verwendet wird (News, Events, Vorstand)
export async function isImageStillUsed(url: string): Promise<boolean> {
  await ensureSchema();
  const like = `%${url.replace(/[\\%_]/g, "\\$&")}%`;
  const res = await sql`
    SELECT 1 FROM news WHERE image_url = ${url} OR blocks::text LIKE ${like}
    UNION ALL SELECT 1 FROM events WHERE image_url = ${url} OR blocks::text LIKE ${like}
    UNION ALL SELECT 1 FROM board_members WHERE image_url = ${url}
    UNION ALL SELECT 1 FROM app_settings WHERE key = 'membership' AND value LIKE ${like}
    LIMIT 1;`;
  return res.rows.length > 0;
}

export async function reorderNews(orderedIds: string[]): Promise<void> {
  await ensureSchema();
  for (let i = 0; i < orderedIds.length; i++) {
    await sql`UPDATE news SET sort_order = ${i} WHERE id = ${orderedIds[i]};`;
  }
  revalidateTag(TAGS.news);
}

// ---------- AKTIONEN (Rabattaktionen) ----------

/* eslint-disable @typescript-eslint/no-explicit-any */
function rowToAction(r: any): ActionItem {
  const d = r.created_at instanceof Date ? r.created_at : new Date(r.created_at);
  return {
    id: r.id,
    title: r.title,
    description: r.description || "",
    discount: r.discount || "",
    periodLabel: r.period_label || "",
    createdAt: d.toISOString(),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const getActions = unstable_cache(
  async (limit?: number): Promise<ActionItem[]> => {
    if (!isDbConfigured()) return [];
    const { rows } = limit
      ? await readQuery(() => sql`SELECT * FROM actions ORDER BY created_at DESC LIMIT ${limit};`)
      : await readQuery(() => sql`SELECT * FROM actions ORDER BY created_at DESC;`);
    return rows.map(rowToAction);
  },
  ["actions"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.actions] }
);

export async function getLatestAction(): Promise<ActionItem | null> {
  const list = await getActions(1);
  return list[0] ?? null;
}

export async function createAction(
  input: Omit<ActionItem, "id" | "createdAt">
): Promise<ActionItem> {
  await ensureSchema();
  const id = genId("act");
  const res = await sql`
    INSERT INTO actions (id, title, description, discount, period_label)
    VALUES (${id}, ${input.title}, ${input.description ?? ""}, ${input.discount ?? ""}, ${input.periodLabel ?? ""})
    RETURNING *;
  `;
  revalidateTag(TAGS.actions);
  return rowToAction(res.rows[0]);
}

export async function updateAction(
  id: string,
  input: Omit<ActionItem, "id" | "createdAt">
): Promise<ActionItem> {
  await ensureSchema();
  const res = await sql`
    UPDATE actions SET
      title = ${input.title},
      description = ${input.description ?? ""},
      discount = ${input.discount ?? ""},
      period_label = ${input.periodLabel ?? ""}
    WHERE id = ${id}
    RETURNING *;
  `;
  if (res.rows.length === 0) {
    throw new Error(`Aktion nicht gefunden (id=${id}).`);
  }
  revalidateTag(TAGS.actions);
  return rowToAction(res.rows[0]);
}

export async function deleteAction(id: string): Promise<void> {
  await ensureSchema();
  await sql`DELETE FROM actions WHERE id = ${id};`;
  revalidateTag(TAGS.actions);
}

// ---------- PARTNER ----------

/* eslint-disable @typescript-eslint/no-explicit-any */
function rowToPartner(r: any): PartnerItem {
  return {
    id: r.id,
    name: r.name,
    category: r.category || "",
    description: r.description || "",
    address: r.address ?? null,
    phone: r.phone ?? null,
    email: r.email ?? null,
    website: r.website ?? null,
    discount: r.discount ?? null,
    sortOrder: r.sort_order ?? 0,
  };
}
function rowToBoard(r: any): BoardMemberItem {
  return {
    id: r.id,
    name: r.name,
    role: r.role || "",
    description: r.description ?? null,
    imageUrl: r.image_url ?? null,
    sortOrder: r.sort_order ?? 0,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const getPartners = unstable_cache(
  async (): Promise<PartnerItem[]> => {
    if (!isDbConfigured()) return seedPartners.map((p, i) => ({ ...p, sortOrder: i })) as PartnerItem[];
    const { rows } = await readQuery(() => sql`SELECT * FROM partners ORDER BY sort_order ASC, name ASC;`);
    return rows.map(rowToPartner);
  },
  ["partners"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.partners] }
);

export async function createPartner(input: Omit<PartnerItem, "id" | "sortOrder">): Promise<PartnerItem> {
  await ensureSchema();
  const id = genId("prt");
  const { rows: mx } = await sql`SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM partners;`;
  const res = await sql`
    INSERT INTO partners (id, name, category, description, address, phone, email, website, discount, sort_order)
    VALUES (${id}, ${input.name}, ${input.category ?? ""}, ${input.description ?? ""}, ${input.address ?? null},
            ${input.phone ?? null}, ${input.email ?? null}, ${input.website ?? null}, ${input.discount ?? null}, ${mx[0].next})
    RETURNING *;
  `;
  revalidateTag(TAGS.partners);
  return rowToPartner(res.rows[0]);
}

export async function updatePartner(id: string, input: Omit<PartnerItem, "id" | "sortOrder">): Promise<PartnerItem> {
  await ensureSchema();
  const res = await sql`
    UPDATE partners SET
      name = ${input.name}, category = ${input.category ?? ""}, description = ${input.description ?? ""},
      address = ${input.address ?? null}, phone = ${input.phone ?? null}, email = ${input.email ?? null},
      website = ${input.website ?? null}, discount = ${input.discount ?? null}
    WHERE id = ${id}
    RETURNING *;
  `;
  if (res.rows.length === 0) throw new Error(`Partner nicht gefunden (id=${id}).`);
  revalidateTag(TAGS.partners);
  return rowToPartner(res.rows[0]);
}

export async function deletePartner(id: string): Promise<void> {
  await ensureSchema();
  await sql`DELETE FROM partners WHERE id = ${id};`;
  revalidateTag(TAGS.partners);
}

export async function reorderPartners(orderedIds: string[]): Promise<void> {
  await ensureSchema();
  for (let i = 0; i < orderedIds.length; i++) {
    await sql`UPDATE partners SET sort_order = ${i} WHERE id = ${orderedIds[i]};`;
  }
  revalidateTag(TAGS.partners);
}

// ---------- VORSTAND ----------

export const getBoard = unstable_cache(
  async (): Promise<BoardMemberItem[]> => {
    if (!isDbConfigured()) return seedBoard.map((b, i) => ({ id: `brd_${i}`, ...b, sortOrder: i })) as BoardMemberItem[];
    const { rows } = await readQuery(() => sql`SELECT * FROM board_members ORDER BY sort_order ASC;`);
    return rows.map(rowToBoard);
  },
  ["board"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.board] }
);

export async function createBoardMember(input: Omit<BoardMemberItem, "id" | "sortOrder">): Promise<BoardMemberItem> {
  await ensureSchema();
  const id = genId("brd");
  const { rows: mx } = await sql`SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM board_members;`;
  const res = await sql`
    INSERT INTO board_members (id, name, role, description, image_url, sort_order)
    VALUES (${id}, ${input.name}, ${input.role ?? ""}, ${input.description ?? null}, ${input.imageUrl ?? null}, ${mx[0].next})
    RETURNING *;
  `;
  revalidateTag(TAGS.board);
  return rowToBoard(res.rows[0]);
}

export async function updateBoardMember(id: string, input: Omit<BoardMemberItem, "id" | "sortOrder">): Promise<BoardMemberItem> {
  await ensureSchema();
  const res = await sql`
    UPDATE board_members SET
      name = ${input.name}, role = ${input.role ?? ""},
      description = ${input.description ?? null}, image_url = ${input.imageUrl ?? null}
    WHERE id = ${id}
    RETURNING *;
  `;
  if (res.rows.length === 0) throw new Error(`Vorstandsmitglied nicht gefunden (id=${id}).`);
  revalidateTag(TAGS.board);
  return rowToBoard(res.rows[0]);
}

export async function deleteBoardMember(id: string): Promise<string[]> {
  await ensureSchema();
  const res = await sql`DELETE FROM board_members WHERE id = ${id} RETURNING image_url;`;
  revalidateTag(TAGS.board);
  return res.rows.flatMap((r) => (r.image_url ? [r.image_url as string] : []));
}

export async function reorderBoard(orderedIds: string[]): Promise<void> {
  await ensureSchema();
  for (let i = 0; i < orderedIds.length; i++) {
    await sql`UPDATE board_members SET sort_order = ${i} WHERE id = ${orderedIds[i]};`;
  }
  revalidateTag(TAGS.board);
}

// ---------- ADMIN-BENUTZER ----------

export async function verifyLogin(username: string, password: string): Promise<AdminUser | null> {
  if (!isDbConfigured()) return null;
  // Beim Login erstmalig das Schema sicherstellen (legt bei Erstnutzung die
  // Admin-Benutzer an). Danach greift readQuery als Selbstheilung.
  await ensureSchema();
  const { rows } = await readQuery(() => sql`SELECT * FROM admin_users WHERE username = ${username};`);
  if (rows.length === 0) { await dummyVerify(password); return null; }
  const check = await verifyPassword(password, String(rows[0].password_hash));
  if (!check.ok) return null;
  // Altes (schwaches) Hash-Format beim erfolgreichen Login durch das sichere ersetzen
  if (check.upgrade) {
    try { await sql`UPDATE admin_users SET password_hash = ${await hashPasswordSecure(password)} WHERE username = ${username};`; } catch { /* beim nächsten Login erneut */ }
  }
  return { username: rows[0].username, name: rows[0].name || "", role: rows[0].role as AdminRole };
}

export async function getAdminUsers(): Promise<AdminUser[]> {
  const { rows } = await readQuery(() => sql`SELECT username, name, role FROM admin_users ORDER BY role DESC, username ASC;`);
  return rows.map((r) => ({ username: r.username, name: r.name || "", role: r.role as AdminRole }));
}

// Rolle und Anlagedatum (ms) eines Admin-Kontos. null = Konto gibt es nicht (mehr).
export async function getAdminAccount(username: string): Promise<{ role: AdminRole; createdAt: number } | null> {
  if (!isDbConfigured()) return null;
  const { rows } = await readQuery(() => sql`SELECT role, created_at FROM admin_users WHERE username = ${username};`);
  return rows.length ? { role: rows[0].role as AdminRole, createdAt: new Date(rows[0].created_at).getTime() } : null;
}

export async function createAdminUser(input: {
  username: string;
  name: string;
  role: AdminRole;
  password: string;
}): Promise<void> {
  await ensureSchema();
  const exists = await sql`SELECT 1 FROM admin_users WHERE username = ${input.username};`;
  if (exists.rows.length > 0) throw new Error("Benutzername bereits vergeben.");
  const h = await hashPasswordSecure(input.password);
  await sql`
    INSERT INTO admin_users (username, password_hash, role, name)
    VALUES (${input.username}, ${h}, ${input.role}, ${input.name});
  `;
}

export async function updateAdminUser(
  username: string,
  input: { name?: string; role?: AdminRole; password?: string }
): Promise<void> {
  await ensureSchema();
  if (input.name !== undefined) {
    await sql`UPDATE admin_users SET name = ${input.name} WHERE username = ${username};`;
  }
  if (input.role !== undefined) {
    await sql`UPDATE admin_users SET role = ${input.role} WHERE username = ${username};`;
  }
  if (input.password) {
    const h = await hashPasswordSecure(input.password);
    await sql`UPDATE admin_users SET password_hash = ${h} WHERE username = ${username};`;
  }
}

export async function deleteAdminUser(username: string): Promise<void> {
  await ensureSchema();
  const sa = await sql`SELECT COUNT(*)::int AS c FROM admin_users WHERE role = 'superadmin';`;
  const target = await sql`SELECT role FROM admin_users WHERE username = ${username};`;
  if (target.rows.length && target.rows[0].role === "superadmin" && sa.rows[0].c <= 1) {
    throw new Error("Der letzte Super-Admin kann nicht gelöscht werden.");
  }
  await sql`DELETE FROM admin_users WHERE username = ${username};`;
}

// ---------- EINSTELLUNGEN (z.B. Maintenance Mode) ----------

export async function getSetting(key: string): Promise<string | null> {
  if (!isDbConfigured()) return null;
  const { rows } = await readQuery(() => sql`SELECT value FROM app_settings WHERE key = ${key};`);
  return rows.length ? rows[0].value : null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await ensureSchema();
  await sql`
    INSERT INTO app_settings (key, value) VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE SET value = ${value};
  `;
  revalidateTag(TAGS.settings);
}

// Gecacht: wird im Layout bei jedem Seitenaufruf gelesen. setSetting/setMaintenance
// lösen über den "settings"-Tag sofort eine Aktualisierung aus.
export const getMaintenance = unstable_cache(
  async (): Promise<boolean> => {
    try {
      return (await getSetting("maintenance")) === "true";
    } catch {
      return false;
    }
  },
  ["maintenance"],
  { revalidate: PUBLIC_REVALIDATE, tags: [TAGS.settings] }
);

export async function setMaintenance(on: boolean): Promise<void> {
  await setSetting("maintenance", on ? "true" : "false");
}
