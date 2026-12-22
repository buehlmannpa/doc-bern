import { test, expect, type APIRequestContext } from "@playwright/test";
import { createHash } from "node:crypto";
import pg from "pg";
import { apiLogin, loginUi, uniq } from "./helpers";

// Sicherheit: Sperre nach Fehlversuchen, sicherer Passwort-Hash, Passwort-Länge, Sicherheits-Header.
const DB = process.env.POSTGRES_URL || "postgres://postgres:postgres@localhost:5432/doc_test";
const BASE = "http://localhost:3100";
let ipCounter = 0;
const fakeIp = () => `10.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200)}.${++ipCounter % 250}`;

async function db<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: DB });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}
const client = (playwright: { request: { newContext: (o: object) => Promise<APIRequestContext> } }, ip: string) =>
  playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-forwarded-for": ip } });
const login = (c: APIRequestContext, username: string, password: string) => c.post("/api/auth/login", { data: { username, password } });
const newUser = async (request: APIRequestContext, password = "richtig-12345") => {
  const username = uniq("sec").toLowerCase().replace(/[^a-z0-9]/g, "");
  expect((await request.post("/api/admin/users", { data: { username, name: "Sec", role: "admin", password } })).status()).toBe(200);
  return username;
};

test.describe("Sicherheit", () => {
  test("Sicherheits-Header sind gesetzt (Seiten und Schnittstellen)", async ({ request }) => {
    for (const path of ["/", "/admin/login", "/api/events"]) {
      const h = (await request.get(path)).headers();
      expect(h["x-frame-options"], path).toBe("DENY");
      expect(h["x-content-type-options"], path).toBe("nosniff");
      expect(h["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
      expect(h["strict-transport-security"], path).toContain("max-age=");
      expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
      expect(h["content-security-policy"], path).toContain("object-src 'none'");
    }
  });

  test("Die Sicherheits-Richtlinie blockiert keine eigenen Seiten (keine Verstösse in der Konsole)", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => { if (/content security policy|refused to/i.test(m.text())) problems.push(m.text()); });
    page.on("pageerror", (e) => problems.push(e.message));
    for (const path of ["/", "/events", "/newsletter", "/partners", "/rabatte", "/settings"]) await page.goto(path);
    await loginUi(page);
    for (const path of ["/admin", "/admin/news", "/admin/events", "/admin/membership", "/admin/images", "/admin/log"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    expect(problems).toEqual([]);
  });

  test("5 Fehlversuche sperren die Anmeldung für diese Person und Adresse (auch mit richtigem Passwort)", async ({ playwright, request }) => {
    await apiLogin(request);
    const user = await newUser(request);
    const ip = fakeIp();
    const c = await client(playwright, ip);
    for (let i = 0; i < 5; i++) expect((await login(c, user, "falsch")).status()).toBe(401);
    const locked = await login(c, user, "richtig-12345");
    expect(locked.status()).toBe(429);
    expect(Number(locked.headers()["retry-after"])).toBeGreaterThan(60);
    expect((await locked.json()).error).toContain("Zu viele Fehlversuche");
    // Andere Adresse ist nicht betroffen: Wer sich nur vertippt, sperrt niemanden dauerhaft aus
    const other = await client(playwright, fakeIp());
    expect((await login(other, user, "richtig-12345")).status()).toBe(200);
    await c.dispose(); await other.dispose();
  });

  test("Erfolgreiche Anmeldung setzt den Zähler zurück", async ({ playwright, request }) => {
    await apiLogin(request);
    const user = await newUser(request);
    const c = await client(playwright, fakeIp());
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 3; i++) expect((await login(c, user, "falsch")).status()).toBe(401);
      expect((await login(c, user, "richtig-12345")).status()).toBe(200);
    }
    await c.dispose();
  });

  test("20 Fehlversuche von einer Adresse sperren diese Adresse für alle Benutzer", async ({ playwright, request }) => {
    await apiLogin(request);
    const user = await newUser(request);
    const c = await client(playwright, fakeIp());
    for (let i = 0; i < 20; i++) expect((await login(c, `geist${i}`, "falsch")).status()).toBe(401);
    expect((await login(c, user, "richtig-12345")).status()).toBe(429);
    await c.dispose();
  });

  test("Sperre steht im Protokoll", async ({ playwright, request }) => {
    await apiLogin(request);
    const user = await newUser(request);
    const c = await client(playwright, fakeIp());
    for (let i = 0; i < 6; i++) await login(c, user, "falsch");
    const log = await (await request.get(`/api/admin/audit?q=${user}&limit=20`)).json();
    expect(log.entries.some((e: { detail: string }) => /gesperrt/.test(e.detail ?? ""))).toBeTruthy();
    await c.dispose();
  });

  test("Passwörter werden mit scrypt gespeichert und nie im Klartext", async ({ request }) => {
    await apiLogin(request);
    const user = await newUser(request, "geheimes-passwort-1");
    const h = await db(async (c) => (await c.query("SELECT password_hash FROM admin_users WHERE username = $1", [user])).rows[0].password_hash as string);
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(h).not.toContain("geheimes");
    const user2 = await newUser(request, "geheimes-passwort-1");
    const h2 = await db(async (c) => (await c.query("SELECT password_hash FROM admin_users WHERE username = $1", [user2])).rows[0].password_hash as string);
    expect(h2).not.toBe(h); // gleiches Passwort, anderer Zufallswert
  });

  test("Altes Passwort-Format funktioniert weiter und wird beim Login ersetzt, bei falschem Passwort nicht", async ({ playwright, request }) => {
    await apiLogin(request);
    const user = await newUser(request);
    const legacy = createHash("sha256").update("altes-passwort-99::test-secret::pw").digest("hex");
    await db((c) => c.query("UPDATE admin_users SET password_hash = $1 WHERE username = $2", [legacy, user]));
    const get = () => db(async (c) => (await c.query("SELECT password_hash FROM admin_users WHERE username = $1", [user])).rows[0].password_hash as string);
    const api = await client(playwright, fakeIp());
    expect((await login(api, user, "falsch")).status()).toBe(401);
    expect(await get()).toBe(legacy);
    expect((await login(api, user, "altes-passwort-99")).status()).toBe(200);
    expect((await get()).startsWith("scrypt$")).toBe(true);
    expect((await login(api, user, "altes-passwort-99")).status()).toBe(200); // auch danach
    expect((await login(api, user, "falsch")).status()).toBe(401);
    await api.dispose();
  });

  test("Passwort muss mindestens 10 Zeichen lang sein (neu und beim Ändern)", async ({ request }) => {
    await apiLogin(request);
    const username = uniq("pw").toLowerCase().replace(/[^a-z0-9]/g, "");
    const short = await request.post("/api/admin/users", { data: { username, name: "x", role: "admin", password: "kurz-123" } });
    expect(short.status()).toBe(400);
    expect((await short.json()).error).toContain("mindestens 10");
    expect((await request.post("/api/admin/users", { data: { username, name: "x", role: "admin", password: "lang-genug-1" } })).status()).toBe(200);
    expect((await request.put("/api/admin/users", { data: { username, password: "kurz" } })).status()).toBe(400);
    expect((await request.put("/api/admin/users", { data: { username, password: "neu-und-lang-2" } })).status()).toBe(200);
  });
});
