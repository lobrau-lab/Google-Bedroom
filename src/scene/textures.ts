import * as THREE from 'three';

export interface TextureBundle {
  brushedMetalBump: THREE.CanvasTexture;
  floorGridColor: THREE.CanvasTexture;
  frontGrillColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  pcbColor: THREE.CanvasTexture;
  macScreenCanvas: HTMLCanvasElement;
  macScreenCtx: CanvasRenderingContext2D;
  macScreenTexture: THREE.CanvasTexture;
  gpuPlateColor: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create 2D canvas context');
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): TextureBundle {
  // 1. Brushed anodized aluminum bump/roughness map (linear)
  const [metalCanvas, mCtx] = makeCanvas(256, 256);
  mCtx.fillStyle = '#808080';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const tone = 112 + Math.floor(Math.sin(y * 1.7) * 14 + ((y * 37) % 19) - 9);
    mCtx.fillStyle = `rgb(${tone},${tone},${tone})`;
    mCtx.fillRect(0, y, 256, 1);
  }
  const brushedMetalBump = new THREE.CanvasTexture(metalCanvas);
  brushedMetalBump.wrapS = THREE.RepeatWrapping;
  brushedMetalBump.wrapT = THREE.RepeatWrapping;
  brushedMetalBump.repeat.set(2, 2);
  brushedMetalBump.anisotropy = maxAnisotropy;

  // 2. Studio plinth floor grid (SRGB)
  const [floorCanvas, fCtx] = makeCanvas(512, 512);
  fCtx.fillStyle = '#11161d';
  fCtx.fillRect(0, 0, 512, 512);
  fCtx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  fCtx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 64) {
    fCtx.beginPath();
    fCtx.moveTo(i + 0.5, 0);
    fCtx.lineTo(i + 0.5, 512);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(0, i + 0.5);
    fCtx.lineTo(512, i + 0.5);
    fCtx.stroke();
  }
  fCtx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
  fCtx.lineWidth = 1.5;
  for (let x = 64; x < 512; x += 128) {
    for (let y = 64; y < 512; y += 128) {
      fCtx.beginPath();
      fCtx.moveTo(x - 6, y);
      fCtx.lineTo(x + 6, y);
      fCtx.moveTo(x, y - 6);
      fCtx.lineTo(x, y + 6);
      fCtx.stroke();
    }
  }
  const floorGridColor = new THREE.CanvasTexture(floorCanvas);
  floorGridColor.colorSpace = THREE.SRGBColorSpace;
  floorGridColor.wrapS = THREE.RepeatWrapping;
  floorGridColor.wrapT = THREE.RepeatWrapping;
  floorGridColor.repeat.set(6, 4);
  floorGridColor.anisotropy = maxAnisotropy;

  // 3. Perforated front mesh grill for Arch workstation
  const [grillCanvas, gCtx] = makeCanvas(256, 512);
  gCtx.fillStyle = '#0d1117';
  gCtx.fillRect(0, 0, 256, 512);
  gCtx.fillStyle = '#252e3a';
  for (let y = 10; y < 502; y += 14) {
    const xOff = ((y / 14) % 2) * 7;
    for (let x = 8; x < 248; x += 14) {
      gCtx.beginPath();
      gCtx.arc(x + xOff, y, 4.2, 0, Math.PI * 2);
      gCtx.fill();
    }
  }
  const frontGrillColor = new THREE.CanvasTexture(grillCanvas);
  frontGrillColor.colorSpace = THREE.SRGBColorSpace;
  frontGrillColor.anisotropy = maxAnisotropy;

  // 4. Soft radial contact shadow
  const [shadowCanvas, sCtx] = makeCanvas(256, 256);
  const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  // 5. PCB trace panel inside Node A
  const [pcbCanvas, pCtx] = makeCanvas(256, 256);
  pCtx.fillStyle = '#121820';
  pCtx.fillRect(0, 0, 256, 256);
  pCtx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  pCtx.lineWidth = 2;
  for (let i = 16; i < 240; i += 28) {
    pCtx.beginPath();
    pCtx.moveTo(i, 12);
    pCtx.lineTo(i, 110);
    pCtx.lineTo(i + 14, 124);
    pCtx.lineTo(i + 14, 240);
    pCtx.stroke();
  }
  pCtx.fillStyle = '#1f2937';
  pCtx.fillRect(58, 56, 70, 70);
  pCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  pCtx.strokeRect(58, 56, 70, 70);
  const pcbColor = new THREE.CanvasTexture(pcbCanvas);
  pcbColor.colorSpace = THREE.SRGBColorSpace;
  pcbColor.anisotropy = maxAnisotropy;

  // 6. Live M5 MacBook Air Screen
  const [macScreenCanvas, macScreenCtx] = makeCanvas(512, 320);
  const macScreenTexture = new THREE.CanvasTexture(macScreenCanvas);
  macScreenTexture.colorSpace = THREE.SRGBColorSpace;
  macScreenTexture.anisotropy = maxAnisotropy;

  // 7. RTX 5070 side faceplate
  const [gpuCanvas, gpuCtx] = makeCanvas(512, 96);
  gpuCtx.fillStyle = '#161b22';
  gpuCtx.fillRect(0, 0, 512, 96);
  gpuCtx.fillStyle = '#2dd4bf';
  gpuCtx.fillRect(14, 14, 8, 68);
  gpuCtx.fillStyle = '#e2e8f0';
  gpuCtx.font = '600 32px "IBM Plex Mono", monospace';
  gpuCtx.fillText('RTX 5070 · 12 GB', 40, 58);
  const gpuPlateColor = new THREE.CanvasTexture(gpuCanvas);
  gpuPlateColor.colorSpace = THREE.SRGBColorSpace;
  gpuPlateColor.anisotropy = maxAnisotropy;

  drawMacScreen(macScreenCtx, 15.6, 54, 1.3, 'VERIFIED', 0);
  macScreenTexture.needsUpdate = true;

  return {
    brushedMetalBump,
    floorGridColor,
    frontGrillColor,
    contactShadow,
    pcbColor,
    macScreenCanvas,
    macScreenCtx,
    macScreenTexture,
    gpuPlateColor,
    dispose: () => {
      brushedMetalBump.dispose();
      floorGridColor.dispose();
      frontGrillColor.dispose();
      contactShadow.dispose();
      pcbColor.dispose();
      macScreenTexture.dispose();
      gpuPlateColor.dispose();
    },
  };
}

