import type {
  AdversarialCheck,
  AgentContainer,
  CompiledWorkflow,
  DestructiveGateItem,
  FastPathRule,
  GateStatus,
  LogEntry,
  LogFilter,
  NodeId,
  RedactionSample,
  RouteDecision,
  SystemState,
  TelemetryPoint,
  TimeframeKey,
} from './types';

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export const TIMEFRAME_MS: Record<TimeframeKey, number> = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};

export function createInitialAgents(): AgentContainer[] {
  return [
    {
      id: 'agent-orchestrator',
      role: 'orchestrator',
      name: 'Orchestrator',
      containerId: 'sg-orch-01',
      mcpScope: 'pg-boss:dispatch, router:read',
      status: 'active',
      cpuPct: 14.2,
      ramMb: 840,
      tasksCompleted: 318,
      jsonHandoffs: 1204,
      lastAction: 'Dispatched PR audit pointer #file-8812 to Auditor',
      voiceCheckpoint: 'orch-clean-v2.mlx',
      voiceLicense: 'owned-clean',
      isolatedFs: true,
      accentHex: '#38bdf8',
    },
    {
      id: 'agent-browser',
      role: 'browser-runner',
      name: 'Browser Runner',
      containerId: 'sg-brow-02',
      mcpScope: 'chromium:sandbox, vault:inject-only',
      status: 'active',
      cpuPct: 26.8,
      ramMb: 1920,
      tasksCompleted: 194,
      jsonHandoffs: 642,
      lastAction: 'Redacted 2 credential inputs before VLM frame save',
      voiceCheckpoint: 'runner-perm-v1.mlx',
      voiceLicense: 'permissive-base',
      isolatedFs: true,
      accentHex: '#f59e0b',
    },
    {
      id: 'agent-coder',
      role: 'coder',
      name: 'Coder',
      containerId: 'sg-code-03',
      mcpScope: 'repos:rw-scoped, git:commit-gated',
      status: 'idle',
      cpuPct: 8.4,
      ramMb: 1280,
      tasksCompleted: 142,
      jsonHandoffs: 519,
      lastAction: 'Queued migration diff for human destructive gate',
      voiceCheckpoint: 'coder-clean-v3.mlx',
      voiceLicense: 'owned-clean',
      isolatedFs: true,
      accentHex: '#34d399',
    },
    {
      id: 'agent-researcher',
      role: 'researcher',
      name: 'Researcher',
      containerId: 'sg-rsch-04',
      mcpScope: 'docs:local-ro, sqlite:cache-rw',
      status: 'idle',
      cpuPct: 5.1,
      ramMb: 690,
      tasksCompleted: 211,
      jsonHandoffs: 488,
      lastAction: 'Indexed 14 local spec pages into fast-path cache',
      voiceCheckpoint: 'rsch-emilia-base.mlx',
      voiceLicense: 'cc-by-nc-warning',
      isolatedFs: true,
      accentHex: '#a78bfa',
    },
    {
      id: 'agent-auditor',
      role: 'auditor',
      name: 'Adversarial Auditor',
      containerId: 'mlx-aud-05',
      mcpScope: 'diff:verify-ro, net:payload-ro',
      status: 'verifying',
      cpuPct: 19.6,
      ramMb: 6400,
      tasksCompleted: 279,
      jsonHandoffs: 812,
      lastAction: 'Verified filesystem diff matched claimed patch (Node B)',
      voiceCheckpoint: 'auditor-clean-v1.mlx',
      voiceLicense: 'owned-clean',
      isolatedFs: true,
      accentHex: '#f472b6',
    },
  ];
}

export function createInitialFastPathRules(): FastPathRule[] {
  return [
    {
      id: 'fp-1',
      pattern: 'status|health|uptime|ping|mesh',
      route: 'fast-path-sqlite',
      description: 'Static node health & WireGuard status from local SQLite snapshot',
      hits: 4218,
      avgLatencyMs: 2.1,
    },
    {
      id: 'fp-2',
      pattern: 'dictionary|define|spell|unit|convert|tz',
      route: 'fast-path-sqlite',
      description: 'Lexical & deterministic conversion lookup without GPU wake',
      hits: 1894,
      avgLatencyMs: 1.8,
    },
    {
      id: 'fp-3',
      pattern: 'schedule|cron|pg-boss|workflow|playwright',
      route: 'fast-path-sqlite',
      description: 'Compiled deterministic script trigger & schedule lookup',
      hits: 963,
      avgLatencyMs: 3.4,
    },
    {
      id: 'fp-4',
      pattern: 'audit|verify|diff|hallucinat|inspect',
      route: 'local-mlx',
      description: 'Cross-model runtime diff check dispatched to Node B (M5 MLX)',
      hits: 412,
      avgLatencyMs: 184,
    },
    {
      id: 'fp-5',
      pattern: 'code|refactor|write|plan|summarize|reason',
      route: 'local-gemma',
      description: 'Primary Gemma quant inference on Arch RTX 5070 (llama.cpp)',
      hits: 1126,
      avgLatencyMs: 292,
    },
  ];
}

