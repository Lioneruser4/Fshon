import * as THREE from 'three';
import { FishSpecies } from './types';

export type FishAnimState =
  | 'idle'
  | 'rest'
  | 'swim'
  | 'turn'
  | 'chase'
  | 'flee'
  | 'eat'
  | 'attack';

export interface ProceduralFishRig {
  root: THREE.Group;
  inner: THREE.Group;
  update: (
    dt: number,
    speedMult?: number,
    turnRate?: number,
    animState?: FishAnimState
  ) => void;
}

const isMobileDevice =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.innerWidth <= 900));

const patternTexCache = new Map<string, THREE.CanvasTexture>();
let cachedScaleBump: THREE.CanvasTexture | null = null;
let cachedSkinBump: THREE.CanvasTexture | null = null;

/** Procedural overlapping fish-scale bump texture so light catches individual curved scales. */
export function getScaleBumpTexture(): THREE.CanvasTexture {
  if (cachedScaleBump) return cachedScaleBump;
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#555555';
  ctx.fillRect(0, 0, w, h);

  const rx = 18;
  const ry = 16;
  for (let row = -1; row < h / ry + 2; row++) {
    const cy = row * ry;
    const xOff = (row % 2) * (rx * 0.5);
    for (let col = -1; col < w / rx + 2; col++) {
      const cx = col * rx + xOff;
      const grad = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, rx * 0.62);
      grad.addColorStop(0, '#f2f2f2');
      grad.addColorStop(0.62, '#a8a8a8');
      grad.addColorStop(0.9, '#3a3a3a');
      grad.addColorStop(1, '#1a1a1a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rx * 0.58, -Math.PI * 0.58, Math.PI * 0.58);
      ctx.quadraticCurveTo(cx - rx * 0.35, cy, cx - rx * 0.14, cy - rx * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  cachedScaleBump = tex;
  return tex;
}

/** Subtle dermal-denticle / velvety marine skin bump texture for sharks, orcas & rays. */
export function getSkinBumpTexture(): THREE.CanvasTexture {
  if (cachedSkinBump) return cachedSkinBump;
  const w = 128;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 110 + Math.floor(rand() * 38);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  cachedSkinBump = tex;
  return tex;
}

function drawSubtleScales(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stepX: number,
  stepY: number,
  strokeStyle: string,
  highlightStyle: string,
  lineWidth = 1.4
) {
  ctx.lineWidth = lineWidth;
  for (let y = 0; y < h + stepY; y += stepY) {
    const off = ((y / stepY) % 2) * (stepX * 0.5);
    for (let x = -stepX; x < w + stepX; x += stepX) {
      ctx.fillStyle = highlightStyle;
      ctx.beginPath();
      ctx.arc(x + off, y, stepX * 0.44, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.fill();
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();
    }
  }
}

export function getPatternTexture(pattern: NonNullable<FishSpecies['modelPattern']>): THREE.CanvasTexture {
  const cached = patternTexCache.get(pattern);
  if (cached) return cached;

  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  if (pattern === 'tiger') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#4a3723');
    g.addColorStop(0.45, '#7e6240');
    g.addColorStop(0.72, '#b9a384');
    g.addColorStop(1, '#ede4d3');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) {
      const x = 28 + i * 31;
      const barH = 74 + (i % 3) * 20;
      const bg = ctx.createLinearGradient(x, 0, x, barH * 1.5);
      bg.addColorStop(0, 'rgba(24, 15, 8, 0.85)');
      bg.addColorStop(0.75, 'rgba(38, 25, 13, 0.52)');
      bg.addColorStop(1, 'rgba(38, 25, 13, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(x, 38 + (i % 2) * 14, 9 + (i % 2) * 2, barH, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    // Faint lateral line shimmer
    ctx.strokeStyle = 'rgba(255, 248, 230, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.52);
    ctx.lineTo(W, H * 0.48);
    ctx.stroke();
  } else if (pattern === 'mako') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#071f47');
    g.addColorStop(0.38, '#0369a1');
    g.addColorStop(0.62, '#7dd3fc');
    g.addColorStop(0.78, '#e0f2fe');
    g.addColorStop(1, '#f8fafc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.24)';
    for (let i = 0; i < 24; i++) {
      ctx.fillRect(i * 22, 0, 4, 118);
    }
    drawSubtleScales(ctx, W, H * 0.6, 22, 16, 'rgba(15, 23, 42, 0.08)', 'rgba(255,255,255,0.03)', 0.8);
  } else if (pattern === 'megalodon') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1220');
    g.addColorStop(0.45, '#2b3b50');
    g.addColorStop(0.68, '#7d92ab');
    g.addColorStop(1, '#e5ebf2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Ancient weathered dermal mottling
    for (let i = 0; i < 36; i++) {
      const mx = (i * 73) % W;
      const my = (i * 41) % (H * 0.72);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.beginPath();
      ctx.ellipse(mx, my, 18 + (i % 4) * 6, 9, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Deep battle scars
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const sx = 54 + i * 56;
      ctx.beginPath();
      ctx.moveTo(sx, 44);
      ctx.lineTo(sx + 18, 122);
      ctx.stroke();
    }
  } else if (pattern === 'gold_metallic') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#92400e');
    g.addColorStop(0.28, '#f59e0b');
    g.addColorStop(0.5, '#fef08a');
    g.addColorStop(0.72, '#fbbf24');
    g.addColorStop(1, '#78350f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    drawSubtleScales(ctx, W, H, 28, 22, 'rgba(120, 53, 15, 0.35)', 'rgba(255, 251, 235, 0.22)', 1.5);
  } else if (pattern === 'leviathan') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#01040f');
    g.addColorStop(0.45, '#09142b');
    g.addColorStop(0.78, '#142442');
    g.addColorStop(1, '#0b182e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    drawSubtleScales(ctx, W, H, 26, 20, 'rgba(56, 189, 248, 0.22)', 'rgba(34, 211, 238, 0.08)', 1.1);
    // Bioluminescent abyssal vein wave & photophore dots
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 124);
    for (let x = 0; x <= W; x += 16) {
      ctx.lineTo(x, 124 + Math.sin(x * 0.04) * 12);
    }
    ctx.stroke();
    ctx.fillStyle = '#a5f3fc';
    for (let x = 16; x < W; x += 32) {
      ctx.beginPath();
      ctx.arc(x, 124 + Math.sin(x * 0.04) * 12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'flame_angel') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#c2410c');
    g.addColorStop(0.45, '#f97316');
    g.addColorStop(0.85, '#dc2626');
    g.addColorStop(1, '#991b1b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    drawSubtleScales(ctx, W, H, 22, 18, 'rgba(124, 45, 18, 0.22)', 'rgba(253, 186, 116, 0.14)', 1.0);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    for (let i = 0; i < 6; i++) {
      const bx = 76 + i * 64;
      ctx.beginPath();
      ctx.ellipse(bx, 124, 15 + (i % 2) * 4, 96, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, W, 16);
    ctx.fillRect(0, H - 16, W, 16);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 16, W, 5);
    ctx.fillRect(0, H - 21, W, 5);
  } else if (pattern === 'black_clown') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);
    const faceG = ctx.createLinearGradient(0, 0, 96, 0);
    faceG.addColorStop(0, 'rgba(234, 88, 12, 0.78)');
    faceG.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = faceG;
    ctx.fillRect(0, 0, 96, H);
    const drawBand = (cx: number, w: number) => {
      ctx.fillStyle = '#020617';
      ctx.fillRect(cx - w / 2 - 7, 0, w + 14, H);
      const bg = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
      bg.addColorStop(0, '#e2e8f0');
      bg.addColorStop(0.5, '#ffffff');
      bg.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = bg;
      ctx.fillRect(cx - w / 2, 0, w, H);
    };
    drawBand(116, 40);
    drawBand(264, 48);
    drawBand(412, 32);
  } else if (pattern === 'kohaku_koi') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.6, '#f8fafc');
    g.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    drawSubtleScales(ctx, W, H, 26, 20, 'rgba(148, 163, 184, 0.25)', 'rgba(255,255,255,0.2)', 1.0);
    ctx.fillStyle = '#dc2626';
    const patches = [
      [68, 96, 60, 56, -0.25],
      [196, 84, 84, 68, 0.18],
      [316, 132, 72, 60, -0.15],
      [424, 100, 52, 44, 0.3],
      [124, 176, 40, 36, 0.1],
    ];
    for (const [px, py, rx, ry, rot] of patches) {
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(249, 115, 22, 0.32)';
    ctx.beginPath();
    ctx.ellipse(196, 84, 56, 40, 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (pattern === 'ruby_betta') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#6b1414');
    g.addColorStop(0.38, '#dc2626');
    g.addColorStop(0.7, '#e11d48');
    g.addColorStop(1, '#3b0764');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    drawSubtleScales(ctx, W, H, 24, 18, 'rgba(251, 113, 133, 0.46)', 'rgba(96, 165, 250, 0.14)', 1.4);
  } else if (pattern === 'regal_butterfly') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f59e0b');
    g.addColorStop(0.42, '#facc15');
    g.addColorStop(0.85, '#fef08a');
    g.addColorStop(1, '#fef9c3');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = -2; i < 12; i++) {
      const x = i * 52;
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 84, H);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x + 12, 0);
      ctx.lineTo(x + 96, H);
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(56, 0, 32, H);
  } else if (pattern === 'blue_marlin') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#172554');
    g.addColorStop(0.28, '#1d4ed8');
    g.addColorStop(0.55, '#38bdf8');
    g.addColorStop(0.75, '#e0f2fe');
    g.addColorStop(1, '#f8fafc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
    for (let i = 0; i < 13; i++) {
      ctx.fillRect(32 + i * 36, 34, 10, 118);
    }
  } else if (pattern === 'blacktip_shark') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#5f594d');
    g.addColorStop(0.45, '#9b917c');
    g.addColorStop(0.65, '#f2ede3');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.85)';
    ctx.fillRect(0, 0, W, 20);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
    ctx.beginPath();
    ctx.moveTo(80, 112);
    ctx.lineTo(440, 96);
    ctx.lineTo(440, 124);
    ctx.lineTo(80, 148);
    ctx.closePath();
    ctx.fill();
  } else if (pattern === 'discus_blue') {
    const g = ctx.createRadialGradient(W / 2, H / 2, 26, W / 2, H / 2, 256);
    g.addColorStop(0, '#b45309');
    g.addColorStop(0.48, '#c2410c');
    g.addColorStop(0.84, '#7c2d12');
    g.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Faint natural vertical stress bars
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(36 + i * 58, 0, 12, H);
    }
    // Electric turquoise royal discus undulating striations
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 6.5;
    for (let row = 14; row < H - 8; row += 19) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const y = row + Math.sin(x * 0.028 + row * 0.08) * 9;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.62)';
    ctx.lineWidth = 2.6;
    for (let row = 24; row < H - 14; row += 38) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const y = row + Math.cos(x * 0.024 + row * 0.11) * 7.5;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (pattern === 'arowana_gold') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#78350f');
    g.addColorStop(0.28, '#d97706');
    g.addColorStop(0.58, '#fbbf24');
    g.addColorStop(1, '#fef3c7');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Crisp 24k Asian Dragonfish overlapping armor scales with specular rims
    for (let y = 12; y < H + 28; y += 30) {
      const off = ((y / 30) % 2) * 21;
      for (let x = -21; x < W + 24; x += 42) {
        const sg = ctx.createRadialGradient(x + off - 4, y - 4, 2, x + off, y, 20);
        sg.addColorStop(0, 'rgba(255, 251, 235, 0.65)');
        sg.addColorStop(0.55, 'rgba(251, 191, 36, 0.25)');
        sg.addColorStop(1, 'rgba(146, 64, 14, 0.45)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(x + off, y, 18.5, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 53, 15, 0.78)';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
    }
  } else if (pattern === 'eagle_ray') {
    const g = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 276);
    g.addColorStop(0, '#0d2242');
    g.addColorStop(0.55, '#173869');
    g.addColorStop(1, '#071124');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 84; i++) {
      const px = ((i * 89 + 34) % (W - 24)) + 12;
      const py = ((i * 53 + 22) % (H - 24)) + 12;
      const r = 4.5 + (i % 4) * 2.1;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(224, 242, 254, 0.94)' : 'rgba(248, 250, 252, 0.88)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.18, r * 0.86, (i % 6) * 0.5, 0, Math.PI * 2);
      ctx.fill();
      if (i % 3 === 0) {
        ctx.fillStyle = '#0d2242';
        ctx.beginPath();
        ctx.ellipse(px, py, r * 0.5, r * 0.36, (i % 6) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1e293b');
    g.addColorStop(0.6, '#475569');
    g.addColorStop(1, '#f1f5f9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = isMobileDevice ? 2 : 4;
  patternTexCache.set(pattern, tex);
  return tex;
}

/** Builds a smooth tapered streamlined torpedo body along +Z (head at +Z, tail at -Z). */
function createStreamlinedBodyGeo(
  length: number,
  maxRadius: number,
  verticalAspect: number,
  segmentsZ = 20,
  radialSegs = 16
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segmentsZ; i++) {
    const t = i / segmentsZ;
    let r: number;
    if (t < 0.72) {
      r = Math.pow(Math.sin((t / 0.72) * (Math.PI / 2)), 0.78) * 0.92 + 0.08;
    } else {
      const nt = (t - 0.72) / 0.28;
      r = Math.cos(nt * (Math.PI / 2)) * 0.99 + 0.01;
    }
    const y = (t - 0.52) * length;
    pts.push(new THREE.Vector2(Math.max(0.012, r * maxRadius), y));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.86, verticalAspect, 1.0);
  geo.computeVertexNormals();
  return geo;
}

function createFinShapeGeo(points: [number, number][], depth = 0.036): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    s.lineTo(points[i][0], points[i][1]);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.35,
    bevelSize: depth * 0.25,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

/** Creates a lifelike layered eye assembly: iris ring + dark pupil + glossy corneal lens. */
function buildRealisticEye(
  radius: number,
  irisHex: string,
  pupilMat: THREE.Material,
  corneaMat: THREE.Material,
  glowIris = false
): THREE.Group {
  const g = new THREE.Group();
  const irisMat = new THREE.MeshPhysicalMaterial({
    color: irisHex,
    emissive: glowIris ? irisHex : '#000000',
    emissiveIntensity: glowIris ? 0.95 : 0,
    roughness: 0.22,
    metalness: glowIris ? 0.35 : 0.45,
    clearcoat: 0.9,
    clearcoatRoughness: 0.05,
  });
  const iris = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), irisMat);
  iris.scale.set(0.65, 1.0, 1.0);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.68, 10, 8), pupilMat);
  pupil.position.x = radius * 0.28;
  pupil.scale.set(0.55, 1.0, 1.0);
  const cornea = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.06, 12, 10), corneaMat);
  cornea.position.x = radius * 0.1;
  cornea.scale.set(0.7, 1.0, 1.0);
  g.add(iris, pupil, cornea);
  return g;
}

