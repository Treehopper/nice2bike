// Gemockte Antworten von Open-Meteo und Bright Sky, damit die Tests ohne Netz und mit festen Werten laufen.
// Uhrzeit der Tests: NOW (Dienstag, 15.12.2026, 11:20 in Berlin, also 10:20 UTC).
const NOW = new Date("2026-12-15T10:20:00Z");
// Open-Meteo liefert mit past_days=1 und forecast_days=7 acht Tage ab gestern 00:00 UTC
const START = Date.UTC(2026, 11, 14) / 1000;
const HOURS = 8 * 24;

const BASE = {
  temperature_2m: 8, apparent_temperature: 6, relative_humidity_2m: 70, dew_point_2m: 3,
  precipitation: 0, rain: 0, snowfall: 0, weather_code: 1, wind_speed_10m: 10, wind_direction_10m: 270,
  wind_gusts_10m: 20, visibility: 20000, uv_index: 1, soil_temperature_0cm: 6,
};

// Berliner Ortszeit (Winter: UTC+1) für eine Stunde ab START
const local = j => { const d = new Date((START + j * 3600 + 3600) * 1000); return { day: d.getUTCDate(), hour: d.getUTCHours() } };

// over(t) gibt für die lokale Zeit t = {day, hour} abweichende Werte zurück
function forecast(over = () => ({})) {
  const hourly = { time: [] };
  for (const k of Object.keys(BASE)) hourly[k] = [];
  for (let j = 0; j < HOURS; j++) {
    hourly.time.push(START + j * 3600);
    const o = { ...BASE, ...over(local(j)) };
    for (const k of Object.keys(BASE)) hourly[k].push(o[k]);
  }
  return { latitude: 48.14, longitude: 11.58, hourly };
}

// pollen(t) gibt für die lokale Zeit t Körner/m³ je Art zurück, z. B. { birch: 60 }; fehlende Arten 0
const POLLEN = ["alder", "birch", "grass", "mugwort", "ragweed", "olive"];
function air(aqi = 30, pollen = () => ({})) {
  const hourly = { time: [], us_aqi: [] };
  for (const t of POLLEN) hourly[t + "_pollen"] = [];
  for (let j = 0; j < 6 * 24; j++) {
    hourly.time.push(START + j * 3600); hourly.us_aqi.push(aqi);
    const o = pollen(local(j));
    for (const t of POLLEN) hourly[t + "_pollen"].push(o[t] ?? 0);
  }
  return { hourly };
}

// Ensemble: 10 Läufe über 7 Tage ab heute 00:00 UTC. ens(t, k) gibt für Lauf k (0 = Kontrolllauf) abweichende Werte zurück;
// ohne ens stimmen alle Läufe mit der Vorhersage überein
const ENS = ["temperature_2m", "apparent_temperature", "relative_humidity_2m", "precipitation", "rain", "snowfall", "weather_code", "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m"];
function ensemble(ens) {
  const hourly = { time: [] }, key = (v, k) => v + (k ? "_member" + String(k).padStart(2, "0") : "");
  for (let j = 24; j < HOURS; j++) hourly.time.push(START + j * 3600);
  for (let k = 0; k < 10; k++) for (const v of ENS) hourly[key(v, k)] = [];
  for (let j = 24; j < HOURS; j++) for (let k = 0; k < 10; k++) {
    const o = { ...BASE, ...ens(local(j), k) };
    for (const v of ENS) hourly[key(v, k)].push(o[v]);
  }
  return { hourly };
}

const ALERT = {
  id: 1, severity: "moderate", onset: "2026-12-15T08:00:00+01:00", expires: "2026-12-15T20:00:00+01:00",
  headline_de: "Amtliche WARNUNG vor GLÄTTE", headline_en: "Official WARNING of SLIPPERINESS",
  event_de: "GLÄTTE", event_en: "slippery roads",
  description_de: "Es tritt Glätte auf.", description_en: "Slippery roads are expected.",
};

// Richtet die Routen ein. opt: { over, ens (null = Fehler), aqi, pollen, alerts (Liste, null = Fehler), forecastStatus, places }
async function mock(page, opt = {}) {
  const json = body => ({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  page.calls = [];
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route(/api\.open-meteo\.com\/v1\/forecast/, r => {
    page.calls.push(r.request().url());
    return opt.forecastStatus ? r.fulfill({ status: opt.forecastStatus, body: "" }) : r.fulfill(json(forecast(opt.over)));
  });
  await page.route(/ensemble-api\.open-meteo\.com/, r => opt.ens === null ? r.fulfill({ status: 500, body: "" })
    : r.fulfill(json(ensemble(opt.ens || opt.over || (() => ({}))))));
  await page.route(/air-quality-api\.open-meteo\.com/, r => r.fulfill(json(air(opt.aqi, opt.pollen))));
  await page.route(/api\.brightsky\.dev\/alerts/, r => opt.alerts === null ? r.fulfill({ status: 500, body: "" })
    : r.fulfill(json({ alerts: opt.alerts || [], location: { warn_cell_id: 1, name: "München" } })));
  await page.route(/geocoding-api\.open-meteo\.com/, r => { page.calls.push(r.request().url());
    return r.fulfill(json({ results: opt.places || [{ name: "Garmisch-Partenkirchen", admin1: "Bayern", country: "Deutschland", latitude: 47.4921, longitude: 11.0958 }] })) });
  await page.clock.setFixedTime(NOW);
}

module.exports = { mock, forecast, ALERT, NOW };
