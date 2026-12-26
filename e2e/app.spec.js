const { test, expect } = require("@playwright/test");
const { mock, ALERT } = require("./mock");

// Jeder Test schlägt fehl, wenn die Seite einen JavaScript-Fehler wirft
test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
});
test.afterEach(async ({ page }) => expect(page.errors).toEqual([]));

const open = async (page, hash = "", opt) => { await mock(page, opt); await page.goto("./" + hash); };
const slots = page => page.locator(".slot .h");
const radarLabel = (page, name) => page.locator(".rl", { has: page.locator("b", { hasText: new RegExp("^" + name) }) });

test.describe("Radar", () => {
  test("shows today without past hours", async ({ page }) => {
    await open(page);
    await expect(page.locator("h1")).toHaveText("Heute");
    // 11:20 Uhr, Stunden 6–20 alle 2: die laufende Stufe 10 Uhr bleibt, 6 und 8 Uhr fallen weg
    await expect(slots(page)).toHaveText(["10:00", "12:00", "14:00", "16:00", "18:00", "20:00"]);
    await expect(page.locator(".radar .rl")).not.toHaveCount(0);
    await expect(page.locator(".warn")).toHaveCount(0);
  });

  test("switches to tomorrow after the last hour", async ({ page }) => {
    await mock(page);
    await page.clock.setFixedTime(new Date("2026-12-15T20:30:00Z"));  // 21:30 Uhr
    await page.goto("./");
    await expect(page.locator("h1")).toHaveText("Morgen");
    await expect(slots(page).first()).toHaveText("06:00");
  });

  test("lists violated thresholds and announces changes", async ({ page }) => {
    // Ab 14 Uhr heute starker Wind aus Westen
    await open(page, "", { over: t => t.day === 15 && t.hour >= 14 ? { wind_speed_10m: 45, wind_gusts_10m: 70 } : {} });
    await expect(page.locator(".card", { hasText: "Schwellen verletzt" })).toHaveCount(0);
    await page.locator(".slot", { hasText: "12:00" }).click();
    await expect(radarLabel(page, "Böen").locator("small")).toHaveText("▼ ab 14 Uhr");
    await page.locator(".slot", { hasText: "14:00" }).click();
    await expect(page.locator(".card", { hasText: "Schwellen verletzt" })).toContainText("Böen 70 km/h");
    await expect(page.locator(".slot", { hasText: "14:00" })).toContainText("verletzt");
  });

  test("keeps the scroll position of the hour list", async ({ page }) => {
    await mock(page);
    await page.clock.setFixedTime(new Date("2026-12-15T04:00:00Z"));  // 5 Uhr: alle Stunden offen
    await page.goto("./#schwellen");
    await page.locator('select[data-hours="step"]').selectOption("1");
    await page.locator('nav a[data-tab="heute"]').click();
    const bar = page.locator(".slots");
    await expect(bar).toHaveClass(/scroll/);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));  // sonst zentriert der Klick die Stunde auch waagrecht
    await bar.evaluate(el => el.scrollLeft = 200);
    await page.locator(".slot", { hasText: "12:00" }).click();
    await expect(page.locator(".slot", { hasText: "12:00" })).toHaveAttribute("aria-pressed", "true");
    expect(await page.locator(".slots").evaluate(el => el.scrollLeft)).toBe(200);
  });

  test("recommends gear and crosses out the umbrella in gusts", async ({ page }) => {
    await open(page, "", { over: t => t.day === 15 ? { apparent_temperature: 1, temperature_2m: 3, precipitation: .5, rain: .5, weather_code: 61, wind_gusts_10m: 50 } : {} });
    await expect(page.locator(".gear .gi")).toHaveText(["Handschuhe", "Schal", "Mütze", "Taschentücher"]);
    await page.locator('nav a[data-tab="profile"]').click();
    await page.locator(".pcard", { hasText: "Wandern" }).click();
    // Wandern: Mütze erst ab 0 °C gefühlt, Schirm wegen Böen durchgestrichen
    await expect(page.locator(".gear .gi")).toHaveText([/Regenschirm.*Böen 50 km\/h/, "Handschuhe", "Taschentücher"]);
    await expect(page.locator(".gear .gi.no s")).toHaveText("Regenschirm");
  });

  test("rain jacket only when it is not warm", async ({ page }) => {
    await open(page, "", { over: t => t.day === 15 && t.hour === 12 ? { precipitation: 1.5, rain: 1.5, weather_code: 63, temperature_2m: 20, apparent_temperature: 20 } : {} });
    await page.locator(".slot", { hasText: "12:00" }).click();
    await expect(page.locator(".gear .gi.no")).toContainText("Regenjacke");
    await expect(page.locator(".gear .gi.no")).toContainText("Temp. 20 °C");
  });

  test("hides gear when switched off", async ({ page }) => {
    await open(page, "#schwellen", { over: () => ({ apparent_temperature: 1 }) });
    await page.locator('[data-act="gear-on"]').click();
    await expect(page.locator(".grow")).toHaveCount(0);
    await page.locator('nav a[data-tab="heute"]').click();
    await expect(page.locator(".radar .rl").first()).toBeVisible();
    await expect(page.locator(".gear")).toHaveCount(0);
  });

  test("shows precipitation type only for snow", async ({ page }) => {
    await open(page, "", { over: t => t.day === 15 && t.hour === 14 ? { snowfall: .5, precipitation: .5, weather_code: 73 } : {} });
    // 10 Uhr: Schnee erst nach der Vorschau von 3 Stunden
    await page.locator(".slot", { hasText: "10:00" }).click();
    await expect(radarLabel(page, "Nieder")).toHaveCount(0);
    // 12 Uhr: kippt um 14 Uhr, die Achse kündigt das an
    await page.locator(".slot", { hasText: "12:00" }).click();
    await expect(radarLabel(page, "Nieder").locator("small")).toHaveText("▼ ab 14 Uhr");
    await page.locator(".slot", { hasText: "14:00" }).click();
    await expect(radarLabel(page, "Nieder")).toContainText("Schnee");
  });

  test("shows official warnings", async ({ page }) => {
    await open(page, "", { alerts: [ALERT, { ...ALERT, id: 2, severity: "minor", headline_de: "Amtliche WARNUNG vor FROST" }] });
    const w = page.locator(".warn");
    await expect(w).toContainText("Amtliche WARNUNG vor GLÄTTE");
    await expect(w).toContainText("Stufe 2");
    await w.getByRole("button", { name: "+1 weitere ›" }).click();
    await expect(w).toContainText("FROST");
  });

  test("says when warnings are unreachable", async ({ page }) => {
    await open(page, "", { alerts: null });
    await expect(page.locator(".warn.none")).toContainText("nicht erreichbar");
  });

  test("offers a retry when the forecast fails", async ({ page }) => {
    await open(page, "", { forecastStatus: 503 });
    await expect(page.locator(".radar")).toContainText("HTTP 503");
    await page.unroute(/api\.open-meteo\.com\/v1\/forecast/);
    await mock(page);
    await page.getByRole("button", { name: "Erneut laden" }).click();
    await expect(page.locator(".slot").first()).toBeVisible();
  });
});

