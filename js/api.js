const params = new URLSearchParams(window.location.search);

export const apiConfig = {
  baseUrl: (params.get("api") || localStorage.getItem("awlive_api_base") || "").replace(/\/$/, ""),
  viewKey: params.get("key") || localStorage.getItem("awlive_view_key") || "",
  forceDemo: params.get("demo") === "1",
};

export function setViewKey(key) {
  apiConfig.viewKey = (key || "").trim();
  localStorage.setItem("awlive_view_key", apiConfig.viewKey);
}

export function buildExportUrl(hours) {
  const qs = new URLSearchParams({ hours: String(Math.max(hours, 168)) });
  if (apiConfig.viewKey) qs.set("key", apiConfig.viewKey);
  return `${apiConfig.baseUrl}/api/v1/export/jsonl?${qs.toString()}`;
}

export class AuthRequiredError extends Error {
  constructor() {
    super("View key required");
    this.name = "AuthRequiredError";
  }
}

export async function fetchDashboard(hours) {
  if (apiConfig.forceDemo) {
    return { data: buildDemoDashboard(hours), isDemo: true };
  }

  const tzOffset = -new Date().getTimezoneOffset();
  const qs = new URLSearchParams({
    hours: String(hours),
    tz_offset: String(tzOffset),
  });
  if (apiConfig.viewKey) qs.set("key", apiConfig.viewKey);

  const url = `${apiConfig.baseUrl}/api/v1/dashboard?${qs.toString()}`;
  try {
    const res = await fetch(url);
    if (res.status === 401) {
      throw new AuthRequiredError();
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("application/json")) {
      throw new Error("Non-JSON response");
    }
    const data = await res.json();
    return { data, isDemo: false };
  } catch (err) {
    if (err instanceof AuthRequiredError) {
      throw err;
    }
    return { data: buildDemoDashboard(hours), isDemo: true };
  }
}

