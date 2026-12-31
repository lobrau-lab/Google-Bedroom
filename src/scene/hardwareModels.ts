import * as THREE from 'three';
import type { AgentContainer } from '../core/types';
import type { TextureBundle } from './textures';

export interface InteractiveHandle {
  entityId: string;
  group: THREE.Group;
  highlightMat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseScale: number;
}

export interface ArchRigHandle extends InteractiveHandle {
  fans: THREE.Object3D[];
  aioRingMat: THREE.MeshStandardMaterial;
  statusStripMat: THREE.MeshStandardMaterial;
}

export interface AgentPodHandle extends InteractiveHandle {
  coreMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  statusBarMat: THREE.MeshStandardMaterial;
}

export interface CloudRelayHandle extends InteractiveHandle {
  coreMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
}

export function tagInteractable(root: THREE.Object3D, entityId: string): void {
  root.userData.entityId = entityId;
  root.traverse((child) => {
    child.userData.entityId = entityId;
  });
}

function addContactShadow(
  parent: THREE.Group,
  tex: THREE.CanvasTexture,
  w: number,
  d: number,
  yOffset = 0.004,
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = yOffset;
  parent.add(mesh);
  return mesh;
}

/**
 * Node A — Arch Linux Workstation (Ryzen 7 7800X3D, 64 GB RAM, RTX 5070 12 GB)
 * Composite 12-part procedural ATX tower pivoted at bottom-center.
 */
export function buildArchWorkstation(textures: TextureBundle): ArchRigHandle {
  const group = new THREE.Group();
  group.name = 'node-a';

  const matteChassisMat = new THREE.MeshStandardMaterial({
    color: 0x1a2029,
    roughness: 0.72,
    metalness: 0.18,
  });

  const brushedAlumMat = new THREE.MeshStandardMaterial({
    color: 0x3b4656,
    roughness: 0.34,
    metalness: 0.86,
    bumpMap: textures.brushedMetalBump,
    bumpScale: 0.002,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const statusStripMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.6,
    roughness: 0.25,
    metalness: 0.1,
  });

  const aioRingMat = new THREE.MeshStandardMaterial({
    color: 0x2dd4bf,
    emissive: 0x2dd4bf,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.3,
  });

  addContactShadow(group, textures.contactShadow, 0.56, 0.76);

  // 1. Four machined chassis feet
  const footGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.022, 16);
  const footOffsets = [
    [-0.1, 0.011, -0.17],
    [0.1, 0.011, -0.17],
    [-0.1, 0.011, 0.17],
    [0.1, 0.011, 0.17],
  ];
  for (const [fx, fy, fz] of footOffsets) {
    const foot = new THREE.Mesh(footGeo, brushedAlumMat);
    foot.position.set(fx, fy, fz);
    foot.castShadow = true;
    group.add(foot);
  }

  // 2. Main structural shell (hollow visual frame via layered panels)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.48, 0.46), matteChassisMat);
  mainBody.position.set(0, 0.262, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  // 3. Brushed top bevel rail & radiator cap
  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(0.246, 0.018, 0.466), brushedAlumMat);
  topTrim.position.set(0, 0.506, 0);
  topTrim.castShadow = true;
  group.add(topTrim);

  // 4. Recessed front perforated airflow mesh
  const frontGrillMat = new THREE.MeshStandardMaterial({
    map: textures.frontGrillColor,
    color: 0xffffff,
    roughness: 0.6,
    metalness: 0.45,
  });
  const frontGrill = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.014), frontGrillMat);
  frontGrill.position.set(0, 0.265, 0.232);
  group.add(frontGrill);

  // 5. Front telemetry vertical status light strip
  const statusStrip = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.36, 0.008), statusStripMat);
  statusStrip.position.set(-0.088, 0.265, 0.238);
  group.add(statusStrip);

  // 6. Side recessed chamber backplate (visible on +X facing viewer center)
  const chamberMat = new THREE.MeshStandardMaterial({
    map: textures.pcbColor,
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.32,
  });
  const chamber = new THREE.Mesh(new THREE.PlaneGeometry(0.39, 0.41), chamberMat);
  chamber.rotation.y = Math.PI / 2;
  chamber.position.set(0.121, 0.275, -0.005);
  group.add(chamber);

  // 7. PSU basement shroud inside side bay
  const psuShroud = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.095, 0.4), matteChassisMat);
  psuShroud.position.set(0.126, 0.115, 0);
  group.add(psuShroud);

  // 8. AIO CPU cooler pump block with luminous ring
  const aioBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.028, 24), brushedAlumMat);
  aioBlock.rotation.z = Math.PI / 2;
  aioBlock.position.set(0.132, 0.365, -0.03);
  group.add(aioBlock);
  const aioRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.004, 12, 24), aioRingMat);
  aioRing.rotation.y = Math.PI / 2;
  aioRing.position.set(0.147, 0.365, -0.03);
  group.add(aioRing);

  // 9. RTX 5070 12 GB composite graphics card assembly
  const gpuShroud = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.068, 0.28), brushedAlumMat);
  gpuShroud.position.set(0.136, 0.228, 0.015);
  group.add(gpuShroud);

  const gpuFaceMat = new THREE.MeshStandardMaterial({
    map: textures.gpuPlateColor,
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.4,
    emissive: 0x0f766e,
    emissiveIntensity: 0.35,
  });
  const gpuPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.048), gpuFaceMat);
  gpuPlate.rotation.y = Math.PI / 2;
  gpuPlate.position.set(0.154, 0.228, 0.015);
  group.add(gpuPlate);

  // 10. Front dual fan rotors behind grill (visible glint)
  const fans: THREE.Object3D[] = [];
  const fanHubGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.016, 6);
  const fanMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.35,
    metalness: 0.72,
  });
  for (const fy of [0.19, 0.35]) {
    const rotor = new THREE.Mesh(fanHubGeo, fanMat);
    rotor.rotation.x = Math.PI / 2;
    rotor.position.set(0.0, fy, 0.222);
    group.add(rotor);
    fans.push(rotor);
  }

  // 11. Smoked tempered glass outer window
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.44, 0.42), glassMat);
  sideGlass.position.set(0.162, 0.272, 0);
  sideGlass.renderOrder = 3;
  group.add(sideGlass);

  // 12. Rear IO bezel bar
  const rearTrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.014), brushedAlumMat);
  rearTrim.position.set(0, 0.268, -0.232);
  group.add(rearTrim);

  // Baseplate accent ring for selection feedback
  const selectRingMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.6,
  });
  const baseOutline = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.006, 10, 48), selectRingMat);
  baseOutline.rotation.x = Math.PI / 2;
  baseOutline.position.y = 0.008;
  group.add(baseOutline);

  tagInteractable(group, 'node-a');

  return {
    entityId: 'node-a',
    group,
    highlightMat: statusStripMat,
    baseColor: new THREE.Color(0x38bdf8),
    baseScale: 1,
    fans,
    aioRingMat,
    statusStripMat,
  };
}