export function createInitialGates(now: number): DestructiveGateItem[] {
  return [
    {
      id: 'gate-104',
      timestamp: now - 4 * 60 * 1000,
      agentRole: 'coder',
      actionType: 'system-write',
      summary: 'Apply nftables egress rule tightening port 8081 on wg0',
      target: '/etc/nftables.d/sovereigngrid.conf',
      riskLevel: 'critical',
      status: 'pending',
      auditorVerdict: 'Diff matches claimed rule; requires human approval to reload firewall.',
    },
    {
      id: 'gate-103',
      timestamp: now - 19 * 60 * 1000,
      agentRole: 'browser-runner',
      actionType: 'external-message',
      summary: 'Send invoice follow-up email via local SMTP relay',
      target: 'billing@northwind-supply.example',
      riskLevel: 'high',
      status: 'pending',
      auditorVerdict: 'Recipient verified in Vault contact map; external egress gated.',
    },
    {
      id: 'gate-102',
      timestamp: now - 52 * 60 * 1000,
      agentRole: 'coder',
      actionType: 'file-delete',
      summary: 'Purge 18 stale Chromium ephemeral profile snapshots (2.4 GB)',
      target: '/var/lib/sg-sandbox/profiles/*',
      riskLevel: 'high',
      status: 'pending',
      auditorVerdict: 'Confirmed zero active pg-boss handles referencing target directory.',
    },
    {
      id: 'gate-101',
      timestamp: now - 3 * 60 * 60 * 1000,
      agentRole: 'browser-runner',
      actionType: 'financial-action',
      summary: 'Approve recurring domain renewal ($12.00)',
      target: 'Vault Card •••• 4821',
      riskLevel: 'critical',
      status: 'approved',
      auditorVerdict: 'Price delta $0.00 vs prior year; human authorized.',
      decidedAt: now - 2.9 * 60 * 60 * 1000,
      decidedBy: 'admin@sovereigngrid.local',
    },
  ];
}

export function createInitialAudits(now: number): AdversarialCheck[] {
  return [
    {
      id: 'aud-901',
      timestamp: now - 6 * 60 * 1000,
      taskTitle: 'Patch retry backoff in pg-boss worker',
      primaryClaim: 'Updated exponential backoff from 2s to 5s and passed 14 unit checks.',
      runtimeEvidence: 'git diff verified (+4/-2 lines). Vitest stdout: 14 passed, 0 failed.',
      outcome: 'verified',
      deltaSummary: '0 discrepancies between claim and runtime evidence.',
      mlxLatencyMs: 162,
    },
    {
      id: 'aud-902',
      timestamp: now - 28 * 60 * 1000,
      taskTitle: 'Clear staging cache artifacts',
      primaryClaim: 'Deleted /tmp/sg-cache and freed 1.2 GB on Arch NVMe.',
      runtimeEvidence: 'statvfs delta: +112 MB only. 3 subdirectories still present.',
      outcome: 'mismatch-blocked',
      deltaSummary: 'Hallucinated completion blocked before downstream notification.',
      mlxLatencyMs: 214,
    },
    {
      id: 'aud-903',
      timestamp: now - 94 * 60 * 1000,
      taskTitle: 'Rotate scoped MCP token for Browser Runner',
      primaryClaim: 'Revoked old token and issued read-only vault-inject lease.',
      runtimeEvidence: 'Token hash rotated in Vault; HTTP 401 confirmed on old token.',
      outcome: 'verified',
      deltaSummary: 'Verified zero active sessions carrying expired credential.',
      mlxLatencyMs: 148,
    },
    {
      id: 'aud-904',
      timestamp: now - 4.2 * 60 * 60 * 1000,
      taskTitle: 'Submit supplier RMA portal form',
      primaryClaim: 'Uploaded invoice PDF and saved confirmation receipt #RMA-441.',
      runtimeEvidence: 'Network trace shows POST 200; DOM receipt number missing from disk.',
      outcome: 'escalated',
      deltaSummary: 'Partial side-effect detected; escalated to operator review.',
      mlxLatencyMs: 238,
    },
  ];
}

