export type NodeId = 'node-a' | 'node-b' | 'router' | 'cloud-fallback' | 'wireguard';

export type AgentRole =
  | 'orchestrator'
  | 'browser-runner'
  | 'coder'
  | 'researcher'
  | 'auditor';

export type LogSeverity = 'info' | 'warn' | 'error' | 'audit';

export type LogCategory =
  | 'inference'
  | 'fast-path'
  | 'auditor'
  | 'gate'
  | 'wireguard'
  | 'fallback'
  | 'workflow'
  | 'power'
  | 'redaction'
  | 'voice';

export type TimeframeKey = '15m' | '1h' | '6h' | '24h' | '7d';

export type FallbackMode = 'off' | 'auto-urgent' | 'forced-cloud';

export type RouteTarget = 'fast-path-sqlite' | 'local-gemma' | 'local-mlx' | 'cloud-fallback';

export type GateStatus = 'pending' | 'approved' | 'rejected';

export type ModelPowerState = 'loaded' | 'idle-countdown' | 'unloaded' | 'waking';

export interface TelemetryPoint {
  timestamp: number; // epoch ms
  archCpuPct: number;
  archRamGb: number; // out of 64
  rtxVramGb: number; // out of 12
  rtxTempC: number;
  archWatts: number;
  m5UnifiedGb: number; // out of 32
  m5CpuPct: number;
  m5MlxTps: number;
  m5Watts: number;
  wgRttMs: number;
  wgThroughputMbps: number;
  fastPathPct: number; // % handled <5ms zero-LLM
  localLlmPct: number;
  cloudFallbackPct: number;
  avgLatencyMs: number;
  queueDepth: number;
}

export interface AgentContainer {
  id: string;
  role: AgentRole;
  name: string;
  containerId: string;
  mcpScope: string;
  status: 'active' | 'idle' | 'paused' | 'verifying';
  cpuPct: number;
  ramMb: number;
  tasksCompleted: number;
  jsonHandoffs: number;
  lastAction: string;
  voiceCheckpoint: string;
  voiceLicense: 'owned-clean' | 'permissive-base' | 'cc-by-nc-warning';
  isolatedFs: boolean;
  accentHex: string;
}

export interface DestructiveGateItem {
  id: string;
  timestamp: number;
  agentRole: AgentRole;
  actionType: 'file-delete' | 'external-message' | 'financial-action' | 'system-write';
  summary: string;
  target: string;
  riskLevel: 'high' | 'critical';
  status: GateStatus;
  auditorVerdict: string;
  decidedAt?: number;
  decidedBy?: string;
}

export interface AdversarialCheck {
  id: string;
  timestamp: number;
  taskTitle: string;
  primaryClaim: string;
  runtimeEvidence: string;
  outcome: 'verified' | 'mismatch-blocked' | 'escalated';
  deltaSummary: string;
  mlxLatencyMs: number;
}

export interface CompiledWorkflow {
  id: string;
  name: string;
  target: string;
  mode: 'deterministic-script' | 'self-healing-llm';
  avgDurationMs: number;
  runsCompleted: number;
  selectorHealthPct: number;
  lastRunAt: number;
}

export interface LogEntry {
  id: string;
  timestamp: number;
  node: NodeId;
  severity: LogSeverity;
  category: LogCategory;
  source: string;
  message: string;
  latencyMs: number;
  routeTarget?: RouteTarget;
  metadata?: string;
}

export interface FallbackPolicy {
  mode: FallbackMode;
  busyVramThresholdPct: number; // default 88
  maxQueueDepth: number; // default 8
  maxLocalLatencyMs: number; // default 450
  providerLabel: string;
  urgentOnly: boolean;
}

export interface PowerConfig {
  idleUnloadEnabled: boolean;
  idleTimeoutSec: number; // default 300 (5 min)
  idleElapsedSec: number;
  modelState: ModelPowerState;
  savedWhToday: number;
}

export interface FastPathRule {
  id: string;
  pattern: string;
  route: RouteTarget;
  description: string;
  hits: number;
  avgLatencyMs: number;
}

export interface RouteDecision {
  target: RouteTarget;
  label: string;
  estimatedLatencyMs: number;
  reason: string;
  matchedRule?: string;
  isUrgent: boolean;
  costEstimate: string;
  bypassedLlm: boolean;
}

export interface RedactionSample {
  id: string;
  site: string;
  capturedAt: number;
  boxesRedacted: number;
  fields: string[];
  vlmBlockedRaw: boolean;
}

export interface SystemState {
  selectedEntityId: string; // 'node-a' | 'node-b' | 'cloud-fallback' | agent id
  timeframe: TimeframeKey;
  burstActive: boolean;
  burstRemainingSec: number;
  redactionEnabled: boolean;
  telemetryHistory: TelemetryPoint[];
  agents: AgentContainer[];
  gates: DestructiveGateItem[];
  audits: AdversarialCheck[];
  workflows: CompiledWorkflow[];
  logs: LogEntry[];
  fastPathRules: FastPathRule[];
  redactionSamples: RedactionSample[];
  fallbackPolicy: FallbackPolicy;
  powerConfig: PowerConfig;
  fallbackCountToday: number;
  nftablesBlockedToday: number;
  telemetryStripped: boolean;
  voiceIntercomState: 'standby' | 'listening' | 'barge-in';
  activeVoiceAgentId: string;
  lastTickAt: number;
}

export interface LogFilter {
  search: string;
  node: NodeId | 'all';
  severity: LogSeverity | 'all';
  category: LogCategory | 'all';
  startIso: string; // '' or datetime-local string
  endIso: string; // '' or datetime-local string
}

export type ActiveView = 'topology' | 'telemetry' | 'swarm' | 'logs' | 'routing';
