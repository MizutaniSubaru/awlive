export const ADV_CONFIG = {
  hrv_sdnn: { label: "HRV (ms)", color: "#c084fc", unit: "ms" },
  spo2: { label: "血氧 SpO2 (%)", color: "#22d3ee", unit: "%" },
  respiratory_rate: { label: "呼吸频率 (次/分)", color: "#34d399", unit: "次/分" },
  wrist_temperature: { label: "睡眠腕温 (°C)", color: "#fb923c", unit: "°C" },
  resting_heart_rate: { label: "静息心率 (bpm)", color: "#fb7185", unit: "bpm" },
};

let hrChart = null;
let advChart = null;
let activityChart = null;

export function fmtTimeShort(iso, windowHours) {
  if (!iso) return "--";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  if (windowHours <= 24) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDuration(min) {
  if (!min || min <= 0) return "0m";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function renderHeartRateChart(hrData, windowHours) {
  const series = hrData.series || [];
  const stats = hrData.stats || {};
  document.getElementById("hrCountPill").textContent = `${stats.count || 0} 条采样`;
  document.getElementById("hrRangeStats").textContent =
    `最低 ${stats.min ?? "--"} / 平均 ${stats.avg ?? "--"} / 最高 ${stats.max ?? "--"} bpm`;

  const labels = series.map((p) => fmtTimeShort(p.t, windowHours));
  const values = series.map((p) => p.v);
  const pointColors = values.map((v) =>
    v >= 120 ? "#fb7185" : v <= 48 ? "#22d3ee" : "rgba(251,113,133,0.4)"
  );
  const pointRadii = values.map((v) =>
    v >= 120 || v <= 48 ? 4.5 : series.length > 120 ? 0 : 2
  );

  if (hrChart) hrChart.destroy();
  const canvas = document.getElementById("hrChart");
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 280);
  grad.addColorStop(0, "rgba(251, 113, 133, 0.32)");
  grad.addColorStop(1, "rgba(251, 113, 133, 0.0)");

  hrChart = new window.Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "心率 (bpm)",
          data: values,
          borderColor: "#fb7185",
          backgroundColor: grad,
          borderWidth: 2,
          fill: true,
          tension: 0.28,
          pointBackgroundColor: pointColors,
          pointRadius: pointRadii,
          pointHoverRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          ticks: { color: "#8b9bb4", maxTicksLimit: 10 },
          grid: { color: "rgba(148,163,184,0.06)" },
        },
        y: {
          suggestedMin: 45,
          suggestedMax: 130,
          ticks: { color: "#8b9bb4" },
          grid: { color: "rgba(148,163,184,0.08)" },
        },
      },
    },
  });

  const alertsEl = document.getElementById("hrAlerts");
  const highs = (stats.high_alerts || []).slice(-3);
  const lows = (stats.low_alerts || []).slice(-3);
  if (!highs.length && !lows.length) {
    alertsEl.innerHTML = `<span class="pill green">✓ 窗口期内无明显心率异常波动（48–120 bpm 区间内）</span>`;
  } else {
    alertsEl.innerHTML = [
      ...highs.map((a) => `<span class="pill red">▲ 高心率 ${a.v} bpm · ${fmtTimeShort(a.t, windowHours)}</span>`),
      ...lows.map((a) => `<span class="pill blue">▼ 低心率 ${a.v} bpm · ${fmtTimeShort(a.t, windowHours)}</span>`),
    ].join("");
  }
}

