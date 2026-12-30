import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { fetchModelArrayBuffer } from './modelCache';
import { assetUrl } from './paths';
import { buildProceduralApexRig, FishAnimState } from './proceduralSharks3d';
import {
  getPersistedThumbnail,
  getPersistedThumbnailSync,
  renderSharedThumbnail,
  savePersistedThumbnail,
} from './thumbnailRenderer';
import { FishSpecies } from './types';

export type { FishAnimState };

export interface LoadedFishTemplate {
  gltf: GLTF | null;
  procedural?: boolean;
  normScale: number;
  centerOffset: THREE.Vector3;
}

export interface FishRigInstance {
  root: THREE.Group;
  inner: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  customUpdate?: (
    dt: number,
    speedMult?: number,
    turnRate?: number,
    animState?: FishAnimState
  ) => void;
  updateMotion?: (
    dt: number,
    speedRatio?: number,
    turnRate?: number,
    animState?: FishAnimState
  ) => void;
  actions: {
    normal?: THREE.AnimationAction;
    fast?: THREE.AnimationAction;
    attack?: THREE.AnimationAction;
    death?: THREE.AnimationAction;
  };
  currentAction: THREE.AnimationAction | null;
}

const isMobileDevice =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.innerWidth <= 900) ||
    (typeof window !== 'undefined' && 'ontouchstart' in window && navigator.maxTouchPoints > 1));

const sharpenedTextures = new WeakSet<THREE.Texture>();

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(assetUrl('draco/gltf/'));
const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);
const templateCache = new Map<string, Promise<LoadedFishTemplate>>();
const thumbnailCache = new Map<string, string>();
const thumbnailListeners = new Map<string, Set<(url: string) => void>>();

/**
 * Computes welded smooth vertex normals across shared 3D positions WITHOUT altering
 * vertex order, UVs, skinIndex, or skinWeights — turns faceted GLB meshes into
 * silky smooth curved 3D fish bodies while keeping skeletal animations intact!
 */
function smoothGeometryNormals(geo: THREE.BufferGeometry): void {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos || pos.count < 3) return;
  geo.computeVertexNormals();
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  if (!norm) return;

  const accum = new Map<number, [number, number, number]>();
  const q = 500;
  const hashCoord = (x: number, y: number, z: number) => {
    const ix = Math.round(x * q) + 4096;
    const iy = Math.round(y * q) + 4096;
    const iz = Math.round(z * q) + 4096;
    return ix * 67108864 + iy * 8192 + iz;
  };

  for (let i = 0; i < pos.count; i++) {
    const key = hashCoord(pos.getX(i), pos.getY(i), pos.getZ(i));
    let sum = accum.get(key);
    if (!sum) {
      sum = [0, 0, 0];
      accum.set(key, sum);
    }
    sum[0] += norm.getX(i);
    sum[1] += norm.getY(i);
    sum[2] += norm.getZ(i);
  }

  for (let i = 0; i < pos.count; i++) {
    const key = hashCoord(pos.getX(i), pos.getY(i), pos.getZ(i));
    const sum = accum.get(key);
    if (!sum) continue;
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    norm.setXYZ(i, sum[0] / len, sum[1] / len, sum[2] / len);
  }
  norm.needsUpdate = true;
}

type SwimShaderMode = 'none' | 'lateral' | 'eel' | 'vertical' | 'wing' | 'turtle' | 'jelly' | 'octopus' | 'seahorse';

interface SwimUniforms {
  uSwimPhase: { value: number };
  uSwimAmp: { value: number };
  uTurnBend: { value: number };
  uBodyHalfZ: { value: number };
  uWingHalfX: { value: number };
}

const MODEL_PITCH_FIX_RAD: Record<string, number> = {
  'mint_electric_eel.glb': 0.707,
  'mint_beluga_whale.glb': 0.648,
  'mint_humpback_whale.glb': 0.373,
};

function getModelPitchFix(modelFile: string): number {
  const mf = (modelFile || '').toLowerCase();
  for (const [key, rad] of Object.entries(MODEL_PITCH_FIX_RAD)) {
    if (mf.endsWith(key) || mf.includes(key)) return rad;
  }
  return 0;
}

function getSwimShaderMode(species: FishSpecies): SwimShaderMode {
  const mf = (species.modelFile || '').toLowerCase();
  const id = species.id.toLowerCase();
  if (mf.includes('turtle') || id.includes('turtle')) {
    return 'turtle';
  }
  if (mf.includes('manta') || mf.includes('eagle_ray') || mf.includes('blue_ray') || mf.includes('torpedo_ray') || id.includes('manta') || id.includes('eagle_ray') || id.includes('blue_ray') || id.includes('torpedo_ray')) {
    return 'wing';
  }
  if (mf.includes('octopus') || mf.includes('cuttlefish') || id.includes('octopus') || id.includes('cuttlefish')) {
    return 'octopus';
  }
  if (mf.includes('jellyfish') || id.includes('jellyfish')) {
    return 'jelly';
  }
  if (mf.includes('seahorse') || mf.includes('seadragon') || id.includes('seahorse') || id.includes('seadragon')) {
    return 'seahorse';
  }
  if (
    mf.includes('eel') ||
    mf.includes('moray') ||
    mf.includes('oarfish') ||
    mf.includes('frilled_shark') ||
    id.includes('eel') ||
    id.includes('moray') ||
    id.includes('oarfish') ||
    id.includes('frilled_shark')
  ) {
    return 'eel';
  }
  if (
    mf.includes('dolphin') ||
    mf.includes('whale') ||
    mf.includes('orca') ||
    mf.includes('beluga') ||
    mf.includes('narwhal') ||
    mf.includes('sea_lion') ||
    mf.includes('harbor_seal') ||
    mf.includes('sea_otter') ||
    id.includes('dolphin') ||
    id.includes('whale') ||
    id.includes('orca') ||
    id.includes('beluga') ||
    id.includes('narwhal') ||
    id.includes('sea_lion') ||
    id.includes('harbor_seal') ||
    id.includes('sea_otter')
  ) {
    return 'vertical';
  }
  return 'lateral';
}

