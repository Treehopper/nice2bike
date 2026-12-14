// E2E-Tests: die App läuft unverändert von einem lokalen Server, alle Wetter-APIs sind gemockt (e2e/mock.js).
const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://localhost:8123/",
    timezoneId: "Europe/Berlin",
    locale: "de-DE",
    permissions: ["geolocation"],
    geolocation: { latitude: 48.137, longitude: 11.575 },
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chrome", use: { ...devices["Pixel 7"], channel: "chrome" } },
    { name: "webkit", use: { ...devices["iPhone 15"] } },
  ],
  webServer: {
    command: "python3 -m http.server 8123 --bind 127.0.0.1",
    url: "http://localhost:8123/",
    reuseExistingServer: true,
    stderr: "ignore",
  },
});
