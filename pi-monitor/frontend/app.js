const REFRESH_INTERVAL_MS = 5000;
const FETCH_TIMEOUT_MS = 4500;
const THEME_STORAGE_KEY = "pi-monitor-theme";
const THRESHOLDS_STORAGE_KEY = "pi-monitor-thresholds";
const MAX_LOCAL_HISTORY = 120;

const DEFAULT_THRESHOLDS = {
  cpuWarn: 60,
  cpuCrit: 80,
  tempWarn: 60,
  tempCrit: 75,
};

const TONE_CLASSES = ["tone-good", "tone-warn", "tone-crit", "tone-muted"];

const elements = {
  connectionBanner: document.getElementById("connection-banner"),
  liveClock: document.getElementById("live-clock"),
  uptimeValue: document.getElementById("uptime-value"),
  adminAuthBtn: document.getElementById("admin-auth-btn"),
  themeToggle: document.getElementById("theme-toggle"),
  cpuValue: document.getElementById("cpu-value"),
  cpuBar: document.getElementById("cpu-bar"),
  ramPercent: document.getElementById("ram-percent"),
  ramDetail: document.getElementById("ram-detail"),
  ramBar: document.getElementById("ram-bar"),
  diskPercent: document.getElementById("disk-percent"),
  diskDetail: document.getElementById("disk-detail"),
  diskBar: document.getElementById("disk-bar"),
  tempValue: document.getElementById("temp-value"),
  tempStatus: document.getElementById("temp-status"),
  tempBar: document.getElementById("temp-bar"),
  batteryValue: document.getElementById("battery-value"),
  batteryStatus: document.getElementById("battery-status"),
  batteryDetail: document.getElementById("battery-detail"),
  batteryBar: document.getElementById("battery-bar"),
  netUp: document.getElementById("net-up"),
  netDown: document.getElementById("net-down"),
  mcStatusDot: document.getElementById("mc-status-dot"),
  mcName: document.getElementById("mc-name"),
  mcVersion: document.getElementById("mc-version"),
  mcStatusText: document.getElementById("mc-status-text"),
  mcPing: document.getElementById("mc-ping"),
  btnMcPing: document.getElementById("btn-mc-ping"),
  mcTps: document.getElementById("mc-tps"),
  mcPlayerCount: document.getElementById("mc-player-count"),
  mcPlayers: document.getElementById("mc-players"),
  historyChart: document.getElementById("history-chart"),
  historySummary: document.getElementById("history-summary"),
  historyFilterBtns: Array.from(document.querySelectorAll(".filter-btn")),
  btnRestart: document.getElementById("btn-restart"),
  btnReboot: document.getElementById("btn-reboot"),
  thresholdForm: document.getElementById("threshold-form"),
  inputCpuWarn: document.getElementById("input-cpu-warn"),
  inputCpuCrit: document.getElementById("input-cpu-crit"),
  inputTempWarn: document.getElementById("input-temp-warn"),
  inputTempCrit: document.getElementById("input-temp-crit"),
  btnResetThresholds: document.getElementById("btn-reset-thresholds"),
  configFeedback: document.getElementById("config-feedback"),
  eventsCount: document.getElementById("events-count"),
  eventsList: document.getElementById("events-list"),
  btnExportEvents: document.getElementById("btn-export-events"),
  btnClearEvents: document.getElementById("btn-clear-events"),
  lastUpdated: document.getElementById("last-updated"),
  statusError: document.getElementById("status-error"),
  authDialog: document.getElementById("auth-dialog"),
  authForm: document.getElementById("auth-form"),
  adminPasscode: document.getElementById("admin-passcode"),
  authError: document.getElementById("auth-error"),
  authCancel: document.getElementById("auth-cancel"),
  confirmDialog: document.getElementById("confirm-dialog"),
  confirmTitle: document.getElementById("confirm-title"),
  confirmMessage: document.getElementById("confirm-message"),
  confirmCancel: document.getElementById("confirm-cancel"),
  confirmAccept: document.getElementById("confirm-accept"),
  // Minecraft server control panel inputs / buttons
  inputServerCommand: document.getElementById("input-server-command"),
  btnServerCommand: document.getElementById("btn-server-command"),
  inputServerSay: document.getElementById("input-server-say"),
  btnServerSay: document.getElementById("btn-server-say"),
  inputServerOp: document.getElementById("input-server-op"),
  btnServerOp: document.getElementById("btn-server-op"),
  inputServerDeop: document.getElementById("input-server-deop"),
  btnServerDeop: document.getElementById("btn-server-deop"),
  inputWlAdd: document.getElementById("input-wl-add"),
  btnWlAdd: document.getElementById("btn-wl-add"),
  inputWlRemove: document.getElementById("input-wl-remove"),
  btnWlRemove: document.getElementById("btn-wl-remove"),
  btnWlList: document.getElementById("btn-wl-list"),
  inputKickPlayer: document.getElementById("input-kick-player"),
  inputKickReason: document.getElementById("input-kick-reason"),
  btnKick: document.getElementById("btn-kick"),
  inputBanPlayer: document.getElementById("input-ban-player"),
  inputBanReason: document.getElementById("input-ban-reason"),
  btnBan: document.getElementById("btn-ban"),
  inputPardon: document.getElementById("input-pardon"),
  btnPardon: document.getElementById("btn-pardon"),
  btnSaveAll: document.getElementById("btn-save-all"),
  btnStopServer: document.getElementById("btn-stop-server"),
};

// Admin session token is held strictly in JS memory (never persisted to storage).
let adminSessionToken = null;
let pendingActionAfterAuth = null;
let pendingAction = null;
let pendingControl = null;
let statsInFlight = false;
let thresholds = { ...DEFAULT_THRESHOLDS };
let lastSystemStats = null;
let historyPoints = [];
let activeSeries = "all";
const MAX_EVENTS = 50;
let eventLog = [];
const dismissedEventIds = new Set();
const alertState = {
  cpuCrit: false,
  tempCrit: false,
  connLost: false,
};

