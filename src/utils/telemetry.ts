export interface AlertThresholds {
  cpuWarn: number;
  cpuCrit: number;
  tempWarn: number;
  tempCrit: number;
}

export interface HistoryPoint {
  timestamp: number;
  cpu_percent: number | null;
  cpu_temp_c: number | null;
  tps: number | null;
}

export type HistorySeriesKey = 'all' | 'cpu' | 'temp' | 'tps';

export const DEFAULT_THRESHOLDS: AlertThresholds = {
  cpuWarn: 60,
  cpuCrit: 80,
  tempWarn: 60,
  tempCrit: 75,
};

export const MAX_HISTORY_POINTS = 120;

export function formatTimeHMS(date: Date): string {
  return date.toTimeString().slice(0, 8);
}

export function formatUptime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '--';
  const whole = Math.floor(totalSeconds);
  const days = Math.floor(whole / 86400);
  const hours = Math.floor((whole % 86400) / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${whole % 60}s`;
}

export function isValidThresholds(candidate: unknown): candidate is AlertThresholds {
  if (!candidate || typeof candidate !== 'object') return false;
  const t = candidate as AlertThresholds;
  const nums = [t.cpuWarn, t.cpuCrit, t.tempWarn, t.tempCrit];
  if (nums.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return false;
  return (
    t.cpuWarn >= 1 &&
    t.cpuCrit <= 100 &&
    t.cpuWarn < t.cpuCrit &&
    t.tempWarn >= 1 &&
    t.tempCrit <= 125 &&
    t.tempWarn < t.tempCrit
  );
}

export function validateThresholdDraft(draft: {
  cpuWarn: string;
  cpuCrit: string;
  tempWarn: string;
  tempCrit: string;
}): { ok: true; value: AlertThresholds } | { ok: false; error: string } {
  const candidate: AlertThresholds = {
    cpuWarn: Number(draft.cpuWarn),
    cpuCrit: Number(draft.cpuCrit),
    tempWarn: Number(draft.tempWarn),
    tempCrit: Number(draft.tempCrit),
  };

  if (
    !Number.isFinite(candidate.cpuWarn) ||
    !Number.isFinite(candidate.cpuCrit) ||
    candidate.cpuWarn < 1 ||
    candidate.cpuCrit > 100 ||
    candidate.cpuWarn >= candidate.cpuCrit
  ) {
    return { ok: false, error: 'CPU thresholds must satisfy 1 ≤ Warn < Crit ≤ 100%' };
  }

  if (
    !Number.isFinite(candidate.tempWarn) ||
    !Number.isFinite(candidate.tempCrit) ||
    candidate.tempWarn < 1 ||
    candidate.tempCrit > 125 ||
    candidate.tempWarn >= candidate.tempCrit
  ) {
    return { ok: false, error: 'Temp thresholds must satisfy 1 ≤ Warn < Crit ≤ 125°C' };
  }

  return { ok: true, value: candidate };
}

export function percentTone(percent: number, isLight: boolean, warn = 60, crit = 80): string {
  if (percent < warn) return isLight ? 'text-[#15803d]' : 'text-[#22c55e]';
  if (percent <= crit) return isLight ? 'text-[#b45309]' : 'text-[#f59e0b]';
  return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
}

export function percentBarTone(percent: number, isLight: boolean, warn = 60, crit = 80): string {
  if (percent < warn) return isLight ? 'bg-[#15803d]' : 'bg-[#22c55e]';
  if (percent <= crit) return isLight ? 'bg-[#b45309]' : 'bg-[#f59e0b]';
  return isLight ? 'bg-[#b91c1c]' : 'bg-[#ef4444]';
}

export function tempTone(temp: number, isLight: boolean, warn = 60, crit = 75): string {
  if (temp < warn) return isLight ? 'text-[#15803d]' : 'text-[#22c55e]';
  if (temp <= crit) return isLight ? 'text-[#b45309]' : 'text-[#f59e0b]';
  return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
}

export function tempBarTone(temp: number, isLight: boolean, warn = 60, crit = 75): string {
  if (temp < warn) return isLight ? 'bg-[#15803d]' : 'bg-[#22c55e]';
  if (temp <= crit) return isLight ? 'bg-[#b45309]' : 'bg-[#f59e0b]';
  return isLight ? 'bg-[#b91c1c]' : 'bg-[#ef4444]';
}

export function tpsTone(tps: number, isLight: boolean): string {
  if (tps >= 18) return isLight ? 'text-[#15803d]' : 'text-[#22c55e]';
  if (tps >= 15) return isLight ? 'text-[#b45309]' : 'text-[#f59e0b]';
  return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
}

export function pingTone(pingMs: number, isLight: boolean): string {
  if (pingMs < 20) return isLight ? 'text-[#15803d]' : 'text-[#22c55e]';
  if (pingMs <= 80) return isLight ? 'text-[#b45309]' : 'text-[#f59e0b]';
  return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
}

export interface BatteryHealth {
  available: boolean;
  percent: number | null;
  status: string;
  health: string;
  plugged_in: boolean | null;
  voltage_v: number | null;
  secs_left: number | null;
  undervoltage: boolean | null;
  source: 'sysfs' | 'psutil' | 'upsc' | 'none';
}

export function batteryTone(battery: BatteryHealth | null | undefined, isLight: boolean): string {
  if (!battery) return isLight ? 'text-[#52525b]' : 'text-zinc-500';
  if (battery.undervoltage === true) return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
  if (!battery.available) {
    return battery.plugged_in === true
      ? isLight
        ? 'text-[#15803d]'
        : 'text-[#22c55e]'
      : isLight
        ? 'text-[#52525b]'
        : 'text-zinc-500';
  }
  const pct = battery.percent;
  if (typeof pct !== 'number' || Number.isNaN(pct)) {
    return isLight ? 'text-[#52525b]' : 'text-zinc-500';
  }
  if (pct >= 50) return isLight ? 'text-[#15803d]' : 'text-[#22c55e]';
  if (pct >= 20) return isLight ? 'text-[#b45309]' : 'text-[#f59e0b]';
  return isLight ? 'text-[#b91c1c]' : 'text-[#ef4444]';
}

export function batteryBarTone(battery: BatteryHealth | null | undefined, isLight: boolean): string {
  if (!battery) return isLight ? 'bg-[#52525b]' : 'bg-zinc-600';
  if (battery.undervoltage === true) return isLight ? 'bg-[#b91c1c]' : 'bg-[#ef4444]';
  if (!battery.available) {
    return battery.plugged_in === true
      ? isLight
        ? 'bg-[#15803d]'
        : 'bg-[#22c55e]'
      : isLight
        ? 'bg-[#52525b]'
        : 'bg-zinc-600';
  }
  const pct = battery.percent;
  if (typeof pct !== 'number' || Number.isNaN(pct)) {
    return isLight ? 'bg-[#52525b]' : 'bg-zinc-600';
  }
  if (pct >= 50) return isLight ? 'bg-[#15803d]' : 'bg-[#22c55e]';
  if (pct >= 20) return isLight ? 'bg-[#b45309]' : 'bg-[#f59e0b]';
  return isLight ? 'bg-[#b91c1c]' : 'bg-[#ef4444]';
}

export function formatBatteryRuntime(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '';
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `~${hours}h ${mins}m left`;
  return `~${Math.max(1, mins)}m left`;
}

export function formatBatteryDetails(battery: BatteryHealth | null | undefined): string {
  if (!battery) return 'Power telemetry unavailable';
  if (battery.available && typeof battery.percent === 'number') {
    const parts = [`Health: ${battery.health || 'Good'}`];
    if (typeof battery.voltage_v === 'number') {
      parts.push(`${battery.voltage_v.toFixed(2)} V`);
    }
    const runtime = formatBatteryRuntime(battery.secs_left);
    if (runtime) {
      parts.push(runtime);
    } else if (battery.plugged_in === true) {
      parts.push('AC connected');
    }
    if (battery.undervoltage === true) {
      parts.push('Undervoltage detected');
    }
    return parts.join(' · ');
  }
  if (battery.undervoltage === true) {
    return 'Undervoltage detected via Raspberry Pi PMIC';
  }
  if (battery.plugged_in === true) {
    return 'Running on AC power (no UPS battery attached)';
  }
  return 'No UPS or sysfs battery detected';
}

export function buildSvgPath(
  points: HistoryPoint[],
  accessor: (point: HistoryPoint) => number | null | undefined,
  maxScale: number,
  width = 600,
  height = 110,
  padY = 8,
): string {
  const usableH = height - padY * 2;
  const n = points.length;
  if (n === 0 || maxScale <= 0) return '';

  let d = '';
  let penDown = false;

  for (let i = 0; i < n; i += 1) {
    const val = accessor(points[i]);
    if (typeof val !== 'number' || Number.isNaN(val)) {
      penDown = false;
      continue;
    }
    const x = n === 1 ? width / 2 : (i / (n - 1)) * width;
    const clamped = Math.max(0, Math.min(maxScale, val));
    const y = padY + usableH * (1 - clamped / maxScale);
    d += `${penDown ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
    penDown = true;
  }

  return d.trim();
}

