# nice2bike – Wetter-Radar fürs Radfahren und Wandern

Weather app for cycling and hiking. For each hour it shows a radar chart of your own weather thresholds instead of a plain forecast: every axis runs from **extreme** (centre) via the **threshold** (dashed inner circle) to **perfect** (outer edge). Perfect weather gives a full green circle. The app speaks German and English.

## Use it

Live: <https://www.hohenegger.eu/nice2bike/>

- **Radar** (tab; the title shows Heute, Morgen or the weekday): radar for the selected hour, official DWD warnings, sunrise and sunset, hour selector (past hours are hidden; the running step stays), list of violated thresholds, season note. After the last hour of the day it switches to tomorrow.
  - **Mitnehmen:** per-profile list of things to take (gloves ≤ 5 °C, scarf ≤ 3 °C, hat ≤ 3 °C felt temperature, tissues ≤ 8 °C, rain jacket, sunglasses from UV 3, reflectors from dusk; for hiking and walking umbrella, hat, gloves, tissues, sun cream, sunglasses, reflectors). An item shows up as soon as its criterion reaches the item's trigger value in the selected hour or within the look-ahead ("ab 17 Uhr"). Edit the list on *Schwellen*: name, criterion and trigger value; the criterion's threshold is shown for comparison. It counts even if the criterion is switched off on the radar. Each item can have an exclusion ("nicht bei"): the umbrella is not recommended with gusts from 45 km/h, the rain jacket (from 1 mm/h) not from 18 °C air temperature, and shows up crossed out with the gust speed instead. Each item can also have "früher bei" rules that move its trigger forward while another criterion reaches a value. Tissues use them, because a nose runs sooner in humid air and in wind: on the bike from 8 °C felt temperature, 4 °C sooner from 80 % humidity and 3 °C sooner from 15 km/h wind (so up to 15 °C); for hiking and walking from 5 °C, with the same shifts and wind from 20 km/h.
  - **Change arrows:** if an axis crosses its threshold within the next hours (default 3, set per profile, 0 = off), an arrow runs from the current point to the value of that hour: inward and red = gets worse, outward and green = recovers. The label and the list below name the hour.
- **Woche:** grid of the next 7 days × the profile's hours. Colour = worst axis of that hour, number = violated thresholds. Per day: temperature range, precipitation and the longest stretch without violations ("ok 10–16 Uhr"). Tap a cell to open that day and hour in the *Radar* tab ("‹ zurück zu heute" or tapping the Radar tab returns to today). Air quality only covers about 5 days.
- **Forecast reliability:** the more uncertain, the paler (radar shape, hour dots, week cells). The app loads the 40 runs of DWD's ICON ensemble and checks, per axis, how many runs fall on the same side of your threshold as the shown forecast; the axis with the least agreement counts. All runs agree = fully opaque, half or fewer = 45 %. A stable day stays solid a week ahead; an unsettled one fades early. The ensemble covers wind, gusts, rain, precipitation type, felt temperature, heat and humidity; ice, visibility, UV, air quality and pollen are not checked. Without the ensemble (offline before it was ever loaded, or an error) the app falls back to a rule of thumb by lead time: solid up to 48 hours, then fading evenly to 45 % at 7 days.
- **Profile:** activity profiles (templates *Fahrrad (Alltag)*, *Wandern* and *Spazierengehen*), new profile from scratch or from a template, backup as JSON (file or clipboard), install help, colour palette for the scale (Standard, Rot-Grün-sicher for protanopia/deuteranopia, Blau-Gelb-sicher for tritanopia), language.
- **Schwellen:** location, season (auto or by hand), hour range (default 06–20 every 2 hours, adjustable), look-ahead for change arrows, all criteria with on/off switch.
- **Kriterium:** extreme / threshold / perfect, upper or lower limit or window (min–max), months, exception for paused criteria. For wind also direction rules (all directions, relative to direction of travel with outward/return trip, or a fixed compass direction) and the sector in a compass control.
- **Standort:** current location (GPS) or a saved place per profile: search by name, or save the current GPS position under a name.

### Install as an app

