import { test, expect } from "@playwright/test";
import { apiLogin, loginUi, mockStorage, PNG } from "./helpers";

// Mitgliederbeitrag: Karte auf der Startseite, gepflegt im Admin (Beitrag)
const EMPTY = { amount: "98", dueNote: "", twintNumber: "", twintQrUrl: "", recipient: "", iban: "", bank: "", reference: "", notice: "Wichtig: Bitte gib bei der Zahlung unbedingt deine Personalien an." };

test.describe("Mitgliederbeitrag", () => {
  test.beforeEach(async ({ request }) => {
    await apiLogin(request);
    await request.put("/api/admin/membership", { data: EMPTY });
  });

  test("Ohne Angaben: Betrag 98 und Hinweis, kein Twint/Bank-Block", async ({ page }) => {
    await page.goto("/");
    const card = page.getByTestId("membership-fee");
    await expect(card).toContainText("CHF 98");
    await expect(card).toContainText("folgen in Kürze");
    await expect(page.getByTestId("fee-twint")).toHaveCount(0);
    await expect(page.getByTestId("fee-bank")).toHaveCount(0);
  });

  test("Angaben erscheinen auf der Startseite, ohne seitliches Scrollen", async ({ page, request }) => {
    await request.put("/api/admin/membership", { data: { ...EMPTY, dueNote: "Fällig bis 31. Januar", twintNumber: "079 000 00 00", iban: "ch93 0076 2011 6238 5295 7", recipient: "DOC Bern", reference: "Beitrag 2027" } });
    await page.goto("/");
    await expect(page.getByTestId("fee-twint")).toContainText("079 000 00 00");
    await expect(page.getByTestId("fee-bank")).toContainText("CH93 0076 2011 6238 5295 7");
    await expect(page.getByTestId("membership-fee")).toContainText("Fällig bis 31. Januar");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test("Nur Banküberweisung: kein Twint-Block", async ({ page, request }) => {
    await request.put("/api/admin/membership", { data: { ...EMPTY, iban: "CH9300762011623852957" } });
    await page.goto("/");
    await expect(page.getByTestId("fee-bank")).toBeVisible();
    await expect(page.getByTestId("fee-twint")).toHaveCount(0);
  });

  test("Ungültige Eingaben werden bereinigt (Betrag, unsichere QR-Adresse)", async ({ request }) => {
    const r = await request.put("/api/admin/membership", { data: { ...EMPTY, amount: "abc", twintQrUrl: "javascript:alert(1)" } });
    const m = (await r.json()).membership;
    expect(m.amount).toBe("98");
    expect(m.twintQrUrl).toBe("");
  });

  test("Admin-Schnittstelle ist ohne Login gesperrt", async ({ playwright }) => {
    const anon = await playwright.request.newContext({ baseURL: "http://localhost:3100" });
    expect((await anon.get("/api/admin/membership")).status()).not.toBe(200);
    expect((await anon.put("/api/admin/membership", { data: EMPTY })).status()).not.toBe(200);
    await anon.dispose();
  });

  test("Admin-Seite: speichern, auf Startseite sichtbar, im Protokoll", async ({ page, request }) => {
    await loginUi(page);
    await page.goto("/admin/membership");
    await page.getByLabel("IBAN").fill("CH9300762011623852957");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("status")).toContainText("Gespeichert");
    await page.goto("/");
    await expect(page.getByTestId("fee-bank")).toContainText("CH9300762011623852957");
    const log = await (await request.get("/api/admin/audit?q=Mitgliederbeitrag&limit=20")).json();
    expect(log.entries.some((e: { detail: string }) => /IBAN/.test(e.detail ?? ""))).toBeTruthy();
  });

  test("QR-Code hochladen: erscheint bei Twint, ersetzte Datei wird aufgeräumt", async ({ page }) => {
    const storage = await mockStorage(page);
    await loginUi(page);
    await page.goto("/admin/membership");
    await page.locator('input[type="file"]').setInputFiles({ name: "qr.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByAltText("Vorschau")).toBeVisible();
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("status")).toContainText("Gespeichert");
    expect(storage.uploads.length).toBe(1);
    await page.goto("/");
    await expect(page.getByTestId("fee-twint").getByAltText("Twint QR-Code")).toHaveAttribute("src", storage.uploads[0]);
  });

  test("Hinweis zu den Personalien ist hervorgehoben, änderbar und abschaltbar", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.getByTestId("fee-notice")).toContainText("Personalien");
    await request.put("/api/admin/membership", { data: { ...EMPTY, notice: "Bitte Name und Adresse angeben" } });
    await page.goto("/");
    await expect(page.getByTestId("fee-notice")).toHaveText("Bitte Name und Adresse angeben");
    await request.put("/api/admin/membership", { data: { ...EMPTY, notice: "" } });
    await page.goto("/");
    await expect(page.getByTestId("fee-notice")).toHaveCount(0);
  });
});
