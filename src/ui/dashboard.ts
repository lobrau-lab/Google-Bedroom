import {
  applyGateDecision,
  classifyRoute,
  filterLogs,
  filterTelemetryByTimeframe,
  formatLogsCsv,
  formatLogsJson,
  toDateTimeLocalValue,
} from '../core/engine';
import type {
  ActiveView,
  FallbackMode,
  LogCategory,
  LogFilter,
  LogSeverity,
  NodeId,
  RouteDecision,
  SystemState,
  TimeframeKey,
} from '../core/types';
import { TelemetryChart } from './charts';

export interface DashboardCallbacks {
  getState: () => SystemState;
  setState: (next: SystemState) => void;
  focusEntity: (entityId: string) => void;
  enterXR: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatTimeAgo(ts: number, now: number): string {
  const diffSec = Math.max(0, Math.round((now - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

function formatIsoShort(ts: number): string {
  const d = new Date(ts);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}`;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export class DashboardController {
  private readonly cb: DashboardCallbacks;
  private readonly root: HTMLElement;
  private readonly main: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly dockWrap: HTMLElement;
  private readonly dockToggle: HTMLButtonElement;
  private readonly sceneBadge: HTMLElement;
  private readonly navButtons = new Map<ActiveView, HTMLButtonElement>();
  private readonly panelOverlay: HTMLElement;

  private activeView: ActiveView = 'topology';
  private dockCollapsed = false;
  private toastTimer = 0;
  private lastRouteDecision: RouteDecision | null = null;
  private routerQuery = 'status check WireGuard wg0';
  private routerUrgent = false;

  private logFilter: LogFilter = {
    search: '',
    node: 'all',
    severity: 'all',
    category: 'all',
    startIso: '',
    endIso: '',
  };

  // Live KPI elements inside Topology dock
  private kpiVram!: HTMLElement;
  private kpiVramSub!: HTMLElement;
  private kpiM5!: HTMLElement;
  private kpiM5Sub!: HTMLElement;
  private kpiWg!: HTMLElement;
  private kpiWgSub!: HTMLElement;
  private kpiFast!: HTMLElement;
  private kpiFastSub!: HTMLElement;
  private kpiGates!: HTMLElement;
  private kpiGatesSub!: HTMLElement;
  private kpiFallback!: HTMLElement;
  private kpiFallbackSub!: HTMLElement;
  private burstBtn!: HTMLButtonElement;
  private powerBtn!: HTMLButtonElement;
  private nodeButtons = new Map<string, HTMLButtonElement>();

  // Charts instantiated once and reused across updates
  private charts: TelemetryChart[] = [];

  // Cached dynamic handles for Logs view so inputs never lose focus on live tick
  private logsTableBody?: HTMLElement;
  private logsCountLabel?: HTMLElement;
  private logsEmptyState?: HTMLElement;

  private onKeyDownBound = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'h' || e.key === 'H') {
      if (this.activeView === 'topology') this.toggleDock();
    }
  };

  private onResizeBound = () => {
    if (this.activeView === 'telemetry') {
      for (const c of this.charts) c.resizeAndDraw();
    }
  };

  constructor(container: HTMLElement, cb: DashboardCallbacks) {
    this.cb = cb;

    this.root = el('div', 'sg-shell');
    this.toast = el('div', 'sg-toast is-hidden');
    this.toast.setAttribute('role', 'status');
    this.toast.setAttribute('aria-live', 'polite');

    // Top bar (3-zone contract)
    const topbar = el('header', 'sg-topbar');
    const brand = el('div', 'sg-brand', 'Psycho Hybrid');

    const nav = el('nav', 'sg-nav');
    nav.setAttribute('aria-label', 'Primary views');
    const tabs: Array<{ id: ActiveView; label: string }> = [
      { id: 'topology', label: 'Topology' },
      { id: 'telemetry', label: 'Telemetry' },
      { id: 'swarm', label: 'Swarm & Gates' },
      { id: 'logs', label: 'Logs & Export' },
      { id: 'routing', label: 'Routing & Power' },
    ];
    for (const t of tabs) {
      const btn = el('button', 'sg-nav-btn', t.label);
      btn.type = 'button';
      btn.dataset.viewTab = t.id;
      btn.addEventListener('click', () => this.setView(t.id));
      this.navButtons.set(t.id, btn);
      nav.appendChild(btn);
    }

    const enterXrBtn = el('button', 'sg-primary-cta', 'Enter XR');
    enterXrBtn.type = 'button';
    enterXrBtn.addEventListener('click', () => this.cb.enterXR());

    topbar.append(brand, nav, enterXrBtn);

    // Subtle top-left title hint on 3D view
    this.sceneBadge = el('div', 'sg-scene-badge');
    const sbTitle = el('strong', undefined, 'SovereignGrid Mesh');
    const sbSub = el('span', undefined, 'Drag to orbit · Scroll to zoom · Click a node to inspect');
    this.sceneBadge.append(sbTitle, sbSub);

    // Main area holding overlay views
    this.main = el('main', 'sg-main');
    this.panelOverlay = el('div', 'sg-panel-overlay');
    this.panelOverlay.hidden = true;
    this.main.appendChild(this.panelOverlay);

    // Bottom collapsible KPI dock (Topology view)
    this.dockWrap = el('div', 'sg-dock-wrap');
    this.dockToggle = el('button', 'sg-dock-toggle', 'Hide Metrics');
    this.dockToggle.type = 'button';
    this.dockToggle.setAttribute('aria-expanded', 'true');
    this.dockToggle.addEventListener('click', () => this.toggleDock());

    const dock = this.buildDock();
    this.dockWrap.append(this.dockToggle, dock);

    this.root.append(topbar, this.sceneBadge, this.main, this.dockWrap, this.toast);
    container.appendChild(this.root);

    this.initCharts();
    this.lastRouteDecision = classifyRoute(this.routerQuery, this.cb.getState(), this.routerUrgent);
    this.setView('topology');

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('resize', this.onResizeBound);
  }

  private buildDock(): HTMLElement {
    const dock = el('section', 'sg-dock');
    dock.setAttribute('aria-label', 'Live telemetry dock');

    const kpiRow = el('div', 'sg-kpi-row');

    const makeKpi = (label: string) => {
      const box = el('div', 'sg-kpi');
      const l = el('div', 'sg-kpi-label', label);
      const v = el('div', 'sg-kpi-value', '—');
      const s = el('div', 'sg-kpi-sub', '—');
      box.append(l, v, s);
      kpiRow.appendChild(box);
      return [v, s] as const;
    };

    [this.kpiVram, this.kpiVramSub] = makeKpi('Arch RTX 5070 VRAM');
    [this.kpiM5, this.kpiM5Sub] = makeKpi('M5 Unified Memory');
    [this.kpiWg, this.kpiWgSub] = makeKpi('WireGuard wg0 RTT');
    [this.kpiFast, this.kpiFastSub] = makeKpi('Fast-Path Hit Rate');
    [this.kpiGates, this.kpiGatesSub] = makeKpi('Pending Gates');
    [this.kpiFallback, this.kpiFallbackSub] = makeKpi('Cloud Fallback');

    const controls = el('div', 'sg-dock-controls');
    const nodeTabs = el('div', 'sg-node-tabs');
    const targets: Array<{ id: string; label: string }> = [
      { id: 'node-a', label: 'Node A · Arch' },
      { id: 'node-b', label: 'Node B · M5' },
      { id: 'agent-orchestrator', label: 'Orchestrator' },
      { id: 'agent-browser', label: 'Browser' },
      { id: 'agent-auditor', label: 'Auditor' },
      { id: 'cloud-fallback', label: 'Cloud Relay' },
    ];
    for (const t of targets) {
      const b = el('button', 'btn-secondary', t.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        const next = { ...this.cb.getState(), selectedEntityId: t.id };
        this.cb.setState(next);
        this.cb.focusEntity(t.id);
        this.refreshDock();
      });
      this.nodeButtons.set(t.id, b);
      nodeTabs.appendChild(b);
    }

    const actions = el('div', 'sg-action-group');
    this.burstBtn = el('button', 'btn-warn', 'Simulate Burst');
    this.burstBtn.type = 'button';
    this.burstBtn.addEventListener('click', () => this.triggerBurst());

    this.powerBtn = el('button', 'btn-secondary', 'Unload VRAM');
    this.powerBtn.type = 'button';
    this.powerBtn.addEventListener('click', () => this.toggleVramPower());

    actions.append(this.burstBtn, this.powerBtn);
    controls.append(nodeTabs, actions);
    dock.append(kpiRow, controls);
    return dock;
  }

  private initCharts() {
    this.charts = [
      new TelemetryChart({
        id: 'rtx-vram',
        title: 'Arch RTX 5070 VRAM & Thermal',
        subtitle: 'llama.cpp primary Gemma quant (12 GB ceiling)',
        min: 0,
        max: 12,
        unit: 'GB',
        thresholdValue: 10.56,
        thresholdLabel: '88% busy failover',
        series: [
          { key: 'rtxVramGb', label: 'VRAM Used', color: '#38bdf8', fillAlpha: 0.24, unit: 'GB', decimals: 2 },
        ],
      }),
      new TelemetryChart({
        id: 'arch-cpu',
        title: 'Node A CPU Load & Package Power',
        subtitle: 'Ryzen 7 7800X3D · 64 GB DDR5 · Fastify / pg-boss',
        min: 0,
        max: 100,
        unit: '%',
        series: [
          { key: 'archCpuPct', label: 'CPU Load', color: '#34d399', fillAlpha: 0.2, unit: '%', decimals: 1 },
        ],
      }),
      new TelemetryChart({
        id: 'm5-unified',
        title: 'Node B M5 Unified Memory',
        subtitle: 'Apple Silicon MLX voice clone & adversarial auditor',
        min: 0,
        max: 32,
        unit: 'GB',
        series: [
          { key: 'm5UnifiedGb', label: 'Unified RAM', color: '#f472b6', fillAlpha: 0.22, unit: 'GB', decimals: 1 },
        ],
      }),
      new TelemetryChart({
        id: 'wg-rtt',
        title: 'WireGuard wg0 Tunnel Latency',
        subtitle: 'Encrypted Arch ↔ M5 split-host round-trip time',
        min: 0,
        unit: 'ms',
        series: [
          { key: 'wgRttMs', label: 'RTT', color: '#a78bfa', fillAlpha: 0.22, unit: 'ms', decimals: 2 },
        ],
      }),
      new TelemetryChart({
        id: 'routing-split',
        title: 'Routing Mix (Fast-Path vs LLM vs Cloud)',
        subtitle: 'Stacked traffic share (%) across inference tiers',
        stacked: true,
        unit: '%',
        series: [
          { key: 'fastPathPct', label: 'Fast-Path <5ms', color: '#34d399', unit: '%', decimals: 1 },
          { key: 'localLlmPct', label: 'Local LLM', color: '#38bdf8', unit: '%', decimals: 1 },
          { key: 'cloudFallbackPct', label: 'Cloud Fallback', color: '#f59e0b', unit: '%', decimals: 1 },
        ],
      }),
      new TelemetryChart({
        id: 'latency-queue',
        title: 'End-to-End Request Latency',
        subtitle: 'Weighted average latency across cache, local, and cloud',
        min: 0,
        unit: 'ms',
        thresholdValue: 450,
        thresholdLabel: 'SLA cap 450 ms',
        series: [
          { key: 'avgLatencyMs', label: 'Avg Latency', color: '#f59e0b', fillAlpha: 0.18, unit: 'ms', decimals: 0 },
        ],
      }),
    ];
  }

  public showToast(msg: string) {
    this.toast.textContent = msg;
    this.toast.classList.remove('is-hidden');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.add('is-hidden');
    }, 3200);
  }

  public toggleDock() {
    this.dockCollapsed = !this.dockCollapsed;
    this.dockWrap.classList.toggle('is-collapsed', this.dockCollapsed);
    this.dockToggle.textContent = this.dockCollapsed ? 'Show Metrics' : 'Hide Metrics';
    this.dockToggle.setAttribute('aria-expanded', String(!this.dockCollapsed));
  }

  public setView(view: ActiveView) {
    this.activeView = view;
    document.body.dataset.view = view;
    this.navButtons.forEach((btn, id) => {
      btn.classList.toggle('is-active', id === view);
      btn.setAttribute('aria-current', id === view ? 'page' : 'false');
    });

    const isTopo = view === 'topology';
    this.panelOverlay.hidden = isTopo;
    this.dockWrap.hidden = !isTopo;
    this.sceneBadge.hidden = !isTopo;

    if (!isTopo) {
      this.renderActivePanel();
    } else {
      this.refreshDock();
    }
  }

  private triggerBurst() {
    const state = this.cb.getState();
    const now = Date.now();
    if (state.burstActive) {
      this.cb.setState({ ...state, burstActive: false, burstRemainingSec: 0 });
      this.showToast('Workload burst cleared — returning to nominal load');
    } else {
      this.cb.setState({
        ...state,
        burstActive: true,
        burstRemainingSec: 22,
        powerConfig: { ...state.powerConfig, modelState: 'loaded', idleElapsedSec: 0 },
        logs: [
          {
            id: `log-burst-${now}`,
            timestamp: now,
            node: 'node-a' as const,
            severity: 'warn' as const,
            category: 'inference' as const,
            source: 'load-injector',
            message: 'Simulated concurrent swarm burst; monitoring VRAM failover threshold',
            latencyMs: 1.2,
          },
          ...state.logs,
        ].slice(0, 300),
      });
      this.showToast('Burst spike active — watch VRAM failover to cloud relay');
    }
    this.onStateUpdated(false);
  }

  private toggleVramPower() {
    const state = this.cb.getState();
    const now = Date.now();
    const isUnloaded = state.powerConfig.modelState === 'unloaded';
    if (isUnloaded) {
      this.cb.setState({
        ...state,
        powerConfig: { ...state.powerConfig, modelState: 'waking', idleElapsedSec: 0 },
        logs: [
          {
            id: `log-wake-${now}`,
            timestamp: now,
            node: 'node-a' as const,
            severity: 'info' as const,
            category: 'power' as const,
            source: 'vram-governor',
            message: 'Waking llama.cpp quant onto RTX 5070 on demand',
            latencyMs: 18,
          },
          ...state.logs,
        ].slice(0, 300),
      });
      this.showToast('Waking RTX 5070 model seamlessly');
    } else {
      const latest = state.telemetryHistory[state.telemetryHistory.length - 1];
      this.cb.setState({
        ...state,
        burstActive: false,
        burstRemainingSec: 0,
        telemetryHistory: [
          ...state.telemetryHistory,
          { ...latest, timestamp: now, rtxVramGb: 0.65, rtxTempC: 34, archWatts: 54, queueDepth: 0 },
        ].slice(-260),
        powerConfig: {
          ...state.powerConfig,
          modelState: 'unloaded',
          idleElapsedSec: state.powerConfig.idleTimeoutSec,
        },
        logs: [
          {
            id: `log-unload-${now}`,
            timestamp: now,
            node: 'node-a' as const,
            severity: 'info' as const,
            category: 'power' as const,
            source: 'vram-governor',
            message: 'Manual VRAM unload completed; Arch host dropped to cool idle',
            latencyMs: 36,
            metadata: 'vram=0.65GB',
          },
          ...state.logs,
        ].slice(0, 300),
      });
      this.showToast('RTX 5070 VRAM unloaded — idle power reduced');
    }
    this.onStateUpdated(false);
  }

  public onStateUpdated(fromTick = true) {
    this.refreshDock();
    if (this.activeView === 'telemetry') {
      const state = this.cb.getState();
      const series = filterTelemetryByTimeframe(state.telemetryHistory, state.timeframe);
      for (const c of this.charts) c.update(series);
    } else if (this.activeView === 'logs' && fromTick) {
      this.refreshLogsRows();
    } else if (!fromTick && this.activeView !== 'topology') {
      this.renderActivePanel();
    }
  }

  private refreshDock() {
    const state = this.cb.getState();
    const latest = state.telemetryHistory[state.telemetryHistory.length - 1];
    if (!latest) return;

    const pendingGates = state.gates.filter((g) => g.status === 'pending').length;
    const vramPct = Math.round((latest.rtxVramGb / 12) * 100);

    this.kpiVram.textContent = `${latest.rtxVramGb.toFixed(1)} / 12 GB`;
    this.kpiVramSub.textContent =
      state.powerConfig.modelState === 'unloaded'
        ? 'Unloaded · cool idle'
        : `${vramPct}% · ${latest.rtxTempC.toFixed(0)}°C · ${latest.archWatts.toFixed(0)}W`;

    this.kpiM5.textContent = `${latest.m5UnifiedGb.toFixed(1)} / 32 GB`;
    this.kpiM5Sub.textContent = `MLX ${latest.m5MlxTps.toFixed(0)} tok/s · ${latest.m5Watts.toFixed(1)}W`;

    this.kpiWg.textContent = `${latest.wgRttMs.toFixed(2)} ms`;
    this.kpiWgSub.textContent = `${latest.wgThroughputMbps.toFixed(0)} Mbps · airgapped`;

    this.kpiFast.textContent = `${latest.fastPathPct.toFixed(0)}%`;
    this.kpiFastSub.textContent = `Avg ${latest.avgLatencyMs.toFixed(0)} ms · Q=${latest.queueDepth}`;

    this.kpiGates.textContent = String(pendingGates);
    this.kpiGatesSub.textContent = pendingGates > 0 ? 'Approval required' : 'All clear';

    const fbActive = latest.cloudFallbackPct > 0 || state.fallbackPolicy.mode === 'forced-cloud';
    this.kpiFallback.textContent = fbActive ? 'Active' : 'Standby';
    this.kpiFallback.style.color = fbActive ? 'var(--accent-amber)' : 'var(--accent-emerald)';
    this.kpiFallbackSub.textContent = `${state.fallbackCountToday} diverted today`;

    this.burstBtn.textContent = state.burstActive
      ? `Stop Burst (${Math.ceil(state.burstRemainingSec)}s)`
      : 'Simulate Burst';
    this.powerBtn.textContent =
      state.powerConfig.modelState === 'unloaded' ? 'Wake Model' : 'Unload VRAM';

    this.nodeButtons.forEach((btn, id) => {
      btn.classList.toggle('is-selected', state.selectedEntityId === id);
    });
  }

  private renderActivePanel() {
    this.panelOverlay.innerHTML = '';
    const inner = el('div', 'sg-panel-inner');
    this.panelOverlay.appendChild(inner);

    if (this.activeView === 'telemetry') this.renderTelemetryView(inner);
    else if (this.activeView === 'swarm') this.renderSwarmView(inner);
    else if (this.activeView === 'logs') this.renderLogsView(inner);
    else if (this.activeView === 'routing') this.renderRoutingView(inner);
  }

  private renderTelemetryView(parent: HTMLElement) {
    const state = this.cb.getState();

    const head = el('div', 'sg-section-head');
    const titleBox = el('div');
    titleBox.append(
      el('h2', 'sg-h2', 'Real-Time Resource Telemetry'),
      el('p', 'sg-sub', 'Split-host performance across Node A (Arch RTX 5070), Node B (M5 MacBook Air), and WireGuard wg0.'),
    );

    const rightControls = el('div', 'sg-action-group');
    const tfGroup = el('div', 'sg-segmented');
    const tfs: TimeframeKey[] = ['15m', '1h', '6h', '24h', '7d'];
    for (const tf of tfs) {
      const b = el('button', `sg-seg-btn${state.timeframe === tf ? ' is-active' : ''}`, tf);
      b.type = 'button';
      b.addEventListener('click', () => {
        this.cb.setState({ ...this.cb.getState(), timeframe: tf });
        this.renderActivePanel();
      });
      tfGroup.appendChild(b);
    }

    const burst = el('button', 'btn-warn', state.burstActive ? 'Stop Burst' : 'Simulate Burst');
    burst.type = 'button';
    burst.addEventListener('click', () => this.triggerBurst());

    const exportBtn = el('button', 'btn-secondary', 'Export Telemetry CSV');
    exportBtn.type = 'button';
    exportBtn.addEventListener('click', () => {
      const pts = filterTelemetryByTimeframe(this.cb.getState().telemetryHistory, this.cb.getState().timeframe);
      const header = 'timestamp_iso,arch_cpu_pct,arch_ram_gb,rtx_vram_gb,rtx_temp_c,arch_watts,m5_unified_gb,m5_mlx_tps,wg_rtt_ms,wg_mbps,fast_path_pct,local_llm_pct,cloud_fallback_pct,avg_latency_ms,queue_depth';
      const rows = pts.map((p) =>
        [
          new Date(p.timestamp).toISOString(),
          p.archCpuPct,
          p.archRamGb,
          p.rtxVramGb,
          p.rtxTempC,
          p.archWatts,
          p.m5UnifiedGb,
          p.m5MlxTps,
          p.wgRttMs,
          p.wgThroughputMbps,
          p.fastPathPct,
          p.localLlmPct,
          p.cloudFallbackPct,
          p.avgLatencyMs,
          p.queueDepth,
        ].join(','),
      );
      downloadFile(
        `sovereigngrid-telemetry-${this.cb.getState().timeframe}.csv`,
        [header, ...rows].join('\n'),
        'text/csv;charset=utf-8',
      );
      this.showToast(`Exported ${pts.length} telemetry samples (${this.cb.getState().timeframe})`);
    });

    rightControls.append(tfGroup, burst, exportBtn);
    head.append(titleBox, rightControls);

    const grid = el('div', 'charts-grid');
    const series = filterTelemetryByTimeframe(state.telemetryHistory, state.timeframe);
    for (const c of this.charts) {
      grid.appendChild(c.element);
    }
    parent.append(head, grid);

    // Draw after DOM layout so bounding rect width is accurate
    window.requestAnimationFrame(() => {
      for (const c of this.charts) c.update(series);
    });
  }

  private renderSwarmView(parent: HTMLElement) {
    const state = this.cb.getState();
    const now = Date.now();
    const pendingCount = state.gates.filter((g) => g.status === 'pending').length;

    const head = el('div', 'sg-section-head');
    const tb = el('div');
    tb.append(
      el('h2', 'sg-h2', 'Isolated Multi-Agent Swarm & Verification Gates'),
      el('p', 'sg-sub', 'Each agent runs inside its own ephemeral container with scoped MCP tokens, JSON-only handoffs, and server-enforced approval gates.'),
    );
    head.append(tb, el('div', 'meta-line mono', `${state.agents.length} Containers · ${pendingCount} Pending Gates · ${state.nftablesBlockedToday} Egress Drops Today`));
    parent.appendChild(head);

    // 1. Agent containers row
    const agentGrid = el('div', 'agent-grid');
    for (const agent of state.agents) {
      const card = el('article', 'agent-item');
      const itemHead = el('div', 'agent-item-head');
      const name = el('strong', undefined, agent.name);
      const statusCls =
        agent.status === 'active'
          ? 'status-ok'
          : agent.status === 'verifying'
            ? 'status-info'
            : 'status-text';
      const st = el('span', `status-text ${statusCls}`, agent.status);
      itemHead.append(name, st);

      const idLine = el('div', 'meta-line mono', `${agent.containerId} · FS isolated`);
      const scope = el('div', 'kv-stack');
      scope.append(el('span', undefined, 'MCP Scope'), el('span', 'mono', agent.mcpScope));
      const res = el('div', 'kv-row');
      res.append(el('span', undefined, 'Load'), el('span', 'mono', `${agent.cpuPct.toFixed(1)}% · ${agent.ramMb} MB`));
      const hand = el('div', 'kv-row');
      hand.append(el('span', undefined, 'JSON Handoffs'), el('span', 'mono', String(agent.jsonHandoffs)));
      const voice = el('div', 'kv-row');
      voice.append(
        el('span', undefined, 'Voice Model'),
        el(
          'span',
          `mono ${agent.voiceLicense === 'cc-by-nc-warning' ? 'status-warn' : ''}`,
          agent.voiceLicense === 'cc-by-nc-warning' ? 'CC-BY-NC (!)' : agent.voiceCheckpoint,
        ),
      );
      const last = el('div', 'sg-sub', agent.lastAction);

      card.append(itemHead, idLine, scope, res, hand, voice, last);
      agentGrid.appendChild(card);
    }
    parent.appendChild(agentGrid);

    // 2. Destructive-Action Gate + Adversarial Auditor
    const split = el('div', 'grid-2');

    const gateBox = el('section', 'surface-box');
    gateBox.appendChild(el('h3', 'box-title', `Hard Destructive-Action Gate (${pendingCount} pending)`));
    for (const gate of state.gates) {
      const item = el('div', 'gate-item');
      const top = el('div', 'kv-row');
      top.append(
        el('strong', undefined, `${gate.id} · ${gate.actionType}`),
        el(
          'span',
          `status-text ${gate.status === 'pending' ? 'status-warn' : gate.status === 'approved' ? 'status-ok' : 'status-err'}`,
          gate.status,
        ),
      );
      item.append(
        top,
        el('div', undefined, gate.summary),
        el('div', 'meta-line mono', `${gate.target} · ${formatTimeAgo(gate.timestamp, now)}`),
        el('div', 'sg-sub', gate.auditorVerdict),
      );

      if (gate.status === 'pending') {
        const btns = el('div', 'gate-actions');
        const approve = el('button', 'btn-approve', `Approve ${gate.id}`);
        approve.type = 'button';
        approve.addEventListener('click', () => {
          const updated = applyGateDecision(this.cb.getState(), gate.id, 'approved', Date.now());
          this.cb.setState(updated);
          this.showToast(`Approved ${gate.id} — logged to audit trail`);
          this.renderActivePanel();
          this.refreshDock();
        });

        const reject = el('button', 'btn-danger', `Reject ${gate.id}`);
        reject.type = 'button';
        reject.addEventListener('click', () => {
          const updated = applyGateDecision(this.cb.getState(), gate.id, 'rejected', Date.now());
          this.cb.setState(updated);
          this.showToast(`Rejected ${gate.id} — blocked and recorded`);
          this.renderActivePanel();
          this.refreshDock();
        });

        btns.append(approve, reject);
        item.appendChild(btns);
      }
      gateBox.appendChild(item);
    }

    const auditBox = el('section', 'surface-box');
    auditBox.appendChild(el('h3', 'box-title', 'Adversarial Cross-Model Auditor (Literal vs Runtime)'));
    for (const aud of state.audits) {
      const item = el('div', 'gate-item');
      const top = el('div', 'kv-row');
      top.append(
        el('strong', undefined, aud.taskTitle),
        el(
          'span',
          `status-text ${aud.outcome === 'verified' ? 'status-ok' : aud.outcome === 'mismatch-blocked' ? 'status-err' : 'status-warn'}`,
          `${aud.outcome} · ${aud.mlxLatencyMs}ms`,
        ),
      );
      item.append(
        top,
        el('div', 'sg-sub', `Claim: ${aud.primaryClaim}`),
        el('div', 'meta-line mono', `Evidence: ${aud.runtimeEvidence}`),
      );
      auditBox.appendChild(item);
    }

    split.append(gateBox, auditBox);
    parent.appendChild(split);

    // 3. Teach a Task Compiler + Pre-Vision Screenshot Redaction
    const bottomSplit = el('div', 'grid-2');

    const wfBox = el('section', 'surface-box');
    wfBox.appendChild(el('h3', 'box-title', 'Compiled Deterministic Workflows ("Teach a Task")'));
    for (const wf of state.workflows) {
      const item = el('div', 'gate-item');
      const top = el('div', 'kv-row');
      top.append(
        el('strong', undefined, wf.name),
        el(
          'span',
          `status-text ${wf.mode === 'deterministic-script' ? 'status-ok' : 'status-warn'}`,
          wf.mode === 'deterministic-script' ? 'zero-LLM script' : 'self-healing fallback',
        ),
      );
      item.append(
        top,
        el('div', 'meta-line mono', `${wf.target} · ${wf.avgDurationMs} ms · ${wf.runsCompleted} runs · ${wf.selectorHealthPct}% selector health`),
      );
      wfBox.appendChild(item);
    }

    const redactBox = el('section', 'surface-box');
    const rHead = el('div', 'kv-row');
    rHead.appendChild(el('h3', 'box-title', 'Pre-Vision Screenshot Redaction'));
    const rToggle = el(
      'button',
      `btn-secondary${state.redactionEnabled ? ' is-selected' : ''}`,
      state.redactionEnabled ? 'Redaction: On' : 'Redaction: Off',
    );
    rToggle.type = 'button';
    rToggle.addEventListener('click', () => {
      const cur = this.cb.getState();
      this.cb.setState({ ...cur, redactionEnabled: !cur.redactionEnabled });
      this.renderActivePanel();
    });
    rHead.appendChild(rToggle);
    redactBox.appendChild(rHead);
    redactBox.appendChild(
      el(
        'p',
        'sg-sub',
        'Local OCR/bounding-box filter blacks out password and card fields before frames are persisted or passed to a local VLM.',
      ),
    );

    const preview = el('div', 'redact-frame');
    preview.append(
      el('div', 'meta-line mono', 'vault.internal / login-form · Browser Sandbox Frame'),
      el(
        'div',
        `redact-field ${state.redactionEnabled ? 'is-masked' : 'is-raw'}`,
        state.redactionEnabled ? '████████████████  [REDACTED: input[type="password"]]' : 's0vereign-vault-passphrase!',
      ),
      el(
        'div',
        `redact-field ${state.redactionEnabled ? 'is-masked' : 'is-raw'}`,
        state.redactionEnabled ? '██████            [REDACTED: input[name="totp_code"]]' : '482 913',
      ),
    );
    redactBox.appendChild(preview);

    bottomSplit.append(wfBox, redactBox);
    parent.appendChild(bottomSplit);
  }

  private renderLogsView(parent: HTMLElement) {
    const head = el('div', 'sg-section-head');
    const tb = el('div');
    tb.append(
      el('h2', 'sg-h2', 'Audit Logs & Custom Date-Range Export'),
      el('p', 'sg-sub', 'Filter mesh telemetry, firewall drops, fallback escalations, and human gate approvals. Export exact filtered views as CSV or JSON.'),
    );

    const exportGroup = el('div', 'sg-action-group');
    const csvBtn = el('button', 'btn-approve', 'Export CSV');
    csvBtn.type = 'button';
    csvBtn.addEventListener('click', () => {
      const rows = filterLogs(this.cb.getState().logs, this.logFilter);
      downloadFile(
        `psycho-hybrid-logs-${new Date().toISOString().slice(0, 10)}.csv`,
        formatLogsCsv(rows),
        'text/csv;charset=utf-8',
      );
      this.showToast(`Downloaded CSV with ${rows.length} log entries`);
    });

    const jsonBtn = el('button', 'btn-secondary', 'Export JSON');
    jsonBtn.type = 'button';
    jsonBtn.addEventListener('click', () => {
      const rows = filterLogs(this.cb.getState().logs, this.logFilter);
      downloadFile(
        `psycho-hybrid-logs-${new Date().toISOString().slice(0, 10)}.json`,
        formatLogsJson(rows, this.logFilter),
        'application/json;charset=utf-8',
      );
      this.showToast(`Downloaded JSON with ${rows.length} log entries`);
    });

    exportGroup.append(csvBtn, jsonBtn);
    head.append(tb, exportGroup);
    parent.appendChild(head);

    // Filter toolbar with custom date-range pickers
    const toolbar = el('div', 'logs-toolbar');

    const searchGroup = el('div', 'field-group');
    searchGroup.style.flex = '1 1 200px';
    const searchLabel = el('label', undefined, 'Search message / source');
    searchLabel.htmlFor = 'log-search-input';
    const searchInput = el('input', 'sg-input');
    searchInput.id = 'log-search-input';
    searchInput.type = 'search';
    searchInput.placeholder = 'e.g. nftables, fallback, mlx...';
    searchInput.value = this.logFilter.search;
    searchInput.addEventListener('input', () => {
      this.logFilter.search = searchInput.value;
      this.refreshLogsRows();
    });
    searchGroup.append(searchLabel, searchInput);

    const nodeGroup = el('div', 'field-group');
    const nodeLabel = el('label', undefined, 'Node');
    nodeLabel.htmlFor = 'log-node-select';
    const nodeSel = el('select', 'sg-select');
    nodeSel.id = 'log-node-select';
    for (const [val, txt] of [
      ['all', 'All Nodes'],
      ['node-a', 'Node A · Arch'],
      ['node-b', 'Node B · M5'],
      ['router', 'Fast-Path Router'],
      ['wireguard', 'WireGuard wg0'],
      ['cloud-fallback', 'Cloud Fallback'],
    ]) {
      const opt = el('option', undefined, txt);
      opt.value = val;
      if (this.logFilter.node === val) opt.selected = true;
      nodeSel.appendChild(opt);
    }
    nodeSel.addEventListener('change', () => {
      this.logFilter.node = nodeSel.value as NodeId | 'all';
      this.refreshLogsRows();
    });
    nodeGroup.append(nodeLabel, nodeSel);

    const sevGroup = el('div', 'field-group');
    const sevLabel = el('label', undefined, 'Severity');
    sevLabel.htmlFor = 'log-sev-select';
    const sevSel = el('select', 'sg-select');
    sevSel.id = 'log-sev-select';
    for (const [val, txt] of [
      ['all', 'All Levels'],
      ['info', 'info'],
      ['audit', 'audit'],
      ['warn', 'warn'],
      ['error', 'error'],
    ]) {
      const opt = el('option', undefined, txt);
      opt.value = val;
      if (this.logFilter.severity === val) opt.selected = true;
      sevSel.appendChild(opt);
    }
    sevSel.addEventListener('change', () => {
      this.logFilter.severity = sevSel.value as LogSeverity | 'all';
      this.refreshLogsRows();
    });
    sevGroup.append(sevLabel, sevSel);

    const catGroup = el('div', 'field-group');
    const catLabel = el('label', undefined, 'Category');
    catLabel.htmlFor = 'log-cat-select';
    const catSel = el('select', 'sg-select');
    catSel.id = 'log-cat-select';
    for (const val of ['all', 'inference', 'fast-path', 'auditor', 'gate', 'wireguard', 'fallback', 'workflow', 'power', 'redaction', 'voice']) {
      const opt = el('option', undefined, val === 'all' ? 'All Categories' : val);
      opt.value = val;
      if (this.logFilter.category === val) opt.selected = true;
      catSel.appendChild(opt);
    }
    catSel.addEventListener('change', () => {
      this.logFilter.category = catSel.value as LogCategory | 'all';
      this.refreshLogsRows();
    });
    catGroup.append(catLabel, catSel);

    const startGroup = el('div', 'field-group');
    const startLabel = el('label', undefined, 'Start date / time');
    startLabel.htmlFor = 'log-start-date';
    const startInput = el('input', 'sg-input');
    startInput.id = 'log-start-date';
    startInput.type = 'datetime-local';
    startInput.value = this.logFilter.startIso;
    startInput.addEventListener('change', () => {
      this.logFilter.startIso = startInput.value;
      this.refreshLogsRows();
    });
    startGroup.append(startLabel, startInput);

    const endGroup = el('div', 'field-group');
    const endLabel = el('label', undefined, 'End date / time');
    endLabel.htmlFor = 'log-end-date';
    const endInput = el('input', 'sg-input');
    endInput.id = 'log-end-date';
    endInput.type = 'datetime-local';
    endInput.value = this.logFilter.endIso;
    endInput.addEventListener('change', () => {
      this.logFilter.endIso = endInput.value;
      this.refreshLogsRows();
    });
    endGroup.append(endLabel, endInput);

    toolbar.append(searchGroup, nodeGroup, sevGroup, catGroup, startGroup, endGroup);
    parent.appendChild(toolbar);

    // Quick range buttons + count line
    const quickRow = el('div', 'sg-dock-controls');
    quickRow.style.borderTop = 'none';
    quickRow.style.paddingTop = '0';

    const presetBtns = el('div', 'sg-node-tabs');
    const applyPreset = (hours: number | null) => {
      const now = Date.now();
      if (hours === null) {
        this.logFilter.startIso = '';
        this.logFilter.endIso = '';
      } else {
        this.logFilter.startIso = toDateTimeLocalValue(now - hours * 3600_000);
        this.logFilter.endIso = toDateTimeLocalValue(now + 60_000);
      }
      startInput.value = this.logFilter.startIso;
      endInput.value = this.logFilter.endIso;
      this.refreshLogsRows();
    };
    for (const [label, hrs] of [
      ['Last 1h', 1],
      ['Last 24h', 24],
      ['Last 7d', 168],
      ['Clear Dates', null],
    ] as const) {
      const b = el('button', 'btn-secondary', label);
      b.type = 'button';
      b.addEventListener('click', () => applyPreset(hrs));
      presetBtns.appendChild(b);
    }

    this.logsCountLabel = el('div', 'meta-line mono', '');
    quickRow.append(presetBtns, this.logsCountLabel);
    parent.appendChild(quickRow);

    // Table
    const wrap = el('div', 'table-scroll');
    const table = el('table', 'sg-table');
    const thead = el('thead');
    const htr = el('tr');
    for (const [txt, cls] of [
      ['Timestamp (UTC)', ''],
      ['Node', ''],
      ['Level', ''],
      ['Category', ''],
      ['Source', ''],
      ['Message', ''],
      ['Latency', 'col-num'],
    ]) {
      const th = el('th', cls || undefined, txt);
      htr.appendChild(th);
    }
    thead.appendChild(htr);
    this.logsTableBody = el('tbody');
    this.logsEmptyState = el('div', 'empty-state', 'No log entries match the selected filters or date range.');
    this.logsEmptyState.hidden = true;
    table.append(thead, this.logsTableBody);
    wrap.append(table, this.logsEmptyState);
    parent.appendChild(wrap);

    this.refreshLogsRows();
  }

  private refreshLogsRows() {
    if (!this.logsTableBody || !this.logsCountLabel || !this.logsEmptyState) return;
    const allLogs = this.cb.getState().logs;
    const rows = filterLogs(allLogs, this.logFilter);

    this.logsCountLabel.textContent = `Showing ${rows.length} of ${allLogs.length} entries`;
    this.logsTableBody.innerHTML = '';

    if (rows.length === 0) {
      this.logsEmptyState.hidden = false;
      return;
    }
    this.logsEmptyState.hidden = true;

    for (const entry of rows.slice(0, 120)) {
      const tr = el('tr');
      const sevCls =
        entry.severity === 'error'
          ? 'status-err'
          : entry.severity === 'warn'
            ? 'status-warn'
            : entry.severity === 'audit'
              ? 'status-info'
              : 'status-ok';
      tr.append(
        el('td', 'mono', formatIsoShort(entry.timestamp)),
        el('td', 'mono', entry.node),
        el('td', `status-text ${sevCls}`, entry.severity),
        el('td', 'mono', entry.category),
        el('td', 'mono', entry.source),
        el('td', undefined, entry.message),
        el('td', 'col-num', `${entry.latencyMs.toFixed(1)} ms`),
      );
      this.logsTableBody.appendChild(tr);
    }
  }

  private renderRoutingView(parent: HTMLElement) {
    const state = this.cb.getState();

    const head = el('div', 'sg-section-head');
    const tb = el('div');
    tb.append(
      el('h2', 'sg-h2', 'Fast-Path Router, Cloud Fallback & Idle Power Governor'),
      el('p', 'sg-sub', 'Route static triggers in <5 ms without waking the GPU, auto-escalate urgent tasks when local RTX 5070 is busy, and cool idle silicon after 5 minutes.'),
    );
    head.appendChild(tb);
    parent.appendChild(head);

    const grid = el('div', 'grid-2');

    // 1. Live Route Tester
    const testerBox = el('section', 'surface-box');
    testerBox.appendChild(el('h3', 'box-title', 'Zero-LLM Fast Path & Fallback Tester'));

    const qGroup = el('div', 'field-group');
    const qLabel = el('label', undefined, 'Test request or command');
    qLabel.htmlFor = 'route-test-input';
    const qInput = el('input', 'sg-input');
    qInput.id = 'route-test-input';
    qInput.type = 'text';
    qInput.value = this.routerQuery;
    qInput.placeholder = 'Try "mesh status", "audit diff", or "URGENT summarize outage"';
    qGroup.append(qLabel, qInput);

    const optRow = el('div', 'sg-dock-controls');
    optRow.style.borderTop = 'none';
    optRow.style.paddingTop = '0';

    const urgentWrap = el('label', 'meta-line');
    const urgentCheck = el('input');
    urgentCheck.type = 'checkbox';
    urgentCheck.checked = this.routerUrgent;
    urgentCheck.addEventListener('change', () => {
      this.routerUrgent = urgentCheck.checked;
    });
    urgentWrap.append(urgentCheck, document.createTextNode('Mark request as urgent (SLA override)'));

    const testBtn = el('button', 'btn-approve', 'Evaluate Route');
    testBtn.type = 'button';
    testBtn.addEventListener('click', () => {
      this.routerQuery = qInput.value;
      this.lastRouteDecision = classifyRoute(this.routerQuery, this.cb.getState(), this.routerUrgent);
      this.renderActivePanel();
    });
    optRow.append(urgentWrap, testBtn);
    testerBox.append(qGroup, optRow);

    if (this.lastRouteDecision) {
      const d = this.lastRouteDecision;
      const res = el('div', 'route-result');
      const tone =
        d.target === 'fast-path-sqlite'
          ? 'status-ok'
          : d.target === 'cloud-fallback'
            ? 'status-warn'
            : 'status-info';
      res.append(
        el('strong', tone, d.label),
        el('div', 'meta-line mono', `Latency ${d.estimatedLatencyMs.toFixed(1)} ms · Cost ${d.costEstimate} · Zero-LLM: ${d.bypassedLlm ? 'Yes' : 'No'}`),
        el('div', 'sg-sub', d.reason),
      );
      testerBox.appendChild(res);
    }

    // 2. Cloud Fallback Policy
    const fbBox = el('section', 'surface-box');
    fbBox.appendChild(el('h3', 'box-title', 'Cloud Fallback Escalation Policy'));
    const modeGroup = el('div', 'sg-segmented');
    const modes: Array<{ id: FallbackMode; label: string }> = [
      { id: 'off', label: 'Airgapped Only' },
      { id: 'auto-urgent', label: 'Auto-Urgent' },
      { id: 'forced-cloud', label: 'Forced Cloud' },
    ];
    for (const m of modes) {
      const b = el('button', `sg-seg-btn${state.fallbackPolicy.mode === m.id ? ' is-active' : ''}`, m.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        const cur = this.cb.getState();
        this.cb.setState({
          ...cur,
          fallbackPolicy: { ...cur.fallbackPolicy, mode: m.id },
        });
        this.showToast(`Fallback mode set to ${m.label}`);
        this.renderActivePanel();
        this.refreshDock();
      });
      modeGroup.appendChild(b);
    }
    fbBox.appendChild(modeGroup);

    const thrGroup = el('div', 'field-group');
    const thrLabel = el('label', 'mono', `RTX 5070 Busy VRAM Threshold: ${state.fallbackPolicy.busyVramThresholdPct}%`);
    const thrSlider = el('input', 'sg-range');
    thrSlider.type = 'range';
    thrSlider.min = '60';
    thrSlider.max = '98';
    thrSlider.value = String(state.fallbackPolicy.busyVramThresholdPct);
    thrSlider.addEventListener('input', () => {
      const val = Number(thrSlider.value);
      thrLabel.textContent = `RTX 5070 Busy VRAM Threshold: ${val}%`;
      const cur = this.cb.getState();
      this.cb.setState({
        ...cur,
        fallbackPolicy: { ...cur.fallbackPolicy, busyVramThresholdPct: val },
      });
    });
    thrGroup.append(thrLabel, thrSlider);

    const qThrGroup = el('div', 'field-group');
    const qThrLabel = el('label', 'mono', `Max Local Queue Depth: ${state.fallbackPolicy.maxQueueDepth} jobs`);
    const qThrSlider = el('input', 'sg-range');
    qThrSlider.type = 'range';
    qThrSlider.min = '2';
    qThrSlider.max = '20';
    qThrSlider.value = String(state.fallbackPolicy.maxQueueDepth);
    qThrSlider.addEventListener('input', () => {
      const val = Number(qThrSlider.value);
      qThrLabel.textContent = `Max Local Queue Depth: ${val} jobs`;
      const cur = this.cb.getState();
      this.cb.setState({
        ...cur,
        fallbackPolicy: { ...cur.fallbackPolicy, maxQueueDepth: val },
      });
    });
    qThrGroup.append(qThrLabel, qThrSlider);

    const urgentOnlyLabel = el('label', 'meta-line');
    const urgentOnlyCheck = el('input');
    urgentOnlyCheck.type = 'checkbox';
    urgentOnlyCheck.checked = state.fallbackPolicy.urgentOnly;
    urgentOnlyCheck.addEventListener('change', () => {
      const cur = this.cb.getState();
      this.cb.setState({
        ...cur,
        fallbackPolicy: { ...cur.fallbackPolicy, urgentOnly: urgentOnlyCheck.checked },
      });
    });
    urgentOnlyLabel.append(urgentOnlyCheck, document.createTextNode('Only escalate requests tagged Urgent (strict privacy default)'));

    fbBox.append(thrGroup, qThrGroup, urgentOnlyLabel);
    grid.append(testerBox, fbBox);
    parent.appendChild(grid);

    // 3. Idle VRAM Unload + Voice Intercom Matrix
    const lowerGrid = el('div', 'grid-2');

    const pwrBox = el('section', 'surface-box');
    pwrBox.appendChild(el('h3', 'box-title', '24/7 Idle VRAM Unload Governor'));
    const pwrStats = el('div', 'kv-row');
    const remaining = Math.max(0, state.powerConfig.idleTimeoutSec - state.powerConfig.idleElapsedSec);
    pwrStats.append(
      el('span', undefined, `State: ${state.powerConfig.modelState}`),
      el('span', 'mono', state.powerConfig.modelState === 'unloaded' ? 'Cool idle (~18W GPU)' : `Unload in ${remaining}s`),
    );

    const tSliderGroup = el('div', 'field-group');
    const mins = Math.round(state.powerConfig.idleTimeoutSec / 60);
    const tLabel = el('label', 'mono', `Idle unload timeout: ${mins} min (${state.powerConfig.idleTimeoutSec}s)`);
    const tSlider = el('input', 'sg-range');
    tSlider.type = 'range';
    tSlider.min = '60';
    tSlider.max = '900';
    tSlider.step = '60';
    tSlider.value = String(state.powerConfig.idleTimeoutSec);
    tSlider.addEventListener('input', () => {
      const sec = Number(tSlider.value);
      tLabel.textContent = `Idle unload timeout: ${Math.round(sec / 60)} min (${sec}s)`;
      const cur = this.cb.getState();
      this.cb.setState({
        ...cur,
        powerConfig: { ...cur.powerConfig, idleTimeoutSec: sec },
      });
    });
    tSliderGroup.append(tLabel, tSlider);

    const pwrBtns = el('div', 'sg-action-group');
    const togglePwr = el(
      'button',
      'btn-secondary',
      state.powerConfig.modelState === 'unloaded' ? 'Wake RTX 5070 Model' : 'Unload VRAM Now',
    );
    togglePwr.type = 'button';
    togglePwr.addEventListener('click', () => this.toggleVramPower());
    pwrBtns.append(togglePwr, el('span', 'meta-line mono', `Saved ${state.powerConfig.savedWhToday.toFixed(1)} Wh today`));
    pwrBox.append(pwrStats, tSliderGroup, pwrBtns);

    const voiceBox = el('section', 'surface-box');
    voiceBox.appendChild(el('h3', 'box-title', 'Full-Duplex MLX Voice Intercom (Node B)'));
    const vModes = el('div', 'sg-segmented');
    for (const st of ['standby', 'listening', 'barge-in'] as const) {
      const b = el('button', `sg-seg-btn${state.voiceIntercomState === st ? ' is-active' : ''}`, st);
      b.type = 'button';
      b.addEventListener('click', () => {
        const cur = this.cb.getState();
        this.cb.setState({ ...cur, voiceIntercomState: st });
        this.renderActivePanel();
      });
      vModes.appendChild(b);
    }
    voiceBox.appendChild(vModes);
    voiceBox.appendChild(
      el(
        'div',
        'sg-notice',
        'F5-TTS Weight License Heads-Up: F5-TTS code is MIT, but pre-trained Emilia checkpoints carry CC-BY-NC (non-commercial). Researcher currently flags a CC-BY-NC base; train on owned audio for commercial deployments.',
      ),
    );
    lowerGrid.append(pwrBox, voiceBox);
    parent.appendChild(lowerGrid);
  }

  public dispose() {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('resize', this.onResizeBound);
    window.clearTimeout(this.toastTimer);
    this.root.remove();
  }
}