function attachSwimShader(
  mat: THREE.MeshPhysicalMaterial,
  mode: SwimShaderMode,
  uniforms: SwimUniforms
): void {
  if (mode === 'none') return;
  mat.customProgramCacheKey = () => `fish-swim-${mode}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSwimPhase = uniforms.uSwimPhase;
    shader.uniforms.uSwimAmp = uniforms.uSwimAmp;
    shader.uniforms.uTurnBend = uniforms.uTurnBend;
    shader.uniforms.uBodyHalfZ = uniforms.uBodyHalfZ;
    shader.uniforms.uWingHalfX = uniforms.uWingHalfX;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSwimPhase;
uniform float uSwimAmp;
uniform float uTurnBend;
uniform float uBodyHalfZ;
uniform float uWingHalfX;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  float halfZ = max(0.05, uBodyHalfZ);
  // 0.0 at nose (+Z), 1.0 at tail (-Z)
  float tailT = clamp((halfZ - transformed.z) / (halfZ * 2.0), 0.0, 1.0);
  ${
    mode === 'lateral'
      ? `
  float bodyFlex = pow(max(tailT, 0.0001), 1.65);
  float wave = sin(uSwimPhase - tailT * 4.9) * uSwimAmp * (0.045 + 0.165 * bodyFlex);
  float turnCurve = uTurnBend * (tailT * tailT - 0.18) * halfZ * 0.34;
  transformed.x += wave * halfZ + turnCurve;
  transformed.z -= abs(wave) * 0.08;`
      : mode === 'eel'
      ? `
  float bodyFlex = pow(max(tailT, 0.0001), 1.18);
  float wave = sin(uSwimPhase - tailT * 7.2) * uSwimAmp * (0.075 + 0.23 * bodyFlex);
  float headStabilize = smoothstep(0.0, 0.22, tailT);
  float turnCurve = uTurnBend * (tailT * tailT - 0.16) * halfZ * 0.38;
  transformed.x += wave * halfZ * (0.35 + 0.65 * headStabilize) + turnCurve;
  transformed.z -= abs(wave) * 0.11;`
      : mode === 'vertical'
      ? `
  float flukeFlex = pow(max(tailT, 0.0001), 1.75);
  float flukeWave = sin(uSwimPhase - tailT * 4.4) * uSwimAmp * (0.025 + 0.17 * flukeFlex);
  transformed.y += flukeWave * halfZ;
  float turnCurve = uTurnBend * (tailT * tailT - 0.18) * halfZ * 0.24;
  transformed.x += turnCurve;`
      : mode === 'wing'
      ? `
  float halfX = max(0.05, uWingHalfX);
  float wingT = clamp(abs(transformed.x) / halfX, 0.0, 1.0);
  float flap = sin(uSwimPhase - wingT * 1.95 - tailT * 1.35) * uSwimAmp * (0.28 * pow(max(wingT, 0.0001), 1.35));
  transformed.y += flap * halfX;
  transformed.x += uTurnBend * tailT * tailT * halfZ * 0.14;`
      : mode === 'turtle'
      ? `
  float halfX = max(0.05, uWingHalfX);
  float flipX = clamp(abs(transformed.x) / halfX, 0.0, 1.0);
  float frontBias = smoothstep(0.76, 0.16, tailT);
  float stroke = sin(uSwimPhase - flipX * 1.35 - tailT * 0.85) * uSwimAmp;
  float lift = stroke * 0.34 * pow(max(flipX, 0.0001), 1.25) * frontBias;
  float sweep = cos(uSwimPhase - flipX * 1.1) * uSwimAmp * 0.08 * flipX * frontBias;
  transformed.y += lift * halfX + sin(uSwimPhase) * 0.015 * halfZ * uSwimAmp;
  transformed.z += sweep * halfZ;
  transformed.x += uTurnBend * tailT * tailT * halfZ * 0.12;`
      : mode === 'octopus'
      ? `
  float armT = smoothstep(0.26, 1.0, tailT);
  float pulse = 1.0 + sin(uSwimPhase * 1.25) * 0.055 * uSwimAmp * (1.0 - armT);
  transformed.x *= pulse;
  transformed.y *= pulse;
  float rippleX = sin(uSwimPhase * 1.45 - tailT * 5.2 + transformed.x * 2.2) * 0.12 * uSwimAmp * armT;
  float rippleY = cos(uSwimPhase * 1.25 - tailT * 4.4 + transformed.x * 1.8) * 0.09 * uSwimAmp * armT;
  transformed.x += rippleX * halfZ + uTurnBend * tailT * tailT * halfZ * 0.2;
  transformed.y += rippleY * halfZ;`
      : mode === 'jelly'
      ? `
  float pulseT = clamp((transformed.y + 0.4) * 0.65, 0.0, 1.0);
  float radial = 1.0 + sin(uSwimPhase * 1.15 - pulseT * 2.4) * (0.11 * uSwimAmp) * (0.35 + 0.65 * (1.0 - pulseT));
  transformed.x *= radial;
  transformed.z *= radial;
  transformed.x += sin(uSwimPhase * 0.8 + transformed.y * 3.1) * (1.0 - pulseT) * 0.08 * uSwimAmp;`
      : `
  float swayT = clamp(tailT, 0.0, 1.0);
  transformed.x += sin(uSwimPhase * 1.4 - swayT * 3.6) * 0.05 * uSwimAmp * swayT;`
  }
}`
      );
  };
}

