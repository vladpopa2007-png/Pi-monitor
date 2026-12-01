import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendCriticalEvent,
  appendHistoryPoint,
  batteryBarTone,
  batteryTone,
  buildSvgPath,
  DEFAULT_THRESHOLDS,
  escapeCsvCell,
  evaluateAlertTransitions,
  formatBatteryDetails,
  formatBatteryRuntime,
  formatEventsCsv,
  formatUptime,
  generateInitialEvents,
  generateInitialHistory,
  isValidThresholds,
  percentBarTone,
  percentTone,
  pingTone,
  summarizeHistory,
  tpsTone,
  validateThresholdDraft,
} from './telemetry';

test('formatUptime formats seconds, hours, days, and invalid inputs', () => {
  assert.equal(formatUptime(-5), '--');
  assert.equal(formatUptime(42), '0m 42s');
  assert.equal(formatUptime(3725), '1h 2m');
  assert.equal(formatUptime(90061), '1d 1h 1m');
});

test('threshold validation enforces valid ranges and ordering', () => {
  assert.equal(isValidThresholds(DEFAULT_THRESHOLDS), true);
  assert.equal(isValidThresholds({ cpuWarn: 80, cpuCrit: 60, tempWarn: 60, tempCrit: 75 }), false);
  assert.equal(isValidThresholds({ cpuWarn: 0, cpuCrit: 80, tempWarn: 60, tempCrit: 75 }), false);

  const badCpu = validateThresholdDraft({ cpuWarn: '85', cpuCrit: '80', tempWarn: '60', tempCrit: '75' });
  assert.equal(badCpu.ok, false);

  const badTemp = validateThresholdDraft({ cpuWarn: '55', cpuCrit: '80', tempWarn: '75', tempCrit: '70' });
  assert.equal(badTemp.ok, false);

  const valid = validateThresholdDraft({ cpuWarn: '50', cpuCrit: '85', tempWarn: '58', tempCrit: '78' });
  assert.deepEqual(valid, {
    ok: true,
    value: { cpuWarn: 50, cpuCrit: 85, tempWarn: 58, tempCrit: 78 },
  });
});

test('buildSvgPath handles empty inputs, single point, and null gaps', () => {
  assert.equal(buildSvgPath([], (p) => p.cpu_percent, 100), '');

  const single = buildSvgPath(
    [{ timestamp: 1, cpu_percent: 50, cpu_temp_c: 50, tps: 20 }],
    (p) => p.cpu_percent,
    100,
  );
  assert.equal(single, 'M300.0,55.0');

  const gapped = buildSvgPath(
    [
      { timestamp: 1, cpu_percent: 0, cpu_temp_c: 40, tps: 20 },
      { timestamp: 2, cpu_percent: null, cpu_temp_c: 45, tps: null },
      { timestamp: 3, cpu_percent: 100, cpu_temp_c: 50, tps: 10 },
    ],
    (p) => p.tps,
    20,
  );
  assert.equal(gapped, 'M0.0,8.0 M600.0,55.0');
});

test('summarizeHistory and appendHistoryPoint respect nulls and maxlen cap', () => {
  const seed = generateInitialHistory(1000, 5);
  assert.equal(seed.length, 5);

  const summary = summarizeHistory([
    { timestamp: 1, cpu_percent: 25.5, cpu_temp_c: 48.2, tps: 19.9 },
    { timestamp: 2, cpu_percent: 72.1, cpu_temp_c: 64.0, tps: null },
    { timestamp: 3, cpu_percent: 40.0, cpu_temp_c: 52.0, tps: 16.4 },
  ]);
  assert.deepEqual(summary, {
    peakCpu: '72.1%',
    peakTemp: '64.0°C',
    minTps: '16.4',
    count: 3,
  });

  let buf = seed;
  for (let i = 0; i < 10; i += 1) {
    buf = appendHistoryPoint(buf, { timestamp: 2000 + i, cpu_percent: 10, cpu_temp_c: 40, tps: 20 }, 6);
  }
  assert.equal(buf.length, 6);
  assert.equal(buf[0].timestamp, 2004);
  assert.equal(tpsTone(14.5, false), 'text-[#ef4444]');
  assert.equal(pingTone(1.4, false), 'text-[#22c55e]');
  assert.equal(pingTone(45.0, false), 'text-[#f59e0b]');
  assert.equal(pingTone(120.0, true), 'text-[#b91c1c]');
});