/**
 * Node B — M5 MacBook Air (32 GB Unified Memory, MLX Voice & Adversarial Auditor)
 * Composite 9-part machined aluminum unibody pivoted at bottom-center.
 */
export function buildMacBookAir(textures: TextureBundle): InteractiveHandle {
  const group = new THREE.Group();
  group.name = 'node-b';

  const alumMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.26,
    metalness: 0.9,
    bumpMap: textures.brushedMetalBump,
    bumpScale: 0.0015,
  });

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    roughness: 0.68,
    metalness: 0.12,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e12,
    roughness: 0.9,
    metalness: 0.05,
  });

  addContactShadow(group, textures.contactShadow, 0.56, 0.44);

  // 1. Rubberized bottom feet
  const footGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.006, 12);
  for (const [fx, fz] of [
    [-0.14, -0.09],
    [0.14, -0.09],
    [-0.14, 0.09],
    [0.14, 0.09],
  ]) {
    const f = new THREE.Mesh(footGeo, rubberMat);
    f.position.set(fx, 0.003, fz);
    group.add(f);
  }

  // 2. Machined unibody base slab
  const baseSlab = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.25), alumMat);
  baseSlab.position.set(0, 0.013, 0);
  baseSlab.castShadow = true;
  baseSlab.receiveShadow = true;
  group.add(baseSlab);

  // 3. Recessed keyboard deck
  const keyDeck = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.004, 0.125), deckMat);
  keyDeck.position.set(0, 0.021, -0.032);
  group.add(keyDeck);

  // 4. Individual key row relief bars
  const keyBarGeo = new THREE.BoxGeometry(0.285, 0.003, 0.014);
  for (let r = 0; r < 5; r++) {
    const row = new THREE.Mesh(keyBarGeo, rubberMat);
    row.position.set(0, 0.0235, -0.075 + r * 0.021);
    group.add(row);
  }

  // 5. Force-touch trackpad
  const trackpadMat = new THREE.MeshStandardMaterial({
    color: 0x7b8899,
    roughness: 0.2,
    metalness: 0.72,
  });
  const trackpad = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.0025, 0.074), trackpadMat);
  trackpad.position.set(0, 0.0208, 0.078);
  group.add(trackpad);

  // 6. Hinge barrel
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 16), deckMat);
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, 0.022, -0.118);
  group.add(hinge);

  // 7. Open lid assembly angled back cleanly at 112 deg
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 0.022, -0.118);
  lidGroup.rotation.x = -0.34; // tilted back facing viewer
  group.add(lidGroup);

  const lidShell = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.238, 0.008), alumMat);
  lidShell.position.set(0, 0.119, 0);
  lidShell.castShadow = true;
  lidGroup.add(lidShell);

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.346, 0.224, 0.004), deckMat);
  bezel.position.set(0, 0.119, 0.0045);
  lidGroup.add(bezel);

  // 8. Live MLX & Auditor screen surface
  const screenMat = new THREE.MeshBasicMaterial({
    map: textures.macScreenTexture,
    color: 0xffffff,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.326, 0.204), screenMat);
  screen.position.set(0, 0.119, 0.0072);
  lidGroup.add(screen);

  // 9. Selection pedestal accent ring
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    emissive: 0xf472b6,
    emissiveIntensity: 0.42,
    roughness: 0.3,
    metalness: 0.6,
  });
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.0055, 10, 48), ringMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.007;
  group.add(baseRing);

  tagInteractable(group, 'node-b');

  return {
    entityId: 'node-b',
    group,
    highlightMat: ringMat,
    baseColor: new THREE.Color(0xf472b6),
    baseScale: 1,
  };
}

