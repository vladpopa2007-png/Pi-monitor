const ACTION_SECRET = "change-me-to-a-strong-secret";
const REFRESH_INTERVAL_MS = 5000;
const FETCH_TIMEOUT_MS = 4500;
const THEME_STORAGE_KEY = "pi-monitor-theme";

const TONE_CLASSES = ["tone-good", "tone-warn", "tone-crit", "tone-muted"];

const elements = {
  connectionBanner: document.getElementById("connection-banner"),
  liveClock: document.getElementById("live-clock"),
  uptimeValue: document.getElementById("uptime-value"),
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
  netUp: document.getElementById("net-up"),
  netDown: document.getElementById("net-down"),
  mcStatusDot: document.getElementById("mc-status-dot"),
  mcName: document.getElementById("mc-name"),
  mcVersion: document.getElementById("mc-version"),
  mcStatusText: document.getElementById("mc-status-text"),
  mcTps: document.getElementById("mc-tps"),
  mcPlayerCount: document.getElementById("mc-player-count"),
  mcPlayers: document.getElementById("mc-players"),
  btnRestart: document.getElementById("btn-restart"),
  btnReboot: document.getElementById("btn-reboot"),
  lastUpdated: document.getElementById("last-updated"),
  statusError: document.getElementById("status-error"),
  confirmDialog: document.getElementById("confirm-dialog"),
  confirmTitle: document.getElementById("confirm-title"),
  confirmMessage: document.getElementById("confirm-message"),
  confirmCancel: document.getElementById("confirm-cancel"),
  confirmAccept: document.getElementById("confirm-accept"),
};

let pendingAction = null;
let statsInFlight = false;

function setTone(element, toneClass) {
  if (!element) {
    return;
  }
  element.classList.remove(...TONE_CLASSES);
  element.classList.add(toneClass);
}

function getPercentTone(percent) {
  if (typeof percent !== "number" || Number.isNaN(percent)) {
    return "tone-muted";
  }
  if (percent < 60) {
    return "tone-good";
  }
  if (percent <= 80) {
    return "tone-warn";
  }
  return "tone-crit";
}

function getTempTone(tempC) {
  if (typeof tempC !== "number" || Number.isNaN(tempC)) {
    return "tone-muted";
  }
  if (tempC < 60) {
    return "tone-good";
  }
  if (tempC <= 75) {
    return "tone-warn";
  }
  return "tone-crit";
}

function getTempLabel(tempC) {
  if (typeof tempC !== "number" || Number.isNaN(tempC)) {
    return "Sensor unavailable";
  }
  if (tempC < 60) {
    return "Normal";
  }
  if (tempC <= 75) {
    return "Warm";
  }
  return "Hot";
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

function renderSystemStats(system) {
  if (!system) {
    return;
  }

  elements.uptimeValue.textContent = formatUptime(system.uptime_seconds);

  const cpu = system.cpu_percent;
  const cpuTone = getPercentTone(cpu);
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
  const tempTone = getTempTone(temp);
  elements.tempValue.textContent = typeof temp === "number" ? `${temp.toFixed(1)}°C` : "--°C";
  elements.tempStatus.textContent = getTempLabel(temp);
  setTone(elements.tempValue, tempTone);
  setTone(elements.tempBar, tempTone);
  elements.tempBar.style.width =
    typeof temp === "number" ? `${clampPercent((temp / 95) * 100)}%` : "0%";

  const net = system.network || {};
  elements.netUp.textContent =
    typeof net.upload_mb_s === "number" ? `${net.upload_mb_s.toFixed(2)} MB/s` : "-- MB/s";
  elements.netDown.textContent =
    typeof net.download_mb_s === "number" ? `${net.download_mb_s.toFixed(2)} MB/s` : "-- MB/s";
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

function setConnectionError(message) {
  if (message) {
    elements.connectionBanner.hidden = false;
    elements.statusError.classList.remove("status-ok");
    elements.statusError.textContent = message;
    elements.statusError.hidden = false;
  } else {
    elements.connectionBanner.hidden = true;
    elements.statusError.classList.remove("status-ok");
    elements.statusError.textContent = "";
    elements.statusError.hidden = true;
  }
}

function showActionStatus(message, isSuccess) {
  elements.statusError.textContent = message;
  elements.statusError.classList.toggle("status-ok", Boolean(isSuccess));
  elements.statusError.hidden = false;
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
        "X-Action-Secret": ACTION_SECRET,
      },
      body: JSON.stringify({ action }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.detail || `Action failed (HTTP ${response.status})`);
    }

    showActionStatus(data.message || "Action completed", true);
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

function init() {
  applyTheme(loadSavedTheme());
  if (elements.themeToggle) {
    elements.themeToggle.addEventListener("click", toggleTheme);
  }

  updateClock();
  window.setInterval(updateClock, 1000);

  elements.btnRestart.addEventListener("click", () => openConfirmDialog("restart_server"));
  elements.btnReboot.addEventListener("click", () => openConfirmDialog("reboot"));

  elements.confirmCancel.addEventListener("click", closeConfirmDialog);
  elements.confirmAccept.addEventListener("click", () => {
    const action = pendingAction;
    closeConfirmDialog();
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