test('critical event helpers prepend newest items, cap size, and edge-trigger alerts', () => {
  const initial = generateInitialEvents(5000);
  assert.equal(initial.length, 4);

  const updated = appendCriticalEvent(
    initial,
    { id: 'ev-new', timestamp: 5100, severity: 'warn', message: 'Server restarted' },
    4,
  );
  assert.equal(updated.length, 4);
  assert.equal(updated[0].id, 'ev-new');

  const first = evaluateAlertTransitions(
    { cpuCrit: false, tempCrit: false, lowTps: false },
    { cpuPercent: 85.4, cpuTempC: 77.2, tps: 19.5 },
    DEFAULT_THRESHOLDS,
    6000,
  );
  assert.equal(first.triggered.length, 2);
  assert.equal(first.nextState.cpuCrit, true);
  assert.equal(first.nextState.tempCrit, true);

  // Staying above threshold on the next tick does not spam duplicate events
  const second = evaluateAlertTransitions(
    first.nextState,
    { cpuPercent: 86.0, cpuTempC: 78.0, tps: 19.5 },
    DEFAULT_THRESHOLDS,
    6005,
  );
  assert.equal(second.triggered.length, 0);
});

test('formatEventsCsv escapes quotes, commas, and neutralizes formula prefixes', () => {
  assert.equal(escapeCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(escapeCsvCell('Server "alpha", restarted'), '"Server ""alpha"", restarted"');

  const csv = formatEventsCsv([
    {
      id: '1',
      timestamp: 1700000000,
      severity: 'critical',
      message: 'High CPU, "Hot" =alert',
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], 'timestamp_iso,local_time,severity,message');
  assert.match(lines[1], /^"2023-11-14T22:13:20\.000Z","[^"]+","critical","High CPU, ""Hot"" =alert"$/);
  assert.equal(formatEventsCsv([]), 'timestamp_iso,local_time,severity,message');
});

test('battery helpers format details, runtime, tones, and power alerts', () => {
  const charging = {
    available: true,
    percent: 88.5,
    status: 'Charging',
    health: 'Good',
    plugged_in: true,
    voltage_v: 4.18,
    secs_left: null,
    undervoltage: false,
    source: 'sysfs' as const,
  };
  assert.equal(batteryTone(charging, false), 'text-[#22c55e]');
  assert.equal(batteryBarTone(charging, false), 'bg-[#22c55e]');
  assert.equal(formatBatteryDetails(charging), 'Health: Good · 4.18 V · AC connected');

  const discharging = {
    available: true,
    percent: 15.0,
    status: 'Discharging',
    health: 'Low',
    plugged_in: false,
    voltage_v: 3.55,
    secs_left: 5400,
    undervoltage: true,
    source: 'upsc' as const,
  };
  assert.equal(formatBatteryRuntime(5400), '~1h 30m left');
  assert.equal(batteryTone(discharging, true), 'text-[#b91c1c]');
  assert.equal(
    formatBatteryDetails(discharging),
    'Health: Low · 3.55 V · ~1h 30m left · Undervoltage detected',
  );

  const acOnly = {
    available: false,
    percent: null,
    status: 'AC Power',
    health: 'AC Only',
    plugged_in: true,
    voltage_v: null,
    secs_left: null,
    undervoltage: false,
    source: 'none' as const,
  };
  assert.equal(batteryTone(acOnly, false), 'text-[#22c55e]');
  assert.equal(formatBatteryDetails(acOnly), 'Running on AC power (no UPS battery attached)');

  const alerts = evaluateAlertTransitions(
    { cpuCrit: false, tempCrit: false, lowTps: false, lowBattery: false, undervoltage: false },
    { cpuPercent: 25, cpuTempC: 45, tps: 20, battery: discharging },
    DEFAULT_THRESHOLDS,
    7000,
  );
  assert.equal(alerts.triggered.length, 2);
  assert.ok(alerts.triggered.some((ev) => ev.message === 'Low UPS battery alert (15%)'));
  assert.ok(alerts.triggered.some((ev) => ev.message === 'Raspberry Pi undervoltage detected'));
});
