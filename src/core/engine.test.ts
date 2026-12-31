import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGateDecision,
  classifyRoute,
  createInitialState,
  filterLogs,
  filterTelemetryByTimeframe,
  formatLogsCsv,
  formatLogsJson,
  stepTelemetryState,
} from './engine';

test('fast-path router bypasses LLM for static status queries', () => {
  const state = createInitialState(1_760_000_000_000);
  const decision = classifyRoute('check mesh status and uptime', state);
  assert.equal(decision.target, 'fast-path-sqlite');
  assert.equal(decision.bypassedLlm, true);
  assert.ok(decision.estimatedLatencyMs < 5);
});

test('router diverts urgent requests to cloud fallback when RTX 5070 is busy', () => {
  const state = createInitialState(1_760_000_000_000);
  const latest = state.telemetryHistory[state.telemetryHistory.length - 1];
  state.telemetryHistory = [
    ...state.telemetryHistory,
    { ...latest, rtxVramGb: 11.4, queueDepth: 11, avgLatencyMs: 520 },
  ];
  state.fallbackPolicy.mode = 'auto-urgent';
  state.fallbackPolicy.urgentOnly = true;

  const urgentDecision = classifyRoute('URGENT: summarize incident trace', state);
  assert.equal(urgentDecision.target, 'cloud-fallback');
  assert.equal(urgentDecision.isUrgent, true);

  const normalDecision = classifyRoute('refactor helper module', state);
  assert.equal(normalDecision.target, 'local-gemma');
});

test('router dispatches audit checks to Node B M5 MLX auditor', () => {
  const state = createInitialState(1_760_000_000_000);
  const decision = classifyRoute('audit runtime filesystem diff', state);
  assert.equal(decision.target, 'local-mlx');
});

test('idle VRAM unload triggers after timeout and wakes cleanly', () => {
  const now = 1_760_000_000_000;
  let state = createInitialState(now);
  state.powerConfig.idleUnloadEnabled = true;
  state.powerConfig.idleTimeoutSec = 300;
  state.powerConfig.idleElapsedSec = 298;
  state.powerConfig.modelState = 'loaded';

  state = stepTelemetryState(state, now + 5000, 5);
  assert.equal(state.powerConfig.modelState, 'unloaded');
  assert.ok(state.telemetryHistory[state.telemetryHistory.length - 1].rtxVramGb < 1.0);

  const wakeRoute = classifyRoute('write python parser', state);
  assert.equal(wakeRoute.target, 'local-gemma');
  assert.ok(wakeRoute.estimatedLatencyMs > 900);
});

test('destructive-action gate updates status and writes audit log entry', () => {
  const now = 1_760_000_000_000;
  const state = createInitialState(now);
  const pending = state.gates.find((g) => g.status === 'pending');
  assert.ok(pending);

  const updated = applyGateDecision(state, pending.id, 'approved', now + 1000);
  assert.equal(updated.gates.find((g) => g.id === pending.id)?.status, 'approved');
  assert.equal(updated.logs.length, state.logs.length + 1);
  assert.equal(updated.logs[0].severity, 'audit');
  assert.equal(updated.logs[0].category, 'gate');
});

test('log filtering respects custom date range, node, severity, and search', () => {
  const now = 1_760_000_000_000;
  const state = createInitialState(now);
  const logs = [
    {
      id: 'a',
      timestamp: now - 3600_000,
      node: 'node-a' as const,
      severity: 'warn' as const,
      category: 'fallback' as const,
      source: 'router',
      message: 'Local VRAM busy, escalated',
      latencyMs: 310,
    },
    {
      id: 'b',
      timestamp: now - 7200_000,
      node: 'node-b' as const,
      severity: 'info' as const,
      category: 'auditor' as const,
      source: 'mlx-auditor',
      message: 'Runtime diff matched',
      latencyMs: 140,
    },
  ];

  const byNode = filterLogs(logs, {
    search: '',
    node: 'node-a',
    severity: 'all',
    category: 'all',
    startIso: '',
    endIso: '',
  });
  assert.equal(byNode.length, 1);
  assert.equal(byNode[0].id, 'a');

  const byDate = filterLogs(logs, {
    search: 'diff',
    node: 'all',
    severity: 'all',
    category: 'all',
    startIso: new Date(now - 9000_000).toISOString(),
    endIso: new Date(now - 5000_000).toISOString(),
  });
  assert.equal(byDate.length, 1);
  assert.equal(byDate[0].id, 'b');
  assert.ok(state.telemetryHistory.length > 100);
});

test('CSV export properly escapes commas, quotes, and newlines', () => {
  const csv = formatLogsCsv([
    {
      id: 'log-csv-1',
      timestamp: 1_760_000_000_000,
      node: 'node-a',
      severity: 'warn',
      category: 'gate',
      source: 'policy',
      message: 'Blocked "rm -rf", path=/tmp\ncheck',
      latencyMs: 1.5,
      routeTarget: 'local-gemma',
      metadata: 'k=v',
    },
  ]);

  const lines = csv.split('\n');
  assert.equal(lines[0], 'id,timestamp_iso,node,severity,category,source,message,latency_ms,route_target,metadata');
  assert.ok(csv.includes('"Blocked ""rm -rf"", path=/tmp\ncheck"'));
});

test('JSON export produces structured schema with counts', () => {
  const filter = {
    search: '',
    node: 'all' as const,
    severity: 'all' as const,
    category: 'all' as const,
    startIso: '',
    endIso: '',
  };
  const state = createInitialState(1_760_000_000_000);
  const raw = formatLogsJson(state.logs.slice(0, 2), filter, 1_760_000_000_000);
  const parsed = JSON.parse(raw);
  assert.equal(parsed.schema, 'sovereigngrid.psycho-hybrid.logs.v1');
  assert.equal(parsed.totalRecords, 2);
  assert.equal(parsed.records.length, 2);
});

test('telemetry timeframe filter narrows series cleanly', () => {
  const now = 1_760_000_000_000;
  const state = createInitialState(now);
  const short = filterTelemetryByTimeframe(state.telemetryHistory, '15m', now);
  const long = filterTelemetryByTimeframe(state.telemetryHistory, '7d', now);
  assert.ok(short.length < long.length);
  assert.ok(short.length >= 2);
});