function upgradeToRealisticFishMaterial(
  src: THREE.MeshStandardMaterial,
  species: FishSpecies,
  swimMode: SwimShaderMode = 'none',
  swimUniforms: SwimUniforms | null = null,
  forThumbnail = false
): THREE.MeshStandardMaterial {
  const hasBaseTex = Boolean(src.map);
  const sharpenTex = (tex: THREE.Texture | null | undefined, isColor = false) => {
    if (!tex || sharpenedTextures.has(tex)) return;
    sharpenedTextures.add(tex);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = isMobileDevice ? 2 : 4;
    tex.needsUpdate = true;
  };
  sharpenTex(src.map, true);
  sharpenTex(src.normalMap, false);
  sharpenTex(src.roughnessMap, false);
  sharpenTex(src.metalnessMap, false);
  sharpenTex(src.emissiveMap, true);
  if (forThumbnail) {
    // Fast standard material for crisp, bright static 3D thumbnails — clamps metalness so no fish ever renders black without an envMap!
    const thumbMat = new THREE.MeshStandardMaterial({
      name: src.name,
      color: src.color.clone(),
      map: src.map,
      normalMap: src.normalMap,
      normalScale: src.normalScale ? src.normalScale.clone() : new THREE.Vector2(1, 1),
      roughnessMap: src.roughnessMap,
      metalnessMap: null,
      emissiveMap: src.emissiveMap,
      roughness: Math.min(0.68, Math.max(0.26, src.roughness)),
      metalness: Math.min(0.16, Math.max(0, src.metalness)),
      emissive: src.emissive.clone(),
      emissiveIntensity: Math.max(0, src.emissiveIntensity),
      transparent: src.transparent,
      opacity: src.opacity,
      alphaTest: src.alphaTest,
      side: THREE.DoubleSide,
      vertexColors: src.vertexColors,
      flatShading: false,
    });
    if (hasBaseTex) {
      thumbMat.color.set('#f8fafc');
      if (species.modelTint) thumbMat.color.lerp(new THREE.Color(species.modelTint), 0.36);
      else if (species.modelPattern && species.modelPattern !== 'sunset_coral') {
        thumbMat.color.lerp(new THREE.Color(species.primaryColor), 0.28);
      }
      if (species.modelPattern === 'gold_metallic') {
        thumbMat.color.set('#fde047');
        thumbMat.metalness = 0.18;
        thumbMat.roughness = 0.26;
        thumbMat.emissive.set('#b45309');
        thumbMat.emissiveIntensity = 0.34;
      } else if (species.modelPattern === 'obsidian_gold') {
        thumbMat.color.set('#475569');
        thumbMat.emissive.set('#f59e0b');
        thumbMat.emissiveIntensity = 0.32;
      } else if (species.modelPattern === 'chrome_mirror') {
        thumbMat.color.set('#e2e8f0');
        thumbMat.emissive.set('#38bdf8');
        thumbMat.emissiveIntensity = 0.24;
      } else if (species.emissiveColor) {
        thumbMat.emissive.set(species.emissiveColor);
        thumbMat.emissiveIntensity = 0.18;
      }
    } else {
      const n = thumbMat.name.toLowerCase();
      if (n.includes('eye')) {
        thumbMat.color.set('#05080f');
        thumbMat.roughness = 0.12;
      } else if (n.includes('teeth') || n.includes('tooth')) {
        thumbMat.color.set('#f8fafc');
      } else if (n.includes('fin')) {
        thumbMat.color.lerp(new THREE.Color(species.secondaryColor || species.primaryColor), 0.42);
      } else if (species.modelTint) {
        thumbMat.color.lerp(new THREE.Color(species.modelTint), 0.4);
      } else if (species.modelPattern === 'gold_metallic') {
        thumbMat.color.set('#facc15');
        thumbMat.emissive.set('#a16207');
        thumbMat.emissiveIntensity = 0.32;
      }
    }
    return thumbMat;
  }
  const mat = new THREE.MeshPhysicalMaterial({
    name: src.name,
    color: src.color.clone(),
    map: src.map,
    normalMap: src.normalMap,
    normalScale: src.normalScale ? src.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap,
    aoMap: src.aoMap,
    aoMapIntensity: src.aoMapIntensity,
    emissiveMap: src.emissiveMap,
    roughness: src.roughness,
    metalness: src.metalness,
    emissive: src.emissive.clone(),
    emissiveIntensity: src.emissiveIntensity,
    transparent: src.transparent,
    opacity: src.opacity,
    alphaTest: src.alphaTest,
    side: src.side,
    vertexColors: src.vertexColors,
    flatShading: false,
  });

  if (swimMode !== 'none' && swimUniforms) {
    attachSwimShader(mat, swimMode, swimUniforms);
  }

  // Real sculpted PBR Mint GLBs carry detailed painted eyes, teeth, gills, lateral lines & scales in baseColor/normal/roughness maps!
  // Preserve those textures with razor-sharp anisotropy & balanced clearcoat instead of hazy plastic washout!
  if (hasBaseTex) {
    const pCol = new THREE.Color(species.primaryColor);
    const isRealShark = species.isShark;
    let customEnvMap = 0;
    let clearcoat = isRealShark ? 0.35 : 0.62;
    let clearcoatRoughness = isRealShark ? 0.28 : 0.17;
    let iridescence = isRealShark ? 0.0 : 0.14;
    let iridescenceIOR = 1.35;

    mat.color.set('#f1f5f9');
    mat.roughness = isRealShark ? 0.44 : 0.34;
    mat.metalness = isRealShark ? 0.06 : 0.1;
    mat.normalScale.setScalar(isRealShark ? 1.7 : 1.65);

    if (species.modelPattern === 'gold_metallic') {
      mat.color.set('#fde047');
      mat.metalness = 0.82;
      mat.roughness = 0.2;
      mat.emissive.set('#854d0e');
      mat.emissiveIntensity = 0.18;
      clearcoat = 1.0;
      iridescence = 0.52;
      customEnvMap = 2.0;
    } else if (species.modelPattern === 'megalodon') {
      mat.color.lerp(new THREE.Color('#8ea4bf'), 0.48);
      mat.roughness = 0.46;
      mat.metalness = 0.12;
      clearcoat = 0.72;
    } else if (species.modelPattern === 'tiger') {
      mat.color.lerp(new THREE.Color('#cbb694'), 0.36);
      mat.roughness = 0.52;
    } else if (species.modelPattern === 'mako') {
      mat.color.lerp(new THREE.Color('#60a5fa'), 0.38);
      mat.roughness = 0.36;
      mat.metalness = 0.22;
      clearcoat = 0.86;
      iridescence = 0.24;
    } else if (species.modelPattern === 'emerald_shark') {
      mat.color.lerp(new THREE.Color('#10b981'), 0.52);
      mat.emissive.set('#047857');
      mat.emissiveIntensity = 0.22;
      mat.metalness = 0.34;
      clearcoat = 0.9;
      iridescence = 0.45;
    } else if (species.modelPattern === 'obsidian_gold') {
      mat.color.lerp(new THREE.Color('#1f2937'), 0.6);
      mat.emissive.set('#f59e0b');
      mat.emissiveIntensity = 0.32;
      mat.metalness = 0.72;
      mat.roughness = 0.18;
      clearcoat = 1.0;
      customEnvMap = 2.2;
    } else if (species.modelPattern === 'chrome_mirror') {
      mat.color.set('#e2e8f0');
      mat.metalness = 0.92;
      mat.roughness = 0.09;
      mat.emissive.set('#0284c7');
      mat.emissiveIntensity = 0.14;
      clearcoat = 1.0;
      iridescence = 0.58;
      customEnvMap = 2.35;
    } else if (species.modelPattern === 'iridescent_pearl') {
      mat.color.lerp(new THREE.Color('#bae6fd'), 0.45);
      mat.metalness = 0.62;
      mat.roughness = 0.14;
      mat.emissive.set('#8b5cf6');
      mat.emissiveIntensity = 0.28;
      clearcoat = 1.0;
      iridescence = 0.88;
      customEnvMap = 2.2;
    } else if (species.modelPattern === 'neon_aurora') {
      mat.color.lerp(new THREE.Color('#67e8f9'), 0.42);
      mat.metalness = 0.42;
      mat.roughness = 0.2;
      mat.emissive.set('#0891b2');
      mat.emissiveIntensity = 0.28;
      clearcoat = 0.85;
      iridescence = 0.52;
      customEnvMap = 1.6;
    } else if (species.modelPattern === 'solar_phoenix') {
      mat.color.lerp(new THREE.Color('#eab308'), 0.42);
      mat.metalness = 0.5;
      mat.roughness = 0.2;
      mat.emissive.set('#ea580c');
      mat.emissiveIntensity = 0.24;
      clearcoat = 0.85;
      iridescence = 0.44;
      customEnvMap = 1.6;
    } else if (species.modelPattern === 'celestial_diamond') {
      mat.color.lerp(new THREE.Color('#e9d5ff'), 0.38);
      mat.metalness = 0.56;
      mat.roughness = 0.16;
      mat.emissive.set('#a21caf');
      mat.emissiveIntensity = 0.22;
      clearcoat = 0.88;
      iridescence = 0.62;
      customEnvMap = 1.7;
    } else if (species.modelPattern === 'crimson_inferno') {
      mat.color.lerp(new THREE.Color('#dc2626'), 0.46);
      mat.metalness = 0.4;
      mat.roughness = 0.24;
      mat.emissive.set('#b91c1c');
      mat.emissiveIntensity = 0.2;
      clearcoat = 0.8;
      customEnvMap = 1.5;
    } else if (species.modelPattern === 'cyber_abyss') {
      mat.color.lerp(new THREE.Color('#38bdf8'), 0.4);
      mat.metalness = 0.52;
      mat.roughness = 0.18;
      mat.emissive.set('#1d4ed8');
      mat.emissiveIntensity = 0.24;
      clearcoat = 0.85;
      iridescence = 0.48;
      customEnvMap = 1.6;
    } else if (species.modelPattern === 'sakura_koi') {
      mat.color.lerp(new THREE.Color('#fbcfe8'), 0.48);
      mat.emissive.set('#f472b6');
      mat.emissiveIntensity = 0.16;
      clearcoat = 0.95;
      iridescence = 0.52;
    } else if (species.modelPattern === 'sapphire_marlin') {
      mat.color.lerp(new THREE.Color('#38bdf8'), 0.48);
      mat.metalness = 0.48;
      mat.emissive.set('#0284c7');
      mat.emissiveIntensity = 0.24;
      clearcoat = 0.96;
    } else if (species.modelPattern === 'amethyst_betta') {
      mat.color.lerp(new THREE.Color('#c084fc'), 0.5);
      mat.metalness = 0.42;
      mat.emissive.set('#9333ea');
      mat.emissiveIntensity = 0.24;
      clearcoat = 1.0;
      iridescence = 0.78;
    } else if (species.modelPattern === 'rose_gold') {
      mat.color.lerp(new THREE.Color('#fda4af'), 0.52);
      mat.metalness = 0.68;
      mat.emissive.set('#e11d48');
      mat.emissiveIntensity = 0.2;
      clearcoat = 1.0;
    } else if (species.modelPattern === 'cobalt_viper') {
      mat.color.lerp(new THREE.Color('#3b82f6'), 0.5);
      mat.metalness = 0.54;
      mat.emissive.set('#0284c7');
      mat.emissiveIntensity = 0.34;
      clearcoat = 1.0;
    } else if (species.modelPattern === 'flame_angel') {
      mat.color.lerp(new THREE.Color('#fb923c'), 0.46);
      clearcoat = 0.92;
      iridescence = 0.46;
    } else if (species.modelPattern === 'kohaku_koi') {
      mat.color.lerp(new THREE.Color('#f87171'), 0.28);
      clearcoat = 0.94;
      iridescence = 0.38;
    } else if (species.modelPattern === 'ruby_betta') {
      mat.color.lerp(new THREE.Color('#f43f5e'), 0.46);
      mat.metalness = 0.38;
      mat.emissive.set('#881337');
      mat.emissiveIntensity = 0.16;
      clearcoat = 1.0;
      iridescence = 0.72;
    } else if (species.modelPattern === 'blue_marlin') {
      mat.color.lerp(new THREE.Color('#60a5fa'), 0.38);
      mat.metalness = 0.35;
      clearcoat = 0.94;
    } else if (species.modelPattern === 'black_clown') {
      mat.color.lerp(new THREE.Color('#475569'), 0.52);
    } else if (species.modelPattern === 'blacktip_shark') {
      mat.color.lerp(new THREE.Color('#e2e8f0'), 0.22);
    } else if (species.modelTint) {
      mat.color.lerp(new THREE.Color(species.modelTint), 0.42);
    } else if (species.modelPattern && species.modelPattern !== 'sunset_coral') {
      mat.color.lerp(pCol, 0.28);
    }

    if (species.emissiveColor && !species.modelPattern) {
      mat.emissive.set(species.emissiveColor);
      mat.emissiveIntensity = 0.08;
    }
    if (swimMode === 'jelly') {
      mat.transparent = true;
      mat.opacity = 0.72;
      mat.emissive.set(species.emissiveColor || species.primaryColor || '#7dd3fc');
      mat.emissiveIntensity = 0.18;
      clearcoat = 0.48;
      iridescence = 0.22;
    }

    if (isMobileDevice) {
      // Mobile skips PMREM environment map for GPU speed — clamp metalness so gold/chrome/obsidian fish NEVER render black!
      mat.metalness = Math.min(mat.metalness, 0.2);
      mat.roughness = Math.max(mat.roughness, 0.26);
      mat.metalnessMap = null;
      if (customEnvMap > 0 && mat.emissiveIntensity < 0.2) {
        mat.emissiveIntensity = 0.22;
      }
    }
    mat.clearcoat = isMobileDevice ? Math.min(clearcoat, 0.28) : clearcoat;
    mat.clearcoatRoughness = clearcoatRoughness;
    mat.iridescence = isMobileDevice ? 0 : Math.min(iridescence, 0.28);
    mat.iridescenceIOR = iridescenceIOR;
    mat.envMapIntensity = customEnvMap > 0 ? Math.min(customEnvMap, isMobileDevice ? 0.98 : 1.25) : isMobileDevice ? 0.82 : 1.02;
    mat.side = swimMode === 'jelly' ? THREE.DoubleSide : THREE.FrontSide;
    mat.needsUpdate = true;
    return mat;
  }

  const n = mat.name.toLowerCase();
  const isEye = n.includes('eye');
  const isLight = n.includes('light') || n.includes('belly') || n.includes('white') || n.includes('bottom');
  const isDark = n.includes('dark') || n.includes('stripe') || n.includes('spot');
  const isFin = n.includes('fin');
  const isTeeth = n.includes('teeth') || n.includes('tooth');
  const isGlow = n.includes('glow') || n.includes('lure');

  if (isEye) {
    mat.map = null;
    mat.color.set('#05080f');
    mat.roughness = 0.025;
    mat.metalness = 0.22;
    mat.clearcoat = 1.0;
    mat.clearcoatRoughness = 0.02;
    mat.envMapIntensity = 2.6;
    mat.emissive.set('#000000');
    mat.needsUpdate = true;
    return mat;
  }

  if (isTeeth) {
    mat.map = null;
    mat.color.set('#f8fafc');
    mat.roughness = 0.22;
    mat.metalness = 0.04;
    mat.clearcoat = 0.65;
    mat.clearcoatRoughness = 0.14;
    mat.needsUpdate = true;
    return mat;
  }

  // Never smear 2D canvas stripes across UV-less Quaternius fish slots!
  // Crisp, vivid per-slot coloring + wet clearcoat + pearlescent iridescence yields ultra-realistic fish!
  const pCol = new THREE.Color(species.primaryColor);
  const sCol = new THREE.Color(species.secondaryColor);

  let customEnvMap = 0;
  let clearcoat = isFin ? 0.65 : isLight ? 0.78 : 0.92;
  let clearcoatRoughness = isFin ? 0.14 : 0.08;
  let iridescence = isFin ? 0.38 : 0.32;
  let iridescenceIOR = 1.38;

  if (species.modelPattern === 'gold_metallic') {
    mat.map = null;
    mat.color.set(isLight ? '#fef9c3' : isDark ? '#b45309' : '#facc15');
    mat.metalness = 0.9;
    mat.roughness = 0.14;
    mat.emissive.set('#78350f');
    mat.emissiveIntensity = 0.2;
    clearcoat = 1.0;
    iridescence = 0.55;
    iridescenceIOR = 1.5;
    customEnvMap = 2.2;
  } else if (species.modelPattern === 'tiger') {
    mat.map = null;
    mat.color.set(isLight ? '#f4efe6' : isDark ? '#241a10' : '#8d7252');
    mat.metalness = 0.12;
    mat.roughness = isLight ? 0.26 : 0.2;
    clearcoat = 0.74;
    clearcoatRoughness = 0.14;
    iridescence = 0.16;
  } else if (species.modelPattern === 'mako') {
    mat.map = null;
    mat.color.set(isLight ? '#f8fafc' : isDark ? '#0c2752' : '#0284c7');
    mat.metalness = 0.32;
    mat.roughness = 0.14;
    clearcoat = 0.92;
    iridescence = 0.36;
    customEnvMap = 1.9;
  } else if (species.modelPattern === 'megalodon') {
    mat.map = null;
    mat.color.set(isLight ? '#e2e8f0' : isDark ? '#0d1526' : '#3a4e66');
    mat.metalness = 0.22;
    mat.roughness = 0.22;
    mat.emissive.set('#0c4a6e');
    mat.emissiveIntensity = 0.12;
    clearcoat = 0.78;
    clearcoatRoughness = 0.14;
    iridescence = 0.2;
  } else if (species.modelPattern === 'blacktip_shark') {
    mat.map = null;
    mat.color.set(isLight ? '#f8fafc' : isDark || isFin ? '#111827' : '#8d8676');
    mat.metalness = 0.14;
    mat.roughness = 0.2;
    clearcoat = 0.78;
    iridescence = 0.16;
  } else if (species.modelPattern === 'black_clown') {
    mat.map = null;
    mat.color.set(isLight ? '#ffffff' : isFin ? '#f97316' : '#111827');
    mat.metalness = 0.14;
    mat.roughness = 0.14;
    clearcoat = 0.95;
    iridescence = 0.35;
  } else if (species.modelPattern === 'flame_angel') {
    mat.map = null;
    mat.color.set(isDark ? '#1e3a8a' : isFin ? '#2563eb' : isLight ? '#fde047' : '#ff5a1f');
    mat.metalness = 0.2;
    mat.roughness = 0.14;
    clearcoat = 0.94;
    iridescence = 0.52;
  } else if (species.modelPattern === 'kohaku_koi') {
    mat.map = null;
    mat.color.set(isDark ? '#dc2626' : isFin ? '#fff7ed' : isLight ? '#ffffff' : '#ef4444');
    mat.metalness = 0.14;
    mat.roughness = 0.15;
    clearcoat = 0.96;
    iridescence = 0.42;
  } else if (species.modelPattern === 'ruby_betta') {
    mat.map = null;
    mat.color.set(isFin ? '#e11d48' : isDark ? '#3b0764' : isLight ? '#60a5fa' : '#dc2626');
    mat.metalness = 0.48;
    mat.roughness = 0.12;
    mat.emissive.set('#881337');
    mat.emissiveIntensity = 0.16;
    clearcoat = 1.0;
    iridescence = 0.78;
    iridescenceIOR = 1.46;
  } else if (species.modelPattern === 'regal_butterfly') {
    mat.map = null;
    mat.color.set(isDark ? '#1e3a8a' : isLight ? '#ffffff' : isFin ? '#f59e0b' : '#facc15');
    mat.metalness = 0.18;
    mat.roughness = 0.15;
    clearcoat = 0.92;
    iridescence = 0.48;
  } else if (species.modelPattern === 'blue_marlin') {
    mat.map = null;
    mat.color.set(isLight ? '#f1f5f9' : isDark ? '#172554' : isFin ? '#0284c7' : '#2563eb');
    mat.metalness = 0.46;
    mat.roughness = 0.12;
    clearcoat = 0.96;
    iridescence = 0.62;
    customEnvMap = 1.95;
  } else if (species.modelPattern === 'chrome_mirror') {
    mat.map = null;
    mat.color.set(isLight ? '#ffffff' : isDark ? '#64748b' : isFin ? '#bae6fd' : '#e2e8f0');
    mat.metalness = 0.96;
    mat.roughness = 0.05;
    mat.emissive.set('#0284c7');
    mat.emissiveIntensity = isFin ? 0.28 : 0.12;
    clearcoat = 1.0;
    iridescence = 0.65;
    customEnvMap = 2.5;
  } else if (species.modelPattern === 'iridescent_pearl') {
    mat.map = null;
    mat.color.set(isLight ? '#f8fafc' : isDark ? '#a855f7' : isFin ? '#f472b6' : '#7dd3fc');
    mat.metalness = 0.82;
    mat.roughness = 0.07;
    mat.emissive.set(isDark ? '#7e22ce' : isFin ? '#db2777' : '#06b6d4');
    mat.emissiveIntensity = 0.28;
    clearcoat = 1.0;
    iridescence = 0.95;
    iridescenceIOR = 1.48;
    customEnvMap = 2.35;
  } else if (species.modelPattern === 'neon_aurora') {
    mat.map = null;
    mat.color.set(isLight ? '#e0faff' : isDark ? '#7e22ce' : isFin ? '#c084fc' : '#22d3ee');
    mat.metalness = 0.72;
    mat.roughness = 0.08;
    mat.emissive.set(isFin || isDark ? '#a855f7' : '#06b6d4');
    mat.emissiveIntensity = isFin ? 1.1 : 0.62;
    clearcoat = 1.0;
    iridescence = 0.9;
    customEnvMap = 2.45;
  } else if (species.modelPattern === 'solar_phoenix') {
    mat.map = null;
    mat.color.set(isLight ? '#fef9c3' : isDark ? '#c2410c' : isFin ? '#fb923c' : '#facc15');
    mat.metalness = 0.82;
    mat.roughness = 0.09;
    mat.emissive.set(isFin ? '#f97316' : '#eab308');
    mat.emissiveIntensity = isFin ? 1.15 : 0.58;
    clearcoat = 1.0;
    iridescence = 0.82;
    customEnvMap = 2.4;
  } else if (species.modelPattern === 'celestial_diamond') {
    mat.map = null;
    mat.color.set(isLight ? '#ffffff' : isDark ? '#9333ea' : isFin ? '#e879f9' : '#e0f2fe');
    mat.metalness = 0.9;
    mat.roughness = 0.05;
    mat.emissive.set(isFin ? '#d946ef' : '#38bdf8');
    mat.emissiveIntensity = isFin ? 1.25 : 0.55;
    clearcoat = 1.0;
    iridescence = 1.0;
    iridescenceIOR = 1.52;
    customEnvMap = 2.6;
  } else if (species.modelPattern === 'crimson_inferno') {
    mat.map = null;
    mat.color.set(isLight ? '#fed7aa' : isDark ? '#0f172a' : isFin ? '#f97316' : '#991b1b');
    mat.metalness = 0.76;
    mat.roughness = 0.12;
    mat.emissive.set(isFin || isLight ? '#fb923c' : '#dc2626');
    mat.emissiveIntensity = isFin ? 1.25 : 0.48;
    clearcoat = 0.95;
    iridescence = 0.65;
    customEnvMap = 2.25;
  } else if (species.modelPattern === 'cyber_abyss') {
    mat.map = null;
    mat.color.set(isLight ? '#bae6fd' : isDark ? '#0b1930' : isFin ? '#22d3ee' : '#1d4ed8');
    mat.metalness = 0.85;
    mat.roughness = 0.07;
    mat.emissive.set(isFin ? '#38bdf8' : '#4f46e5');
    mat.emissiveIntensity = isFin ? 1.2 : 0.6;
    clearcoat = 1.0;
    iridescence = 0.88;
    customEnvMap = 2.5;
  } else if (species.modelPattern === 'sakura_koi') {
    mat.map = null;
    mat.color.set(isLight ? '#fff1f2' : isDark ? '#be123c' : isFin ? '#fbcfe8' : '#f472b6');
    mat.metalness = 0.24;
    mat.roughness = 0.12;
    mat.emissive.set('#f472b6');
    mat.emissiveIntensity = isFin ? 0.35 : 0.12;
    clearcoat = 1.0;
    iridescence = 0.68;
  } else if (species.modelPattern === 'sapphire_marlin') {
    mat.map = null;
    mat.color.set(isLight ? '#e0f2fe' : isDark ? '#0c194a' : isFin ? '#38bdf8' : '#1d4ed8');
    mat.metalness = 0.72;
    mat.roughness = 0.08;
    mat.emissive.set('#0284c7');
    mat.emissiveIntensity = isFin ? 0.65 : 0.24;
    clearcoat = 1.0;
    iridescence = 0.78;
    customEnvMap = 2.3;
  } else if (species.modelPattern === 'emerald_shark') {
    mat.map = null;
    mat.color.set(isLight ? '#ecfdf5' : isDark ? '#022c22' : isFin ? '#10b981' : '#047857');
    mat.metalness = 0.52;
    mat.roughness = 0.14;
    mat.emissive.set('#059669');
    mat.emissiveIntensity = isFin ? 0.55 : 0.16;
    clearcoat = 0.95;
    iridescence = 0.62;
    customEnvMap = 2.1;
  } else if (species.modelPattern === 'amethyst_betta') {
    mat.map = null;
    mat.color.set(isLight ? '#f3e8ff' : isDark ? '#3b0764' : isFin ? '#c084fc' : '#9333ea');
    mat.metalness = 0.56;
    mat.roughness = 0.1;
    mat.emissive.set('#a855f7');
    mat.emissiveIntensity = isFin ? 0.65 : 0.22;
    clearcoat = 1.0;
    iridescence = 0.88;
  } else if (species.modelPattern === 'obsidian_gold') {
    mat.map = null;
    mat.color.set(isLight ? '#fde047' : isFin ? '#f59e0b' : isDark ? '#090d16' : '#111827');
    mat.metalness = isLight || isFin ? 0.94 : 0.65;
    mat.roughness = 0.08;
    mat.emissive.set(isFin || isLight ? '#d97706' : '#0f172a');
    mat.emissiveIntensity = isFin || isLight ? 0.85 : 0.1;
    clearcoat = 1.0;
    iridescence = 0.62;
    customEnvMap = 2.45;
  } else if (species.modelPattern === 'rose_gold') {
    mat.map = null;
    mat.color.set(isLight ? '#ffe4e6' : isDark ? '#9f1239' : isFin ? '#fda4af' : '#fb7185');
    mat.metalness = 0.82;
    mat.roughness = 0.1;
    mat.emissive.set('#e11d48');
    mat.emissiveIntensity = isFin ? 0.45 : 0.18;
    clearcoat = 1.0;
    iridescence = 0.72;
    customEnvMap = 2.3;
  } else if (species.modelPattern === 'sunset_coral') {
    mat.map = null;
    mat.color.set(isLight ? '#fef08a' : isDark ? '#9a3412' : isFin ? '#fb7185' : '#f97316');
    mat.metalness = 0.22;
    mat.roughness = 0.14;
    mat.emissive.set('#ea580c');
    mat.emissiveIntensity = 0.18;
    clearcoat = 0.95;
    iridescence = 0.56;
  } else if (species.modelPattern === 'cobalt_viper') {
    mat.map = null;
    mat.color.set(isLight ? '#bae6fd' : isDark ? '#0f172a' : isFin ? '#22d3ee' : '#2563eb');
    mat.metalness = 0.64;
    mat.roughness = 0.1;
    mat.emissive.set('#0284c7');
    mat.emissiveIntensity = isFin ? 0.75 : 0.24;
    clearcoat = 1.0;
    iridescence = 0.72;
    customEnvMap = 2.2;
  } else {
    // Preserve native GLB material colors with natural aquatic realism (avoid cartoony neon saturation!)
    const hsl = { h: 0, s: 0, l: 0 };
    mat.color.getHSL(hsl);
    if (hsl.l > 0.02 && hsl.l < 0.78) {
      mat.color.setHSL(hsl.h, Math.min(0.84, hsl.s * 1.08), Math.min(0.64, hsl.l * 1.12));
    }
    if (species.modelTint) {
      mat.color.lerp(new THREE.Color(species.modelTint), 0.34);
    } else if (isFin && species.secondaryColor) {
      mat.color.lerp(sCol, 0.18);
    } else if (!isLight && !isDark && hsl.s < 0.05) {
      mat.color.lerp(pCol, 0.25);
    }
    mat.metalness = isFin ? 0.08 : isLight ? 0.05 : 0.08;
    mat.roughness = isFin ? 0.36 : 0.42;
    iridescence = isFin ? 0.1 : 0.06;
  }

  // Subtle translucent silky fins on non-shark reef species for true living-glass appearance
  if (isFin && !species.isShark && !species.emissiveColor) {
    mat.transparent = true;
    mat.opacity = 0.86;
  }

  if (species.emissiveColor && (isGlow || (isLight && !customEnvMap))) {
    mat.emissive.set(species.emissiveColor);
    mat.emissiveIntensity = isGlow ? 0.95 : 0.1;
  } else if (!species.modelPattern) {
    mat.emissive = mat.color.clone().multiplyScalar(0.04);
    mat.emissiveIntensity = 1.0;
  }

  if (isMobileDevice) {
    // Keep non-textured metallic/gold Quaternius slots vivid when mobile skips PMREM envMap
    mat.metalness = Math.min(mat.metalness, 0.2);
    mat.roughness = Math.max(mat.roughness, 0.26);
    if (customEnvMap > 0 && mat.emissiveIntensity < 0.22) {
      mat.emissiveIntensity = 0.24;
    }
  }
  mat.clearcoat = isMobileDevice ? Math.min(clearcoat, 0.22) : Math.min(clearcoat, 0.42);
  mat.clearcoatRoughness = Math.max(clearcoatRoughness, 0.24);
  mat.iridescence = isMobileDevice ? 0 : Math.min(iridescence, 0.18);
  mat.iridescenceIOR = iridescenceIOR;
  mat.envMapIntensity = customEnvMap > 0 ? Math.min(customEnvMap, isMobileDevice ? 1.05 : 1.35) : isMobileDevice ? 0.88 : 1.15;
  mat.side = isMobileDevice ? THREE.FrontSide : THREE.DoubleSide;
  mat.needsUpdate = true;
  return mat;
}

