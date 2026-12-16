const { test, expect } = require("@playwright/test");
const { mock, ALERT } = require("./mock");

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
});
test.afterEach(async ({ page }) => expect(page.errors).toEqual([]));

// Wörter, die nur in deutschem Text vorkommen; Eigennamen (Deutscher Wetterdienst, München) ausgenommen
const GERMAN = /[äöüÄÖÜß]|\b(und|oder|nicht|Uhr|Stunde|Schwelle|verletzt|heute|morgen|Wetter|Ort|ab|bis|mit|für|der|die|das|ein|eine|Profil|Kriterium|Gegenstand|Sicherung)\b/;
const visibleText = page => page.evaluate(() => {
  const out = [];
  const walk = n => { for (const c of n.childNodes) {
    if (c.nodeType === 3 && c.textContent.trim() && c.parentElement.closest("[lang=de]") == null) out.push(c.textContent.trim());
    else if (c.nodeType === 1 && getComputedStyle(c).display !== "none") walk(c);
  } };
  walk(document.body);
  for (const el of document.querySelectorAll("[aria-label],[placeholder]")) out.push(el.getAttribute("aria-label") || el.getAttribute("placeholder"));
  return out;
});

test.describe("English", () => {
  test.use({ locale: "en-US" });

  for (const v of ["", "#woche", "#profile", "#schwellen", "#k=wind", "#k=ptype", "#ort", "#pop"]) {
    test(`has no German text on ${v || "#heute"}`, async ({ page }) => {
      await mock(page, { alerts: [ALERT, { ...ALERT, id: 2 }], over: t => ({ apparent_temperature: t.hour > 12 ? -6 : 2, wind_speed_10m: t.hour > 12 ? 40 : 10 }) });
      await page.goto("./" + v);
      await expect(page.locator("#app > *").first()).toBeVisible();
      if (v === "#k=wind") await page.locator('input[name="dir"][value="rel"]').check();
      if (v === "") await page.locator('.warn [data-act="more"]').click();
      const left = (await visibleText(page)).filter(s => GERMAN.test(s.replace(/Deutscher Wetterdienst|München|Garmisch-Partenkirchen/g, "")));
      expect(left).toEqual([]);
    });
  }

  test("uses English names, units and dates", async ({ page }) => {
    await mock(page);
    await page.goto("./");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("h1")).toHaveText("Today");
    await expect(page.locator("nav.tabs")).toContainText("Thresholds");
    await expect(page.locator(".where")).toContainText("Tue 15 December");
    await page.goto("./#profile");
    await expect(page.locator(".pcard").first()).toContainText("Bike (everyday)");
  });

  test("searches places in English", async ({ page }) => {
    await mock(page);
    await page.goto("./#ort");
    await page.locator("#q").fill("Munich");
    await expect(page.locator("#res button")).toHaveCount(1);
    expect(page.calls.some(u => u.includes("language=en"))).toBe(true);
  });
});

test.describe("Language switch", () => {
  test("switches from German to English and keeps the choice", async ({ page }) => {
    await mock(page);
    await page.goto("./#profile");
    await expect(page.locator("h1")).toHaveText("Aktivitäten");
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.locator("h1")).toHaveText("Activities");
    await expect(page.locator('nav a[data-tab="woche"]')).toHaveText("Week");
    await page.reload();
    await expect(page.locator("h1")).toHaveText("Activities");
    // Zahlen mit Punkt statt Komma
    await page.goto("./#k=rain");
    await expect(page.locator('input[data-f="thr"]')).toHaveValue("2.5");
    await page.goto("./#profile");
    await page.getByRole("button", { name: "Automatisch" }).or(page.getByRole("button", { name: "Automatic" })).click();
    await expect(page.locator("h1")).toHaveText("Aktivitäten");
  });
});

test.describe("Backup file", () => {
  test("saves and restores all settings", async ({ page }) => {
    await mock(page);
    await page.goto("./#profile");
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: "Datei sichern" }).click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe("nice2bike-2026-12-15.json");
    const path = await file.path();
    // Änderung, die die Sicherung wieder rückgängig macht
    page.once("dialog", d => d.accept("Gassi"));
    await page.getByRole("button", { name: "Neues Profil" }).click();
    await page.goto("./#profile");
    await expect(page.locator(".pcard")).toHaveCount(4);
    page.once("dialog", d => d.accept());
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Datei laden" }).click();
    await (await chooser).setFiles(path);
    await expect(page.locator('[role="status"]')).toHaveText("Einstellungen übernommen.");
    await expect(page.locator(".pcard")).toHaveCount(3);
  });

  test("rejects a broken file", async ({ page }) => {
    await mock(page);
    await page.goto("./#profile");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Datei laden" }).click();
    await (await chooser).setFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{\"v\":1}") });
    await expect(page.locator('[role="status"]')).toHaveText("Die Sicherung ist ungültig.");
  });

  test("pastes the settings as JSON, and still takes an old code", async ({ page }) => {
    await mock(page);
    await page.goto("./#profile");
    await page.getByRole("button", { name: "Rot-Grün" }).click();
    const json = await page.evaluate(() => localStorage.getItem("nice2bike-v1"));
    const code = "N2B1:" + Buffer.from(json).toString("base64");
    for (const text of [JSON.stringify(JSON.parse(json), null, 1), code]) {
      await page.getByRole("button", { name: "Standard" }).click();
      const answers = [text, undefined];
      const h = d => d.accept(answers.shift());
      page.on("dialog", h);
      await page.getByRole("button", { name: "JSON einfügen" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-pal", "rg");
      page.off("dialog", h);
    }
  });

  test("copies the same JSON as the backup file", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permission only in Chromium");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await mock(page);
    await page.goto("./#profile");
    await page.getByRole("button", { name: "JSON kopieren" }).click();
    await expect(page.locator('[role="status"]')).toContainText("JSON kopiert");
    const o = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    expect(o.app).toBe("nice2bike");
    expect(o.profiles.length).toBe(3);
  });
});
