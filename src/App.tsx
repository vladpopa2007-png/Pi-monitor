/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';

interface SystemStats {
  cpu_percent: number;
  ram: { used_gb: number; total_gb: number; percent: number };
  disk: { used_gb: number; total_gb: number; percent: number };
  cpu_temp_c: number;
  network: { upload_mb_s: number; download_mb_s: number };
  uptime_seconds: number;
}

interface MinecraftStats {
  online: boolean;
  player_count?: number;
  max_players?: number;
  players?: string[];
  tps?: number;
  version?: string;
  world_name?: string;
}

function formatTimeHMS(date: Date): string {
  return date.toTimeString().slice(0, 8);
}

function formatUptime(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${totalSeconds % 60}s`;
}

function percentTone(percent: number, isLight: boolean): string {
  if (percent < 60) return isLight ? 'text-[#15803d]' : 'text-[#22c55e]';
  if (percent <= 80) return isLight ? 'text-[#b45309]' : 'text-[#f59e0b]';
  return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
}

function percentBarTone(percent: number, isLight: boolean): string {
  if (percent < 60) return isLight ? 'bg-[#15803d]' : 'bg-[#22c55e]';
  if (percent <= 80) return isLight ? 'bg-[#b45309]' : 'bg-[#f59e0b]';
  return isLight ? 'bg-[#b91c1c]' : 'bg-[#ef4444]';
}

function tempTone(temp: number, isLight: boolean): string {
  if (temp < 60) return isLight ? 'text-[#15803d]' : 'text-[#22c55e]';
  if (temp <= 75) return isLight ? 'text-[#b45309]' : 'text-[#f59e0b]';
  return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
}

function tempBarTone(temp: number, isLight: boolean): string {
  if (temp < 60) return isLight ? 'bg-[#15803d]' : 'bg-[#22c55e]';
  if (temp <= 75) return isLight ? 'bg-[#b45309]' : 'bg-[#f59e0b]';
  return isLight ? 'bg-[#b91c1c]' : 'bg-[#ef4444]';
}

function tpsTone(tps: number, isLight: boolean): string {
  if (tps >= 18) return isLight ? 'text-[#15803d]' : 'text-[#22c55e]';
  if (tps >= 15) return isLight ? 'text-[#b45309]' : 'text-[#f59e0b]';
  return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return window.localStorage.getItem('pi-monitor-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [clock, setClock] = useState(() => formatTimeHMS(new Date()));
  const [lastUpdated, setLastUpdated] = useState(() => formatTimeHMS(new Date()));
  const [pendingAction, setPendingAction] = useState<'restart_server' | 'reboot' | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  const [system, setSystem] = useState<SystemStats>({
    cpu_percent: 34.2,
    ram: { used_gb: 3.62, total_gb: 7.82, percent: 46.3 },
    disk: { used_gb: 21.8, total_gb: 59.8, percent: 36.5 },
    cpu_temp_c: 50.4,
    network: { upload_mb_s: 0.84, download_mb_s: 0.31 },
    uptime_seconds: 312450,
  });

  const [minecraft] = useState<MinecraftStats>({
    online: true,
    player_count: 3,
    max_players: 20,
    players: ['Steve', 'Alex', 'Herobrine'],
    tps: 19.9,
    version: '1.20.4',
    world_name: 'survival_smp',
  });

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
        return {
          ...prev,
          cpu_percent: cpu,
          ram: { ...prev.ram, used_gb: ramUsed, percent: ramPercent },
          cpu_temp_c: temp,
          network: {
            upload_mb_s: Number(Math.max(0.05, Math.random() * 2.2).toFixed(2)),
            download_mb_s: Number(Math.max(0.05, Math.random() * 1.4).toFixed(2)),
          },
          uptime_seconds: prev.uptime_seconds + 5,
        };
      });
      setLastUpdated(formatTimeHMS(new Date()));
    }, 5000);

    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(statsTimer);
    };
  }, []);

  const isLight = theme === 'light';
  const cardSurface = isLight ? 'border-[#71717a] bg-white' : 'border-[#2a2a2a] bg-[#1a1a1a]';
  const mutedLabel = isLight ? 'text-[#27272a]' : 'text-slate-400';
  const trackBg = isLight ? 'bg-[#d4d4d8]' : 'bg-[#262626]';

  const handleConfirm = () => {
    if (pendingAction === 'restart_server') {
      setStatusMessage('Restart command previewed (live endpoint runs on Raspberry Pi :8000)');
    } else if (pendingAction === 'reboot') {
      setStatusMessage('Reboot command previewed (live endpoint runs on Raspberry Pi :8000)');
    }
    setPendingAction(null);
  };

  return (
    <div className={`min-h-screen transition-colors duration-200 ${isLight ? 'bg-[#f4f4f5] text-[#09090b]' : 'bg-[#111] text-slate-100'}`}>
      <div className="mx-auto flex max-w-[880px] flex-col gap-3.5 px-4 py-4">
        <header className={`flex items-center justify-between gap-3 rounded-[10px] border px-4 py-3 transition-colors duration-200 ${cardSurface}`}>
          <h1 className="text-lg font-bold tracking-tight">Pi Monitor</h1>
          <div className="flex items-center gap-3 font-mono text-sm tabular-nums">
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
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              aria-pressed={isLight}
              aria-label={isLight ? 'Switch to dark mode' : 'Switch to high-contrast light mode'}
              className={`cursor-pointer rounded-md border px-2.5 py-1 font-sans text-xs font-semibold transition-colors ${
                isLight
                  ? 'border-[#71717a] bg-[#e4e4e7] text-[#09090b] hover:bg-[#d4d4d8]'
                  : 'border-[#2a2a2a] bg-[#222222] text-slate-100 hover:bg-[#111111]'
              }`}
            >
              {isLight ? 'Dark mode' : 'Light mode'}
            </button>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3" aria-label="System statistics">
          <article className={`flex flex-col gap-2 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface}`}>
            <div className="flex items-baseline justify-between">
              <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>CPU</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${percentTone(system.cpu_percent, isLight)}`}>
                {system.cpu_percent.toFixed(1)}%
              </span>
            </div>
            <div className={`mt-auto h-1.5 w-full overflow-hidden rounded-full ${trackBg}`}>
              <div
                className={`h-full rounded-full transition-all duration-300 ${percentBarTone(system.cpu_percent, isLight)}`}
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
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${tempTone(system.cpu_temp_c, isLight)}`}>
                {system.cpu_temp_c.toFixed(1)}°C
              </span>
            </div>
            <div className={`font-mono text-xs ${mutedLabel}`}>
              {system.cpu_temp_c < 60 ? 'Normal' : system.cpu_temp_c <= 75 ? 'Warm' : 'Hot'}
            </div>
            <div className={`mt-auto h-1.5 w-full overflow-hidden rounded-full ${trackBg}`}>
              <div
                className={`h-full rounded-full transition-all duration-300 ${tempBarTone(system.cpu_temp_c, isLight)}`}
                style={{ width: `${Math.min(100, (system.cpu_temp_c / 95) * 100)}%` }}
              />
            </div>
          </article>
        </section>

        <section className="grid grid-cols-2 gap-3" aria-label="Network speed">
          <div className={`flex items-center justify-between rounded-[10px] border px-4 py-3 transition-colors duration-200 ${cardSurface}`}>
            <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>Upload</span>
            <span className="font-mono text-sm font-semibold tabular-nums">{system.network.upload_mb_s.toFixed(2)} MB/s</span>
          </div>
          <div className={`flex items-center justify-between rounded-[10px] border px-4 py-3 transition-colors duration-200 ${cardSurface}`}>
            <span className={`text-xs font-semibold uppercase tracking-wider ${mutedLabel}`}>Download</span>
            <span className="font-mono text-sm font-semibold tabular-nums">{system.network.download_mb_s.toFixed(2)} MB/s</span>
          </div>
        </section>

        <section className={`flex flex-col gap-3 rounded-[10px] border px-4 py-3.5 transition-colors duration-200 ${cardSurface}`} aria-label="Minecraft server">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  minecraft.online
                    ? isLight
                      ? 'bg-[#15803d]'
                      : 'bg-[#22c55e] shadow-[0_0_8px_rgba(34,197,94,0.55)]'
                    : isLight
                      ? 'bg-[#b91c1c]'
                      : 'bg-[#ef4444]'
                }`}
              />
              <div>
                <h2 className="text-base font-semibold leading-tight">{minecraft.world_name}</h2>
                <span className={`font-mono text-xs ${mutedLabel}`}>v{minecraft.version}</span>
              </div>
            </div>
            <div className="flex items-center gap-3.5">
              <span className={`text-xs font-bold uppercase tracking-wider ${isLight ? 'text-[#15803d]' : 'text-[#22c55e]'}`}>
                {minecraft.online ? 'Online' : 'Offline'}
              </span>
              <div className={`flex items-baseline gap-1.5 rounded-md border px-2.5 py-1 ${isLight ? 'border-[#71717a] bg-[#f4f4f5]' : 'border-[#2a2a2a] bg-[#111]'}`}>
                <span className={`text-xs font-semibold ${mutedLabel}`}>TPS</span>
                <span className={`font-mono text-sm font-bold tabular-nums ${tpsTone(minecraft.tps ?? 20, isLight)}`}>
                  {(minecraft.tps ?? 20).toFixed(1)}
                </span>
              </div>
            </div>
          </div>

          <div className={`flex flex-col gap-2 border-t pt-2.5 ${isLight ? 'border-[#71717a]' : 'border-[#2a2a2a]'}`}>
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
                    isLight ? 'border-[#71717a] bg-[#e4e4e7] text-[#09090b]' : 'border-[#2a2a2a] bg-[#222]'
                  }`}
                >
                  {player}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3" aria-label="Server actions">
          <button
            type="button"
            onClick={() => setPendingAction('restart_server')}
            className={`cursor-pointer rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
              isLight
                ? 'border-[#b45309] bg-[#fef3c7] text-[#78350f] hover:bg-[#fde68a]'
                : 'border-[#4a3714] bg-[#1a1a1a] text-[#fbbf24] hover:bg-[#241b0c]'
            }`}
          >
            Restart server
          </button>
          <button
            type="button"
            onClick={() => setPendingAction('reboot')}
            className={`cursor-pointer rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
              isLight
                ? 'border-[#b91c1c] bg-[#fee2e2] text-[#7f1d1d] hover:bg-[#fecaca]'
                : 'border-[#4c1d1d] bg-[#1a1a1a] text-[#f87171] hover:bg-[#261111]'
            }`}
          >
            Reboot Pi
          </button>
        </section>

        <footer className={`flex flex-wrap items-center justify-between gap-2 border-t px-1 pt-2 text-xs ${isLight ? 'border-[#71717a]' : 'border-[#2a2a2a]'}`}>
          <span className={`font-mono tabular-nums ${mutedLabel}`}>Last updated: {lastUpdated}</span>
          {statusMessage ? <span className={isLight ? 'font-semibold text-[#15803d]' : 'text-[#86efac]'}>{statusMessage}</span> : null}
        </footer>
      </div>

      {pendingAction ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className={`w-full max-w-[360px] rounded-[10px] border p-4 ${cardSurface}`}>
            <h3 className="text-base font-bold">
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
                  isLight ? 'border-[#71717a] bg-[#e4e4e7] text-[#09090b]' : 'border-[#2a2a2a] bg-[#222]'
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={`cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold ${
                  isLight ? 'border-[#991b1b] bg-[#b91c1c] text-white' : 'border-[#991b1b] bg-[#7f1d1d] text-red-50'
                }`}
              >
                {pendingAction === 'restart_server' ? 'Restart server' : 'Reboot Pi'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
