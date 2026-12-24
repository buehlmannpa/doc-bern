import { test, expect } from "@playwright/test";
import pg from "pg";
import { ADMIN, apiLogin, loginUi } from "./helpers";
import { cleanLegal, missingLegal } from "../../src/lib/legal-info";

// Rechtliches: Impressum, Datenschutz, Urheberrecht. Angaben pflegt ein Super-Admin (Admin → Rechtliches).

const FULL = { name: "Testclub Bern", street: "Teststrasse 1", city: "3000 Bern", email: "test@example.org", phone: "", responsible: "", dbCountry: "Deutschland" };
const PUBLIC = ["/", "/events", "/newsletter", "/partners", "/rabatte", "/settings", "/rechtliches"];
const DB = process.env.POSTGRES_URL || "postgres://postgres:postgres@localhost:5432/doc_test";

test.describe("Rechtliches", () => {
  test.beforeEach(async ({ request }) => {
    await apiLogin(request);
    expect((await request.put("/api/admin/legal", { data: {} })).status()).toBe(200);
  });
  test.afterEach(async ({ request }) => {
    await request.put("/api/admin/legal", { data: {} });
  });

  test("Pflichtangaben: Name, Adresse, gültige E-Mail und Land der Datenbank", () => {
    expect(missingLegal(cleanLegal(FULL))).toEqual([]);
    expect(missingLegal(cleanLegal({ ...FULL, email: "keine-adresse" }))).toEqual(["E-Mail"]);
    expect(missingLegal(cleanLegal({ ...FULL, street: "   ", dbCountry: 5 }))).toEqual(["Strasse und Nr.", "Land der Datenbank"]);
    expect(missingLegal(cleanLegal(null))).toHaveLength(5);
  });

  test("Unvollständig: keine Fusszeile, Seite ist als Entwurf gekennzeichnet", async ({ page, request }) => {
    await request.put("/api/admin/legal", { data: { ...FULL, email: "" } });
    await page.goto("/");
    await expect(page.getByTestId("legal-footer")).toHaveCount(0);
    await page.goto("/rechtliches");
    await expect(page.getByTestId("legal-draft")).toBeVisible();
    await expect(page.locator("#impressum")).toContainText("[Angabe fehlt noch]");
  });

  test("Super-Admin füllt das Formular aus: Fusszeile auf allen Mitglieder-Seiten, nicht im Admin", async ({ page }) => {
    await loginUi(page);
    await page.goto("/admin/legal");
    await expect(page.getByTestId("legal-incomplete")).toContainText("Name des Clubs, Strasse und Nr., PLZ und Ort, E-Mail, Land der Datenbank");
    await page.getByLabel(/Name des Clubs/).fill("Testclub <b>Bern</b>");
    await page.getByLabel(/Strasse und Nr/).fill(FULL.street);
    await page.getByLabel(/PLZ und Ort/).fill(FULL.city);
    await page.getByLabel(/^E-Mail/).fill(FULL.email);
    await page.getByLabel(/Vertreten durch/).fill("Test Person, Präsidium");
    await page.getByLabel(/Land, in dem/).fill(FULL.dbCountry);
    await expect(page.getByTestId("legal-incomplete")).toHaveCount(0);
    await page.getByRole("button", { name: "Speichern", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("auf allen Seiten sichtbar");
    await page.reload();
    await expect(page.getByLabel(/Strasse und Nr/)).toHaveValue(FULL.street);
    await expect(page.getByTestId("legal-footer")).toHaveCount(0);

    for (const path of PUBLIC) {
      await page.goto(path);
      const footer = page.getByTestId("legal-footer");
      await expect(footer, path).toContainText(/© 20\d\d Testclub <b>Bern<\/b>/); // als Text, nicht als HTML
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    }
  });

  test("Links der Fusszeile führen zu Impressum und Datenschutz mit den nötigen Angaben", async ({ page, request }) => {
    await request.put("/api/admin/legal", { data: { ...FULL, phone: "+41 31 000 00 00" } });
    await page.goto("/events");
    await page.getByTestId("legal-footer").getByRole("link", { name: "Datenschutz" }).click();
    await expect(page).toHaveURL(/\/rechtliches#datenschutz$/);
    const privacy = page.locator("#datenschutz");
    await expect(privacy).toBeInViewport();
    // Art. 19 DSG: Verantwortlicher, Kontakt, Zweck, Empfänger, Staat; dazu Aufbewahrung und Rechte
    for (const t of ["Verantwortlich ist der Club", FULL.email, "wozu", "Vercel Inc., USA", "Standort: Deutschland", "90 Tagen", "Auskunft", "EDÖB"]) await expect(privacy).toContainText(t);
    await page.getByTestId("legal-footer").getByRole("link", { name: "Impressum" }).click();
    const imprint = page.locator("#impressum");
    await expect(imprint).toBeInViewport();
    for (const t of [FULL.name, FULL.street, FULL.city, "+41 31 000 00 00"]) await expect(imprint).toContainText(t);
    await expect(imprint.getByRole("link", { name: FULL.email })).toHaveAttribute("href", `mailto:${FULL.email}`);
    await expect(page.getByTestId("legal-draft")).toHaveCount(0);
  });

  test("Aussage der Datenschutzerklärung stimmt: Besucher erhalten keine Cookies, keine Aufrufe fremder Dienste", async ({ page, context, baseURL }) => {
    const foreign: string[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (/^https?:$/.test(u.protocol) && u.origin !== new URL(baseURL!).origin && !u.hostname.endsWith(".public.blob.vercel-storage.com")) foreign.push(u.origin);
    });
    for (const path of PUBLIC) await page.goto(path, { waitUntil: "networkidle" });
    expect(await context.cookies()).toEqual([]);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k !== "doc-bern-theme"))).toEqual([]);
    expect(foreign).toEqual([]);
  });

  test("Nur Super-Admins dürfen die Angaben sehen und ändern, Änderungen stehen im Protokoll", async ({ request, playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    expect((await anon.get("/api/admin/legal")).status()).toBe(401);
    expect((await anon.put("/api/admin/legal", { data: FULL })).status()).toBe(401);

    const username = `r${Date.now().toString(36)}`;
    expect((await request.post("/api/admin/users", { data: { username, name: "Test", role: "admin", password: "test-geheim-123" } })).status()).toBe(200);
    try {
      const plain = await playwright.request.newContext({ baseURL });
      expect((await plain.post("/api/auth/login", { data: { username, password: "test-geheim-123" } })).status()).toBe(200);
      expect((await plain.get("/api/admin/legal")).status()).toBe(403);
      expect((await plain.put("/api/admin/legal", { data: FULL })).status()).toBe(403);
      expect(await (await plain.get("/admin")).text()).not.toContain('href="/admin/legal"');
    } finally {
      await request.delete(`/api/admin/users?username=${username}`);
    }

    await request.put("/api/admin/legal", { data: FULL });
    const { entries } = await (await request.get("/api/admin/audit?q=Rechtliches&limit=5")).json();
    expect(entries[0].detail).toContain("Strasse und Nr.");
    expect(entries[0].detail).not.toContain(FULL.street); // nur Feldnamen, keine Werte
  });

  test("Alte Fehlversuche mit IP-Adresse werden bei der nächsten Anmeldung gelöscht", async ({ request }) => {
    const c = new pg.Client({ connectionString: DB });
    await c.connect();
    try {
      await c.query("INSERT INTO login_throttle (key, fails, first_at) VALUES ('ip:192.0.2.1', 1, now() - interval '2 days'), ('ip:192.0.2.2', 1, now()) ON CONFLICT (key) DO UPDATE SET first_at = excluded.first_at");
      expect((await request.post("/api/auth/login", { data: ADMIN })).status()).toBe(200);
      const { rows } = await c.query("SELECT key FROM login_throttle WHERE key LIKE 'ip:192.0.2.%'");
      expect(rows.map((r) => r.key)).toEqual(["ip:192.0.2.2"]);
      await c.query("DELETE FROM login_throttle WHERE key = 'ip:192.0.2.2'");
    } finally {
      await c.end();
    }
  });
});