export function summarizeHistory(points: HistoryPoint[]): {
  peakCpu: string;
  peakTemp: string;
  minTps: string;
  count: number;
} {
  const cpuVals = points.map((p) => p.cpu_percent).filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  const tempVals = points.map((p) => p.cpu_temp_c).filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  const tpsVals = points.map((p) => p.tps).filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));

  return {
    peakCpu: cpuVals.length > 0 ? `${Math.max(...cpuVals).toFixed(1)}%` : '--',
    peakTemp: tempVals.length > 0 ? `${Math.max(...tempVals).toFixed(1)}°C` : '--',
    minTps: tpsVals.length > 0 ? Math.min(...tpsVals).toFixed(1) : '--',
    count: points.length,
  };
}

export function appendHistoryPoint(
  history: HistoryPoint[],
  point: HistoryPoint,
  maxPoints = MAX_HISTORY_POINTS,
): HistoryPoint[] {
  const next = [...history, point];
  return next.length > maxPoints ? next.slice(-maxPoints) : next;
}

export function generateInitialHistory(nowSeconds = Math.floor(Date.now() / 1000), count = 18): HistoryPoint[] {
  const points: HistoryPoint[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const step = count - 1 - i;
    const wave = Math.sin(step * 0.55);
    const cpu = Number((32 + wave * 9 + (step % 3) * 1.4).toFixed(1));
    const temp = Number((49.5 + wave * 3.1 + (step % 4) * 0.4).toFixed(1));
    const tps = Number((step === 10 ? 17.6 : 19.7 + Math.cos(step * 0.4) * 0.25).toFixed(1));
    points.push({
      timestamp: nowSeconds - i * 5,
      cpu_percent: Math.min(100, Math.max(5, cpu)),
      cpu_temp_c: Math.min(95, Math.max(30, temp)),
      tps: Math.min(20, Math.max(0, tps)),
    });
  }
  return points;
}

