import { test, expect, type APIRequestContext } from "@playwright/test";
import { createHmac } from "node:crypto";
import pg from "pg";
import { ADMIN, loginUi } from "./helpers";

// Sitzung: automatische Abmeldung bei Inaktivität (30 Min.), absolute Höchstdauer (12 Std.), Cookie-Schutz.
// Zeitfälle: Das Cookie wird hier mit dem Test-Geheimnis selbst gebaut (gleiches Verfahren wie die App).
const SECRET = "test-secret";
const MIN = 60_000;
const token = (iat: number, last: number, user = "patrick") => {
  const body = `${user}|${iat}|${last}`;
  return `${body}|${createHmac("sha256", SECRET).update(body).digest("hex")}`;
};
const ctx = async (playwright: { request: { newContext: (o: object) => Promise<APIRequestContext> } }, cookie?: string) =>
  playwright.request.newContext({ baseURL: "http://localhost:3100", extraHTTPHeaders: cookie ? { cookie: `doc_admin_session=${cookie}` } : {} });

test.describe("Sitzung und automatische Abmeldung", () => {
  // Die Test-Datenbank ist frisch, das Konto also erst Sekunden alt. Anmeldungen von vor der Anlage des Kontos sind
  // ungültig (siehe admin-zugriff.spec.ts). Für die Zeitfälle hier muss das Konto darum älter sein.
  test.beforeAll(async ({ request }) => {
    await request.post("/api/auth/login", { data: ADMIN }); // legt Tabellen und Konten an
    const c = new pg.Client({ connectionString: process.env.POSTGRES_URL || "postgres://postgres:postgres@localhost:5432/doc_test" });
    await c.connect();
    await c.query("UPDATE admin_users SET created_at = now() - interval '2 days' WHERE username = 'patrick'");
    await c.end();
  });

  test("Selbst gebautes, frisches Cookie ist gültig (Prüfung der Testhilfe)", async ({ playwright }) => {
    const now = Date.now();
    const api = await ctx(playwright, token(now, now));
    expect(((await (await api.get("/api/admin/me")).json()).user?.username)).toBe("patrick");
    await api.dispose();
  });

  test("Anmelden setzt ein geschütztes Cookie mit Zeitstempeln, begrenzt auf 12 Stunden", async ({ request }) => {
    const res = await request.post("/api/auth/login", { data: ADMIN });
    const setCookie = res.headers()["set-cookie"];
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=lax/i);
    expect(setCookie).toMatch(/Max-Age=43200/i);
    const value = decodeURIComponent(setCookie.match(/doc_admin_session=([^;]+)/)![1]);
    expect(value.split("|")).toHaveLength(4);
  });

  test("Nach 31 Minuten ohne Aktivität ist die Sitzung ungültig (Seiten und Schnittstellen)", async ({ playwright }) => {
    const now = Date.now();
    const api = await ctx(playwright, token(now - 40 * MIN, now - 31 * MIN));
    expect((await api.get("/api/admin/news")).status()).toBe(401);
    expect((await api.get("/api/admin/me")).status()).toBe(401);
    const page = await api.get("/admin", { maxRedirects: 0 });
    expect(page.status()).toBe(307);
    expect(page.headers().location).toContain("/admin/login");
    await api.dispose();
  });

  test("Nach 29 Minuten ohne Aktivität ist die Sitzung noch gültig und wird verlängert", async ({ playwright }) => {
    const now = Date.now();
    const api = await ctx(playwright, token(now - 40 * MIN, now - 29 * MIN));
    const res = await api.get("/api/admin/me");
    expect((await res.json()).user?.username).toBe("patrick");
    const renewed = res.headers()["set-cookie"];
    expect(renewed).toMatch(/doc_admin_session=/);
    const parts = decodeURIComponent(renewed.match(/doc_admin_session=([^;]+)/)![1]).split("|");
    expect(Date.now() - Number(parts[2])).toBeLessThan(MIN); // "zuletzt aktiv" ist jetzt neu
    expect(parts[1]).toBe(String(now - 40 * MIN)); // Startzeit bleibt, die absolute Dauer läuft weiter
    await api.dispose();
  });

  test("Nach 12 Stunden ist die Sitzung auch bei ständiger Aktivität ungültig", async ({ playwright }) => {
    const now = Date.now();
    const api = await ctx(playwright, token(now - 12 * 60 * MIN - 5 * MIN, now - MIN));
    expect((await api.get("/api/admin/news")).status()).toBe(401);
    await api.dispose();
  });

  test("Verfälschtes, altes oder fremd signiertes Cookie wird abgelehnt", async ({ playwright }) => {
    const now = Date.now();
    const good = token(now, now);
    const [u, iat, last, sig] = good.split("|");
    const bad = [
      `${u}|${iat}|${Number(last) + 1000}|${sig}`, // Zeit verändert
      `admin|${iat}|${last}|${sig}`, // anderer Benutzer
      `${u}|${iat}|${last}|${"0".repeat(64)}`, // falsche Signatur
      `${u}|${"0".repeat(64)}`, // altes Format ohne Zeiten
      `${u}|${now + 10 * 60 * MIN}|${now + 10 * 60 * MIN}|x`, // Zeit aus der Zukunft
      "",
    ];
    for (const c of bad) {
      const api = await ctx(playwright, c || undefined);
      expect((await api.get("/api/admin/news")).status(), c).toBe(401);
      await api.dispose();
    }
  });

  test("Aktiver Admin bleibt angemeldet: Meldung an den Server alle 5 Minuten", async ({ page }) => {
    await loginUi(page);
    await page.clock.install();
    await page.goto("/admin/news");
    const hb = page.waitForRequest((r) => r.url().includes("/api/admin/me"), { timeout: 10000 });
    // Admin ist 6 Minuten lang aktiv (alle Minute eine Mausbewegung)
    for (let i = 0; i < 7; i++) {
      await page.mouse.move(100 + i * 10, 100);
      await page.clock.fastForward("01:00");
    }
    await hb;
    await expect(page.getByTestId("idle-warning")).toHaveCount(0);
  });

  test("Ohne Aktivität: Warnung, dann automatische Abmeldung mit Hinweis und Protokoll-Eintrag", async ({ page, request }) => {
    await loginUi(page);
    await page.clock.install();
    await page.goto("/admin/news");
    await page.clock.fastForward("27:30");
    await expect(page.getByTestId("idle-warning")).toBeVisible();
    await page.clock.fastForward("02:00");
    await page.waitForURL(/\/admin\/login\?timeout=1/);
    await expect(page.getByTestId("timeout-notice")).toContainText("wegen Inaktivität abgemeldet");
    // Nach der Abmeldung ist der Admin-Bereich gesperrt
    await page.goto("/admin/news");
    await expect(page).toHaveURL(/\/admin\/login/);
    await request.post("/api/auth/login", { data: ADMIN });
    const log = await (await request.get("/api/admin/audit?q=Inaktiv&limit=20")).json();
    expect(log.entries.some((e: { action: string; detail: string }) => e.action === "logout" && /Inaktivität/.test(e.detail ?? ""))).toBeTruthy();
  });

  test("«Angemeldet bleiben» schliesst die Warnung und verlängert die Sitzung", async ({ page }) => {
    await loginUi(page);
    await page.clock.install();
    await page.goto("/admin/news");
    await page.clock.fastForward("27:30");
    await expect(page.getByTestId("idle-warning")).toBeVisible();
    await page.getByRole("button", { name: "Angemeldet bleiben" }).click();
    await expect(page.getByTestId("idle-warning")).toHaveCount(0);
    await page.clock.fastForward("10:00");
    await expect(page).toHaveURL(/\/admin\/news/);
  });
});