export function buildDemoDashboard(hours = 24) {
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();

  const hrCount = hours <= 24 ? 72 : hours <= 72 ? 96 : 120;
  const hrStep = (hours * 3600 * 1000) / hrCount;
  const hrSeries = [];

  for (let i = 0; i < hrCount; i++) {
    const tMs = now - (hrCount - 1 - i) * hrStep;
    const h = new Date(tMs).getHours();
    let v = 72 + 7 * Math.sin(i * 0.35) + 4 * Math.cos(i * 0.9);
    if (h >= 0 && h < 7) v = 54 + 4 * Math.sin(i * 0.5);
    if (h === 18 && i > hrCount - 20) v = 131 + 12 * Math.sin(i * 0.8);
    if (i === Math.floor(hrCount * 0.22)) v = 47;
    hrSeries.push({
      t: iso(tMs),
      v: Math.round(Math.max(46, Math.min(148, v)) * 10) / 10,
    });
  }

  const hrVals = hrSeries.map((p) => p.v);
  const advCount = hours <= 24 ? 14 : 24;
  const advStep = (hours * 3600 * 1000) / advCount;

  const mkAdv = (base, amp, seed) =>
    Array.from({ length: advCount }, (_, i) => ({
      t: iso(now - (advCount - 1 - i) * advStep),
      v: Math.round((base + amp * Math.sin(i * 0.65 + seed) + amp * 0.25 * Math.cos(i * 1.4)) * 100) / 100,
    }));

  const spo2Series = mkAdv(98.2, 1.0, 1);
  const hrvSeries = mkAdv(54, 14, 2);
  const respSeries = mkAdv(14.8, 1.4, 3);
  const tempSeries = mkAdv(36.4, 0.22, 4);
  const rhrSeries = mkAdv(57.5, 2.2, 5);

  const sleepPlan = [
    ["core", 45], ["deep", 55], ["core", 40], ["rem", 35],
    ["awake", 8], ["core", 60], ["deep", 40], ["core", 45],
    ["rem", 50], ["awake", 6], ["core", 42], ["rem", 34],
  ];
  let sleepCursor = now - 12 * 3600 * 1000;
  const latestSegments = sleepPlan.map(([stage, dur]) => {
    const startAt = iso(sleepCursor);
    sleepCursor += dur * 60 * 1000;
    return { start_at: startAt, end_at: iso(sleepCursor), duration_min: dur, stage };
  });

  const daily = [
    { date: "2026-12-21", steps: 7820, active_energy: 390, exercise_minutes: 30 },
    { date: "2026-12-22", steps: 10540, active_energy: 540, exercise_minutes: 48 },
    { date: "2026-12-23", steps: 6420, active_energy: 315, exercise_minutes: 22 },
    { date: "2026-12-24", steps: 8910, active_energy: 460, exercise_minutes: 36 },
    { date: "2026-12-25", steps: 11230, active_energy: 610, exercise_minutes: 55 },
    { date: "2026-12-26", steps: 8340, active_energy: 445, exercise_minutes: 35 },
    { date: "2026-12-27", steps: 9420, active_energy: 486, exercise_minutes: 42 },
  ];

  return {
    server_time: iso(now),
    window_hours: hours,
    status: "live",
    last_sync_at: iso(now - 2 * 60 * 1000),
    total_samples: 636,
    latest: {
      heart_rate: { value: hrVals[hrVals.length - 1], unit: "bpm", start_at: hrSeries[hrSeries.length - 1].t },
      resting_heart_rate: { value: 57, unit: "bpm", start_at: rhrSeries[rhrSeries.length - 1].t },
      spo2: { value: spo2Series[spo2Series.length - 1].v, unit: "%", start_at: spo2Series[spo2Series.length - 1].t },
      hrv_sdnn: { value: hrvSeries[hrvSeries.length - 1].v, unit: "ms", start_at: hrvSeries[hrvSeries.length - 1].t },
      respiratory_rate: { value: respSeries[respSeries.length - 1].v, unit: "brpm", start_at: respSeries[respSeries.length - 1].t },
      wrist_temperature: { value: tempSeries[tempSeries.length - 1].v, unit: "degC", start_at: tempSeries[tempSeries.length - 1].t },
    },
    today: { steps: 9420, active_energy: 486, exercise_minutes: 42 },
    heart_rate: {
      series: hrSeries,
      stats: {
        count: hrVals.length,
        min: Math.min(...hrVals),
        max: Math.max(...hrVals),
        avg: Math.round((hrVals.reduce((a, b) => a + b, 0) / hrVals.length) * 10) / 10,
        high_alerts: hrSeries.filter((p) => p.v >= 120).slice(-3),
        low_alerts: hrSeries.filter((p) => p.v <= 48).slice(-3),
      },
    },
    sleep: {
      latest_summary: { deep: 95, core: 232, rem: 119, awake: 14, asleep: 0, total_asleep_min: 446 },
      latest_segments: latestSegments,
      all_segments: latestSegments,
    },
    activity: {
      daily,
      workouts: [
        { activity: "户外跑步", start_at: iso(now - 5 * 3600 * 1000), duration_min: 38, energy_kcal: 392 },
        { activity: "力量训练", start_at: iso(now - 28 * 3600 * 1000), duration_min: 45, energy_kcal: 285 },
        { activity: "室内骑行", start_at: iso(now - 52 * 3600 * 1000), duration_min: 32, energy_kcal: 310 },
      ],
    },
    advanced: {
      spo2: spo2Series,
      hrv_sdnn: hrvSeries,
      respiratory_rate: respSeries,
      wrist_temperature: tempSeries,
      resting_heart_rate: rhrSeries,
    },
    sync_logs: [
      { received_at: iso(now - 2 * 60 * 1000), client_agent: "VitalPulse-iOS/1.0 (bg-heart_rate)", accepted_count: 14, rejected_count: 0, bytes_received: 2450 },
      { received_at: iso(now - 18 * 60 * 1000), client_agent: "VitalPulse-iOS/1.0 (bg-spo2)", accepted_count: 9, rejected_count: 0, bytes_received: 1620 },
      { received_at: iso(now - 45 * 60 * 1000), client_agent: "VitalPulse-iOS/1.0 (bg-workout)", accepted_count: 62, rejected_count: 0, bytes_received: 11050 },
    ],
  };
}
