import { AuthRequiredError, buildExportUrl, fetchDashboard, setViewKey } from "./api.js";
import {
  fmtDuration,
  fmtTimeShort,
  renderActivityChart,
  renderAdvancedChart,
  renderHeartRateChart,
  renderSleepHypnogram,
} from "./charts.js";

const state = {
  hours: 24,
  advMetric: "hrv_sdnn",
  data: null,
  isDemo: false,
};

function fmtRelative(iso) {
  if (!iso) return "从未同步";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  return `${Math.floor(diffHr / 24)} 天前`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderWorkouts(workouts) {
  const el = document.getElementById("workoutTableWrap");
  if (!workouts.length) {
    el.innerHTML = `<div class="empty-state">暂无运动记录</div>`;
    return;
  }
  el.innerHTML = `
    <table>
      <thead><tr><th>运动类型</th><th>开始时间</th><th>时长</th><th>消耗</th></tr></thead>
      <tbody>
        ${workouts
          .map(
            (w) => `
          <tr>
            <td><strong>${escapeHtml(w.activity)}</strong></td>
            <td class="mono">${fmtTimeShort(w.start_at, state.hours)}</td>
            <td>${w.duration_min} min</td>
            <td>${w.energy_kcal ? Math.round(w.energy_kcal) + " kcal" : "--"}</td>
          </tr>
        `
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function renderSyncLogs(logs) {
  const el = document.getElementById("syncTableWrap");
  if (!logs.length) {
    el.innerHTML = `<div class="empty-state">等待手机上传第一个 .jsonl 文件...</div>`;
    return;
  }
  el.innerHTML = `
    <table>
      <thead><tr><th>接收时间</th><th>来源客户端</th><th>入库 / 忽略</th><th>大小</th></tr></thead>
      <tbody>
        ${logs
          .slice(0, 8)
          .map(
            (l) => `
          <tr>
            <td class="mono">${fmtRelative(l.received_at)}</td>
            <td>${escapeHtml(l.client_agent)}</td>
            <td><span class="text-green">${l.accepted_count}</span> / ${l.rejected_count}</td>
            <td class="mono">${(l.bytes_received / 1024).toFixed(1)} KB</td>
          </tr>
        `
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function renderAll(data, isDemo) {
  const dot = document.getElementById("statusDot");
  dot.className = `pulse-dot ${data.status || "offline"}`;
  const statusText =
    data.status === "live" ? "实时在线" : data.status === "recent" ? "近期活跃" : "等待同步";

  const modeBadge = document.getElementById("modeBadge");
  if (isDemo) {
    modeBadge.style.display = "inline-block";
    modeBadge.className = "pill amber";
    modeBadge.textContent = "演示模式（未连接后端）";
  } else {
    modeBadge.style.display = "none";
  }

  document.getElementById("syncMeta").textContent =
    `${statusText} · 上次同步 ${fmtRelative(data.last_sync_at)} · 累计入库 ${(data.total_samples || 0).toLocaleString()} 条样本`;

  const latest = data.latest || {};
  const hr = latest.heart_rate;
  const rhr = latest.resting_heart_rate;
  const stats = (data.heart_rate && data.heart_rate.stats) || {};
  document.getElementById("kpiHr").textContent = hr ? Math.round(hr.value) : "--";
  document.getElementById("hrUpdated").textContent = hr ? fmtRelative(hr.start_at) : "--";
  document.getElementById("kpiHrSub").textContent =
    `静息 ${rhr ? Math.round(rhr.value) : "--"} bpm · 区间 ${stats.min ?? "--"}–${stats.max ?? "--"}`;

  const spo2 = latest.spo2;
  document.getElementById("kpiSpo2").textContent = spo2 ? Number(spo2.value).toFixed(1) : "--";
  document.getElementById("spo2Updated").textContent = spo2 ? fmtRelative(spo2.start_at) : "--";

  const hrv = latest.hrv_sdnn;
  document.getElementById("kpiHrv").textContent = hrv ? Math.round(hrv.value) : "--";
  document.getElementById("hrvUpdated").textContent = hrv ? fmtRelative(hrv.start_at) : "--";

  const resp = latest.respiratory_rate;
  const temp = latest.wrist_temperature;
  document.getElementById("kpiResp").textContent = resp ? Number(resp.value).toFixed(1) : "--";
  document.getElementById("respUpdated").textContent = resp ? fmtRelative(resp.start_at) : "--";
  document.getElementById("kpiTempSub").textContent =
    `睡眠腕温 ${temp ? Number(temp.value).toFixed(2) : "--"} °C`;

  const sl = (data.sleep && data.sleep.latest_summary) || {};
  document.getElementById("kpiSleep").textContent = sl.total_asleep_min ? fmtDuration(sl.total_asleep_min) : "--";
  document.getElementById("kpiSleepSub").textContent =
    `深睡 ${fmtDuration(sl.deep)} · REM ${fmtDuration(sl.rem)}`;
  document.getElementById("sleepBadge").textContent = sl.total_asleep_min ? "最近一晚" : "--";

  const today = data.today || {};
  document.getElementById("kpiSteps").textContent = (today.steps || 0).toLocaleString();
  document.getElementById("kpiActivitySub").textContent =
    `活动热量 ${Math.round(today.active_energy || 0)} kcal · 锻炼 ${Math.round(today.exercise_minutes || 0)} min`;

  renderHeartRateChart(data.heart_rate || {}, state.hours);
  renderSleepHypnogram(data.sleep || {}, state.hours);
  renderAdvancedChart(data.advanced || {}, state.advMetric, state.hours);
  renderActivityChart((data.activity && data.activity.daily) || []);
  renderWorkouts((data.activity && data.activity.workouts) || []);
  renderSyncLogs(data.sync_logs || []);
}

async function loadDashboard() {
  try {
    const { data, isDemo } = await fetchDashboard(state.hours);
    state.data = data;
    state.isDemo = isDemo;
    renderAll(data, isDemo);
  } catch (err) {
    if (err instanceof AuthRequiredError) {
      document.getElementById("authModal").style.display = "flex";
      return;
    }
    document.getElementById("syncMeta").textContent = `加载失败：${err.message}`;
  }
}

function bindEvents() {
  document.getElementById("rangeGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-hours]");
    if (!btn) return;
    state.hours = Number(btn.dataset.hours);
    document.querySelectorAll("#rangeGroup button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    loadDashboard();
  });

  document.getElementById("advMetricGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-metric]");
    if (!btn) return;
    state.advMetric = btn.dataset.metric;
    document.querySelectorAll("#advMetricGroup button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    if (state.data) {
      renderAdvancedChart(state.data.advanced || {}, state.advMetric, state.hours);
    }
  });

  document.getElementById("refreshBtn").addEventListener("click", loadDashboard);

  document.getElementById("exportBtn").addEventListener("click", () => {
    if (state.isDemo) {
      window.alert("当前为纯静态演示模式，配置真实后端 ?api=... 后即可导出 JSONL 数据。");
      return;
    }
    window.open(buildExportUrl(state.hours), "_blank");
  });

  document.getElementById("submitViewKeyBtn").addEventListener("click", () => {
    setViewKey(document.getElementById("viewKeyInput").value);
    document.getElementById("authModal").style.display = "none";
    loadDashboard();
  });
}

bindEvents();
loadDashboard();
setInterval(loadDashboard, 30000);