test.describe("Woche", () => {
  test("opens a later day in the radar and returns to today", async ({ page }) => {
    await open(page, "#woche");
    await expect(page.locator("h1")).toHaveText("Nächste Tage");
    await expect(page.locator(".wrow")).toHaveCount(7);
    await expect(page.locator(".wrow").nth(0).locator(".wc.past")).toHaveCount(2);
    await page.locator('.wc[data-d="2"][data-h="14"]').click();
    await expect(page).toHaveURL(/#heute$/);
    await expect(page.locator("h1")).toHaveText("Donnerstag");
    await expect(page.locator(".slot[aria-pressed=true] .h")).toHaveText("14:00");
    await page.getByRole("button", { name: "‹ zurück zu heute" }).click();
    await expect(page.locator("h1")).toHaveText("Heute");
  });

  test("names the best time of a day", async ({ page }) => {
    await open(page, "#woche", { over: t => t.day === 16 && t.hour >= 13 ? { precipitation: 4, rain: 4, weather_code: 65 } : {} });
    await expect(page.locator(".wrow").nth(1).locator(".wh")).toContainText("ok 06–12 Uhr");  // Dunkelheit zählt beim Rad nicht
  });
});

test.describe("Settings", () => {
  test("changes the colour palette and legend", async ({ page }) => {
    await open(page, "#profile");
    await page.getByRole("button", { name: "Rot-Grün" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-pal", "rg");
    await page.locator('[data-act="legend"]').click();
    await page.locator('nav a[data-tab="heute"]').click();
    await expect(page.locator(".legend")).toBeVisible();
    // bleibt nach dem Neuladen
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-pal", "rg");
  });

  test("validates a criterion", async ({ page }) => {
    await open(page, "#k=wind");
    await page.locator('input[data-f="thr"]').fill("70");
    await page.locator('input[data-f="thr"]').blur();
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.locator(".err")).toHaveText("Die Schwelle muss zwischen Extrem und Perfekt liegen.");
    await page.locator('input[data-f="thr"]').fill("30");
    await page.locator('input[data-f="thr"]').blur();
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page).toHaveURL(/#schwellen$/);
    await expect(page.locator(".crit", { hasText: "Wind" }).first()).toContainText("max 30 km/h");
  });

  test("searches and keeps a place", async ({ page }) => {
    await open(page, "#ort");
    await page.locator("#q").fill("Garmisch");
    await page.getByRole("button", { name: /Garmisch-Partenkirchen/ }).click();
    await page.getByRole("button", { name: "Übernehmen" }).click();
    await expect(page.locator(".loccard").first()).toContainText("Garmisch-Partenkirchen");
    await page.locator('nav a[data-tab="heute"]').click();
    await expect(page.locator(".where b")).toHaveText("Garmisch-Partenkirchen");
    expect(page.calls.some(u => u.includes("latitude=47.492"))).toBe(true);
  });

  test("creates and deletes a profile", async ({ page }) => {
    await open(page, "#profile");
    page.once("dialog", d => d.accept("Gassi"));
    await page.getByRole("button", { name: "Neues Profil" }).click();
    await expect(page).toHaveURL(/#schwellen$/);
    await expect(page.locator("h1")).toHaveText("Gassi");
    await expect(page.locator(".crit.dim")).toHaveCount(13);
    page.once("dialog", d => d.accept());
    await page.getByRole("button", { name: /löschen/ }).click();
    await expect(page.locator(".pcard")).toHaveCount(3);
  });
});

test.describe("Regressions", () => {
  test("location link from the week returns to the week", async ({ page }) => {
    await open(page, "#woche");
    await page.locator(".where").click();
    await page.getByRole("link", { name: "‹ Woche" }).click();
    await expect(page).toHaveURL(/#woche$/);
  });

  test("deleting the profile's place falls back to GPS", async ({ page }) => {
    await open(page, "#ort");
    await page.locator("#q").fill("Garmisch");
    await page.getByRole("button", { name: /Garmisch-Partenkirchen/ }).click();
    await page.getByRole("button", { name: "Übernehmen" }).click();
    await page.locator(".loccard").first().click();
    await page.getByRole("button", { name: "Garmisch-Partenkirchen löschen" }).click();
    await page.getByRole("link", { name: /‹ / }).click();
    await expect(page.locator(".loccard").first()).toContainText("Folgt dem Handy");
  });

  test("keeps two decimals in gear values", async ({ page }) => {
    await open(page, "#schwellen");
    const v = page.locator('.grow input[data-g="val"]').last();
    await v.fill("0,25");
    await v.blur();
    await expect(page.locator('.grow input[data-g="val"]').last()).toHaveValue("0,25");
  });

  test("loads again after switching to a profile with another place", async ({ page }) => {
    await open(page, "", { forecastStatus: 503 });
    await expect(page.locator(".radar")).toContainText("HTTP 503");
    await page.unroute(/api\.open-meteo\.com\/v1\/forecast/);
    await mock(page);
    // Wandern bekommt einen festen Ort
    await page.goto("./#profile");
    await page.locator(".pcard", { hasText: "Wandern" }).click();
    await page.goto("./#ort");
    await page.locator("#q").fill("Garmisch");
    await page.getByRole("button", { name: /Garmisch-Partenkirchen/ }).click();
    await page.getByRole("button", { name: "Übernehmen" }).click();
    await page.locator('nav a[data-tab="heute"]').click();
    await expect(page.locator(".slot").first()).toBeVisible();
  });

  test("after the last hour, tomorrow has no back-to-today link", async ({ page }) => {
    await mock(page);
    await page.clock.setFixedTime(new Date("2026-12-15T20:30:00Z"));
    await page.goto("./#woche");
    await expect(page.locator(".wrow").first().locator(".wc:not(.past)")).toHaveCount(0);
    await page.locator('.wc[data-d="1"][data-h="10"]').click();
    await expect(page.locator("h1")).toHaveText("Morgen");
    await expect(page.getByRole("button", { name: "‹ zurück zu heute" })).toHaveCount(0);
  });
});

test.describe("All views", () => {
  for (const v of ["", "#woche", "#profile", "#schwellen", "#k=wind", "#k=ptype", "#ort", "#pop"]) {
    test(`renders ${v || "#heute"} without horizontal scroll`, async ({ page }) => {
      await open(page, v);
      await expect(page.locator("#app > *").first()).toBeVisible();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("Install help and axes", () => {
  test("shows the install steps on the radar in the mobile browser", async ({ page }) => {
    await open(page);
    const card = page.locator("#inst");
    await expect(card).toContainText("Als App installieren");
    await expect(card).toContainText(/Zum Home-Bildschirm|App installieren/);
    await card.getByRole("button", { name: "Später" }).click();
    await expect(card).toHaveCount(0);
    await page.locator('nav a[data-tab="profile"]').click();
    await expect(page.locator(".inst")).toContainText("Als App auf den Startbildschirm");
  });

  test("keeps the install steps when GPS is not available", async ({ page, context }) => {
    await context.clearPermissions();
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (ok, no) => no({ code: 1, message: "denied" });
    });
    await open(page);
    await expect(page.locator(".err")).toContainText("Standort nicht verfügbar");
    await page.locator("#inst").getByRole("button", { name: "Später" }).click();
    await expect(page.locator("#inst")).toContainText("Standort (GPS)");
  });

  test("precipitation type can always be shown", async ({ page }) => {
    await open(page);
    await expect(page.locator(".radar .rl")).not.toHaveCount(0);
    await expect(radarLabel(page, "Nieder")).toHaveCount(0);
    await page.goto("./#k=ptype");
    const sw = page.getByRole("button", { name: "Nur bei Bedarf zeigen" });
    await expect(sw).toHaveAttribute("aria-pressed", "true");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.locator(".crit", { hasText: "Niederschlagsart" })).toContainText("Aktiv im Radar");
    await page.locator('nav a[data-tab="heute"]').click();
    await expect(radarLabel(page, "Nieder")).toHaveCount(1);
    await page.reload();
    await expect(radarLabel(page, "Nieder")).toHaveCount(1);
  });
});

test.describe("Darkness", () => {
  test("bike: no light axis, but reflectors after sunset", async ({ page }) => {
    await open(page);
    // München, 15. Dezember: Aufgang etwa 8:00, Untergang etwa 16:20
    await expect(page.locator(".sunl")).toContainText(/Sonnenaufgang 0(7:5\d|8:0\d) · Sonnenuntergang 16:(1\d|2\d)/);
    await expect(page.locator(".radar .rl")).not.toHaveCount(0);
    await expect(radarLabel(page, "Licht")).toHaveCount(0);
    await page.locator(".slot", { hasText: "18:00" }).click();
    await expect(radarLabel(page, "Licht")).toHaveCount(0);
    await expect(page.locator(".slot", { hasText: "18:00" })).toContainText("alles ok");
    await expect(page.locator(".gear .gi", { hasText: "Reflektoren" })).toHaveCount(1);
    await page.locator(".slot", { hasText: "12:00" }).click();
    await expect(page.locator(".gear .gi", { hasText: "Reflektoren" })).toHaveCount(0);
  });

  test("hiking rates the dark hours on the radar", async ({ page }) => {
    await open(page, "#profile");
    await page.locator(".pcard", { hasText: "Wandern" }).click();
    await page.locator('nav a[data-tab="heute"]').click();
    await expect(radarLabel(page, "Licht")).toContainText("Tag");
    await page.locator(".slot", { hasText: "18:00" }).click();
    await expect(radarLabel(page, "Licht")).toContainText("Dunkel");
    await expect(page.locator(".card", { hasText: "Schwellen verletzt" })).toContainText("Licht Dunkel");
    await expect(page.locator(".gear .gi", { hasText: "Reflektoren" })).toHaveCount(1);
  });

  test("brings reflectors from dusk on", async ({ page }) => {
    await open(page, "#profile");
    await page.locator(".pcard", { hasText: "Wandern" }).click();
    await page.locator('nav a[data-tab="heute"]').click();
    await page.locator(".slot", { hasText: "16:00" }).click();
    await expect(radarLabel(page, "Licht")).toContainText("Dämmerung");
    await expect(page.locator(".gear .gi", { hasText: "Reflektoren" })).toHaveCount(1);
    await page.locator(".slot", { hasText: "12:00" }).click();
    await expect(page.locator(".gear .gi", { hasText: "Reflektoren" })).toHaveCount(0);
  });

  test("the darkness threshold can be set to a label", async ({ page }) => {
    await open(page, "#k=dark");
    await expect(page.locator('select[data-f="thr"] option')).toHaveText(["Tag", "Dämmerung", "Dunkel"]);
  });

  test("older profiles get darkness (hiking only), reflectors and the new bike visibility once", async ({ page }) => {
    await open(page);
    await expect(page.locator(".radar .rl")).not.toHaveCount(0);
    await page.evaluate(() => {
      const S = JSON.parse(localStorage.getItem("nice2bike-v1"));
      for (const p of S.profiles) {
        p.mig = 3;  // auch Stand 4 (Dunkelheit überall an) landet so beim neuen Stand
        p.crit = p.crit.filter(c => c.k !== "dark");
        p.gear = p.gear.filter(g => g.k !== "dark");
        const v = p.crit.find(c => c.k === "vis");
        if (p.icon === "bike") Object.assign(v, { ext: 0, thr: 1, perf: 10 });
      }
      localStorage.setItem("nice2bike-v1", JSON.stringify(S));
    });
    await page.reload();
    await expect(page.locator(".radar .rl")).not.toHaveCount(0);
    await expect(radarLabel(page, "Licht")).toHaveCount(0);  // aktiv ist das Rad-Profil
    const S = await page.evaluate(() => JSON.parse(localStorage.getItem("nice2bike-v1")));
    for (const p of S.profiles) {
      expect(p.crit.find(c => c.k === "dark").on).toBe(p.icon !== "bike");
      expect(p.gear.filter(g => g.k === "dark").map(g => g.n)).toEqual(["Reflektoren"]);
    }
    const bike = S.profiles.find(p => p.icon === "bike").crit.find(c => c.k === "vis");
    expect([bike.thr, bike.perf]).toEqual([0.1, 1]);
  });
});

test.describe("Walking", () => {
  test("is the third profile, with fog, rain and wind tolerated longer than hiking", async ({ page }) => {
    await open(page, "#profile");
    await expect(page.locator(".pcard")).toHaveText([/Fahrrad/, /Wandern/, /Spazierengehen/]);
    const S = await page.evaluate(() => JSON.parse(localStorage.getItem("nice2bike-v1")));
    const thr = (icon, k) => S.profiles.find(p => p.icon === icon).crit.find(c => c.k === k).thr;
    for (const k of ["vis"]) expect(thr("walk", k)).toBeLessThan(thr("hike", k));
    for (const k of ["rain", "wind", "gusts"]) expect(thr("walk", k)).toBeGreaterThan(thr("hike", k));
    expect(thr("hike", "vis")).toBe(0.2);
  });

  test("older settings get the walking profile once and the new hiking visibility", async ({ page }) => {
    await open(page);
    await expect(page.locator(".radar .rl")).not.toHaveCount(0);
    await page.evaluate(() => {
      const S = JSON.parse(localStorage.getItem("nice2bike-v1"));
      delete S.mig;
      S.profiles = S.profiles.filter(p => p.icon !== "walk");
      const h = S.profiles.find(p => p.icon === "hike");
      h.mig = 5;
      Object.assign(h.crit.find(c => c.k === "vis"), { ext: 0, thr: 5, perf: 20 });
      localStorage.setItem("nice2bike-v1", JSON.stringify(S));
    });
    await page.goto("./#profile");
    await page.reload();
    await expect(page.locator(".pcard")).toHaveCount(3);
    const S = await page.evaluate(() => JSON.parse(localStorage.getItem("nice2bike-v1")));
    expect(S.profiles.find(p => p.icon === "hike").crit.find(c => c.k === "vis").thr).toBe(0.2);
    // gelöscht bleibt es weg
    await page.evaluate(() => {
      const S = JSON.parse(localStorage.getItem("nice2bike-v1"));
      S.profiles = S.profiles.filter(p => p.icon !== "walk");
      localStorage.setItem("nice2bike-v1", JSON.stringify(S));
    });
    await page.reload();
    await expect(page.locator(".pcard")).toHaveCount(2);
  });
});

test("recommends sunglasses from UV 3, also in older profiles", async ({ page }) => {
  await open(page, "", { over: t => t.day === 15 && t.hour >= 12 && t.hour < 14 ? { uv_index: 3.5 } : {} });
  await page.locator(".slot", { hasText: "12:00" }).click();
  await expect(page.locator(".gear .gi", { hasText: "Sonnenbrille" })).toHaveCount(1);
  await page.locator(".slot", { hasText: "16:00" }).click();
  await expect(page.locator(".gear .gi", { hasText: "Sonnenbrille" })).toHaveCount(0);
  await page.evaluate(() => {
    const S = JSON.parse(localStorage.getItem("nice2bike-v1"));
    for (const p of S.profiles) { p.mig = 6; p.gear = p.gear.filter(g => g.n !== "Sonnenbrille"); }
    localStorage.setItem("nice2bike-v1", JSON.stringify(S));
  });
  await page.reload();
  const S = await page.evaluate(() => JSON.parse(localStorage.getItem("nice2bike-v1")));
  for (const p of S.profiles) expect(p.gear.filter(g => g.n === "Sonnenbrille").map(g => [g.k, g.val])).toEqual([["uv", 3]]);
});

test.describe("Pollen", () => {
  // Birke 60 Körner/m³ (mäßig) um 12 Uhr, Gräser gering den ganzen Tag
  const pollen = t => ({ birch: t.day === 15 && t.hour >= 12 && t.hour < 14 ? 60 : 0, grass: 6 });

  test("is off by default and only for the chosen types", async ({ page }) => {
    await open(page, "", { pollen });
    await expect(page.locator(".radar .rl")).not.toHaveCount(0);
    await expect(radarLabel(page, "Pollen")).toHaveCount(0);
    await page.goto("./#k=pollen");
    await page.getByRole("button", { name: "Pollen", exact: true }).click();
    await page.getByRole("button", { name: "Winter" }).click();
    await page.getByRole("button", { name: "Speichern" }).click();
    await page.locator('nav a[data-tab="heute"]').click();
    await page.locator(".slot", { hasText: "12:00" }).click();
    await expect(radarLabel(page, "Pollen")).toContainText("mäßig");
    await expect(page.locator(".card", { hasText: "Schwellen verletzt" })).toContainText("Pollen mäßig");
    await page.locator(".slot", { hasText: "16:00" }).click();
    await expect(radarLabel(page, "Pollen")).toContainText("gering");
    // nur gegen Birke allergisch: Gräser zählen nicht mehr
    await page.goto("./#k=pollen");
    for (const n of ["Erle", "Gräser", "Beifuß", "Ambrosia", "Olive"]) await page.getByRole("button", { name: n }).click();
    await page.getByRole("button", { name: "Speichern" }).click();
    await page.locator('nav a[data-tab="heute"]').click();
    await page.locator(".slot", { hasText: "16:00" }).click();
    await expect(radarLabel(page, "Pollen")).toContainText("keine");
  });

  test("needs at least one type", async ({ page }) => {
    await open(page, "#k=pollen");
    for (const n of ["Erle", "Birke", "Gräser", "Beifuß", "Ambrosia", "Olive"]) await page.getByRole("button", { name: n }).click();
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.locator(".err")).toHaveText("Mindestens eine Pollenart muss ausgewählt sein.");
  });

  test("older profiles get it switched off", async ({ page }) => {
    await open(page);
    await expect(page.locator(".radar .rl")).not.toHaveCount(0);
    await page.evaluate(() => {
      const S = JSON.parse(localStorage.getItem("nice2bike-v1"));
      for (const p of S.profiles) p.crit = p.crit.filter(c => c.k !== "pollen");
      localStorage.setItem("nice2bike-v1", JSON.stringify(S));
    });
    await page.reload();
    const S = await page.evaluate(() => JSON.parse(localStorage.getItem("nice2bike-v1")));
    for (const p of S.profiles) expect(p.crit.filter(c => c.k === "pollen").map(c => [c.on, c.types.length])).toEqual([[false, 6]]);
  });
});

test.describe("Tissues", () => {
  const tissues = page => page.locator(".gear .gi", { hasText: "Taschentücher" });
  const at = (page, o) => open(page, "", { over: () => ({ relative_humidity_2m: 70, wind_speed_10m: 10, ...o }) });

  test("bike: from 8 °C felt, sooner in humid air and wind", async ({ page }) => {
    await at(page, { apparent_temperature: 8 });
    await expect(page.locator(".gear .gi")).toHaveText(["Taschentücher"]);
    await at(page, { apparent_temperature: 11 });
    await expect(page.locator(".slot").first()).toBeVisible();
    await expect(tissues(page)).toHaveCount(0);
    await at(page, { apparent_temperature: 11, relative_humidity_2m: 85 });  // feucht: ab 12 °C
    await expect(tissues(page)).toHaveCount(1);
    await at(page, { apparent_temperature: 14, relative_humidity_2m: 85 });
    await expect(page.locator(".slot").first()).toBeVisible();
    await expect(tissues(page)).toHaveCount(0);
    await at(page, { apparent_temperature: 14, relative_humidity_2m: 85, wind_speed_10m: 20 });  // feucht und Wind: ab 15 °C
    await expect(tissues(page)).toHaveCount(1);
  });

  test("walking: later than on the bike", async ({ page }) => {
    await at(page, { apparent_temperature: 7 });
    await page.locator('nav a[data-tab="profile"]').click();
    await page.locator(".pcard", { hasText: "Spazierengehen" }).click();
    await expect(page.locator(".slot").first()).toBeVisible();
    await expect(tissues(page)).toHaveCount(0);
    await at(page, { apparent_temperature: 7, relative_humidity_2m: 85 });  // feucht: ab 9 °C
    await expect(tissues(page)).toHaveCount(1);
  });

  test("older profiles get them once, with the new triggers", async ({ page }) => {
    const reloadWith = async fn => { await page.evaluate(fn); await page.reload();
      return (await page.evaluate(() => JSON.parse(localStorage.getItem("nice2bike-v1")))).profiles; };
    const check = ps => { for (const p of ps) expect(p.gear.filter(g => g.n === "Taschentücher").map(g => [g.k, g.val, g.plus]))
      .toEqual([["feel", p.icon === "bike" ? 8 : 5, [{ k: "hum", val: 80, d: 4 }, { k: "wind", val: p.icon === "bike" ? 15 : 20, d: 3 }]]]); };
    await open(page);
    // Stand 7: noch keine Taschentücher
    let ps = await reloadWith(() => { const S = JSON.parse(localStorage.getItem("nice2bike-v1"));
      for (const p of S.profiles) { p.mig = 7; p.gear = p.gear.filter(g => g.n !== "Taschentücher"); }
      localStorage.setItem("nice2bike-v1", JSON.stringify(S)); });
    expect(ps[0].gear.map(g => g.n)).toEqual(["Handschuhe", "Schal", "Mütze", "Taschentücher", "Regenjacke", "Sonnenbrille", "Reflektoren"]);
    check(ps);
    // Stand 8: Taschentücher fest ab 5 °C
    ps = await reloadWith(() => { const S = JSON.parse(localStorage.getItem("nice2bike-v1"));
      for (const p of S.profiles) { p.mig = 8; for (const g of p.gear) if (g.n === "Taschentücher") { g.val = 5; delete g.plus; } }
      localStorage.setItem("nice2bike-v1", JSON.stringify(S)); });
    check(ps);
  });

  test("sooner-with rules can be edited", async ({ page }) => {
    await open(page, "#schwellen");
    const row = page.locator(".grow").first();  // Handschuhe ab 5 °C gefühlt
    await row.locator('select[data-g="pk"]').selectOption("hum");
    await row.locator('input[data-g="pv"]').fill("85");
    await row.locator('input[data-g="pv"]').blur();
    await row.locator('input[data-g="pd"]').fill("2");
    await row.locator('input[data-g="pd"]').blur();
    await expect(row.locator('select[data-g="pk"]')).toHaveCount(2);
    const g = await page.evaluate(() => JSON.parse(localStorage.getItem("nice2bike-v1")).profiles[0].gear[0]);
    expect(g.plus).toEqual([{ k: "hum", val: 85, d: 2 }]);
    await row.locator('select[data-g="pk"]').first().selectOption("");
    await expect(row.locator('select[data-g="pk"]')).toHaveCount(1);
  });
});

test.describe("Forecast confidence", () => {
  // Aus dem style-Attribut: das gilt auch, wenn die Ansicht währenddessen neu gezeichnet wird
  const op = (page, d, h) => page.locator(`.wc[data-d="${d}"][data-h="${h}"]`).evaluate(el => +(el.style.opacity || 1));

  test("fades hours on which the ensemble runs disagree", async ({ page }) => {
    // Tag 16: 3 von 10 Läufen mit Regen über der Schwelle; Tag 20: die Hälfte; sonst einig
    await open(page, "#woche", { ens: (t, k) => (t.day === 16 && k < 3) || (t.day === 20 && k < 5) ? { precipitation: 5, rain: 5, weather_code: 63 } : {} });
    expect(await op(page, 1, 10)).toBeCloseTo(.67, 2);
    expect(await op(page, 2, 10)).toBe(1);
    expect(await op(page, 5, 10)).toBe(.45);
    expect(await op(page, 6, 10)).toBe(1);  // weit voraus, aber einig: bleibt voll
    await page.locator('.wc[data-d="5"][data-h="10"]').click();
    await expect(page.locator(".radar > div[style*='opacity:0.45']")).toHaveCount(1);
    await expect(page.locator(".status")).toContainText("Blasse Fläche");
  });

  test("fades a shown violation that most runs do not share", async ({ page }) => {
    await open(page, "#woche", { over: t => t.day === 16 ? { precipitation: 5, rain: 5, weather_code: 63 } : {},
      ens: (t, k) => t.day === 16 && k < 2 ? { precipitation: 5, rain: 5, weather_code: 63 } : {} });
    expect(await op(page, 1, 10)).toBe(.45);
  });

  test("without the ensemble it fades with lead time", async ({ page }) => {
    await open(page, "#woche", { ens: null });
    expect(await op(page, 1, 10)).toBe(1);  // bis 48 Std. voll
    const a = await op(page, 3, 10), b = await op(page, 6, 10);
    expect(a).toBeLessThan(1);
    expect(b).toBeLessThan(a);
    expect(b).toBeGreaterThanOrEqual(.45);
  });
});