export function drawMacScreen(
  ctx: CanvasRenderingContext2D,
  unifiedGb: number,
  tps: number,
  rttMs: number,
  auditStatus: string,
  phase: number,
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.fillStyle = '#090d12';
  ctx.fillRect(0, 0, w, h);

  // Subtle top bar
  ctx.fillStyle = '#131a23';
  ctx.fillRect(0, 0, w, 34);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  ctx.fillText('NODE B · M5 AIR · MLX PLANE', 18, 22);
  ctx.fillStyle = '#34d399';
  ctx.fillText(auditStatus, w - 122, 22);

  // Metric tiles
  ctx.fillStyle = '#111820';
  ctx.fillRect(18, 52, 148, 72);
  ctx.fillRect(182, 52, 148, 72);
  ctx.fillRect(346, 52, 148, 72);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 12px "IBM Plex Mono", monospace';
  ctx.fillText('UNIFIED MEM', 30, 74);
  ctx.fillText('MLX SPEED', 194, 74);
  ctx.fillText('WG0 RTT', 358, 74);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = '600 26px "IBM Plex Mono", monospace';
  ctx.fillText(`${unifiedGb.toFixed(1)} GB`, 30, 108);
  ctx.fillText(`${tps.toFixed(0)} tok/s`, 194, 108);
  ctx.fillStyle = rttMs > 2.2 ? '#f59e0b' : '#38bdf8';
  ctx.fillText(`${rttMs.toFixed(2)} ms`, 358, 108);

  // Voice / auditor waveform
  ctx.fillStyle = '#0f161f';
  ctx.fillRect(18, 146, w - 36, 152);
  ctx.strokeStyle = 'rgba(148,163,184,0.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(18, 146, w - 36, 152);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 0; x <= w - 60; x += 6) {
    const px = 30 + x;
    const norm = x / (w - 60);
    const amp = Math.sin(norm * Math.PI) * 34;
    const y =
      222 +
      Math.sin(norm * 16 + phase * 3.2) * amp * 0.65 +
      Math.cos(norm * 29 - phase * 4.5) * amp * 0.35;
    if (x === 0) ctx.moveTo(px, y);
    else ctx.lineTo(px, y);
  }
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.fillText('LOCAL MLX VOICE & ADVERSARIAL AUDITOR READY', 30, 282);
}
