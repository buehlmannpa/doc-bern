import { test, expect, type Page } from "@playwright/test";
import { apiLogin, createVia, loginUi, removeVia, uniq } from "./helpers";
import { toSiteTheme } from "../../src/lib/site-themes";

// Saison-Themes (Admin → Design), hier Weihnachten

const PUBLIC = ["/", "/events", "/newsletter", "/partners", "/rabatte", "/settings", "/rechtliches"];
const season = (page: Page) => page.locator("html").getAttribute("data-season");
const depth = (page: Page) => page.locator("canvas.snow-cap").evaluateAll((c) => c.reduce((s, x) => s + Number((x as HTMLElement).dataset.depth ?? 0), 0));

/** Grösster Abstand zwischen Kachelkante und Schneedecke (Pixel) und Anzahl geprüfter Kacheln */
const capOffset = (page: Page) =>
  page.evaluate(() => {
    const caps = [...document.querySelectorAll<HTMLElement>("canvas.snow-cap")].filter((c) => c.style.display !== "none").map((c) => c.getBoundingClientRect());
    const cards = [...document.querySelectorAll("main .glass-card")].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 60 && r.height > 24);
    const off = cards.map((r) => Math.min(...caps.map((c) => Math.max(Math.abs(c.left - r.left), Math.abs(c.top + 20 - r.top), Math.abs(c.width - r.width)))));
    return { cards: cards.length, caps: caps.length, max: Math.max(...off) };
  });

