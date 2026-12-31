import * as THREE from 'three';
import * as xb from 'xrblocks';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SystemState } from '../core/types';
import {
  buildAgentPod,
  buildArchWorkstation,
  buildCloudRelay,
  buildMacBookAir,
  type AgentPodHandle,
  type ArchRigHandle,
  type CloudRelayHandle,
  type InteractiveHandle,
} from './hardwareModels';
import { createProceduralTextures, drawMacScreen, type TextureBundle } from './textures';

interface LinkDef {
  curve: THREE.CatmullRomCurve3;
  kind: 'wg' | 'agent' | 'fallback';
  color: THREE.Color;
}

const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_MAT = new THREE.Matrix4();
const SCRATCH_COLOR = new THREE.Color();

export function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SovereignGridScene extends xb.Script {
  private getState: () => SystemState;
  private onSelectEntity: (entityId: string) => void;

  private rootRig = new THREE.Group();
  private textures?: TextureBundle;
  private archRig?: ArchRigHandle;
  private macRig?: InteractiveHandle;
  private cloudRig?: CloudRelayHandle;
  private agentPods: AgentPodHandle[] = [];
  private interactables = new Map<string, InteractiveHandle>();
  private links: LinkDef[] = [];
  private packetMesh?: THREE.InstancedMesh;
  private wgTubeMat?: THREE.MeshStandardMaterial;
  private fallbackTubeMat?: THREE.MeshStandardMaterial;
  private envRT?: THREE.WebGLRenderTarget;

  private statusCard?: xb.UICard;
  private cardTitle?: xb.UIText;
  private cardMetrics?: xb.UIText;
  private cardMeta?: xb.UIText;

  private hoveredId: string | null = null;
  private elapsed = 0;
  private screenTimer = 0;
  private yaw = 0.06;
  private targetYaw = 0.06;
  private pitch = 0.21;
  private targetPitch = 0.21;
  private zoom = 1.48;
  private targetZoom = 1.48;
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private movedDist = 0;
  private isSoftwareGl = false;

  private studioBg = new THREE.Color(0x0b1016);
  private studioFog = new THREE.FogExp2(0x0b1016, 0.095);
  private prevSceneBg: THREE.Color | THREE.Texture | null = null;
  private plinthGroup = new THREE.Group();

  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = () => this.handlePointerUp();
  private onWheelBound = (e: WheelEvent) => this.handleWheel(e);

  constructor(
    getState: () => SystemState,
    onSelectEntity: (entityId: string) => void,
  ) {
    super();
    this.getState = getState;
    this.onSelectEntity = onSelectEntity;
  }

  override init() {
    this.isSoftwareGl = detectSoftwareGl();

    // Configure XR Blocks-owned renderer cleanly
    const renderer = xb.core.renderer;
    if (renderer && 'toneMapping' in renderer) {
      const r = renderer as THREE.WebGLRenderer;
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.12;
      r.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      r.shadowMap.enabled = !this.isSoftwareGl;
      r.shadowMap.type = THREE.PCFSoftShadowMap;

      const pmrem = new THREE.PMREMGenerator(r);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      xb.core.scene.environment = this.envRT.texture;
      pmrem.dispose();
    }

    // Studio obsidian backdrop + horizon-matched fog (desktop/VR)
    this.prevSceneBg = xb.core.scene.background;
    xb.core.scene.background = this.studioBg;
    xb.core.scene.fog = this.studioFog;

    // 3-point warm/cool lighting rig
    const hemi = new THREE.HemisphereLight(0xaad0ff, 0x1a202c, 1.35);
    this.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
    key.position.set(2.4, 3.6, 2.2);
    key.castShadow = !this.isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 10;
    key.shadow.camera.left = -2.2;
    key.shadow.camera.right = 2.2;
    key.shadow.camera.top = 2.2;
    key.shadow.camera.bottom = -2.2;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rim.position.set(-2.6, 2.2, -2.8);
    this.add(rim);

    // Textures
    const maxAniso =
      xb.core.renderer && 'capabilities' in xb.core.renderer
        ? (xb.core.renderer as THREE.WebGLRenderer).capabilities.getMaxAnisotropy()
        : 4;
    this.textures = createProceduralTextures(maxAniso);

    // Root diorama placed comfortably in front of XR viewer height
    this.rootRig.position.set(0, 0.88, -1.62);
    this.add(this.rootRig);

    // Studio architectural plinth & grid floor (grounded)
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.floorGridColor,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.14,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.22, 0.036, 48), floorMat);
    floor.position.y = -0.018;
    floor.receiveShadow = true;
    this.plinthGroup.add(floor);

    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.36,
      metalness: 0.82,
    });
    const plinthRing = new THREE.Mesh(new THREE.TorusGeometry(1.165, 0.012, 12, 64), rimMat);
    plinthRing.rotation.x = Math.PI / 2;
    plinthRing.position.y = -0.004;
    this.plinthGroup.add(plinthRing);
    this.rootRig.add(this.plinthGroup);

    // Build Node A — Arch Linux Workstation (left hero)
    this.archRig = buildArchWorkstation(this.textures);
    this.archRig.group.position.set(-0.62, 0, -0.06);
    this.archRig.group.rotation.y = 0.48;
    this.rootRig.add(this.archRig.group);
    this.interactables.set('node-a', this.archRig);

    // Build Node B — M5 MacBook Air (right hero)
    this.macRig = buildMacBookAir(this.textures);
    this.macRig.group.position.set(0.62, 0, -0.04);
    this.macRig.group.rotation.y = -0.42;
    this.rootRig.add(this.macRig.group);
    this.interactables.set('node-b', this.macRig);

    // Build Cloud Fallback Relay (back center elevated node)
    this.cloudRig = buildCloudRelay(this.textures);
    this.cloudRig.group.position.set(0.0, 0, -0.52);
    this.rootRig.add(this.cloudRig.group);
    this.interactables.set('cloud-fallback', this.cloudRig);

    // Build 5 isolated Docker agent pods arranged cleanly along foreground arc with generous clearance
    const state = this.getState();
    const arcRadius = 0.54;
    const angles = [-0.94, -0.47, 0, 0.47, 0.94];
    state.agents.forEach((agent, i) => {
      const pod = buildAgentPod(agent, this.textures!);
      const a = angles[i] ?? 0;
      pod.group.position.set(Math.sin(a) * arcRadius * 1.18, 0, 0.44 + Math.cos(a) * 0.14);
      this.rootRig.add(pod.group);
      this.agentPods.push(pod);
      this.interactables.set(agent.id, pod);
    });

    // WireGuard + Agent + Cloud Fallback Curved Fiber Links
    this.wgTubeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.55,
    });
    const agentTubeMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      emissive: 0x1e293b,
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.65,
    });
    this.fallbackTubeMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.22,
      roughness: 0.35,
      metalness: 0.5,
      transparent: true,
      opacity: 0.75,
    });

    // Primary WireGuard Tunnel (Arch <-> M5 Air)
    const wgCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.16, 0.04),
      new THREE.Vector3(-0.18, 0.31, -0.06),
      new THREE.Vector3(0.18, 0.31, -0.04),
      new THREE.Vector3(0.45, 0.08, 0.06),
    ]);
    this.rootRig.add(new THREE.Mesh(new THREE.TubeGeometry(wgCurve, 32, 0.011, 10, false), this.wgTubeMat));
    this.links.push({ curve: wgCurve, kind: 'wg', color: new THREE.Color(0x38bdf8) });

    // Agent MCP conduits
    this.agentPods.forEach((pod) => {
      const origin =
        pod.entityId === 'agent-auditor'
          ? new THREE.Vector3(0.56, 0.04, 0.08)
          : new THREE.Vector3(-0.48, 0.08, 0.12);
      const target = new THREE.Vector3(pod.group.position.x, 0.028, pod.group.position.z);
      const mid = origin.clone().lerp(target, 0.5);
      mid.y += 0.03;
      const curve = new THREE.CatmullRomCurve3([origin, mid, target]);
      this.rootRig.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.0045, 6, false), agentTubeMat));
      this.links.push({ curve, kind: 'agent', color: pod.baseColor.clone() });
    });

    // Cloud Fallback conduit (Arch -> Cloud Relay)
    const fbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.56, 0.34, -0.14),
      new THREE.Vector3(-0.32, 0.44, -0.42),
      new THREE.Vector3(0.0, 0.28, -0.58),
    ]);
    this.rootRig.add(new THREE.Mesh(new THREE.TubeGeometry(fbCurve, 24, 0.007, 8, false), this.fallbackTubeMat));
    this.links.push({ curve: fbCurve, kind: 'fallback', color: new THREE.Color(0xf59e0b) });

    // Instanced data packets along conduits
    const packetCount = 28;
    const packetGeo = new THREE.SphereGeometry(0.012, 8, 8);
    const packetMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.packetMesh = new THREE.InstancedMesh(packetGeo, packetMat, packetCount);
    this.packetMesh.frustumCulled = false;
    this.rootRig.add(this.packetMesh);

    // Floating XR Blocks spatial telemetry card above the mesh
    this.buildSpatialCard();

    // Position desktop camera nicely framing diorama
    if (!xb.core.renderer?.xr?.isPresenting) {
      xb.core.camera.position.set(0.14, 1.56, 0.14);
      xb.core.camera.lookAt(0, 1.04, -1.62);
    }

    // Desktop mouse orbit/zoom listeners on the renderer canvas only
    const dom = (xb.core.renderer as THREE.WebGLRenderer | undefined)?.domElement;
    if (dom) {
      dom.addEventListener('pointerdown', this.onPointerDownBound);
      window.addEventListener('pointermove', this.onPointerMoveBound);
      window.addEventListener('pointerup', this.onPointerUpBound);
      dom.addEventListener('wheel', this.onWheelBound, { passive: true });
    }
  }

  private buildSpatialCard() {
    this.cardTitle = new xb.UIText({
      text: 'SovereignGrid Mesh · WireGuard wg0',
      style: { fontSize: 32, color: '#f8fafc', lineHeight: 1.2 },
    });
    this.cardMetrics = new xb.UIText({
      text: 'Arch RTX 5070: 8.1 / 12 GB · M5 Air: 15.6 / 32 GB',
      style: { fontSize: 22, color: '#38bdf8', lineHeight: 1.25 },
    });
    this.cardMeta = new xb.UIText({
      text: 'RTT 1.28 ms · Fast-Path 66% · Click any node to inspect',
      style: { fontSize: 18, color: '#94a3b8', lineHeight: 1.25 },
    });

    this.statusCard = new xb.UICard({
      size: { width: 1.18, height: 'auto' },
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 26,
        backgroundColor: 'rgba(13, 19, 27, 0.96)',
        borderRadius: 18,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.3)',
      },
      children: [this.cardTitle, this.cardMetrics, this.cardMeta],
    });
    this.statusCard.position.set(0, 0.72, -0.34);
    this.rootRig.add(this.statusCard);
  }

  private handlePointerDown(e: PointerEvent) {
    if (xb.core.renderer?.xr?.isPresenting) return;
    this.dragging = true;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.movedDist = 0;
  }

  private handlePointerMove(e: PointerEvent) {
    if (!this.dragging) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    this.movedDist += Math.hypot(dx, dy);
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.targetYaw = THREE.MathUtils.clamp(this.targetYaw - dx * 0.0055, -0.95, 0.95);
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.004, -0.15, 0.65);
  }

  private handlePointerUp() {
    this.dragging = false;
  }

  private handleWheel(e: WheelEvent) {
    if (xb.core.renderer?.xr?.isPresenting) return;
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + e.deltaY * 0.0008, 1.05, 2.35);
  }

  private findEntityId(obj: THREE.Object3D | null | undefined): string | null {
    let cur: THREE.Object3D | null | undefined = obj;
    while (cur) {
      if (typeof cur.userData?.entityId === 'string') return cur.userData.entityId;
      cur = cur.parent;
    }
    return null;
  }

  override onHoverEnter(event: xb.HoverEvent) {
    const id = this.findEntityId(event.target);
    if (id) this.hoveredId = id;
  }

  override onHoverExit(event: xb.HoverEvent) {
    const id = this.findEntityId(event.target);
    if (id && this.hoveredId === id) this.hoveredId = null;
  }

  override onObjectSelectStart(event: xb.SelectEvent) {
    if (this.movedDist > 10) return;
    const id = this.findEntityId(event.target);
    if (id && this.interactables.has(id)) {
      event.stopGlobalPropagation?.();
      this.onSelectEntity(id);
    }
  }

  override onXRSessionStarted() {
    const mode = xb.core.environmentBlendMode;
    if (mode === 'alpha-blend' || mode === 'additive') {
      xb.core.scene.background = null;
      xb.core.scene.fog = null;
      this.plinthGroup.visible = false;
    }
  }

  override onXRSessionEnded() {
    xb.core.scene.background = this.studioBg;
    xb.core.scene.fog = this.studioFog;
    this.plinthGroup.visible = true;
  }

  /** Programmatically rotate view gently when a user selects a node via DOM tabs */
  public focusEntity(entityId: string) {
    if (entityId === 'node-a') {
      this.targetYaw = 0.28;
      this.targetZoom = 1.48;
    } else if (entityId === 'node-b') {
      this.targetYaw = -0.28;
      this.targetZoom = 1.48;
    } else if (entityId === 'cloud-fallback') {
      this.targetYaw = 0.0;
      this.targetZoom = 1.62;
    } else {
      this.targetYaw = 0.04;
      this.targetZoom = 1.56;
    }
  }

  override update() {
    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.05);
    this.elapsed += dt;

    const state = this.getState();
    const latest = state.telemetryHistory[state.telemetryHistory.length - 1];
    if (!latest) return;

    // Smooth camera orbit on desktop (never fights XR headset tracking)
    if (!xb.core.renderer?.xr?.isPresenting) {
      const k = 1 - Math.exp(-7 * dt);
      this.yaw += (this.targetYaw - this.yaw) * k;
      this.pitch += (this.targetPitch - this.pitch) * k;
      this.zoom += (this.targetZoom - this.zoom) * k;

      const targetX = 0;
      const targetY = 1.03;
      const targetZ = -1.62;
      const camX = targetX + Math.sin(this.yaw) * Math.cos(this.pitch) * this.zoom;
      const camY = targetY + Math.sin(this.pitch) * this.zoom + 0.16;
      const camZ = targetZ + Math.cos(this.yaw) * Math.cos(this.pitch) * this.zoom;
      xb.core.camera.position.set(camX, camY, camZ);
      xb.core.camera.lookAt(targetX, targetY, targetZ);
    }

    // Update Node A cooling fans & status strip
    if (this.archRig) {
      const loadFactor = state.powerConfig.modelState === 'unloaded' ? 0.25 : 0.8 + latest.archCpuPct / 45;
      for (const fan of this.archRig.fans) {
        fan.rotation.z += dt * 4.5 * loadFactor;
      }
      const stripColor =
        state.powerConfig.modelState === 'unloaded'
          ? 0x64748b
          : latest.rtxVramGb >= 10.5 || state.burstActive
            ? 0xf59e0b
            : 0x38bdf8;
      this.archRig.statusStripMat.color.setHex(stripColor);
      this.archRig.statusStripMat.emissive.setHex(stripColor);
      this.archRig.statusStripMat.emissiveIntensity =
        state.powerConfig.modelState === 'unloaded' ? 0.45 : 1.55;
      this.archRig.aioRingMat.emissiveIntensity =
        state.powerConfig.modelState === 'unloaded' ? 0.35 : 1.4;
    }

    // Update Cloud Fallback Relay glow
    const fallbackActive =
      latest.cloudFallbackPct > 0 || state.fallbackPolicy.mode === 'forced-cloud';
    if (this.cloudRig) {
      this.cloudRig.coreMat.emissiveIntensity = fallbackActive
        ? 1.9 + Math.sin(this.elapsed * 4.2) * 0.35
        : 0.28;
      this.cloudRig.ring.rotation.z += dt * (fallbackActive ? 1.8 : 0.25);
    }
    if (this.fallbackTubeMat) {
      this.fallbackTubeMat.emissiveIntensity = fallbackActive ? 1.35 : 0.16;
      this.fallbackTubeMat.opacity = fallbackActive ? 1.0 : 0.45;
    }

    // Animate isolated agent pod kernels & highlight selected/hovered objects
    for (const pod of this.agentPods) {
      pod.coreMesh.rotation.y += dt * 1.15;
      pod.ringMesh.rotation.x += dt * 0.7;
      pod.ringMesh.rotation.y += dt * 0.45;
    }

    const scaleLerp = 1 - Math.exp(-10 * dt);
    this.interactables.forEach((handle, id) => {
      const isSelected = state.selectedEntityId === id;
      const isHovered = this.hoveredId === id;
      const desiredScale = isSelected ? 1.06 : isHovered ? 1.035 : 1.0;
      const s = handle.group.scale.x + (desiredScale - handle.group.scale.x) * scaleLerp;
      handle.group.scale.setScalar(s);
    });

    // Update instanced data packets flowing across WireGuard & MCP conduits
    if (this.packetMesh && this.links.length > 0) {
      const total = this.packetMesh.count;
      for (let i = 0; i < total; i++) {
        const linkIdx = i % this.links.length;
        const link = this.links[linkIdx];
        let speed = link.kind === 'wg' ? 0.42 : link.kind === 'fallback' ? 0.55 : 0.28;
        if (state.burstActive) speed *= 1.9;
        const activeFallback = link.kind !== 'fallback' || fallbackActive;
        const t = ((this.elapsed * speed + i * 0.29) % 1 + 1) % 1;
        link.curve.getPointAt(t, SCRATCH_POS);
        const s = activeFallback ? (link.kind === 'wg' ? 1.1 : 0.72) : 0.001;
        SCRATCH_SCALE.setScalar(s);
        SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
        this.packetMesh.setMatrixAt(i, SCRATCH_MAT);
        SCRATCH_COLOR.copy(link.color);
        this.packetMesh.setColorAt(i, SCRATCH_COLOR);
      }
      this.packetMesh.instanceMatrix.needsUpdate = true;
      if (this.packetMesh.instanceColor) this.packetMesh.instanceColor.needsUpdate = true;
    }

    // Throttle Mac screen canvas redraw & spatial card text updates (~4 Hz)
    this.screenTimer += dt;
    if (this.screenTimer >= 0.25 && this.textures) {
      this.screenTimer = 0;
      const latestAudit = state.audits[0];
      const auditTag = latestAudit?.outcome === 'mismatch-blocked' ? 'BLOCKED' : 'VERIFIED';
      drawMacScreen(
        this.textures.macScreenCtx,
        latest.m5UnifiedGb,
        latest.m5MlxTps,
        latest.wgRttMs,
        auditTag,
        this.elapsed,
      );
      this.textures.macScreenTexture.needsUpdate = true;

      if (this.cardTitle && this.cardMetrics && this.cardMeta) {
        const selAgent = state.agents.find((a) => a.id === state.selectedEntityId);
        const heading =
          state.selectedEntityId === 'node-a'
            ? 'Node A · Arch Linux Workstation (RTX 5070)'
            : state.selectedEntityId === 'node-b'
              ? 'Node B · M5 MacBook Air (MLX Plane)'
              : state.selectedEntityId === 'cloud-fallback'
                ? 'Cloud Fallback Relay · Urgent Overflow'
                : selAgent
                  ? `Sandbox · ${selAgent.name} (${selAgent.containerId})`
                  : 'SovereignGrid Mesh · WireGuard wg0';
        this.cardTitle.text = heading;
        this.cardMetrics.text = `Arch VRAM ${latest.rtxVramGb.toFixed(1)}/12 GB  ·  M5 Mem ${latest.m5UnifiedGb.toFixed(1)}/32 GB  ·  WG ${latest.wgRttMs.toFixed(2)} ms`;
        this.cardMeta.text = `Fast-Path ${latest.fastPathPct.toFixed(0)}%  ·  Cloud Fallback ${latest.cloudFallbackPct.toFixed(0)}%  ·  Power ${latest.archWatts.toFixed(0)} W`;
      }
    }
  }

  override dispose() {
    const dom = (xb.core.renderer as THREE.WebGLRenderer | undefined)?.domElement;
    if (dom) {
      dom.removeEventListener('pointerdown', this.onPointerDownBound);
      dom.removeEventListener('wheel', this.onWheelBound);
    }
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);

    this.textures?.dispose();
    this.envRT?.dispose();
    if (this.prevSceneBg !== null && xb.core.scene) {
      xb.core.scene.background = this.prevSceneBg;
    }
    this.rootRig.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
  }
}