function setTone(element, toneClass) {
  if (!element) {
    return;
  }
  element.classList.remove(...TONE_CLASSES);
  element.classList.add(toneClass);
}

function getPercentTone(percent, warn = 60, crit = 80) {
  if (typeof percent !== "number" || Number.isNaN(percent)) {
    return "tone-muted";
  }
  if (percent < warn) {
    return "tone-good";
  }
  if (percent <= crit) {
    return "tone-warn";
  }
  return "tone-crit";
}

function getTempTone(tempC, warn = thresholds.tempWarn, crit = thresholds.tempCrit) {
  if (typeof tempC !== "number" || Number.isNaN(tempC)) {
    return "tone-muted";
  }
  if (tempC < warn) {
    return "tone-good";
  }
  if (tempC <= crit) {
    return "tone-warn";
  }
  return "tone-crit";
}

function getTempLabel(tempC, warn = thresholds.tempWarn, crit = thresholds.tempCrit) {
  if (typeof tempC !== "number" || Number.isNaN(tempC)) {
    return "Sensor unavailable";
  }
  if (tempC < warn) {
    return "Normal";
  }
  if (tempC <= crit) {
    return "Warm";
  }
  return "Hot";
}

function getBatteryTone(battery) {
  if (!battery || typeof battery !== "object") {
    return "tone-muted";
  }
  if (battery.undervoltage === true) {
    return "tone-crit";
  }
  if (!battery.available) {
    return battery.plugged_in === true ? "tone-good" : "tone-muted";
  }
  const pct = battery.percent;
  if (typeof pct !== "number" || Number.isNaN(pct)) {
    return "tone-muted";
  }
  if (pct >= 50) {
    return "tone-good";
  }
  if (pct >= 20) {
    return "tone-warn";
  }
  return "tone-crit";
}

function formatBatteryRuntime(seconds) {
  if (typeof seconds !== "number" || Number.isNaN(seconds) || seconds <= 0) {
    return "";
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `~${hours}h ${mins}m left`;
  }
  return `~${Math.max(1, mins)}m left`;
}

function getTpsTone(tps) {
  if (typeof tps !== "number" || Number.isNaN(tps)) {
    return "tone-muted";
  }
  if (tps >= 18) {
    return "tone-good";
  }
  if (tps >= 15) {
    return "tone-warn";
  }
  return "tone-crit";
}

function getPingTone(pingMs) {
  if (typeof pingMs !== "number" || Number.isNaN(pingMs)) {
    return "tone-muted";
  }
  if (pingMs < 20) {
    return "tone-good";
  }
  if (pingMs <= 80) {
    return "tone-warn";
  }
  return "tone-crit";
}

