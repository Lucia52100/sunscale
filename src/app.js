(function () {
  "use strict";

  const SunScale = window.SunScale;
  if (!SunScale) return;

  const PRESETS = [
    { id: "shanghai", city: "上海", region: "中国", lat: 31.2304, lon: 121.4737, tz: 8 },
    { id: "beijing", city: "北京", region: "中国", lat: 39.9042, lon: 116.4074, tz: 8 },
    { id: "guangzhou", city: "广州", region: "中国", lat: 23.1291, lon: 113.2644, tz: 8 },
    { id: "chengdu", city: "成都", region: "中国", lat: 30.5728, lon: 104.0668, tz: 8 },
    { id: "xian", city: "西安", region: "中国", lat: 34.3416, lon: 108.9398, tz: 8 },
    { id: "urumqi", city: "乌鲁木齐", region: "中国", lat: 43.8256, lon: 87.6168, tz: 8 },
    { id: "hongkong", city: "香港", region: "中国", lat: 22.3193, lon: 114.1694, tz: 8 },
    { id: "tokyo", city: "东京", region: "日本", lat: 35.6762, lon: 139.6503, tz: 9 },
    { id: "singapore", city: "新加坡", region: "新加坡", lat: 1.3521, lon: 103.8198, tz: 8 },
    { id: "reykjavik", city: "雷克雅未克", region: "冰岛", lat: 64.1466, lon: -21.9426, tz: 0 },
    { id: "newyork", city: "纽约", region: "美国 · 标准时", lat: 40.7128, lon: -74.006, tz: -5 },
    { id: "sydney", city: "悉尼", region: "澳大利亚 · 标准时", lat: -33.8688, lon: 151.2093, tz: 10 }
  ];

  const $ = (id) => document.getElementById(id);
  const dateInput = $("date");
  const presetInput = $("preset");
  const latitudeInput = $("latitude");
  const longitudeInput = $("longitude");
  const timezoneInput = $("timezone");
  const resultAlert = $("result-alert");
  const windowsGrid = $("windows-grid");
  const noonStrip = document.querySelector(".noon-strip");
  const skyCard = document.querySelector(".sky-card");
  const stateNote = $("state-note");

  const fieldBindings = [
    [dateInput, $("date-error")],
    [latitudeInput, $("latitude-error")],
    [longitudeInput, $("longitude-error")],
    [timezoneInput, $("timezone-error")]
  ];

  const windowIds = ["blue-am", "golden-am", "golden-pm", "blue-pm"];
  const skyResetIds = ["sky-sunrise", "sky-sunset", "sky-noon", "sky-daylight", "sky-max"];
  const stripResetIds = ["sunrise-time", "solar-noon-time", "sunset-time", "noon-altitude"];

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function localISODate(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function formatOffset(hours) {
    const total = Math.round(hours * 60);
    const sign = total >= 0 ? "+" : "−";
    const absolute = Math.abs(total);
    return `UTC${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
  }

  function formatTime(timestamp, offsetHours) {
    if (timestamp === null) return "—";
    const local = new Date(timestamp + offsetHours * 3600000);
    return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
  }

  function formatRange(start, end, offsetHours) {
    if (start === null || end === null || end <= start) return "—";
    return `${formatTime(start, offsetHours)}–${formatTime(end, offsetHours)}`;
  }

  function formatDuration(milliseconds) {
    if (milliseconds === null) return "—";
    const minutes = Math.round(milliseconds / 60000);
    return `${Math.floor(minutes / 60)} 小时 ${pad(minutes % 60)} 分`;
  }

  function formatAltitude(degrees) {
    if (!Number.isFinite(degrees)) return "—";
    const sign = degrees >= 0 ? "+" : "−";
    return `${sign}${Math.abs(degrees).toFixed(1)}°`;
  }

  function setText(id, text) {
    const element = $(id);
    if (element) element.textContent = text;
  }

  function buildPresets() {
    PRESETS.forEach((place) => {
      const option = document.createElement("option");
      option.value = place.id;
      option.textContent = `${place.city} · ${place.region} · ${formatOffset(place.tz)}`;
      option.dataset.place = place.city;
      presetInput.appendChild(option);
    });
    const custom = document.createElement("option");
    custom.value = "custom";
    custom.textContent = "自定义坐标";
    custom.dataset.place = "自定义坐标";
    presetInput.appendChild(custom);
  }

  function clearFieldErrors() {
    fieldBindings.forEach(([input, error]) => {
      input.removeAttribute("aria-invalid");
      error.hidden = true;
      error.textContent = "";
    });
  }

  function markInvalid(input, error, message) {
    input.setAttribute("aria-invalid", "true");
    error.textContent = message;
    error.hidden = false;
  }

  function showInvalidState() {
    resultAlert.textContent = "请先修正标红的输入，结果暂不生成。";
    resultAlert.hidden = false;
    windowsGrid.classList.add("is-muted");
    noonStrip.classList.add("is-muted");
    windowIds.forEach((id) => setText(id, "—"));
    stripResetIds.forEach((id) => setText(id, "—"));
    skyResetIds.forEach((id) => setText(id, "—"));
    skyCard.classList.add("is-below");
    setText("sky-date", "—");
    $("sky-coords").textContent = "等待有效的日期与坐标";
    $("sky-status").textContent = "太阳日轨";
    $("sky-note").textContent = "修正左侧标红的输入后，这里会重新给出当天的天光窗口。";
    stateNote.textContent = "尚未生成结果：请检查左侧的错误提示。";
    stateNote.classList.remove("is-warning");
  }

  function showValidState(plan) {
    resultAlert.hidden = true;
    resultAlert.textContent = "";
    windowsGrid.classList.remove("is-muted");
    noonStrip.classList.remove("is-muted");

    const tz = plan.utcOffsetHours;
    const dateObj = new Date(`${plan.date}T00:00:00Z`);
    const displayDate = `${dateObj.getUTCFullYear()}.${pad(dateObj.getUTCMonth() + 1)}.${pad(dateObj.getUTCDate())}`;
    setText("sky-date", displayDate);
    const selectedOption = presetInput.options[presetInput.selectedIndex];
    setText("sky-place", selectedOption ? selectedOption.dataset.place || "自定义坐标" : "自定义坐标");
    const latLabel = `${Math.abs(plan.latitude).toFixed(4)}°${plan.latitude >= 0 ? "N" : "S"}`;
    const lonLabel = `${Math.abs(plan.longitude).toFixed(4)}°${plan.longitude >= 0 ? "E" : "W"}`;
    $("sky-coords").textContent = `${latLabel} · ${lonLabel} · ${formatOffset(tz)}`;

    const sunriseText = formatTime(plan.sunrise, tz);
    const sunsetText = formatTime(plan.sunset, tz);
    const noonText = formatTime(plan.solarNoon, tz);
    setText("sky-sunrise", sunriseText);
    setText("sky-sunset", sunsetText);
    setText("sky-noon", noonText);
    setText("sky-max", formatAltitude(plan.maxAltitude));
    setText("sky-daylight", plan.daylightMs !== null
      ? formatDuration(plan.daylightMs)
      : (plan.polarState === "polar-day" ? "24 小时 00 分"
        : (plan.polarState === "polar-night" ? "0 小时 00 分" : "—")));
    setText("sunrise-time", sunriseText);
    setText("sunset-time", sunsetText);
    setText("solar-noon-time", noonText);
    setText("noon-altitude", `太阳中心最高 ${formatAltitude(plan.maxAltitude)}`);

    const blueAm = formatRange(plan.civilDawn, plan.sunrise, tz);
    const goldenAm = formatRange(plan.sunrise, plan.goldenMorningEnd, tz);
    const goldenPm = formatRange(plan.goldenEveningStart, plan.sunset, tz);
    const bluePm = formatRange(plan.sunset, plan.civilDusk, tz);
    setText("blue-am", blueAm);
    setText("golden-am", goldenAm);
    setText("golden-pm", goldenPm);
    setText("blue-pm", bluePm);

    const isPolarDay = plan.polarState === "polar-day";
    const isPolarNight = plan.polarState === "polar-night";
    const windows = [blueAm, goldenAm, goldenPm, bluePm];
    const hasMissingWindow = windows.includes("—");
    const sunBelowHorizon = plan.maxAltitude < SunScale.constants.SUNRISE_ALTITUDE;
    skyCard.classList.toggle("is-below", sunBelowHorizon);

    let note = "";
    let warning = false;
    if (isPolarDay) {
      setText("sky-status", "极昼 · 日不落");
      note = "极昼：太阳全天不落到地平线以下，蓝调与金色窗口不按常规闭环，已留空。";
      warning = true;
      $("sky-note").textContent = "极昼：太阳一整天都在地平线附近或上方，没有常规日落。";
    } else if (isPolarNight) {
      setText("sky-status", "极夜 · 日不出");
      $("sky-note").textContent = "极夜：太阳不会升出地平线，蓝调与金色窗口不成立。";
      if (plan.civilDawn !== null && plan.civilDusk !== null) {
        note = `极夜：太阳不升起。中午前后约 ${formatTime(plan.civilDawn, tz)}–${formatTime(plan.civilDusk, tz)} 仍有民用曙光，但不按蓝调或金色窗口计算。`;
      } else {
        note = "极夜：太阳全天在地平线以下，蓝调与金色窗口不成立。";
      }
      warning = true;
    } else if (hasMissingWindow) {
      setText("sky-status", "太阳日轨");
      note = "部分阈值在当天没有交点（例如太阳未降到 −6° 以下，或日落落在本地下一天的日界之外），未形成的窗口以 — 表示。";
      warning = true;
      $("sky-note").textContent = "当天部分蓝调或金色阈值未出现，或日落已跨过本地下一天的日界；未形成的时间段以 — 表示。";
    } else {
      setText("sky-status", "太阳日轨");
      note = `时刻按 ${formatOffset(tz)} 固定偏移显示，已四舍五入到分钟；当地是否实行夏令时需另调偏移。`;
      $("sky-note").textContent = "蓝调围绕日出与日落；金色时刻从太阳中心 +6° 向白昼一侧展开。";
    }
    stateNote.textContent = note;
    stateNote.classList.toggle("is-warning", warning);
  }

  function validateInputs() {
    clearFieldErrors();
    let valid = true;

    const dateValue = dateInput.value.trim();
    let dateParts = null;
    if (!dateValue) {
      markInvalid(dateInput, $("date-error"), "请选择拍摄日期。");
      valid = false;
    } else {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
      if (match) {
        const probe = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
        if (
          probe.getUTCFullYear() === Number(match[1]) &&
          probe.getUTCMonth() === Number(match[2]) - 1 &&
          probe.getUTCDate() === Number(match[3])
        ) dateParts = dateValue;
      }
      if (!dateParts) {
        markInvalid(dateInput, $("date-error"), "请输入有效的公历日期。");
        valid = false;
      }
    }

    function readNumber(input, error, options) {
      const raw = input.value.trim();
      if (!raw) {
        markInvalid(input, error, options.empty);
        valid = false;
        return null;
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        markInvalid(input, error, options.nan);
        valid = false;
        return null;
      }
      if (value < options.min || value > options.max) {
        markInvalid(input, error, options.range);
        valid = false;
        return null;
      }
      return value;
    }

    const latitude = readNumber(latitudeInput, $("latitude-error"), {
      empty: "请输入纬度。",
      nan: "纬度必须是数字。",
      range: "纬度范围为 −90° 到 90°。",
      min: -90,
      max: 90
    });
    const longitude = readNumber(longitudeInput, $("longitude-error"), {
      empty: "请输入经度。",
      nan: "经度必须是数字。",
      range: "经度范围为 −180° 到 180°。",
      min: -180,
      max: 180
    });
    const timezone = readNumber(timezoneInput, $("timezone-error"), {
      empty: "请输入当地 UTC 偏移。",
      nan: "UTC 偏移必须是数字。",
      range: "UTC 偏移范围为 −12 到 +14 小时。",
      min: -12,
      max: 14
    });

    if (!valid) return null;
    return { date: dateParts, latitude, longitude, utcOffsetHours: timezone };
  }

  function update() {
    const inputs = validateInputs();
    if (!inputs) {
      showInvalidState();
      return;
    }
    try {
      showValidState(SunScale.planDay(inputs));
    } catch (error) {
      clearFieldErrors();
      resultAlert.textContent = "这组输入暂时无法计算，请检查日期、坐标与 UTC 偏移。";
      resultAlert.hidden = false;
      windowsGrid.classList.add("is-muted");
      noonStrip.classList.add("is-muted");
      windowIds.forEach((id) => setText(id, "—"));
      stripResetIds.forEach((id) => setText(id, "—"));
      skyResetIds.forEach((id) => setText(id, "—"));
      stateNote.textContent = "输入超出计算范围，结果未生成。";
      stateNote.classList.add("is-warning");
    }
  }

  function applyPreset(id) {
    const place = PRESETS.find((item) => item.id === id);
    if (!place) return;
    presetInput.value = id;
    latitudeInput.value = String(place.lat);
    longitudeInput.value = String(place.lon);
    timezoneInput.value = String(place.tz);
    update();
  }

  function markAsCustomAndUpdate() {
    presetInput.value = "custom";
    update();
  }

  buildPresets();
  dateInput.value = localISODate(new Date());
  applyPreset("shanghai");

  dateInput.addEventListener("input", update);
  dateInput.addEventListener("change", update);
  $("today-button").addEventListener("click", () => {
    dateInput.value = localISODate(new Date());
    update();
  });
  presetInput.addEventListener("change", () => {
    if (presetInput.value === "custom") {
      update();
      latitudeInput.focus();
      return;
    }
    applyPreset(presetInput.value);
  });
  [latitudeInput, longitudeInput, timezoneInput].forEach((input) => {
    input.addEventListener("input", markAsCustomAndUpdate);
  });
  $("planner-form").addEventListener("submit", (event) => event.preventDefault());
})();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
