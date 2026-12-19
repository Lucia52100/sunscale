(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SunScale = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const DAY_MS = 86400000;
  const MINUTE_MS = 60000;
  const SUNRISE_ALTITUDE = -0.833;
  const CIVIL_ALTITUDE = -6;
  const GOLDEN_ALTITUDE = 6;
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

  /** NOAA-style approximation, returning geometric elevation of the solar centre in degrees. */
  function altitudeAt(timestamp, latitude, longitude) {
    const date = new Date(timestamp);
    const dayStart = Date.UTC(date.getUTCFullYear(), 0, 1);
    const dayOfYear = Math.floor(
      (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - dayStart) / DAY_MS,
    ) + 1;
    const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
    const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (utcMinutes / 60 - 12) / 24);
    const eqTime = 229.18 * (
      0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
      - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)
    );
    const declination = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
      - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
      - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
    const trueSolarMinutes = utcMinutes + eqTime + 4 * longitude;
    const hourAngle = (trueSolarMinutes / 4 - 180) * RAD;
    const cosZenith = Math.sin(latitude * RAD) * Math.sin(declination)
      + Math.cos(latitude * RAD) * Math.cos(declination) * Math.cos(hourAngle);
    return Math.asin(clamp(cosZenith, -1, 1)) * DEG;
  }

  function refineCrossing(latitude, longitude, threshold, before, after) {
    let lo = before;
    let hi = after;
    const loBelow = altitudeAt(lo, latitude, longitude) < threshold;
    for (let i = 0; i < 20; i += 1) {
      const mid = (lo + hi) / 2;
      const below = altitudeAt(mid, latitude, longitude) < threshold;
      if (below === loBelow) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  function planDay(options) {
    const latitude = Number(options.latitude);
    const longitude = Number(options.longitude);
    const utcOffsetHours = Number(options.utcOffsetHours);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(options.date));
    if (!match) throw new Error("invalid-date");
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day
    ) throw new Error("invalid-date");
    if (![latitude, longitude, utcOffsetHours].every(Number.isFinite)) throw new Error("invalid-number");
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) throw new Error("out-of-range");
    if (utcOffsetHours < -12 || utcOffsetHours > 14) throw new Error("out-of-range");

    const start = Date.UTC(year, month - 1, day) - utcOffsetHours * 3600000;
    const end = start + DAY_MS;
    const step = MINUTE_MS;
    const samples = [];
    for (let t = start; t <= end; t += step) {
      samples.push({ t, a: altitudeAt(t, latitude, longitude) });
    }
    let bestIndex = 0;
    let lowest = samples[0].a;
    for (let i = 0; i < samples.length; i += 1) {
      if (samples[i].a > samples[bestIndex].a) bestIndex = i;
      if (samples[i].a < lowest) lowest = samples[i].a;
    }
    let noonTime = samples[bestIndex].t;
    if (bestIndex > 0 && bestIndex < samples.length - 1) {
      let lo = samples[bestIndex - 1].t;
      let hi = samples[bestIndex + 1].t;
      for (let i = 0; i < 28; i += 1) {
        const m1 = lo + (hi - lo) / 3;
        const m2 = hi - (hi - lo) / 3;
        if (altitudeAt(m1, latitude, longitude) < altitudeAt(m2, latitude, longitude)) lo = m1;
        else hi = m2;
      }
      noonTime = (lo + hi) / 2;
    }

    function crossings(threshold) {
      const found = [];
      for (let i = 1; i < samples.length; i += 1) {
        const before = samples[i - 1];
        const after = samples[i];
        const wasBelow = before.a < threshold;
        const isBelow = after.a < threshold;
        if (wasBelow === isBelow) continue;
        found.push({
          time: refineCrossing(latitude, longitude, threshold, before.t, after.t),
          direction: wasBelow ? "up" : "down",
        });
      }
      return found;
    }

    const civilCrossings = crossings(CIVIL_ALTITUDE);
    const horizonCrossings = crossings(SUNRISE_ALTITUDE);
    const goldenCrossings = crossings(GOLDEN_ALTITUDE);
    const beforeNoon = (crossing) => crossing.time <= noonTime;
    const afterNoon = (crossing) => crossing.time >= noonTime;
    const lastUp = (items) => {
      const up = items.filter((item) => item.direction === "up" && beforeNoon(item));
      return up.length ? up[up.length - 1].time : null;
    };
    const firstDown = (items) => {
      const down = items.filter((item) => item.direction === "down" && afterNoon(item));
      return down.length ? down[0].time : null;
    };

    const civilDawn = lastUp(civilCrossings);
    const civilDusk = firstDown(civilCrossings);
    const sunrise = lastUp(horizonCrossings);
    const sunset = firstDown(horizonCrossings);
    const goldenMorningEnd = lastUp(goldenCrossings);
    const goldenEveningStart = firstDown(goldenCrossings);
    const maxAltitude = altitudeAt(noonTime, latitude, longitude);
    const minAltitude = lowest;
    let polarState = null;
    if (sunrise === null && sunset === null) {
      if (minAltitude > SUNRISE_ALTITUDE) polarState = "polar-day";
      else if (maxAltitude < SUNRISE_ALTITUDE) polarState = "polar-night";
    }
    return {
      date: `${match[1]}-${match[2]}-${match[3]}`,
      latitude,
      longitude,
      utcOffsetHours,
      start,
      end,
      civilDawn,
      sunrise,
      sunset,
      civilDusk,
      goldenMorningEnd,
      goldenEveningStart,
      solarNoon: noonTime,
      maxAltitude,
      minAltitude,
      daylightMs: sunrise !== null && sunset !== null ? sunset - sunrise : null,
      polarState,
    };
  }

  return {
    altitudeAt,
    planDay,
    constants: { SUNRISE_ALTITUDE, CIVIL_ALTITUDE, GOLDEN_ALTITUDE, DAY_MS },
  };
});
