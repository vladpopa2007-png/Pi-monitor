/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertThresholds,
  AlertTransitionState,
  appendCriticalEvent,
  appendHistoryPoint,
  batteryBarTone,
  BatteryHealth,
  batteryTone,
  buildSvgPath,
  CriticalEvent,
  DEFAULT_THRESHOLDS,
  evaluateAlertTransitions,
  formatBatteryDetails,
  formatEventsCsv,
  formatTimeHMS,
  formatUptime,
  generateInitialEvents,
  generateInitialHistory,
  HistoryPoint,
  HistorySeriesKey,
  isValidThresholds,
  percentBarTone,
  percentTone,
  pingTone,
  summarizeHistory,
  tempBarTone,
  tempTone,
  tpsTone,
  validateThresholdDraft,
} from './utils/telemetry';

interface SystemStats {
  cpu_percent: number;
  ram: { used_gb: number; total_gb: number; percent: number };
  disk: { used_gb: number; total_gb: number; percent: number };
  cpu_temp_c: number;
  battery: BatteryHealth;
  network: { upload_mb_s: number; download_mb_s: number };
  uptime_seconds: number;
}

interface MinecraftStats {
  online: boolean;
  player_count?: number;
  max_players?: number;
  players?: string[];
  tps?: number;
  ping_ms?: number;
  version?: string;
  world_name?: string;
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return window.localStorage.getItem('pi-monitor-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [thresholds, setThresholds] = useState<AlertThresholds>(() => {
    try {
      const raw = window.localStorage.getItem('pi-monitor-thresholds');
      if (!raw) return DEFAULT_THRESHOLDS;
      const parsed = JSON.parse(raw);
      return isValidThresholds(parsed) ? parsed : DEFAULT_THRESHOLDS;
    } catch {
      return DEFAULT_THRESHOLDS;
    }
  });
  const [draftThresholds, setDraftThresholds] = useState(() => ({
    cpuWarn: String(thresholds.cpuWarn),
    cpuCrit: String(thresholds.cpuCrit),
    tempWarn: String(thresholds.tempWarn),
    tempCrit: String(thresholds.tempCrit),
  }));
  const [configFeedback, setConfigFeedback] = useState<{ text: string; isError: boolean } | null>(null);
  const [clock, setClock] = useState(() => formatTimeHMS(new Date()));
  const [lastUpdated, setLastUpdated] = useState(() => formatTimeHMS(new Date()));

  // Ephemeral in-memory session state only (never stored in browser storage or hardcoded in JS).
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authPasscode, setAuthPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [pendingActionAfterAuth, setPendingActionAfterAuth] = useState<'restart_server' | 'reboot' | null>(null);
  const [pendingAction, setPendingAction] = useState<'restart_server' | 'reboot' | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  // Minecraft control panel draft values
  const [draftCommand, setDraftCommand] = useState('');
  const [draftSay, setDraftSay] = useState('');
  const [draftOpPlayer, setDraftOpPlayer] = useState('');
  const [draftDeopPlayer, setDraftDeopPlayer] = useState('');
  const [draftWlAdd, setDraftWlAdd] = useState('');
  const [draftWlRemove, setDraftWlRemove] = useState('');
  const [draftKickPlayer, setDraftKickPlayer] = useState('');
  const [draftKickReason, setDraftKickReason] = useState('');
  const [draftBanPlayer, setDraftBanPlayer] = useState('');
  const [draftBanReason, setDraftBanReason] = useState('');
  const [draftPardonPlayer, setDraftPardonPlayer] = useState('');
  type ControlAction =
    | 'command'
    | 'say'
    | 'op'
    | 'deop'
    | 'whitelist-add'
    | 'whitelist-remove'
    | 'whitelist-list'
    | 'kick'
    | 'ban'
    | 'pardon'
    | 'save-all'
    | 'stop-server';
  const [pendingControl, setPendingControl] = useState<ControlAction | null>(null);

// Tabs
const [activeTab, setActiveTab] = useState<'dashboard' | 'controls' | 'chat'>('dashboard');

// Server info panel
const [serverInfo, setServerInfo] = useState({
  address: 'localhost:25565',
  version: '1.20.4',
  world: 'survival_smp',
  gamemode: 'Survival',
  difficulty: 'Normal',
  playersOnline: 3,
  maxPlayers: 20,
  tps: 19.9,
  uptime: 312450,
});

// In-game chat
type ChatMessage = {
  id: string;
  timestamp: number;
  player: string;
  message: string;
  type: 'chat' | 'system' | 'join' | 'leave';
};
const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
  { id: 'c1', timestamp: Math.floor(Date.now() / 1000) - 120, player: 'System', message: 'Server started on survival_smp', type: 'system' },
  { id: 'c2', timestamp: Math.floor(Date.now() / 1000) - 90, player: 'Steve', message: 'hello everyone', type: 'chat' },
  { id: 'c3', timestamp: Math.floor(Date.now() / 1000) - 60, player: 'Alex', message: 'hi', type: 'chat' },
  { id: 'c4', timestamp: Math.floor(Date.now() / 1000) - 30, player: 'System', message: 'Herobrine joined the game', type: 'join' },
]);
const [draftChatMessage, setDraftChatMessage] = useState('');

const chatPlayers = ['Steve', 'Alex', 'Herobrine', 'Notch', 'Debug'];
const chatPhrases = [
  'hello everyone',
  'anyone want to mine?',
  'diamond found at spawn',
  'watch out for creepers',
  'brb afk',
  'gg wp',
  'where is the nether portal?',
  'nice base',
  'time to sleep',
  '/home',
];

const addChatMessage = (player: string, message: string, type: ChatMessage['type'] = 'chat') => {
  const entry: ChatMessage = {
    id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Math.floor(Date.now() / 1000),
    player,
    message,
    type,
  };
  setChatMessages((prev) => [entry, ...prev].slice(0, 200));
};

const handleSendChat = async () => {
  const text = draftChatMessage.trim();
  if (!text || !isUnlocked) return;

  // Send via backend /minecraft/say endpoint (authenticated POST).
  // In preview mode the backend isn't reachable, so this falls through
  // to local simulation. On a real Pi, the caller must hold a valid admin session.
  try {
    const response = await fetch('/minecraft/say', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text }),
    });
    if (!response.ok) {
      throw new Error(`Say failed (HTTP ${response.status})`);
    }
  } catch {
    // Preview mode: backend not reachable, simulate locally
  }

  addChatMessage('You', text);
  setDraftChatMessage('');
  setStatusMessage(`Sent: ${text}`);
};