export function loadFishTemplate(modelFile: string): Promise<LoadedFishTemplate> {
  if (modelFile.startsWith('procedural:')) {
    return Promise.resolve({
      gltf: null,
      procedural: true,
      normScale: 1,
      centerOffset: new THREE.Vector3(),
    });
  }
  const resolvedUrl = assetUrl(modelFile);
  let promise = templateCache.get(resolvedUrl);
  if (!promise) {
    promise = fetchModelArrayBuffer(resolvedUrl)
      .then(
        (arrayBuf) =>
          new Promise<LoadedFishTemplate>((resolve, reject) => {
            const basePath = resolvedUrl.slice(0, resolvedUrl.lastIndexOf('/') + 1);
            loader.parse(
              arrayBuf,
              basePath,
              (gltf) => {
                // PolyAqua GLBs store nose along +X (and occasionally node rotation/alphaMode=BLEND metadata).
                // Bake node world matrix * rotateY(-PI/2) into vertices so nose is +Z in shader space!
                const isPolyAqua =
                  modelFile.toLowerCase().includes('/pa_') ||
                  modelFile.toLowerCase().startsWith('pa_');
                if (isPolyAqua) {
                  gltf.scene.updateMatrixWorld(true);
                  const rotToZ = new THREE.Matrix4().makeRotationY(-Math.PI / 2);
                  const bakedGroup = new THREE.Group();
                  const meshes: THREE.Mesh[] = [];
                  gltf.scene.traverse((obj) => {
                    if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
                  });
                  for (const mesh of meshes) {
                    const bakedGeo = mesh.geometry.clone();
                    const bakeMat = rotToZ.clone().multiply(mesh.matrixWorld);
                    bakedGeo.applyMatrix4(bakeMat);
                    const hasColorAttr = Boolean(bakedGeo.attributes?.color);
                    const fixMat = (m: THREE.Material) => {
                      const sm = m as THREE.MeshStandardMaterial;
                      if (sm.isMeshStandardMaterial) {
                        const clonedMat = sm.clone();
                        // PolyAqua tags solid GLBs with alphaMode=BLEND for its custom shader; render opaque & flicker-free in Three.js
                        clonedMat.transparent = false;
                        clonedMat.depthWrite = true;
                        clonedMat.opacity = 1;
                        if (hasColorAttr && !clonedMat.map) {
                          clonedMat.vertexColors = true;
                        }
                        return clonedMat;
                      }
                      return m;
                    };
                    const newMat = Array.isArray(mesh.material)
                      ? mesh.material.map(fixMat)
                      : fixMat(mesh.material);
                    const bakedMesh = new THREE.Mesh(bakedGeo, newMat);
                    bakedMesh.name = mesh.name;
                    bakedGroup.add(bakedMesh);
                  }
                  gltf.scene = bakedGroup;
                }

                // Only run CPU normal welding on low-poly Quaternius meshes — high-poly Mint PBR meshes are already sculpted smooth!
                const smoothed = new Set<THREE.BufferGeometry>();
                gltf.scene.traverse((obj) => {
                  if ((obj as THREE.Mesh).isMesh) {
                    const mesh = obj as THREE.Mesh;
                    const posAttr = mesh.geometry?.attributes?.position;
                    if (mesh.geometry && !smoothed.has(mesh.geometry) && posAttr && posAttr.count <= 4500) {
                      smoothed.add(mesh.geometry);
                      smoothGeometryNormals(mesh.geometry);
                    }
                  }
                });

                gltf.scene.updateMatrixWorld(true);
                const box = new THREE.Box3().setFromObject(gltf.scene);
                const size = new THREE.Vector3();
                const center = new THREE.Vector3();
                box.getSize(size);
                box.getCenter(center);
                const maxDim = Math.max(0.001, size.x, size.y, size.z);
                resolve({
                  gltf,
                  normScale: 1.0 / maxDim,
                  centerOffset: center.negate(),
                  size,
                } as LoadedFishTemplate);
              },
              reject
            );
          })
      )
      .catch((err) => {
        templateCache.delete(resolvedUrl);
        throw err;
      });
    templateCache.set(resolvedUrl, promise);
  }
  return promise;
}

