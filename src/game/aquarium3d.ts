import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  formatCoins,
  getDecorById,
  getFishPersonality,
  getFoodById,
  getSpeciesById,
  RARITIES,
} from './catalog';
import { buildDecorInstance, DecorInstance } from './decorBuilder3d';
import {
  buildFishRig,
  FishAnimState,
  FishRigInstance,
  loadFishTemplate,
  playRigAction,
  styleRigAsCarcass,
} from './fishModels3d';
import { pickSharkTarget } from './rules';
import { DecorTransform, FishPersonality, GameScreenState, OwnedFish, TankCarcass, TankEgg } from './types';

export type AquariumLightMode = 'day' | 'reef' | 'night';

export interface Aquarium3DCallbacks {
  onFishClick: (fishUid: string) => void;
  onEggClick: (eggUid: string) => void;
  onCarcassClick: (carcassUid: string) => void;
  onWaterTapFeed: (x: number, y: number, z: number) => string | null; // returns foodId actually consumed or null if empty
  onFishFedWithFood: (fishUid: string, foodId: string) => void;
  onSharkAttack: (sharkUid: string, targetUid: string) => void;
  onFishFight?: (attackerUid: string, victimUid: string) => void;
  onDecorSelect?: (decorId: string | null) => void;
  onDecorMove?: (decorId: string, x: number, z: number, rotY: number) => void;
  onPearlClick?: () => void;
}

export interface Aquarium3DController {
  syncFish: (fishList: OwnedFish[]) => void;
  syncEggs: (eggList: TankEgg[]) => void;
  syncCarcasses: (carcassList: TankCarcass[]) => void;
  syncDecorations: (activeIds: string[], transforms?: Record<string, DecorTransform>) => void;
  setDecorEditMode: (enabled: boolean, selectedDecorId?: string | null) => void;
  setFeedMode: (enabled: boolean) => void;
  setOwnerAggression: (value: number) => void;
  setLightMode: (mode: AquariumLightMode) => void;
  setThemeColors: (sceneBg: string, wallBg: string) => void;
  setScreenState: (state: GameScreenState) => void;
  setSelectedFish: (fishUid: string | null) => void;
  setTankBounds: (halfWidth: number, maxY: number) => void;
  setQualityMode: (mode: 'auto' | 'low' | 'high') => void;
  setVisitorMode: (enabled: boolean) => void;
  setEnemyHighlight: (enabled: boolean) => void;
  setSuspended: (suspended: boolean) => void;
  dropFoodAt: (foodId: string, x?: number, y?: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetCamera: () => void;
  dispose: () => void;
}

const TANK_CENTER_Y = 7.4;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _rayPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const _hitPoint = new THREE.Vector3();

function createSandTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const base = ctx.createLinearGradient(0, 0, 512, 512);
  base.addColorStop(0, '#c8b288');
  base.addColorStop(0.5, '#b69c70');
  base.addColorStop(1, '#c3ab7e');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Soft sunlit underwater sand ripples
  for (let i = 0; i < 28; i++) {
    const y = (i / 28) * 512;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(248, 236, 204, 0.24)' : 'rgba(72, 62, 42, 0.17)';
    ctx.lineWidth = 7 + (i % 3) * 2.8;
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const yy =
        y +
        Math.sin((x / 512) * Math.PI * 4 + (i / 28) * Math.PI * 4) * 8 +
        Math.cos((x / 512) * Math.PI * 2 + i * 0.4) * 3.5;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  // Fine coral sand grains & tiny white shell flecks
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const pick = Math.random();
    if (pick > 0.96) {
      ctx.fillStyle = 'rgba(255, 250, 240, 0.55)';
      ctx.fillRect(x, y, 2.5, 1.8);
    } else if (pick > 0.5) {
      ctx.fillStyle = 'rgba(240, 224, 184, 0.22)';
      ctx.fillRect(x, y, 2, 2);
    } else {
      ctx.fillStyle = 'rgba(66, 52, 34, 0.2)';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 7);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createReefRockTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#475f69';
  ctx.fillRect(0, 0, 256, 256);

  // Porous volcanic / limestone patches
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 4 + Math.random() * 14;
    const tone = Math.random();
    ctx.fillStyle =
      tone > 0.78
        ? 'rgba(130, 148, 128, 0.28)' // mossy olive tint
        : tone > 0.65
        ? 'rgba(176, 108, 142, 0.16)' // coralline algae pink
        : tone > 0.35
        ? 'rgba(98, 122, 130, 0.26)'
        : 'rgba(24, 38, 46, 0.32)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine crevices
  ctx.strokeStyle = 'rgba(16, 28, 36, 0.38)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 28; i++) {
    let x = Math.random() * 256;
    let y = Math.random() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (Math.random() - 0.5) * 32;
      y += (Math.random() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrainCoralTexture(baseHex: string, grooveHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = grooveHex;
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  for (let row = 0; row < 8; row++) {
    const y0 = row * 16 + 8;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const y = y0 + Math.sin(x * 0.09 + row * 1.8) * 5.2 + Math.cos(x * 0.04 - row) * 2.2;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCausticsTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  // Crisp Voronoi-like sunlit ripple web rings
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 18 + Math.random() * 34;
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        const px = x + ox;
        const py = y + oy;
        if (px + r < 0 || px - r > 256 || py + r < 0 || py - r > 256) continue;
        const g = ctx.createRadialGradient(px, py, r * 0.58, px, py, r);
        g.addColorStop(0, 'rgba(130, 240, 255, 0)');
        g.addColorStop(0.72, 'rgba(175, 250, 255, 0.24)');
        g.addColorStop(0.88, 'rgba(255, 252, 224, 0.28)');
        g.addColorStop(1, 'rgba(120, 228, 248, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  return tex;
}

function createRayTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(235, 255, 255, 0.34)');
  g.addColorStop(0.35, 'rgba(135, 238, 255, 0.16)');
  g.addColorStop(0.78, 'rgba(60, 200, 230, 0.05)');
  g.addColorStop(1, 'rgba(40, 170, 210, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 256);
  const fadeX = ctx.createLinearGradient(0, 0, 96, 0);
  fadeX.addColorStop(0, 'rgba(0,0,0,0)');
  fadeX.addColorStop(0.45, 'rgba(255,255,255,1)');
  fadeX.addColorStop(0.55, 'rgba(255,255,255,1)');
  fadeX.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fadeX;
  ctx.fillRect(0, 0, 96, 256);
  return new THREE.CanvasTexture(c);
}

/** Realistic curved branching staghorn coral built with TubeGeometry */
function createStaghornCoral(
  x: number,
  y: number,
  z: number,
  colorHex: string,
  tipHex: string,
  scale = 1
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.72,
    metalness: 0.02,
    emissive: colorHex,
    emissiveIntensity: 0.06,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: tipHex,
    roughness: 0.45,
    emissive: tipHex,
    emissiveIntensity: 0.16,
  });
  const branchCount = 5;
  for (let i = 0; i < branchCount; i++) {
    const ang = (i / branchCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
    const h = (1.6 + Math.random() * 1.4) * scale;
    const spread = (0.55 + Math.random() * 0.5) * scale;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(ang) * spread * 0.55, h * 0.42, Math.sin(ang) * spread * 0.55),
      new THREE.Vector3(Math.cos(ang) * spread, h, Math.sin(ang) * spread),
    ]);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 8, 0.12 * scale, 7, false),
      bodyMat
    );
    group.add(tube);

    const endPt = curve.getPoint(1);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 7, 7), tipMat);
    tip.position.copy(endPt);
    group.add(tip);

    // Secondary fork branch
    const midPt = curve.getPoint(0.55);
    const fAng = ang + (Math.random() > 0.5 ? 0.8 : -0.8);
    const forkCurve = new THREE.CatmullRomCurve3([
      midPt,
      new THREE.Vector3(
        midPt.x + Math.cos(fAng) * 0.35 * scale,
        midPt.y + 0.45 * scale,
        midPt.z + Math.sin(fAng) * 0.35 * scale
      ),
      new THREE.Vector3(
        midPt.x + Math.cos(fAng) * 0.55 * scale,
        midPt.y + 0.85 * scale,
        midPt.z + Math.sin(fAng) * 0.55 * scale
      ),
    ]);
    group.add(
      new THREE.Mesh(new THREE.TubeGeometry(forkCurve, 6, 0.08 * scale, 6, false), bodyMat)
    );
    const fTip = new THREE.Mesh(new THREE.SphereGeometry(0.08 * scale, 6, 6), tipMat);
    fTip.position.copy(forkCurve.getPoint(1));
    group.add(fTip);
  }
  return group;
}

/** Layered flat reef table / plate coral */
function createPlateCoral(
  x: number,
  y: number,
  z: number,
  colorHex: string,
  edgeHex: string,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const stemMat = new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.9 });
  const plateMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.62,
    emissive: colorHex,
    emissiveIntensity: 0.08,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: edgeHex,
    roughness: 0.48,
    emissive: edgeHex,
    emissiveIntensity: 0.14,
  });
  const tiers = [
    { h: 0.5 * scale, r: 1.45 * scale, ox: 0, oz: 0 },
    { h: 1.05 * scale, r: 1.05 * scale, ox: 0.45 * scale, oz: 0.2 * scale },
    { h: 1.55 * scale, r: 0.72 * scale, ox: -0.35 * scale, oz: -0.15 * scale },
  ];
  for (const tier of tiers) {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, tier.h, 8),
      stemMat
    );
    stem.position.set(tier.ox, tier.h * 0.5, tier.oz);
    g.add(stem);
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(tier.r, tier.r * 0.72, 0.16 * scale, 16),
      plateMat
    );
    plate.position.set(tier.ox, tier.h, tier.oz);
    g.add(plate);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(tier.r * 0.98, 0.055 * scale, 6, 18),
      rimMat
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(tier.ox, tier.h + 0.04 * scale, tier.oz);
    g.add(rim);
  }
  return g;
}

/** Textured brain coral boulder dome */
function createBrainCoral(
  x: number,
  y: number,
  z: number,
  baseHex: string,
  grooveHex: string,
  radius = 1.05
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const mat = new THREE.MeshStandardMaterial({
    map: createBrainCoralTexture(baseHex, grooveHex),
    roughness: 0.74,
    metalness: 0.04,
    emissive: baseHex,
    emissiveIntensity: 0.06,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y - 0.1, z);
  mesh.scale.set(1.15, 0.85, 1.0);
  return mesh;
}

/** Soft swaying sea anemone cluster with glowing rounded tips */
function createAnemoneCluster(
  x: number,
  y: number,
  z: number,
  colorHex: string,
  tipHex: string,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5 * scale, 0.72 * scale, 0.35 * scale, 10),
    new THREE.MeshStandardMaterial({ color: '#4c1d95', roughness: 0.8 })
  );
  base.position.y = 0.16 * scale;
  g.add(base);
  const stemMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5 });
  const tipMat = new THREE.MeshStandardMaterial({
    color: tipHex,
    emissive: tipHex,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const rad = (0.15 + (i % 3) * 0.14) * scale;
    const h = (0.65 + (i % 2) * 0.32) * scale;
    const tent = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.08 * scale, h, 6), stemMat);
    tent.position.set(Math.cos(ang) * rad, 0.26 * scale + h * 0.45, Math.sin(ang) * rad);
    tent.rotation.set(Math.sin(ang) * 0.32, 0, -Math.cos(ang) * 0.32);
    g.add(tent);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.068 * scale, 6, 6), tipMat);
    bulb.position.y = h * 0.52;
    tent.add(bulb);
  }
  return g;
}

interface SimFish {
  data: OwnedFish;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  rig: FishRigInstance | null;
  rigBaseScale: number;
  currentGrowth: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  headingDir: THREE.Vector3;
  target: THREE.Vector3;
  wanderTimer: number;
  attackCooldown: number;
  attackAnimTimer: number;
  eatAnimTimer: number;
  restTimer: number;
  restCooldown: number;
  socialMode: 'wander' | 'pair' | 'school' | 'chase' | 'spar' | 'group_fight' | 'flee' | 'rest';
  animState: FishAnimState;
  socialTimer: number;
  partnerUid: string | null;
  squadId: number;
  sparBurstCooldown: number;
  bumpCooldown: number;
  fightHitCooldown: number;
  heartCooldown: number;
  scatterTimer: number;
  scatterFrom: THREE.Vector3;
  bankAngle: number;
  smoothedTurnRate: number;
  curiosity: number;
  boldness: number;
  schooling: number;
  agility: number;
  preferredDepthNorm: number;
  baseSpeedScale: number;
  burstTimer: number;
  burstCooldown: number;
  personality: FishPersonality;
  homePos: THREE.Vector3;
  lastProgressPos: THREE.Vector3;
  stuckTimer: number;
  tagEl: HTMLDivElement;
  lastTagHtml: string;
  lastTagVisible: boolean;
}

interface EggActor {
  data: TankEgg;
  group: THREE.Group;
  ring: THREE.Mesh;
  hitMesh: THREE.Mesh;
  baseY: number;
  phase: number;
  labelEl: HTMLButtonElement;
}

interface CarcassActor {
  data: TankCarcass;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  baseY: number;
  phase: number;
  labelEl: HTMLButtonElement;
}

interface FoodPellet {
  foodId: string;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

export function createAquarium3D(
  container: HTMLElement,
  callbacks: Aquarium3DCallbacks,
  initialFish: OwnedFish[],
  initialEggs: TankEgg[],
  initialCarcasses: TankCarcass[],
  initialDecorIds: string[],
  initialDecorTransforms: Record<string, DecorTransform> | undefined,
  initialScreenState: GameScreenState
): Aquarium3DController {
  const isSoftwareGl = (() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  })();

  const isMobileDevice =
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    window.innerWidth <= 900 ||
    ('ontouchstart' in window && navigator.maxTouchPoints > 1);

  let currentQualityMode: 'auto' | 'low' | 'high' = isMobileDevice ? 'low' : 'auto';
  let visitorMode = false;
  let enemyHighlight = false;
  const getTargetDpr = () => {
    if (isSoftwareGl) return 1;
    const raw = window.devicePixelRatio || 1;
    if (isMobileDevice) return 1.0;
    if (currentQualityMode === 'low') return Math.min(raw, 1.0);
    if (currentQualityMode === 'high') return Math.min(raw, isMobileDevice ? 1.55 : 2.0);
    return Math.min(raw, isMobileDevice ? 1.35 : 1.75);
  };