export function createInitialWorkflows(now: number): CompiledWorkflow[] {
  return [
    {
      id: 'wf-1',
      name: 'Morning bank ledger reconciliation',
      target: 'Playwright script · bank-sync.spec.ts',
      mode: 'deterministic-script',
      avgDurationMs: 1420,
      runsCompleted: 64,
      selectorHealthPct: 100,
      lastRunAt: now - 110 * 60 * 1000,
    },
    {
      id: 'wf-2',
      name: 'Arch mirrorlist & package CVE check',
      target: 'MCP shell script · arch-audit.sh',
      mode: 'deterministic-script',
      avgDurationMs: 680,
      runsCompleted: 128,
      selectorHealthPct: 100,
      lastRunAt: now - 35 * 60 * 1000,
    },
    {
      id: 'wf-3',
      name: 'Utility portal PDF bill fetch',
      target: 'Playwright script · utility-bill.spec.ts',
      mode: 'self-healing-llm',
      avgDurationMs: 4210,
      runsCompleted: 19,
      selectorHealthPct: 78,
      lastRunAt: now - 7.5 * 60 * 60 * 1000,
    },
    {
      id: 'wf-4',
      name: 'GitHub release digest scraper',
      target: 'MCP HTTP script · release-digest.ts',
      mode: 'deterministic-script',
      avgDurationMs: 890,
      runsCompleted: 92,
      selectorHealthPct: 96,
      lastRunAt: now - 48 * 60 * 1000,
    },
  ];
}

export function createInitialRedactionSamples(now: number): RedactionSample[] {
  return [
    {
      id: 'red-1',
      site: 'vault.internal / login-form',
      capturedAt: now - 8 * 60 * 1000,
      boxesRedacted: 2,
      fields: ['input[type="password"]', 'input[name="totp_code"]'],
      vlmBlockedRaw: true,
    },
    {
      id: 'red-2',
      site: 'checkout.supplier.example / pay',
      capturedAt: now - 41 * 60 * 1000,
      boxesRedacted: 3,
      fields: ['card_number', 'card_cvc', 'billing_zip'],
      vlmBlockedRaw: true,
    },
  ];
}

/** Generate 7 days of seeded multi-resolution telemetry points (180 samples) */
export function generateSeedTelemetry(now: number): TelemetryPoint[] {
  const rng = createRng(42071);
  const points: TelemetryPoint[] = [];

  // 120 dense points covering last 24h + 60 points covering days 2–7
  const buckets: { spanMs: number; count: number; offsetEnd: number }[] = [
    { spanMs: 6 * 24 * 60 * 60 * 1000, count: 60, offsetEnd: 24 * 60 * 60 * 1000 },
    { spanMs: 24 * 60 * 60 * 1000 - 15 * 60 * 1000, count: 72, offsetEnd: 15 * 60 * 1000 },
    { spanMs: 15 * 60 * 1000, count: 48, offsetEnd: 0 },
  ];

  for (const bucket of buckets) {
    for (let i = 0; i < bucket.count; i++) {
      const progress = bucket.count <= 1 ? 1 : i / (bucket.count - 1);
      const ts = now - bucket.offsetEnd - bucket.spanMs * (1 - progress);
      const wave = Math.sin(ts / (3.6 * 60 * 60 * 1000)) * 0.5 + 0.5;
      const micro = (rng() - 0.5) * 14;
      const isSpike = rng() > 0.91;

      const rtxVramGb = round2(
        clamp(isSpike ? 10.6 + rng() * 1.1 : 6.4 + wave * 3.1 + (rng() - 0.5) * 1.4, 0.8, 11.8),
      );
      const archCpuPct = round1(
        clamp((isSpike ? 72 : 24) + wave * 24 + micro, 6, 98),
      );
      const archRamGb = round1(clamp(18.5 + wave * 11 + (rng() - 0.5) * 3.5, 11, 56));
      const rtxTempC = round1(clamp(38 + (rtxVramGb / 12) * 34 + (rng() - 0.5) * 3, 32, 83));
      const archWatts = round1(clamp(68 + (archCpuPct / 100) * 115 + (rtxVramGb / 12) * 165, 52, 395));

      const m5UnifiedGb = round2(clamp(13.2 + wave * 5.8 + (rng() - 0.5) * 2.1, 7.2, 29.4));
      const m5CpuPct = round1(clamp(16 + wave * 28 + (rng() - 0.5) * 12, 4, 92));
      const m5MlxTps = round1(clamp(44 + wave * 22 + (rng() - 0.5) * 10, 18, 92));
      const m5Watts = round1(clamp(6.8 + (m5CpuPct / 100) * 14.5 + (rng() - 0.5) * 1.8, 4.5, 24));

      const wgRttMs = round2(clamp(1.1 + (isSpike ? 2.4 : 0) + rng() * 0.9, 0.7, 5.8));
      const wgThroughputMbps = round1(clamp((isSpike ? 410 : 88) + wave * 95 + rng() * 65, 18, 640));

      const cloudFallbackPct = round1(isSpike ? 14 + rng() * 18 : rng() > 0.85 ? 2 + rng() * 6 : 0);
      const fastPathPct = round1(clamp(64 + (rng() - 0.5) * 16 - cloudFallbackPct * 0.3, 34, 86));
      const localLlmPct = round1(clamp(100 - fastPathPct - cloudFallbackPct, 8, 64));
      const avgLatencyMs = round1(
        clamp(
          (fastPathPct / 100) * 3 +
            (localLlmPct / 100) * (isSpike ? 460 : 210) +
            (cloudFallbackPct / 100) * 340,
          12,
          560,
        ),
      );
      const queueDepth = Math.round(clamp(isSpike ? 7 + rng() * 6 : 1 + wave * 3 + rng() * 2, 0, 14));

      points.push({
        timestamp: Math.round(ts),
        archCpuPct,
        archRamGb,
        rtxVramGb,
        rtxTempC,
        archWatts,
        m5UnifiedGb,
        m5CpuPct,
        m5MlxTps,
        m5Watts,
        wgRttMs,
        wgThroughputMbps,
        fastPathPct,
        localLlmPct,
        cloudFallbackPct,
        avgLatencyMs,
        queueDepth,
      });
    }
  }

  return points;
}