export function buildFishRig(
  tpl: LoadedFishTemplate,
  species: FishSpecies,
  worldScale: number,
  castShadow: boolean,
  forThumbnail = false
): FishRigInstance {
  if (tpl.procedural || !tpl.gltf) {
    const proc = buildProceduralApexRig(species, worldScale, castShadow);
    return {
      root: proc.root,
      inner: proc.inner,
      mixer: null,
      customUpdate: proc.update,
      updateMotion: proc.update,
      actions: {},
      currentAction: null,
    };
  }

  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);

  const cloned = SkeletonUtils.clone(tpl.gltf.scene) as THREE.Object3D;
  const clips = tpl.gltf.animations || [];
  const useSwimShader = clips.length === 0 && !forThumbnail;
  const swimMode: SwimShaderMode = useSwimShader ? getSwimShaderMode(species) : 'none';
  const tplSize = (tpl as LoadedFishTemplate & { size?: THREE.Vector3 }).size;
  const swimUniforms: SwimUniforms = {
    uSwimPhase: { value: Math.random() * Math.PI * 2 },
    uSwimAmp: { value: 1.0 },
    uTurnBend: { value: 0.0 },
    uBodyHalfZ: { value: tplSize ? Math.max(0.25, tplSize.z * 0.5) : 0.95 },
    uWingHalfX: { value: tplSize ? Math.max(0.25, tplSize.x * 0.5) : 0.95 },
  };

  cloned.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) =>
          (m as THREE.MeshStandardMaterial).isMeshStandardMaterial
            ? upgradeToRealisticFishMaterial(m as THREE.MeshStandardMaterial, species, swimMode, swimUniforms, forThumbnail)
            : m.clone()
        );
      } else if (mesh.material) {
        mesh.material = (mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial
          ? upgradeToRealisticFishMaterial(mesh.material as THREE.MeshStandardMaterial, species, swimMode, swimUniforms, forThumbnail)
          : mesh.material.clone();
      }
    }
  });

  const s = tpl.normScale * worldScale;
  const sharkSlimX = species.isShark ? 0.86 : 1.0;
  const sharkSlimY = species.isShark ? 0.91 : 1.0;
  const sharkLongZ = species.isShark ? 1.07 : 1.0;
  const pitchFix = getModelPitchFix(species.modelFile);
  if (pitchFix !== 0) {
    // Rotate centered mesh into level +Z swimming plane while keeping vertex-shader X slither strictly lateral
    const levelPivot = new THREE.Group();
    cloned.scale.set(s * sharkSlimX, s * sharkSlimY, s * sharkLongZ);
    cloned.position.copy(tpl.centerOffset).multiplyScalar(s);
    levelPivot.rotation.x = pitchFix;
    levelPivot.add(cloned);
    inner.add(levelPivot);
  } else {
    cloned.scale.set(s * sharkSlimX, s * sharkSlimY, s * sharkLongZ);
    cloned.position.copy(tpl.centerOffset).multiplyScalar(s);
    inner.add(cloned);
  }
  const baseYaw = species.modelForwardYaw ?? 0;
  inner.rotation.y = baseYaw;

  let mixer: THREE.AnimationMixer | null = null;
  const actions: FishRigInstance['actions'] = {};

  if (clips.length > 0) {
    mixer = new THREE.AnimationMixer(cloned);
    const findClip = (keys: string[]) =>
      clips.find((c) => keys.some((k) => c.name.toLowerCase().includes(k)));

    const normalClip = findClip(['swimming_normal', 'swim', 'idle']) ?? clips[0];
    const fastClip = findClip(['swimming_fast', 'swimming_impulse']) ?? normalClip;
    const attackClip = findClip(['attack']);
    const deathClip = findClip(['death']);

    if (normalClip) {
      actions.normal = mixer.clipAction(normalClip);
      actions.normal.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (fastClip) {
      actions.fast = mixer.clipAction(fastClip);
      actions.fast.setLoop(THREE.LoopRepeat, Infinity);
      if (fastClip === normalClip) actions.fast.timeScale = 1.6;
    }
    if (attackClip) {
      actions.attack = mixer.clipAction(attackClip);
      actions.attack.setLoop(THREE.LoopOnce, 1);
      actions.attack.clampWhenFinished = false;
    }
    if (deathClip) {
      actions.death = mixer.clipAction(deathClip);
      actions.death.setLoop(THREE.LoopOnce, 1);
      actions.death.clampWhenFinished = true;
    }

    if (actions.normal) {
      actions.normal.play();
      actions.normal.time = Math.random() * normalClip.duration;
    }
  }

  let breathPhase = Math.random() * Math.PI * 2;
  let flexYaw = 0;
  let eatPitch = 0;
  let smoothedRate = 1.0;

  const rig: FishRigInstance = {
    root,
    inner,
    mixer,
    actions,
    currentAction: actions.normal ?? null,
    updateMotion(
      dt: number,
      speedRatio = 1,
      turnRate = 0,
      animState: FishAnimState = 'swim'
    ) {
      const clampedDt = Math.min(Math.max(dt, 0.001), 0.1);
      const isResting = animState === 'rest' || animState === 'idle';
      const isBurst = animState === 'chase' || animState === 'flee' || animState === 'attack';
      const isEating = animState === 'eat' || animState === 'attack';

      // Smoothly modulate swim frequency & amplitude with real velocity & behavioral state
      const targetRate = isResting
        ? 0.42
        : animState === 'attack'
        ? 1.72
        : isBurst
        ? Math.max(1.32, Math.min(2.0, speedRatio * 1.22))
        : animState === 'eat'
        ? 1.38
        : Math.max(0.65, Math.min(1.42, speedRatio));
      smoothedRate = THREE.MathUtils.lerp(smoothedRate, targetRate, Math.min(1, clampedDt * 6));

      if (rig.mixer) {
        if (animState !== 'attack') {
          playRigAction(rig, isBurst ? 'fast' : 'normal');
        }
        rig.mixer.update(clampedDt * smoothedRate);
      }

      if (useSwimShader) {
        const baseFreq =
          swimMode === 'wing'
            ? 2.6
            : swimMode === 'turtle'
            ? 2.35
            : swimMode === 'octopus'
            ? 3.1
            : swimMode === 'vertical'
            ? 4.1
            : swimMode === 'jelly'
            ? 2.2
            : swimMode === 'eel'
            ? 7.8
            : species.isShark
            ? 4.4
            : 6.2;
        swimUniforms.uSwimPhase.value += clampedDt * baseFreq * smoothedRate;
        const targetAmp = isResting ? 0.35 : isBurst ? 1.48 : 0.95;
        swimUniforms.uSwimAmp.value = THREE.MathUtils.lerp(
          swimUniforms.uSwimAmp.value,
          targetAmp,
          Math.min(1, clampedDt * 6)
        );
        swimUniforms.uTurnBend.value = THREE.MathUtils.lerp(
          swimUniforms.uTurnBend.value,
          THREE.MathUtils.clamp(-turnRate, -1.1, 1.1),
          Math.min(1, clampedDt * 7)
        );
      }

      // Rhythmic living gill-breathing pulse + natural turn-flex yaw + eating chomp pitch
      breathPhase += clampedDt * (isResting ? 1.55 : isBurst ? 4.3 : 2.5);
      const breath = Math.sin(breathPhase);
      const targetFlex = useSwimShader
        ? THREE.MathUtils.clamp(-turnRate * 0.1, -0.1, 0.1)
        : THREE.MathUtils.clamp(-turnRate * 0.22, -0.22, 0.22);
      flexYaw = THREE.MathUtils.lerp(flexYaw, targetFlex, Math.min(1, clampedDt * 7));
      const targetEatPitch = isEating ? Math.sin(breathPhase * 2.1) * 0.08 : 0;
      eatPitch = THREE.MathUtils.lerp(eatPitch, targetEatPitch, Math.min(1, clampedDt * 10));

      const breathX = 1 + breath * (isResting ? 0.006 : isBurst ? 0.012 : 0.008);
      const lungeZ = isEating ? 1 + Math.max(0, Math.sin(breathPhase * 2.4)) * 0.032 : 1;
      inner.scale.set(breathX, 1 - (breathX - 1) * 0.3, lungeZ);
      inner.rotation.y = baseYaw + flexYaw;
      inner.rotation.x = eatPitch;
      inner.position.y = Math.sin(breathPhase * 0.55) * (isResting ? 0.035 : swimMode === 'jelly' ? 0.08 : 0.018);
    },
  };

  return rig;
}