  let width = Math.max(320, container.clientWidth || window.innerWidth);
  let height = Math.max(240, container.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isMobileDevice,
    powerPreference: isMobileDevice ? 'low-power' : 'high-performance',
    stencil: false,
  });
  const BOUNDS = {
    minX: -23.0,
    maxX: 23.0,
    minY: 1.5,
    maxY: 62.0,
    minZ: -10.5,
    maxZ: 8.5,
  };
  let tankWorldWidth = 48.4;
  let tankWorldHeight = BOUNDS.maxY + 2.2;

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.setPixelRatio(getTargetDpr());
  // Smooth soft shadows on desktop for realistic aquarium depth
  renderer.shadowMap.enabled = !isSoftwareGl && !isMobileDevice;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(width, height);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });
  container.appendChild(renderer.domElement);

  const overlayLayer = document.createElement('div');
  overlayLayer.style.position = 'absolute';
  overlayLayer.style.inset = '0';
  overlayLayer.style.pointerEvents = 'none';
  overlayLayer.style.overflow = 'hidden';
  container.appendChild(overlayLayer);

  const scene = new THREE.Scene();
  // Clear underwater surround without atmospheric fog
  scene.background = new THREE.Color('#041524');

  let envTexture: THREE.Texture | null = null;
  const rebuildEnvironment = () => {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const rt = pmrem.fromScene(new RoomEnvironment(), 0.04);
      envTexture?.dispose();
      envTexture = rt.texture;
      scene.environment = envTexture;
      pmrem.dispose();
    } catch {
      // ignore environment build failure
    }
  };
  rebuildEnvironment();

  // Procedural deep-ocean vertical gradient + sunlit surface glow + distant reef silhouettes
  const backdropCanvas = document.createElement('canvas');
  backdropCanvas.width = 512;
  backdropCanvas.height = 512;
  const backdropTex = new THREE.CanvasTexture(backdropCanvas);
  backdropTex.colorSpace = THREE.SRGBColorSpace;
  const paintBackdropTexture = (
    topHex: string,
    midHex: string,
    botHex: string,
    glowAlpha: number
  ) => {
    const ctx = backdropCanvas.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, topHex);
    g.addColorStop(0.32, midHex);
    g.addColorStop(1, botHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle sunlit Snell's-window glow near top surface
    const sg = ctx.createRadialGradient(256, 26, 18, 256, 40, 290);
    sg.addColorStop(0, `rgba(186, 240, 255, ${glowAlpha})`);
    sg.addColorStop(0.5, `rgba(56, 189, 248, ${glowAlpha * 0.35})`);
    sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, 512, 320);

    // Subtle soft caustic veil bands descending from surface
    for (let i = 0; i < 6; i++) {
      const rx = 55 + i * 78 + (i % 2) * 14;
      const rg = ctx.createLinearGradient(rx, 0, rx + 35, 360);
      rg.addColorStop(0, `rgba(195, 245, 255, ${glowAlpha * 0.28})`);
      rg.addColorStop(1, 'rgba(195, 245, 255, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(rx - 18, 0);
      ctx.lineTo(rx + 26, 0);
      ctx.lineTo(rx + 78, 360);
      ctx.lineTo(rx - 12, 360);
      ctx.closePath();
      ctx.fill();
    }

    // Distant shadowy oceanic reef ridge at the horizon for realistic depth parallax
    ctx.fillStyle = 'rgba(2, 16, 28, 0.38)';
    ctx.beginPath();
    ctx.moveTo(0, 512);
    ctx.lineTo(0, 420);
    ctx.quadraticCurveTo(65, 378, 130, 412);
    ctx.quadraticCurveTo(195, 440, 260, 396);
    ctx.quadraticCurveTo(340, 360, 425, 405);
    ctx.quadraticCurveTo(475, 428, 512, 392);
    ctx.lineTo(512, 512);
    ctx.closePath();
    ctx.fill();

    // Soft natural vignette along left/right edges
    const vg = ctx.createLinearGradient(0, 0, 512, 0);
    vg.addColorStop(0, 'rgba(1, 10, 20, 0.35)');
    vg.addColorStop(0.18, 'rgba(1, 10, 20, 0)');
    vg.addColorStop(0.82, 'rgba(1, 10, 20, 0)');
    vg.addColorStop(1, 'rgba(1, 10, 20, 0.35)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, 512, 512);
    backdropTex.needsUpdate = true;
  };
  paintBackdropTexture('#2683a0', '#12516b', '#063148', 0.38);

  const backWallMat = new THREE.MeshBasicMaterial({
    map: backdropTex,
    side: THREE.DoubleSide,
  });

  // Animated water surface ripple texture beneath the LED hood
  const createWaterSurfaceTex = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0e7490';
    ctx.fillRect(0, 0, 256, 128);
    for (let y = 0; y < 128; y += 8) {
      ctx.strokeStyle = y % 16 === 0 ? 'rgba(224, 252, 255, 0.42)' : 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 8) {
        const wy = y + Math.sin((x / 256) * Math.PI * 6 + y * 0.2) * 3.5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 2);
    return tex;
  };
  const waterSurfaceTex = createWaterSurfaceTex();

  // Crisp front gravel/sand substrate cross-section texture
  const createSubstrateEdgeTex = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#d8c49a');
    g.addColorStop(0.42, '#b89f72');
    g.addColorStop(0.7, '#75644d');
    g.addColorStop(1, '#473d31');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 64);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,248,225,0.42)' : 'rgba(30,24,18,0.36)';
      ctx.fillRect(Math.random() * 512, Math.random() * 64, 2 + Math.random() * 3, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return tex;
  };
  const substrateEdgeTex = createSubstrateEdgeTex();
  const sandTex = createSandTexture();
  const causticsTex = createCausticsTexture();
  const causticsTex2 = causticsTex.clone();
  causticsTex2.needsUpdate = true;
  causticsTex2.repeat.set(4.5, 4);

  // Reusable tank shell materials
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    roughness: 0.28,
    metalness: 0.78,
  });
  const cabinetMat = new THREE.MeshStandardMaterial({
    color: '#0b141e',
    roughness: 0.55,
    metalness: 0.28,
  });
  const siliconeMat = new THREE.MeshBasicMaterial({
    color: '#67e8f9',
    transparent: true,
    opacity: 0.34,
  });
  const sideGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.08,
    roughness: 0.04,
    metalness: 0.06,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hoodLedMat = new THREE.MeshBasicMaterial({ color: '#e6f9ff' });
  const hoodBlueLedMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  const hoodAccentLedMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });

  const tankShellGroup = new THREE.Group();
  scene.add(tankShellGroup);

  const BACK_Z = -12.0;
  const FRONT_Z = 10.5;
  const TANK_DEPTH = FRONT_Z - BACK_Z;
  const CENTER_Z = (BACK_Z + FRONT_Z) * 0.5;
  let waterTopMesh: THREE.Mesh | null = null;
  let waterTopBaseY = BOUNDS.maxY + 0.88;

  const rebuildTankShell = (halfW: number, maxY: number) => {
    while (tankShellGroup.children.length > 0) {
      const child = tankShellGroup.children.pop()!;
      if ((child as THREE.Mesh).isMesh) {
        (child as THREE.Mesh).geometry?.dispose();
      }
    }
    const W = halfW * 2 + 2.4;
    const H = maxY + 2.2;
    const topY = maxY + 1.3;
    const baseY = -0.9;
    tankWorldWidth = W + 0.8;
    tankWorldHeight = H + 1.1;

    // 1. Crisp backlit rear aquarium wall (DoubleSide so it never culls)
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), backWallMat);
    backWall.position.set(0, baseY + H * 0.5, BACK_Z);
    tankShellGroup.add(backWall);

    // 2. Subtle crystal side glass panels (left & right)
    const sideGeo = new THREE.PlaneGeometry(TANK_DEPTH, H);
    const leftGlass = new THREE.Mesh(sideGeo, sideGlassMat);
    leftGlass.rotation.y = Math.PI / 2;
    leftGlass.position.set(-W * 0.5, baseY + H * 0.5, CENTER_Z);
    const rightGlass = new THREE.Mesh(sideGeo, sideGlassMat);
    rightGlass.rotation.y = -Math.PI / 2;
    rightGlass.position.set(W * 0.5, baseY + H * 0.5, CENTER_Z);
    tankShellGroup.add(leftGlass, rightGlass);

    // 3. Enclosed crisp sand/gravel substrate bed inside tank walls
    const subGeo = new THREE.PlaneGeometry(W, TANK_DEPTH, 28, 10);
    subGeo.rotateX(-Math.PI / 2);
    const sPos = subGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const x = sPos.getX(i);
      const z = sPos.getZ(i);
      const ripple = Math.sin(x * 0.28) * 0.14 + Math.cos(z * 0.42 + x * 0.14) * 0.09;
      sPos.setY(i, ripple + (z < -2 ? (-z - 2) * 0.08 : 0));
    }
    subGeo.computeVertexNormals();
    const seabed = new THREE.Mesh(
      subGeo,
      new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.9, metalness: 0.03 })
    );
    seabed.position.set(0, 0.02, CENTER_Z);
    tankShellGroup.add(seabed);

    // Crisp substrate front cross-section strip behind front glass
    const edgeStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(W, 0.92),
      new THREE.MeshBasicMaterial({ map: substrateEdgeTex })
    );
    edgeStrip.position.set(0, -0.44, FRONT_Z - 0.03);
    tankShellGroup.add(edgeStrip);

    // 4. Gentle natural water floor caustics
    const causticsP = new THREE.Mesh(
      subGeo,
      new THREE.MeshBasicMaterial({
        map: causticsTex,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    causticsP.position.set(0, 0.09, CENTER_Z);
    tankShellGroup.add(causticsP);

    const causticsP2 = new THREE.Mesh(
      subGeo,
      new THREE.MeshBasicMaterial({
        map: causticsTex2,
        color: '#fef08a',
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    causticsP2.position.set(0, 0.12, CENTER_Z);
    tankShellGroup.add(causticsP2);

    // 5. Delicate translucent water surface shimmer right below the top rim
    const waterTop = new THREE.Mesh(
      new THREE.PlaneGeometry(W, TANK_DEPTH),
      new THREE.MeshBasicMaterial({
        map: waterSurfaceTex,
        color: '#bfefff',
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    waterTop.rotation.x = Math.PI / 2;
    waterTopBaseY = topY - 0.34;
    waterTop.position.set(0, waterTopBaseY, CENTER_Z);
    waterTopMesh = waterTop;
    tankShellGroup.add(waterTop);

    // 6. Sleek modern ultra-slim anodized aquarium trim + floating LED bar (maximizes clear glass view!)
    const thick = 0.28;
    const bottomBarF = new THREE.Mesh(new THREE.BoxGeometry(W + thick * 2, 0.34, thick), frameMat);
    bottomBarF.position.set(0, baseY - 0.02, FRONT_Z);
    const bottomBarB = bottomBarF.clone();
    bottomBarB.position.z = BACK_Z;
    const bottomBase = new THREE.Mesh(new THREE.BoxGeometry(W + thick * 2, 0.26, TANK_DEPTH + thick), cabinetMat);
    bottomBase.position.set(0, baseY - 0.18, CENTER_Z);
    tankShellGroup.add(bottomBarF, bottomBarB, bottomBase);

    // Slim overhead floating LED light bar with continuous soft diode strips
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(W + thick * 2, 0.3, thick + 0.1), frameMat);
    topBar.position.set(0, topY, FRONT_Z);
    const topBarBack = new THREE.Mesh(new THREE.BoxGeometry(W + thick * 2, 0.28, thick), frameMat);
    topBarBack.position.set(0, topY, BACK_Z);
    const ledFixture = new THREE.Mesh(new THREE.BoxGeometry(W - 0.8, 0.2, 2.2), frameMat);
    ledFixture.position.set(0, topY + 0.16, CENTER_Z);
    const ledMain = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 0.09, 0.9), hoodLedMat);
    ledMain.position.set(0, topY + 0.04, CENTER_Z + 0.45);
    const ledBlue = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 0.08, 0.55), hoodBlueLedMat);
    ledBlue.position.set(0, topY + 0.04, CENTER_Z - 0.5);
    const ledWarm = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 0.06, 0.24), hoodAccentLedMat);
    ledWarm.position.set(0, topY - 0.12, FRONT_Z - 0.22);
    tankShellGroup.add(topBar, topBarBack, ledFixture, ledMain, ledBlue, ledWarm);

    // 4 crisp slim corner pillars + delicate inner glass silicone seams
    const pillarGeo = new THREE.BoxGeometry(thick, H + 0.2, thick);
    for (const sx of [-1, 1]) {
      for (const sz of [BACK_Z, FRONT_Z]) {
        const p = new THREE.Mesh(pillarGeo, frameMat);
        p.position.set(sx * (W * 0.5 + thick * 0.5), baseY + H * 0.5, sz);
        tankShellGroup.add(p);
      }
      const glowSeam = new THREE.Mesh(new THREE.BoxGeometry(0.06, H, 0.06), siliconeMat);
      glowSeam.position.set(sx * (W * 0.5 - 0.02), baseY + H * 0.5, FRONT_Z - 0.03);
      tankShellGroup.add(glowSeam);
    }

    // Crisp horizontal bottom & top glass waterline accent lines (zero hazy stripes across the glass!)
    const lineGeo = new THREE.BoxGeometry(W, 0.06, 0.06);
    const waterLine = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.72 }));
    waterLine.position.set(0, topY - 0.34, FRONT_Z - 0.02);
    const floorLine = new THREE.Mesh(lineGeo, siliconeMat);
    floorLine.position.set(0, 0.05, FRONT_Z - 0.02);
    tankShellGroup.add(waterLine, floorLine);
  };
  rebuildTankShell(BOUNDS.maxX, BOUNDS.maxY);

  // Full-Screen Fit Rectangular Aquarium Camera (huge far plane so tank NEVER clips or disappears!)
  const FOV_DEG = 38;
  const camera = new THREE.PerspectiveCamera(FOV_DEG, width / height, 0.25, 1400);

  const computeFitDistance = (w: number, h: number) => {
    const aspect = Math.max(0.42, w / Math.max(1, h));
    const halfFovRad = THREE.MathUtils.degToRad(FOV_DEG / 2);
    const distForHeight = (tankWorldHeight * 0.495) / Math.tan(halfFovRad);
    const distForWidth = (tankWorldWidth * 0.495) / (Math.tan(halfFovRad) * aspect);
    return Math.max(distForHeight, distForWidth) + FRONT_Z * 0.65;
  };

  let defaultZ = computeFitDistance(width, height);
  camera.position.set(0, BOUNDS.maxY * 0.44, defaultZ);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, BOUNDS.maxY * 0.44, 0);
  controls.enableRotate = false;
  controls.enableZoom = true;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.08;
  controls.minDistance = FRONT_Z + 4.0;
  controls.maxDistance = Math.max(defaultZ * 2.8, 340);
  controls.touches = {
    ONE: THREE.TOUCH.PAN,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };
  controls.update();

  // Balanced natural underwater lighting — directional contrast gives 3D fish real cylindrical depth!
  const hemiLight = new THREE.HemisphereLight('#d6f0ff', '#0d2638', 1.0);
  scene.add(hemiLight);
  const sunKey = new THREE.DirectionalLight('#fff6e0', 2.05);
  sunKey.position.set(16, 48, 30);
  scene.add(sunKey);
  const frontFill = new THREE.DirectionalLight('#bae6fd', 0.62);
  frontFill.position.set(-18, 22, 42);
  scene.add(frontFill);
  const reefRim = new THREE.DirectionalLight('#7dd3fc', 1.1);
  reefRim.position.set(0, 32, -26);
  scene.add(reefRim);

  // Soft overhead reef lights
  const tankLedCenter = new THREE.PointLight('#e0f4ff', 10, 150, 1.1);
  tankLedCenter.position.set(0, BOUNDS.maxY - 2.0, 2.0);
  const tankLedLeft = new THREE.PointLight('#bae6fd', 7, 120, 1.1);
  tankLedLeft.position.set(-16.0, BOUNDS.maxY - 2.0, 2.0);
  const tankLedRight = new THREE.PointLight('#fef3c7', 7, 120, 1.1);
  tankLedRight.position.set(16.0, BOUNDS.maxY - 2.0, 2.0);
  scene.add(tankLedCenter, tankLedLeft, tankLedRight);

  let currentLightMode: AquariumLightMode = 'day';
  let customTheme: { sceneBg: string; wallBg: string } | null = null;
  const darkBaseColor = new THREE.Color('#02060d');
  const applyLightMode = (mode: AquariumLightMode) => {
    currentLightMode = mode;
    if (mode === 'day') {
      const sBg = customTheme ? customTheme.sceneBg : '#051929';
      const wBase = new THREE.Color(customTheme ? customTheme.wallBg : '#14718f');
      const topC = `#${wBase.clone().lerp(new THREE.Color('#5bc5e8'), 0.42).getHexString()}`;
      const midC = `#${wBase.clone().lerp(new THREE.Color('#0a3b59'), 0.45).getHexString()}`;
      const botC = `#${wBase.clone().lerp(new THREE.Color('#021322'), 0.78).getHexString()}`;
      scene.background = new THREE.Color(sBg);
      paintBackdropTexture(topC, midC, botC, 0.36);
      hemiLight.color.set('#d8f2ff');
      hemiLight.groundColor.set('#0e2a3f');
      hemiLight.intensity = 1.05;
      sunKey.color.set('#fff7e2');
      sunKey.intensity = 2.15;
      frontFill.intensity = 0.65;
      reefRim.color.set('#7dd3fc');
      reefRim.intensity = 1.12;
      tankLedCenter.color.set('#e6f7ff');
      tankLedCenter.intensity = 11;
      tankLedLeft.color.set('#bae6fd');
      tankLedLeft.intensity = 8;
      tankLedRight.color.set('#fef3c7');
      tankLedRight.intensity = 8;
      hoodLedMat.color.set('#d8f4ff');
      hoodBlueLedMat.color.set('#38bdf8');
      hoodAccentLedMat.color.set('#fde68a');
      renderer.toneMappingExposure = 1.06;
    } else if (mode === 'reef') {
      const sCol = new THREE.Color(customTheme ? customTheme.sceneBg : '#041226');
      const wCol = new THREE.Color(customTheme ? customTheme.wallBg : '#0c3f73');
      if (customTheme) {
        sCol.lerp(darkBaseColor, 0.28);
        wCol.lerp(darkBaseColor, 0.3);
      }
      const topC = `#${wCol.clone().lerp(new THREE.Color('#38bdf8'), 0.34).getHexString()}`;
      const midC = `#${wCol.clone().lerp(new THREE.Color('#072245'), 0.45).getHexString()}`;
      const botC = `#${wCol.clone().lerp(new THREE.Color('#020b1a'), 0.78).getHexString()}`;
      scene.background = sCol;
      paintBackdropTexture(topC, midC, botC, 0.26);
      hemiLight.color.set('#bae6fd');
      hemiLight.groundColor.set('#0f274a');
      hemiLight.intensity = 0.98;
      sunKey.color.set('#d8efff');
      sunKey.intensity = 1.95;
      frontFill.intensity = 0.58;
      reefRim.color.set('#38bdf8');
      reefRim.intensity = 1.25;
      tankLedCenter.color.set('#38bdf8');
      tankLedCenter.intensity = 12;
      tankLedLeft.color.set('#6366f1');
      tankLedLeft.intensity = 9;
      tankLedRight.color.set('#22d3ee');
      tankLedRight.intensity = 9;
      hoodLedMat.color.set('#38bdf8');
      hoodBlueLedMat.color.set('#6366f1');
      hoodAccentLedMat.color.set('#a855f7');
      renderer.toneMappingExposure = 1.04;
    } else {
      const sCol = new THREE.Color(customTheme ? customTheme.sceneBg : '#020812');
      const wCol = new THREE.Color(customTheme ? customTheme.wallBg : '#071b33');
      if (customTheme) {
        sCol.lerp(darkBaseColor, 0.58);
        wCol.lerp(darkBaseColor, 0.55);
      }
      const topC = `#${wCol.clone().lerp(new THREE.Color('#1d4ed8'), 0.22).getHexString()}`;
      const midC = `#${wCol.clone().lerp(new THREE.Color('#040f20'), 0.5).getHexString()}`;
      const botC = `#02060d`;
      scene.background = sCol;
      paintBackdropTexture(topC, midC, botC, 0.16);
      hemiLight.color.set('#93c5fd');
      hemiLight.groundColor.set('#091322');
      hemiLight.intensity = 0.82;
      sunKey.color.set('#dbeafe');
      sunKey.intensity = 1.5;
      frontFill.intensity = 0.48;
      reefRim.color.set('#60a5fa');
      reefRim.intensity = 1.0;
      tankLedCenter.color.set('#60a5fa');
      tankLedCenter.intensity = 9;
      tankLedLeft.color.set('#6366f1');
      tankLedLeft.intensity = 7;
      tankLedRight.color.set('#fde68a');
      tankLedRight.intensity = 6;
      hoodLedMat.color.set('#60a5fa');
      hoodBlueLedMat.color.set('#3b82f6');
      hoodAccentLedMat.color.set('#f59e0b');
      renderer.toneMappingExposure = 1.0;
    }
  };

  // WebGL context loss recovery: rebuild env map & recompile materials so fish/decor never stay black.
  let contextRestoredCount = 0;
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextRestoredCount += 1;
    try {
      renderer.setPixelRatio(contextRestoredCount > 1 ? 1 : Math.min(getTargetDpr(), 1.25));
      renderer.setSize(width, height);
      rebuildEnvironment();
      applyLightMode(currentLightMode);
      const refreshTexture = (t: unknown) => {
        if (t && typeof t === 'object' && 'needsUpdate' in t) {
          (t as { needsUpdate: boolean }).needsUpdate = true;
        }
      };
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (!m) return;
          const anyM = m as unknown as Record<string, unknown>;
          [
            'map',
            'normalMap',
            'roughnessMap',
            'metalnessMap',
            'emissiveMap',
            'aoMap',
            'alphaMap',
          ].forEach((key) => refreshTexture(anyM[key]));
          m.needsUpdate = true;
        });
      });
      backdropTex.needsUpdate = true;
    } catch {
      // ignore restore races
    }
    lastTime = performance.now();
  });

  // Subtle soft angled volumetric light shafts descending from the water surface
  const rayPlanes: THREE.Mesh[] = [];
  const createSunShaftTex = () => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const v = ctx.createLinearGradient(0, 0, 0, 256);
    v.addColorStop(0, 'rgba(200, 245, 255, 0.85)');
    v.addColorStop(0.45, 'rgba(150, 230, 255, 0.25)');
    v.addColorStop(1, 'rgba(150, 230, 255, 0)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, 64, 256);
    ctx.globalCompositeOperation = 'destination-in';
    const h = ctx.createLinearGradient(0, 0, 64, 0);
    h.addColorStop(0, 'rgba(0,0,0,0)');
    h.addColorStop(0.5, 'rgba(0,0,0,1)');
    h.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = h;
    ctx.fillRect(0, 0, 64, 256);
    return new THREE.CanvasTexture(c);
  };
  const shaftTex = createSunShaftTex();
  const shaftCount = isMobileDevice ? 2 : 5;
  for (let i = 0; i < shaftCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: shaftTex,
      transparent: true,
      opacity: isMobileDevice ? 0.038 : 0.052,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(5.5 + (i % 2) * 2.5, BOUNDS.maxY + 2), mat);
    shaft.position.set(
      (i - (shaftCount - 1) / 2) * 9.5,
      BOUNDS.maxY * 0.56,
      -5.5 - (i % 2) * 3.0
    );
    shaft.rotation.z = -0.18;
    scene.add(shaft);
    rayPlanes.push(shaft);
  }

  // Subtle sparkling water dust motes inside the tank
  const MOTE_COUNT = isMobileDevice ? 10 : 60;
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  for (let i = 0; i < MOTE_COUNT; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * 42;
    motePositions[i * 3 + 1] = 0.8 + Math.random() * (BOUNDS.maxY - 1.2);
    motePositions[i * 3 + 2] = -9.5 + Math.random() * 17.5;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const motePoints = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      color: '#e0faff',
      size: 0.15,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scene.add(motePoints);

  // Keep reef rocks neatly inside the glass aquarium rear wall
  const rockTex = createReefRockTexture();
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockTex,
    roughness: 0.9,
    metalness: 0.04,
  });
  const bgRocks: [number, number, number, number, number][] = [
    [-19.8, 1.0, -9.8, 3.4, 0.78],
    [-13.8, 0.6, -10.2, 2.8, 0.6],
    [-7.2, 0.45, -10.4, 2.5, 0.55],
    [19.8, 1.0, -9.7, 3.6, 0.8],
    [13.6, 0.65, -10.1, 2.9, 0.6],
    [6.8, 0.45, -10.4, 2.6, 0.55],
    [0, 0.5, -10.5, 2.8, 0.58],
  ];
  const rockObstacles: { x: number; y: number; z: number; r: number }[] = [];
  for (const [bx, by, bz, br, sy] of bgRocks) {
    const rGeo = new THREE.IcosahedronGeometry(br, 2);
    const rp = rGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const px = rp.getX(i);
      const py = rp.getY(i);
      const pz = rp.getZ(i);
      const crag = 0.88 + Math.sin(px * 0.7 + bx) * 0.08 + Math.cos(pz * 0.8 + by) * 0.07;
      rp.setXYZ(i, px * crag * 1.15, Math.max(-0.35, py * sy * crag), pz * 0.52 * crag);
    }
    rGeo.computeVertexNormals();
    const rock = new THREE.Mesh(rGeo, rockMat);
    rock.position.set(bx, by, bz);
    scene.add(rock);
    rockObstacles.push({ x: bx, y: by + 0.5, z: bz + 0.4, r: br * 1.05 });
  }

  // Diverse natural reef corals spanning the tall rear tank glass (muted realistic tones)
  scene.add(createStaghornCoral(-19.2, 0.4, -9.0, '#c26a4a', '#d8b482', 1.55));
  scene.add(createStaghornCoral(-14.6, 0.3, -9.4, '#b55d74', '#d9b5be', 1.38));
  scene.add(createStaghornCoral(14.8, 0.35, -9.2, '#c98862', '#e0c7a0', 1.48));
  scene.add(createStaghornCoral(19.4, 0.4, -9.0, '#2a7c73', '#8cbab4', 1.58));
  scene.add(createPlateCoral(-10.5, 0.3, -9.6, '#9c3d52', '#cf93a0', 1.35));
  scene.add(createPlateCoral(10.4, 0.3, -9.5, '#2c6b8f', '#89b4cc', 1.38));
  scene.add(createBrainCoral(-17.2, 0.15, -7.4, '#b5853b', '#54391f', 1.35));
  scene.add(createBrainCoral(17.4, 0.15, -7.5, '#2d6a56', '#11332a', 1.35));
  const anemoneGroups = [
    createAnemoneCluster(-15.0, 0.15, -6.5, '#a13f68', '#d9b86c', 1.3),
    createAnemoneCluster(14.8, 0.15, -6.7, '#584c8f', '#7eb8c9', 1.3),
  ];
  anemoneGroups.forEach((ag) => scene.add(ag));

  // Instanced smooth reef pebbles enclosed inside the tall rectangular tank
  const PEBBLE_COUNT = isMobileDevice ? 12 : 58;
  const pebbleGeo = new THREE.DodecahedronGeometry(0.45, 1);
  const pebbleInst = new THREE.InstancedMesh(
    pebbleGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.04 }),
    PEBBLE_COUNT
  );
  const pebbleColors = ['#7c8b92', '#b29b7a', '#526872', '#a89173', '#6b7e76', '#c6b494'];
  const _pColor = new THREE.Color();
  for (let i = 0; i < PEBBLE_COUNT; i++) {
    const px = (Math.random() - 0.5) * 43;
    const pz = -10.8 + Math.random() * 19.6;
    const sx = 0.85 + Math.random() * 1.55;
    const sy = 0.32 + Math.random() * 0.42;
    const sz = 0.85 + Math.random() * 1.35;
    _v1.set(px, 0.06, pz);
    _euler.set((Math.random() - 0.5) * 0.15, Math.random() * Math.PI, (Math.random() - 0.5) * 0.15);
    _quat.setFromEuler(_euler);
    _v2.set(sx, sy, sz);
    _mat4.compose(_v1, _quat, _v2);
    pebbleInst.setMatrixAt(i, _mat4);
    _pColor.set(pebbleColors[i % pebbleColors.length]);
    pebbleInst.setColorAt(i, _pColor);
  }
  pebbleInst.instanceMatrix.needsUpdate = true;
  if (pebbleInst.instanceColor) pebbleInst.instanceColor.needsUpdate = true;
  pebbleInst.computeBoundingSphere();
  scene.add(pebbleInst);

  // Instanced seagrass/kelp tucked neatly inside the tank corners & back glass, taller for mobile fullscreen
  const KELP_COUNT = isMobileDevice ? 8 : 44;
  const kelpShape = new THREE.Shape();
  kelpShape.moveTo(-0.22, 0);
  kelpShape.quadraticCurveTo(-0.38, 2.5, -0.06, 5.2);
  kelpShape.quadraticCurveTo(0, 6.2, 0.08, 5.2);
  kelpShape.quadraticCurveTo(0.34, 2.5, 0.22, 0);
  kelpShape.closePath();
  const kelpGeo = new THREE.ShapeGeometry(kelpShape, 5);
  const kelpInst = new THREE.InstancedMesh(
    kelpGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.72, side: THREE.DoubleSide }),
    KELP_COUNT
  );
  const kelpPalette = ['#1d5646', '#286b54', '#174238', '#2f6e59', '#1f4f42'];
  const kelpMeta: { x: number; z: number; scale: number; phase: number; yaw: number }[] = [];
  for (let i = 0; i < KELP_COUNT; i++) {
    const side = i < KELP_COUNT * 0.35 ? -1 : i < KELP_COUNT * 0.7 ? 1 : 0;
    const x = side === 0 ? (Math.random() - 0.5) * 40 : side * (16.5 + Math.random() * 5.2);
    const z = -10.6 - Math.random() * 1.0 + (side !== 0 ? Math.random() * 5.2 : 0);
    const sc = 1.6 + Math.random() * 2.4;
    kelpMeta.push({ x, z, scale: sc, phase: Math.random() * Math.PI * 2, yaw: Math.random() * Math.PI });
    _pColor.set(kelpPalette[i % kelpPalette.length]);
    kelpInst.setColorAt(i, _pColor);
  }
  if (kelpInst.instanceColor) kelpInst.instanceColor.needsUpdate = true;
  kelpInst.frustumCulled = false;
  scene.add(kelpInst);

  // Crisp rising aquarium air bubbles across the tall panoramic tank
  const BUBBLE_COUNT = isMobileDevice ? 6 : 52;
  const bubbleInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.15, 6, 6),
    new THREE.MeshBasicMaterial({
      color: '#e0faff',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
    BUBBLE_COUNT
  );
  const bubbles = Array.from({ length: BUBBLE_COUNT }, () => ({
    x: (Math.random() - 0.5) * 43,
    y: Math.random() * (BOUNDS.maxY + 0.5),
    z: -10.0 + Math.random() * 18.2,
    r: 0.55 + Math.random() * 1.15,
    speed: 1.5 + Math.random() * 2.5,
    phase: Math.random() * Math.PI * 2,
  }));
  bubbleInst.frustumCulled = false;
  scene.add(bubbleInst);

  // Particle burst pool
  const burstParticles: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; maxLife: number }[] = [];
  const particleGeo = new THREE.SphereGeometry(0.13, 6, 6);
  const emitBurst3D = (pos: THREE.Vector3, colorHex: string, count = 8) => {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        particleGeo,
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 })
      );
      m.position.copy(pos);
      scene.add(m);
      burstParticles.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.1) * 4.5,
          (Math.random() - 0.5) * 3.5
        ),
        life: 0,
        maxLife: 0.4 + Math.random() * 0.35,
      });
    }
  };

  // Dynamic actor collections
  const decorMap = new Map<string, DecorInstance>();
  const decorHitMap = new Map<string, THREE.Mesh>();
  const decorHitGroup = new THREE.Group();
  scene.add(decorHitGroup);
  const fishMap = new Map<string, SimFish>();
  const eggsMap = new Map<string, EggActor>();
  const carcassMap = new Map<string, CarcassActor>();
  const pellets: FoodPellet[] = [];

  const fishHitGroup = new THREE.Group();
  const eggHitGroup = new THREE.Group();
  const carcassHitGroup = new THREE.Group();
  const pearlHitGroup = new THREE.Group();
  scene.add(fishHitGroup, eggHitGroup, carcassHitGroup, pearlHitGroup);

  const hitSphereGeo = new THREE.SphereGeometry(1, 8, 8);
  const decorHitGeo = new THREE.CylinderGeometry(4.6, 5.0, 9.6, 10);
  const invisibleMat = new THREE.MeshBasicMaterial({ visible: false });
  const pelletGeo = new THREE.SphereGeometry(0.2, 10, 10);

  // Floating clickable Golden Treasure Pearls (instant cash pickup inside the 3D tank!)
  interface PearlActor {
    id: string;
    group: THREE.Group;
    ring: THREE.Mesh;
    hitMesh: THREE.Mesh;
    baseY: number;
    baseX: number;
    phase: number;
    life: number;
  }
  const pearls: PearlActor[] = [];
  let pearlSpawnTimer = 6.0;
  const pearlCoreGeo = new THREE.SphereGeometry(0.92, 18, 16);
  const pearlRingGeo = new THREE.TorusGeometry(1.42, 0.08, 10, 28);
  const pearlCoreMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.95,
    metalness: 0.85,
    roughness: 0.14,
  });
  const pearlRingMat = new THREE.MeshBasicMaterial({
    color: '#fde047',
    transparent: true,
    opacity: 0.9,
  });
  const pearlGlowMat = new THREE.MeshBasicMaterial({
    color: '#fef9c3',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const pearlGlowGeo = new THREE.SphereGeometry(1.25, 14, 12);

  function spawnTreasurePearl() {
    if (pearls.length >= 3) return;
    const id = `pearl_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const group = new THREE.Group();
    const core = new THREE.Mesh(pearlCoreGeo, pearlCoreMat);
    const glow = new THREE.Mesh(pearlGlowGeo, pearlGlowMat);
    const ring = new THREE.Mesh(pearlRingGeo, pearlRingMat);
    group.add(glow, core, ring);

    const bx = (Math.random() - 0.5) * (BOUNDS.maxX * 1.5);
    const by = BOUNDS.minY + 4 + Math.random() * Math.max(12, BOUNDS.maxY - 12);
    const bz = -2.5 + Math.random() * 7.5;
    group.position.set(bx, by, bz);

    const hitMesh = new THREE.Mesh(hitSphereGeo, invisibleMat);
    hitMesh.scale.setScalar(2.4);
    hitMesh.position.copy(group.position);
    hitMesh.userData = { pearlId: id };
    pearlHitGroup.add(hitMesh);
    scene.add(group);
    pearls.push({
      id,
      group,
      ring,
      hitMesh,
      baseX: bx,
      baseY: by,
      phase: Math.random() * Math.PI * 2,
      life: 0,
    });
  }

  function removePearlAt(idx: number) {
    const p = pearls[idx];
    if (!p) return;
    scene.remove(p.group);
    pearlHitGroup.remove(p.hitMesh);
    pearls.splice(idx, 1);
  }

  const selectRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.06, 8, 32),
    new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.85 })
  );
  selectRing.rotation.x = Math.PI / 2;
  selectRing.visible = false;
  scene.add(selectRing);

  // Tap wave ripples (expanding ring on the water surface)
  interface RippleActor {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    life: number;
    maxLife: number;
    delay: number;
  }
  const ripples: RippleActor[] = [];
  const rippleGeo = new THREE.RingGeometry(0.8, 1.0, 48);
  function spawnRipple(x: number, y: number, delay = 0) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.position.set(x, y, 1.2);
    mesh.scale.setScalar(1.2);
    mesh.renderOrder = 6;
    scene.add(mesh);
    ripples.push({ mesh, mat, life: 0, maxLife: 0.95, delay });
  }

  const decorSelectRing = new THREE.Mesh(
    new THREE.RingGeometry(4.2, 4.9, 36),
    new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  decorSelectRing.rotation.x = -Math.PI / 2;
  decorSelectRing.position.y = 0.16;
  decorSelectRing.visible = false;
  scene.add(decorSelectRing);

  let decorEditMode = false;
  let feedModeActive = false;
  let ownerAggression = 0;
  let selectedDecorId: string | null = null;
  let draggingDecorId: string | null = null;
  const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _dragOffset = new THREE.Vector3();
  const _sepVec = new THREE.Vector3();
  const _alignVec = new THREE.Vector3();
  const _cohesionVec = new THREE.Vector3();
  const _avoidVec = new THREE.Vector3();
  const _prevHeading = new THREE.Vector3();
  const _desiredDir = new THREE.Vector3();

  let screenState: GameScreenState = initialScreenState;
  let selectedFishUid: string | null = null;
  let suspended = false;
  let elapsed = 0;
  let disposed = false;
  let frameId = 0;
  let lastTime = performance.now();
  let lastProjUpdate = 0;
  let cachedFishArray: SimFish[] = [];
  let cachedOwnedData: OwnedFish[] = [];
  const rebuildFishCaches = () => {
    cachedFishArray = Array.from(fishMap.values());
    cachedOwnedData = cachedFishArray.map((f) => f.data);
  };

  // Real-life wild predators patrol aggressively, chase, and occasionally hunt in packs.
  const isWildPredatorSpecies = (sp: ReturnType<typeof getSpeciesById>) =>
    sp.isShark ||
    /piranha|swordfish|marlin|sailfish|lionfish|moray|eel|orca|megalodon|kraken|leviathan|viper/i.test(
      sp.id
    );

  // Shared sweeping corner-to-corner waypoints so same-species schools travel across the FULL aquarium!
  const speciesSchoolWaypoints = new Map<string, { target: THREE.Vector3; timer: number }>();

  const pickFullSweepPoint = (fromX: number, fromY: number, out: THREE.Vector3) => {
    const padX = 1.6;
    const padY = 1.8;
    const padZ = 1.2;
    const minX = BOUNDS.minX + padX;
    const maxX = BOUNDS.maxX - padX;
    const minY = BOUNDS.minY + padY;
    const maxY = BOUNDS.maxY - padY;
    const minZ = BOUNDS.minZ + padZ;
    const maxZ = BOUNDS.maxZ - padZ;
    const spanX = maxX - minX;
    const spanY = maxY - minY;

    // 84% of the time sweep deliberately to the far left OR far right outer strip (never hugging the center!)
    const goRight = fromX < 0 ? Math.random() < 0.86 : Math.random() < 0.14;
    const tx =
      Math.random() < 0.84
        ? goRight
          ? maxX - Math.random() * (spanX * 0.28)
          : minX + Math.random() * (spanX * 0.28)
        : minX + Math.random() * spanX;

    // Full vertical exploration across bottom decor zone, mid water, and upper sunlit layer!
    const band = Math.random();
    let ty: number;
    if (band < 0.34) {
      ty = minY + Math.random() * (spanY * 0.32);
    } else if (band < 0.68) {
      ty = minY + spanY * (0.64 + Math.random() * 0.36);
    } else {
      ty = fromY < (minY + maxY) * 0.5 ? minY + spanY * (0.5 + Math.random() * 0.45) : minY + spanY * (Math.random() * 0.45);
    }
    const tz = minZ + Math.random() * (maxZ - minZ);
    out.set(
      THREE.MathUtils.clamp(tx, minX, maxX),
      THREE.MathUtils.clamp(ty, minY, maxY),
      THREE.MathUtils.clamp(tz, minZ, maxZ)
    );
  };

  const getSpeciesSchoolTarget = (sim: SimFish, dt: number): THREE.Vector3 => {
    let entry = speciesSchoolWaypoints.get(sim.data.speciesId);
    if (!entry) {
      entry = { target: new THREE.Vector3(), timer: 0 };
      pickFullSweepPoint(sim.pos.x, sim.pos.y, entry.target);
      entry.timer = 7.5 + Math.random() * 4.5;
      speciesSchoolWaypoints.set(sim.data.speciesId, entry);
    }
    entry.timer -= dt;
    if (entry.timer <= 0 || sim.pos.distanceTo(entry.target) < 4.5) {
      pickFullSweepPoint(sim.pos.x, sim.pos.y, entry.target);
      entry.timer = 7.5 + Math.random() * 4.5;
    }
    return entry.target;
  };

  const pickTarget = (sim: SimFish) => {
    const p = sim.personality;
    if (p === 'guardian') {
      // Territorial fish patrol around their chosen home zone!
      const rx = 8.5 + Math.random() * 4.5;
      const ry = 6.5 + Math.random() * 4.0;
      const rz = 4.5 + Math.random() * 3.0;
      sim.target.set(
        THREE.MathUtils.clamp(sim.homePos.x + (Math.random() - 0.5) * 2 * rx, BOUNDS.minX + 1.8, BOUNDS.maxX - 1.8),
        THREE.MathUtils.clamp(sim.homePos.y + (Math.random() - 0.5) * 2 * ry, BOUNDS.minY + 1.8, BOUNDS.maxY - 1.8),
        THREE.MathUtils.clamp(sim.homePos.z + (Math.random() - 0.5) * 2 * rz, BOUNDS.minZ + 1.4, BOUNDS.maxZ - 1.4)
      );
      sim.wanderTimer = 5.0 + Math.random() * 4.2;
      return;
    }
    if (p === 'shy') {
      // Shy species hug calmer edges & lower reef areas
      pickFullSweepPoint(sim.pos.x, sim.pos.y, sim.target);
      sim.target.y = THREE.MathUtils.clamp(
        BOUNDS.minY + 2.0 + Math.random() * ((BOUNDS.maxY - BOUNDS.minY) * 0.42),
        BOUNDS.minY + 1.8,
        BOUNDS.maxY - 1.8
      );
      sim.wanderTimer = 6.2 + Math.random() * 5.0;
      return;
    }
    if (p === 'playful') {
      // Playful species make joyful sweeping arcs including upper water breaches!
      pickFullSweepPoint(sim.pos.x, sim.pos.y, sim.target);
      if (Math.random() < 0.52) {
        sim.target.y = BOUNDS.minY + (BOUNDS.maxY - BOUNDS.minY) * (0.68 + Math.random() * 0.28);
      }
      sim.wanderTimer = 4.2 + Math.random() * 3.6;
      return;
    }
    pickFullSweepPoint(sim.pos.x, sim.pos.y, sim.target);
    sim.wanderTimer = p === 'hunter' ? 4.4 + Math.random() * 3.6 : p === 'lazy' ? 7.8 + Math.random() * 5.2 : 5.5 + Math.random() * 4.8;
  };

  function createTagEl(): HTMLDivElement {
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.transform = 'translate(-50%, -100%)';
    el.style.pointerEvents = 'none';
    el.style.fontFamily = 'Outfit, sans-serif';
    el.style.fontSize = '11px';
    el.style.fontWeight = '800';
    el.style.textShadow = '0 1px 4px rgba(0,0,0,0.9)';
    el.style.whiteSpace = 'nowrap';
    el.style.display = 'none';
    overlayLayer.appendChild(el);
    return el;
  }

  function createEggLabel(egg: TankEgg): HTMLButtonElement {
    const sp = getSpeciesById(egg.speciesId);
    const r = RARITIES[sp.rarity];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.position = 'absolute';
    btn.style.transform = 'translate(-50%, 10px)';
    btn.style.pointerEvents = 'auto';
    btn.style.cursor = 'pointer';
    btn.style.padding = '3px 9px';
    btn.style.borderRadius = '999px';
    btn.style.fontFamily = '"JetBrains Mono", monospace';
    btn.style.fontSize = '11px';
    btn.style.fontWeight = '800';
    btn.style.color = '#fefce8';
    btn.style.backgroundColor = 'rgba(6, 24, 38, 0.94)';
    btn.style.border = `2px solid ${r.color}`;
    btn.style.boxShadow = `0 0 12px ${r.color}88`;
    btn.style.whiteSpace = 'nowrap';
    btn.textContent = `🥚 ${formatCoins(egg.value)}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onEggClick(egg.uid);
    });
    overlayLayer.appendChild(btn);
    return btn;
  }

  function createCarcassLabel(c: TankCarcass): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.position = 'absolute';
    btn.style.transform = 'translate(-50%, 10px)';
    btn.style.pointerEvents = 'auto';
    btn.style.cursor = 'pointer';
    btn.style.padding = '3px 9px';
    btn.style.borderRadius = '999px';
    btn.style.fontFamily = 'Outfit, sans-serif';
    btn.style.fontSize = '11px';
    btn.style.fontWeight = '700';
    btn.style.color = '#fecaca';
    btn.style.backgroundColor = 'rgba(69, 10, 10, 0.94)';
    btn.style.border = '1.5px solid #ef4444';
    btn.style.whiteSpace = 'nowrap';
    btn.textContent =
      c.cause === 'shark'
        ? '🗑 Yenmiş · Çöpe At'
        : c.cause === 'fight'
        ? '🗑 Kavgada · Çöpe At'
        : '🗑 Ölü · Çöpe At';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onCarcassClick(c.uid);
    });
    overlayLayer.appendChild(btn);
    return btn;
  }

  let lastActiveDecorIds: string[] = initialDecorIds;
  let lastDecorTransforms: Record<string, DecorTransform> | undefined = initialDecorTransforms;

  function syncDecorations(activeIds: string[], transforms?: Record<string, DecorTransform>) {
    lastActiveDecorIds = activeIds;
    lastDecorTransforms = transforms;
    const wanted = new Set(activeIds);
    for (const [id, inst] of decorMap.entries()) {
      if (!wanted.has(id)) {
        scene.remove(inst.group);
        decorMap.delete(id);
        const hm = decorHitMap.get(id);
        if (hm) {
          decorHitGroup.remove(hm);
          decorHitMap.delete(id);
        }
        if (selectedDecorId === id) selectedDecorId = null;
      }
    }
    for (const id of activeIds) {
      const def = getDecorById(id);
      const tf = transforms?.[id];
      const targetX = THREE.MathUtils.clamp(tf?.x ?? def.defaultX, BOUNDS.minX + 2.8, BOUNDS.maxX - 2.8);
      const targetZ = THREE.MathUtils.clamp(tf?.z ?? def.defaultZ, -9.8, 7.8);
      const targetRotY = tf?.rotY ?? 0;

      let inst = decorMap.get(id);
      if (!inst) {
        inst = buildDecorInstance(def);
        scene.add(inst.group);
        decorMap.set(id, inst);
        const hm = new THREE.Mesh(decorHitGeo, invisibleMat);
        hm.userData = { decorId: id };
        decorHitGroup.add(hm);
        decorHitMap.set(id, hm);
      }
      inst.group.position.set(targetX, 0.02, targetZ);
      inst.group.rotation.y = targetRotY;
      const hm = decorHitMap.get(id);
      if (hm) {
        hm.position.set(targetX, 4.6, targetZ);
      }
    }
    updateDecorRing();
  }

  function updateDecorRing() {
    if (decorEditMode && selectedDecorId) {
      const inst = decorMap.get(selectedDecorId);
      if (inst) {
        decorSelectRing.visible = true;
        decorSelectRing.position.set(inst.group.position.x, 0.16, inst.group.position.z);
        return;
      }
    }
    decorSelectRing.visible = false;
  }

  function applyEnemyHighlightToRig(rig: FishRigInstance) {
    rig.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const sm = m as THREE.MeshStandardMaterial;
        if (!sm || !sm.isMeshStandardMaterial) return;
        const ud = sm.userData as Record<string, unknown>;
        if (enemyHighlight) {
          if (ud.__ehOrig === undefined) {
            ud.__ehOrig = {
              color: sm.color.getHex(),
              emissive: sm.emissive.getHex(),
              emissiveIntensity: sm.emissiveIntensity,
            };
          }
          const orig = ud.__ehOrig as { color: number; emissive: number; emissiveIntensity: number };
          const tinted = new THREE.Color(orig.color).lerp(new THREE.Color('#ff5a5a'), 0.45);
          sm.color.copy(tinted);
          sm.emissive.set('#ff2f2f');
          sm.emissiveIntensity = Math.max(0.38, orig.emissiveIntensity);
          sm.needsUpdate = true;
        } else if (ud.__ehOrig !== undefined) {
          const orig = ud.__ehOrig as { color: number; emissive: number; emissiveIntensity: number };
          sm.color.setHex(orig.color);
          sm.emissive.setHex(orig.emissive);
          sm.emissiveIntensity = orig.emissiveIntensity;
          sm.needsUpdate = true;
          delete ud.__ehOrig;
        }
      });
    });
  }

  function syncFish(list: OwnedFish[]) {
    const incoming = new Set(list.map((f) => f.uid));
    for (const [uid, sim] of fishMap.entries()) {
      if (!incoming.has(uid)) {
        scene.remove(sim.group);
        fishHitGroup.remove(sim.hitMesh);
        sim.tagEl.remove();
        fishMap.delete(uid);
        if (selectedFishUid === uid) selectedFishUid = null;
      }
    }

    const total = Math.max(1, list.length);
    list.forEach((data, idx) => {
      const existing = fishMap.get(data.uid);
      if (existing) {
        existing.data = data;
        return;
      }

      const sp = getSpeciesById(data.speciesId);
      const group = new THREE.Group();
      const spreadX = (BOUNDS.minX + 2.5) + (idx / Math.max(1, total - 1)) * (BOUNDS.maxX - BOUNDS.minX - 5.0);
      const spreadY = BOUNDS.minY + 2.0 + Math.random() * (BOUNDS.maxY - BOUNDS.minY - 4.0);
      const spreadZ = BOUNDS.minZ + 1.6 + Math.random() * (BOUNDS.maxZ - BOUNDS.minZ - 3.2);
      const pos = new THREE.Vector3(spreadX, spreadY, spreadZ);
      group.position.copy(pos);

      const hitMesh = new THREE.Mesh(hitSphereGeo, invisibleMat);
      hitMesh.scale.setScalar(Math.max(1.4, sp.scale * 1.15 * data.growth));
      hitMesh.userData = { fishUid: data.uid };
      fishHitGroup.add(hitMesh);

      const personality = getFishPersonality(sp);
      const isBottomDweller =
        sp.id === 'manta_ray' || sp.id === 'spotted_eagle_ray' || sp.id === 'golden_seahorse';
      const isUpperCruiser = personality === 'hunter' || personality === 'playful';
      const preferredDepthNorm = isBottomDweller
        ? 0.14 + Math.random() * 0.36
        : personality === 'shy'
        ? 0.12 + Math.random() * 0.38
        : isUpperCruiser
        ? 0.34 + Math.random() * 0.58
        : 0.18 + Math.random() * 0.7;
      const initDirX = idx % 2 === 0 ? 1 : -1;
      const homePos = new THREE.Vector3(
        (idx % 2 === 0 ? -1 : 1) * (6 + Math.random() * (BOUNDS.maxX - 9)),
        BOUNDS.minY + 4 + Math.random() * (BOUNDS.maxY - BOUNDS.minY - 8),
        BOUNDS.minZ + 2 + Math.random() * (BOUNDS.maxZ - BOUNDS.minZ - 4)
      );

      const sim: SimFish = {
        data,
        group,
        hitMesh,
        rig: null,
        rigBaseScale: 1,
        currentGrowth: data.growth,
        pos,
        vel: new THREE.Vector3(initDirX * sp.swimSpeed * 0.55, 0, 0),
        headingDir: new THREE.Vector3(initDirX, 0, 0),
        target: new THREE.Vector3(),
        wanderTimer: 2 + Math.random() * 3,
        attackCooldown: 2.0 + Math.random() * 2.0,
        attackAnimTimer: 0,
        eatAnimTimer: 0,
        restTimer: 0,
        restCooldown: personality === 'lazy' ? 6 + Math.random() * 6 : 12 + Math.random() * 14,
        socialMode: 'wander',
        animState: 'swim',
        socialTimer: 1.5 + Math.random() * 3.5,
        partnerUid: null,
        squadId: Math.floor(idx / 3) % 6,
        sparBurstCooldown: 0,
        bumpCooldown: 0,
        fightHitCooldown: 1.5 + Math.random() * 2.0,
        heartCooldown: 2.0 + Math.random() * 3.0,
        scatterTimer: 0,
        scatterFrom: new THREE.Vector3(),
        bankAngle: 0,
        smoothedTurnRate: 0,
        curiosity:
          personality === 'playful'
            ? 0.8 + Math.random() * 0.2
            : personality === 'shy'
            ? 0.18 + Math.random() * 0.28
            : 0.4 + Math.random() * 0.5,
        boldness:
          personality === 'hunter'
            ? 0.85 + Math.random() * 0.15
            : personality === 'guardian'
            ? 0.72 + Math.random() * 0.2
            : personality === 'shy'
            ? 0.08 + Math.random() * 0.2
            : 0.35 + Math.random() * 0.45,
        schooling:
          personality === 'social'
            ? 0.82 + Math.random() * 0.18
            : personality === 'hunter'
            ? 0.15 + Math.random() * 0.16
            : personality === 'guardian'
            ? 0.12 + Math.random() * 0.16
            : 0.45 + Math.random() * 0.35,
        agility:
          personality === 'playful' || personality === 'hunter'
            ? 1.15 + Math.random() * 0.25
            : personality === 'lazy'
            ? 0.62 + Math.random() * 0.2
            : 0.88 + Math.random() * 0.3,
        preferredDepthNorm,
        baseSpeedScale:
          personality === 'hunter'
            ? 0.42 + Math.random() * 0.08
            : personality === 'playful'
            ? 0.39 + Math.random() * 0.08
            : personality === 'lazy'
            ? 0.28 + Math.random() * 0.06
            : 0.34 + Math.random() * 0.08,
        burstTimer: 0,
        burstCooldown: 7 + Math.random() * 14,
        personality,
        homePos,
        lastProgressPos: pos.clone(),
        stuckTimer: 0,
        tagEl: createTagEl(),
        lastTagHtml: '',
        lastTagVisible: false,
      };
      pickTarget(sim);
      scene.add(group);
      fishMap.set(data.uid, sim);

      loadFishTemplate(sp.modelFile)
        .then((tpl) => {
          if (disposed || !fishMap.has(data.uid)) return;
          const worldLen = sp.scale * 4.4;
          const rig = buildFishRig(tpl, sp, worldLen, !isSoftwareGl && !isMobileDevice);
          rig.root.scale.setScalar(data.growth);
          sim.rig = rig;
          sim.rigBaseScale = 1;
          sim.currentGrowth = data.growth;
          sim.group.add(rig.root);
          if (enemyHighlight) applyEnemyHighlightToRig(rig);
        })
        .catch(() => {});
    });
    rebuildFishCaches();
  }

  function syncEggs(list: TankEgg[]) {
    const active = list.filter((e) => !e.collected);
    const activeIds = new Set(active.map((e) => e.uid));
    for (const [uid, actor] of eggsMap.entries()) {
      if (!activeIds.has(uid)) {
        scene.remove(actor.group);
        eggHitGroup.remove(actor.hitMesh);
        actor.labelEl.remove();
        eggsMap.delete(uid);
      }
    }
    for (const egg of active) {
      if (eggsMap.has(egg.uid)) continue;
      const sp = getSpeciesById(egg.speciesId);
      const r = RARITIES[sp.rarity];
      const group = new THREE.Group();
      const ex = (egg.x - 0.5) * (BOUNDS.maxX * 1.78);
      const ey = 3.8 + (1 - egg.y) * Math.max(10, BOUNDS.maxY - 8.5);
      const ez = 1.0 + egg.z * 5.0;
      group.position.set(ex, ey, ez);

      const shellMat = new THREE.MeshPhysicalMaterial({
        color: '#f0fcff',
        transparent: true,
        opacity: 0.8,
        roughness: 0.06,
        clearcoat: 1.0,
        emissive: r.color,
        emissiveIntensity: 0.55,
        depthWrite: false,
      });
      const yolkMat = new THREE.MeshStandardMaterial({
        color: sp.primaryColor,
        emissive: r.color,
        emissiveIntensity: 1.35,
        roughness: 0.22,
      });

      // Main vivid egg + 3 satellite eggs forming a clearly visible floating egg cluster in the water!
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.95, 18, 16), shellMat);
      shell.scale.set(0.9, 1.14, 0.9);
      group.add(shell);

      const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 12), yolkMat);
      group.add(yolk);

      const offsets = [
        [0.72, -0.45, 0.35, 0.44],
        [-0.68, -0.35, 0.42, 0.38],
        [0.15, 0.78, -0.32, 0.36],
      ];
      for (const [ox, oy, oz, rad] of offsets) {
        const sub = new THREE.Mesh(new THREE.SphereGeometry(rad, 12, 10), shellMat);
        sub.position.set(ox, oy, oz);
        sub.scale.set(0.92, 1.12, 0.92);
        const subYolk = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.48, 8, 8), yolkMat);
        subYolk.position.set(ox, oy, oz);
        group.add(sub, subYolk);
      }

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.48, 0.09, 10, 32),
        new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: 0.95 })
      );
      group.add(ring);

      const hitMesh = new THREE.Mesh(hitSphereGeo, invisibleMat);
      hitMesh.scale.setScalar(2.0);
      hitMesh.position.copy(group.position);
      hitMesh.userData = { eggUid: egg.uid };
      eggHitGroup.add(hitMesh);

      scene.add(group);
      eggsMap.set(egg.uid, {
        data: egg,
        group,
        ring,
        hitMesh,
        baseY: ey,
        phase: Math.random() * Math.PI * 2,
        labelEl: createEggLabel(egg),
      });
    }
  }

  function syncCarcasses(list: TankCarcass[]) {
    const activeIds = new Set(list.map((c) => c.uid));
    for (const [uid, actor] of carcassMap.entries()) {
      if (!activeIds.has(uid)) {
        emitBurst3D(actor.group.position, '#fca5a5', 8);
        scene.remove(actor.group);
        carcassHitGroup.remove(actor.hitMesh);
        actor.labelEl.remove();
        carcassMap.delete(uid);
      }
    }

    for (const c of list) {
      if (carcassMap.has(c.uid)) continue;
      const sp = getSpeciesById(c.speciesId);
      const group = new THREE.Group();
      const cx = (c.x - 0.5) * 32;
      const cy = 0.85 + c.y * 4.2;
      group.position.set(cx, cy, 0.9);
      group.rotation.set(0.15, Math.PI * 0.45, Math.PI * 0.95); // flipped lifelessly sideways/upside-down

      const hitMesh = new THREE.Mesh(hitSphereGeo, invisibleMat);
      hitMesh.scale.setScalar(Math.max(1.25, sp.scale * 0.9 * c.growth));
      hitMesh.position.copy(group.position);
      hitMesh.userData = { carcassUid: c.uid };
      carcassHitGroup.add(hitMesh);

      scene.add(group);
      const actor: CarcassActor = {
        data: c,
        group,
        hitMesh,
        baseY: cy,
        phase: Math.random() * Math.PI * 2,
        labelEl: createCarcassLabel(c),
      };
      carcassMap.set(c.uid, actor);

      loadFishTemplate(sp.modelFile)
        .then((tpl) => {
          if (disposed || !carcassMap.has(c.uid)) return;
          const rig = buildFishRig(tpl, sp, sp.scale * 1.65 * c.growth, false);
          styleRigAsCarcass(rig, c.cause);
          group.add(rig.root);
        })
        .catch(() => {});
    }
  }

  function dropFood(foodId: string, x: number, y: number, z: number) {
    const food = getFoodById(foodId);
    const mat = new THREE.MeshStandardMaterial({
      color: food.color,
      emissive: food.emissiveColor ?? food.color,
      emissiveIntensity: food.emissiveColor ? 0.85 : 0.2,
      roughness: 0.4,
    });
    const count = 4;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(pelletGeo, mat);
      const pos = new THREE.Vector3(
        x + (Math.random() - 0.5) * 2.2,
        Math.min(BOUNDS.maxY - 0.5, y + Math.random() * 0.8),
        z + (Math.random() - 0.5) * 1.6
      );
      m.position.copy(pos);
      scene.add(m);
      pellets.push({
        foodId: food.id,
        mesh: m,
        pos,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, -1.35 - Math.random() * 0.5, 0),
        life: 0,
      });
    }
  }

  // Click / Tap Picking
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  let activePointerId: number | null = null;
  let pointerMoved = false;
  const TAP_MOVE_LIMIT = 9;

  const onPointerDown = (e: PointerEvent) => {
    if (activePointerId === null) {
      activePointerId = e.pointerId;
      downX = e.clientX;
      downY = e.clientY;
      pointerMoved = e.pointerType === 'mouse' && e.button !== 0;
    } else if (activePointerId !== e.pointerId) {
      // Second finger: pinch / multi-touch is never a point tap.
      pointerMoved = true;
    }

    if (screenState === 'playing' && decorEditMode) {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const dHits = raycaster.intersectObjects(decorHitGroup.children, false);
      if (dHits.length > 0) {
        const did = dHits[0].object.userData.decorId as string;
        const inst = decorMap.get(did);
        if (did && inst) {
          draggingDecorId = did;
          selectedDecorId = did;
          callbacks.onDecorSelect?.(did);
          updateDecorRing();
          controls.enabled = false;
          if (raycaster.ray.intersectPlane(_floorPlane, _hitPoint)) {
            _dragOffset.copy(inst.group.position).sub(_hitPoint);
          } else {
            _dragOffset.set(0, 0, 0);
          }
          renderer.domElement.setPointerCapture?.(e.pointerId);
        }
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (
      e.pointerId === activePointerId &&
      Math.hypot(e.clientX - downX, e.clientY - downY) > TAP_MOVE_LIMIT
    ) {
      pointerMoved = true;
    }
    if (!draggingDecorId) return;
    const inst = decorMap.get(draggingDecorId);
    if (!inst) return;
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    if (raycaster.ray.intersectPlane(_floorPlane, _hitPoint)) {
      const nx = THREE.MathUtils.clamp(_hitPoint.x + _dragOffset.x, BOUNDS.minX + 2.8, BOUNDS.maxX - 2.8);
      const nz = THREE.MathUtils.clamp(_hitPoint.z + _dragOffset.z, -9.8, 7.8);
      inst.group.position.set(nx, 0.02, nz);
      const hm = decorHitMap.get(draggingDecorId);
      if (hm) hm.position.set(nx, 2.5, nz);
      updateDecorRing();
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    const isCancel = e.type === 'pointercancel';
    const isActive = activePointerId === e.pointerId;
    const movedTooFar =
      pointerMoved || Math.hypot(e.clientX - downX, e.clientY - downY) > TAP_MOVE_LIMIT;
    if (isActive) activePointerId = null;

    if (draggingDecorId) {
      const did = draggingDecorId;
      const inst = decorMap.get(did);
      draggingDecorId = null;
      controls.enabled = true;
      renderer.domElement.releasePointerCapture?.(e.pointerId);
      if (inst) {
        callbacks.onDecorMove?.(did, Number(inst.group.position.x.toFixed(2)), Number(inst.group.position.z.toFixed(2)), inst.group.rotation.y);
      }
      return;
    }

    // Dragging the camera (scroll/pan), pinch or a cancelled pointer is never a tap.
    if (isCancel || !isActive || movedTooFar) return;
    if (screenState !== 'playing') return;

    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    if (decorEditMode) {
      const dHits = raycaster.intersectObjects(decorHitGroup.children, false);
      if (dHits.length > 0) {
        const did = dHits[0].object.userData.decorId as string;
        selectedDecorId = did;
        callbacks.onDecorSelect?.(did);
        updateDecorRing();
      }
      return;
    }

    // 1. Half-eaten carcasses (trash discard) — disabled in view-only visitor mode
    if (!visitorMode) {
      const cHits = raycaster.intersectObjects(carcassHitGroup.children, false);
      if (cHits.length > 0) {
        const uid = cHits[0].object.userData.carcassUid as string;
        if (uid) {
          callbacks.onCarcassClick(uid);
          return;
        }
      }

      // 2. Floating eggs
      const eggHits = raycaster.intersectObjects(eggHitGroup.children, false);
      if (eggHits.length > 0) {
        const uid = eggHits[0].object.userData.eggUid as string;
        if (uid) {
          emitBurst3D(eggHits[0].object.position, '#fde047', 10);
          callbacks.onEggClick(uid);
          return;
        }
      }

      // 2b. Floating Golden Treasure Pearls (instant cash bonus!)
      const pHits = raycaster.intersectObjects(pearlHitGroup.children, false);
      if (pHits.length > 0) {
        const pid = pHits[0].object.userData.pearlId as string;
        const idx = pearls.findIndex((p) => p.id === pid);
        if (idx >= 0) {
          emitBurst3D(pearls[idx].group.position, '#fde047', 14);
          removePearlAt(idx);
          callbacks.onPearlClick?.();
          return;
        }
      }
    }

    // 3. Fish selection (ALWAYS allowed in visitor mode so players can inspect fish value!)
    if (!feedModeActive || visitorMode) {
      const fishHits = raycaster.intersectObjects(fishHitGroup.children, false);
      if (fishHits.length > 0) {
        const uid = fishHits[0].object.userData.fishUid as string;
        if (uid) {
          callbacks.onFishClick(uid);
          return;
        }
      }
    }

    // 4. Empty-water point tap: feed drop (no wave) OR wave ripple + fish scatter
    if (raycaster.ray.intersectPlane(_rayPlane, _hitPoint)) {
      const tx = THREE.MathUtils.clamp(_hitPoint.x, BOUNDS.minX + 1.5, BOUNDS.maxX - 1.5);
      const wy = _hitPoint.y + 1.5;
      const ty = THREE.MathUtils.clamp(wy, 4, BOUNDS.maxY - 0.3);
      // Feed mode: tapping water only drops food. Never create a wave while feeding.
      if (!visitorMode && feedModeActive) {
        const usedFoodId = callbacks.onWaterTapFeed(tx, ty, 0);
        if (usedFoodId) dropFood(usedFoodId, tx, ty, 0);
        return;
      }
      // Clean single point tap on empty water: expanding ripple wave + scatter nearby fish.
      spawnRipple(tx, wy, 0);
      spawnRipple(tx, wy, 0.12);
      const scatterR = 30;
      for (let i = 0; i < cachedFishArray.length; i++) {
        const sim = cachedFishArray[i];
        const dx = sim.pos.x - tx;
        const dy = sim.pos.y - wy;
        if (dx * dx + dy * dy <= scatterR * scatterR) {
          sim.scatterTimer = Math.max(sim.scatterTimer, 1.5 + Math.random() * 0.7);
          sim.scatterFrom.set(tx, wy, sim.pos.z);
          sim.socialMode = 'flee';
          sim.partnerUid = null;
          sim.socialTimer = 0;
          sim.restTimer = 0;
        }
      }
    }
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerUp);

  const onResize = () => {
    width = Math.max(320, container.clientWidth || window.innerWidth);
    height = Math.max(240, container.clientHeight || window.innerHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    defaultZ = computeFitDistance(width, height);
    controls.maxDistance = Math.max(defaultZ * 2.2, 220);
    if (camera.position.z > controls.maxDistance) {
      camera.position.z = defaultZ;
    }
    renderer.setSize(width, height);
  };
  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(container);

  function clampPan() {
    // Allow FREE panning in every direction — including all the way down to bottom decor & past edges!
    const panLimitX = BOUNDS.maxX * 1.65 + 22;
    const minPanY = -4.0;
    const maxPanY = BOUNDS.maxY + 14.0;
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -panLimitX, panLimitX);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, minPanY, maxPanY);
    controls.target.z = 0;
    camera.position.x = controls.target.x;
    camera.position.y = controls.target.y;
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, controls.minDistance, Math.min(camera.far * 0.65, controls.maxDistance));
  }

  function updateProjections() {
    for (const actor of eggsMap.values()) {
      _proj.copy(actor.group.position).project(camera);
      if (_proj.z > 1 || _proj.z < -1) {
        actor.labelEl.style.display = 'none';
      } else {
        actor.labelEl.style.display = screenState === 'playing' ? 'block' : 'none';
        actor.labelEl.style.left = `${(_proj.x * 0.5 + 0.5) * width}px`;
        actor.labelEl.style.top = `${(-_proj.y * 0.5 + 0.5) * height + 14}px`;
      }
    }

    for (const actor of carcassMap.values()) {
      _proj.copy(actor.group.position).project(camera);
      if (_proj.z > 1 || _proj.z < -1) {
        actor.labelEl.style.display = 'none';
      } else {
        actor.labelEl.style.display = screenState === 'playing' ? 'block' : 'none';
        actor.labelEl.style.left = `${(_proj.x * 0.5 + 0.5) * width}px`;
        actor.labelEl.style.top = `${(-_proj.y * 0.5 + 0.5) * height + 12}px`;
      }
    }

    for (let i = 0; i < cachedFishArray.length; i++) {
      const sim = cachedFishArray[i];
      const sp = getSpeciesById(sim.data.speciesId);
      const isHungry = sim.data.hunger < 50;
      const isStarving = sim.data.hunger < 22;
      const isInjured = sim.data.hp < sp.maxHp;

      if (screenState !== 'playing' || (!isHungry && !isInjured)) {
        if (sim.lastTagVisible) {
          sim.tagEl.style.display = 'none';
          sim.lastTagVisible = false;
        }
        continue;
      }
      _proj.copy(sim.pos);
      _proj.y += Math.max(1.3, sp.scale * 1.1 * sim.data.growth);
      _proj.project(camera);
      if (_proj.z > 1 || _proj.z < -1) {
        if (sim.lastTagVisible) {
          sim.tagEl.style.display = 'none';
          sim.lastTagVisible = false;
        }
      } else {
        if (!sim.lastTagVisible) {
          sim.tagEl.style.display = 'block';
          sim.lastTagVisible = true;
        }
        sim.tagEl.style.left = `${(_proj.x * 0.5 + 0.5) * width}px`;
        sim.tagEl.style.top = `${(-_proj.y * 0.5 + 0.5) * height}px`;
        let html = '';
        if (isStarving) html += `<span style="color:#f87171">ÇOK AÇ!</span>`;
        else if (isHungry) html += `<span style="color:#fbbf24">AÇ %${Math.round(sim.data.hunger)}</span>`;
        if (isInjured) html += `${html ? ' ' : ''}<span style="color:#f87171">♥ ${Math.round(sim.data.hp)}</span>`;
        if (html !== sim.lastTagHtml) {
          sim.tagEl.innerHTML = html;
          sim.lastTagHtml = html;
        }
      }
    }
  }

  function update(dt: number) {
    elapsed += dt;

    causticsTex.offset.set(elapsed * 0.032, Math.sin(elapsed * 0.16) * 0.035);
    causticsTex2.offset.set(-elapsed * 0.022, Math.cos(elapsed * 0.14) * 0.03);
    waterSurfaceTex.offset.set(elapsed * 0.045, Math.sin(elapsed * 0.25) * 0.04);
    // Smooth lightweight surface shimmer inside the rectangular glass hood
    if (waterTopMesh) {
      waterTopMesh.position.y = waterTopBaseY + Math.sin(elapsed * 1.15) * 0.07;
    }
    motePoints.position.y = Math.sin(elapsed * 0.28) * 0.35;
    motePoints.position.x = Math.cos(elapsed * 0.19) * 0.55;
    // Gentle calm ambient pulse matching flat studio lighting (no blinding flash!)
    tankLedCenter.intensity =
      (currentLightMode === 'night' ? 12 : currentLightMode === 'reef' ? 18 : 14) +
      Math.sin(elapsed * 1.4) * 1.5;

    for (let i = 0; i < anemoneGroups.length; i++) {
      anemoneGroups[i].rotation.z = Math.sin(elapsed * 1.2 + i * 2.1) * 0.06;
    }

    for (let i = 0; i < rayPlanes.length; i++) {
      rayPlanes[i].rotation.z = -0.18 + Math.sin(elapsed * 0.32 + i) * 0.045;
    }

    for (let i = 0; i < KELP_COUNT; i++) {
      const k = kelpMeta[i];
      const sway = Math.sin(elapsed * 1.3 + k.phase) * 0.16;
      _v1.set(k.x, 0, k.z);
      _euler.set(sway * 0.35, k.yaw, sway);
      _quat.setFromEuler(_euler);
      _v2.setScalar(k.scale);
      _mat4.compose(_v1, _quat, _v2);
      kelpInst.setMatrixAt(i, _mat4);
    }
    kelpInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const b = bubbles[i];
      b.y += b.speed * dt;
      if (b.y > BOUNDS.maxY + 0.5) b.y = 0.35;
      _v1.set(b.x + Math.sin(elapsed * 2.1 + b.phase) * 0.22, b.y, b.z);
      _quat.identity();
      _v2.setScalar(b.r);
      _mat4.compose(_v1, _quat, _v2);
      bubbleInst.setMatrixAt(i, _mat4);
    }
    bubbleInst.instanceMatrix.needsUpdate = true;

    for (const inst of decorMap.values()) {
      inst.update?.(elapsed);
    }
    if (decorSelectRing.visible) {
      decorSelectRing.scale.setScalar(1 + Math.sin(elapsed * 4) * 0.06);
    }

    for (const actor of eggsMap.values()) {
      actor.group.position.y = actor.baseY + Math.sin(elapsed * 2.1 + actor.phase) * 0.32;
      actor.group.rotation.y = elapsed * 0.55 + actor.phase;
      actor.ring.rotation.x = elapsed * 1.35 + actor.phase;
      actor.hitMesh.position.copy(actor.group.position);
    }

    for (const actor of carcassMap.values()) {
      actor.group.position.y = actor.baseY + Math.sin(elapsed * 1.1 + actor.phase) * 0.14;
      actor.hitMesh.position.copy(actor.group.position);
    }

    // Spawn & animate floating Golden Treasure Pearls (only in player's own tank)
    if (screenState === 'playing' && !visitorMode) {
      pearlSpawnTimer -= dt;
      if (pearlSpawnTimer <= 0) {
        spawnTreasurePearl();
        pearlSpawnTimer = 60 + Math.random() * 60;
      }
    }
    for (let i = pearls.length - 1; i >= 0; i--) {
      const p = pearls[i];
      p.life += dt;
      p.group.position.x = p.baseX + Math.sin(elapsed * 0.75 + p.phase) * 1.25;
      p.group.position.y = p.baseY + Math.sin(elapsed * 1.55 + p.phase) * 0.9;
      p.ring.rotation.x = elapsed * 1.8 + p.phase;
      p.ring.rotation.y = elapsed * 1.1;
      const pulse = 1 + Math.sin(elapsed * 3.6 + p.phase) * 0.08;
      p.group.scale.setScalar(pulse);
      p.hitMesh.position.copy(p.group.position);
      if (p.life > 45) {
        removePearlAt(i);
      }
    }

    for (let i = pellets.length - 1; i >= 0; i--) {
      const p = pellets[i];
      p.life += dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.35) {
        p.pos.y = 0.35;
        p.vel.set(0, 0, 0);
      }
      p.mesh.position.copy(p.pos);
      if (p.life > 18) {
        scene.remove(p.mesh);
        pellets.splice(i, 1);
      }
    }

    for (let i = burstParticles.length - 1; i >= 0; i--) {
      const bp = burstParticles[i];
      bp.life += dt;
      bp.mesh.position.addScaledVector(bp.vel, dt);
      const s = Math.max(0.01, 1 - bp.life / bp.maxLife);
      bp.mesh.scale.setScalar(s);
      (bp.mesh.material as THREE.MeshBasicMaterial).opacity = s;
      if (bp.life >= bp.maxLife) {
        scene.remove(bp.mesh);
        (bp.mesh.material as THREE.MeshBasicMaterial).dispose();
        burstParticles.splice(i, 1);
      }
    }

    // Tap wave ripple animation (expanding + fading rings)
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.life += dt;
      const t = rp.life - rp.delay;
      if (t < 0) {
        rp.mat.opacity = 0;
        continue;
      }
      const p = Math.min(1, t / rp.maxLife);
      if (p >= 1) {
        scene.remove(rp.mesh);
        rp.mat.dispose();
        ripples.splice(i, 1);
        continue;
      }
      const s = 1.2 + p * 26;
      rp.mesh.scale.set(s, s, 1);
      rp.mat.opacity = Math.pow(1 - p, 1.6) * 0.8;
    }

    // Living ecosystem steering: personalities + Boids schooling + obstacle avoidance + momentum + spine-flex!
    let selectedSim: SimFish | null = null;

    for (let fIdx = 0; fIdx < cachedFishArray.length; fIdx++) {
      const sim = cachedFishArray[fIdx];
      const sp = getSpeciesById(sim.data.speciesId);
      sim.attackCooldown = Math.max(0, sim.attackCooldown - dt);
      sim.attackAnimTimer = Math.max(0, sim.attackAnimTimer - dt);
      sim.eatAnimTimer = Math.max(0, sim.eatAnimTimer - dt);
      sim.restTimer = Math.max(0, sim.restTimer - dt);
      sim.restCooldown = Math.max(0, sim.restCooldown - dt);
      sim.sparBurstCooldown = Math.max(0, sim.sparBurstCooldown - dt);
      sim.bumpCooldown = Math.max(0, sim.bumpCooldown - dt);
      sim.fightHitCooldown = Math.max(0, sim.fightHitCooldown - dt);
      sim.heartCooldown = Math.max(0, sim.heartCooldown - dt);
      sim.scatterTimer = Math.max(0, sim.scatterTimer - dt);
      sim.wanderTimer -= dt;
      sim.socialTimer -= dt;
      sim.stuckTimer += dt;
      sim.burstTimer = Math.max(0, sim.burstTimer - dt);
      sim.burstCooldown -= dt;
      if (sim.burstCooldown <= 0 && sim.burstTimer <= 0 && sim.socialMode !== 'rest') {
        sim.burstTimer = 1.8 + Math.random() * 0.9;
        sim.burstCooldown = 9 + Math.random() * 12;
      }
      if (sim.data.uid === selectedFishUid) selectedSim = sim;

      // Smooth visual growth transition when eating rarer food!
      if (sim.rig && Math.abs(sim.currentGrowth - sim.data.growth) > 0.005) {
        sim.currentGrowth = THREE.MathUtils.lerp(sim.currentGrowth, sim.data.growth, Math.min(1, dt * 4));
        sim.rig.root.scale.setScalar(sim.currentGrowth);
        sim.hitMesh.scale.setScalar(Math.max(1.4, sp.scale * 1.15 * sim.currentGrowth));
      }

      // Anti-circle / anti-stuck detector: pick a fresh opposite zone if fish hasn't traveled cleanly
      if (sim.stuckTimer > 3.6) {
        if (sim.socialMode !== 'rest' && sim.pos.distanceTo(sim.lastProgressPos) < 1.35) {
          pickTarget(sim);
          sim.socialMode = 'wander';
          sim.socialTimer = 4.2 + Math.random() * 2.5;
        }
        sim.lastProgressPos.copy(sim.pos);
        sim.stuckTimer = 0;
      }

      let speedMult = sim.baseSpeedScale;
      let desiredTarget = sim.target;
      let seekingFood = false;
      let huntingPrey = false;
      let threatShark: SimFish | null = null;
      let desiredAnimState: FishAnimState = 'swim';

      // 0. Tap wave scatter: fish near the tap point dart away and fights break up.
      const scattering = sim.scatterTimer > 0;
      if (scattering) {
        sim.socialMode = 'flee';
        sim.partnerUid = null;
        sim.restTimer = 0;
        desiredAnimState = 'flee';
        _v2.subVectors(sim.pos, sim.scatterFrom);
        _v2.z = 0;
        if (_v2.lengthSq() < 0.01) _v2.set(fIdx % 2 === 0 ? 1 : -1, 0.45, 0);
        _v2.normalize();
        const jink = Math.sin(elapsed * 6.6 + fIdx * 2.3) * 0.36;
        _v3.set(
          sim.pos.x + (_v2.x - _v2.y * jink) * 15.0,
          sim.pos.y + (_v2.y + 0.22) * 10.0,
          sim.pos.z + (_v2.x * jink) * 7.0
        );
        _v3.x = THREE.MathUtils.clamp(_v3.x, BOUNDS.minX + 1.6, BOUNDS.maxX - 1.6);
        _v3.y = THREE.MathUtils.clamp(_v3.y, BOUNDS.minY + 1.2, BOUNDS.maxY - 1.2);
        _v3.z = THREE.MathUtils.clamp(_v3.z, BOUNDS.minZ + 1.2, BOUNDS.maxZ - 1.2);
        desiredTarget = _v3;
        speedMult = sim.baseSpeedScale * 2.05;
      }

      // 1. Seek food pellets (highest priority — interrupts resting immediately!)
      if (!scattering && pellets.length > 0 && sim.data.hunger < 99.95) {
        let nearestIdx = -1;
        let bestDist = 16 + sim.curiosity * 6;
        for (let i = 0; i < pellets.length; i++) {
          const d = sim.pos.distanceTo(pellets[i].pos);
          if (d < bestDist) {
            bestDist = d;
            nearestIdx = i;
          }
        }
        if (nearestIdx >= 0) {
          seekingFood = true;
          sim.restTimer = 0;
          const targetPellet = pellets[nearestIdx];
          // Intercept falling pellet cleanly using its descent velocity!
          _v3.copy(targetPellet.pos).addScaledVector(targetPellet.vel, 0.25);
          desiredTarget = _v3;
          speedMult = sim.baseSpeedScale * (bestDist < 5.5 ? 1.78 : 1.56);
          desiredAnimState = bestDist < 4.5 ? 'eat' : 'chase';
          if (bestDist < 1.25 + sp.scale * 0.52) {
            const eaten = pellets.splice(nearestIdx, 1)[0];
            scene.remove(eaten.mesh);
            const fDef = getFoodById(eaten.foodId);
            sim.eatAnimTimer = 0.62;
            emitBurst3D(sim.pos, fDef.color, 7);
            callbacks.onFishFedWithFood(sim.data.uid, eaten.foodId);
          }
        }
      } else if (!scattering && screenState === 'playing' && sp.isShark && sim.data.hunger < 32 + ownerAggression * 22) {
        // 2. Real-life predators ONLY hunt/bite when genuinely hungry (<32%), with long cooldowns!
        const targetData = pickSharkTarget(sim.data, cachedOwnedData);
        if (targetData) {
          const preySim = fishMap.get(targetData.uid);
          if (preySim) {
            huntingPrey = true;
            sim.restTimer = 0;
            const d = sim.pos.distanceTo(preySim.pos);
            const leadTime = THREE.MathUtils.clamp(d / Math.max(4, sp.swimSpeed * 1.5), 0.12, 0.55);
            _v3.copy(preySim.pos).addScaledVector(preySim.vel, leadTime);
            desiredTarget = _v3;
            speedMult = sim.baseSpeedScale * (d < 7.5 ? 1.68 : d < 16 ? 1.42 : 1.18);
            desiredAnimState = d < 4.4 ? 'attack' : 'chase';
            if (d < 2.1 + sp.scale * 0.52 && sim.attackCooldown <= 0) {
              sim.attackCooldown = 16.0 + Math.random() * 8.0;
              sim.attackAnimTimer = 0.68;
              if (sim.rig) playRigAction(sim.rig, 'attack');
              emitBurst3D(preySim.pos, '#f87171', 8);
              callbacks.onSharkAttack(sim.data.uid, preySim.data.uid);
            }
          }
        }
      }

      // 3. Predator threat check for peaceful species — ONLY real-life wild predators trigger scatters!
      const isWildPred = isWildPredatorSpecies(sp);
      if (!scattering && !seekingFood && !huntingPrey && !isWildPred && cachedFishArray.length > 1) {
        let threatDist = 13.5 + (1 - sim.boldness) * 5.0;
        for (let j = 0; j < cachedFishArray.length; j++) {
          const other = cachedFishArray[j];
          if (other === sim) continue;
          const osp = getSpeciesById(other.data.speciesId);
          if (!isWildPredatorSpecies(osp)) continue;
          const d = sim.pos.distanceTo(other.pos);
          if (d < threatDist && (osp.isShark || other.socialMode === 'chase')) {
            threatDist = d;
            threatShark = other;
          }
        }
      }

      // 4. Smart Ecosystem AI:
      // - Default wide corner-to-corner roaming across the FULL aquarium!
      // - Same-species schooling smoothly glides along shared sweeping waypoints.
      // - Only real-life wild predators chase, patrol in packs, or skirmish.
      if (!seekingFood && !huntingPrey && !scattering) {
        if (threatShark) {
          sim.socialMode = 'flee';
          sim.restTimer = 0;
          desiredAnimState = 'flee';
          _v2.subVectors(sim.pos, threatShark.pos);
          if (_v2.lengthSq() < 0.001) _v2.set(1, 0, 0);
          _v2.normalize();
          const jink = Math.sin(elapsed * 5.6 + fIdx * 1.9) * 0.44;
          _v3.set(
            sim.pos.x + (_v2.x - _v2.z * jink) * 15.0,
            sim.pos.y + (_v2.y + 0.14) * 9.0,
            sim.pos.z + (_v2.z + _v2.x * jink) * 8.5
          );
          _v3.x = THREE.MathUtils.clamp(_v3.x, BOUNDS.minX + 1.6, BOUNDS.maxX - 1.6);
          _v3.y = THREE.MathUtils.clamp(_v3.y, BOUNDS.minY + 1.2, BOUNDS.maxY - 1.2);
          _v3.z = THREE.MathUtils.clamp(_v3.z, BOUNDS.minZ + 1.2, BOUNDS.maxZ - 1.2);
          desiredTarget = _v3;
          speedMult = sim.baseSpeedScale * 1.8;
        } else if (sim.socialMode === 'rest' && sim.restTimer > 0) {
          desiredAnimState = 'rest';
          speedMult = 0.28;
          desiredTarget = sim.pos;
        } else {
          if (sim.socialTimer <= 0 || (sim.partnerUid && !fishMap.has(sim.partnerUid))) {
            sim.partnerUid = null;
            const roll = Math.random();
            let sameSpNeighbor: SimFish | null = null;
            let preyLikeTarget: SimFish | null = null;
            for (let j = 0; j < cachedFishArray.length; j++) {
              const cand = cachedFishArray[j];
              if (cand === sim) continue;
              const csp = getSpeciesById(cand.data.speciesId);
              if (!sameSpNeighbor && cand.data.speciesId === sim.data.speciesId) sameSpNeighbor = cand;
              if (!preyLikeTarget && !isWildPredatorSpecies(csp)) preyLikeTarget = cand;
            }
            if (!preyLikeTarget) {
              preyLikeTarget = cachedFishArray.find((c) => c !== sim) ?? null;
            }

            if (isWildPred) {
              const isPredHungry = sim.data.hunger < 35 + ownerAggression * 20;
              // When full, real-life predators mostly roam/school and only occasionally chase (harmlessly).
              // Real skirmishes happen only when genuinely hungry!
              if (isPredHungry && preyLikeTarget && roll < 0.18) {
                sim.socialMode = 'group_fight';
                sim.partnerUid = preyLikeTarget.data.uid;
                sim.socialTimer = 2.4 + Math.random() * 1.6;
              } else if (preyLikeTarget && roll < (isPredHungry ? 0.36 : 0.14)) {
                sim.socialMode = 'chase';
                sim.partnerUid = preyLikeTarget.data.uid;
                sim.socialTimer = 3.0 + Math.random() * 2.2;
              } else if (sameSpNeighbor && roll < 0.55) {
                sim.socialMode = 'school';
                sim.partnerUid = sameSpNeighbor.data.uid;
                sim.socialTimer = 7.0 + Math.random() * 4.5;
              } else {
                sim.socialMode = 'wander';
                sim.socialTimer = 7.0 + Math.random() * 5.0;
                pickTarget(sim);
              }
            } else {
              // Personality-driven autonomous decision making!
              const restChance = sim.personality === 'lazy' ? 0.14 : sim.personality === 'shy' ? 0.08 : 0.03;
              const schoolChance = sim.personality === 'social' ? 0.52 : sim.personality === 'playful' ? 0.34 : 0.22;
              // Rich owners: even peaceful fish start skirmishes.
              const aggressiveSparChance = ownerAggression >= 0.3 && preyLikeTarget ? 0.06 + ownerAggression * 0.14 : 0;
              if (preyLikeTarget && roll < aggressiveSparChance) {
                sim.socialMode = 'group_fight';
                sim.partnerUid = preyLikeTarget.data.uid;
                sim.socialTimer = 2.2 + Math.random() * 1.4;
              } else if (sim.restCooldown <= 0 && roll < restChance) {
                sim.socialMode = 'rest';
                sim.restTimer = sim.personality === 'lazy' ? 2.8 + Math.random() * 2.2 : 1.5 + Math.random() * 1.5;
                sim.restCooldown = sim.personality === 'lazy' ? 12 + Math.random() * 10 : 24 + Math.random() * 16;
                sim.socialTimer = sim.restTimer;
              } else if (sameSpNeighbor && roll < restChance + schoolChance) {
                sim.socialMode = 'school';
                sim.partnerUid = sameSpNeighbor.data.uid;
                sim.socialTimer = 7.0 + Math.random() * 5.0;
              } else if (sameSpNeighbor && roll < restChance + schoolChance + (sim.personality === 'playful' ? 0.18 : 0.1)) {
                sim.socialMode = 'pair';
                sim.partnerUid = sameSpNeighbor.data.uid;
                sim.socialTimer = 5.2 + Math.random() * 3.8;
              } else {
                sim.socialMode = 'wander';
                sim.socialTimer = 5.6 + Math.random() * 4.8;
                pickTarget(sim);
              }
            }
          }

          const partner = sim.partnerUid ? fishMap.get(sim.partnerUid) ?? null : null;
          if (partner && sim.socialMode === 'pair') {
            const isFollower = sim.data.uid > partner.data.uid;
            if (isFollower) {
              const orbit = elapsed * 0.85 + fIdx;
              const sep = Math.max(1.8, sp.scale * 0.85 + getSpeciesById(partner.data.speciesId).scale * 0.72);
              _v3.set(
                partner.pos.x + Math.cos(orbit) * sep * 0.9,
                partner.pos.y + Math.sin(orbit * 1.15) * 0.5,
                partner.pos.z + Math.sin(orbit) * 0.95
              );
              desiredTarget = _v3;
              speedMult = sim.baseSpeedScale * 1.12;
            } else {
              speedMult = sim.baseSpeedScale * 1.06;
            }
            if (sim.pos.distanceTo(partner.pos) < 3.4 && sim.heartCooldown <= 0) {
              sim.heartCooldown = 6.5 + Math.random() * 5.0;
              _v2.copy(sim.pos).lerp(partner.pos, 0.5);
              emitBurst3D(_v2, '#f472b6', 3);
            }
          } else if (sim.socialMode === 'school') {
            // Entire same-species school glides smoothly toward a shared sweeping outer-edge waypoint!
            const schoolPt = getSpeciesSchoolTarget(sim, dt);
            const spreadIdx = (fIdx % 7) - 3;
            _v3.set(
              THREE.MathUtils.clamp(schoolPt.x + spreadIdx * 1.35, BOUNDS.minX + 1.6, BOUNDS.maxX - 1.6),
              THREE.MathUtils.clamp(schoolPt.y + ((fIdx % 3) - 1) * 1.4, BOUNDS.minY + 1.6, BOUNDS.maxY - 1.6),
              THREE.MathUtils.clamp(schoolPt.z + Math.sin(fIdx * 1.7) * 1.8, BOUNDS.minZ + 1.4, BOUNDS.maxZ - 1.4)
            );
            desiredTarget = _v3;
            speedMult = sim.baseSpeedScale * 1.15;
          } else if (partner && sim.socialMode === 'chase') {
            // Smart velocity-lead interception for real wild predator chases!
            const pd = sim.pos.distanceTo(partner.pos);
            const leadT = THREE.MathUtils.clamp(pd / Math.max(4, sp.swimSpeed * 1.45), 0.1, 0.55);
            _v3.copy(partner.pos).addScaledVector(partner.vel, leadT);
            desiredTarget = _v3;
            speedMult = sim.baseSpeedScale * (pd < 8 ? 1.72 : 1.48);
            desiredAnimState = 'chase';
            if (pd < 2.8 && sim.sparBurstCooldown <= 0) {
              sim.sparBurstCooldown = 4.2;
              emitBurst3D(partner.pos, '#bae6fd', 4);
              sim.socialMode = 'wander';
              sim.socialTimer = 7.5 + Math.random() * 4.5;
              pickTarget(sim);
            }
          } else if (partner && (sim.socialMode === 'spar' || sim.socialMode === 'group_fight')) {
            const ang = elapsed * 3.8 + fIdx * 2.1;
            const radius = 1.9 + Math.sin(elapsed * 5.0 + fIdx) * 0.75;
            _v3.set(
              partner.pos.x + Math.cos(ang) * radius,
              partner.pos.y + Math.sin(ang * 1.3) * 0.55,
              partner.pos.z + Math.sin(ang) * 1.25
            );
            desiredTarget = _v3;
            speedMult = sim.baseSpeedScale * 1.38;
            desiredAnimState = 'chase';
            const d = sim.pos.distanceTo(partner.pos);
            const hitReach = Math.max(2.1, sp.scale * 0.9 + getSpeciesById(partner.data.speciesId).scale * 0.7);
            if (d < hitReach && sim.sparBurstCooldown <= 0) {
              sim.sparBurstCooldown = 2.4;
              if (sim.rig && !sim.rig.customUpdate) playRigAction(sim.rig, 'fast');
              _v2.copy(sim.pos).lerp(partner.pos, 0.5);
              emitBurst3D(_v2, '#fbbf24', 3);
              if (
                screenState === 'playing' &&
                callbacks.onFishFight &&
                sim.data.hunger < 35 + ownerAggression * 20 &&
                sim.fightHitCooldown <= 0 &&
                !getSpeciesById(partner.data.speciesId).isShark &&
                Math.random() < 0.18
              ) {
                sim.fightHitCooldown = 22.0 + Math.random() * 12.0;
                callbacks.onFishFight(sim.data.uid, partner.data.uid);
              }
            }
          }
        }
      }

      if (sim.attackAnimTimer > 0) desiredAnimState = 'attack';
      else if (sim.eatAnimTimer > 0 && desiredAnimState !== 'flee') desiredAnimState = 'eat';

      if (sim.socialMode !== 'rest' && (sim.wanderTimer <= 0 || sim.pos.distanceTo(sim.target) < 2.4)) {
        pickTarget(sim);
      }

      // Goal-seeking vector
      _v1.subVectors(desiredTarget, sim.pos);
      const distToTarget = _v1.length();
      if (distToTarget > 0.05) {
        _v1.divideScalar(distToTarget);
        const arrivalScale = seekingFood || huntingPrey || threatShark ? 1.0 : Math.min(1.0, distToTarget / 2.6);
        _v1.multiplyScalar(sp.swimSpeed * speedMult * Math.max(0.28, arrivalScale));
      } else {
        _v1.set(0, 0, 0);
      }

      // 5. TRUE BOIDS SCHOOLING (separation + alignment + cohesion) with zero heap allocations!
      _sepVec.set(0, 0, 0);
      _alignVec.set(0, 0, 0);
      _cohesionVec.set(0, 0, 0);
      let alignCount = 0;
      let cohCount = 0;
      const myRadius = Math.max(0.7, sp.scale * 0.58 * sim.currentGrowth);
      const schoolRadius = sim.socialMode === 'school' ? 12.8 : 9.4;

      for (let j = 0; j < cachedFishArray.length; j++) {
        if (j === fIdx) continue;
        const other = cachedFishArray[j];
        const osp = getSpeciesById(other.data.speciesId);
        const otherRadius = Math.max(0.7, osp.scale * 0.58 * other.currentGrowth);
        const minSep = myRadius + otherRadius + (sim.socialMode === 'pair' ? 0.35 : 0.72);
        const dx = sim.pos.x - other.pos.x;
        const dy = sim.pos.y - other.pos.y;
        const dz = sim.pos.z - other.pos.z;
        const dSq = dx * dx + dy * dy + dz * dz;

        if (dSq > 0.0001 && dSq < minSep * minSep) {
          // Strong smooth separation + gentle elastic bump so fish never overlap!
          const d = Math.sqrt(dSq);
          const overlap = minSep - d;
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          const push = (overlap / minSep) * 6.4;
          _sepVec.x += nx * push;
          _sepVec.y += ny * push;
          _sepVec.z += nz * push;

          const resolveAmt = overlap * 0.35;
          sim.pos.x += nx * resolveAmt;
          sim.pos.y += ny * resolveAmt;
          sim.pos.z += nz * resolveAmt;
          if (overlap > 0.28 && sim.bumpCooldown <= 0 && other.bumpCooldown <= 0) {
            sim.bumpCooldown = 0.68;
            other.bumpCooldown = 0.68;
            sim.vel.x += nx * 1.25;
            sim.vel.y += ny * 0.65;
            sim.vel.z += nz * 0.95;
            other.vel.x -= nx * 1.25;
            other.vel.y -= ny * 0.65;
            other.vel.z -= nz * 0.95;
            _v2.copy(sim.pos).lerp(other.pos, 0.5);
            emitBurst3D(_v2, '#e0faff', 2);
          }
        } else if (
          !seekingFood &&
          !huntingPrey &&
          sim.socialMode === 'school' &&
          dSq < schoolRadius * schoolRadius &&
          other.data.speciesId === sim.data.speciesId
        ) {
          // Boids alignment + light cohesion STRICTLY for same-species schooling (prevents clumping in center!)
          _alignVec.add(other.vel);
          alignCount++;
          _cohesionVec.add(other.pos);
          cohCount++;
        }

        // Non-shark subtle deference around larger fish even when shark isn't actively attacking
        if (!isWildPred && osp.scale > sp.scale * 1.55 && dSq < 18.0 && dSq > minSep * minSep && !seekingFood) {
          const d = Math.sqrt(dSq);
          const fear = ((4.2 - Math.min(4.2, d)) / 4.2) * (1.1 - sim.boldness) * 1.9;
          _sepVec.x += (dx / d) * fear;
          _sepVec.y += (dy / d) * fear * 0.5;
          _sepVec.z += (dz / d) * fear;
        }
      }

      _v1.addScaledVector(_sepVec, 2.15);
      if (alignCount > 0 && sim.socialMode === 'school') {
        _alignVec.divideScalar(alignCount);
        _v1.lerp(_alignVec, 0.36 * sim.schooling);
      }
      if (cohCount > 0 && sim.socialMode === 'school') {
        _cohesionVec.divideScalar(cohCount).sub(sim.pos);
        const cLen = _cohesionVec.length();
        if (cLen > 3.6) {
          _cohesionVec.divideScalar(cLen).multiplyScalar(sp.swimSpeed * 0.24 * sim.schooling);
          _v1.add(_cohesionVec);
        }
      }

      // 6. Smooth Obstacle Avoidance (rear reef rocks + ALL placed 3D decorations!)
      _avoidVec.set(0, 0, 0);
      const avoidMargin = myRadius + 1.55;
      for (let rIdx = 0; rIdx < rockObstacles.length; rIdx++) {
        const rk = rockObstacles[rIdx];
        const dx = sim.pos.x - rk.x;
        const dy = sim.pos.y - rk.y;
        const dz = sim.pos.z - rk.z;
        const safeR = rk.r + avoidMargin;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > 0.0001 && dSq < safeR * safeR) {
          const d = Math.sqrt(dSq);
          const f = ((safeR - d) / safeR) * 7.8;
          _avoidVec.x += (dx / d) * f;
          _avoidVec.y += (Math.max(0.25, dy / d)) * f;
          _avoidVec.z += (Math.max(0.35, dz / d)) * f;
        }
      }
      for (const inst of decorMap.values()) {
        const dx = sim.pos.x - inst.group.position.x;
        const dz = sim.pos.z - inst.group.position.z;
        const safeR = 3.0 + myRadius;
        const horizSq = dx * dx + dz * dz;
        if (horizSq > 0.0001 && horizSq < safeR * safeR && sim.pos.y < 5.2 + myRadius) {
          const d = Math.sqrt(horizSq);
          const f = ((safeR - d) / safeR) * 7.2;
          _avoidVec.x += (dx / d) * f;
          _avoidVec.z += (dz / d) * f;
          _avoidVec.y += f * 0.65;
        }
      }
      _v1.add(_avoidVec);

      // Soft wall-lookahead steering so fish turn gracefully BEFORE hitting the glass!
      const wallMargin = 2.8 + myRadius * 0.6;
      if (sim.pos.x < BOUNDS.minX + wallMargin) _v1.x += ((BOUNDS.minX + wallMargin - sim.pos.x) / wallMargin) * 5.8;
      if (sim.pos.x > BOUNDS.maxX - wallMargin) _v1.x -= ((sim.pos.x - (BOUNDS.maxX - wallMargin)) / wallMargin) * 5.8;
      if (sim.pos.y < BOUNDS.minY + 1.5) _v1.y += ((BOUNDS.minY + 1.5 - sim.pos.y) / 1.5) * 4.8;
      if (sim.pos.y > BOUNDS.maxY - 1.5) _v1.y -= ((sim.pos.y - (BOUNDS.maxY - 1.5)) / 1.5) * 4.8;
      if (sim.pos.z < BOUNDS.minZ + 1.6) _v1.z += ((BOUNDS.minZ + 1.6 - sim.pos.z) / 1.6) * 4.8;
      if (sim.pos.z > BOUNDS.maxZ - 1.6) _v1.z -= ((sim.pos.z - (BOUNDS.maxZ - 1.6)) / 1.6) * 4.8;

      // 7. Realistic momentum, inertia, drag & smooth clamped angular heading!
      const isOccasionalBurst = sim.burstTimer > 0 && sim.socialMode !== 'rest';
      if (isOccasionalBurst) speedMult *= 2.05;
      const isBurstState = desiredAnimState === 'flee' || desiredAnimState === 'chase' || desiredAnimState === 'attack' || isOccasionalBurst;
      const isRestState = desiredAnimState === 'rest';
      const accelRate = (isBurstState ? 3.2 : isRestState ? 1.4 : 1.9) * sim.agility;
      const damp = 1 - Math.exp(-dt * accelRate);
      sim.vel.lerp(_v1, damp);

      // Calm graceful cruise speed with occasional brief accelerations
      const speedLen = sim.vel.length();
      const maxSpeed = sp.swimSpeed * (isBurstState ? 1.08 : 0.56);
      if (speedLen > maxSpeed) {
        sim.vel.multiplyScalar(maxSpeed / speedLen);
      }

      sim.pos.addScaledVector(sim.vel, dt);

      if (sim.pos.x < BOUNDS.minX) { sim.pos.x = BOUNDS.minX; sim.vel.x = Math.abs(sim.vel.x) * 0.65; }
      if (sim.pos.x > BOUNDS.maxX) { sim.pos.x = BOUNDS.maxX; sim.vel.x = -Math.abs(sim.vel.x) * 0.65; }
      if (sim.pos.y < BOUNDS.minY) { sim.pos.y = BOUNDS.minY; sim.vel.y = Math.abs(sim.vel.y) * 0.55; }
      if (sim.pos.y > BOUNDS.maxY) { sim.pos.y = BOUNDS.maxY; sim.vel.y = -Math.abs(sim.vel.y) * 0.55; }
      if (sim.pos.z < BOUNDS.minZ) { sim.pos.z = BOUNDS.minZ; sim.vel.z = Math.abs(sim.vel.z) * 0.65; }
      if (sim.pos.z > BOUNDS.maxZ) { sim.pos.z = BOUNDS.maxZ; sim.vel.z = -Math.abs(sim.vel.z) * 0.65; }

      sim.group.position.copy(sim.pos);
      sim.hitMesh.position.copy(sim.pos);

      // Smooth angular heading turn (ZERO instant snapping!) + true signed turnRate from XZ cross product
      _prevHeading.copy(sim.headingDir);
      if (speedLen > 0.12) {
        _desiredDir.copy(sim.vel).divideScalar(speedLen);
        _desiredDir.y = THREE.MathUtils.clamp(_desiredDir.y, -0.58, 0.58);
        _desiredDir.normalize();
        const turnLerp = 1 - Math.exp(-dt * (isBurstState ? 7.8 : isRestState ? 2.1 : 4.2) * sim.agility);
        sim.headingDir.lerp(_desiredDir, turnLerp).normalize();
      }
      _v3.copy(sim.pos).add(sim.headingDir);
      sim.group.lookAt(_v3);

      // Signed horizontal turn rate: positive = turning right, negative = turning left
      const crossY = _prevHeading.z * sim.headingDir.x - _prevHeading.x * sim.headingDir.z;
      const rawTurnRate = THREE.MathUtils.clamp((crossY / Math.max(0.008, dt)) * 0.34, -1.1, 1.1);
      sim.smoothedTurnRate = THREE.MathUtils.lerp(sim.smoothedTurnRate, rawTurnRate, Math.min(1, dt * 6));
      sim.bankAngle = THREE.MathUtils.lerp(sim.bankAngle, -sim.smoothedTurnRate * 0.38, Math.min(1, dt * 4.5));
      sim.group.rotateZ(sim.bankAngle + Math.sin(elapsed * 2.1 + fIdx) * 0.032);

      // Drive BOTH procedural & GLB fish rigs with real speedRatio, signed turnRate & behavioral state!
      if (sim.rig) {
        const speedRatio = THREE.MathUtils.clamp(speedLen / Math.max(0.4, sp.swimSpeed), 0.3, 1.85);
        if (sim.rig.updateMotion) {
          sim.rig.updateMotion(dt, speedRatio, sim.smoothedTurnRate, desiredAnimState);
        } else if (sim.rig.customUpdate) {
          sim.rig.customUpdate(dt, speedRatio, sim.smoothedTurnRate, desiredAnimState);
        } else {
          if (sim.attackAnimTimer <= 0) {
            playRigAction(sim.rig, isBurstState ? 'fast' : 'normal');
          }
          sim.rig.mixer?.update(dt * speedRatio);
        }
      }
      sim.animState = desiredAnimState;
    }

    if (selectedSim) {
      const sp = getSpeciesById(selectedSim.data.speciesId);
      selectRing.visible = true;
      selectRing.position.set(
        selectedSim.pos.x,
        selectedSim.pos.y - sp.scale * 0.72 * selectedSim.data.growth,
        selectedSim.pos.z
      );
      selectRing.scale.setScalar(Math.max(1.1, sp.scale * 1.35 * selectedSim.data.growth));
      selectRing.rotation.z = elapsed * 1.4;
    } else {
      selectRing.visible = false;
    }

    controls.update();
    clampPan();
  }

  // Initial sync (including persisted decor transforms so moved items appear right where placed on reload!)
  syncDecorations(initialDecorIds, initialDecorTransforms);
  syncFish(initialFish);
  syncEggs(initialEggs);
  syncCarcasses(initialCarcasses);

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 6);
  }

  const onVisibilityChange = () => {
    lastTime = performance.now();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  let lastRenderAt = 0;

  function tick() {
    if (disposed) return;
    if (document.hidden || suspended || screenState === 'paused') {
      lastTime = performance.now();
      frameId = window.setTimeout(tick, 220);
      return;
    }
    const now = performance.now();
    const targetFrameMs = isSoftwareGl
      ? 80
      : currentQualityMode === 'low'
      ? 33
      : isMobileDevice && currentQualityMode !== 'high'
      ? 50
      : 0;
    if (targetFrameMs > 0 && lastRenderAt > 0 && now - lastRenderAt < targetFrameMs - 2) {
      frameId = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(Math.max((now - lastTime) * 0.001, 0.001), 0.08);
    lastTime = now;
    lastRenderAt = now;
    update(dt);
    if (now - lastProjUpdate >= (isMobileDevice ? 110 : 42)) {
      lastProjUpdate = now;
      updateProjections();
    }
    renderer.render(scene, camera);
    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);
  }
  tick();

  return {
    syncFish,
    syncEggs,
    syncCarcasses,
    syncDecorations,
    setDecorEditMode(enabled, decorId) {
      decorEditMode = enabled;
      if (decorId !== undefined) selectedDecorId = decorId;
      if (!enabled) {
        draggingDecorId = null;
        controls.enabled = true;
      }
      updateDecorRing();
    },
    setFeedMode(enabled) {
      feedModeActive = enabled;
    },
    setOwnerAggression(value) {
      ownerAggression = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    },
    setLightMode(mode) {
      applyLightMode(mode);
    },
    setThemeColors(sceneBg: string, wallBg: string) {
      customTheme = { sceneBg, wallBg };
      applyLightMode(currentLightMode);
    },
    setScreenState(state) {
      screenState = state;
    },
    setSelectedFish(uid) {
      selectedFishUid = uid;
    },
    setQualityMode(mode) {
      currentQualityMode = mode;
      renderer.setPixelRatio(getTargetDpr());
      const nextShadows = !isSoftwareGl && mode !== 'low' && !isMobileDevice;
      const shadowsChanged = renderer.shadowMap.enabled !== nextShadows;
      renderer.shadowMap.enabled = nextShadows;
      renderer.setSize(width, height);
      if (shadowsChanged) {
        // Shadow toggle changes shader programs; without recompile materials can glitch/black out.
        scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            if (m) m.needsUpdate = true;
          });
        });
      }
    },
    setVisitorMode(enabled) {
      visitorMode = enabled;
      if (enabled) {
        for (let i = pearls.length - 1; i >= 0; i--) {
          removePearlAt(i);
        }
      }
    },
    setEnemyHighlight(enabled) {
      enemyHighlight = Boolean(enabled);
      for (const sim of fishMap.values()) {
        if (sim.rig) applyEnemyHighlightToRig(sim.rig);
      }
    },
    setSuspended(nextSuspended) {
      suspended = nextSuspended;
      if (!nextSuspended) {
        lastTime = performance.now();
      }
    },
    setTankBounds(halfWidth: number, maxY: number) {
      BOUNDS.minX = -halfWidth;
      BOUNDS.maxX = halfWidth;
      BOUNDS.maxY = maxY;
      rebuildTankShell(halfWidth, maxY);
      tankLedCenter.position.set(0, maxY - 1.2, 0.8);
      tankLedLeft.position.set(-halfWidth * 0.68, maxY - 1.5, 0.2);
      tankLedRight.position.set(halfWidth * 0.68, maxY - 1.5, 0.2);
      syncDecorations(lastActiveDecorIds, lastDecorTransforms);
      defaultZ = computeFitDistance(width, height);
      controls.maxDistance = Math.max(defaultZ * 3.0, 480);
      if (camera.position.z > controls.maxDistance) {
        camera.position.z = defaultZ;
      }
      controls.target.y = BOUNDS.maxY * 0.44;
      camera.position.y = BOUNDS.maxY * 0.44;
      controls.update();
    },
    dropFoodAt(foodId, x = (Math.random() - 0.5) * 14, y = BOUNDS.maxY - 0.4) {
      dropFood(foodId, x, y, 0);
    },
    zoomIn() {
      camera.position.z = Math.max(controls.minDistance, camera.position.z * 0.8);
      controls.update();
    },
    zoomOut() {
      camera.position.z = Math.min(controls.maxDistance, camera.position.z * 1.25);
      controls.update();
    },
    resetCamera() {
      defaultZ = computeFitDistance(width, height);
      controls.target.set(0, BOUNDS.maxY * 0.44, 0);
      camera.position.set(0, BOUNDS.maxY * 0.44, defaultZ);
      controls.update();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      controls.dispose();
      renderer.dispose();
      overlayLayer.remove();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