export function generateSeedLogs(now: number): LogEntry[] {
  const rng = createRng(99103);
  const templates: Array<{
    node: NodeId;
    severity: LogEntry['severity'];
    category: LogEntry['category'];
    source: string;
    message: string;
    latencyMs: number;
    routeTarget?: LogEntry['routeTarget'];
    metadata?: string;
  }> = [
    {
      node: 'router',
      severity: 'info',
      category: 'fast-path',
      source: 'sqlite-router',
      message: 'Deterministic cache hit bypassed GPU inference',
      latencyMs: 2.1,
      routeTarget: 'fast-path-sqlite',
      metadata: 'rule=fp-1;cache=hit',
    },
    {
      node: 'node-a',
      severity: 'info',
      category: 'inference',
      source: 'llama.cpp',
      message: 'Gemma quant completed structured JSON handoff (#file-8812)',
      latencyMs: 284,
      routeTarget: 'local-gemma',
      metadata: 'ctx=4096;vram=9.2GB',
    },
    {
      node: 'node-b',
      severity: 'audit',
      category: 'auditor',
      source: 'mlx-auditor',
      message: 'Runtime filesystem diff matched claimed execution plan',
      latencyMs: 162,
      routeTarget: 'local-mlx',
      metadata: 'discrepancies=0',
    },
    {
      node: 'node-b',
      severity: 'warn',
      category: 'auditor',
      source: 'mlx-auditor',
      message: 'Hallucinated cleanup claim blocked; target files still exist on Arch',
      latencyMs: 214,
      routeTarget: 'local-mlx',
      metadata: 'verdict=mismatch-blocked',
    },
    {
      node: 'node-a',
      severity: 'audit',
      category: 'gate',
      source: 'policy-gate',
      message: 'Destructive action paused pending explicit human approval',
      latencyMs: 1.4,
      metadata: 'gate=gate-104;target=/etc/nftables.d/sovereigngrid.conf',
    },
    {
      node: 'wireguard',
      severity: 'info',
      category: 'wireguard',
      source: 'wg0-mesh',
      message: 'Tunnel keepalive handshake completed (Arch <-> M5 Air)',
      latencyMs: 1.3,
      metadata: 'mtu=1420;rx=184MB;tx=96MB',
    },
    {
      node: 'cloud-fallback',
      severity: 'warn',
      category: 'fallback',
      source: 'urgency-router',
      message: 'Urgent request diverted to cloud fallback (local VRAM 93.4%)',
      latencyMs: 318,
      routeTarget: 'cloud-fallback',
      metadata: 'reason=vram-busy;urgent=true',
    },
    {
      node: 'node-a',
      severity: 'info',
      category: 'workflow',
      source: 'playwright-compiler',
      message: 'Compiled task executed zero-LLM deterministic script',
      latencyMs: 680,
      metadata: 'wf=arch-audit.sh;self_heal=false',
    },
    {
      node: 'node-a',
      severity: 'info',
      category: 'power',
      source: 'vram-governor',
      message: 'llama.cpp unloaded from RTX 5070 after 300s idle window',
      latencyMs: 42,
      metadata: 'idle_watts=18W;saved_wh=14.2',
    },
    {
      node: 'node-a',
      severity: 'info',
      category: 'redaction',
      source: 'ocr-redact-filter',
      message: 'Masked 3 payment/password input rectangles pre-VLM',
      latencyMs: 19.6,
      metadata: 'raw_blocked=true',
    },
    {
      node: 'node-b',
      severity: 'info',
      category: 'voice',
      source: 'mlx-webrtc',
      message: 'VAD barge-in interrupted active agent voice synthesis',
      latencyMs: 48,
      metadata: 'persona=orch-clean-v2.mlx',
    },
    {
      node: 'node-a',
      severity: 'error',
      category: 'wireguard',
      source: 'nftables-guard',
      message: 'Blocked unauthorized egress attempt from browser sandbox',
      latencyMs: 0.6,
      metadata: 'dst=telemetry.posthog.invalid;action=drop',
    },
  ];

  const logs: LogEntry[] = [];
  const total = 84;
  const spanMs = 7 * 24 * 60 * 60 * 1000;

  for (let i = 0; i < total; i++) {
    const t = templates[i % templates.length];
    // Cluster recent logs more tightly so 15m/1h/24h/7d filters all show entries
    const frac = Math.pow(i / (total - 1), 1.9);
    const ts = Math.round(now - frac * spanMs - rng() * 90000);
    logs.push({
      id: `log-${1000 + i}`,
      timestamp: ts,
      node: t.node,
      severity: t.severity,
      category: t.category,
      source: t.source,
      message: t.message,
      latencyMs: round1(Math.max(0.4, t.latencyMs * (0.75 + rng() * 0.55))),
      routeTarget: t.routeTarget,
      metadata: t.metadata,
    });
  }

  return logs.sort((a, b) => b.timestamp - a.timestamp);
}