test.describe("Design", () => {
  test.beforeEach(async ({ request }) => {
    await apiLogin(request);
    expect((await request.put("/api/admin/theme", { data: { theme: "none" } })).status()).toBe(200);
  });
  test.afterEach(async ({ request }) => {
    await request.put("/api/admin/theme", { data: { theme: "none" } });
  });

  test("Admin schaltet Weihnachten ein und aus: App festlich, Admin-Bereich unverändert", async ({ page }) => {
    await loginUi(page);
    await page.goto("/admin/design");
    const toggle = page.getByRole("switch", { name: /Weihnachten/ });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(page.getByRole("status")).toContainText("Weihnachten ist eingeschaltet");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(await season(page)).toBe("none");

    // Wechsel zur App ohne Neuladen und zurück
    await page.getByRole("link", { name: "Zur Startseite" }).locator("visible=true").click();
    await expect(page.getByTestId("season-christmas")).toBeAttached();
    await expect(page.getByText("Frohe Weihnachten")).toBeVisible();
    expect(await season(page)).toBe("christmas");
    await page.goto("/admin/design");
    await expect(page.getByRole("switch", { name: /Weihnachten/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("season-christmas")).toHaveCount(0);
    await expect(page.getByTestId("xmas-scene")).toBeHidden();

    await page.getByRole("switch", { name: /Weihnachten/ }).click();
    await expect(page.getByRole("status")).toContainText("ausgeschaltet");
    await page.goto("/");
    expect(await season(page)).toBe("none");
    await expect(page.getByTestId("season-christmas")).toHaveCount(0);
    await expect(page.getByTestId("xmas-scene")).toHaveCount(0);
    await expect(page.getByText("Frohe Weihnachten")).toHaveCount(0);
  });

  test("Nur mit Anmeldung, unbekannte Designs werden abgelehnt, Änderung steht im Protokoll", async ({ request, playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    expect((await anon.get("/api/admin/theme")).status()).toBe(401);
    expect((await anon.put("/api/admin/theme", { data: { theme: "christmas" } })).status()).toBe(401);
    for (const theme of ["fasnacht", "", null, 5]) expect((await request.put("/api/admin/theme", { data: { theme } })).status(), String(theme)).toBe(400);
    expect((await (await request.get("/api/admin/theme")).json()).theme).toBe("none");
    expect((await request.put("/api/admin/theme", { data: { theme: "christmas" } })).status()).toBe(200);
    const { entries } = await (await request.get("/api/admin/audit?q=Design&limit=3")).json();
    expect(entries[0].detail).toBe("Weihnachten eingeschaltet");
    expect(toSiteTheme("gibt-es-nicht")).toBe("none");
  });

  test("Schnee liegt genau auf den Kacheln, auch nach Aufklappen und Grössenänderung, und wächst", async ({ page, request }) => {
    const title = uniq("Schnee Event");
    const ev = await createVia(request, "events", { title, date: "2099-01-10", time: "10:00", location: "Bern", description: "Ein Text.\n\nNoch ein Text.\n\nUnd noch einer." });
    const ev2 = await createVia(request, "events", { title: uniq("Zweites Event"), date: "2099-01-11", time: "10:00" });
    try {
      await request.put("/api/admin/theme", { data: { theme: "christmas" } });
      await page.goto("/events");
      const good = async (what: string) => {
        await expect.poll(async () => (await capOffset(page)).max, { message: what }).toBeLessThan(1);
        const o = await capOffset(page);
        expect(o.caps, what).toBe(o.cards);
        expect(o.cards).toBeGreaterThan(1);
      };
      await good("nach dem Laden");
      const start = await depth(page);
      expect(start).toBeGreaterThan(0);
      await expect.poll(() => depth(page), { timeout: 25_000, message: "Schnee wächst" }).toBeGreaterThan(start + 0.05);

      const card = page.locator("article:visible", { hasText: title });
      await card.locator("button[aria-expanded]").click(); // der Schnee fängt keine Klicks ab
      await expect(card.getByText("Und noch einer.")).toBeVisible();
      await good("nach dem Aufklappen");
      const vp = page.viewportSize()!;
      await page.setViewportSize({ width: vp.width - 40, height: vp.height });
      await good("nach der Grössenänderung");
      await page.evaluate(() => window.scrollTo(0, 200));
      await good("nach dem Scrollen");
    } finally {
      await removeVia(request, "events", ev.id);
      await removeVia(request, "events", ev2.id);
    }
  });

  test("Beim Antippen rutscht Schnee von der Kachel", async ({ page, request }) => {
    await request.put("/api/admin/theme", { data: { theme: "christmas" } });
    await page.goto("/settings");
    const cap = page.locator("canvas.snow-cap").first();
    const read = async () => Number(await cap.getAttribute("data-depth"));
    await expect.poll(read).toBeGreaterThan(2);
    const before = await read();
    await page.locator("main .glass-card").first().locator("h2").click();
    await expect.poll(read).toBeLessThan(before * 0.75);
  });

  test("Bewegung reduzieren: Schnee liegt, aber es schneit nicht", async ({ page, request }) => {
    await request.put("/api/admin/theme", { data: { theme: "christmas" } });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/settings");
    await expect.poll(() => depth(page)).toBeGreaterThan(0);
    const before = await depth(page);
    await page.waitForTimeout(1500);
    expect(await depth(page)).toBe(before);
    const painted = await page.getByTestId("snow-sky").evaluate((c) => {
      const el = c as HTMLCanvasElement;
      return el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data.some((v) => v > 0);
    });
    expect(painted).toBe(false);
  });

  test("Alle Seiten: kein seitliches Scrollen, keine Fehler, keine fremden Aufrufe, Dunkel und Hell", async ({ page, request, baseURL }) => {
    await request.put("/api/admin/theme", { data: { theme: "christmas" } });
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
    page.on("request", (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(baseURL!) && !r.url().includes(".public.blob.vercel-storage.com")) problems.push(r.url()); });
    for (const [i, path] of PUBLIC.entries()) {
      await page.emulateMedia({ colorScheme: i % 2 ? "dark" : "light" });
      await page.goto(path);
      await expect(page.getByTestId("season-christmas"), path).toBeAttached();
      await expect(page.locator("canvas.snow-cap").first(), path).toBeAttached();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    }
    expect(problems).toEqual([]);
  });
});