/**
 * Isolated Docker Agent Container Pod (composite 6-part hexagonal sandbox)
 */
export function buildAgentPod(agent: AgentContainer, textures: TextureBundle): AgentPodHandle {
  const group = new THREE.Group();
  group.name = agent.id;
  const accent = new THREE.Color(agent.accentHex);

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1b222c,
    roughness: 0.68,
    metalness: 0.3,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.32,
    metalness: 0.85,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: accent,
    roughness: 0.14,
    metalness: 0.05,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });

  const statusBarMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 1.25,
    roughness: 0.22,
    metalness: 0.2,
  });

  addContactShadow(group, textures.contactShadow, 0.26, 0.26, 0.003);

  // 1. Hexagonal pedestal base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.092, 0.026, 6), baseMat);
  base.position.y = 0.013;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // 2. Machined lower collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.012, 6), metalMat);
  collar.position.y = 0.032;
  group.add(collar);

  // 3. Translucent isolation shroud
  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.112, 6), glassMat);
  shroud.position.y = 0.094;
  shroud.renderOrder = 2;
  group.add(shroud);

  // 4. Inner rotating compute kernel
  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), statusBarMat);
  coreMesh.position.y = 0.094;
  group.add(coreMesh);

  // 5. Orbital containment ring
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.003, 10, 24), metalMat);
  ringMesh.position.y = 0.094;
  group.add(ringMesh);

  // 6. Top cap disc
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.062, 0.014, 6), metalMat);
  cap.position.y = 0.157;
  cap.castShadow = true;
  group.add(cap);

  tagInteractable(group, agent.id);

  return {
    entityId: agent.id,
    group,
    highlightMat: statusBarMat,
    baseColor: accent.clone(),
    baseScale: 1,
    coreMesh,
    ringMesh,
    statusBarMat,
  };
}

/**
 * Cloud Fallback Relay Prism (activates visually when local hardware is busy or forced cloud)
 */
export function buildCloudRelay(textures: TextureBundle): CloudRelayHandle {
  const group = new THREE.Group();
  group.name = 'cloud-fallback';

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1a2029,
    roughness: 0.72,
    metalness: 0.25,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.28,
    metalness: 0.88,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.25,
    roughness: 0.22,
    metalness: 0.4,
  });

  addContactShadow(group, textures.contactShadow, 0.34, 0.34);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.03, 8), baseMat);
  plinth.position.y = 0.015;
  plinth.castShadow = true;
  group.add(plinth);

  const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 0.18, 6), trimMat);
  pylon.position.y = 0.12;
  pylon.castShadow = true;
  group.add(pylon);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), coreMat);
  core.position.y = 0.26;
  core.castShadow = true;
  group.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.005, 10, 32), trimMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.26;
  group.add(ring);

  tagInteractable(group, 'cloud-fallback');

  return {
    entityId: 'cloud-fallback',
    group,
    highlightMat: coreMat,
    baseColor: new THREE.Color(0xf59e0b),
    baseScale: 1,
    coreMat,
    ring,
  };
}