export function createInitialState(now: number = Date.now()): SystemState {
  return {
    selectedEntityId: 'node-a',
    timeframe: '24h',
    burstActive: false,
    burstRemainingSec: 0,
    redactionEnabled: true,
    telemetryHistory: generateSeedTelemetry(now),
    agents: createInitialAgents(),
    gates: createInitialGates(now),
    audits: createInitialAudits(now),
    workflows: createInitialWorkflows(now),
    logs: generateSeedLogs(now),
    fastPathRules: createInitialFastPathRules(),
    redactionSamples: createInitialRedactionSamples(now),
    fallbackPolicy: {
      mode: 'auto-urgent',
      busyVramThresholdPct: 88,
      maxQueueDepth: 8,
      maxLocalLatencyMs: 450,
      providerLabel: 'Cloud Failover API (Zero-Retention)',
      urgentOnly: true,
    },
    powerConfig: {
      idleUnloadEnabled: true,
      idleTimeoutSec: 300,
      idleElapsedSec: 68,
      modelState: 'loaded',
      savedWhToday: 418,
    },
    fallbackCountToday: 7,
    nftablesBlockedToday: 19,
    telemetryStripped: true,
    voiceIntercomState: 'standby',
    activeVoiceAgentId: 'agent-orchestrator',
    lastTickAt: now,
  };
}

