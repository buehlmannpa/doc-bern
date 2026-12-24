import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { apiLogin, createVia, removeVia, uniq } from "./helpers";
import releases from "../../src/lib/releases.json";

// Funktionen für Mitglieder (läuft auf Desktop und Smartphone): Kalender, Darstellung, Startseite

test.describe("Kalender-Export", () => {
  test("Standard-Aktion lädt eine .ics-Datei mit den Event-Daten, weitere Optionen enthalten Google", async ({ page, request }) => {
    await apiLogin(request);
    const title = uniq("Kalender Event");
    const ev = await createVia(request, "events", {
      title, date: "2099-05-10", time: "14:30", location: "Thun, Schweiz", description: "Treffpunkt am See",
    });
    try {
      await page.goto("/events");
      const card = page.locator("article:visible", { hasText: title });
      await card.locator("button[aria-expanded]").click();
      await expect(card.getByText("Treffpunkt am See")).toBeVisible();

      const [download] = await Promise.all([
        page.waitForEvent("download"),
        card.getByRole("button", { name: /Zum Kalender hinzufügen/ }).click(),
      ]);
      expect(download.suggestedFilename()).toMatch(/\.ics$/);
      const content = (await (await import("node:fs/promises")).readFile((await download.path())!, "utf8")).replace(/\r\n/g, "\n");
      expect(content).toContain("BEGIN:VEVENT");
      expect(content).toContain(`SUMMARY:${title}`);
      expect(content).toContain("DTSTART:20990510T143000");
      expect(content).toContain("DTEND:20990510T163000"); // ohne Endzeit: 2 Stunden
      expect(content).toContain("Thun");

      await card.getByRole("button", { name: "Weitere Kalender-Optionen" }).click();
      const google = card.getByRole("link", { name: /Google/ });
      await expect(google).toHaveAttribute("href", /calendar\.google\.com\/calendar\/render/);
      await expect(google).toHaveAttribute("href", /20990510T143000/);
    } finally {
      await removeVia(request, "events", ev.id);
    }
  });
});

test.describe("Kalender-Export mit Endzeit", () => {
  const cases = [
    { name: "Eintägig: blockiert genau Start- bis Endzeit", data: { date: "2099-05-11", time: "17:00", endTime: "21:45" }, shown: "17:00 – 21:45 Uhr", start: "20990511T170000", end: "20990511T214500" },
    { name: "Mehrtägig: bis zur Endzeit am letzten Tag statt ganztägig", data: { date: "2099-05-16", endDate: "2099-05-17", time: "09:00", endTime: "16:30" }, shown: "Sa 09:00 – So 16:30 Uhr", start: "20990516T090000", end: "20990517T163000" },
    { name: "Über Mitternacht (Enddatum am nächsten Tag)", data: { date: "2099-12-31", endDate: "2100-01-01", time: "20:00", endTime: "01:30" }, shown: "Do 20:00 – Fr 01:30 Uhr", start: "20991231T200000", end: "21000101T013000" },
  ];
  for (const c of cases) {
    test(c.name, async ({ page, request }) => {
      await apiLogin(request);
      const title = uniq("Endzeit");
      const ev = await createVia(request, "events", { title, location: "Bern", description: "Text", ...c.data });
      try {
        await page.goto("/events");
        const card = page.locator("article:visible", { hasText: title });
        await expect(card).toContainText(c.shown);
        await card.locator("button[aria-expanded]").click();
        const [download] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: /Zum Kalender hinzufügen/ }).click()]);
        const ics = (await (await import("node:fs/promises")).readFile((await download.path())!, "utf8")).split("\r\n");
        expect(ics).toContain(`DTSTART:${c.start}`);
        expect(ics).toContain(`DTEND:${c.end}`);
        await card.getByRole("button", { name: "Weitere Kalender-Optionen" }).click();
        const href = await card.getByRole("link", { name: /Google/ }).getAttribute("href");
        expect(new URL(href!).searchParams.get("dates")).toBe(`${c.start}/${c.end}`);
      } finally {
        await removeVia(request, "events", ev.id);
      }
    });
  }
});