export function buildProceduralApexRig(
  species: FishSpecies,
  worldScale: number,
  castShadow: boolean
): ProceduralFishRig {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);

  const bodyPivot = new THREE.Group();
  inner.add(bodyPivot);

  const pattern = species.modelPattern ?? 'hammerhead';
  const scaleBump = getScaleBumpTexture();
  const skinBump = getSkinBumpTexture();

  const pupilMat = new THREE.MeshPhysicalMaterial({
    color: pattern === 'leviathan' ? '#a5f3fc' : '#03060a',
    emissive: pattern === 'leviathan' ? '#06b6d4' : '#000000',
    emissiveIntensity: pattern === 'leviathan' ? 2.4 : 0,
    roughness: 0.04,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: '#e0f7ff',
    transparent: true,
    opacity: 0.24,
    roughness: 0.02,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.2,
    depthWrite: false,
  });

  // Articulated anatomical pivots for lifelike S-wave bending, breathing, turning & chomping
  const headPivot = new THREE.Group();
  const jawPivot = new THREE.Group();
  const gillGroup = new THREE.Group();
  const midTailPivot = new THREE.Group();
  const tailPivot = new THREE.Group();
  const leftPec = new THREE.Group();
  const rightPec = new THREE.Group();
  const jellyBell = new THREE.Group();
  const tentacleGroups: THREE.Group[] = [];
  const dorsalFlutter = new THREE.Group();

  const applyShadow = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = castShadow;
        child.receiveShadow = false;
      }
    });
  };

  if (pattern === 'orca') {
    const blackMat = new THREE.MeshPhysicalMaterial({
      color: '#0b121e',
      bumpMap: skinBump,
      bumpScale: 0.003,
      roughness: 0.14,
      metalness: 0.12,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      iridescence: 0.18,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.65,
    });
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: '#f8fafc',
      bumpMap: skinBump,
      bumpScale: 0.002,
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.35,
    });

    const hull = new THREE.Mesh(createStreamlinedBodyGeo(1.0, 0.23, 0.98, 22, 18), blackMat);
    hull.scale.set(0.92, 1.0, 1.0);
    bodyPivot.add(hull);

    const belly = new THREE.Mesh(createStreamlinedBodyGeo(0.84, 0.19, 0.56, 16, 14), whiteMat);
    belly.position.set(0, -0.095, 0.06);
    bodyPivot.add(belly);

    // Subtle articulated lower jaw for feeding/hunting chomp
    jawPivot.position.set(0, -0.06, 0.28);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), whiteMat);
    jaw.scale.set(0.88, 0.38, 1.65);
    jaw.position.set(0, -0.015, 0.09);
    jawPivot.add(jaw);
    headPivot.add(jawPivot);

    const patchGeo = new THREE.SphereGeometry(0.058, 12, 10);
    patchGeo.scale(0.32, 0.62, 1.65);
    const lp = new THREE.Mesh(patchGeo, whiteMat);
    lp.position.set(0.145, 0.045, 0.27);
    lp.rotation.y = 0.22;
    const rp = lp.clone();
    rp.position.x = -0.145;
    rp.rotation.y = -0.22;
    headPivot.add(lp, rp);

    const saddle = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 8),
      new THREE.MeshPhysicalMaterial({ color: '#cbd5e1', roughness: 0.24, clearcoat: 0.72 })
    );
    saddle.scale.set(1.2, 0.45, 1.15);
    saddle.position.set(0, 0.14, -0.06);
    bodyPivot.add(saddle);

    const le = buildRealisticEye(0.022, '#1e293b', pupilMat, corneaMat);
    le.position.set(0.142, 0.015, 0.34);
    const re = le.clone();
    re.position.x = -0.142;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    const dorsalGeo = createFinShapeGeo(
      [
        [0, 0],
        [0.08, 0.35],
        [0.14, 0.37],
        [0.19, 0.0],
      ],
      0.032
    );
    dorsalGeo.rotateY(Math.PI / 2);
    const dorsal = new THREE.Mesh(dorsalGeo, blackMat);
    dorsal.position.set(0, 0.28, 0.02);
    bodyPivot.add(dorsal);

    const pecGeo = createFinShapeGeo(
      [
        [0, 0],
        [0.2, -0.08],
        [0.28, -0.18],
        [0.09, -0.15],
      ],
      0.024
    );
    const lpm = new THREE.Mesh(pecGeo, blackMat);
    lpm.rotation.set(Math.PI * 0.4, 0.1, -0.22);
    leftPec.position.set(0.13, -0.1, 0.14);
    leftPec.add(lpm);
    const rpm = lpm.clone();
    rpm.scale.x = -1;
    rpm.rotation.z = 0.22;
    rightPec.position.set(-0.13, -0.1, 0.14);
    rightPec.add(rpm);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.34);
    const peduncle = new THREE.Mesh(createStreamlinedBodyGeo(0.28, 0.095, 0.9, 12, 12), blackMat);
    peduncle.position.set(0, 0, -0.08);
    midTailPivot.add(peduncle);

    tailPivot.position.set(0, 0, -0.17);
    const flukeGeo = createFinShapeGeo(
      [
        [-0.29, -0.075],
        [0, 0.06],
        [0.29, -0.075],
        [0.05, -0.02],
        [0, -0.05],
        [-0.05, -0.02],
      ],
      0.02
    );
    flukeGeo.rotateX(Math.PI / 2);
    const fluke = new THREE.Mesh(flukeGeo, blackMat);
    fluke.position.set(0, 0, -0.06);
    tailPivot.add(fluke);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  } else if (pattern === 'hammerhead') {
    const topMat = new THREE.MeshPhysicalMaterial({
      color: '#4f6272',
      bumpMap: skinBump,
      bumpScale: 0.004,
      roughness: 0.22,
      metalness: 0.18,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      iridescence: 0.22,
      iridescenceIOR: 1.35,
      envMapIntensity: 1.5,
    });
    const bellyMat = new THREE.MeshPhysicalMaterial({
      color: '#e8eff5',
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 0.65,
      clearcoatRoughness: 0.16,
    });

    const hull = new THREE.Mesh(createStreamlinedBodyGeo(1.0, 0.16, 0.92, 20, 16), topMat);
    bodyPivot.add(hull);
    const belly = new THREE.Mesh(createStreamlinedBodyGeo(0.84, 0.135, 0.45, 14, 12), bellyMat);
    belly.position.set(0, -0.065, 0.04);
    bodyPivot.add(belly);

    // Wide hydrofoil cephalofoil head
    const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.056, 0.13), topMat);
    hammer.position.set(0, 0.015, 0.44);
    headPivot.add(hammer);

    const podGeo = new THREE.SphereGeometry(0.036, 10, 10);
    const lpod = new THREE.Mesh(podGeo, topMat);
    lpod.position.set(0.235, 0.015, 0.44);
    const rpod = lpod.clone();
    rpod.position.x = -0.235;
    headPivot.add(lpod, rpod);

    const le = buildRealisticEye(0.024, '#facc15', pupilMat, corneaMat);
    le.position.set(0.258, 0.018, 0.452);
    const re = le.clone();
    re.position.x = -0.258;
    re.scale.x = -1;
    headPivot.add(le, re);

    // Articulated underside shark jaw
    jawPivot.position.set(0, -0.058, 0.31);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), bellyMat);
    jaw.scale.set(1.0, 0.32, 1.15);
    jaw.position.set(0, -0.01, 0.04);
    jawPivot.add(jaw);
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    // Tall sickle dorsal fin
    const dorsalGeo = createFinShapeGeo(
      [
        [0, 0],
        [0.08, 0.33],
        [0.14, 0.35],
        [0.17, 0.0],
      ],
      0.02
    );
    dorsalGeo.rotateY(Math.PI / 2);
    const dorsal = new THREE.Mesh(dorsalGeo, topMat);
    dorsal.position.set(0, 0.21, 0.04);
    bodyPivot.add(dorsal);

    // Breathing gill slits
    const gillMat = new THREE.MeshBasicMaterial({ color: '#111827' });
    for (let i = 0; i < 5; i++) {
      const gz = 0.23 - i * 0.03;
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.085, 0.011), gillMat);
      lg.position.set(0.132, -0.005, gz);
      const rg = lg.clone();
      rg.position.x = -0.132;
      gillGroup.add(lg, rg);
    }
    bodyPivot.add(gillGroup);

    const pecGeo = createFinShapeGeo(
      [
        [0, 0],
        [0.29, -0.08],
        [0.23, -0.165],
        [0.06, -0.08],
      ],
      0.018
    );
    const lpm = new THREE.Mesh(pecGeo, topMat);
    lpm.rotation.set(Math.PI * 0.44, 0.2, -0.18);
    leftPec.position.set(0.1, -0.075, 0.14);
    leftPec.add(lpm);
    const rpm = lpm.clone();
    rpm.scale.x = -1;
    rpm.rotation.z = 0.18;
    rightPec.position.set(-0.1, -0.075, 0.14);
    rightPec.add(rpm);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.34);
    const tailGeo = createFinShapeGeo(
      [
        [0, 0.04],
        [0.28, 0.32],
        [0.14, 0.0],
        [0.23, -0.19],
        [0, -0.04],
      ],
      0.018
    );
    tailGeo.rotateY(Math.PI / 2);
    tailPivot.position.set(0, 0, -0.08);
    const tailMesh = new THREE.Mesh(tailGeo, topMat);
    tailMesh.position.set(0, 0.05, -0.1);
    tailPivot.add(tailMesh);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  } else if (pattern === 'discus_blue') {
    const discMat = new THREE.MeshPhysicalMaterial({
      map: getPatternTexture('discus_blue'),
      bumpMap: scaleBump,
      bumpScale: 0.006,
      roughness: 0.16,
      metalness: 0.24,
      clearcoat: 0.96,
      clearcoatRoughness: 0.08,
      iridescence: 0.65,
      iridescenceIOR: 1.44,
      envMapIntensity: 1.6,
    });
    const finMat = new THREE.MeshPhysicalMaterial({
      color: '#06b6d4',
      emissive: '#0e7490',
      emissiveIntensity: 0.24,
      roughness: 0.14,
      clearcoat: 0.8,
      iridescence: 0.55,
      iridescenceIOR: 1.4,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    });

    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 26, 20), discMat);
    hull.scale.set(0.28, 1.06, 1.08);
    bodyPivot.add(hull);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), discMat);
    snout.scale.set(0.55, 0.78, 1.05);
    snout.position.set(0, -0.02, 0.36);
    headPivot.add(snout);

    const le = buildRealisticEye(0.036, '#e11d48', pupilMat, corneaMat, true);
    le.position.set(0.072, 0.06, 0.25);
    const re = le.clone();
    re.position.x = -0.072;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    const gillPlateGeo = new THREE.SphereGeometry(0.08, 10, 8);
    gillPlateGeo.scale(0.18, 0.95, 0.55);
    const lgp = new THREE.Mesh(gillPlateGeo, discMat);
    lgp.position.set(0.086, 0.01, 0.18);
    const rgp = lgp.clone();
    rgp.position.x = -0.086;
    gillGroup.add(lgp, rgp);
    bodyPivot.add(gillGroup);

    const dorsalArc = createFinShapeGeo(
      [
        [0.2, 0.28],
        [0.02, 0.45],
        [-0.24, 0.47],
        [-0.41, 0.35],
        [-0.3, 0.18],
        [0.14, 0.22],
      ],
      0.014
    );
    dorsalArc.rotateY(Math.PI / 2);
    const dm = new THREE.Mesh(dorsalArc, finMat);
    dm.position.set(0, 0.32, -0.08);
    bodyPivot.add(dm);

    const analArc = dm.clone();
    analArc.scale.y = -0.92;
    analArc.position.y = -0.3;
    bodyPivot.add(analArc);

    const feelerGeo = new THREE.ConeGeometry(0.012, 0.3, 6);
    const lf = new THREE.Mesh(feelerGeo, finMat);
    lf.position.set(0.025, -0.39, 0.1);
    lf.rotation.x = Math.PI - 0.36;
    const rf = lf.clone();
    rf.position.x = -0.025;
    bodyPivot.add(lf, rf);

    const pecGeo = createFinShapeGeo(
      [
        [0, 0],
        [0.17, -0.04],
        [0.14, -0.15],
        [0.02, -0.1],
      ],
      0.008
    );
    const lp = new THREE.Mesh(pecGeo, finMat);
    lp.rotation.set(0, -0.45, 0);
    leftPec.position.set(0.085, -0.04, 0.1);
    leftPec.add(lp);
    const rp = lp.clone();
    rp.scale.x = -1;
    rp.rotation.y = 0.45;
    rightPec.position.set(-0.085, -0.04, 0.1);
    rightPec.add(rp);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.35);
    tailPivot.position.set(0, 0, -0.02);
    const tailFan = createFinShapeGeo(
      [
        [0, 0.04],
        [0.25, 0.21],
        [0.3, 0],
        [0.25, -0.21],
        [0, -0.04],
      ],
      0.011
    );
    tailFan.rotateY(Math.PI / 2);
    const tm = new THREE.Mesh(tailFan, finMat);
    tm.position.set(0, 0, -0.14);
    tailPivot.add(tm);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  } else if (pattern === 'arowana_gold') {
    const scaleMat = new THREE.MeshPhysicalMaterial({
      map: getPatternTexture('arowana_gold'),
      bumpMap: scaleBump,
      bumpScale: 0.01,
      color: '#fde68a',
      roughness: 0.14,
      metalness: 0.8,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      iridescence: 0.72,
      iridescenceIOR: 1.5,
      emissive: '#78350f',
      emissiveIntensity: 0.18,
      envMapIntensity: 1.75,
    });
    const finMat = new THREE.MeshPhysicalMaterial({
      color: '#f59e0b',
      emissive: '#b45309',
      emissiveIntensity: 0.26,
      roughness: 0.18,
      metalness: 0.42,
      clearcoat: 0.85,
      iridescence: 0.55,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
    });

    const hull = new THREE.Mesh(createStreamlinedBodyGeo(1.08, 0.14, 1.38, 24, 18), scaleMat);
    hull.scale.set(0.76, 1.0, 1.0);
    bodyPivot.add(hull);

    jawPivot.position.set(0, 0.01, 0.42);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.15), scaleMat);
    jaw.position.set(0, 0.015, 0.07);
    jaw.rotation.x = -0.32;
    jawPivot.add(jaw);

    const barbelGeo = new THREE.ConeGeometry(0.01, 0.15, 6);
    const lb = new THREE.Mesh(barbelGeo, finMat);
    lb.position.set(0.035, 0.018, 0.145);
    lb.rotation.set(Math.PI * 0.42, 0.25, -0.2);
    const rb = lb.clone();
    rb.position.x = -0.035;
    rb.rotation.y = -0.25;
    rb.rotation.z = 0.2;
    jawPivot.add(lb, rb);
    headPivot.add(jawPivot);

    const le = buildRealisticEye(0.031, '#fbbf24', pupilMat, corneaMat);
    le.position.set(0.078, 0.065, 0.372);
    const re = le.clone();
    re.position.x = -0.078;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    const gillPlateGeo = new THREE.SphereGeometry(0.085, 10, 8);
    gillPlateGeo.scale(0.16, 1.05, 0.65);
    const lgp = new THREE.Mesh(gillPlateGeo, scaleMat);
    lgp.position.set(0.09, 0.0, 0.25);
    const rgp = lgp.clone();
    rgp.position.x = -0.09;
    gillGroup.add(lgp, rgp);
    bodyPivot.add(gillGroup);

    const pecGeo = createFinShapeGeo(
      [
        [0, 0],
        [0.26, -0.04],
        [0.3, -0.15],
        [0.05, -0.08],
      ],
      0.01
    );
    const lp = new THREE.Mesh(pecGeo, finMat);
    lp.rotation.set(Math.PI * 0.36, 0.28, -0.15);
    leftPec.position.set(0.075, -0.065, 0.22);
    leftPec.add(lp);
    const rp = lp.clone();
    rp.scale.x = -1;
    rp.rotation.y = -0.28;
    rp.rotation.z = 0.15;
    rightPec.position.set(-0.075, -0.065, 0.22);
    rightPec.add(rp);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.2);
    const dorsalRib = createFinShapeGeo(
      [
        [0.04, 0.09],
        [0.34, 0.18],
        [0.38, 0.08],
        [0.04, 0.06],
      ],
      0.012
    );
    dorsalRib.rotateY(Math.PI / 2);
    const dr = new THREE.Mesh(dorsalRib, finMat);
    dr.position.set(0, 0.14, -0.16);
    midTailPivot.add(dr);

    const analRib = createFinShapeGeo(
      [
        [0.0, -0.07],
        [0.36, -0.19],
        [0.42, -0.07],
        [0.0, -0.05],
      ],
      0.012
    );
    analRib.rotateY(Math.PI / 2);
    const ar = new THREE.Mesh(analRib, finMat);
    ar.position.set(0, -0.14, -0.14);
    midTailPivot.add(ar);

    const seg2 = new THREE.Mesh(createStreamlinedBodyGeo(0.26, 0.09, 1.35, 10, 12), scaleMat);
    seg2.scale.set(0.7, 1, 1);
    seg2.position.set(0, 0, -0.14);
    midTailPivot.add(seg2);

    tailPivot.position.set(0, 0, -0.26);
    const fanGeo = createFinShapeGeo(
      [
        [0, 0.06],
        [0.21, 0.19],
        [0.28, 0],
        [0.21, -0.19],
        [0, -0.06],
      ],
      0.012
    );
    fanGeo.rotateY(Math.PI / 2);
    const fan = new THREE.Mesh(fanGeo, finMat);
    fan.position.set(0, 0, -0.12);
    tailPivot.add(fan);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  } else if (pattern === 'seahorse_gold') {
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: '#f59e0b',
      bumpMap: scaleBump,
      bumpScale: 0.005,
      roughness: 0.24,
      metalness: 0.34,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      iridescence: 0.45,
      emissive: '#78350f',
      emissiveIntensity: 0.14,
      envMapIntensity: 1.45,
    });
    const ridgeMat = new THREE.MeshPhysicalMaterial({
      color: '#fde047',
      roughness: 0.22,
      metalness: 0.45,
      clearcoat: 0.9,
    });
    const finMat = new THREE.MeshPhysicalMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.7,
      roughness: 0.15,
      clearcoat: 0.75,
      iridescence: 0.5,
      side: THREE.DoubleSide,
    });

    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.34, 0.08),
      new THREE.Vector3(0, 0.18, 0.04),
      new THREE.Vector3(0, 0.02, 0.11),
      new THREE.Vector3(0, -0.16, 0.03),
      new THREE.Vector3(0, -0.32, -0.04),
      new THREE.Vector3(0, -0.42, 0.05),
      new THREE.Vector3(0, -0.38, 0.14),
      new THREE.Vector3(0, -0.3, 0.11),
    ]);
    const tubePts = spineCurve.getPoints(26);
    const radii = [
      0.085, 0.072, 0.068, 0.078, 0.095, 0.112, 0.122, 0.126, 0.125, 0.118,
      0.106, 0.092, 0.078, 0.064, 0.054, 0.046, 0.04, 0.035, 0.03, 0.026,
      0.022, 0.019, 0.016, 0.014, 0.012, 0.01, 0.008,
    ];
    for (let i = 0; i < tubePts.length - 1; i++) {
      const r = radii[Math.min(i, radii.length - 1)];
      const seg = new THREE.Mesh(
        new THREE.SphereGeometry(r, 10, 8),
        i % 3 === 0 ? ridgeMat : bodyMat
      );
      seg.position.copy(tubePts[i]);
      seg.scale.set(0.88, 0.96, 1.02);
      bodyPivot.add(seg);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), bodyMat);
    head.position.set(0, 0.36, 0.1);
    head.scale.set(0.78, 0.9, 1.12);
    headPivot.add(head);

    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.038, 0.24, 10), bodyMat);
    snout.rotation.x = Math.PI * 0.52;
    snout.position.set(0, 0.34, 0.27);
    headPivot.add(snout);

    const snoutTip = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.007, 6, 12), ridgeMat);
    snoutTip.position.set(0, 0.335, 0.39);
    headPivot.add(snoutTip);

    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.09, 6), ridgeMat);
    crown.position.set(0, 0.46, 0.06);
    crown.rotation.x = -0.3;
    headPivot.add(crown);

    const le = buildRealisticEye(0.028, '#f59e0b', pupilMat, corneaMat);
    le.position.set(0.072, 0.38, 0.14);
    const re = le.clone();
    re.position.x = -0.072;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    const dGeo = createFinShapeGeo(
      [
        [0, 0.08],
        [0.14, 0.12],
        [0.16, -0.04],
        [0.02, -0.08],
      ],
      0.008
    );
    dGeo.rotateY(Math.PI / 2);
    const dm = new THREE.Mesh(dGeo, finMat);
    dm.position.set(0, 0, -0.06);
    dorsalFlutter.position.set(0, -0.04, -0.03);
    dorsalFlutter.add(dm);
    bodyPivot.add(dorsalFlutter);

    const earGeo = new THREE.CircleGeometry(0.045, 10);
    const lp = new THREE.Mesh(earGeo, finMat);
    lp.rotation.y = Math.PI * 0.4;
    leftPec.position.set(0.078, 0.28, 0.02);
    leftPec.add(lp);
    const rp = lp.clone();
    rp.rotation.y = -Math.PI * 0.4;
    rightPec.position.set(-0.078, 0.28, 0.02);
    rightPec.add(rp);
    bodyPivot.add(leftPec, rightPec);
  } else if (pattern === 'jellyfish_moon') {
    const bellMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      emissive: '#38bdf8',
      emissiveIntensity: 0.65,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.85,
      iridescenceIOR: 1.36,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const gonadMat = new THREE.MeshPhysicalMaterial({
      color: '#f9a8d4',
      emissive: '#ec4899',
      emissiveIntensity: 0.95,
      roughness: 0.14,
      clearcoat: 0.6,
      transparent: true,
      opacity: 0.88,
    });
    const tentMat = new THREE.MeshPhysicalMaterial({
      color: '#e0f2fe',
      emissive: '#67e8f9',
      emissiveIntensity: 0.72,
      roughness: 0.16,
      iridescence: 0.6,
      transparent: true,
      opacity: 0.66,
      side: THREE.DoubleSide,
    });

    const domePts: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * (Math.PI * 0.56);
      domePts.push(new THREE.Vector2(Math.sin(a) * 0.34, Math.cos(a) * 0.26));
    }
    const bellGeo = new THREE.LatheGeometry(domePts, 28);
    const bellMesh = new THREE.Mesh(bellGeo, bellMat);
    bellMesh.position.y = 0.08;
    jellyBell.add(bellMesh);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.328, 0.014, 8, 32),
      new THREE.MeshStandardMaterial({
        color: '#e0f2fe',
        emissive: '#38bdf8',
        emissiveIntensity: 1.15,
        transparent: true,
        opacity: 0.78,
      })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.03;
    jellyBell.add(rim);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const gRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.015, 8, 16), gonadMat);
      gRing.rotation.x = Math.PI / 2;
      gRing.position.set(Math.cos(a) * 0.095, 0.14, Math.sin(a) * 0.095);
      jellyBell.add(gRing);
    }
    bodyPivot.add(jellyBell);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const grp = new THREE.Group();
      grp.position.set(Math.cos(a) * 0.06, 0.04, Math.sin(a) * 0.06);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(a) * 0.04, -0.18, Math.sin(a) * 0.04),
        new THREE.Vector3(-Math.cos(a) * 0.03, -0.38, -Math.sin(a) * 0.03),
        new THREE.Vector3(Math.cos(a) * 0.02, -0.58, Math.sin(a) * 0.02),
      ]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.022, 6, false), gonadMat);
      arm.scale.set(0.6, 1, 1.3);
      grp.add(arm);
      bodyPivot.add(grp);
      tentacleGroups.push(grp);
    }

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const grp = new THREE.Group();
      grp.position.set(Math.cos(a) * 0.3, 0.03, Math.sin(a) * 0.3);
      const len = 0.42 + (i % 3) * 0.1;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(a) * 0.03, -len * 0.35, Math.sin(a) * 0.03),
        new THREE.Vector3(-Math.cos(a) * 0.02, -len * 0.72, -Math.sin(a) * 0.02),
        new THREE.Vector3(0, -len, 0),
      ]);
      const tMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0085, 5, false), tentMat);
      grp.add(tMesh);
      bodyPivot.add(grp);
      tentacleGroups.push(grp);
    }
  } else if (pattern === 'eagle_ray') {
    const topMat = new THREE.MeshPhysicalMaterial({
      map: getPatternTexture('eagle_ray'),
      bumpMap: skinBump,
      bumpScale: 0.003,
      roughness: 0.18,
      metalness: 0.18,
      clearcoat: 0.88,
      clearcoatRoughness: 0.1,
      iridescence: 0.28,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.55,
    });
    const bellyMat = new THREE.MeshPhysicalMaterial({
      color: '#f1f5f9',
      roughness: 0.28,
      metalness: 0.04,
      clearcoat: 0.65,
    });

    const core = new THREE.Mesh(createStreamlinedBodyGeo(0.76, 0.125, 0.56, 18, 14), topMat);
    core.scale.set(1.25, 0.85, 1.0);
    bodyPivot.add(core);
    const belly = new THREE.Mesh(createStreamlinedBodyGeo(0.68, 0.11, 0.34, 14, 12), bellyMat);
    belly.position.set(0, -0.045, 0.02);
    belly.scale.set(1.2, 0.8, 1.0);
    bodyPivot.add(belly);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), topMat);
    head.position.set(0, 0.038, 0.32);
    head.scale.set(1.0, 0.64, 1.35);
    headPivot.add(head);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), topMat);
    snout.position.set(0, 0.012, 0.45);
    snout.scale.set(1.05, 0.42, 1.2);
    headPivot.add(snout);

    const le = buildRealisticEye(0.024, '#38bdf8', pupilMat, corneaMat);
    le.position.set(0.095, 0.052, 0.34);
    const re = le.clone();
    re.position.x = -0.095;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    const wingGeo = createFinShapeGeo(
      [
        [0, 0.22],
        [0.14, 0.16],
        [0.59, -0.1],
        [0.45, -0.22],
        [0.08, -0.28],
        [0, -0.2],
      ],
      0.032
    );
    wingGeo.rotateX(Math.PI / 2);

    const lw = new THREE.Mesh(wingGeo, topMat);
    lw.position.set(0.28, -0.005, 0.02);
    leftPec.position.set(0.06, 0, 0);
    leftPec.add(lw);

    const rw = lw.clone();
    rw.scale.x = -1;
    rw.position.set(-0.28, -0.005, 0.02);
    rightPec.position.set(-0.06, 0, 0);
    rightPec.add(rw);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.3);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.01, -0.32),
      new THREE.Vector3(0, 0.01, -0.68),
      new THREE.Vector3(0, -0.015, -1.04),
    ]);
    const whip = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 14, 0.014, 6, false), topMat);
    const tipGeo = new THREE.ConeGeometry(0.014, 0.18, 6);
    tipGeo.rotateX(-Math.PI / 2);
    const tip = new THREE.Mesh(tipGeo, topMat);
    tip.position.set(0, -0.015, -1.12);
    midTailPivot.add(whip, tip);
    bodyPivot.add(midTailPivot);
  } else if (pattern === 'narwhal_ivory') {
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: '#cbd5e1',
      bumpMap: skinBump,
      bumpScale: 0.003,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      iridescence: 0.25,
    });
    const mottleMat = new THREE.MeshPhysicalMaterial({
      color: '#475569',
      roughness: 0.24,
      clearcoat: 0.78,
    });
    const tuskMat = new THREE.MeshPhysicalMaterial({
      color: '#fef3c7',
      emissive: '#fbbf24',
      emissiveIntensity: 0.16,
      roughness: 0.14,
      metalness: 0.22,
      clearcoat: 1.0,
    });

    const hull = new THREE.Mesh(createStreamlinedBodyGeo(1.02, 0.21, 0.96, 20, 16), skinMat);
    bodyPivot.add(hull);
    const back = new THREE.Mesh(createStreamlinedBodyGeo(0.76, 0.17, 0.48, 12, 10), mottleMat);
    back.position.set(0, 0.085, -0.02);
    bodyPivot.add(back);

    // Iconic spiraling ivory narwhal tusk!
    const tuskGeo = new THREE.ConeGeometry(0.028, 0.72, 10);
    tuskGeo.rotateX(Math.PI / 2);
    const tusk = new THREE.Mesh(tuskGeo, tuskMat);
    tusk.position.set(0, 0.015, 0.8);
    headPivot.add(tusk);
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.024 - i * 0.003, 0.005, 5, 10), tuskMat);
      ring.position.set(0, 0.015, 0.5 + i * 0.09);
      ring.rotation.z = i * 0.7;
      headPivot.add(ring);
    }

    const le = buildRealisticEye(0.02, '#0f172a', pupilMat, corneaMat);
    le.position.set(0.145, 0.015, 0.34);
    const re = le.clone();
    re.position.x = -0.145;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    const pecGeo = createFinShapeGeo([[0, 0], [0.22, -0.06], [0.26, -0.15], [0.08, -0.12]], 0.022);
    const lpm = new THREE.Mesh(pecGeo, skinMat);
    lpm.rotation.set(Math.PI * 0.4, 0.1, -0.2);
    leftPec.position.set(0.14, -0.09, 0.12);
    leftPec.add(lpm);
    const rpm = lpm.clone();
    rpm.scale.x = -1;
    rpm.rotation.z = 0.2;
    rightPec.position.set(-0.14, -0.09, 0.12);
    rightPec.add(rpm);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.34);
    tailPivot.position.set(0, 0, -0.14);
    const flukeGeo = createFinShapeGeo(
      [[-0.28, -0.07], [0, 0.06], [0.28, -0.07], [0.05, -0.02], [0, -0.05], [-0.05, -0.02]],
      0.02
    );
    flukeGeo.rotateX(Math.PI / 2);
    const fluke = new THREE.Mesh(flukeGeo, mottleMat);
    fluke.position.set(0, 0, -0.06);
    tailPivot.add(fluke);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  } else if (pattern === 'beluga_arctic') {
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: '#f8fafc',
      bumpMap: skinBump,
      bumpScale: 0.002,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.96,
      clearcoatRoughness: 0.06,
      iridescence: 0.36,
      iridescenceIOR: 1.38,
      emissive: '#38bdf8',
      emissiveIntensity: 0.08,
    });
    const hull = new THREE.Mesh(createStreamlinedBodyGeo(1.04, 0.23, 0.96, 20, 16), whiteMat);
    bodyPivot.add(hull);
    const melon = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), whiteMat);
    melon.position.set(0, 0.05, 0.34);
    melon.scale.set(0.95, 0.9, 1.05);
    headPivot.add(melon);
    const le = buildRealisticEye(0.021, '#38bdf8', pupilMat, corneaMat);
    le.position.set(0.138, 0.012, 0.36);
    const re = le.clone();
    re.position.x = -0.138;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    const pecGeo = createFinShapeGeo([[0, 0], [0.22, -0.08], [0.24, -0.17], [0.06, -0.14]], 0.022);
    const lpm = new THREE.Mesh(pecGeo, whiteMat);
    lpm.rotation.set(Math.PI * 0.4, 0.1, -0.2);
    leftPec.position.set(0.14, -0.1, 0.12);
    leftPec.add(lpm);
    const rpm = lpm.clone();
    rpm.scale.x = -1;
    rpm.rotation.z = 0.2;
    rightPec.position.set(-0.14, -0.1, 0.12);
    rightPec.add(rpm);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.36);
    tailPivot.position.set(0, 0, -0.14);
    const flukeGeo = createFinShapeGeo(
      [[-0.3, -0.08], [0, 0.06], [0.3, -0.08], [0.05, -0.02], [0, -0.05], [-0.05, -0.02]],
      0.02
    );
    flukeGeo.rotateX(Math.PI / 2);
    const fluke = new THREE.Mesh(flukeGeo, whiteMat);
    fluke.position.set(0, 0, -0.06);
    tailPivot.add(fluke);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  } else if (pattern === 'electric_eel') {
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: '#064e3b',
      bumpMap: skinBump,
      bumpScale: 0.005,
      roughness: 0.16,
      metalness: 0.35,
      clearcoat: 0.94,
      iridescence: 0.65,
      emissive: '#065f46',
      emissiveIntensity: 0.25,
    });
    const boltMat = new THREE.MeshPhysicalMaterial({
      color: '#67e8f9',
      emissive: '#22d3ee',
      emissiveIntensity: 1.9,
      roughness: 0.1,
      transparent: true,
      opacity: 0.9,
    });
    const hull = new THREE.Mesh(createStreamlinedBodyGeo(0.75, 0.095, 1.05, 18, 12), bodyMat);
    bodyPivot.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.024, 0.56), boltMat);
    stripe.position.set(0.078, 0, 0.02);
    const stripe2 = stripe.clone();
    stripe2.position.x = -0.078;
    bodyPivot.add(stripe, stripe2);

    const le = buildRealisticEye(0.02, '#22d3ee', pupilMat, corneaMat, true);
    le.position.set(0.068, 0.025, 0.3);
    const re = le.clone();
    re.position.x = -0.068;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    midTailPivot.position.set(0, 0, -0.34);
    const seg2 = new THREE.Mesh(createStreamlinedBodyGeo(0.55, 0.075, 1.15, 14, 10), bodyMat);
    seg2.position.set(0, 0, -0.22);
    midTailPivot.add(seg2);
    const fin = new THREE.Mesh(createFinShapeGeo([[0, -0.04], [0.58, -0.14], [0.62, -0.02], [0, 0]], 0.01), boltMat);
    fin.rotation.y = Math.PI / 2;
    fin.position.set(0, -0.08, -0.24);
    midTailPivot.add(fin);

    tailPivot.position.set(0, 0, -0.46);
    const seg3 = new THREE.Mesh(createStreamlinedBodyGeo(0.42, 0.048, 1.2, 10, 8), boltMat);
    seg3.position.set(0, 0, -0.18);
    tailPivot.add(seg3);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  } else if (pattern === 'royal_nautilus') {
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: '#f59e0b',
      bumpMap: scaleBump,
      bumpScale: 0.008,
      roughness: 0.16,
      metalness: 0.42,
      clearcoat: 1.0,
      iridescence: 0.78,
      iridescenceIOR: 1.48,
    });
    const creamMat = new THREE.MeshPhysicalMaterial({
      color: '#fef3c7',
      roughness: 0.2,
      clearcoat: 0.85,
    });
    const shell = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.14, 14, 24), shellMat);
    shell.rotation.y = Math.PI / 2;
    shell.position.set(0, 0.08, -0.05);
    bodyPivot.add(shell);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), creamMat);
    core.scale.set(0.62, 0.95, 1.05);
    core.position.set(0, 0.06, -0.02);
    bodyPivot.add(core);
    const le = buildRealisticEye(0.042, '#facc15', pupilMat, corneaMat);
    le.position.set(0.11, -0.04, 0.22);
    const re = le.clone();
    re.position.x = -0.11;
    re.scale.x = -1;
    headPivot.add(le, re);
    bodyPivot.add(headPivot);

    for (let i = 0; i < 8; i++) {
      const grp = new THREE.Group();
      const ang = ((i / 7) - 0.5) * 1.4;
      grp.position.set(Math.sin(ang) * 0.11, -0.06 - (i % 2) * 0.04, 0.22);
      const tMesh = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.36, 6), i % 2 === 0 ? shellMat : creamMat);
      tMesh.rotation.x = Math.PI * 0.54;
      tMesh.position.z = 0.16;
      grp.add(tMesh);
      bodyPivot.add(grp);
      tentacleGroups.push(grp);
    }
  } else if (pattern === 'crystal_jelly') {
    const bellMat = new THREE.MeshPhysicalMaterial({
      color: '#e879f9',
      emissive: '#a855f7',
      emissiveIntensity: 0.72,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      iridescence: 1.0,
      iridescenceIOR: 1.5,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: '#67e8f9',
      emissive: '#22d3ee',
      emissiveIntensity: 1.35,
      roughness: 0.1,
      transparent: true,
      opacity: 0.9,
    });
    const domePts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * (Math.PI * 0.58);
      domePts.push(new THREE.Vector2(Math.sin(a) * 0.36, Math.cos(a) * 0.3));
    }
    const bell = new THREE.Mesh(new THREE.LatheGeometry(domePts, 10), bellMat);
    bell.position.y = 0.08;
    jellyBell.add(bell);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), coreMat);
    crystal.position.y = 0.16;
    jellyBell.add(crystal);
    bodyPivot.add(jellyBell);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const grp = new THREE.Group();
      grp.position.set(Math.cos(a) * 0.25, 0.02, Math.sin(a) * 0.25);
      const len = 0.52 + (i % 3) * 0.12;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(a) * 0.04, -len * 0.4, Math.sin(a) * 0.04),
        new THREE.Vector3(-Math.cos(a) * 0.03, -len * 0.75, -Math.sin(a) * 0.03),
        new THREE.Vector3(0, -len, 0),
      ]);
      grp.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.011, 5, false), i % 2 === 0 ? bellMat : coreMat));
      bodyPivot.add(grp);
      tentacleGroups.push(grp);
    }
  } else if (pattern === 'sovereign_king') {
    // >$100,000 ULTRA-APEX 1% DROP: Sovereign Galaxy Dragon-Leviathan ★
    const armorMat = new THREE.MeshPhysicalMaterial({
      color: '#090d1a',
      map: getPatternTexture('leviathan'),
      bumpMap: scaleBump,
      bumpScale: 0.012,
      roughness: 0.1,
      metalness: 0.78,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 1.0,
      iridescenceIOR: 1.54,
      emissive: '#312e81',
      emissiveIntensity: 0.5,
      envMapIntensity: 2.3,
    });
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 1.25,
      roughness: 0.08,
      metalness: 0.92,
      clearcoat: 1.0,
    });
    const plasmaMat = new THREE.MeshPhysicalMaterial({
      color: '#e879f9',
      emissive: '#22d3ee',
      emissiveIntensity: 1.85,
      roughness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });

    const hull = new THREE.Mesh(createStreamlinedBodyGeo(1.18, 0.22, 0.98, 24, 18), armorMat);
    bodyPivot.add(hull);

    // Golden crown halo ring orbiting subtly behind head
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.016, 10, 32), goldMat);
    halo.position.set(0, 0.14, 0.26);
    halo.rotation.x = Math.PI * 0.15;
    dorsalFlutter.add(halo);
    bodyPivot.add(dorsalFlutter);

    // Tall blazing crown & dorsal crystal spines
    for (let i = 0; i < 8; i++) {
      const spH = i === 1 ? 0.44 : Math.max(0.14, 0.34 - i * 0.028);
      const spine = new THREE.Mesh(
        new THREE.ConeGeometry(0.032, spH, 6),
        i % 2 === 0 ? goldMat : plasmaMat
      );
      spine.position.set(0, 0.17 + spH * 0.4, 0.3 - i * 0.125);
      spine.rotation.x = -0.32;
      bodyPivot.add(spine);
    }

    // Glowing gill slits
    for (let i = 0; i < 5; i++) {
      const gz = 0.28 - i * 0.035;
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.11, 0.014), goldMat);
      lg.position.set(0.18, -0.005, gz);
      const rg = lg.clone();
      rg.position.x = -0.18;
      gillGroup.add(lg, rg);
    }
    bodyPivot.add(gillGroup);

    const le = buildRealisticEye(0.035, '#fde047', pupilMat, corneaMat, true);
    le.position.set(0.135, 0.06, 0.42);
    const re = le.clone();
    re.position.x = -0.135;
    re.scale.x = -1;
    headPivot.add(le, re);

    // Twin royal golden dragon horns
    const hGeo = new THREE.ConeGeometry(0.024, 0.28, 6);
    const lh = new THREE.Mesh(hGeo, goldMat);
    lh.position.set(0.095, 0.11, 0.45);
    lh.rotation.set(0.75, 0, -0.38);
    const rh = lh.clone();
    rh.position.x = -0.095;
    rh.rotation.z = 0.38;
    headPivot.add(lh, rh);

    jawPivot.position.set(0, -0.06, 0.34);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), armorMat);
    jaw.scale.set(1.05, 0.36, 1.45);
    jaw.position.set(0, -0.015, 0.09);
    jawPivot.add(jaw);
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    // Massive dragon-ray plasma wings
    const wingGeo = createFinShapeGeo([[0, 0], [0.56, -0.04], [0.46, -0.26], [0.1, -0.12]], 0.022);
    const lw = new THREE.Mesh(wingGeo, plasmaMat);
    lw.rotation.set(Math.PI * 0.42, 0.16, -0.14);
    leftPec.position.set(0.14, -0.06, 0.14);
    leftPec.add(lw);
    const rw = lw.clone();
    rw.scale.x = -1;
    rw.rotation.z = 0.14;
    rightPec.position.set(-0.14, -0.06, 0.14);
    rightPec.add(rw);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.44);
    const tailGeo = createFinShapeGeo(
      [[0, 0.06], [0.44, 0.44], [0.18, 0.02], [0.38, -0.35], [0, -0.05]],
      0.024
    );
    tailGeo.rotateY(Math.PI / 2);
    tailPivot.position.set(0, 0, -0.09);
    const tm = new THREE.Mesh(tailGeo, goldMat);
    tm.position.set(0, 0.04, -0.14);
    tailPivot.add(tm);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  } else {
    // Abyssal Leviathan ★ — bioluminescent deep-sea dragon-shark
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: '#0d1526',
      map: getPatternTexture('leviathan'),
      bumpMap: scaleBump,
      bumpScale: 0.008,
      roughness: 0.16,
      metalness: 0.55,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      iridescence: 0.78,
      iridescenceIOR: 1.48,
      emissive: '#083344',
      emissiveIntensity: 0.48,
      envMapIntensity: 1.75,
    });
    const glowMat = new THREE.MeshPhysicalMaterial({
      color: '#67e8f9',
      emissive: '#06b6d4',
      emissiveIntensity: 1.85,
      roughness: 0.1,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.92,
    });

    const hull = new THREE.Mesh(createStreamlinedBodyGeo(1.06, 0.19, 0.94, 22, 16), skinMat);
    bodyPivot.add(hull);

    for (let i = 0; i < 6; i++) {
      const spH = i === 1 ? 0.35 : Math.max(0.12, 0.27 - i * 0.032);
      const spine = new THREE.Mesh(new THREE.ConeGeometry(0.028, spH, 6), i % 2 === 0 ? glowMat : skinMat);
      spine.position.set(0, 0.14 + spH * 0.38, 0.2 - i * 0.13);
      spine.rotation.x = -0.35;
      bodyPivot.add(spine);
    }

    // Glowing gill slits
    for (let i = 0; i < 4; i++) {
      const gz = 0.25 - i * 0.036;
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.095, 0.012), glowMat);
      lg.position.set(0.155, -0.005, gz);
      const rg = lg.clone();
      rg.position.x = -0.155;
      gillGroup.add(lg, rg);
    }
    bodyPivot.add(gillGroup);

    const le = buildRealisticEye(0.03, '#22d3ee', pupilMat, corneaMat, true);
    le.position.set(0.118, 0.055, 0.36);
    const re = le.clone();
    re.position.x = -0.118;
    re.scale.x = -1;
    headPivot.add(le, re);

    // Articulated dragon-shark jaw
    jawPivot.position.set(0, -0.055, 0.3);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), skinMat);
    jaw.scale.set(1.0, 0.35, 1.35);
    jaw.position.set(0, -0.012, 0.08);
    jawPivot.add(jaw);
    headPivot.add(jawPivot);

    const hGeo = new THREE.ConeGeometry(0.018, 0.18, 5);
    const lh = new THREE.Mesh(hGeo, glowMat);
    lh.position.set(0.08, 0.08, 0.42);
    lh.rotation.set(0.9, 0, -0.35);
    const rh = lh.clone();
    rh.position.x = -0.08;
    rh.rotation.z = 0.35;
    headPivot.add(lh, rh);
    bodyPivot.add(headPivot);

    const wingGeo = createFinShapeGeo(
      [
        [0, 0],
        [0.44, -0.05],
        [0.35, -0.21],
        [0.08, -0.1],
      ],
      0.02
    );
    const lw = new THREE.Mesh(wingGeo, skinMat);
    lw.rotation.set(Math.PI * 0.42, 0.16, -0.14);
    leftPec.position.set(0.12, -0.06, 0.14);
    leftPec.add(lw);
    const rw = lw.clone();
    rw.scale.x = -1;
    rw.rotation.z = 0.14;
    rightPec.position.set(-0.12, -0.06, 0.14);
    rightPec.add(rw);
    bodyPivot.add(leftPec, rightPec);

    midTailPivot.position.set(0, 0, -0.38);
    const tailGeo = createFinShapeGeo(
      [
        [0, 0.05],
        [0.35, 0.35],
        [0.14, 0.02],
        [0.31, -0.27],
        [0, -0.04],
      ],
      0.022
    );
    tailGeo.rotateY(Math.PI / 2);
    tailPivot.position.set(0, 0, -0.08);
    const tm = new THREE.Mesh(tailGeo, glowMat);
    tm.position.set(0, 0.04, -0.12);
    tailPivot.add(tm);
    midTailPivot.add(tailPivot);
    bodyPivot.add(midTailPivot);
  }

  applyShadow(inner);
  inner.scale.setScalar(worldScale);

  let phase = Math.random() * Math.PI * 2;
  let breathPhase = Math.random() * Math.PI * 2;
  let smoothedTurn = 0;
  let jawOpen = 0;
  const isHorizontalTail =
    pattern === 'orca' || pattern === 'narwhal_ivory' || pattern === 'beluga_arctic';

  return {
    root,
    inner,
    update(
      dt: number,
      speedMult = 1,
      turnRate = 0,
      animState: FishAnimState = 'swim'
    ) {
      const clampedDt = Math.min(Math.max(dt, 0.001), 0.1);
      const isResting = animState === 'rest' || animState === 'idle';
      const isBurst = animState === 'chase' || animState === 'flee' || animState === 'attack';
      const isEating = animState === 'eat' || animState === 'attack';

      const freqScale = isResting ? 0.48 : isBurst ? 1.55 : animState === 'eat' ? 1.25 : 1.0;
      phase += clampedDt * 4.15 * Math.max(0.35, speedMult) * freqScale;
      breathPhase += clampedDt * (isResting ? 1.5 : isBurst ? 4.4 : 2.5);

      const ampScale = isResting ? 0.55 : isBurst ? 1.38 : 1.0;
      const clampedTurn = THREE.MathUtils.clamp(turnRate, -1.2, 1.2);
      smoothedTurn = THREE.MathUtils.lerp(smoothedTurn, clampedTurn, Math.min(1, clampedDt * 6));

      // Rhythmic gill breathing pulse
      const gillFlare = 1 + Math.sin(breathPhase) * (isResting ? 0.04 : isBurst ? 0.12 : 0.075);
      gillGroup.scale.x = gillFlare;

      // Mouth / jaw chomp for eating & shark attacks
      const targetJaw = isEating
        ? Math.max(0, Math.sin(phase * 2.2)) * (animState === 'attack' ? 0.48 : 0.34)
        : Math.max(0, Math.sin(breathPhase - 0.5)) * 0.04;
      jawOpen = THREE.MathUtils.lerp(jawOpen, targetJaw, Math.min(1, clampedDt * 12));
      jawPivot.rotation.x = jawOpen;

      const sway = Math.sin(phase);
      const swayLag = Math.sin(phase - 0.78);

      if (pattern === 'jellyfish_moon' || pattern === 'crystal_jelly') {
        const pulse = Math.sin(phase * 0.58);
        const sx = 1 + pulse * (isResting ? 0.07 : 0.125);
        const sy = 1 - pulse * (isResting ? 0.06 : 0.1);
        jellyBell.scale.set(sx, sy, sx);
        bodyPivot.position.y = Math.sin(phase * 0.58 - 0.5) * 0.07;
        bodyPivot.rotation.z = THREE.MathUtils.lerp(
          bodyPivot.rotation.z,
          smoothedTurn * -0.18 + Math.sin(phase * 0.25) * 0.06,
          Math.min(1, clampedDt * 5)
        );
        for (let i = 0; i < tentacleGroups.length; i++) {
          const tg = tentacleGroups[i];
          tg.rotation.x = Math.sin(phase * 0.65 + i * 0.65) * 0.16 * ampScale;
          tg.rotation.z = Math.cos(phase * 0.55 + i * 0.85) * 0.14 * ampScale - smoothedTurn * 0.2;
        }
      } else if (pattern === 'royal_nautilus') {
        bodyPivot.position.y = Math.sin(phase * 0.55) * 0.05;
        bodyPivot.rotation.x = Math.cos(phase * 0.5) * 0.08;
        for (let i = 0; i < tentacleGroups.length; i++) {
          tentacleGroups[i].rotation.y = Math.sin(phase * 1.4 + i * 0.7) * 0.22 * ampScale;
          tentacleGroups[i].rotation.x = Math.cos(phase * 1.2 + i * 0.6) * 0.12;
        }
      } else if (pattern === 'electric_eel') {
        // Sinuous eel wave!
        bodyPivot.rotation.y = sway * 0.14 * ampScale;
        midTailPivot.rotation.y = Math.sin(phase - 0.85) * 0.34 * ampScale + smoothedTurn * 0.3;
        tailPivot.rotation.y = Math.sin(phase - 1.65) * 0.42 * ampScale + smoothedTurn * 0.25;
      } else if (pattern === 'eagle_ray') {
        const flap = Math.sin(phase * 0.68);
        leftPec.rotation.z = flap * 0.36 * ampScale - smoothedTurn * 0.16;
        rightPec.rotation.z = -flap * 0.36 * ampScale - smoothedTurn * 0.16;
        bodyPivot.position.y = Math.sin(phase * 0.68 - 0.4) * 0.04;
        bodyPivot.rotation.x = Math.cos(phase * 0.68) * 0.05;
        midTailPivot.rotation.y = Math.sin(phase * 0.85) * 0.14 + smoothedTurn * 0.26;
        midTailPivot.rotation.x = Math.sin(phase * 0.68 - 0.6) * 0.08;
      } else if (pattern === 'seahorse_gold') {
        bodyPivot.position.y = Math.sin(phase * 0.5) * 0.055;
        bodyPivot.rotation.x = Math.sin(phase * 0.4) * 0.06 + (isEating ? 0.18 : 0);
        headPivot.rotation.y = -smoothedTurn * 0.22;
        dorsalFlutter.rotation.y = Math.sin(phase * 3.4) * 0.44 * ampScale;
        leftPec.rotation.y = Math.sin(phase * 2.8) * 0.34;
        rightPec.rotation.y = -Math.sin(phase * 2.8) * 0.34;
      } else if (isHorizontalTail) {
        // Orca, Narwhal, Beluga: vertical tail fluke drive + lateral turn bend
        midTailPivot.rotation.x = sway * 0.16 * ampScale;
        tailPivot.rotation.x = swayLag * 0.27 * ampScale;
        midTailPivot.rotation.y = smoothedTurn * 0.22;
        tailPivot.rotation.y = smoothedTurn * 0.18;
        headPivot.rotation.y = -smoothedTurn * 0.14;
        bodyPivot.rotation.x = Math.sin(phase + 0.3) * 0.038 * ampScale;
        leftPec.rotation.z = Math.sin(phase * 0.65) * 0.11 + smoothedTurn * 0.1;
        rightPec.rotation.z = -Math.sin(phase * 0.65) * 0.11 + smoothedTurn * 0.1;
      } else {
        // Sharks, Discus, Arowana, Leviathan, Sovereign King: multi-segment lateral S-wave + true turn-flex!
        const bendFactor = pattern === 'discus_blue' ? 0.14 : pattern === 'arowana_gold' ? 0.22 : 0.19;
        const tailFactor = pattern === 'arowana_gold' ? 0.34 : 0.27;
        const bodyFactor = pattern === 'arowana_gold' ? 0.065 : 0.044;

        midTailPivot.rotation.y = sway * bendFactor * ampScale + smoothedTurn * 0.28;
        tailPivot.rotation.y = swayLag * tailFactor * ampScale + smoothedTurn * 0.24;
        bodyPivot.rotation.y = Math.sin(phase + 0.45) * bodyFactor * ampScale;
        headPivot.rotation.y = -smoothedTurn * 0.16 - Math.sin(phase + 0.9) * 0.025;
        bodyPivot.position.y = Math.sin(phase * 0.45) * (isResting ? 0.025 : 0.015);
        leftPec.rotation.z = Math.sin(phase * 0.85) * (isResting ? 0.22 : 0.15) + smoothedTurn * 0.12;
        rightPec.rotation.z = -Math.sin(phase * 0.85) * (isResting ? 0.22 : 0.15) + smoothedTurn * 0.12;
        leftPec.rotation.y = Math.cos(phase * 0.85) * 0.09;
        rightPec.rotation.y = -Math.cos(phase * 0.85) * 0.09;
        if (pattern === 'sovereign_king') {
          dorsalFlutter.rotation.z += clampedDt * 1.4;
        }
      }
    },
  };
}