/**
 * Applies a realistic half-eaten / lifeless carcass look to a dead fish rig.
 */
export function styleRigAsCarcass(rig: FishRigInstance, cause: 'shark' | 'starvation' | 'fight'): void {
  rig.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => {
        if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const sm = mat as THREE.MeshStandardMaterial;
          const hsl = { h: 0, s: 0, l: 0 };
          sm.color.getHSL(hsl);
          sm.color.setHSL(hsl.h, hsl.s * 0.28, Math.max(0.32, hsl.l * 0.78));
          sm.emissive = new THREE.Color(
            cause === 'shark' ? '#7f1d1d' : cause === 'fight' ? '#881337' : '#1e293b'
          );
          sm.emissiveIntensity = cause === 'shark' ? 0.35 : cause === 'fight' ? 0.22 : 0.12;
          sm.roughness = 0.88;
          sm.metalness = 0.0;
          if ((sm as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
            const pm = sm as THREE.MeshPhysicalMaterial;
            pm.clearcoat = 0;
            pm.iridescence = 0;
          }
          sm.needsUpdate = true;
        }
      });
    }
  });

  if (cause === 'shark') {
    // Visual half-eaten bite chunk missing effect + subtle dark crimson bite sphere
    rig.inner.scale.set(0.95, 0.88, 0.74);
    const biteMark = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshStandardMaterial({
        color: '#991b1b',
        roughness: 0.72,
        emissive: '#450a0a',
        emissiveIntensity: 0.4,
      })
    );
    biteMark.position.set(0.08, 0.06, -0.35);
    biteMark.scale.set(0.75, 0.9, 0.85);
    rig.root.add(biteMark);
  }
  playRigAction(rig, 'death');
  rig.mixer?.update(0.9);
}