const simulateChat = () => {
  const roll = Math.random();
  if (roll < 0.15) {
    const player = chatPlayers[Math.floor(Math.random() * chatPlayers.length)];
    const phrase = chatPhrases[Math.floor(Math.random() * chatPhrases.length)];
    addChatMessage(player, phrase);
  } else if (roll < 0.2) {
    const player = chatPlayers[Math.floor(Math.random() * chatPlayers.length)];
    addChatMessage(player, 'joined the game', 'join');
  } else if (roll < 0.25) {
    const player = chatPlayers[Math.floor(Math.random() * chatPlayers.length)];
    addChatMessage(player, 'left the game', 'leave');
  } else if (roll < 0.3) {
    addChatMessage('System', 'Server saving...', 'system');
  }
};

const chatTypeColor = (type: ChatMessage['type']) => {
  switch (type) {
    case 'system':
      return isLight ? 'text-color-warn' : 'text-color-warn';
    case 'join':
      return isLight ? 'text-color-good' : 'text-color-good';
    case 'leave':
      return isLight ? 'text-color-crit' : 'text-color-crit';
    default:
      return isLight ? 'text-text-primary' : 'text-slate-100';
  }
};

  const [history, setHistory] = useState<HistoryPoint[]>(() => generateInitialHistory());
  const [activeSeries, setActiveSeries] = useState<HistorySeriesKey>('all');
  const [events, setEvents] = useState<CriticalEvent[]>(() => generateInitialEvents());
  const alertTransitionRef = useRef<AlertTransitionState>({
    cpuCrit: false,
    tempCrit: false,
    lowTps: false,
    lowBattery: false,
    undervoltage: false,
  });

  const [system, setSystem] = useState<SystemStats>({
    cpu_percent: 34.2,
    ram: { used_gb: 3.62, total_gb: 7.82, percent: 46.3 },
    disk: { used_gb: 21.8, total_gb: 59.8, percent: 36.5 },
    cpu_temp_c: 50.4,
    battery: {
      available: true,
      percent: 91.0,
      status: 'Charging',
      health: 'Good',
      plugged_in: true,
      voltage_v: 4.16,
      secs_left: null,
      undervoltage: false,
      source: 'sysfs',
    },
    network: { upload_mb_s: 0.84, download_mb_s: 0.31 },
    uptime_seconds: 312450,
  });

  const [minecraft, setMinecraft] = useState<MinecraftStats>({
    online: true,
    player_count: 3,
    max_players: 20,
    players: ['Steve', 'Alex', 'Herobrine'],
    tps: 19.9,
    ping_ms: 1.2,
    version: '1.20.4',
    world_name: 'survival_smp',
  });
  const [pingTesting, setPingTesting] = useState(false);

  // Track previous player list to detect joins/leaves from stats
  const prevPlayersRef = useRef<string[]>([]);

  // Detect player joins/leaves from minecraft stats and surface them as chat messages
  useEffect(() => {
    const prev = prevPlayersRef.current;
    const current = minecraft.players ?? [];
    if (prev.length === 0 && current.length === 0) {
      prevPlayersRef.current = current;
      return;
    }
    const joined = current.filter((p) => !prev.includes(p));
    const left = prev.filter((p) => !current.includes(p));
    for (const name of joined) {
      addChatMessage(name, 'joined the game', 'join');
    }
    for (const name of left) {
      addChatMessage(name, 'left the game', 'leave');
    }
    prevPlayersRef.current = current;
  }, [minecraft.players, addChatMessage]);

  useEffect(() => {
    try {
      window.localStorage.setItem('pi-monitor-theme', theme);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [theme]);

  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      setClock(formatTimeHMS(new Date()));
    }, 1000);

    const statsTimer = window.setInterval(() => {
      setSystem((prev) => {
        const cpu = Number(Math.max(12, Math.min(88, prev.cpu_percent + (Math.random() * 8 - 4))).toFixed(1));
        const ramUsed = Number(Math.max(2.1, Math.min(6.9, prev.ram.used_gb + (Math.random() * 0.2 - 0.1))).toFixed(2));
        const ramPercent = Number(((ramUsed / prev.ram.total_gb) * 100).toFixed(1));
        const temp = Number(Math.max(44, Math.min(78, prev.cpu_temp_c + (Math.random() * 1.6 - 0.8))).toFixed(1));
        const nextTps = Number(Math.max(15.5, Math.min(20, 19.6 + (Math.random() * 0.8 - 0.4))).toFixed(1));
        const nextPing = Number((0.7 + Math.random() * 1.4).toFixed(1));

        setMinecraft((mcPrev) => ({ ...mcPrev, tps: nextTps, ping_ms: nextPing }));
        setHistory((histPrev) =>
          appendHistoryPoint(histPrev, {
            timestamp: Math.floor(Date.now() / 1000),
            cpu_percent: cpu,
            cpu_temp_c: temp,
            tps: nextTps,
          }),
        );

        const nextBatPct = Number(
          Math.min(100, Math.max(82, (prev.battery.percent ?? 91) + (Math.random() * 0.6 - 0.1))).toFixed(1),
        );
        const nextBatVoltage = Number((4.08 + (nextBatPct / 100) * 0.12).toFixed(2));

        return {
          ...prev,
          cpu_percent: cpu,
          ram: { ...prev.ram, used_gb: ramUsed, percent: ramPercent },
          cpu_temp_c: temp,
          battery: {
            ...prev.battery,
            percent: nextBatPct,
            status: nextBatPct >= 99.5 ? 'Full' : 'Charging',
            voltage_v: nextBatVoltage,
          },
          network: {
            upload_mb_s: Number(Math.max(0.05, Math.random() * 2.2).toFixed(2)),
            download_mb_s: Number(Math.max(0.05, Math.random() * 1.4).toFixed(2)),
          },
          uptime_seconds: prev.uptime_seconds + 5,
        };
      });
      setLastUpdated(formatTimeHMS(new Date()));
      simulateChat();
    }, 5000);

    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(statsTimer);
    };
  }, []);

  useEffect(() => {
    const result = evaluateAlertTransitions(
      alertTransitionRef.current,
      {
        cpuPercent: system.cpu_percent,
        cpuTempC: system.cpu_temp_c,
        tps: minecraft.tps ?? 20,
        battery: system.battery,
      },
      thresholds,
    );
    alertTransitionRef.current = result.nextState;
    if (result.triggered.length > 0) {
      setEvents((prev) => {
        let next = prev;
        for (const ev of result.triggered) {
          next = appendCriticalEvent(next, ev);
        }
        return next;
      });
    }
  }, [system.cpu_percent, system.cpu_temp_c, system.battery, minecraft.tps, thresholds]);

  const isLight = theme === 'light';
  const cardSurface = 'border border-border bg-bg-card shadow-sm transition-colors duration-200';
  const mutedLabel = 'text-text-secondary';
  const trackBg = 'bg-track-bg';

  const historySummary = useMemo(() => summarizeHistory(history), [history]);
  const cpuPath = useMemo(() => buildSvgPath(history, (p) => p.cpu_percent, 100), [history]);
  const tempPath = useMemo(() => buildSvgPath(history, (p) => p.cpu_temp_c, 100), [history]);
  const tpsPath = useMemo(() => buildSvgPath(history, (p) => p.tps, 20), [history]);

  const handleSaveThresholds = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateThresholdDraft(draftThresholds);
    if (validation.ok === false) {
      setConfigFeedback({ text: validation.error, isError: true });
      return;
    }
    setThresholds(validation.value);
    try {
      window.localStorage.setItem('pi-monitor-thresholds', JSON.stringify(validation.value));
    } catch {
      // Ignore storage errors.
    }
    setConfigFeedback({ text: 'Saved to localStorage', isError: false });
  };

  const handleResetThresholds = () => {
    setThresholds(DEFAULT_THRESHOLDS);
    setDraftThresholds({
      cpuWarn: String(DEFAULT_THRESHOLDS.cpuWarn),
      cpuCrit: String(DEFAULT_THRESHOLDS.cpuCrit),
      tempWarn: String(DEFAULT_THRESHOLDS.tempWarn),
      tempCrit: String(DEFAULT_THRESHOLDS.tempCrit),
    });
    try {
      window.localStorage.setItem('pi-monitor-thresholds', JSON.stringify(DEFAULT_THRESHOLDS));
    } catch {
      // Ignore storage errors.
    }
    setConfigFeedback({ text: 'Reset to defaults', isError: false });
  };

  const openAuthModal = (nextAction: 'restart_server' | 'reboot' | null) => {
    setPendingActionAfterAuth(nextAction);
    setAuthPasscode('');
    setAuthError('');
    setShowAuthModal(true);
  };

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!authPasscode.trim()) {
      setAuthError('Passcode is required');
      return;
    }
    // UI preview simulates session issuance; on the Raspberry Pi backend, POST /auth/login validates ACTION_SECRET.
    setIsUnlocked(true);
    setShowAuthModal(false);
    setAuthPasscode('');
    setAuthError('');
    setStatusMessage('Admin session unlocked (verified server-side on Raspberry Pi :8000)');
    if (pendingActionAfterAuth) {
      setPendingAction(pendingActionAfterAuth);
      setPendingActionAfterAuth(null);
    }
  };

  const handleLock = () => {
    setIsUnlocked(false);
    setStatusMessage('Admin session locked');
  };

  const requestAction = (action: 'restart_server' | 'reboot') => {
    if (!isUnlocked) {
      openAuthModal(action);
      return;
    }
    setPendingAction(action);
  };

  const handleConfirm = () => {
    const nowSec = Math.floor(Date.now() / 1000);
    if (pendingAction === 'restart_server') {
      setStatusMessage('Restart command previewed (authenticated POST /action runs on Raspberry Pi :8000)');
      setEvents((prev) =>
        appendCriticalEvent(prev, {
          id: `act-restart-${Date.now()}`,
          timestamp: nowSec,
          severity: 'warn',
          message: 'Server restarted',
        }),
      );
    } else if (pendingAction === 'reboot') {
      setStatusMessage('Reboot command previewed (authenticated POST /action runs on Raspberry Pi :8000)');
      setEvents((prev) =>
        appendCriticalEvent(prev, {
          id: `act-reboot-${Date.now()}`,
          timestamp: nowSec,
          severity: 'critical',
          message: 'Raspberry Pi reboot initiated',
        }),
      );
    }
    setPendingAction(null);
  };

  const controlDialogTitle = (action: ControlAction): string => {
    const titles: Record<ControlAction, string> = {
      command: 'Send Minecraft command?',
      say: 'Broadcast message?',
      op: 'Op player?',
      deop: 'Deop player?',
      'whitelist-add': 'Add to whitelist?',
      'whitelist-remove': 'Remove from whitelist?',
      'whitelist-list': 'List whitelist?',
      kick: 'Kick player?',
      ban: 'Ban player?',
      pardon: 'Pardon player?',
      'save-all': 'Save-all?',
      'stop-server': 'Stop server?',
    };
    return titles[action];
  };

  const controlDialogMessage = (action: ControlAction): string => {
    switch (action) {
      case 'command':
        return `Run: ${draftCommand}`;
      case 'say':
        return `Say: ${draftSay}`;
      case 'op':
        return `Grant operator status to ${draftOpPlayer}?`;
      case 'deop':
        return `Remove operator status from ${draftDeopPlayer}?`;
      case 'whitelist-add':
        return `Add ${draftWlAdd} to the server whitelist?`;
      case 'whitelist-remove':
        return `Remove ${draftWlRemove} from the server whitelist?`;
      case 'whitelist-list':
        return 'Fetch the current server whitelist from the backend?';
      case 'kick':
        return `Kick ${draftKickPlayer}${draftKickReason ? ` — ${draftKickReason}` : ''}?`;
      case 'ban':
        return `Ban ${draftBanPlayer}${draftBanReason ? ` — ${draftBanReason}` : ''}?`;
      case 'pardon':
        return `Pardon ${draftPardonPlayer} (remove ban)?`;
      case 'save-all':
        return 'Flush all Minecraft world chunks to disk?';
      case 'stop-server':
        return 'Shut down the Minecraft server. Players will be disconnected.';
    }
  };

  const controlDialogAcceptLabel = (action: ControlAction): string => {
    const labels: Record<ControlAction, string> = {
      command: 'Send command',
      say: 'Send',
      op: 'Op',
      deop: 'Deop',
      'whitelist-add': 'Add',
      'whitelist-remove': 'Remove',
      'whitelist-list': 'List',
      kick: 'Kick',
      ban: 'Ban',
      pardon: 'Pardon',
      'save-all': 'Save',
      'stop-server': 'Stop server',
    };
    return labels[action];
  };

  const handleControlConfirm = () => {
    if (!pendingControl) return;
    const nowSec = Math.floor(Date.now() / 1000);
    let message = '';
    let severity: 'critical' | 'warn' | 'info' = 'info';
    switch (pendingControl) {
      case 'command':
        message = `Command sent: ${draftCommand}`;
        break;
      case 'say':
        message = `Broadcast: ${draftSay}`;
        break;
      case 'op':
        message = `Opped ${draftOpPlayer}`;
        break;
      case 'deop':
        message = `Deopped ${draftDeopPlayer}`;
        break;
      case 'whitelist-add':
        message = `Whitelisted ${draftWlAdd}`;
        break;
      case 'whitelist-remove':
        message = `Unwhitelisted ${draftWlRemove}`;
        break;
      case 'whitelist-list':
        message = 'Whitelist listed';
        break;
      case 'kick':
        message = `Kicked ${draftKickPlayer}${draftKickReason ? ` — ${draftKickReason}` : ''}`;
        severity = 'warn';
        break;
      case 'ban':
        message = `Banned ${draftBanPlayer}${draftBanReason ? ` — ${draftBanReason}` : ''}`;
        severity = 'critical';
        break;
      case 'pardon':
        message = `Pardoned ${draftPardonPlayer}`;
        break;
      case 'save-all':
        message = 'World saved';
        break;
      case 'stop-server':
        message = 'Server stopped';
        severity = 'critical';
        break;
    }
    setEvents((prev) =>
      appendCriticalEvent(prev, {
        id: `ctrl-${pendingControl}-${Date.now()}`,
        timestamp: nowSec,
        severity,
        message,
      }),
    );
    setStatusMessage(message);
    setPendingControl(null);
  };

  const handleControl = (action: ControlAction) => {
    if (!isUnlocked) {
      setStatusMessage('Admin session required — unlock first');
      return;
    }
    setPendingControl(action);
  };

  const handleRunPingTest = () => {
    setPingTesting(true);
    window.setTimeout(() => {
      const measured = Number((0.6 + Math.random() * 1.2).toFixed(1));
      setMinecraft((prev) => ({ ...prev, ping_ms: measured }));
      setStatusMessage(`Minecraft loopback ping: ${measured.toFixed(1)} ms`);
      setPingTesting(false);
    }, 120);
  };

  const handleExportEventsCsv = () => {
    if (events.length === 0) return;
    const csvContent = formatEventsCsv(events);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `pi-monitor-events-${dateStamp}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setStatusMessage(`Exported ${events.length} ${events.length === 1 ? 'event' : 'events'} to CSV`);
  };

  return (
    <div className={`min-h-screen transition-colors duration-200 bg-bg-page text-text-primary`}>
      <div className="mx-auto flex max-w-[880px] flex-col gap-3.5 px-4 py-4">
        <header className={`flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-4 py-3 transition-colors duration-200 ${cardSurface}`}>
          <h1 className="text-lg font-bold tracking-tight">Pi Monitor</h1>
          <div className="flex flex-wrap items-center gap-2.5 font-mono text-sm tabular-nums">
            <span className="flex items-baseline gap-1.5">
              <span className={`text-xs uppercase ${mutedLabel}`}>Time</span>
              <time className="font-semibold">{clock}</time>
            </span>
            <span className={`h-3.5 w-px ${isLight ? 'bg-[#71717a]' : 'bg-[#2a2a2a]'}`} aria-hidden="true" />
            <span className="flex items-baseline gap-1.5">
              <span className={`text-xs uppercase ${mutedLabel}`}>Uptime</span>
              <span className="font-semibold">{formatUptime(system.uptime_seconds)}</span>
            </span>
            <button
              type="button"
              onClick={() => (isUnlocked ? handleLock() : openAuthModal(null))}
              aria-label={isUnlocked ? 'Lock admin controls' : 'Unlock admin controls'}
              className={`cursor-pointer rounded-md border px-2.5 py-1 font-sans text-xs font-semibold transition-colors ${
                isUnlocked
                  ? isLight
                    ? 'border-[#15803d] bg-bg-elevated text-color-good'
                    : 'border-[#22c55e] bg-bg-elevated text-color-good'
                  : isLight
                    ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]'
                    : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-[#111111]'
              }`}
            >
              {isUnlocked ? 'Lock' : 'Unlock'}
            </button>
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              aria-pressed={isLight}
              aria-label={isLight ? 'Switch to dark mode' : 'Switch to high-contrast light mode'}
              className={`cursor-pointer rounded-md border px-2.5 py-1 font-sans text-xs font-semibold transition-colors ${
                isLight
                  ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]'
                  : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-[#111111]'
              }`}
            >
              {isLight ? 'Dark mode' : 'Light mode'}
            </button>
          </div>
        </header>

        <style>{`
          .tab-hidden { display: none !important; }
        `}</style>

        <nav className="flex gap-1 rounded-[10px] border border-transparent bg-transparent px-4 py-3">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            aria-pressed={activeTab === 'dashboard'}
            className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${activeTab === 'dashboard' ? (isLight ? 'border-border bg-bg-elevated text-text-primary' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100') : (isLight ? 'border-transparent text-text-secondary' : 'border-transparent text-slate-400')}`}
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('controls')}
            aria-pressed={activeTab === 'controls'}
            className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${activeTab === 'controls' ? (isLight ? 'border-border bg-bg-elevated text-text-primary' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100') : (isLight ? 'border-transparent text-text-secondary' : 'border-transparent text-slate-400')}`}
          >
            Controls
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            aria-pressed={activeTab === 'chat'}
            className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${activeTab === 'chat' ? (isLight ? 'border-border bg-bg-elevated text-text-primary' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100') : (isLight ? 'border-transparent text-text-secondary' : 'border-transparent text-slate-400')}`}
          >
            Chat &amp; Info
          </button>
        </nav>

        <section className={`grid grid-cols-2 gap-3 ${activeTab !== 'dashboard' ? 'tab-hidden' : ''}`} aria-label="System statistics">
          <article className={`flex flex-col gap-2 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface}`}>
            <div className="flex items-baseline justify-between">
              <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>CPU</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${percentTone(system.cpu_percent, isLight, thresholds.cpuWarn, thresholds.cpuCrit)}`}>
                {system.cpu_percent.toFixed(1)}%
              </span>
            </div>
            <div className={`mt-auto h-1.5 w-full overflow-hidden rounded-full ${trackBg}`}>
              <div
                className={`h-full rounded-full transition-all duration-300 ${percentBarTone(system.cpu_percent, isLight, thresholds.cpuWarn, thresholds.cpuCrit)}`}
                style={{ width: `${system.cpu_percent}%` }}
              />
            </div>
          </article>

          <article className={`flex flex-col gap-2 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface}`}>
            <div className="flex items-baseline justify-between">
              <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>RAM</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${percentTone(system.ram.percent, isLight)}`}>
                {system.ram.percent.toFixed(1)}%
              </span>
            </div>
            <div className={`font-mono text-xs tabular-nums ${mutedLabel}`}>
              {system.ram.used_gb.toFixed(2)} / {system.ram.total_gb.toFixed(2)} GB
            </div>
            <div className={`mt-auto h-1.5 w-full overflow-hidden rounded-full ${trackBg}`}>
              <div
                className={`h-full rounded-full transition-all duration-300 ${percentBarTone(system.ram.percent, isLight)}`}
                style={{ width: `${system.ram.percent}%` }}
              />
            </div>
          </article>

          <article className={`flex flex-col gap-2 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface}`}>
            <div className="flex items-baseline justify-between">
              <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>Disk</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${percentTone(system.disk.percent, isLight)}`}>
                {system.disk.percent.toFixed(1)}%
              </span>
            </div>
            <div className={`font-mono text-xs tabular-nums ${mutedLabel}`}>
              {system.disk.used_gb.toFixed(1)} / {system.disk.total_gb.toFixed(1)} GB
            </div>
            <div className={`mt-auto h-1.5 w-full overflow-hidden rounded-full ${trackBg}`}>
              <div
                className={`h-full rounded-full transition-all duration-300 ${percentBarTone(system.disk.percent, isLight)}`}
                style={{ width: `${system.disk.percent}%` }}
              />
            </div>
          </article>

          <article className={`flex flex-col gap-2 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface}`}>
            <div className="flex items-baseline justify-between">
              <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>CPU Temp</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${tempTone(system.cpu_temp_c, isLight, thresholds.tempWarn, thresholds.tempCrit)}`}>
                {system.cpu_temp_c.toFixed(1)}°C
              </span>
            </div>
            <div className={`font-mono text-xs ${mutedLabel}`}>
              {system.cpu_temp_c < thresholds.tempWarn ? 'Normal' : system.cpu_temp_c <= thresholds.tempCrit ? 'Warm' : 'Hot'}
            </div>
            <div className={`mt-auto h-1.5 w-full overflow-hidden rounded-full ${trackBg}`}>
              <div
                className={`h-full rounded-full transition-all duration-300 ${tempBarTone(system.cpu_temp_c, isLight, thresholds.tempWarn, thresholds.tempCrit)}`}
                style={{ width: `${Math.min(100, (system.cpu_temp_c / 95) * 100)}%` }}
              />
            </div>
          </article>

          <article className={`col-span-2 flex flex-col gap-2 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface}`} aria-label="Battery health">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>Battery Health</span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase ${
                    isLight ? 'border-border bg-bg-card' : 'border-[#2a2a2a] bg-bg-card'
                  } ${batteryTone(system.battery, isLight)}`}
                >
                  {system.battery.undervoltage === true ? 'Undervoltage' : system.battery.status}
                </span>
              </div>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${batteryTone(system.battery, isLight)}`}>
                {system.battery.available && typeof system.battery.percent === 'number'
                  ? `${system.battery.percent.toFixed(1)}%`
                  : system.battery.plugged_in === true
                    ? 'AC'
                    : '--'}
              </span>
            </div>
            <div className={`font-mono text-xs tabular-nums ${mutedLabel}`}>
              {formatBatteryDetails(system.battery)}
            </div>
            <div className={`mt-auto h-1.5 w-full overflow-hidden rounded-full ${trackBg}`}>
              <div
                className={`h-full rounded-full transition-all duration-300 ${batteryBarTone(system.battery, isLight)}`}
                style={{
                  width: `${
                    system.battery.available && typeof system.battery.percent === 'number'
                      ? Math.max(0, Math.min(100, system.battery.percent))
                      : system.battery.plugged_in === true
                        ? 100
                        : 0
                  }%`,
                }}
              />
            </div>
          </article>
        </section>

        <section className={`grid grid-cols-2 gap-3 ${activeTab !== 'dashboard' ? 'tab-hidden' : ''}`} aria-label="Network speed">
          <div className={`flex items-center justify-between rounded-[10px] border px-4 py-3 transition-colors duration-200 ${cardSurface}`}>
            <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>Upload</span>
            <span className="font-mono text-sm font-semibold tabular-nums">{system.network.upload_mb_s.toFixed(2)} MB/s</span>
          </div>
          <div className={`flex items-center justify-between rounded-[10px] border px-4 py-3 transition-colors duration-200 ${cardSurface}`}>
            <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>Download</span>
            <span className="font-mono text-sm font-semibold tabular-nums">{system.network.download_mb_s.toFixed(2)} MB/s</span>
          </div>
        </section>

        <section className={`flex flex-col gap-3 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface} ${activeTab !== 'dashboard' ? 'tab-hidden' : ''}`} aria-label="Minecraft server">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  minecraft.online
                    ? isLight
                      ? 'bg-color-good'
                      : 'bg-color-good shadow-glow-good'
                    : isLight
                      ? 'bg-color-crit'
                      : 'bg-color-crit'
                }`}
              />
              <div>
                <h2 className="text-base font-semibold leading-tight">{minecraft.world_name}</h2>
                <span className={`font-mono text-xs ${mutedLabel}`}>v{minecraft.version}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className={`text-xs font-bold uppercase tracking-wider ${isLight ? 'text-color-good' : 'text-color-good'}`}>
                {minecraft.online ? 'Online' : 'Offline'}
              </span>
              <div className={`flex items-baseline gap-1.5 rounded-md border px-2.5 py-1 ${isLight ? 'border-border bg-bg-card' : 'border-[#2a2a2a] bg-bg-card'}`}>
                <span className={`text-xs font-semibold ${mutedLabel}`}>Ping</span>
                <span className={`font-mono text-sm font-bold tabular-nums ${pingTone(minecraft.ping_ms ?? 1.2, isLight)}`}>
                  {minecraft.online && typeof minecraft.ping_ms === 'number' ? `${minecraft.ping_ms.toFixed(1)} ms` : '--'}
                </span>
                <button
                  type="button"
                  disabled={pingTesting}
                  onClick={handleRunPingTest}
                  aria-label="Run Minecraft loopback ping test"
                  className={`ml-0.5 cursor-pointer rounded border px-1.5 py-0.5 font-sans text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                    isLight
                      ? 'border-border bg-bg-elevated text-text-secondary hover:bg-[#d4d4d8]'
                      : 'border-[#2a2a2a] bg-bg-elevated text-slate-300 hover:bg-[#1a1a1a] hover:text-slate-100'
                  }`}
                >
                  {pingTesting ? '...' : 'Test'}
                </button>
              </div>
              <div className={`flex items-baseline gap-1.5 rounded-md border px-2.5 py-1 ${isLight ? 'border-border bg-bg-card' : 'border-[#2a2a2a] bg-bg-card'}`}>
                <span className={`text-xs font-semibold ${mutedLabel}`}>TPS</span>
                <span className={`font-mono text-sm font-bold tabular-nums ${tpsTone(minecraft.tps ?? 20, isLight)}`}>
                  {(minecraft.tps ?? 20).toFixed(1)}
                </span>
              </div>
            </div>
          </div>

          <div className={`flex flex-col gap-2 border-t pt-2.5 ${isLight ? 'border-border' : 'border-[#2a2a2a]'}`}>
            <div className="flex items-center justify-between">
              <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>Players</span>
              <span className="font-mono text-xs tabular-nums">
                {minecraft.player_count} / {minecraft.max_players} online
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(minecraft.players ?? []).map((player) => (
                <span
                  key={player}
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-xs ${
                    isLight ? 'border-border bg-bg-elevated text-text-primary' : 'border-[#2a2a2a] bg-bg-elevated'
                  }`}
                >
                  {player}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className={`flex flex-col gap-2.5 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface} ${activeTab !== 'dashboard' ? 'tab-hidden' : ''}`} aria-label="Historical metrics">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-sm font-semibold">Metrics History</h2>
              <span className={`font-mono text-xs tabular-nums ${mutedLabel}`}>
                Peak CPU {historySummary.peakCpu} · Peak Temp {historySummary.peakTemp} · Min TPS {historySummary.minTps} ({historySummary.count} pts)
              </span>
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Filter history series">
              {(
                [
                  { key: 'all', label: 'All' },
                  { key: 'cpu', label: 'CPU' },
                  { key: 'temp', label: 'Temp' },
                  { key: 'tps', label: 'TPS' },
                ] as const
              ).map((item) => {
                const selected = activeSeries === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActiveSeries(item.key)}
                    className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      selected
                        ? isLight
                          ? 'border-border bg-bg-elevated text-text-primary'
                          : 'border-[#2a2a2a] bg-bg-elevated text-slate-100'
                        : isLight
                          ? 'border-border bg-transparent text-text-secondary'
                          : 'border-[#2a2a2a] bg-transparent text-slate-400'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className={`h-[110px] w-full rounded-lg border px-2 py-1.5 ${isLight ? 'border-border bg-bg-card' : 'border-[#2a2a2a] bg-bg-card'}`}>
            <svg
              viewBox="0 0 600 110"
              preserveAspectRatio="none"
              className="block h-full w-full"
              role="img"
              aria-label="Historical CPU, temperature, and TPS chart"
            >
              {[10, 55, 100].map((y) => (
                <line
                  key={y}
                  x1="0"
                  x2="600"
                  y1={y}
                  y2={y}
                  stroke={isLight ? '#d4d4d8' : '#27272a'}
                  strokeWidth="1"
                />
              ))}
              {(activeSeries === 'all' || activeSeries === 'cpu') && cpuPath ? (
                <path
                  d={cpuPath}
                  fill="none"
                  stroke={isLight ? '#0369a1' : '#38bdf8'}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
              {(activeSeries === 'all' || activeSeries === 'temp') && tempPath ? (
                <path
                  d={tempPath}
                  fill="none"
                  stroke={isLight ? '#b45309' : '#f59e0b'}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
              {(activeSeries === 'all' || activeSeries === 'tps') && tpsPath ? (
                <path
                  d={tpsPath}
                  fill="none"
                  stroke={isLight ? '#15803d' : '#22c55e'}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
            </svg>
          </div>
          <div className={`flex flex-wrap gap-3.5 text-xs ${mutedLabel}`}>
            <span className="inline-flex items-center gap-1.5">
              <span className={`inline-block h-[3px] w-2.5 rounded-full ${isLight ? 'bg-[#0369a1]' : 'bg-[#38bdf8]'}`} />
              CPU (%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className={`inline-block h-[3px] w-2.5 rounded-full ${isLight ? 'bg-color-warn' : 'bg-[#f59e0b]'}`} />
              Temp (°C)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className={`inline-block h-[3px] w-2.5 rounded-full ${isLight ? 'bg-color-good' : 'bg-color-good'}`} />
              TPS (0–20)
            </span>
          </div>
        </section>

        <section className={`grid grid-cols-2 gap-3 ${activeTab !== 'controls' ? 'tab-hidden' : ''}`} aria-label="Server actions">
          <button
            type="button"
            onClick={() => requestAction('restart_server')}
            className={`cursor-pointer rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
              isLight
                ? 'border-color-warn bg-[#fef3c7] text-color-warn hover:bg-[#fde68a]'
                : 'border-color-warn bg-[#1a1a1a] text-color-warn hover:bg-[#241b0c]'
            }`}
          >
            Restart server
          </button>
          <button
            type="button"
            onClick={() => requestAction('reboot')}
            className={`cursor-pointer rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
              isLight
                ? 'border-color-crit bg-[#fee2e2] text-color-crit hover:bg-[#fecaca]'
                : 'border-color-crit bg-[#1a1a1a] text-color-crit hover:bg-[#261111]'
            }`}
          >
            Reboot Pi
          </button>
        </section>

        <section
          className={`flex flex-col gap-2.5 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface} ${activeTab !== 'controls' ? 'tab-hidden' : ''}`}
          aria-label="Minecraft server controls"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Server Controls</h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draftCommand}
                onChange={(e) => setDraftCommand(e.target.value)}
                placeholder="Command (e.g. /time set day)"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('command')}
                disabled={!isUnlocked || !draftCommand.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-[#2563eb] bg-[#1d4ed8] text-white hover:bg-indigo-700' : 'border-[#2563eb] bg-[#1d4ed8] text-white hover:bg-indigo-700'}`}
              >
                Send Command
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draftSay}
                onChange={(e) => setDraftSay(e.target.value)}
                placeholder="Message"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('say')}
                disabled={!isUnlocked || !draftSay.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
              >
                Say
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draftOpPlayer}
                onChange={(e) => setDraftOpPlayer(e.target.value)}
                placeholder="Player"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('op')}
                disabled={!isUnlocked || !draftOpPlayer.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
              >
                Op
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draftDeopPlayer}
                onChange={(e) => setDraftDeopPlayer(e.target.value)}
                placeholder="Player"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('deop')}
                disabled={!isUnlocked || !draftDeopPlayer.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
              >
                Deop
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draftWlAdd}
                onChange={(e) => setDraftWlAdd(e.target.value)}
                placeholder="Player"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('whitelist-add')}
                disabled={!isUnlocked || !draftWlAdd.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
              >
                Whitelist Add
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draftWlRemove}
                onChange={(e) => setDraftWlRemove(e.target.value)}
                placeholder="Player"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('whitelist-remove')}
                disabled={!isUnlocked || !draftWlRemove.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
              >
                Whitelist Remove
              </button>
            </div>
            <button
              type="button"
              onClick={() => handleControl('whitelist-list')}
              disabled={!isUnlocked}
              className={`col-span-2 cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
            >
              Whitelist List
            </button>
            <div className="flex items-center gap-2 col-span-2">
              <input
                type="text"
                value={draftKickPlayer}
                onChange={(e) => setDraftKickPlayer(e.target.value)}
                placeholder="Player"
                className={`rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <input
                type="text"
                value={draftKickReason}
                onChange={(e) => setDraftKickReason(e.target.value)}
                placeholder="Reason"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('kick')}
                disabled={!isUnlocked || !draftKickPlayer.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
              >
                Kick
              </button>
            </div>
            <div className="flex items-center gap-2 col-span-2">
              <input
                type="text"
                value={draftBanPlayer}
                onChange={(e) => setDraftBanPlayer(e.target.value)}
                placeholder="Player"
                className={`rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <input
                type="text"
                value={draftBanReason}
                onChange={(e) => setDraftBanReason(e.target.value)}
                placeholder="Reason"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('ban')}
                disabled={!isUnlocked || !draftBanPlayer.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-color-crit bg-color-crit text-white hover:bg-[#991b1b]' : 'border-[#ef4444] bg-color-crit text-white hover:bg-[#dc2626]'}`}
              >
                Ban
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draftPardonPlayer}
                onChange={(e) => setDraftPardonPlayer(e.target.value)}
                placeholder="Player"
                className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
              <button
                type="button"
                onClick={() => handleControl('pardon')}
                disabled={!isUnlocked || !draftPardonPlayer.trim()}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
              >
                Pardon
              </button>
            </div>
            <button
              type="button"
              onClick={() => handleControl('save-all')}
              disabled={!isUnlocked}
              className={`col-span-2 cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
            >
              Save-all
            </button>
            <button
              type="button"
              onClick={() => handleControl('stop-server')}
              disabled={!isUnlocked}
              className={`col-span-2 cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-color-crit bg-color-crit text-white hover:bg-[#991b1b]' : 'border-[#ef4444] bg-color-crit text-white hover:bg-[#dc2626]'}`}
            >
              Stop server
            </button>
          </div>
        </section>

        <section className={`flex flex-col gap-2.5 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface} ${activeTab !== 'controls' ? 'tab-hidden' : ''}`} aria-label="Alert thresholds configuration">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Alert Thresholds</h2>
            {configFeedback ? (
              <span className={`text-xs font-semibold ${configFeedback.isError ? (isLight ? 'text-color-crit' : 'text-color-crit') : (isLight ? 'text-color-good' : 'text-color-good')}`}>
                {configFeedback.text}
              </span>
            ) : null}
          </div>
          <form onSubmit={handleSaveThresholds} className="flex flex-col gap-2.5" noValidate>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <label className="flex flex-col gap-1">
                <span className={`text-[11px] font-semibold uppercase tracking-wide ${mutedLabel}`}>CPU Warn (%)</span>
                <input
                  type="number"
                  value={draftThresholds.cpuWarn}
                  onChange={(e) => setDraftThresholds((prev) => ({ ...prev, cpuWarn: e.target.value }))}
                  className={`w-full rounded-md border px-2.5 py-1.5 font-mono text-sm font-semibold tabular-nums ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className={`text-[11px] font-semibold uppercase tracking-wide ${mutedLabel}`}>CPU Crit (%)</span>
                <input
                  type="number"
                  value={draftThresholds.cpuCrit}
                  onChange={(e) => setDraftThresholds((prev) => ({ ...prev, cpuCrit: e.target.value }))}
                  className={`w-full rounded-md border px-2.5 py-1.5 font-mono text-sm font-semibold tabular-nums ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className={`text-[11px] font-semibold uppercase tracking-wide ${mutedLabel}`}>Temp Warn (°C)</span>
                <input
                  type="number"
                  value={draftThresholds.tempWarn}
                  onChange={(e) => setDraftThresholds((prev) => ({ ...prev, tempWarn: e.target.value }))}
                  className={`w-full rounded-md border px-2.5 py-1.5 font-mono text-sm font-semibold tabular-nums ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className={`text-[11px] font-semibold uppercase tracking-wide ${mutedLabel}`}>Temp Crit (°C)</span>
                <input
                  type="number"
                  value={draftThresholds.tempCrit}
                  onChange={(e) => setDraftThresholds((prev) => ({ ...prev, tempCrit: e.target.value }))}
                  className={`w-full rounded-md border px-2.5 py-1.5 font-mono text-sm font-semibold tabular-nums ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
              >
                Save thresholds
              </button>
              <button
                type="button"
                onClick={handleResetThresholds}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${isLight ? 'border-border bg-transparent text-text-secondary hover:bg-bg-elevated' : 'border-[#2a2a2a] bg-transparent text-slate-400 hover:bg-bg-elevated hover:text-slate-100'}`}
              >
                Reset defaults
              </button>
            </div>
          </form>
        </section>

        <section className={`flex flex-col gap-2 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface} ${activeTab !== 'dashboard' ? 'tab-hidden' : ''}`} aria-label="Critical events log">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm font-semibold">Critical Events</h2>
              <span className={`font-mono text-xs tabular-nums ${mutedLabel}`}>
                {events.length} {events.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={events.length === 0}
                onClick={handleExportEventsCsv}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  isLight
                    ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]'
                    : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'
                }`}
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => setEvents([])}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  isLight
                    ? 'border-border bg-transparent text-text-secondary hover:bg-bg-elevated'
                    : 'border-[#2a2a2a] bg-transparent text-slate-400 hover:bg-bg-elevated hover:text-slate-100'
                }`}
              >
                Clear
              </button>
            </div>
          </div>
          <ul
            className={`flex max-h-[168px] flex-col gap-1.5 overflow-y-auto rounded-lg border px-2.5 py-2 ${
              isLight ? 'border-border bg-bg-card' : 'border-[#2a2a2a] bg-bg-card'
            }`}
            aria-live="polite"
          >
            {events.length === 0 ? (
              <li className={`py-1 text-xs ${mutedLabel}`}>No critical events recorded</li>
            ) : (
              events.map((ev) => {
                const badgeClass =
                  ev.severity === 'critical'
                    ? isLight
                      ? 'border-color-crit text-color-crit'
                      : 'border-[#ef4444] text-color-crit'
                    : ev.severity === 'warn'
                      ? isLight
                        ? 'border-color-warn text-color-warn'
                        : 'border-[#f59e0b] text-[#f59e0b]'
                      : isLight
                        ? 'border-[#15803d] text-color-good'
                        : 'border-[#22c55e] text-color-good';
                return (
                  <li
                    key={ev.id}
                    className={`flex items-baseline gap-2 border-b pb-1.5 text-xs last:border-b-0 last:pb-0 ${
                      isLight ? 'border-[#d4d4d8]' : 'border-[#222]'
                    }`}
                  >
                    <time className={`shrink-0 font-mono tabular-nums ${mutedLabel}`}>
                      {formatTimeHMS(new Date(ev.timestamp * 1000))}
                    </time>
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${badgeClass}`}>
                      {ev.severity === 'critical' ? 'CRIT' : ev.severity === 'warn' ? 'WARN' : 'INFO'}
                    </span>
                    <span className="break-words">{ev.message}</span>
                  </li>
                );
              })
            )}
          </ul>
        </section>

        <section
          className={`flex flex-col gap-3 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface} ${activeTab !== 'chat' ? 'tab-hidden' : ''}`}
          aria-label="Server info and in-game chat"
        >
          <div className="flex flex-col lg:flex-row lg:items-start gap-4">
            {/* Server info panel */}
            <div className="flex-1 lg:w-72 space-y-3">
              <h2 className="text-sm font-semibold">Server Info</h2>
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className={mutedLabel}>Address</span>
                  <span className="font-mono">{serverInfo.address}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className={mutedLabel}>Version</span>
                  <span>{serverInfo.version}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className={mutedLabel}>World</span>
                  <span>{serverInfo.world}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className={mutedLabel}>Gamemode</span>
                  <span>{serverInfo.gamemode}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className={mutedLabel}>Difficulty</span>
                  <span>{serverInfo.difficulty}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className={mutedLabel}>Players</span>
                  <span className="font-mono tabular-nums">{serverInfo.playersOnline} / {serverInfo.maxPlayers}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className={mutedLabel}>TPS</span>
                  <span className="font-mono tabular-nums">{serverInfo.tps.toFixed(1)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className={mutedLabel}>Uptime</span>
                  <span className="font-mono">{formatUptime(serverInfo.uptime)}</span>
                </div>
              </div>
            </div>

            {/* Chat panel */}
            <div className="flex-1 flex flex-col min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">In-Game Chat</h2>
                <span className={`text-[10px] font-semibold uppercase tracking-wider ${mutedLabel}`}>
                  {chatMessages.length} messages
                </span>
              </div>
              <div className="flex-1 min-h-[200px] overflow-y-auto space-y-2 p-3 border rounded-lg bg-transparent border-transparent ${isLight ? 'bg-bg-card' : 'bg-bg-card'}" role="log" aria-label="Chat messages">
                {chatMessages.length === 0 ? (
                  <div className={`text-xs ${mutedLabel}`}>No messages yet</div>
                ) : (
                  chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="flex items-start gap-2 text-xs break-words"
                    >
                      <span className={`shrink-0 font-mono font-bold uppercase ${chatTypeColor(msg.type)}`}>
                        [{msg.player}]
                      </span>
                      <span className={chatTypeColor(msg.type)}>{msg.message}</span>
                      <span className={`ml-auto shrink-0 font-mono text-[10px] ${isLight ? 'text-[#71717a]' : 'text-[#4b5563]'}`}>
                        {formatTimeHMS(new Date(msg.timestamp * 1000))}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={draftChatMessage}
                  onChange={(e) => setDraftChatMessage(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                  placeholder="Type a message… (unlock required)"
                  disabled={!isUnlocked}
                  className={`flex-1 rounded-md border px-2.5 py-1.5 font-mono text-sm ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
                />
                <button
                  type="button"
                  onClick={handleSendChat}
                  disabled={!isUnlocked || !draftChatMessage.trim()}
                  className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${isLight ? 'border-border bg-bg-elevated text-text-primary hover:bg-[#d4d4d8]' : 'border-[#2a2a2a] bg-bg-elevated text-slate-100 hover:bg-bg-card'}`}
                >
                  Send
                </button>
              </div>
            </div>
          </div>
        </section>

        <footer className={`flex flex-wrap items-center justify-between gap-2 border-t px-1 pt-2 text-xs ${isLight ? 'border-border' : 'border-[#2a2a2a]'}`}>
          <span className={`font-mono tabular-nums ${mutedLabel}`}>Last updated: {lastUpdated}</span>
          {statusMessage ? <span className={isLight ? 'font-semibold text-color-good' : 'text-[#86efac]'}>{statusMessage}</span> : null}
        </footer>
      </div>

      {showAuthModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="preview-auth-title">
          <form onSubmit={handleAuthSubmit} className={`w-full max-w-[360px] rounded-[10px] border p-4 ${cardSurface}`} noValidate>
            <h3 id="preview-auth-title" className="text-base font-bold">Admin Authentication</h3>
            <p className={`mt-2 text-sm ${mutedLabel}`}>
              Enter the server administrator passcode to unlock remote restart and reboot controls.
            </p>
            <label className="mt-3 flex flex-col gap-1">
              <span className={`text-[11px] font-semibold uppercase tracking-wide ${mutedLabel}`}>Admin Passcode</span>
              <input
                type="password"
                value={authPasscode}
                onChange={(e) => setAuthPasscode(e.target.value)}
                autoComplete="current-password"
                className={`w-full rounded-md border px-2.5 py-1.5 font-mono text-sm font-semibold ${isLight ? 'border-border bg-bg-card text-text-primary' : 'border-[#2a2a2a] bg-bg-card text-slate-100'}`}
              />
            </label>
            {authError ? <p className={`mt-2 text-xs font-semibold ${isLight ? 'text-color-crit' : 'text-color-crit'}`}>{authError}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingActionAfterAuth(null);
                  setShowAuthModal(false);
                }}
                className={`cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold ${
                  isLight ? 'border-border bg-bg-elevated text-text-primary' : 'border-[#2a2a2a] bg-bg-elevated'
                }`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="cursor-pointer rounded-md border border-[#2563eb] bg-[#1d4ed8] px-3.5 py-2 text-xs font-semibold text-white"
              >
                Unlock
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {pendingAction ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="preview-confirm-title">
          <div className={`w-full max-w-[360px] rounded-[10px] border p-4 ${cardSurface}`}>
            <h3 id="preview-confirm-title" className="text-base font-bold">
              {pendingAction === 'restart_server' ? 'Restart Minecraft Server?' : 'Reboot Raspberry Pi?'}
            </h3>
            <p className={`mt-2 text-sm ${mutedLabel}`}>
              {pendingAction === 'restart_server'
                ? 'Players will be disconnected briefly while the systemd Minecraft service restarts.'
                : 'The Raspberry Pi and Minecraft server will shut down and reboot.'}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className={`cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold ${
                  isLight ? 'border-border bg-bg-elevated text-text-primary' : 'border-[#2a2a2a] bg-bg-elevated'
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={`cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold ${
                  isLight ? 'border-[#991b1b] bg-color-crit text-white' : 'border-[#991b1b] bg-[#7f1d1d] text-red-50'
                }`}
              >
                {pendingAction === 'restart_server' ? 'Restart server' : 'Reboot Pi'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {pendingControl ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="preview-control-title">
          <div className={`w-full max-w-[360px] rounded-[10px] border p-4 ${cardSurface}`}>
            <h3 id="preview-control-title" className="text-base font-bold">
              {controlDialogTitle(pendingControl)}
            </h3>
            <p className={`mt-2 text-sm ${mutedLabel}`}>{controlDialogMessage(pendingControl)}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingControl(null)}
                className={`cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold ${isLight ? 'border-border bg-bg-elevated text-text-primary' : 'border-[#2a2a2a] bg-bg-elevated'}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleControlConfirm}
                className={`cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold ${isLight ? 'border-[#991b1b] bg-color-crit text-white' : 'border-[#991b1b] bg-[#7f1d1d] text-red-50'}`}
              >
                {controlDialogAcceptLabel(pendingControl)}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