The page is a PWA. Opened in the phone's browser, the *Radar* tab shows the install steps at the top (*Später* hides them until the next start; they stay when GPS fails). The *Profile* tab has the full help. Installed, it gets the location reliably, opens without browser controls and shows the last loaded forecast when offline.

All settings are stored only in the browser (`localStorage`). On the iPhone the installed app has its own storage, separate from Safari, and deleting the icon deletes it. To move settings to the app or another device, use the *Profile* tab:

- **Datei sichern / Datei laden:** a JSON file (`nice2bike-YYYY-MM-DD.json`, saved to Downloads). Works everywhere, also over plain HTTP on the home network, where the clipboard is not available.
- **JSON kopieren / JSON einfügen:** the same JSON as the backup file, through the clipboard. Everything stays on the device; there is no server. Older `N2B1:` codes can still be pasted.

If the installed app on the iPhone still opens with Safari's bar: delete the icon, type the bare address (ending in `/nice2bike/`, nothing after it) into Safari, load it and add it again.

### Language

German or English, chosen on the *Profile* tab (*Automatisch* follows the browser language: German if it prefers German, otherwise English). Templates, gear and place search use the chosen language; names of existing profiles and items stay as they are. DWD warnings come in both languages from Bright Sky.

## How it works

- Everything runs in the browser: one static `index.html` with no build step, no backend and no API key.
- Texts: German is written inline in the code as `tx("…")`; the `EN` object maps each German text to English.
- `manifest.webmanifest`, `sw.js` and `icons/` make it installable. The service worker loads everything from the network first and falls back to the last saved copy when offline.
- Times are requested in UTC (`timeformat=unixtime`) and shown in the device's local time.
- GPS positions are rounded to two decimals (about 1 km). That is enough for the weather models and lets the offline copy match again.

### Data sources

