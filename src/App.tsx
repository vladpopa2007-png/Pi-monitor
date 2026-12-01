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

function percentTone(percent: number): string {
  if (percent < 60) return 'text-[#22c55e]';
  if (percent <= 80) return 'text-[#f59e0b]';
  return 'text-[#ef4444]';
}

function percentBarTone(percent: number): string {
  if (percent < 60) return 'bg-[#22c55e]';
  if (percent <= 80) return 'bg-[#f59e0b]';
  return 'bg-[#ef4444]';
}

function tempTone(temp: number): string {
  if (temp < 60) return 'text-[#22c55e]';
  if (temp <= 75) return 'text-[#f59e0b]';
  return 'text-[#ef4444]';
}

function tempBarTone(temp: number): string {
  if (temp < 60) return 'bg-[#22c55e]';
  if (temp <= 75) return 'bg-[#f59e0b]';
  return 'bg-[#ef4444]';
}

function tpsTone(tps: number): string {
  if (tps >= 18) return 'text-[#22c55e]';
  if (tps >= 15) return 'text-[#f59e0b]';
  return 'text-[#ef4444]';
}

export default function App() {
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

  const handleConfirm = () => {
    if (pendingAction === 'restart_server') {
      setStatusMessage('Restart command previewed (live endpoint runs on Raspberry Pi :8000)');
    } else if (pendingAction === 'reboot') {
      setStatusMessage('Reboot command previewed (live endpoint runs on Raspberry Pi :8000)');
    }
    setPendingAction(null);
  };

  return (
    <div className="min-h-screen bg-[#111] text-slate-100">
      <div className="mx-auto flex max-w-[880px] flex-col gap-3.5 px-4 py-4">
        <header className="flex items-center justify-between gap-3 rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] px-4 py-3">
          <h1 className="text-lg font-bold tracking-tight">Pi Monitor</h1>
          <div className="flex items-center gap-3.5 font-mono text-sm tabular-nums">
            <span className="flex items-baseline gap-1.5">
              <span className="text-xs uppercase text-slate-400">Time</span>
              <time className="font-semibold">{clock}</time>
            </span>
            <span className="h-3.5 w-px bg-[#2a2a2a]" aria-hidden="true" />
            <span className="flex items-baseline gap-1.5">
              <span className="text-xs uppercase text-slate-400">Uptime</span>
              <span className="font-semibold">{formatUptime(system.uptime_seconds)}</span>
            </span>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3" aria-label="System statistics">
          <article className="flex flex-col gap-2 rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] px-4 py-3.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">CPU</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${percentTone(system.cpu_percent)}`}>
                {system.cpu_percent.toFixed(1)}%
              </span>
            </div>
            <div className="mt-auto h-1.5 w-full overflow-hidden rounded-full bg-[#262626]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${percentBarTone(system.cpu_percent)}`}
                style={{ width: `${system.cpu_percent}%` }}
              />
            </div>
          </article>

          <article className="flex flex-col gap-2 rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] px-4 py-3.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">RAM</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${percentTone(system.ram.percent)}`}>
                {system.ram.percent.toFixed(1)}%
              </span>
            </div>
            <div className="font-mono text-xs text-slate-400 tabular-nums">
              {system.ram.used_gb.toFixed(2)} / {system.ram.total_gb.toFixed(2)} GB
            </div>
            <div className="mt-auto h-1.5 w-full overflow-hidden rounded-full bg-[#262626]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${percentBarTone(system.ram.percent)}`}
                style={{ width: `${system.ram.percent}%` }}
              />
            </div>
          </article>

          <article className="flex flex-col gap-2 rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] px-4 py-3.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Disk</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${percentTone(system.disk.percent)}`}>
                {system.disk.percent.toFixed(1)}%
              </span>
            </div>
            <div className="font-mono text-xs text-slate-400 tabular-nums">
              {system.disk.used_gb.toFixed(1)} / {system.disk.total_gb.toFixed(1)} GB
            </div>
            <div className="mt-auto h-1.5 w-full overflow-hidden rounded-full bg-[#262626]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${percentBarTone(system.disk.percent)}`}
                style={{ width: `${system.disk.percent}%` }}
              />
            </div>
          </article>

          <article className="flex flex-col gap-2 rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] px-4 py-3.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">CPU Temp</span>
              <span className={`font-mono text-xl font-bold tabular-nums transition-colors duration-300 ${tempTone(system.cpu_temp_c)}`}>
                {system.cpu_temp_c.toFixed(1)}°C
              </span>
            </div>
            <div className="font-mono text-xs text-slate-400">
              {system.cpu_temp_c < 60 ? 'Normal' : system.cpu_temp_c <= 75 ? 'Warm' : 'Hot'}
            </div>
            <div className="mt-auto h-1.5 w-full overflow-hidden rounded-full bg-[#262626]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${tempBarTone(system.cpu_temp_c)}`}
                style={{ width: `${Math.min(100, (system.cpu_temp_c / 95) * 100)}%` }}
              />
            </div>
          </article>
        </section>

        <section className="grid grid-cols-2 gap-3" aria-label="Network speed">
          <div className="flex items-center justify-between rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Upload</span>
            <span className="font-mono text-sm font-semibold tabular-nums">{system.network.upload_mb_s.toFixed(2)} MB/s</span>
          </div>
          <div className="flex items-center justify-between rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Download</span>
            <span className="font-mono text-sm font-semibold tabular-nums">{system.network.download_mb_s.toFixed(2)} MB/s</span>
          </div>
        </section>

        <section className="flex flex-col gap-3 rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] px-4 py-3.5" aria-label="Minecraft server">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  minecraft.online ? 'bg-[#22c55e] shadow-[0_0_8px_rgba(34,197,94,0.55)]' : 'bg-[#ef4444]'
                }`}
              />
              <div>
                <h2 className="text-base font-semibold leading-tight">{minecraft.world_name}</h2>
                <span className="font-mono text-xs text-slate-400">v{minecraft.version}</span>
              </div>
            </div>
            <div className="flex items-center gap-3.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#22c55e]">
                {minecraft.online ? 'Online' : 'Offline'}
              </span>
              <div className="flex items-baseline gap-1.5 rounded-md border border-[#2a2a2a] bg-[#111] px-2.5 py-1">
                <span className="text-xs font-semibold text-slate-400">TPS</span>
                <span className={`font-mono text-sm font-bold tabular-nums ${tpsTone(minecraft.tps ?? 20)}`}>
                  {(minecraft.tps ?? 20).toFixed(1)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-[#2a2a2a] pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Players</span>
              <span className="font-mono text-xs tabular-nums">
                {minecraft.player_count} / {minecraft.max_players} online
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(minecraft.players ?? []).map((player) => (
                <span
                  key={player}
                  className="rounded-full border border-[#2a2a2a] bg-[#222] px-2.5 py-0.5 font-mono text-xs"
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
            className="cursor-pointer rounded-lg border border-[#4a3714] bg-[#1a1a1a] px-4 py-2.5 text-sm font-semibold text-[#fbbf24] transition-colors hover:bg-[#241b0c]"
          >
            Restart server
          </button>
          <button
            type="button"
            onClick={() => setPendingAction('reboot')}
            className="cursor-pointer rounded-lg border border-[#4c1d1d] bg-[#1a1a1a] px-4 py-2.5 text-sm font-semibold text-[#f87171] transition-colors hover:bg-[#261111]"
          >
            Reboot Pi
          </button>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a2a2a] px-1 pt-2 text-xs">
          <span className="font-mono text-slate-400 tabular-nums">Last updated: {lastUpdated}</span>
          {statusMessage ? <span className="text-[#86efac]">{statusMessage}</span> : null}
        </footer>
      </div>

      {pendingAction ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-[360px] rounded-[10px] border border-[#2a2a2a] bg-[#1a1a1a] p-4">
            <h3 className="text-base font-bold">
              {pendingAction === 'restart_server' ? 'Restart Minecraft Server?' : 'Reboot Raspberry Pi?'}
            </h3>
            <p className="mt-2 text-sm text-slate-400">
              {pendingAction === 'restart_server'
                ? 'Players will be disconnected briefly while the systemd Minecraft service restarts.'
                : 'The Raspberry Pi and Minecraft server will shut down and reboot.'}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="cursor-pointer rounded-md border border-[#2a2a2a] bg-[#222] px-3.5 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="cursor-pointer rounded-md border border-[#991b1b] bg-[#7f1d1d] px-3.5 py-2 text-xs font-semibold text-red-50"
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