function formatTimeHMS(date) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function formatUptime(totalSeconds) {
  if (typeof totalSeconds !== "number" || Number.isNaN(totalSeconds) || totalSeconds < 0) {
    return "--";
  }
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m ${seconds}s`;
}

function clampPercent(value) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

function updateClock() {
  elements.liveClock.textContent = formatTimeHMS(new Date());
}

function updateAdminButton() {
  if (!elements.adminAuthBtn) {
    return;
  }
  const unlocked = Boolean(adminSessionToken);
  elements.adminAuthBtn.textContent = unlocked ? "Lock" : "Unlock";
  elements.adminAuthBtn.classList.toggle("is-unlocked", unlocked);
  elements.adminAuthBtn.setAttribute(
    "aria-label",
    unlocked ? "Lock admin controls" : "Unlock admin controls"
  );
}

function renderSystemStats(system) {
  if (!system) {
    return;
  }
  lastSystemStats = system;

  elements.uptimeValue.textContent = formatUptime(system.uptime_seconds);

  const cpu = system.cpu_percent;
  const cpuTone = getPercentTone(cpu, thresholds.cpuWarn, thresholds.cpuCrit);
  elements.cpuValue.textContent = typeof cpu === "number" ? `${cpu.toFixed(1)}%` : "--%";
  setTone(elements.cpuValue, cpuTone);
  setTone(elements.cpuBar, cpuTone);
  elements.cpuBar.style.width = `${clampPercent(cpu)}%`;

  const ram = system.ram || {};
  const ramTone = getPercentTone(ram.percent);
  elements.ramPercent.textContent =
    typeof ram.percent === "number" ? `${ram.percent.toFixed(1)}%` : "--%";
  elements.ramDetail.textContent =
    typeof ram.used_gb === "number" && typeof ram.total_gb === "number"
      ? `${ram.used_gb.toFixed(2)} / ${ram.total_gb.toFixed(2)} GB`
      : "-- / -- GB";
  setTone(elements.ramPercent, ramTone);
  setTone(elements.ramBar, ramTone);
  elements.ramBar.style.width = `${clampPercent(ram.percent)}%`;

  const disk = system.disk || {};
  const diskTone = getPercentTone(disk.percent);
  elements.diskPercent.textContent =
    typeof disk.percent === "number" ? `${disk.percent.toFixed(1)}%` : "--%";
  elements.diskDetail.textContent =
    typeof disk.used_gb === "number" && typeof disk.total_gb === "number"
      ? `${disk.used_gb.toFixed(1)} / ${disk.total_gb.toFixed(1)} GB`
      : "-- / -- GB";
  setTone(elements.diskPercent, diskTone);
  setTone(elements.diskBar, diskTone);
  elements.diskBar.style.width = `${clampPercent(disk.percent)}%`;

  const temp = system.cpu_temp_c;
  const tempTone = getTempTone(temp, thresholds.tempWarn, thresholds.tempCrit);
  elements.tempValue.textContent = typeof temp === "number" ? `${temp.toFixed(1)}°C` : "--°C";
  elements.tempStatus.textContent = getTempLabel(temp, thresholds.tempWarn, thresholds.tempCrit);
  setTone(elements.tempValue, tempTone);
  setTone(elements.tempBar, tempTone);
  elements.tempBar.style.width =
    typeof temp === "number" ? `${clampPercent((temp / 95) * 100)}%` : "0%";

  renderBatteryStats(system.battery);

  const net = system.network || {};
  elements.netUp.textContent =
    typeof net.upload_mb_s === "number" ? `${net.upload_mb_s.toFixed(2)} MB/s` : "-- MB/s";
  elements.netDown.textContent =
    typeof net.download_mb_s === "number" ? `${net.download_mb_s.toFixed(2)} MB/s` : "-- MB/s";
}

function renderBatteryStats(battery) {
  if (!elements.batteryValue || !elements.batteryStatus || !elements.batteryDetail || !elements.batteryBar) {
    return;
  }

  if (!battery || typeof battery !== "object") {
    elements.batteryValue.textContent = "--%";
    elements.batteryStatus.textContent = "Unavailable";
    elements.batteryDetail.textContent = "Power telemetry unavailable";
    setTone(elements.batteryValue, "tone-muted");
    setTone(elements.batteryStatus, "tone-muted");
    setTone(elements.batteryBar, "tone-muted");
    elements.batteryBar.style.width = "0%";
    return;
  }

  const tone = getBatteryTone(battery);
  const statusText = battery.undervoltage === true ? "Undervoltage" : battery.status || "Unknown";
  elements.batteryStatus.textContent = statusText;
  setTone(elements.batteryStatus, tone);
  setTone(elements.batteryValue, tone);
  setTone(elements.batteryBar, tone);

  if (battery.available && typeof battery.percent === "number") {
    elements.batteryValue.textContent = `${battery.percent.toFixed(1)}%`;
    elements.batteryBar.style.width = `${clampPercent(battery.percent)}%`;

    const parts = [`Health: ${battery.health || "Good"}`];
    if (typeof battery.voltage_v === "number") {
      parts.push(`${battery.voltage_v.toFixed(2)} V`);
    }
    const runtime = formatBatteryRuntime(battery.secs_left);
    if (runtime) {
      parts.push(runtime);
    } else if (battery.plugged_in === true) {
      parts.push("AC connected");
    }
    if (battery.undervoltage === true) {
      parts.push("Undervoltage detected");
    }
    elements.batteryDetail.textContent = parts.join(" · ");
  } else {
    elements.batteryValue.textContent = battery.plugged_in === true ? "AC" : "--";
    elements.batteryBar.style.width = battery.plugged_in === true ? "100%" : "0%";
    if (battery.undervoltage === true) {
      elements.batteryDetail.textContent = "Undervoltage detected via Raspberry Pi PMIC";
    } else if (battery.plugged_in === true) {
      elements.batteryDetail.textContent = "Running on AC power (no UPS battery attached)";
    } else {
      elements.batteryDetail.textContent = "No UPS or sysfs battery detected";
    }
  }
}

function renderMinecraftStats(mc) {
  const data = mc || { online: false };
  const isOnline = Boolean(data.online);

  elements.mcName.textContent = data.world_name || "Minecraft Server";
  elements.mcVersion.textContent = data.version ? `v${data.version}` : "Version unknown";

  elements.mcStatusDot.classList.toggle("status-online", isOnline);
  elements.mcStatusDot.classList.toggle("status-offline", !isOnline);

  if (isOnline) {
    elements.mcStatusText.textContent = "Online";
    setTone(elements.mcStatusText, "tone-good");
  } else {
    elements.mcStatusText.textContent = "Offline";
    setTone(elements.mcStatusText, "tone-crit");
  }

  if (isOnline && typeof data.tps === "number") {
    elements.mcTps.textContent = data.tps.toFixed(1);
    setTone(elements.mcTps, getTpsTone(data.tps));
  } else {
    elements.mcTps.textContent = "--";
    setTone(elements.mcTps, "tone-muted");
  }

  if (elements.mcPing) {
    if (isOnline && typeof data.ping_ms === "number") {
      elements.mcPing.textContent = `${data.ping_ms.toFixed(1)} ms`;
      setTone(elements.mcPing, getPingTone(data.ping_ms));
    } else {
      elements.mcPing.textContent = "--";
      setTone(elements.mcPing, "tone-muted");
    }
  }

  elements.mcPlayers.replaceChildren();

  if (!isOnline) {
    elements.mcPlayerCount.textContent = "0 online";
    const empty = document.createElement("span");
    empty.className = "empty-players";
    empty.textContent = "Server offline";
    elements.mcPlayers.appendChild(empty);
    return;
  }

  const players = Array.isArray(data.players) ? data.players : [];
  const count = typeof data.player_count === "number" ? data.player_count : players.length;
  const maxPlayers = typeof data.max_players === "number" ? ` / ${data.max_players}` : "";
  elements.mcPlayerCount.textContent = `${count}${maxPlayers} online`;

  if (players.length === 0) {
    const empty = document.createElement("span");
    empty.className = "empty-players";
    empty.textContent = "No players online";
    elements.mcPlayers.appendChild(empty);
    return;
  }

  for (const name of players) {
    const pill = document.createElement("span");
    pill.className = "player-pill";
    pill.textContent = String(name);
    elements.mcPlayers.appendChild(pill);
  }
}

function buildSvgPath(points, accessor, maxScale) {
  const width = 600;
  const height = 110;
  const padY = 8;
  const usableH = height - padY * 2;
  const n = points.length;
  if (n === 0) {
    return "";
  }

  let d = "";
  let penDown = false;

  for (let i = 0; i < n; i += 1) {
    const val = accessor(points[i]);
    if (typeof val !== "number" || Number.isNaN(val)) {
      penDown = false;
      continue;
    }
    const x = n === 1 ? width / 2 : (i / (n - 1)) * width;
    const clamped = Math.max(0, Math.min(maxScale, val));
    const y = padY + usableH * (1 - clamped / maxScale);
    d += `${penDown ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)} `;
    penDown = true;
  }

  return d.trim();
}

function renderHistoryChart() {
  if (!elements.historyChart || !elements.historySummary) {
    return;
  }

  const svgNS = "http://www.w3.org/2000/svg";
  elements.historyChart.replaceChildren();

  for (const y of [10, 55, 100]) {
    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", "0");
    line.setAttribute("x2", "600");
    line.setAttribute("y1", String(y));
    line.setAttribute("y2", String(y));
    line.setAttribute("stroke", "var(--grid-line)");
    line.setAttribute("stroke-width", "1");
    elements.historyChart.appendChild(line);
  }

  if (historyPoints.length === 0) {
    elements.historySummary.textContent = "Collecting samples...";
    return;
  }

  const cpuVals = historyPoints.map((p) => p.cpu_percent).filter((v) => typeof v === "number");
  const tempVals = historyPoints.map((p) => p.cpu_temp_c).filter((v) => typeof v === "number");
  const tpsVals = historyPoints.map((p) => p.tps).filter((v) => typeof v === "number");

  const peakCpu = cpuVals.length ? `${Math.max(...cpuVals).toFixed(1)}%` : "--";
  const peakTemp = tempVals.length ? `${Math.max(...tempVals).toFixed(1)}°C` : "--";
  const minTps = tpsVals.length ? `${Math.min(...tpsVals).toFixed(1)}` : "--";
  elements.historySummary.textContent = `Peak CPU ${peakCpu} · Peak Temp ${peakTemp} · Min TPS ${minTps} (${historyPoints.length} pts)`;

  const seriesDefs = [
    { key: "cpu", accessor: (p) => p.cpu_percent, max: 100, color: "var(--series-cpu)" },
    { key: "temp", accessor: (p) => p.cpu_temp_c, max: 100, color: "var(--series-temp)" },
    { key: "tps", accessor: (p) => p.tps, max: 20, color: "var(--series-tps)" },
  ];

  for (const series of seriesDefs) {
    if (activeSeries !== "all" && activeSeries !== series.key) {
      continue;
    }
    const d = buildSvgPath(historyPoints, series.accessor, series.max);
    if (!d) {
      continue;
    }
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", series.color);
    path.setAttribute("stroke-width", "2.2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    elements.historyChart.appendChild(path);
  }
}

function addClientEvent(message, severity = "critical", id = null) {
  const entry = {
    id: id || `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Math.floor(Date.now() / 1000),
    severity,
    message,
  };
  if (dismissedEventIds.has(entry.id) || eventLog.some((e) => e.id === entry.id)) {
    return;
  }
  eventLog = [entry, ...eventLog].slice(0, MAX_EVENTS);
  renderEventsLog();
}

