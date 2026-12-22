import { test, expect, type APIRequestContext } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { apiLogin, uniq } from "./helpers";

// Wird ein Admin gelöscht, muss der Zugriff sofort weg sein, auch mit einer noch laufenden Anmeldung.
const BASE = "http://localhost:3100";
const PW = "richtig-12345";
type PW_ = { request: { newContext: (o: object) => Promise<APIRequestContext> } };

const newName = () => uniq("zugriff").toLowerCase().replace(/[^a-z0-9]/g, "");
const createUser = async (request: APIRequestContext, username: string, role = "admin") =>
  expect((await request.post("/api/admin/users", { data: { username, name: "Zugriff", role, password: PW } })).status()).toBe(200);
const removeUser = async (request: APIRequestContext, username: string) =>
  expect((await request.delete(`/api/admin/users?username=${username}`)).status()).toBe(200);
const signIn = async (playwright: PW_, username: string) => {
  const c = await playwright.request.newContext({ baseURL: BASE });
  expect((await c.post("/api/auth/login", { data: { username, password: PW } })).status()).toBe(200);
  return c;
};

// Alle Admin-Schnittstellen und ihre Methoden direkt aus dem Code lesen: Eine neue Route ohne Prüfung fällt so automatisch auf.
const API_DIR = "src/app/api/admin";
const ENDPOINTS = fs.readdirSync(API_DIR).flatMap((name) => {
  const src = fs.readFileSync(path.join(API_DIR, name, "route.ts"), "utf8");
  return [...src.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => ({ name, method: m[1] }));
});
// /upload ist der Direkt-Upload zu Vercel Blob. Ohne Blob-Token (wie in den Tests) antwortet er allen mit 503,
// darum wird dort nur im Code geprüft, dass die Kontrolle vorhanden ist (nächster Test).
const CHECKED = ENDPOINTS.filter((e) => e.name !== "upload");

test.describe("Zugriff gelöschter Admins", () => {
  test("Gelöschter Admin wird mit laufender Anmeldung von jeder Admin-Schnittstelle abgewiesen", async ({ playwright, request }) => {
    expect(CHECKED.length).toBeGreaterThan(25); // Schutz davor, dass die Liste aus Versehen leer ist
    await apiLogin(request);
    const username = newName();
    await createUser(request, username, "superadmin");
    const c = await signIn(playwright, username);
    expect((await c.get("/api/admin/news")).status()).toBe(200); // vorher: Zugriff
    expect((await c.get("/api/admin/users")).status()).toBe(200);
    await removeUser(request, username);

    const open: string[] = [];
    for (const { name, method } of CHECKED) {
      const res = await c.fetch(`/api/admin/${name}`, { method, ...(method === "GET" || method === "DELETE" ? {} : { data: {} }) });
      if (![401, 403].includes(res.status())) open.push(`${method} ${name}: ${res.status()}`);
    }
    expect(open).toEqual([]);
    await c.dispose();
  });

  test("Jede Admin-Schnittstelle prüft das Konto in der Datenbank (nicht nur das Cookie)", async () => {
    const missing = fs.readdirSync(API_DIR).flatMap((name) => {
      const src = fs.readFileSync(path.join(API_DIR, name, "route.ts"), "utf8");
      return src
        .split(/(?=export async function (?:GET|POST|PUT|PATCH|DELETE)\b)/)
        .slice(1)
        .filter((body) => !/await (denyUnlessAdmin|requireSuperadmin|currentUser)\(\)/.test(body))
        .map((body) => `${name}: ${body.slice(0, 40)}`);
    });
    expect(missing).toEqual([]);
  });

  test("Schreibversuche eines gelöschten Admins haben keine Wirkung (IBAN, Wartungsmodus, News)", async ({ playwright, request }) => {
    await apiLogin(request);
    const before = (await (await request.get("/api/admin/membership")).json()).membership;
    const username = newName();
    await createUser(request, username);
    const c = await signIn(playwright, username);
    await removeUser(request, username);

    const title = uniq("Unerlaubt");
    expect((await c.put("/api/admin/membership", { data: { ...before, iban: "CH0000000000000000000" } })).status()).toBe(401);
    expect((await c.put("/api/admin/settings", { data: { maintenance: true } })).status()).toBe(401);
    expect((await c.post("/api/admin/news", { data: { title, summary: "x", category: "club" } })).status()).toBe(401);

    expect((await (await request.get("/api/admin/membership")).json()).membership).toEqual(before);
    expect((await (await request.get("/api/admin/settings")).json()).maintenance).toBe(false);
    expect(await (await request.get("/api/admin/news")).text()).not.toContain(title);
    await c.dispose();
  });

  test("Gleicher Benutzername neu angelegt: alte Anmeldung bleibt ungültig, neue funktioniert", async ({ playwright, request }) => {
    await apiLogin(request);
    const username = newName();
    await createUser(request, username);
    const old = await signIn(playwright, username);
    await removeUser(request, username);
    await new Promise((r) => setTimeout(r, 5_500)); // länger als die Reserve für abweichende Uhren
    await createUser(request, username);
    expect((await old.get("/api/admin/news")).status()).toBe(401);
    const fresh = await signIn(playwright, username);
    expect((await fresh.get("/api/admin/news")).status()).toBe(200);
    await old.dispose();
    await fresh.dispose();
  });

  test("Herabgestufter Super-Admin verliert die Super-Admin-Rechte sofort, bleibt aber Admin", async ({ playwright, request }) => {
    await apiLogin(request);
    const username = newName();
    await createUser(request, username, "superadmin");
    const c = await signIn(playwright, username);
    expect((await c.get("/api/admin/users")).status()).toBe(200);
    expect((await request.put("/api/admin/users", { data: { username, role: "admin" } })).status()).toBe(200);
    expect((await c.get("/api/admin/users")).status()).toBe(403);
    expect((await c.get("/api/admin/audit")).status()).toBe(403);
    expect((await c.get("/api/admin/news")).status()).toBe(200);
    await c.dispose();
  });

  test("Gelöschter Admin mit offener Seite landet beim nächsten Seitenwechsel auf der Anmeldung", async ({ page, request }) => {
    await apiLogin(request);
    const username = newName();
    await createUser(request, username);
    expect((await page.request.post("/api/auth/login", { data: { username, password: PW } })).status()).toBe(200);
    await page.goto("/admin/news");
    await expect(page.getByRole("link", { name: "Vorstand" })).toBeVisible();
    await removeUser(request, username);
    await page.goto("/admin/membership");
    await page.waitForURL(/\/admin\/login/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/); // Cookie ist entfernt
  });
});
