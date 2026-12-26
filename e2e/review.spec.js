// Regressionstests zu den Befunden des Code-Reviews
const { test, expect } = require("@playwright/test");
const { mock, forecast } = require("./mock");

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
});
test.afterEach(async ({ page }) => expect(page.errors).toEqual([]));

// Hält die Wetter-Antwort zurück, bis release() aufgerufen wird
async function gate(page) {
  let release;
  const open = new Promise(r => release = r);
  await page.route(/api\.open-meteo\.com\/v1\/forecast/, async r => {
    await open;
    r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(forecast()) });
  });
  return () => release();
}

const restoreFile = async (page, data) => {
  await page.goto("./#profile");
  page.once("dialog", d => d.accept());
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Datei laden" }).click();
  await (await chooser).setFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
};

test("a backup with unknown or broken fields still works", async ({ page }) => {
  await mock(page);
  await page.goto("./");
  await restoreFile(page, { v: 1, active: "a", places: [{ id: "x" }], profiles: [{ id: "a", name: "Neu", icon: "bike", loc: "x",
    crit: [{ k: "foo", on: true }, { k: "wind", on: true, mode: "lim", ext: 60, thr: 24, perf: 0 }, { k: "uv", on: true, exc: { on: true, val: null } }],
    gear: [{ n: "X", k: "nope", val: 1 }, { n: "Handschuhe", k: "feel", val: 5, not: { k: "zzz", val: 1 } }] }] });
  await expect(page.locator('[role="status"]')).toHaveText("Einstellungen übernommen.");
  await page.goto("./#schwellen");
  await expect(page.locator(".crit")).toHaveCount(13);
  await expect(page.locator(".grow")).toHaveCount(4);  // Handschuhe, nachgetragen Taschentücher, Sonnenbrille und Reflektoren
  await page.goto("./");
  await expect(page.locator(".slot").first()).toBeVisible();
});

test("a failed refresh keeps the old time and says so", async ({ page }) => {
  await mock(page);
  await page.goto("./");
  await expect(page.locator(".status")).toContainText("15.12.26, 11:20");
  await page.unroute(/api\.open-meteo\.com\/v1\/forecast/);
  await page.route(/api\.open-meteo\.com\/v1\/forecast/, r => r.fulfill({ status: 503, body: "" }));
  await page.clock.setFixedTime(new Date("2026-12-15T13:00:00Z"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator(".err")).toContainText("Nicht aktualisiert (HTTP 503).");
  await expect(page.locator(".status")).toContainText("15.12.26, 11:20");
  await expect(page.locator(".slot").first()).toBeVisible();
});

test("an exception without a number is not accepted", async ({ page }) => {
  await mock(page);
  await page.goto("./#k=uv");
  const f = page.locator('input[data-f="excv"]');
  await f.fill("abc");
  await f.blur();
  await expect(page.locator('input[data-f="excv"]')).toHaveValue("6");
});

test("loading data does not wipe a form being edited", async ({ page }) => {
  await mock(page);
  const release = await gate(page);
  await page.goto("./");
  await page.goto("./#k=wind");
  await page.locator('input[data-f="thr"]').fill("33");
  release();
  await page.waitForTimeout(300);
  await expect(page.locator('input[data-f="thr"]')).toHaveValue("33");
  await expect(page.locator('input[data-f="thr"]')).toBeFocused();
});

test("switching profile while loading never shows the other place", async ({ page }) => {
  await mock(page);
  await page.goto("./#ort");
  await page.locator("#q").fill("Garmisch");
  await page.getByRole("button", { name: /Garmisch-Partenkirchen/ }).click();
  await page.getByRole("button", { name: "Übernehmen" }).click();
  const release = await gate(page);
  await page.goto("./#heute");
  await expect(page.locator(".radar")).toContainText("Lade Wetterdaten");
  await page.goto("./#profile");
  await page.locator(".pcard", { hasText: "Wandern" }).click();
  await expect(page.locator(".where b")).toHaveText("Aktueller Standort");
  release();
  await expect(page.locator(".where b")).toHaveText("Aktueller Standort");
  await expect(page.locator(".slot").first()).toBeVisible();
});

test("a malformed address still opens the app", async ({ page }) => {
  await mock(page);
  await page.goto("./#%E0%A4%A");
  await expect(page.locator("h1")).toHaveText("Heute");
});

test("a search reply after leaving the page is ignored", async ({ page }) => {
  await mock(page);
  let release;
  const open = new Promise(r => release = r);
  await page.route(/geocoding-api\.open-meteo\.com/, async r => { await open; r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"results":[]}' }) });
  await page.goto("./#ort");
  await page.locator("#q").fill("Garmisch");
  await page.waitForTimeout(400);
  await page.locator('nav a[data-tab="woche"]').click();
  release();
  await page.waitForTimeout(300);
  await expect(page.locator("h1")).toHaveText("Nächste Tage");
});

test("a finished day is marked as over, not as bad", async ({ page }) => {
  await mock(page);
  await page.clock.setFixedTime(new Date("2026-12-15T20:30:00Z"));
  await page.goto("./#woche");
  await expect(page.locator(".wrow").first().locator(".wh")).toContainText("vorbei");
});

test("restoring a backup clears an old load error", async ({ page }) => {
  await mock(page, { forecastStatus: 503 });
  await page.goto("./");
  await expect(page.locator(".radar")).toContainText("HTTP 503");
  await page.unroute(/api\.open-meteo\.com\/v1\/forecast/);
  await mock(page);
  await page.locator('nav a[data-tab="profile"]').click();
  await page.getByRole("button", { name: "Rot-Grün" }).click();  // speichert die Standardwerte
  const saved = await page.evaluate(() => localStorage.getItem("nice2bike-v1"));
  await restoreFile(page, JSON.parse(saved));
  await page.locator('nav a[data-tab="heute"]').click();
  await expect(page.locator(".slot").first()).toBeVisible();
});

test("the status message follows a language switch", async ({ page }) => {
  await mock(page);
  await page.goto("./#profile");
  await page.getByRole("button", { name: "Datei sichern" }).click();
  await expect(page.locator('[role="status"]')).toContainText("Sicherung gespeichert");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator('[role="status"]')).toHaveCount(0);
});