/** Advance simulated live state by `dtSec` seconds while enforcing hardware constraints */
export function stepTelemetryState(
  state: SystemState,
  now: number,
  dtSec: number,
): SystemState {
  const prev = state.telemetryHistory[state.telemetryHistory.length - 1];
  const jitter = (amp: number) => (Math.sin(now * 0.0023 + prev.timestamp * 0.001) + Math.cos(now * 0.0041)) * amp;

  let burstActive = state.burstActive;
  let burstRemainingSec = Math.max(0, state.burstRemainingSec - dtSec);
  if (burstActive && burstRemainingSec <= 0) {
    burstActive = false;
  }

  let { idleElapsedSec, modelState, savedWhToday } = state.powerConfig;
  let rtxVramGb = prev.rtxVramGb;
  let archCpuPct = prev.archCpuPct;
  let queueDepth = prev.queueDepth;
  let fallbackCountToday = state.fallbackCountToday;
  const newLogs: LogEntry[] = [];

  if (burstActive) {
    idleElapsedSec = 0;
    modelState = 'loaded';
    rtxVramGb = clamp(prev.rtxVramGb + 0.9 * dtSec, 9.2, 11.75);
    archCpuPct = clamp(78 + jitter(6), 62, 98);
    queueDepth = Math.round(clamp(9 + jitter(1.5), 6, 15));
  } else {
    if (state.powerConfig.idleUnloadEnabled && modelState === 'loaded') {
      idleElapsedSec += dtSec;
      if (idleElapsedSec >= state.powerConfig.idleTimeoutSec) {
        modelState = 'unloaded';
        rtxVramGb = 0.65;
        newLogs.push({
          id: `log-auto-${now}`,
          timestamp: now,
          node: 'node-a',
          severity: 'info',
          category: 'power',
          source: 'vram-governor',
          message: `Auto-unloaded llama.cpp after ${state.powerConfig.idleTimeoutSec}s idle window`,
          latencyMs: 38,
          metadata: 'vram=0.65GB;mode=cool-idle',
        });
      }
    }

    if (modelState === 'unloaded') {
      rtxVramGb = clamp(0.65 + Math.abs(jitter(0.08)), 0.55, 0.9);
      archCpuPct = clamp(10 + jitter(2.2), 4, 24);
      queueDepth = 0;
      savedWhToday = round1(savedWhToday + dtSec * 0.045);
    } else if (modelState === 'waking') {
      rtxVramGb = clamp(prev.rtxVramGb + 2.8 * dtSec, 1.2, 8.2);
      if (rtxVramGb >= 8.0) {
        modelState = 'loaded';
        idleElapsedSec = 0;
      }
      archCpuPct = clamp(42 + jitter(4), 25, 68);
      queueDepth = 1;
    } else {
      rtxVramGb = clamp(prev.rtxVramGb * 0.85 + (8.1 + jitter(0.55)) * 0.15, 5.2, 10.2);
      archCpuPct = clamp(29 + jitter(5.5), 12, 58);
      queueDepth = Math.round(clamp(2 + jitter(0.8), 0, 5));
    }
  }

  const vramPct = (rtxVramGb / 12) * 100;
  const localBusy =
    vramPct >= state.fallbackPolicy.busyVramThresholdPct ||
    queueDepth >= state.fallbackPolicy.maxQueueDepth;

  let cloudFallbackPct = 0;
  if (state.fallbackPolicy.mode === 'forced-cloud') {
    cloudFallbackPct = 42;
  } else if (state.fallbackPolicy.mode === 'auto-urgent' && localBusy) {
    cloudFallbackPct = round1(clamp(16 + (queueDepth - 4) * 3, 12, 48));
    if (!prev.cloudFallbackPct && burstActive) {
      fallbackCountToday += 1;
      newLogs.push({
        id: `log-fb-${now}`,
        timestamp: now,
        node: 'cloud-fallback',
        severity: 'warn',
        category: 'fallback',
        source: 'urgency-router',
        message: `Local RTX 5070 busy (${round1(vramPct)}% VRAM, queue ${queueDepth}); diverted urgent request to cloud`,
        latencyMs: 285,
        routeTarget: 'cloud-fallback',
        metadata: `threshold=${state.fallbackPolicy.busyVramThresholdPct}%`,
      });
    }
  }

  const fastPathPct = round1(clamp(66 + jitter(4) - cloudFallbackPct * 0.25, 30, 88));
  const localLlmPct = round1(clamp(100 - fastPathPct - cloudFallbackPct, 0, 70));

  const nextPoint: TelemetryPoint = {
    timestamp: now,
    archCpuPct: round1(archCpuPct),
    archRamGb: round1(clamp(burstActive ? 39.4 + jitter(2) : 22.8 + jitter(1.1), 12, 58)),
    rtxVramGb: round2(rtxVramGb),
    rtxTempC: round1(clamp(35 + (rtxVramGb / 12) * 37 + (burstActive ? 9 : 0) + jitter(0.8), 31, 86)),
    archWatts: round1(clamp(54 + (archCpuPct / 100) * 112 + (rtxVramGb / 12) * 175, 42, 410)),
    m5UnifiedGb: round2(clamp((burstActive ? 21.8 : 15.6) + jitter(0.75), 8.4, 30.2)),
    m5CpuPct: round1(clamp((burstActive ? 58 : 21) + jitter(4.2), 5, 92)),
    m5MlxTps: round1(clamp((burstActive ? 38 : 54) + jitter(3.6), 18, 92)),
    m5Watts: round1(clamp((burstActive ? 17.4 : 9.1) + jitter(0.8), 4.5, 24.5)),
    wgRttMs: round2(clamp((burstActive ? 2.6 : 1.28) + Math.abs(jitter(0.28)), 0.72, 6.2)),
    wgThroughputMbps: round1(clamp((burstActive ? 412 : 124) + Math.abs(jitter(24)), 22, 680)),
    fastPathPct,
    localLlmPct,
    cloudFallbackPct,
    avgLatencyMs: round1(
      clamp(
        (fastPathPct / 100) * 2.8 +
          (localLlmPct / 100) * (burstActive ? 470 : 196) +
          (cloudFallbackPct / 100) * 290,
        8,
        590,
      ),
    ),
    queueDepth,
  };

  const history = [...state.telemetryHistory, nextPoint].slice(-260);
  const logs = newLogs.length > 0 ? [...newLogs, ...state.logs].slice(0, 300) : state.logs;

  return {
    ...state,
    burstActive,
    burstRemainingSec,
    telemetryHistory: history,
    logs,
    fallbackCountToday,
    powerConfig: {
      ...state.powerConfig,
      idleElapsedSec: Math.round(idleElapsedSec),
      modelState,
      savedWhToday,
    },
    lastTickAt: now,
  };
}

