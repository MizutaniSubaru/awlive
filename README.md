# awlive

**awlive** 是一个面向 Apple Watch / HealthKit 体征数据的实时监测前端看板。

## 功能特性
* **核心生命体征卡片**：最新心率、静息心率、血氧 SpO2、HRV 心率变异性、呼吸频率、睡眠腕温、最近睡眠与今日活动累计。
* **多维可视化图表**：
  * 心率动态曲线 + 高低心率异常波动标记（≥120 bpm / ≤48 bpm）
  * 睡眠分期时间轴（Hypnogram：深睡 / 核心 / REM / 清醒）
  * 进阶体征趋势切换（HRV / 血氧 / 呼吸 / 腕温 / 静息心率）
  * 每日活动双轴图（步数柱状图 + 活动热量折线）
* **运动记录与后台同步日志**：追踪最近运动和每次 `.jsonl` 后台同步详情。
* **灵活接入后端或演示模式**：
  * 默认请求同源 `/api/v1/dashboard`；
  * 支持通过 URL 参数 `?api=https://your-api-host` 指定独立后端地址；
  * 支持可选隐私口令保护（`?key=your-view-key` 或弹窗输入）；
  * 未连接后端时自动切换为内置 72 小时演示数据，开箱即可预览（适合直接托管在 GitHub Pages / Cloudflare Pages）。

## 目录结构
```text
awlive/
├── index.html          # 看板主页面结构
├── styles/
│   └── dashboard.css   # 暗黑体征监护主题与响应式布局
└── js/
    ├── api.js          # 遥测接口客户端、鉴权与演示数据降级
    ├── charts.js       # Chart.js 与 SVG 睡眠分期图表渲染
    └── app.js          # 状态管理、KPI 渲染、自动刷新与导出控制
```

## 快速预览
直接用任意静态文件服务器打开根目录即可：

```bash
python3 -m http.server 8080
# 打开 http://127.0.0.1:8080/
```

如需连接真实后端：
```text
http://127.0.0.1:8080/?api=http://127.0.0.1:8000&key=你的查看口令
```