export function renderSleepHypnogram(sleepData, windowHours) {
  const segs = sleepData.latest_segments || [];
  const sum = sleepData.latest_summary || {};
  document.getElementById("slDeep").textContent = fmtDuration(sum.deep);
  document.getElementById("slCore").textContent = fmtDuration(sum.core);
  document.getElementById("slRem").textContent = fmtDuration(sum.rem);
  document.getElementById("slAwake").textContent = fmtDuration(sum.awake);

  const box = document.getElementById("sleepHypnogram");
  if (!segs.length) {
    document.getElementById("sleepWindowLabel").textContent = "--";
    box.innerHTML = `<div class="empty-state">暂无睡眠分期数据</div>`;
    return;
  }

  const startMs = new Date(segs[0].start_at).getTime();
  const endMs = new Date(segs[segs.length - 1].end_at).getTime();
  const spanMs = Math.max(1, endMs - startMs);
  document.getElementById("sleepWindowLabel").textContent =
    `${fmtTimeShort(segs[0].start_at, windowHours)} → ${fmtTimeShort(segs[segs.length - 1].end_at, windowHours)}`;

  const rowMap = {
    awake: { y: 12, color: "#fb923c", label: "清醒" },
    rem: { y: 40, color: "#22d3ee", label: "REM" },
    core: { y: 68, color: "#3b82f6", label: "核心" },
    asleep: { y: 68, color: "#3b82f6", label: "睡眠" },
    deep: { y: 96, color: "#6366f1", label: "深睡" },
  };

  const rects = segs
    .map((s) => {
      const sMs = new Date(s.start_at).getTime();
      const eMs = new Date(s.end_at).getTime();
      const x = ((sMs - startMs) / spanMs) * 100;
      const w = Math.max(0.8, ((eMs - sMs) / spanMs) * 100);
      const cfg = rowMap[s.stage] || rowMap.core;
      return `<rect x="${x.toFixed(2)}%" y="${cfg.y}" width="${w.toFixed(2)}%" height="20" rx="4" fill="${cfg.color}" opacity="0.92">
        <title>${cfg.label}: ${fmtTimeShort(s.start_at, windowHours)} - ${fmtTimeShort(s.end_at, windowHours)} (${s.duration_min} 分钟)</title>
      </rect>`;
    })
    .join("");

  box.innerHTML = `
    <svg viewBox="0 0 100 124" preserveAspectRatio="none" style="width:100%; height:100%; display:block;">
      <line x1="0" y1="34" x2="100" y2="34" stroke="rgba(148,163,184,0.12)" stroke-width="0.4" />
      <line x1="0" y1="62" x2="100" y2="62" stroke="rgba(148,163,184,0.12)" stroke-width="0.4" />
      <line x1="0" y1="90" x2="100" y2="90" stroke="rgba(148,163,184,0.12)" stroke-width="0.4" />
      ${rects}
    </svg>
  `;
}

export function renderAdvancedChart(advanced, metricKey, windowHours) {
  const cfg = ADV_CONFIG[metricKey];
  const series = (advanced && advanced[metricKey]) || [];
  if (advChart) advChart.destroy();
  const ctx = document.getElementById("advChart").getContext("2d");

  advChart = new window.Chart(ctx, {
    type: "line",
    data: {
      labels: series.map((p) => fmtTimeShort(p.t, windowHours)),
      datasets: [
        {
          label: cfg.label,
          data: series.map((p) => p.v),
          borderColor: cfg.color,
          backgroundColor: `${cfg.color}22`,
          borderWidth: 2,
          fill: true,
          tension: 0.3,
          pointRadius: series.length > 60 ? 1.5 : 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          ticks: { color: "#8b9bb4", maxTicksLimit: 8 },
          grid: { color: "rgba(148,163,184,0.06)" },
        },
        y: {
          ticks: { color: "#8b9bb4" },
          grid: { color: "rgba(148,163,184,0.08)" },
        },
      },
    },
  });
}

export function renderActivityChart(days) {
  const recent = (days || []).slice(-10);
  if (activityChart) activityChart.destroy();
  const ctx = document.getElementById("activityChart").getContext("2d");

  activityChart = new window.Chart(ctx, {
    type: "bar",
    data: {
      labels: recent.map((d) => d.date.slice(5)),
      datasets: [
        {
          label: "步数",
          data: recent.map((d) => d.steps),
          backgroundColor: "rgba(251, 191, 36, 0.72)",
          borderRadius: 6,
          yAxisID: "y",
        },
        {
          label: "活动热量 (kcal)",
          data: recent.map((d) => d.active_energy),
          type: "line",
          borderColor: "#34d399",
          backgroundColor: "#34d399",
          borderWidth: 2,
          tension: 0.3,
          yAxisID: "y1",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#8b9bb4", boxWidth: 10 } } },
      scales: {
        x: { ticks: { color: "#8b9bb4" }, grid: { display: false } },
        y: {
          position: "left",
          ticks: { color: "#8b9bb4" },
          grid: { color: "rgba(148,163,184,0.08)" },
        },
        y1: {
          position: "right",
          ticks: { color: "#34d399" },
          grid: { drawOnChartArea: false },
        },
      },
    },
  });
}