/** Deterministic Fast-Path & Cloud Fallback routing classifier */
export function classifyRoute(
  query: string,
  state: SystemState,
  urgentOverride = false,
): RouteDecision {
  const normalized = query.trim().toLowerCase();
  const isUrgent =
    urgentOverride || /\b(urgent|critical|asap|p0|emergency|outage|alert)\b/.test(normalized);

  // 1. Always check Zero-LLM Fast Path FIRST (<5ms, zero GPU/LLM wake)
  for (const rule of state.fastPathRules) {
    if (rule.route !== 'fast-path-sqlite') continue;
    const regex = new RegExp(`\\b(${rule.pattern})\\b`, 'i');
    if (regex.test(normalized)) {
      return {
        target: 'fast-path-sqlite',
        label: 'Zero-LLM Fast Path (SQLite Cache)',
        estimatedLatencyMs: rule.avgLatencyMs,
        reason: `Matched static rule "${rule.id}". Zero GPU wake or cloud egress required.`,
        matchedRule: rule.id,
        isUrgent,
        costEstimate: '$0.0000',
        bypassedLlm: true,
      };
    }
  }

  const latest = state.telemetryHistory[state.telemetryHistory.length - 1];
  const vramPct = latest ? (latest.rtxVramGb / 12) * 100 : 0;
  const localBusy =
    vramPct >= state.fallbackPolicy.busyVramThresholdPct ||
    (latest?.queueDepth ?? 0) >= state.fallbackPolicy.maxQueueDepth ||
    (latest?.avgLatencyMs ?? 0) >= state.fallbackPolicy.maxLocalLatencyMs;

  // 2. Check forced cloud mode
  if (state.fallbackPolicy.mode === 'forced-cloud') {
    return {
      target: 'cloud-fallback',
      label: 'Cloud Fallback (Forced Policy)',
      estimatedLatencyMs: 265,
      reason: 'Fallback policy is set to forced cloud routing for low-latency failover.',
      isUrgent,
      costEstimate: '$0.0018',
      bypassedLlm: false,
    };
  }

  // 3. Check auto-urgent cloud fallback when Arch RTX 5070 is saturated
  if (
    state.fallbackPolicy.mode === 'auto-urgent' &&
    localBusy &&
    (!state.fallbackPolicy.urgentOnly || isUrgent)
  ) {
    return {
      target: 'cloud-fallback',
      label: 'Cloud Fallback (Hardware Busy)',
      estimatedLatencyMs: 288,
      reason: `Local RTX 5070 saturated (${round1(vramPct)}% VRAM, queue ${latest?.queueDepth ?? 0}). Diverted urgent task to maintain latency SLA.`,
      isUrgent,
      costEstimate: '$0.0018',
      bypassedLlm: false,
    };
  }

  // 4. Route audit/verification checks to Node B (M5 MacBook Air MLX)
  if (/\b(audit|verify|diff|hallucinat|inspect|check)\b/i.test(normalized)) {
    return {
      target: 'local-mlx',
      label: 'Node B · M5 MacBook Air (MLX Auditor)',
      estimatedLatencyMs: 174,
      reason: 'Cross-model verification executes on Node B Apple Silicon to catch Node A hallucinations.',
      matchedRule: 'fp-4',
      isUrgent,
      costEstimate: '$0.0000',
      bypassedLlm: false,
    };
  }

  // 5. Default to local Gemma quant on Arch Linux RTX 5070 (waking if unloaded)
  const wakePenalty = state.powerConfig.modelState === 'unloaded' ? 920 : 0;
  return {
    target: 'local-gemma',
    label: 'Node A · Arch RTX 5070 (llama.cpp)',
    estimatedLatencyMs: 245 + wakePenalty,
    reason:
      wakePenalty > 0
        ? 'Primary model idle-unloaded; waking llama.cpp onto RTX 5070 seamlessly before dispatch.'
        : 'Handled locally on Node A via llama.cpp with nftables egress lockdown.',
    matchedRule: 'fp-5',
    isUrgent,
    costEstimate: '$0.0000',
    bypassedLlm: false,
  };
}

