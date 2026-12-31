import type { TelemetryPoint } from '../core/types';

export interface ChartSeriesSpec {
  key: keyof TelemetryPoint;
  label: string;
  color: string;
  fillAlpha?: number;
  unit: string;
  decimals?: number;
}

export interface ChartConfig {
  id: string;
  title: string;
  subtitle: string;
  min?: number;
  max?: number;
  unit: string;
  series: ChartSeriesSpec[];
  stacked?: boolean;
  thresholdValue?: number;
  thresholdLabel?: string;
}

function formatAxisTime(ts: number, spanMs: number): string {
  const d = new Date(ts);
  if (spanMs > 36 * 60 * 60 * 1000) {
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatTooltipTime(ts: number): string {
  const d = new Date(ts);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

export class TelemetryChart {
  public readonly element: HTMLElement;
  private readonly config: ChartConfig;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tooltip: HTMLElement;
  private readonly latestReadout: HTMLElement;
  private points: TelemetryPoint[] = [];
  private hoverIdx: number | null = null;
  private width = 0;
  private height = 0;

  constructor(config: ChartConfig) {
    this.config = config;
    this.element = document.createElement('section');
    this.element.className = 'chart-card';
    this.element.dataset.chartId = config.id;

    const header = document.createElement('div');
    header.className = 'chart-header';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h3');
    title.className = 'chart-title';
    title.textContent = config.title;
    const subtitle = document.createElement('p');
    subtitle.className = 'chart-subtitle';
    subtitle.textContent = config.subtitle;
    titleWrap.append(title, subtitle);

    this.latestReadout = document.createElement('div');
    this.latestReadout.className = 'chart-readout';
    header.append(titleWrap, this.latestReadout);

    const legend = document.createElement('div');
    legend.className = 'chart-legend';
    for (const s of config.series) {
      const item = document.createElement('span');
      item.className = 'legend-item';
      const swatch = document.createElement('span');
      swatch.className = 'legend-swatch';
      swatch.style.backgroundColor = s.color;
      const text = document.createTextNode(s.label);
      item.append(swatch, text);
      legend.append(item);
    }

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'chart-canvas-wrap';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'chart-canvas';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;

    this.tooltip = document.createElement('div');
    this.tooltip.className = 'chart-tooltip';
    this.tooltip.hidden = true;

    canvasWrap.append(this.canvas, this.tooltip);
    this.element.append(header, legend, canvasWrap);

    this.canvas.addEventListener('pointermove', (e) => this.handlePointerMove(e));
    this.canvas.addEventListener('pointerleave', () => {
      this.hoverIdx = null;
      this.tooltip.hidden = true;
      this.draw();
    });
  }

  public update(points: TelemetryPoint[]) {
    this.points = points;
    const latest = points[points.length - 1];
    if (latest) {
      const primary = this.config.series[0];
      const val = Number(latest[primary.key]);
      const dec = primary.decimals ?? 1;
      this.latestReadout.textContent = `${val.toFixed(dec)} ${primary.unit}`;
    } else {
      this.latestReadout.textContent = '—';
    }
    this.resizeAndDraw();
  }

  public resizeAndDraw() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect?.width ?? 360));
    const h = Math.max(150, Math.floor(rect?.height ?? 180));
    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    this.draw();
  }

  private handlePointerMove(e: PointerEvent) {
    if (this.points.length < 2) return;
    const rect = this.canvas.getBoundingClientRect();
    const padL = 44;
    const padR = 28;
    const plotW = Math.max(1, this.width - padL - padR);
    const relX = e.clientX - rect.left - padL;
    const frac = Math.max(0, Math.min(1, relX / plotW));
    const idx = Math.round(frac * (this.points.length - 1));
    this.hoverIdx = idx;

    const pt = this.points[idx];
    const rows = this.config.series
      .map((s) => {
        const val = Number(pt[s.key]).toFixed(s.decimals ?? 1);
        return `<div class="tt-row"><span style="color:${s.color}">${s.label}</span><span>${val} ${s.unit}</span></div>`;
      })
      .join('');
    this.tooltip.innerHTML = `<div class="tt-time">${formatTooltipTime(pt.timestamp)} UTC</div>${rows}`;
    this.tooltip.hidden = false;

    const tx = padL + frac * plotW;
    const flip = tx > this.width * 0.62;
    this.tooltip.style.left = flip ? `${Math.max(8, tx - 178)}px` : `${Math.min(this.width - 178, tx + 10)}px`;
    this.tooltip.style.top = '10px';
    this.draw();
  }

  private draw() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    const padL = 44;
    const padR = 28;
    const padT = 12;
    const padB = 24;
    const plotW = Math.max(1, w - padL - padR);
    const plotH = Math.max(1, h - padT - padB);

    if (this.points.length < 2) {
      ctx.fillStyle = '#64748b';
      ctx.font = '12px "IBM Plex Mono", monospace';
      ctx.fillText('Awaiting telemetry samples…', padL, padT + plotH / 2);
      return;
    }

    let minVal = this.config.min ?? Infinity;
    let maxVal = this.config.max ?? -Infinity;
    if (this.config.stacked) {
      minVal = 0;
      maxVal = 100;
    } else if (this.config.min === undefined || this.config.max === undefined) {
      for (const p of this.points) {
        for (const s of this.config.series) {
          const v = Number(p[s.key]);
          if (this.config.min === undefined && v < minVal) minVal = v;
          if (this.config.max === undefined && v > maxVal) maxVal = v;
        }
      }
      if (this.config.thresholdValue !== undefined && this.config.thresholdValue > maxVal) {
        maxVal = this.config.thresholdValue * 1.05;
      }
      const pad = Math.max(1, (maxVal - minVal) * 0.14);
      if (this.config.min === undefined) minVal = Math.max(0, minVal - pad);
      if (this.config.max === undefined) maxVal = maxVal + pad;
    }
    const range = Math.max(0.001, maxVal - minVal);

    const xOf = (i: number) => padL + (i / (this.points.length - 1)) * plotW;
    const yOf = (v: number) => padT + plotH - ((v - minVal) / range) * plotH;

    // Horizontal gridlines & Y labels
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const ticks = 4;
    for (let t = 0; t <= ticks; t++) {
      const val = minVal + (range * t) / ticks;
      const y = Math.round(yOf(val)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      const label = val >= 100 ? Math.round(val).toString() : val.toFixed(val < 10 ? 1 : 0);
      ctx.fillText(label, padL - 6, y);
    }

    // X axis labels
    const firstTs = this.points[0].timestamp;
    const lastTs = this.points[this.points.length - 1].timestamp;
    const spanMs = Math.max(1, lastTs - firstTs);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let t = 0; t <= 4; t++) {
      const idx = Math.round((t / 4) * (this.points.length - 1));
      ctx.fillText(formatAxisTime(this.points[idx].timestamp, spanMs), xOf(idx), padT + plotH + 6);
    }

    // Series plotting
    if (this.config.stacked) {
      const baseAcc = new Array<number>(this.points.length).fill(0);
      for (const s of this.config.series) {
        ctx.beginPath();
        for (let i = 0; i < this.points.length; i++) {
          const nextTop = Math.min(100, baseAcc[i] + Number(this.points[i][s.key]));
          const x = xOf(i);
          const y = yOf(nextTop);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let i = this.points.length - 1; i >= 0; i--) {
          ctx.lineTo(xOf(i), yOf(baseAcc[i]));
        }
        ctx.closePath();
        ctx.fillStyle = `${s.color}55`;
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < this.points.length; i++) {
          const nextTop = Math.min(100, baseAcc[i] + Number(this.points[i][s.key]));
          const x = xOf(i);
          const y = yOf(nextTop);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          baseAcc[i] = nextTop;
        }
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    } else {
      for (const s of this.config.series) {
        if (s.fillAlpha && s.fillAlpha > 0) {
          ctx.beginPath();
          this.points.forEach((p, i) => {
            const x = xOf(i);
            const y = yOf(Number(p[s.key]));
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.lineTo(xOf(this.points.length - 1), padT + plotH);
          ctx.lineTo(xOf(0), padT + plotH);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
          const hexAlpha = Math.round(s.fillAlpha * 255).toString(16).padStart(2, '0');
          grad.addColorStop(0, `${s.color}${hexAlpha}`);
          grad.addColorStop(1, `${s.color}00`);
          ctx.fillStyle = grad;
          ctx.fill();
        }

        ctx.beginPath();
        this.points.forEach((p, i) => {
          const x = xOf(i);
          const y = yOf(Number(p[s.key]));
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    }

    // Optional threshold line (e.g., Cloud Fallback VRAM trigger)
    if (this.config.thresholdValue !== undefined) {
      const ty = yOf(this.config.thresholdValue);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(padL, ty);
      ctx.lineTo(w - padR, ty);
      ctx.stroke();
      ctx.restore();

      if (this.config.thresholdLabel) {
        ctx.fillStyle = '#f59e0b';
        ctx.font = '10px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(this.config.thresholdLabel, w - padR - 4, ty - 3);
      }
    }

    // Crosshair hover marker
    if (this.hoverIdx !== null && this.points[this.hoverIdx]) {
      const hx = Math.round(xOf(this.hoverIdx)) + 0.5;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padT);
      ctx.lineTo(hx, padT + plotH);
      ctx.stroke();

      if (!this.config.stacked) {
        for (const s of this.config.series) {
          const hy = yOf(Number(this.points[this.hoverIdx][s.key]));
          ctx.beginPath();
          ctx.arc(hx, hy, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = s.color;
          ctx.fill();
        }
      }
    }
  }
}
