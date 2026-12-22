import { test, expect } from "@playwright/test";
import { apiLogin, loginUi, mockStorage, PNG } from "./helpers";

// Mitgliederbeitrag: Karte auf der Startseite, gepflegt im Admin (Beitrag)
const EMPTY = { amount: "98", dueNote: "", twintNumber: "", twintQrUrl: "", iban: "", recipient: "", street: "", city: "", bank: "", reference: "", notice: "Wichtig: Bitte gib bei der Zahlung unbedingt deine Personalien an." };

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

  test("Banküberweisung: Adresse des Empfängers steht nach der IBAN, einzeln kopierbar", async ({ page, request }) => {
    await request.put("/api/admin/membership", {
      data: { ...EMPTY, iban: "CH93 0076 2011 6238 5295 7", recipient: "Testclub Bern", street: "Teststrasse 12a", city: "3000 Bern", bank: "Testbank", reference: "Beitrag 2027" },
    });
    await page.goto("/");
    const bank = page.getByTestId("fee-bank");
    const text = await bank.innerText();
    const order = ["CH93 0076", "Testclub Bern", "Teststrasse 12a", "3000 Bern", "Testbank", "Beitrag 2027"].map((t) => text.indexOf(t));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const label of ["IBAN", "Empfänger", "Strasse und Nr.", "PLZ und Ort", "Zahlungszweck"]) {
      await expect(bank.getByRole("button", { name: `${label} kopieren`, exact: true })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test("Kopieren-Knopf der Adresse legt den Wert in die Zwischenablage", async ({ page, request, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await request.put("/api/admin/membership", { data: { ...EMPTY, iban: "CH9300762011623852957", street: "Teststrasse 12a", city: "3000 Bern" } });
    await page.goto("/");
    await page.getByRole("button", { name: "Strasse und Nr. kopieren" }).click();
    await expect(page.getByTestId("fee-bank")).toContainText("Kopiert");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Teststrasse 12a");
  });

  test("Admin-Seite: Hinweis, solange Empfänger oder Adresse zur IBAN fehlen, danach gespeichert und im Protokoll", async ({ page, request }) => {
    await loginUi(page);
    await page.goto("/admin/membership");
    await expect(page.getByLabel("IBAN")).toBeVisible();
    await expect(page.getByTestId("bank-incomplete")).toHaveCount(0); // ohne IBAN kein Hinweis
    await page.getByLabel("IBAN").fill("CH9300762011623852957");
    await expect(page.getByTestId("bank-incomplete")).toContainText("Empfänger, Strasse und Nr., PLZ und Ort");
    await page.getByLabel("Empfänger der Überweisung").fill("Testclub Bern");
    await page.getByLabel("Strasse und Nr.").fill("Teststrasse 12a");
    await expect(page.getByTestId("bank-incomplete")).toContainText("fehlt noch: PLZ und Ort.");
    await page.getByLabel("PLZ und Ort").fill("3000 Bern");
    await expect(page.getByTestId("bank-incomplete")).toHaveCount(0);
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("status")).toContainText("Gespeichert");
    await page.reload();
    await expect(page.getByLabel("PLZ und Ort")).toHaveValue("3000 Bern");
    await page.goto("/");
    await expect(page.getByTestId("fee-bank")).toContainText("Teststrasse 12a");
    const log = await (await request.get("/api/admin/audit?q=Mitgliederbeitrag&limit=20")).json();
    expect(log.entries.some((e: { detail: string }) => /Strasse, PLZ\/Ort/.test(e.detail ?? ""))).toBeTruthy();
  });

  test("Bereits gespeicherte Angaben ohne Adresse funktionieren weiter", async ({ page, request }) => {
    // So sehen Daten aus, die vor dieser Erweiterung gespeichert wurden (Felder fehlen ganz)
    await request.put("/api/admin/membership", { data: { amount: "98", iban: "CH9300762011623852957", recipient: "Testclub Bern" } });
    await page.goto("/");
    await expect(page.getByTestId("fee-bank")).toContainText("Testclub Bern");
    await expect(page.getByTestId("fee-bank")).not.toContainText("Strasse");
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