export function playRigAction(
  rig: FishRigInstance,
  mode: 'normal' | 'fast' | 'attack' | 'death'
): void {
  const next = rig.actions[mode] ?? rig.actions.normal;
  if (!next || next === rig.currentAction) return;
  const prev = rig.currentAction;
  next.reset();
  if (mode === 'attack') {
    next.setEffectiveTimeScale(1.45);
    next.fadeIn(0.08).play();
  } else if (mode === 'death') {
    next.fadeIn(0.18).play();
  } else {
    next.fadeIn(0.22).play();
  }
  if (prev) prev.fadeOut(mode === 'attack' ? 0.08 : 0.22);
  rig.currentAction = next;
}

// --- Shared single-context offscreen 3D thumbnail studio (reuses main aquarium WebGLRenderer!) ---
let thumbScene: THREE.Scene | null = null;
let thumbCam: THREE.PerspectiveCamera | null = null;
let thumbQueueRunning = false;
const thumbQueue: FishSpecies[] = [];
const queuedIds = new Set<string>();

function ensureThumbScene(): boolean {
  const tw = isMobileDevice ? 168 : 224;
  const th = isMobileDevice ? 112 : 148;
  if (!thumbScene) {
    thumbScene = new THREE.Scene();
    thumbScene.add(new THREE.AmbientLight(0xeef8ff, 0.92));
    thumbScene.add(new THREE.HemisphereLight(0xe0f7ff, 0x286f8c, 1.85));
    const key = new THREE.DirectionalLight(0xfff7e6, 2.35);
    key.position.set(3.2, 2.4, 2.2);
    thumbScene.add(key);
    const fill = new THREE.DirectionalLight(0xbae6fd, 1.3);
    fill.position.set(2.2, -0.4, 3.0);
    thumbScene.add(fill);
    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.95);
    rim.position.set(-2.6, 1.2, -2.0);
    thumbScene.add(rim);
  }
  if (!thumbCam) {
    thumbCam = new THREE.PerspectiveCamera(32, tw / th, 0.1, 20);
  }
  return true;
}