export type EventSeverity = 'critical' | 'warn' | 'info';

export interface CriticalEvent {
  id: string;
  timestamp: number;
  severity: EventSeverity;
  message: string;
}

export interface AlertTransitionState {
  cpuCrit: boolean;
  tempCrit: boolean;
  lowTps: boolean;
  lowBattery?: boolean;
  undervoltage?: boolean;
}

export const MAX_CRITICAL_EVENTS = 50;

export function appendCriticalEvent(
  events: CriticalEvent[],
  nextEvent: CriticalEvent,
  maxEvents = MAX_CRITICAL_EVENTS,
): CriticalEvent[] {
  const deduped = events.filter((ev) => ev.id !== nextEvent.id);
  return [nextEvent, ...deduped].slice(0, maxEvents);
}

export function generateInitialEvents(nowSeconds = Math.floor(Date.now() / 1000)): CriticalEvent[] {
  return [
    {
      id: 'seed-1',
      timestamp: nowSeconds - 115,
      severity: 'critical',
      message: 'High CPU temperature alert triggered (76.4°C)',
    },
    {
      id: 'seed-2',
      timestamp: nowSeconds - 420,
      severity: 'warn',
      message: 'Server restarted',
    },
    {
      id: 'seed-3',
      timestamp: nowSeconds - 890,
      severity: 'critical',
      message: 'Low Minecraft TPS detected (14.4)',
    },
    {
      id: 'seed-4',
      timestamp: nowSeconds - 1540,
      severity: 'info',
      message: 'Minecraft server back online',
    },
  ];
}