/** Apply human approval/rejection decision to a destructive-action gate */
export function applyGateDecision(
  state: SystemState,
  gateId: string,
  decision: Extract<GateStatus, 'approved' | 'rejected'>,
  now: number,
  decidedBy = 'admin@sovereigngrid.local',
): SystemState {
  const targetGate = state.gates.find((g) => g.id === gateId);
  if (!targetGate || targetGate.status !== 'pending') return state;

  const updatedGates = state.gates.map((g) =>
    g.id === gateId
      ? { ...g, status: decision, decidedAt: now, decidedBy }
      : g,
  );

  const entry: LogEntry = {
    id: `log-gate-${gateId}-${now}`,
    timestamp: now,
    node: 'node-a',
    severity: 'audit',
    category: 'gate',
    source: 'policy-gate',
    message: `Human ${decision} destructive action ${gateId}: ${targetGate.summary}`,
    latencyMs: 0.9,
    metadata: `actor=${decidedBy};target=${targetGate.target}`,
  };

  return {
    ...state,
    gates: updatedGates,
    logs: [entry, ...state.logs].slice(0, 300),
  };
}

/** Filter telemetry series by timeframe key */
export function filterTelemetryByTimeframe(
  points: TelemetryPoint[],
  timeframe: TimeframeKey,
  now?: number,
): TelemetryPoint[] {
  if (points.length === 0) return [];
  const refNow = now ?? points[points.length - 1].timestamp;
  const cutoff = refNow - TIMEFRAME_MS[timeframe];
  const filtered = points.filter((p) => p.timestamp >= cutoff);
  return filtered.length >= 2 ? filtered : points.slice(-Math.min(12, points.length));
}

/** Parse a datetime-local or ISO string safely into epoch ms, or null if empty/invalid */
export function parseDateInputMs(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

/** Filter logs by custom date range, node, severity, category, and free-text query */
export function filterLogs(logs: LogEntry[], filter: LogFilter): LogEntry[] {
  const startMs = parseDateInputMs(filter.startIso);
  const endMs = parseDateInputMs(filter.endIso);
  const needle = filter.search.trim().toLowerCase();

  return logs.filter((entry) => {
    if (filter.node !== 'all' && entry.node !== filter.node) return false;
    if (filter.severity !== 'all' && entry.severity !== filter.severity) return false;
    if (filter.category !== 'all' && entry.category !== filter.category) return false;
    if (startMs !== null && entry.timestamp < startMs) return false;
    if (endMs !== null && entry.timestamp > endMs) return false;
    if (needle) {
      const hay = `${entry.source} ${entry.message} ${entry.metadata ?? ''} ${entry.node} ${entry.category}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

function escapeCsvCell(value: string | number | undefined): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Export filtered logs as RFC-4180 CSV */
export function formatLogsCsv(logs: LogEntry[]): string {
  const header = [
    'id',
    'timestamp_iso',
    'node',
    'severity',
    'category',
    'source',
    'message',
    'latency_ms',
    'route_target',
    'metadata',
  ].join(',');

  const rows = logs.map((e) =>
    [
      escapeCsvCell(e.id),
      escapeCsvCell(new Date(e.timestamp).toISOString()),
      escapeCsvCell(e.node),
      escapeCsvCell(e.severity),
      escapeCsvCell(e.category),
      escapeCsvCell(e.source),
      escapeCsvCell(e.message),
      escapeCsvCell(e.latencyMs),
      escapeCsvCell(e.routeTarget ?? ''),
      escapeCsvCell(e.metadata ?? ''),
    ].join(','),
  );

  return [header, ...rows].join('\n');
}

/** Export filtered logs + optional telemetry summary as structured JSON */
export function formatLogsJson(
  logs: LogEntry[],
  filter: LogFilter,
  exportedAt: number = Date.now(),
): string {
  return JSON.stringify(
    {
      schema: 'sovereigngrid.psycho-hybrid.logs.v1',
      exportedAt: new Date(exportedAt).toISOString(),
      totalRecords: logs.length,
      filter,
      records: logs.map((e) => ({
        ...e,
        timestampIso: new Date(e.timestamp).toISOString(),
      })),
    },
    null,
    2,
  );
}

/** Convert an epoch timestamp to local `YYYY-MM-DDTHH:mm` for datetime-local inputs */
export function toDateTimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