async function processThumbQueue() {
  if (thumbQueueRunning) return;
  thumbQueueRunning = true;
  const tw = isMobileDevice ? 168 : 224;
  const th = isMobileDevice ? 112 : 148;
  while (thumbQueue.length > 0) {
    const sp = thumbQueue.shift()!;
    queuedIds.delete(sp.id);
    if (thumbnailCache.has(sp.id)) continue;
    const persistKey = `fish:${sp.id}`;
    const persisted = await getPersistedThumbnail(persistKey);
    if (persisted) {
      thumbnailCache.set(sp.id, persisted);
      const subs = thumbnailListeners.get(sp.id);
      if (subs) {
        subs.forEach((cb) => cb(persisted));
        thumbnailListeners.delete(sp.id);
      }
      continue;
    }
    let rig: FishRigInstance | null = null;
    try {
      ensureThumbScene();
      const tpl = await loadFishTemplate(sp.modelFile);
      if (!thumbScene || !thumbCam) break;
      rig = buildFishRig(tpl, sp, 1.26, false, true);
      if (rig.mixer && rig.actions.normal) {
        rig.actions.normal.time = 0.25;
        rig.mixer.update(0.01);
      }
      if (rig.customUpdate) {
        rig.customUpdate(0.18, 1);
      }

      if (sp.id.includes('manta') || sp.id.includes('eagle_ray')) {
        thumbCam.position.set(1.75, 1.05, 1.25);
        thumbCam.lookAt(0, 0, 0);
        rig.root.rotation.set(0.12, 0.35, -0.08);
      } else if (sp.id.includes('jellyfish')) {
        thumbCam.position.set(2.05, -0.1, 0.42);
        thumbCam.lookAt(0, -0.12, 0);
        rig.root.rotation.set(0.08, 0.2, 0);
      } else if (sp.modelFile.startsWith('procedural:')) {
        thumbCam.position.set(2.15, 0.25, 0.45);
        thumbCam.lookAt(0, 0, 0);
        rig.root.rotation.set(0, 0.28, 0);
      } else {
        thumbCam.position.set(2.15, 0.2, 0.28);
        thumbCam.lookAt(0, 0, 0);
        rig.root.rotation.set(0, 0.1, 0);
      }

      thumbScene.add(rig.root);
      const dataUrl = await renderSharedThumbnail(thumbScene, thumbCam, tw, th);
      thumbScene.remove(rig.root);

      if (dataUrl && dataUrl.length > 400) {
        thumbnailCache.set(sp.id, dataUrl);
        savePersistedThumbnail(`fish:${sp.id}`, dataUrl);
        const subs = thumbnailListeners.get(sp.id);
        if (subs) {
          subs.forEach((cb) => cb(dataUrl));
          thumbnailListeners.delete(sp.id);
        }
      }
    } catch {
      // ignore failed thumbnail gracefully — fallback stays visible
    } finally {
      if (rig) {
        if (thumbScene) thumbScene.remove(rig.root);
        rig.root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
            else m.material?.dispose();
          }
        });
      }
    }
  }
  thumbQueueRunning = false;
}

export function getCachedFishThumbnail(speciesId: string): string | null {
  const mem = thumbnailCache.get(speciesId);
  if (mem) return mem;
  const persisted = getPersistedThumbnailSync(`fish:${speciesId}`);
  if (persisted) {
    thumbnailCache.set(speciesId, persisted);
    return persisted;
  }
  return null;
}

export function subscribeFishThumbnail(
  species: FishSpecies,
  cb: (url: string) => void
): () => void {
  const existing = getCachedFishThumbnail(species.id);
  if (existing) {
    cb(existing);
    return () => {};
  }
  let set = thumbnailListeners.get(species.id);
  if (!set) {
    set = new Set();
    thumbnailListeners.set(species.id, set);
  }
  set.add(cb);

  if (!queuedIds.has(species.id)) {
    queuedIds.add(species.id);
    thumbQueue.push(species);
    void processThumbQueue();
  }

  return () => {
    thumbnailListeners.get(species.id)?.delete(cb);
  };
}