export function evaluateAlertTransitions(
  prev: AlertTransitionState,
  metrics: { cpuPercent: number; cpuTempC: number; tps: number; battery?: BatteryHealth | null },
  thresholds: AlertThresholds,
  nowSeconds = Math.floor(Date.now() / 1000),
): { nextState: AlertTransitionState; triggered: CriticalEvent[] } {
  const triggered: CriticalEvent[] = [];
  const nextCpuCrit = metrics.cpuPercent > thresholds.cpuCrit;
  const nextTempCrit = metrics.cpuTempC > thresholds.tempCrit;
  const nextLowTps = metrics.tps < 15;
  const bat = metrics.battery;
  const nextLowBattery = Boolean(
    bat &&
      bat.available &&
      typeof bat.percent === 'number' &&
      bat.percent < 20 &&
      bat.plugged_in === false,
  );
  const nextUndervoltage = Boolean(bat && bat.undervoltage === true);

  if (nextCpuCrit && !prev.cpuCrit) {
    triggered.push({
      id: `cpu-${nowSeconds}`,
      timestamp: nowSeconds,
      severity: 'critical',
      message: `High CPU usage alert triggered (${metrics.cpuPercent.toFixed(1)}%)`,
    });
  }
  if (nextTempCrit && !prev.tempCrit) {
    triggered.push({
      id: `temp-${nowSeconds}`,
      timestamp: nowSeconds,
      severity: 'critical',
      message: `High CPU temperature alert triggered (${metrics.cpuTempC.toFixed(1)}°C)`,
    });
  }
  if (nextLowTps && !prev.lowTps) {
    triggered.push({
      id: `tps-${nowSeconds}`,
      timestamp: nowSeconds,
      severity: 'critical',
      message: `Low Minecraft TPS detected (${metrics.tps.toFixed(1)})`,
    });
  }
  if (nextLowBattery && !prev.lowBattery && bat && typeof bat.percent === 'number') {
    triggered.push({
      id: `bat-${nowSeconds}`,
      timestamp: nowSeconds,
      severity: 'critical',
      message: `Low UPS battery alert (${bat.percent.toFixed(0)}%)`,
    });
  }
  if (nextUndervoltage && !prev.undervoltage) {
    triggered.push({
      id: `uv-${nowSeconds}`,
      timestamp: nowSeconds,
      severity: 'critical',
      message: 'Raspberry Pi undervoltage detected',
    });
  }

  return {
    nextState: {
      cpuCrit: nextCpuCrit,
      tempCrit: nextTempCrit,
      lowTps: nextLowTps,
      lowBattery: nextLowBattery,
      undervoltage: nextUndervoltage,
    },
    triggered,
  };
}

export function escapeCsvCell(value: string): string {
  const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function formatEventsCsv(events: CriticalEvent[]): string {
  const header = 'timestamp_iso,local_time,severity,message';
  const rows = events.map((ev) => {
    const dt = new Date(ev.timestamp * 1000);
    const iso = dt.toISOString();
    const localTime = formatTimeHMS(dt);
    return [
      escapeCsvCell(iso),
      escapeCsvCell(localTime),
      escapeCsvCell(ev.severity),
      escapeCsvCell(ev.message),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}