function mergeBackendEvents(serverEvents) {
  if (!Array.isArray(serverEvents)) {
    return;
  }
  const seen = new Set(eventLog.map((e) => e.id));
  const merged = [...eventLog];
  for (const ev of serverEvents) {
    if (!ev || !ev.id || dismissedEventIds.has(ev.id) || seen.has(ev.id)) {
      continue;
    }
    seen.add(ev.id);
    merged.push({
      id: String(ev.id),
      timestamp: typeof ev.timestamp === "number" ? ev.timestamp : Math.floor(Date.now() / 1000),
      severity: ev.severity === "critical" || ev.severity === "warn" ? ev.severity : "info",
      message: String(ev.message || ""),
    });
  }
  merged.sort((a, b) => b.timestamp - a.timestamp);
  eventLog = merged.slice(0, MAX_EVENTS);
  renderEventsLog();
}

function evaluateSystemThresholdEvents(system) {
  if (!system) {
    return;
  }
  if (typeof system.cpu_percent === "number") {
    const isCrit = system.cpu_percent > thresholds.cpuCrit;
    if (isCrit && !alertState.cpuCrit) {
      alertState.cpuCrit = true;
      addClientEvent(`High CPU usage alert triggered (${system.cpu_percent.toFixed(1)}%)`, "critical");
    } else if (!isCrit) {
      alertState.cpuCrit = false;
    }
  }
  if (typeof system.cpu_temp_c === "number") {
    const isTempCrit = system.cpu_temp_c > thresholds.tempCrit;
    if (isTempCrit && !alertState.tempCrit) {
      alertState.tempCrit = true;
      addClientEvent(`High CPU temperature alert triggered (${system.cpu_temp_c.toFixed(1)}°C)`, "critical");
    } else if (!isTempCrit) {
      alertState.tempCrit = false;
    }
  }
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function buildEventsCsv(items) {
  const header = "timestamp_iso,local_time,severity,message";
  const rows = items.map((item) => {
    const dt = new Date(item.timestamp * 1000);
    return [
      escapeCsvCell(dt.toISOString()),
      escapeCsvCell(formatTimeHMS(dt)),
      escapeCsvCell(item.severity),
      escapeCsvCell(item.message),
    ].join(",");
  });
  return [header, ...rows].join("\n");
}

function exportEventsCsv() {
  if (eventLog.length === 0) {
    return;
  }
  const csv = buildEventsCsv(eventLog);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pi-monitor-events-${dateStamp}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  showActionStatus(
    `Exported ${eventLog.length} ${eventLog.length === 1 ? "event" : "events"} to CSV`,
    true
  );
}

function renderEventsLog() {
  if (!elements.eventsList || !elements.eventsCount) {
    return;
  }
  elements.eventsCount.textContent = `${eventLog.length} ${eventLog.length === 1 ? "entry" : "entries"}`;
  if (elements.btnExportEvents) {
    elements.btnExportEvents.disabled = eventLog.length === 0;
  }
  elements.eventsList.replaceChildren();

  if (eventLog.length === 0) {
    const empty = document.createElement("li");
    empty.className = "events-empty";
    empty.textContent = "No critical events recorded";
    elements.eventsList.appendChild(empty);
    return;
  }

  for (const item of eventLog) {
    const li = document.createElement("li");
    li.className = "event-item";

    const timeEl = document.createElement("time");
    timeEl.className = "event-time";
    timeEl.textContent = formatTimeHMS(new Date(item.timestamp * 1000));

    const badge = document.createElement("span");
    const sev = item.severity === "critical" ? "sev-critical" : item.severity === "warn" ? "sev-warn" : "sev-info";
    badge.className = `event-badge ${sev}`;
    badge.textContent = item.severity === "critical" ? "CRIT" : item.severity === "warn" ? "WARN" : "INFO";

    const msg = document.createElement("span");
    msg.className = "event-msg";
    msg.textContent = item.message;

    li.appendChild(timeEl);
    li.appendChild(badge);
    li.appendChild(msg);
    elements.eventsList.appendChild(li);
  }
}

function setConnectionError(message) {
  if (message) {
    elements.connectionBanner.hidden = false;
    elements.statusError.classList.remove("status-ok");
    elements.statusError.textContent = message;
    elements.statusError.hidden = false;
    if (!alertState.connLost) {
      alertState.connLost = true;
      addClientEvent("Connection lost to Raspberry Pi backend", "critical");
    }
  } else {
    elements.connectionBanner.hidden = true;
    elements.statusError.classList.remove("status-ok");
    elements.statusError.textContent = "";
    elements.statusError.hidden = true;
    if (alertState.connLost) {
      alertState.connLost = false;
      addClientEvent("Connection restored to Raspberry Pi backend", "info");
    }
  }
}

function showActionStatus(message, isSuccess) {
  elements.statusError.textContent = message;
  elements.statusError.classList.toggle("status-ok", Boolean(isSuccess));
  elements.statusError.hidden = false;
}

async function runPingTest() {
  if (!elements.btnMcPing || !elements.mcPing) {
    return;
  }
  elements.btnMcPing.disabled = true;
  elements.btnMcPing.textContent = "...";
  try {
    const response = await fetch("/minecraft/ping", { method: "GET", cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.detail || `Ping failed (HTTP ${response.status})`);
    }
    if (data.online && typeof data.ping_ms === "number") {
      elements.mcPing.textContent = `${data.ping_ms.toFixed(1)} ms`;
      setTone(elements.mcPing, getPingTone(data.ping_ms));
      showActionStatus(`Minecraft loopback ping: ${data.ping_ms.toFixed(1)} ms`, true);
    } else {
      elements.mcPing.textContent = "--";
      setTone(elements.mcPing, "tone-muted");
      showActionStatus("Minecraft server unreachable on loopback", false);
    }
  } catch (err) {
    showActionStatus(err.message || "Ping test failed", false);
  } finally {
    elements.btnMcPing.disabled = false;
    elements.btnMcPing.textContent = "Test";
  }
}

async function fetchStats() {
  if (statsInFlight) {
    return;
  }
  statsInFlight = true;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch("/stats", {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    renderSystemStats(data.system);
    renderMinecraftStats(data.minecraft);
    evaluateSystemThresholdEvents(data.system);
    if (Array.isArray(data.events)) {
      mergeBackendEvents(data.events);
    }

    if (Array.isArray(data.history)) {
      historyPoints = data.history.slice(-MAX_LOCAL_HISTORY);
    } else if (data.system) {
      historyPoints.push({
        timestamp: data.timestamp || Math.floor(Date.now() / 1000),
        cpu_percent: data.system.cpu_percent,
        cpu_temp_c: data.system.cpu_temp_c,
        tps: data.minecraft && data.minecraft.online ? data.minecraft.tps : null,
      });
      if (historyPoints.length > MAX_LOCAL_HISTORY) {
        historyPoints = historyPoints.slice(-MAX_LOCAL_HISTORY);
      }
    }
    renderHistoryChart();

    setConnectionError("");
    elements.lastUpdated.textContent = `Last updated: ${formatTimeHMS(new Date())}`;
  } catch (err) {
    const detail = err && err.name === "AbortError" ? "Request timed out" : err.message || "Network error";
    setConnectionError(`Fetch failed: ${detail}`);
  } finally {
    window.clearTimeout(timeoutId);
    statsInFlight = false;
  }
}

function openAuthDialog(nextAction = null) {
  pendingActionAfterAuth = nextAction;
  if (elements.adminPasscode) {
    elements.adminPasscode.value = "";
  }
  if (elements.authError) {
    elements.authError.textContent = "";
    elements.authError.hidden = true;
  }
  if (typeof elements.authDialog.showModal === "function") {
    elements.authDialog.showModal();
  } else {
    elements.authDialog.setAttribute("open", "");
  }
}

function closeAuthDialog() {
  if (typeof elements.authDialog.close === "function" && elements.authDialog.open) {
    elements.authDialog.close();
  } else {
    elements.authDialog.removeAttribute("open");
  }
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const secret = elements.adminPasscode.value;
  if (!secret) {
    elements.authError.textContent = "Passcode is required";
    elements.authError.hidden = false;
    return;
  }

  try {
    const response = await fetch("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.token) {
      throw new Error(data.detail || `Authentication failed (HTTP ${response.status})`);
    }

    adminSessionToken = data.token;
    updateAdminButton();
    const nextAction = pendingActionAfterAuth;
    pendingActionAfterAuth = null;
    closeAuthDialog();
    showActionStatus("Admin session unlocked", true);
    if (nextAction) {
      openConfirmDialog(nextAction);
    }
  } catch (err) {
    elements.authError.textContent = err.message || "Authentication failed";
    elements.authError.hidden = false;
  }
}

async function lockAdminSession() {
  const token = adminSessionToken;
  adminSessionToken = null;
  updateAdminButton();
  if (token) {
    try {
      await fetch("/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Ignore logout network failures after clearing local in-memory token.
    }
  }
  showActionStatus("Admin session locked", true);
}

function requestProtectedAction(action) {
  if (!adminSessionToken) {
    openAuthDialog(action);
    return;
  }
  openConfirmDialog(action);
}

function openConfirmDialog(action) {
  pendingAction = action;
  if (action === "restart_server") {
    elements.confirmTitle.textContent = "Restart Minecraft Server?";
    elements.confirmMessage.textContent =
      "Players will be disconnected briefly while the systemd Minecraft service restarts.";
    elements.confirmAccept.textContent = "Restart server";
  } else {
    elements.confirmTitle.textContent = "Reboot Raspberry Pi?";
    elements.confirmMessage.textContent =
      "The Raspberry Pi and Minecraft server will shut down and reboot. Dashboard access will interrupt briefly.";
    elements.confirmAccept.textContent = "Reboot Pi";
  }

  if (typeof elements.confirmDialog.showModal === "function") {
    elements.confirmDialog.showModal();
  } else {
    elements.confirmDialog.setAttribute("open", "");
  }
}

function closeConfirmDialog() {
  pendingAction = null;
  if (typeof elements.confirmDialog.close === "function" && elements.confirmDialog.open) {
    elements.confirmDialog.close();
  } else {
    elements.confirmDialog.removeAttribute("open");
  }
}

async function executeAction(action) {
  if (!adminSessionToken) {
    openAuthDialog(action);
    return;
  }

  elements.btnRestart.disabled = true;
  elements.btnReboot.disabled = true;
  showActionStatus(
    action === "restart_server" ? "Restarting Minecraft server..." : "Initiating Pi reboot...",
    true
  );

  try {
    const response = await fetch("/action", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminSessionToken}`,
      },
      body: JSON.stringify({ action }),
    });

    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      adminSessionToken = null;
      updateAdminButton();
      openAuthDialog(action);
      throw new Error("Session expired — please unlock again");
    }
    if (!response.ok) {
      throw new Error(data.detail || `Action failed (HTTP ${response.status})`);
    }

    showActionStatus(data.message || "Action completed", true);
    addClientEvent(
      action === "restart_server" ? "Server restarted" : "Raspberry Pi reboot initiated",
      action === "restart_server" ? "warn" : "critical"
    );
    if (action === "restart_server") {
      window.setTimeout(fetchStats, 2000);
    }
  } catch (err) {
    showActionStatus(err.message || "Failed to execute action", false);
  } finally {
    elements.btnRestart.disabled = false;
    elements.btnReboot.disabled = false;
  }
}

function escapeHtml(unsafe) {
  return String(unsafe ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Reuses the existing confirm-dialog DOM (confirmDialog/confirmTitle/
 * confirmMessage/confirmAccept/confirmCancel/closeConfirmDialog) but with
 * custom title/message/accept label and a caller-supplied confirm callback.
 */
function openControlDialog({ title, message, acceptLabel = "Confirm", onConfirm }) {
  pendingControl = onConfirm;
  elements.confirmTitle.textContent = title;
  elements.confirmMessage.textContent = message;
  elements.confirmAccept.textContent = acceptLabel;
  if (typeof elements.confirmDialog.showModal === "function") {
    elements.confirmDialog.showModal();
  } else {
    elements.confirmDialog.setAttribute("open", "");
  }
}

async function postControl(endpoint, payload) {
  if (!adminSessionToken) {
    showActionStatus("Admin session required — unlock first", false);
    return;
  }
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminSessionToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      adminSessionToken = null;
      updateAdminButton();
      showActionStatus("Session expired — please unlock again", false);
      return;
    }
    if (!response.ok) {
      throw new Error(data.detail || `Request failed (HTTP ${response.status})`);
    }
    showActionStatus(data.message || "Action completed", true);
    addClientEvent(data.message || "Server control action completed", "info");
  } catch (err) {
    showActionStatus(err.message || "Server control request failed", false);
  }
}

async function handleSendCommand() {
  const value = elements.inputServerCommand.value.trim();
  if (!value) {
    showActionStatus("Command is required", false);
    return;
  }
  openControlDialog({
    title: "Send Minecraft command?",
    message: `Run: ${escapeHtml(value)}`,
    acceptLabel: "Send command",
    onConfirm: () => postControl("/minecraft/command", { command: value }),
  });
}

async function handleSay() {
  const value = elements.inputServerSay.value.trim();
  if (!value) {
    showActionStatus("Message is required", false);
    return;
  }
  openControlDialog({
    title: "Broadcast message?",
    message: `Say: ${escapeHtml(value)}`,
    acceptLabel: "Send",
    onConfirm: () => postControl("/minecraft/say", { message: value }),
  });
}

async function handleOp() {
  const value = elements.inputServerOp.value.trim();
  if (!value) {
    showActionStatus("Player name is required", false);
    return;
  }
  openControlDialog({
    title: "Op player?",
    message: `Grant operator status to ${escapeHtml(value)}?`,
    acceptLabel: "Op",
    onConfirm: () => postControl("/minecraft/op", { player: value }),
  });
}

async function handleDeop() {
  const value = elements.inputServerDeop.value.trim();
  if (!value) {
    showActionStatus("Player name is required", false);
    return;
  }
  openControlDialog({
    title: "Deop player?",
    message: `Remove operator status from ${escapeHtml(value)}?`,
    acceptLabel: "Deop",
    onConfirm: () => postControl("/minecraft/deop", { player: value }),
  });
}

async function handleWhitelistAdd() {
  const value = elements.inputWlAdd.value.trim();
  if (!value) {
    showActionStatus("Player name is required", false);
    return;
  }
  openControlDialog({
    title: "Add to whitelist?",
    message: `Add ${escapeHtml(value)} to the server whitelist?`,
    acceptLabel: "Add",
    onConfirm: () => postControl("/minecraft/whitelist/add", { player: value }),
  });
}

async function handleWhitelistRemove() {
  const value = elements.inputWlRemove.value.trim();
  if (!value) {
    showActionStatus("Player name is required", false);
    return;
  }
  openControlDialog({
    title: "Remove from whitelist?",
    message: `Remove ${escapeHtml(value)} from the server whitelist?`,
    acceptLabel: "Remove",
    onConfirm: () => postControl("/minecraft/whitelist/remove", { player: value }),
  });
}

async function handleWhitelistList() {
  openControlDialog({
    title: "List whitelist?",
    message: "Fetch the current server whitelist from the backend?",
    acceptLabel: "List",
    onConfirm: () => {
      if (!adminSessionToken) {
        showActionStatus("Admin session required — unlock first", false);
        return;
      }
      fetch("/minecraft/whitelist/list", {
        method: "GET",
        headers: { Authorization: `Bearer ${adminSessionToken}` },
      })
        .then(async (response) => {
          const data = await response.json().catch(() => ({}));
          if (response.status === 401) {
            adminSessionToken = null;
            updateAdminButton();
            showActionStatus("Session expired — please unlock again", false);
            return;
          }
          if (!response.ok) {
            throw new Error(data.detail || `Request failed (HTTP ${response.status})`);
          }
          showActionStatus(data.message || "Whitelist listed", true);
          addClientEvent(data.message || "Whitelist listed", "info");
        })
        .catch((err) => {
          showActionStatus(err.message || "Failed to list whitelist", false);
        });
    },
  });
}

async function handleKick() {
  const player = elements.inputKickPlayer.value.trim();
  const reason = elements.inputKickReason.value.trim();
  if (!player) {
    showActionStatus("Player name is required", false);
    return;
  }
  openControlDialog({
    title: "Kick player?",
    message: `Kick ${escapeHtml(player)}${reason ? ` — ${escapeHtml(reason)}` : ""}?`,
    acceptLabel: "Kick",
    onConfirm: () => postControl("/minecraft/kick", { player, reason }),
  });
}

async function handleBan() {
  const player = elements.inputBanPlayer.value.trim();
  const reason = elements.inputBanReason.value.trim();
  if (!player) {
    showActionStatus("Player name is required", false);
    return;
  }
  openControlDialog({
    title: "Ban player?",
    message: `Ban ${escapeHtml(player)}${reason ? ` — ${escapeHtml(reason)}` : ""}?`,
    acceptLabel: "Ban",
    onConfirm: () => postControl("/minecraft/ban", { player, reason }),
  });
}

async function handlePardon() {
  const value = elements.inputPardon.value.trim();
  if (!value) {
    showActionStatus("Player name is required", false);
    return;
  }
  openControlDialog({
    title: "Pardon player?",
    message: `Pardon ${escapeHtml(value)} (remove ban)?`,
    acceptLabel: "Pardon",
    onConfirm: () => postControl("/minecraft/pardon", { player: value }),
  });
}

async function handleSaveAll() {
  openControlDialog({
    title: "Save-all?",
    message: "Flush all Minecraft world chunks to disk?",
    acceptLabel: "Save",
    onConfirm: () => postControl("/minecraft/save-all", {}),
  });
}

async function handleStopServer() {
  openControlDialog({
    title: "Stop server?",
    message: "Shut down the Minecraft server. Players will be disconnected.",
    acceptLabel: "Stop server",
    onConfirm: () => postControl("/minecraft/stop", {}),
  });
}

function loadSavedTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function applyTheme(theme) {
  const isLight = theme === "light";
  document.documentElement.dataset.theme = isLight ? "light" : "dark";
  if (elements.themeToggle) {
    elements.themeToggle.textContent = isLight ? "Dark mode" : "Light mode";
    elements.themeToggle.setAttribute("aria-pressed", String(isLight));
    elements.themeToggle.setAttribute(
      "aria-label",
      isLight ? "Switch to dark mode" : "Switch to high-contrast light mode"
    );
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, isLight ? "light" : "dark");
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  applyTheme(current === "light" ? "dark" : "light");
}

function isValidThresholds(candidate) {
  if (!candidate || typeof candidate !== "object") {
    return false;
  }
  const { cpuWarn, cpuCrit, tempWarn, tempCrit } = candidate;
  const nums = [cpuWarn, cpuCrit, tempWarn, tempCrit];
  if (nums.some((val) => typeof val !== "number" || !Number.isFinite(val))) {
    return false;
  }
  if (cpuWarn < 1 || cpuCrit > 100 || cpuWarn >= cpuCrit) {
    return false;
  }
  if (tempWarn < 1 || tempCrit > 125 || tempWarn >= tempCrit) {
    return false;
  }
  return true;
}

function loadSavedThresholds() {
  try {
    const raw = window.localStorage.getItem(THRESHOLDS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_THRESHOLDS };
    }
    const parsed = JSON.parse(raw);
    return isValidThresholds(parsed) ? parsed : { ...DEFAULT_THRESHOLDS };
  } catch {
    return { ...DEFAULT_THRESHOLDS };
  }
}

function saveThresholds(nextThresholds) {
  try {
    window.localStorage.setItem(THRESHOLDS_STORAGE_KEY, JSON.stringify(nextThresholds));
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
}

function populateThresholdInputs(values) {
  if (elements.inputCpuWarn) elements.inputCpuWarn.value = String(values.cpuWarn);
  if (elements.inputCpuCrit) elements.inputCpuCrit.value = String(values.cpuCrit);
  if (elements.inputTempWarn) elements.inputTempWarn.value = String(values.tempWarn);
  if (elements.inputTempCrit) elements.inputTempCrit.value = String(values.tempCrit);
}

function showConfigFeedback(message, isError) {
  if (!elements.configFeedback) {
    return;
  }
  elements.configFeedback.textContent = message;
  elements.configFeedback.classList.toggle("is-error", Boolean(isError));
  elements.configFeedback.classList.toggle("is-saved", !isError);
  elements.configFeedback.hidden = false;
}

function handleThresholdSubmit(event) {
  event.preventDefault();

  const candidate = {
    cpuWarn: Number(elements.inputCpuWarn.value),
    cpuCrit: Number(elements.inputCpuCrit.value),
    tempWarn: Number(elements.inputTempWarn.value),
    tempCrit: Number(elements.inputTempCrit.value),
  };

  if (
    !Number.isFinite(candidate.cpuWarn) ||
    !Number.isFinite(candidate.cpuCrit) ||
    candidate.cpuWarn < 1 ||
    candidate.cpuCrit > 100 ||
    candidate.cpuWarn >= candidate.cpuCrit
  ) {
    showConfigFeedback("CPU thresholds must satisfy 1 ≤ Warn < Crit ≤ 100%", true);
    return;
  }

  if (
    !Number.isFinite(candidate.tempWarn) ||
    !Number.isFinite(candidate.tempCrit) ||
    candidate.tempWarn < 1 ||
    candidate.tempCrit > 125 ||
    candidate.tempWarn >= candidate.tempCrit
  ) {
    showConfigFeedback("Temp thresholds must satisfy 1 ≤ Warn < Crit ≤ 125°C", true);
    return;
  }

  thresholds = candidate;
  saveThresholds(thresholds);
  if (lastSystemStats) {
    renderSystemStats(lastSystemStats);
    evaluateSystemThresholdEvents(lastSystemStats);
  }
  showConfigFeedback("Saved to localStorage", false);
}

function handleThresholdReset() {
  thresholds = { ...DEFAULT_THRESHOLDS };
  populateThresholdInputs(thresholds);
  saveThresholds(thresholds);
  if (lastSystemStats) {
    renderSystemStats(lastSystemStats);
    evaluateSystemThresholdEvents(lastSystemStats);
  }
  showConfigFeedback("Reset to defaults", false);
}

function init() {
  applyTheme(loadSavedTheme());
  if (elements.themeToggle) {
    elements.themeToggle.addEventListener("click", toggleTheme);
  }

  updateAdminButton();
  if (elements.adminAuthBtn) {
    elements.adminAuthBtn.addEventListener("click", () => {
      if (adminSessionToken) {
        lockAdminSession();
      } else {
        openAuthDialog(null);
      }
    });
  }

  thresholds = loadSavedThresholds();
  populateThresholdInputs(thresholds);
  if (elements.thresholdForm) {
    elements.thresholdForm.addEventListener("submit", handleThresholdSubmit);
  }
  if (elements.btnResetThresholds) {
    elements.btnResetThresholds.addEventListener("click", handleThresholdReset);
  }
  if (elements.btnExportEvents) {
    elements.btnExportEvents.addEventListener("click", exportEventsCsv);
  }
  if (elements.btnClearEvents) {
    elements.btnClearEvents.addEventListener("click", () => {
      for (const item of eventLog) {
        dismissedEventIds.add(item.id);
      }
      eventLog = [];
      renderEventsLog();
    });
  }
  renderEventsLog();

  for (const btn of elements.historyFilterBtns) {
    btn.addEventListener("click", () => {
      activeSeries = btn.dataset.series || "all";
      for (const other of elements.historyFilterBtns) {
        const active = other === btn;
        other.classList.toggle("is-active", active);
        other.setAttribute("aria-pressed", String(active));
      }
      renderHistoryChart();
    });
  }

  updateClock();
  window.setInterval(updateClock, 1000);

  if (elements.btnMcPing) {
    elements.btnMcPing.addEventListener("click", runPingTest);
  }

  elements.btnRestart.addEventListener("click", () => requestProtectedAction("restart_server"));
  elements.btnReboot.addEventListener("click", () => requestProtectedAction("reboot"));

  // Minecraft server control panel — each opens a confirmation dialog, then
  // calls its backend endpoint with the admin session token.
  if (elements.btnServerCommand) {
    elements.btnServerCommand.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleSendCommand);
        return;
      }
      handleSendCommand();
    });
  }
  if (elements.btnServerSay) {
    elements.btnServerSay.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleSay);
        return;
      }
      handleSay();
    });
  }
  if (elements.btnServerOp) {
    elements.btnServerOp.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleOp);
        return;
      }
      handleOp();
    });
  }
  if (elements.btnServerDeop) {
    elements.btnServerDeop.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleDeop);
        return;
      }
      handleDeop();
    });
  }
  if (elements.btnWlAdd) {
    elements.btnWlAdd.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleWhitelistAdd);
        return;
      }
      handleWhitelistAdd();
    });
  }
  if (elements.btnWlRemove) {
    elements.btnWlRemove.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleWhitelistRemove);
        return;
      }
      handleWhitelistRemove();
    });
  }
  if (elements.btnWlList) {
    elements.btnWlList.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleWhitelistList);
        return;
      }
      handleWhitelistList();
    });
  }
  if (elements.btnKick) {
    elements.btnKick.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleKick);
        return;
      }
      handleKick();
    });
  }
  if (elements.btnBan) {
    elements.btnBan.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleBan);
        return;
      }
      handleBan();
    });
  }
  if (elements.btnPardon) {
    elements.btnPardon.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handlePardon);
        return;
      }
      handlePardon();
    });
  }
  if (elements.btnSaveAll) {
    elements.btnSaveAll.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleSaveAll);
        return;
      }
      handleSaveAll();
    });
  }
  if (elements.btnStopServer) {
    elements.btnStopServer.addEventListener("click", () => {
      if (!adminSessionToken) {
        openAuthDialog(handleStopServer);
        return;
      }
      handleStopServer();
    });
  }

  if (elements.authForm) {
    elements.authForm.addEventListener("submit", handleAuthSubmit);
  }
  if (elements.authCancel) {
    elements.authCancel.addEventListener("click", () => {
      pendingActionAfterAuth = null;
      closeAuthDialog();
    });
  }
  if (elements.authDialog) {
    elements.authDialog.addEventListener("click", (event) => {
      if (event.target === elements.authDialog) {
        pendingActionAfterAuth = null;
        closeAuthDialog();
      }
    });
  }

  elements.confirmCancel.addEventListener("click", closeConfirmDialog);
  elements.confirmAccept.addEventListener("click", () => {
    const action = pendingAction;
    const control = pendingControl;
    pendingAction = null;
    pendingControl = null;
    closeConfirmDialog();
    if (control) {
      control();
      return;
    }
    if (action) {
      executeAction(action);
    }
  });

  elements.confirmDialog.addEventListener("click", (event) => {
    if (event.target === elements.confirmDialog) {
      closeConfirmDialog();
    }
  });

  fetchStats();
  window.setInterval(fetchStats, REFRESH_INTERVAL_MS);
}

init();