test.describe("Version", () => {
  test("Einstellungen zeigen die aktuelle Version mit Neuerungen, frühere zum Aufklappen", async ({ page, isMobile }) => {
    const [current, previous] = releases;
    if (isMobile) await page.goto("/settings");
    else {
      // Laptop: Der Weg führt über die Seitenleiste
      await page.goto("/");
      await page.getByRole("complementary").getByRole("link", { name: `Version ${current.version}` }).click();
      await expect(page).toHaveURL(/\/settings#version$/);
    }
    const card = page.getByTestId("version");
    await expect(card.getByRole("heading", { name: `Version ${current.version}`, exact: true })).toBeInViewport();
    await expect(card.getByText(current.changes[0])).toBeVisible();
    await expect(card.getByText(previous.changes[0])).toBeHidden();
    await card.getByText("Frühere Versionen").click();
    await expect(card.getByText(previous.changes[0])).toBeVisible();
    await expect(card.getByText("23. Dezember 2026")).toBeVisible();
    await expect(card.getByRole("heading", { name: "Version 1.0.0" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test("Versionsliste ist vollständig und absteigend sortiert", async () => {
    const value = (v: string) => v.split(".").reduce((s, n) => s * 1000 + Number(n), 0);
    for (const [i, r] of releases.entries()) {
      expect(r.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(r.changes.length, r.version).toBeGreaterThan(0);
      if (i > 0) {
        expect(r.date, r.version).toMatch(/^\d{4}-\d{2}-\d{2}$/); // nur die oberste darf noch in Vorbereitung sein
        expect(value(r.version), r.version).toBeLessThan(value(releases[i - 1].version));
        expect(r.date! <= (releases[i - 1].date ?? "9999"), r.version).toBe(true);
      }
    }
  });

  test("Release-Prüfung: Ohne höhere Version oder ohne Datum geht nichts nach Prod", async ({}, info) => {
    const file = info.outputPath("releases-main.json");
    const check = (main: string) => {
      writeFileSync(file, main);
      try {
        return execFileSync("node", ["scripts/check-release.mjs", file], { encoding: "utf8", stdio: "pipe" });
      } catch (e) {
        return `FEHLER ${(e as { stderr: string }).stderr}`;
      }
    };
    const { version, date } = releases[0];
    const live = (v: string) => JSON.stringify([{ version: v }]);
    expect(check(live(version))).toContain("ist nicht höher");
    expect(check(live("99.0.0"))).toContain("ist nicht höher");
    // Ältere Version auf Prod oder noch gar keine Versionsliste: Es fehlt höchstens noch das Datum
    for (const main of [live(releases[1].version), live("1.0.9"), ""]) {
      const out = check(main);
      expect(out).not.toContain("ist nicht höher");
      if (date) expect(out).toContain(`-> ${version}`);
      else expect(out).toContain("hat noch kein Datum");
    }
  });
});

test.describe("Darstellung", () => {
  test("Hell, Dunkel und Automatisch lassen sich wählen und bleiben nach dem Neuladen", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/settings");
    const theme = () => page.locator("html").getAttribute("data-theme");

    await page.getByRole("main").getByRole("button", { name: "Dunkel", exact: true }).click();
    await expect.poll(theme).toBe("dark");
    await page.reload();
    await expect.poll(theme).toBe("dark");

    await page.getByRole("main").getByRole("button", { name: "Hell", exact: true }).click();
    await expect.poll(theme).toBe("light");

    await page.getByRole("main").getByRole("button", { name: "Automatisch", exact: true }).click();
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(theme).toBe("dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(theme).toBe("light");
  });

  test("Kontraste: Text und roter Text sind in beiden Modi gut lesbar, Ducati-Rot bleibt in Flächen", async ({ page }) => {
    type RGB = [number, number, number];
    const luminance = (c: RGB) => {
      const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: RGB, b: RGB) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    // Farbwerte so lesen, wie der Browser sie wirklich darstellt (rgb), unabhängig von der Schreibweise im CSS
    const read = () =>
      page.evaluate(() => {
        const probe = (name: string): [number, number, number] => {
          const el = document.createElement("span");
          el.style.color = `var(${name})`;
          document.body.appendChild(el);
          const m = getComputedStyle(el).color.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number);
          el.remove();
          return m as [number, number, number];
        };
        return { text: probe("--accent-text"), bg: probe("--bg-primary"), hex: probe("--accent-hex"), primary: probe("--text-primary"), secondary: probe("--text-secondary") };
      });

    await page.goto("/settings");
    await page.getByRole("main").getByRole("button", { name: "Dunkel", exact: true }).click();
    await expect.poll(() => page.locator("html").getAttribute("data-theme")).toBe("dark");
    const dark = await read();
    expect(ratio(dark.text, dark.bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(dark.primary, dark.bg)).toBeGreaterThanOrEqual(7);
    expect(ratio(dark.secondary, dark.bg)).toBeGreaterThanOrEqual(4.5);
    expect(dark.hex).toEqual([227, 6, 19]); // Flächen und Buttons bleiben im originalen Ducati-Rot

    await page.getByRole("main").getByRole("button", { name: "Hell", exact: true }).click();
    await expect.poll(() => page.locator("html").getAttribute("data-theme")).toBe("light");
    const light = await read();
    expect(ratio(light.primary, light.bg)).toBeGreaterThanOrEqual(7);
    expect(ratio(light.secondary, light.bg)).toBeGreaterThanOrEqual(4.5);
    expect(light.hex).toEqual([227, 6, 19]);
  });
});

test.describe("Startseite", () => {
  test("Zeigt das nächste Event und den neuesten Beitrag", async ({ page, request }) => {
    await apiLogin(request);
    const evTitle = uniq("Home Event");
    const newsTitle = uniq("Home News");
    const ev = await createVia(request, "events", { title: evTitle, date: "2098-01-01", time: "10:00", location: "Bern" });
    const nw = await createVia(request, "news", { title: newsTitle, summary: "Kurz", blocks: [{ type: "text", text: "Inhalt" }] });
    try {
      await page.goto("/");
      await expect(page.getByText(evTitle)).toBeVisible();
      await expect(page.getByText(newsTitle)).toBeVisible();
      // Die Startseite lädt keinen Inhalt der Beiträge vor (nur Titel/Kurztext)
      const html = await (await request.get("/")).text();
      expect(html).not.toContain("Inhalt\"");
    } finally {
      await removeVia(request, "events", ev.id);
      await removeVia(request, "news", nw.id);
    }
  });

  test("Entwürfe erscheinen nicht auf der Startseite", async ({ page, request }) => {
    await apiLogin(request);
    const title = uniq("Home Entwurf");
    const ev = await createVia(request, "events", { title, date: "2098-01-02", status: "draft" });
    try {
      await page.goto("/");
      await expect(page.getByText(title)).toHaveCount(0);
    } finally {
      await removeVia(request, "events", ev.id);
    }
  });
});

test.describe("Aufgeklapptes Falt-Handy (Breite 768 bis 900)", () => {
  for (const w of [768, 840, 900]) {
    test(`Desktop-Ansicht ohne seitliches Scrollen bei ${w}px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      for (const path of ["/", "/events", "/news", "/partners", "/rabatte", "/settings"]) {
        await page.goto(path);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(over, `${path} bei ${w}px`).toBeLessThanOrEqual(0);
      }
    });
  }
});
