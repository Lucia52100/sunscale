import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import "../src/solar.js";

const S = globalThis.SunScale;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SH = { latitude: 31.2304, longitude: 121.4737, utcOffsetHours: 8 };
const HOUR = 3600000;

function localTime(ms, tz) {
  if (ms === null) return null;
  const d = new Date(ms + tz * HOUR);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
function plan(date, place = SH) {
  return S.planDay({ date, ...place });
}
function near(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} not within ${tolerance} of ${expected}`);
}

test("exports the three published altitude thresholds", () => {
  assert.deepEqual(S.constants, {
    SUNRISE_ALTITUDE: -0.833,
    CIVIL_ALTITUDE: -6,
    GOLDEN_ALTITUDE: 6,
    DAY_MS: 86400000,
  });
});

test("Shanghai winter solstice-eve returns familiar sunrise, sunset and solar noon", () => {
  const p = plan("2026-12-19");
  assert.equal(localTime(p.sunrise, 8), "06:47");
  assert.equal(localTime(p.sunset, 8), "16:54");
  assert.equal(localTime(p.solarNoon, 8), "11:50");
  near(p.maxAltitude, 35.39, 0.25, "max altitude");
  near(p.daylightMs / HOUR, 10.12, 0.03, "daylight hours");
});

test("Shanghai summer solstice has the higher noon sun and a much longer day", () => {
  const winter = plan("2026-12-19");
  const summer = plan("2026-06-21");
  assert.equal(localTime(summer.sunrise, 8), "04:49");
  assert.equal(localTime(summer.sunset, 8), "19:00");
  assert.equal(localTime(summer.solarNoon, 8), "11:55");
  assert.ok(summer.maxAltitude > 80 && summer.maxAltitude < 83);
  assert.ok(summer.daylightMs > winter.daylightMs + 4 * HOUR);
});

test("crossings sit on their declared solar-centre altitudes", () => {
  const p = plan("2026-12-19");
  const samples = [
    [p.civilDawn, -6], [p.sunrise, -0.833],
    [p.goldenMorningEnd, 6], [p.goldenEveningStart, 6],
    [p.sunset, -0.833], [p.civilDusk, -6],
  ];
  for (const [ms, target] of samples) near(S.altitudeAt(ms, SH.latitude, SH.longitude), target, 0.02, `threshold ${target}`);
});

test("blue windows surround sunrise/sunset and golden windows extend into daylight", () => {
  const p = plan("2026-12-19");
  assert.ok(p.civilDawn < p.sunrise);
  assert.ok(p.sunrise < p.goldenMorningEnd);
  assert.ok(p.goldenMorningEnd < p.solarNoon);
  assert.ok(p.solarNoon < p.goldenEveningStart);
  assert.ok(p.goldenEveningStart < p.sunset);
  assert.ok(p.sunset < p.civilDusk);
  assert.equal(localTime(p.civilDawn, 8), "06:20");
  assert.equal(localTime(p.goldenMorningEnd, 8), "07:23");
  assert.equal(localTime(p.goldenEveningStart, 8), "16:17");
  assert.equal(localTime(p.civilDusk, 8), "17:21");
});

test("a fixed offset maps the same instant to clocks shifted by whole hours", () => {
  const p = S.planDay({ date: "2026-12-19", latitude: 31.2304, longitude: 121.4737, utcOffsetHours: 8 });
  assert.equal(localTime(p.sunrise, 9), "07:47");
  assert.equal(localTime(p.sunrise, 7), "05:47");
  assert.equal(localTime(p.sunrise, 0), "22:47");
});

test("New York in December follows the western hemisphere and negative UTC offset", () => {
  const p = plan("2026-12-19", { latitude: 40.7128, longitude: -74.006, utcOffsetHours: -5 });
  assert.equal(localTime(p.sunrise, -5), "07:15");
  assert.equal(localTime(p.sunset, -5), "16:30");
  assert.equal(localTime(p.solarNoon, -5), "11:53");
  near(p.maxAltitude, 25.9, 0.3, "NYC noon altitude");
});

test("changing only longitude changes solar noon while the equator stays tropical", () => {
  const east = plan("2026-03-20", { latitude: 0, longitude: 0, utcOffsetHours: 0 });
  const west = plan("2026-03-20", { latitude: 0, longitude: -30, utcOffsetHours: 0 });
  assert.equal(localTime(east.solarNoon, 0), "12:08");
  assert.equal(localTime(west.solarNoon, 0), "14:08");
  assert.ok(east.daylightMs > 12 * HOUR);
  assert.ok(east.daylightMs < 12.3 * HOUR);
});

test("extreme high latitude reports polar day in June without inventing sunrise", () => {
  const p = S.planDay({ date: "2026-06-21", latitude: 80, longitude: 0, utcOffsetHours: 0 });
  assert.equal(p.polarState, "polar-day");
  assert.equal(p.sunrise, null);
  assert.equal(p.sunset, null);
  assert.equal(p.daylightMs, null);
  assert.ok(p.minAltitude > S.constants.SUNRISE_ALTITUDE);
  assert.ok(p.maxAltitude > 30);
});

test("Tromso reports polar night and civil twilight in December", () => {
  const p = plan("2026-12-21", { latitude: 69.6492, longitude: 18.9553, utcOffsetHours: 1 });
  assert.equal(p.polarState, "polar-night");
  assert.equal(p.sunrise, null);
  assert.equal(p.sunset, null);
  assert.equal(p.daylightMs, null);
  assert.equal(localTime(p.civilDawn, 1), "09:30");
  assert.equal(localTime(p.civilDusk, 1), "13:53");
  assert.ok(p.maxAltitude > -6);
});

test("Tromso reports polar day in June while still exposing its rise-above-6° interval", () => {
  const p = plan("2026-06-21", { latitude: 69.6492, longitude: 18.9553, utcOffsetHours: 2 });
  assert.equal(p.polarState, "polar-day");
  assert.equal(p.sunrise, null);
  assert.equal(p.sunset, null);
  assert.equal(p.daylightMs, null);
  assert.ok(p.goldenMorningEnd !== null && p.goldenEveningStart !== null);
});

test("day boundaries follow the supplied local offset", () => {
  const p = S.planDay({ date: "2026-12-19", latitude: 31.2304, longitude: 121.4737, utcOffsetHours: 8 });
  assert.equal(p.end - p.start, 86400000);
  assert.equal(new Date(p.start + 8 * HOUR).toISOString(), "2026-12-19T00:00:00.000Z");
  assert.equal(new Date(p.end + 8 * HOUR).toISOString(), "2026-12-20T00:00:00.000Z");
  assert.ok(new Date(p.sunrise).getTime() >= p.start && p.sunset <= p.end);
});

test("fractional valid offsets such as Nepal UTC+5:45 are accepted", () => {
  const p = plan("2026-12-19", { latitude: 27.7172, longitude: 85.324, utcOffsetHours: 5.75 });
  assert.ok(p.sunrise !== null && p.sunset !== null);
  assert.equal(p.utcOffsetHours, 5.75);
  assert.equal(localTime(p.sunrise, 5.75).length, 5);
});

test("invalid dates, numbers and ranges fail with explicit error codes", () => {
  assert.throws(() => S.planDay({ date: "2026-02-30", latitude: 0, longitude: 0, utcOffsetHours: 0 }), /invalid-date/);
  assert.throws(() => S.planDay({ date: "not-a-date", latitude: 0, longitude: 0, utcOffsetHours: 0 }), /invalid-date/);
  assert.throws(() => S.planDay({ date: "2026-12-19", latitude: NaN, longitude: 0, utcOffsetHours: 0 }), /invalid-number/);
  assert.throws(() => S.planDay({ date: "2026-12-19", latitude: 91, longitude: 0, utcOffsetHours: 0 }), /out-of-range/);
  assert.throws(() => S.planDay({ date: "2026-12-19", latitude: 0, longitude: -181, utcOffsetHours: 0 }), /out-of-range/);
  assert.throws(() => S.planDay({ date: "2026-12-19", latitude: 0, longitude: 0, utcOffsetHours: 15 }), /out-of-range/);
});

test("planner calls are deterministic and do not mutate caller options", () => {
  const options = { date: "2026-12-19", ...SH };
  const frozen = Object.freeze({ ...options });
  const a = S.planDay(frozen);
  const b = S.planDay(frozen);
  assert.deepEqual(a, b);
  assert.deepEqual(frozen, options);
  assert.equal(Object.keys(a).length, 17);
});

test("HTML, CSP and manifest stay local-first and consistent", () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  const manifest = JSON.parse(readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /<script[^>]+src=["']https?:/i);
  assert.doesNotMatch(html, /<link[^>]+href=["']https?:[^"']+stylesheet/i);
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.display, "standalone");
  const sizes = manifest.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes("192x192") && sizes.includes("512x512"));
  for (const src of ["src/solar.js", "src/app.js", "styles.css", "assets/favicon.svg", "docs/GUIDE.html"]) {
    assert.ok(html.includes(src), `${src} should be referenced by index.html`);
  }
  for (const icon of manifest.icons) {
    const file = readFileSync(path.join(root, icon.src));
    assert.ok(file.length > 100, icon.src);
  }
});

test("service worker precaches every runtime asset and never handles cross-origin calls", () => {
  const sw = readFileSync(path.join(root, "sw.js"), "utf8");
  for (const relative of ["./", "./index.html", "./styles.css", "./src/solar.js", "./src/app.js", "./manifest.webmanifest", "./docs/GUIDE.html", "./docs/guide.css"]) {
    assert.ok(sw.includes(`"${relative}"`), `${relative} missing from precache`);
  }
  assert.match(sw, /request\.method !== "GET"/);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.doesNotMatch(sw, /https?:\/\//);
});