| Data | Source |
|---|---|
| Hourly forecast (7 days): wind, gusts, wind direction, precipitation, rain, snowfall, weather code, felt temperature, temperature, dew point, humidity, visibility, UV index, soil temperature | Open-Meteo `/v1/forecast` |
| Ensemble (7 days, 40 runs of ICON, about 300 kB per load): the forecast values above without dew point, visibility, UV index and soil temperature | Open-Meteo ensemble API `/v1/ensemble` |
| Air quality (US AQI), pollen (alder, birch, grass, mugwort, ragweed, olive; CAMS, Europe only, about 4 days ahead) | Open-Meteo air quality API |
| Place search | Open-Meteo geocoding API |
| Official warnings (Germany only) | Deutscher Wetterdienst via [Bright Sky](https://brightsky.dev/) `/alerts` |

All of them send permissive CORS headers, so the page can call them directly from GitHub Pages.

### Derived values

- **Precipitation type** is shown on the radar (unless *Nur bei Bedarf zeigen* is switched off on its criterion page; then it is always shown) only when it reports more than rain (snow, sleet, freezing rain, hail), violates its threshold or crosses it within the look-ahead. Otherwise the rain axis is enough. It is ranked: none < drizzle < rain < snow < sleet < freezing rain < hail (from the WMO weather code plus rain and snowfall amounts).
- **Ice risk (Glätte %)** is an **estimate**, not a measurement: risk = cold ground × wetness. Cold ground starts at 1 °C soil temperature and is full at −2 °C. Wetness comes from rain in the last 3 hours, fresh snow, a wet road from the last 12 hours, or hoarfrost (air close to dew point with frozen ground). Freezing rain or drizzle counts as 100 %.
- **Darkness (Licht):** Tag, Dämmerung or Dunkel at the middle of the hour, from the sun's position at the location (calculated in the app, no API): day while the sun is above the horizon, twilight down to 6° below it (civil twilight), dark after that. On the radar by default only for hiking (twilight is accepted, darkness is a violation); for cycling it is switched off but still drives the reflectors on the *Mitnehmen* list, as switched-off criteria do. Sunrise and sunset under the hour bar come from the same calculation.
- **Visibility:** for cycling only thick fog matters: the bike template's threshold is 100 m (perfect from 1 km). Hiking accepts down to 200 m (perfect from 1 km), walking down to 50 m (perfect from 500 m).
- **Pollen:** for allergy sufferers, so switched off in every profile until you turn it on (February to October). Choose your pollen types on the criterion page; the strongest selected type counts, graded keine / gering / mäßig / stark from grains per m³ (rough guide values: trees from 10 / 50 / 100, grass 5 / 20 / 50, mugwort 5 / 15 / 30, ragweed 3 / 10 / 20). Low is accepted, moderate is a violation. A *Mitnehmen* item for medication can use it as trigger.
- **Walking (Spazierengehen):** like hiking, but more rain (3 mm/h), wind (50 km/h) and gusts (70 km/h) are fine.
- **Headwind:** wind counts only inside the sector around the direction of travel. With *Nur Gegenwind-Anteil zählen*, it counts as speed × cos(angle). Outside the trip times the full wind speed counts.

## Tests

End-to-end tests with [Playwright](https://playwright.dev/) in `e2e/`. All weather APIs are mocked with fixed data (`e2e/mock.js`) and the clock is set to Tuesday 15 December 2026, 11:20 in Berlin, so the tests don't need the network. They run in Chrome (Pixel 7) and WebKit (iPhone 15).

```sh
npm install
npx playwright install webkit   # once
npm test
```

## TODO

- **Ice risk model:** compare the estimate with observations (DWD road weather stations, own experience) and tune the thresholds. Possibly add road surface temperature, if a free source exists.
- **Map:** picking a location on a map is not built. Search and GPS only.
- **Profile status badges** in the profile list (e.g. "ab 12 Uhr"): left out for now.
- **Rating option** "Harte Grenze / Nur Hinweis": hidden until it has a new meaning.
- **Tailwind as a bonus** (wind screen in the design): left out. With perfect = 0 km/h the axis is already fully green without wind, so the option would have no effect.
- **"+ Kriterium hinzufügen":** every profile contains all criteria, switched on or off, so the button is left out.
- **Templates:** Fahrrad, Wandern and Spazierengehen. Rennrad, Laufen, Segeln, Skitour could follow.
- **Forecast along a route** (see the design README).
- **Biowetter for weather-sensitive people:** DWD's `opendata.dwd.de/climate_environment/health/alerts/biowetter.json` (description in `Beschreibung_biowetter.pdf` next to it).
  - **Content:** levels *kein Einfluss / geringe / hohe Gefährdung* for general wellbeing (headache/migraine, sleep, concentration and more), circulation (low and high blood pressure), rheumatism, asthma and thermal stress, plus DWD recommendations. Per half day, about 2½ days ahead, Germany only, in 11 regions (A–K).
  - **Obstacles:** the server sends no CORS headers, so the browser can't fetch the file. Idea: a scheduled GitHub Action fetches it every few hours and deploys it with the app (Pages source switched to "GitHub Actions"). The region could come from `state` and `district` in the Bright Sky `/alerts` response; split states (Niedersachsen, Sachsen-Anhalt, Bayern, Baden-Württemberg) need a district list.
  - **Planned shape:** a criterion that is off by default; you choose your areas, and the worst selected one counts. "Hoch" is a violation, and the recommendation shows below the radar.

## Deploy

GitHub Pages: push this repository, then **Settings → Pages → Deploy from a branch → `main` / root**. The app needs only `index.html`, `manifest.webmanifest`, `sw.js` and `icons/`; the test files are ignored by the browser.

## Data and attribution

Weather data by [Open-Meteo.com](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The underlying forecast models include the Deutscher Wetterdienst (DWD). Open-Meteo's free API is for **non-commercial use** only.

Warnings: Deutscher Wetterdienst, via Bright Sky.

Bike symbol: [Maki](https://github.com/mapbox/maki) `bicycle` by Mapbox; walking symbol: [Pinhead](https://github.com/waysidemapping/pinhead) `person-walking`. Both CC0 (public domain).

## License

Code: [MIT](LICENSE). The weather data keeps its own licence (see above).

## Disclaimer

This is an estimate from forecast data, not an observation. Check the conditions yourself, especially ice on bridges and in shady spots.
