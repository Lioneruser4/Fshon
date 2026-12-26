import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl } from './paths';
import { DecorDefinition } from './types';

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(assetUrl('draco/gltf/'));
const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);
const glbCache = new Map<string, Promise<GLTF>>();
const isMobileDevice =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.innerWidth <= 900));

function loadDecorGlb(file: string): Promise<GLTF> {
  const url = assetUrl(file);
  let p = glbCache.get(url);
  if (!p) {
    p = new Promise<GLTF>((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });
    glbCache.set(url, p);
  }
  return p;
}

export interface DecorInstance {
  group: THREE.Group;
  update?: (elapsed: number) => void;
}

// --- Procedural PBR textures for realistic museum-grade aquarium decorations ---
const decorTexCache = new Map<string, THREE.CanvasTexture>();

function getDecorTex(key: string, builder: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 256, h = 256): THREE.CanvasTexture {
  const existing = decorTexCache.get(key);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  builder(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  decorTexCache.set(key, tex);
  return tex;
}

function getContactShadowDisc(radius = 2.6, opacity = 0.42): THREE.Mesh {
  const tex = getDecorTex('contact_shadow', (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(2, 12, 20, 0.85)');
    g.addColorStop(0.55, 'rgba(2, 12, 20, 0.42)');
    g.addColorStop(1, 'rgba(2, 12, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 128, 128);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  return m;
}

function getWoodPlankTex(): THREE.CanvasTexture {
  return getDecorTex('wood_planks', (ctx, w, h) => {
    ctx.fillStyle = '#5a361d';
    ctx.fillRect(0, 0, w, h);
    const rows = 6;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = r % 2 === 0 ? '#694022' : '#533219';
      ctx.fillRect(0, r * rh + 2, w, rh - 3);
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(30,15,6,0.22)' : 'rgba(130,85,44,0.18)';
        ctx.fillRect(0, r * rh + Math.random() * rh, w, 1.5);
      }
      ctx.fillStyle = '#2b160a';
      ctx.fillRect(0, r * rh, w, 2);
    }
  });
}

function getStuccoWallTex(): THREE.CanvasTexture {
  return getDecorTex('stucco_wall', (ctx, w, h) => {
    ctx.fillStyle = '#ece2cf';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const tone = Math.random();
      ctx.fillStyle =
        tone > 0.7 ? 'rgba(255,250,240,0.28)' : tone > 0.35 ? 'rgba(175,155,126,0.18)' : 'rgba(92,118,108,0.12)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 6, 3 + Math.random() * 5);
    }
    // Lower damp stone courses
    ctx.fillStyle = 'rgba(72, 92, 86, 0.25)';
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
  });
}

function getTerracottaTileTex(): THREE.CanvasTexture {
  return getDecorTex('terracotta_tiles', (ctx, w, h) => {
    ctx.fillStyle = '#9a3412';
    ctx.fillRect(0, 0, w, h);
    const cols = 8;
    const rows = 8;
    const cw = w / cols;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ox = (r % 2) * (cw * 0.5);
        ctx.fillStyle = (r + c) % 2 === 0 ? '#c2410c' : '#b43b0a';
        ctx.beginPath();
        ctx.roundRect(c * cw + ox - cw * 0.5, r * rh + 2, cw - 2, rh - 2, 5);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 180, 120, 0.14)';
        ctx.fillRect(c * cw + ox - cw * 0.4, r * rh + 3, cw * 0.4, rh - 6);
      }
    }
  });
}

function getStoneBrickTex(): THREE.CanvasTexture {
  return getDecorTex('stone_brick', (ctx, w, h) => {
    ctx.fillStyle = '#4f5d66';
    ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < 6; r++) {
      const rh = h / 6;
      const ox = (r % 2) * 28;
      for (let c = -1; c < 6; c++) {
        const bw = 54;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#6e7b84' : '#5e6b73';
        ctx.fillRect(c * bw + ox + 2, r * rh + 2, bw - 4, rh - 4);
        ctx.fillStyle = 'rgba(110, 148, 124, 0.14)';
        if ((r + c) % 3 === 0) ctx.fillRect(c * bw + ox + 2, r * rh + 2, bw - 4, rh * 0.35);
      }
    }
  });
}

function createCarMesh(isLit: boolean): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: isLit ? '#0284c7' : '#5a6e7a',
    roughness: isLit ? 0.18 : 0.72,
    metalness: isLit ? 0.82 : 0.22,
    clearcoat: isLit ? 1.0 : 0.1,
    clearcoatRoughness: isLit ? 0.08 : 0.6,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: isLit ? '#7dd3fc' : '#263845',
    roughness: 0.06,
    metalness: 0.2,
    transparent: true,
    opacity: isLit ? 0.68 : 0.86,
    clearcoat: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.92, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: isLit ? '#f1f5f9' : '#94a3b8', metalness: 0.92, roughness: 0.18 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.55 });

  // Sculpted aerodynamic side-profile hull (ExtrudeGeometry with smooth bevels!)
  const carProfile = new THREE.Shape();
  carProfile.moveTo(-2.15, 0.42);
  carProfile.lineTo(2.12, 0.42);
  carProfile.quadraticCurveTo(2.35, 0.55, 2.24, 0.85); // front bumper
  carProfile.quadraticCurveTo(1.75, 1.06, 1.05, 1.12); // sleek hood
  carProfile.quadraticCurveTo(0.45, 1.72, -0.35, 1.72); // sloped windshield & roof
  carProfile.quadraticCurveTo(-1.15, 1.66, -1.78, 1.18); // fastback rear glass
  carProfile.lineTo(-2.22, 1.06); // rear deck
  carProfile.quadraticCurveTo(-2.34, 0.72, -2.15, 0.42); // diffuser
  const hullGeo = new THREE.ExtrudeGeometry(carProfile, {
    depth: 1.68,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.1,
    bevelSegments: 3,
    curveSegments: 10,
  });
  hullGeo.translate(0, 0, -0.84);
  const hull = new THREE.Mesh(hullGeo, bodyMat);
  g.add(hull);

  // Tinted panoramic cabin glass band
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.58, 1.15);
  cabinShape.lineTo(0.92, 1.15);
  cabinShape.quadraticCurveTo(0.38, 1.61, -0.34, 1.61);
  cabinShape.quadraticCurveTo(-1.02, 1.56, -1.58, 1.15);
  const glassGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.74,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  glassGeo.translate(0, 0, -0.87);
  g.add(new THREE.Mesh(glassGeo, glassMat));

  // Front grille & splitter
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 1.88), trimMat);
  splitter.position.set(2.14, 0.44, 0);
  g.add(splitter);

  // Dual rear exhaust pipes
  const exGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.28, 10);
  exGeo.rotateZ(Math.PI / 2);
  for (const ez of [-0.52, 0.52]) {
    const ex = new THREE.Mesh(exGeo, rimMat);
    ex.position.set(-2.22, 0.48, ez);
    g.add(ex);
  }

  // Sculpted side mirrors
  for (const mz of [-0.98, 0.98]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.22), bodyMat);
    mirror.position.set(0.68, 1.18, mz);
    g.add(mirror);
  }

  // Sport GT wing on lit sports car
  if (isLit) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 1.98), trimMat);
    wing.position.set(-2.06, 1.54, 0);
    wing.rotation.z = 0.12;
    g.add(wing);
    for (const sz of [-0.62, 0.62]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.08), rimMat);
      strut.position.set(-2.02, 1.32, sz);
      g.add(strut);
    }
  }

  // Detailed alloy wheels with spoked rims & brake disc hints
  const wheelGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.34, 18);
  wheelGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.36, 12);
  rimGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.39, 8);
  hubGeo.rotateX(Math.PI / 2);
  const wheelPositions: [number, number][] = [
    [-1.32, 0.95],
    [-1.32, -0.95],
    [1.36, 0.95],
    [1.36, -0.95],
  ];
  for (const [wx, wz] of wheelPositions) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, 0.44, wz);
    g.add(w);
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.position.set(wx, 0.44, wz);
    g.add(r);
    const h = new THREE.Mesh(hubGeo, trimMat);
    h.position.set(wx, 0.44, wz);
    g.add(h);
  }

  // Crisp LED headlights & glowing underwater beams
  const hlMat = new THREE.MeshStandardMaterial({
    color: isLit ? '#fef9c3' : '#94a3b8',
    emissive: isLit ? '#fde047' : '#000000',
    emissiveIntensity: isLit ? 2.6 : 0,
  });
  for (const hz of [-0.6, 0.6]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.44), hlMat);
    hl.position.set(2.22, 0.8, hz);
    g.add(hl);
    if (isLit) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 4.0, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#fef08a',
          transparent: true,
          opacity: 0.15,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      cone.rotation.z = Math.PI / 2;
      cone.position.set(4.15, 0.68, hz);
      g.add(cone);
    }
  }

  if (isLit) {
    const tailMat = new THREE.MeshStandardMaterial({
      color: '#fca5a5',
      emissive: '#ef4444',
      emissiveIntensity: 2.2,
    });
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 1.56), tailMat);
    tailBar.position.set(-2.26, 0.96, 0);
    g.add(tailBar);

    const glowPad = new THREE.Mesh(
      new THREE.PlaneGeometry(4.7, 2.3),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    glowPad.rotation.x = -Math.PI / 2;
    glowPad.position.y = 0.06;
    g.add(glowPad);
  }

  g.add(getContactShadowDisc(2.8, 0.46));
  return g;
}

function createLitVilla(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ map: getStoneBrickTex(), roughness: 0.88 });
  const wallMat = new THREE.MeshStandardMaterial({ map: getStuccoWallTex(), roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ map: getTerracottaTileTex(), roughness: 0.68 });
  const woodMat = new THREE.MeshStandardMaterial({ map: getWoodPlankTex(), roughness: 0.82 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d49d24', metalness: 0.85, roughness: 0.25 });
  const glowWinMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 2.1,
    roughness: 0.18,
  });

  // Stone foundation plinth & front steps
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.55, 3.8), stoneMat);
  plinth.position.y = 0.28;
  g.add(plinth);
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 0.55), stoneMat);
  step.position.set(0, 0.13, 2.05);
  g.add(step);

  // Main textured stucco villa walls
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.4, 3.2), wallMat);
  body.position.y = 2.25;
  g.add(body);

  // Subtle decorative horizontal belt cornice
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.16, 3.45), stoneMat);
  cornice.position.y = 2.38;
  g.add(cornice);

  // Overhanging pitched terracotta roof (ExtrudeGeometry gable!)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-2.85, 0);
  roofShape.lineTo(0, 1.95);
  roofShape.lineTo(2.85, 0);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 3.76,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  roofGeo.translate(0, 0, -1.88);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 3.92;
  g.add(roof);

  // Stone chimney with cap
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.5, 0.68), stoneMat);
  chimney.position.set(1.45, 5.1, -0.75);
  g.add(chimney);
  const chimCap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 0.84), roofMat);
  chimCap.position.set(1.45, 5.88, -0.75);
  g.add(chimCap);

  // Recessed framed glowing windows with wooden mullions
  const winPositions: [number, number][] = [
    [-1.4, 3.1],
    [1.4, 3.1],
    [-1.4, 1.45],
    [1.4, 1.45],
  ];
  for (const [wx, wy] of winPositions) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.0, 0.18), woodMat);
    frame.position.set(wx, wy, 1.58);
    g.add(frame);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.78, 0.2), glowWinMat);
    pane.position.set(wx, wy, 1.6);
    g.add(pane);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.1, 0.28), stoneMat);
    sill.position.set(wx, wy - 0.52, 1.65);
    g.add(sill);
  }

  // Wooden door with stone arch trim & bronze knob
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.72, 0.22), stoneMat);
  doorFrame.position.set(0, 1.38, 1.57);
  g.add(doorFrame);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.52, 0.25), woodMat);
  door.position.set(0, 1.3, 1.59);
  g.add(door);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), brassMat);
  knob.position.set(0.32, 1.25, 1.74);
  g.add(knob);

  // Hanging porch lantern
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), glowWinMat);
  lantern.position.set(0, 2.48, 1.88);
  g.add(lantern);

  if (!isMobileDevice) {
    const point = new THREE.PointLight('#fbbf24', 18, 12, 2);
    point.position.set(0, 2.6, 2.5);
    g.add(point);
  }

  g.add(getContactShadowDisc(3.2, 0.48));
  return g;
}

function createTreasureChestLit(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: getWoodPlankTex(), roughness: 0.78 });
  const gold = new THREE.MeshStandardMaterial({
    color: '#e6b133',
    roughness: 0.22,
    metalness: 0.94,
    envMapIntensity: 1.5,
  });
  const coinMat = new THREE.MeshStandardMaterial({
    color: '#fde047',
    emissive: '#d97706',
    emissiveIntensity: 0.65,
    metalness: 0.92,
    roughness: 0.18,
  });

  // Heavy weathered chest body
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.38, 1.96), wood);
  base.position.y = 0.72;
  g.add(base);

  // Forged riveted gold straps around body
  [-1.25, -0.42, 0.42, 1.25].forEach((bx) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.44, 2.04), gold);
    band.position.set(bx, 0.72, 0);
    g.add(band);
  });

  // Overflowing mound of gleaming gold coins & jewels!
  const coinGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.06, 10);
  const mound = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    coinMat
  );
  mound.scale.set(1.15, 0.42, 0.72);
  mound.position.y = 1.26;
  g.add(mound);

  for (let i = 0; i < 14; i++) {
    const coin = new THREE.Mesh(coinGeo, coinMat);
    coin.position.set((Math.random() - 0.5) * 2.2, 1.38 + Math.random() * 0.34, (Math.random() - 0.5) * 1.15);
    coin.rotation.set(Math.random() * 1.2, Math.random() * 3, Math.random() * 1.2);
    g.add(coin);
  }
  const gemColors = ['#ef4444', '#10b981', '#38bdf8'];
  gemColors.forEach((gc, idx) => {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshPhysicalMaterial({
        color: gc,
        emissive: gc,
        emissiveIntensity: 0.75,
        roughness: 0.08,
        clearcoat: 1.0,
      })
    );
    gem.position.set(-0.65 + idx * 0.65, 1.62, 0.12 - idx * 0.08);
    g.add(gem);
  });

  // Curved barrel lid propped open
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 1.4, -0.96);
  lidPivot.rotation.x = -0.68;
  const lidGeo = new THREE.CylinderGeometry(0.98, 0.98, 3.12, 18, 1, false, 0, Math.PI);
  lidGeo.rotateZ(Math.PI / 2);
  const lid = new THREE.Mesh(lidGeo, wood);
  lid.position.set(0, 0, 0.96);
  lidPivot.add(lid);
  [-1.25, 0, 1.25].forEach((bx) => {
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.99, 0.075, 6, 16, Math.PI),
      gold
    );
    arc.rotation.y = Math.PI / 2;
    arc.position.set(bx, 0, 0.96);
    lidPivot.add(arc);
  });
  // Ornate brass lock plate
  const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.18), gold);
  lockPlate.position.set(0, 0.06, 1.94);
  lidPivot.add(lockPlate);
  g.add(lidPivot);

  if (!isMobileDevice) {
    const light = new THREE.PointLight('#f59e0b', 15, 10, 2);
    light.position.set(0, 2.3, 0.6);
    g.add(light);
  }

  g.add(getContactShadowDisc(2.2, 0.48));
  return g;
}

function createLighthouseLit(): DecorInstance {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ map: getStoneBrickTex(), roughness: 0.9 });
  const stripeTex = getDecorTex('lh_stripes', (ctx, w, h) => {
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f1f5f9' : '#c81e1e';
      ctx.fillRect(0, (i * h) / 6, w, h / 6);
    }
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = 'rgba(30,41,59,0.08)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 4, 4);
    }
  });
  const towerMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.68 });
  const darkIron = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.8 });
  const copperCap = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.48, metalness: 0.65 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#fef9c3',
    emissive: '#f5b727',
    emissiveIntensity: 3.0,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#e0faff',
    transparent: true,
    opacity: 0.42,
    roughness: 0.08,
    clearcoat: 1.0,
  });

  // Solid rocky stone base plinth
  const rockBase = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.35, 0.95, 14), stoneMat);
  rockBase.position.y = 0.45;
  g.add(rockBase);

  // Smooth tapered striped tower
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.56, 6.2, 22), towerMat);
  tower.position.y = 3.9;
  g.add(tower);

  // Small arched entrance door
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 1.05, 0.25),
    new THREE.MeshStandardMaterial({ map: getWoodPlankTex(), roughness: 0.82 })
  );
  door.position.set(0, 1.38, 1.48);
  g.add(door);

  // Gallery balcony deck & iron railing posts
  const balcony = new THREE.Mesh(new THREE.CylinderGeometry(1.26, 1.15, 0.26, 20), darkIron);
  balcony.position.y = 7.05;
  g.add(balcony);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.045, 6, 24), darkIron);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = 7.52;
  g.add(rail);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.45, 6), darkIron);
    post.position.set(Math.cos(a) * 1.2, 7.3, Math.sin(a) * 1.2);
    g.add(post);
  }

  // Fresnel glass lantern room + bright core beacon
  const glassRoom = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.18, 16), glassMat);
  glassRoom.position.y = 7.75;
  g.add(glassRoom);
  const lanternCore = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), lampMat);
  lanternCore.position.y = 7.75;
  g.add(lanternCore);

  // Patina copper dome roof & spire
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.05, 18), copperCap);
  cap.position.y = 8.85;
  g.add(cap);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.72, 6), darkIron);
  spire.position.y = 9.55;
  g.add(spire);

  // Rotating golden twin beam!
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 7.75;
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fde047',
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cone1 = new THREE.Mesh(new THREE.ConeGeometry(1.9, 10.5, 16, 1, true), beamMat);
  cone1.rotation.z = Math.PI / 2;
  cone1.position.x = 5.4;
  const cone2 = cone1.clone();
  cone2.rotation.z = -Math.PI / 2;
  cone2.position.x = -5.4;
  beamPivot.add(cone1, cone2);
  g.add(beamPivot);

  if (!isMobileDevice) {
    const light = new THREE.PointLight('#fde047', 22, 16, 2);
    light.position.set(0, 7.8, 0.8);
    g.add(light);
  }

  g.add(getContactShadowDisc(2.6, 0.5));

  return {
    group: g,
    update(elapsed: number) {
      beamPivot.rotation.y = elapsed * 0.85;
    },
  };
}

interface FerrariPalette {
  bodyHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  underglowHex: string;
  headlightHex: string;
  taillightHex: string;
  rimHex: string;
}

const FERRARI_PALETTES: Record<string, FerrariPalette> = {
  car_plain: {
    bodyHex: '#dc2626',
    metalness: 0.78,
    roughness: 0.16,
    clearcoat: 1.0,
    underglowHex: '#ef4444',
    headlightHex: '#ffffff',
    taillightHex: '#ff2233',
    rimHex: '#e2e8f0',
  },
  car_lit: {
    bodyHex: '#0284c7',
    metalness: 0.85,
    roughness: 0.14,
    clearcoat: 1.0,
    underglowHex: '#22d3ee',
    headlightHex: '#e0faff',
    taillightHex: '#f43f5e',
    rimHex: '#f8fafc',
  },
  ferrari_black: {
    bodyHex: '#18181b',
    metalness: 0.72,
    roughness: 0.34,
    clearcoat: 0.65,
    underglowHex: '#f43f5e',
    headlightHex: '#fffbeb',
    taillightHex: '#ff1744',
    rimHex: '#cbd5e1',
  },
  ferrari_gold: {
    bodyHex: '#eab308',
    metalness: 0.94,
    roughness: 0.12,
    clearcoat: 1.0,
    underglowHex: '#fde047',
    headlightHex: '#fef9c3',
    taillightHex: '#ff2a2a',
    rimHex: '#fef08a',
  },
};

function isFerrariKind(kind: string): boolean {
  return kind in FERRARI_PALETTES;
}

function styleFerrariClone(clone: THREE.Object3D, kind: string): void {
  const pal = FERRARI_PALETTES[kind] ?? FERRARI_PALETTES.car_plain;
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: pal.bodyHex,
    metalness: pal.metalness,
    roughness: pal.roughness,
    clearcoat: pal.clearcoat,
    clearcoatRoughness: 0.06,
    envMapIntensity: isMobileDevice ? 1.2 : 1.55,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    metalness: 0.25,
    roughness: 0.05,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: pal.headlightHex,
    emissiveIntensity: 2.4,
    roughness: 0.08,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#ff2a2a',
    emissive: pal.taillightHex,
    emissiveIntensity: 2.1,
    roughness: 0.12,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: pal.rimHex,
    metalness: 0.96,
    roughness: 0.12,
    envMapIntensity: 1.4,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#111317',
    metalness: 0.05,
    roughness: 0.9,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: '#1e242b',
    metalness: 0.35,
    roughness: 0.42,
  });

  clone.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const mat = mesh.material as THREE.Material;
    const name = (mat?.name || '').toLowerCase();
    const mName = (mesh.name || '').toLowerCase();

    if (name.includes('body_color') || mName === 'body') {
      mesh.material = bodyMat;
    } else if (name.includes('glass_gray') || name.includes('glass') && !name.includes('tail') && !name.includes('projector')) {
      mesh.material = glassMat;
    } else if (name.includes('projector_glass') || name.includes('turn_signal')) {
      mesh.material = headlightMat;
    } else if (name.includes('taillight')) {
      mesh.material = taillightMat;
    } else if (name.includes('chrome')) {
      mesh.material = chromeMat;
    } else if (name.includes('tire')) {
      mesh.material = tireMat;
    } else if (name.includes('carbon')) {
      mesh.material = carbonMat;
    }
  });
}

function normalizeFerrari(clone: THREE.Object3D, targetLen = 5.6): THREE.Vector3 {
  // Turn side-on toward the front aquarium glass for showcase display!
  clone.rotation.set(0, Math.PI * 0.5, 0);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxHoriz = Math.max(0.01, size.x, size.z);
  const scaleFactor = targetLen / maxHoriz;
  clone.scale.setScalar(scaleFactor);
  clone.position.set(
    -center.x * scaleFactor,
    -box.min.y * scaleFactor,
    -center.z * scaleFactor
  );
  return size.multiplyScalar(scaleFactor);
}

const DECOR_WORLD_SCALE = 1.95;

export function buildDecorInstance(def: DecorDefinition): DecorInstance {
  const root = new THREE.Group();
  root.position.set(def.defaultX, 0.05, def.defaultZ);
  root.scale.setScalar(def.scale * DECOR_WORLD_SCALE);

  if (isFerrariKind(def.kind)) {
    const pal = FERRARI_PALETTES[def.kind];
    root.add(getContactShadowDisc(3.2, 0.52));
    root.add(createFloorGlowDisc(pal.underglowHex, 3.3, 0.42));

    const glbFile = def.modelFile ?? 'models/decor/ferrari.glb';
    loadDecorGlb(glbFile)
      .then((gltf) => {
        const clone = gltf.scene.clone(true);
        styleFerrariClone(clone, def.kind);
        normalizeFerrari(clone, 5.4);
        root.add(clone);

        if (!isMobileDevice) {
          const underLight = new THREE.PointLight(pal.underglowHex, 18, 12, 2);
          underLight.position.set(0, 1.4, 1.8);
          root.add(underLight);
        }
      })
      .catch(() => {
        root.add(createCarMesh(def.isLit));
      });
    return { group: root };
  }
  if (def.kind === 'house_lit') {
    root.add(createLitVilla());
    return { group: root };
  }
  if (def.kind === 'chest_lit') {
    root.add(createFloorGlowDisc('#fbbf24', 2.8, 0.36));
    root.add(createTreasureChestLit());
    return { group: root };
  }
  if (def.kind === 'lighthouse_lit') {
    root.add(createFloorGlowDisc('#fde047', 3.2, 0.3));
    const inst = createLighthouseLit();
    root.add(inst.group);
    return { group: root, update: inst.update };
  }
  if (def.kind === 'led_arch_lit') {
    const inst = createLedCoralArch();
    root.add(inst.group);
    return { group: root, update: inst.update };
  }
  if (def.kind === 'pearl_lamp_lit') {
    const inst = createPearlLamp();
    root.add(inst.group);
    return { group: root, update: inst.update };
  }
  if (def.kind === 'volcano_lit') {
    const inst = createNeonVolcano();
    root.add(inst.group);
    return { group: root, update: inst.update };
  }
  if (def.kind === 'bubble_wall_lit') {
    const inst = createBubbleWall();
    root.add(inst.group);
    return { group: root, update: inst.update };
  }
  if (def.kind === 'modern_villa_lit') {
    root.add(createModernVillaLit());
    return { group: root };
  }
  if (def.kind === 'temple_lit') {
    const inst = createTempleLit();
    root.add(inst.group);
    return { group: root, update: inst.update };
  }
  if (def.kind === 'lantern_pagoda_lit') {
    const inst = createLanternPagodaLit();
    root.add(inst.group);
    return { group: root, update: inst.update };
  }
  if (def.kind === 'crystal_fountain_lit') {
    const inst = createCrystalFountainLit();
    root.add(inst.group);
    return { group: root, update: inst.update };
  }

  // GLB-backed real CC0 props (house, castle bell tower, ships, boat, streetlight)
  if (def.modelFile) {
    root.add(getContactShadowDisc(def.kind === 'sail_ship' ? 3.4 : 2.6, 0.44));
    loadDecorGlb(def.modelFile)
      .then((gltf) => {
        const clone = gltf.scene.clone(true);
        // Smooth PBR sheen enhancement so GLB props look crisp & realistic underwater
        clone.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m) => {
              if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                const sm = m as THREE.MeshStandardMaterial;
                sm.flatShading = false;
                if (sm.map) sm.map.colorSpace = THREE.SRGBColorSpace;
                sm.envMapIntensity = isMobileDevice ? 1.05 : 1.35;
                if (sm.roughness > 0.85) sm.roughness = 0.68;
                if (
                  def.kind === 'mint_amethyst_crystal' ||
                  def.kind === 'mint_alien_crystal' ||
                  def.kind === 'mint_quartz_crystal' ||
                  def.kind === 'mint_abalone_shell'
                ) {
                  sm.emissive.set(def.accentColor || '#a855f7');
                  sm.emissiveIntensity = def.kind === 'mint_abalone_shell' ? 0.25 : 0.62;
                  sm.roughness = 0.18;
                  sm.metalness = 0.35;
                } else if (def.kind === 'mint_volcano') {
                  sm.emissive.set('#ea580c');
                  sm.emissiveIntensity = 0.28;
                } else if (def.kind === 'mint_oil_lamp') {
                  sm.emissive.set('#fde047');
                  sm.emissiveIntensity = 0.42;
                }
                sm.needsUpdate = true;
              }
            });
          }
        });

        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const targetH =
          def.kind === 'castle_lit'
            ? 8.5
            : def.kind === 'mint_pirate_ship'
            ? 7.2
            : def.kind === 'sail_ship'
            ? 6.4
            : def.kind === 'streetlight_lit' || def.kind === 'mint_temple_statue'
            ? 6.2
            : def.kind === 'mint_stone_arch'
            ? 5.8
            : def.kind === 'mint_volcano'
            ? 5.6
            : def.kind === 'house_plain'
            ? 5.0
            : def.kind === 'mint_amethyst_crystal' || def.kind === 'mint_alien_crystal' || def.kind === 'mint_quartz_crystal'
            ? 4.8
            : def.kind === 'mint_coral_rock' || def.kind === 'mint_oil_lamp'
            ? 4.2
            : def.kind === 'viking_boat' || def.kind === 'mint_treasure_chest'
            ? 3.6
            : def.kind === 'mint_abalone_shell'
            ? 2.8
            : def.kind === 'mint_starfish'
            ? 1.4
            : 2.2;

        const scaleFactor = targetH / Math.max(0.01, size.y);
        clone.scale.setScalar(scaleFactor);
        clone.position.set(
          -center.x * scaleFactor,
          -box.min.y * scaleFactor,
          -center.z * scaleFactor
        );
        root.add(clone);

        // Add glowing underwater bulbs/halos onto lit GLB props!
        if (def.kind === 'streetlight_lit' || def.kind === 'mint_oil_lamp') {
          const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(def.kind === 'mint_oil_lamp' ? 0.52 : 0.42, 12, 10),
            new THREE.MeshBasicMaterial({ color: '#fef9c3' })
          );
          bulb.position.set(def.kind === 'mint_oil_lamp' ? 0 : 0.6, def.kind === 'mint_oil_lamp' ? targetH * 0.55 : targetH - 0.5, 0);
          root.add(bulb);
          if (!isMobileDevice) {
            const p = new THREE.PointLight('#fde047', 24, 16, 2);
            p.position.copy(bulb.position);
            root.add(p);
          }
        } else if (def.kind === 'castle_lit') {
          const lantern = new THREE.Mesh(
            new THREE.SphereGeometry(0.45, 12, 10),
            new THREE.MeshBasicMaterial({ color: '#e9d5ff' })
          );
          lantern.position.set(0, targetH * 0.72, 1.4);
          root.add(lantern);
          if (!isMobileDevice) {
            const p = new THREE.PointLight('#c084fc', 24, 15, 2);
            p.position.copy(lantern.position);
            root.add(p);
          }
        } else if (def.isLit && !isMobileDevice) {
          const p = new THREE.PointLight(def.accentColor || '#38bdf8', 22, 15, 2);
          p.position.set(0, targetH * 0.55, 0.8);
          root.add(p);
        }
      })
      .catch(() => {
        // graceful fallback
      });
  }

  // Add subtle additive glow pool for existing lit props (car_lit, house_lit, streetlight_lit, castle_lit)
  if (
    def.isLit &&
    ![
      'chest_lit',
      'lighthouse_lit',
      'led_arch_lit',
      'pearl_lamp_lit',
      'volcano_lit',
      'bubble_wall_lit',
      'modern_villa_lit',
      'temple_lit',
      'lantern_pagoda_lit',
      'crystal_fountain_lit',
    ].includes(def.kind)
  ) {
    root.add(createFloorGlowDisc(def.accentColor || '#fde047', def.kind === 'castle_lit' ? 4.2 : 3.0, 0.32));
  }

  return { group: root };
}

function createFloorGlowDisc(colorHex: string, radius = 3.0, opacity = 0.34): THREE.Mesh {
  const tex = getDecorTex(`glow_disc_${colorHex}`, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, colorHex);
    g.addColorStop(0.38, `${colorHex}88`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 128, 128);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.05;
  return m;
}

function createLedCoralArch(): { group: THREE.Group; update: (elapsed: number) => void } {
  const g = new THREE.Group();
  g.add(getContactShadowDisc(3.8, 0.44));
  g.add(createFloorGlowDisc('#38bdf8', 4.0, 0.34));

  const rockMat = new THREE.MeshStandardMaterial({
    color: '#2c3d4f',
    roughness: 0.88,
    metalness: 0.08,
  });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: '#7dd3fc',
    emissive: '#06b6d4',
    emissiveIntensity: 1.55,
    roughness: 0.16,
  });
  const violetMat = new THREE.MeshStandardMaterial({
    color: '#e879f9',
    emissive: '#a855f7',
    emissiveIntensity: 1.45,
    roughness: 0.16,
  });

  // Natural volcanic stone arch
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.6, 0.05, 0.0),
    new THREE.Vector3(-2.1, 2.2, 0.15),
    new THREE.Vector3(-0.9, 3.85, -0.1),
    new THREE.Vector3(0.0, 4.1, 0.0),
    new THREE.Vector3(0.9, 3.85, 0.1),
    new THREE.Vector3(2.1, 2.2, -0.1),
    new THREE.Vector3(2.6, 0.05, 0.0),
  ]);
  const arch = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.62, 10, false), rockMat);
  g.add(arch);

  // Heavy reef plinths anchoring the arch
  for (const side of [-2.55, 2.55]) {
    const foot = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), rockMat);
    foot.scale.set(1.2, 0.55, 1.0);
    foot.position.set(side, 0.35, 0);
    g.add(foot);
  }

  // Glowing LED reef crystals along the arch
  const crystalGeo = new THREE.OctahedronGeometry(0.26, 0);
  crystalGeo.scale(0.65, 1.85, 0.65);
  const crystals: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const t = 0.08 + (i / 11) * 0.84;
    const pt = archCurve.getPoint(t);
    const mat = i % 2 === 0 ? cyanMat : violetMat;
    const c = new THREE.Mesh(crystalGeo, mat);
    c.position.set(pt.x, pt.y + 0.38, pt.z + (i % 2 === 0 ? 0.38 : -0.35));
    c.rotation.set((Math.random() - 0.5) * 0.5, i * 0.6, (0.5 - t) * 1.1);
    c.scale.setScalar(0.85 + (i % 3) * 0.25);
    g.add(c);
    crystals.push(c);
  }

  // Floating inner glow bubbles
  const orbMat = new THREE.MeshBasicMaterial({ color: '#e0faff', transparent: true, opacity: 0.72 });
  const orbs = Array.from({ length: 8 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), orbMat);
    m.position.set(-1.6 + i * 0.45, 0.6 + (i % 3) * 0.9, (i % 2 - 0.5) * 0.4);
    g.add(m);
    return { m, baseX: m.position.x, phase: i * 1.1 };
  });

  if (!isMobileDevice) {
    const p = new THREE.PointLight('#38bdf8', 22, 16, 2);
    p.position.set(0, 2.4, 0.5);
    g.add(p);
  }

  return {
    group: g,
    update(elapsed: number) {
      cyanMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 2.1) * 0.35;
      violetMat.emissiveIntensity = 1.3 + Math.cos(elapsed * 1.7) * 0.35;
      for (const o of orbs) {
        const y = ((elapsed * 0.85 + o.phase) % 3.4) + 0.4;
        o.m.position.y = y;
        o.m.position.x = o.baseX + Math.sin(elapsed * 2.2 + o.phase) * 0.14;
      }
    },
  };
}

function createPearlLamp(): { group: THREE.Group; update: (elapsed: number) => void } {
  const g = new THREE.Group();
  g.add(getContactShadowDisc(2.2, 0.42));
  g.add(createFloorGlowDisc('#fde68a', 3.0, 0.38));

  const shellMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.34,
    metalness: 0.14,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: '#fde6f3',
    emissive: '#f9a8d4',
    emissiveIntensity: 0.32,
    roughness: 0.22,
    metalness: 0.2,
  });
  const pearlMat = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: '#fbbf24',
    emissiveIntensity: 1.55,
    roughness: 0.08,
    metalness: 0.25,
  });

  // Lower fluted clam shell
  const lowShell = new THREE.Mesh(new THREE.SphereGeometry(1.18, 16, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), shellMat);
  lowShell.scale.set(1.25, 0.65, 1.0);
  lowShell.position.y = 0.72;
  g.add(lowShell);

  const lipRim = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.1, 8, 20), innerMat);
  lipRim.rotation.x = Math.PI / 2;
  lipRim.scale.set(1.25, 1.0, 1.0);
  lipRim.position.y = 0.74;
  g.add(lipRim);

  // Open upper clam shell tilted back to showcase the glowing pearl
  const topShell = new THREE.Mesh(new THREE.SphereGeometry(1.18, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), shellMat);
  topShell.scale.set(1.25, 0.7, 1.0);
  topShell.position.set(0, 0.85, -0.82);
  topShell.rotation.x = -0.98;
  g.add(topShell);

  // Radiant glowing pearl core + halo
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 16), pearlMat);
  pearl.position.set(0, 1.05, 0.05);
  g.add(pearl);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.86, 16, 12),
    new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  halo.position.copy(pearl.position);
  g.add(halo);

  if (!isMobileDevice) {
    const p = new THREE.PointLight('#fde047', 24, 15, 2);
    p.position.set(0, 1.6, 0.4);
    g.add(p);
  }

  return {
    group: g,
    update(elapsed: number) {
      const pulse = 1 + Math.sin(elapsed * 2.2) * 0.08;
      halo.scale.setScalar(pulse);
      pearlMat.emissiveIntensity = 1.4 + Math.sin(elapsed * 2.2) * 0.35;
    },
  };
}

function createNeonVolcano(): { group: THREE.Group; update: (elapsed: number) => void } {
  const g = new THREE.Group();
  g.add(getContactShadowDisc(3.2, 0.48));
  g.add(createFloorGlowDisc('#f97316', 3.4, 0.38));

  const rockMat = new THREE.MeshStandardMaterial({
    color: '#1e242b',
    roughness: 0.9,
    metalness: 0.08,
  });
  const lavaMat = new THREE.MeshStandardMaterial({
    color: '#fdba74',
    emissive: '#f97316',
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });

  // Sculpted jagged basalt volcano cone
  const coneGeo = new THREE.CylinderGeometry(0.68, 2.55, 3.6, 14, 4);
  const pos = coneGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ridge = 1 + Math.sin(Math.atan2(pz, px) * 5 + py * 0.7) * 0.1;
    pos.setX(i, px * ridge);
    pos.setZ(i, pz * ridge);
  }
  coneGeo.computeVertexNormals();
  const cone = new THREE.Mesh(coneGeo, rockMat);
  cone.position.y = 1.8;
  g.add(cone);

  // Glowing crater magma pool
  const crater = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.48, 0.16, 12), lavaMat);
  crater.position.y = 3.58;
  g.add(crater);

  // Molten lava streaks down 4 sides
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    const streak = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.8, 0.1), lavaMat);
    streak.position.set(Math.cos(a) * 1.15, 1.95, Math.sin(a) * 1.15);
    streak.rotation.y = -a;
    streak.rotation.z = Math.cos(a) * 0.44;
    streak.rotation.x = Math.sin(a) * 0.44;
    g.add(streak);
  }

  // Rising warm illuminated bubbles from crater
  const bubMat = new THREE.MeshBasicMaterial({ color: '#fed7aa', transparent: true, opacity: 0.72 });
  const bubs = Array.from({ length: 12 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.12 + (i % 3) * 0.04, 6, 6), bubMat);
    m.position.set((Math.random() - 0.5) * 0.5, 3.8, (Math.random() - 0.5) * 0.5);
    g.add(m);
    return { m, phase: i * 0.42, speed: 1.6 + (i % 4) * 0.35, ox: (Math.random() - 0.5) * 0.42, oz: (Math.random() - 0.5) * 0.42 };
  });

  if (!isMobileDevice) {
    const p = new THREE.PointLight('#fb923c', 26, 16, 2);
    p.position.set(0, 4.1, 0);
    g.add(p);
  }

  return {
    group: g,
    update(elapsed: number) {
      lavaMat.emissiveIntensity = 1.65 + Math.sin(elapsed * 3.1) * 0.45;
      for (const b of bubs) {
        const y = ((elapsed * b.speed + b.phase) % 5.6) + 3.6;
        b.m.position.y = y;
        b.m.position.x = b.ox + Math.sin(elapsed * 2.5 + b.phase) * 0.16;
        b.m.position.z = b.oz + Math.cos(elapsed * 2.1 + b.phase) * 0.12;
        const sc = 0.65 + ((y - 3.6) / 5.6) * 0.75;
        b.m.scale.setScalar(sc);
      }
    },
  };
}

function createBubbleWall(): { group: THREE.Group; update: (elapsed: number) => void } {
  const g = new THREE.Group();
  g.add(createFloorGlowDisc('#22d3ee', 3.4, 0.32));

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.28,
    metalness: 0.8,
  });
  const stripMat = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    emissive: '#06b6d4',
    emissiveIntensity: 2.0,
    roughness: 0.12,
  });

  // Sleek anodized aluminum LED airstone bar
  const bar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.28, 0.56), frameMat);
  bar.position.y = 0.14;
  g.add(bar);

  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.1, 0.26), stripMat);
  ledStrip.position.y = 0.3;
  g.add(ledStrip);

  // Curtain of crisp rising bubbles
  const bubMat = new THREE.MeshBasicMaterial({ color: '#e0faff', transparent: true, opacity: 0.58 });
  const bubCount = isMobileDevice ? 18 : 28;
  const bubs = Array.from({ length: bubCount }, (_, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.08 + (i % 3) * 0.03, 6, 6), bubMat);
    const bx = -2.45 + (i / Math.max(1, bubCount - 1)) * 4.9;
    m.position.set(bx, 0.4, 0);
    g.add(m);
    return { m, bx, phase: Math.random() * 8.5, speed: 1.9 + Math.random() * 1.6 };
  });

  const rgbColor = new THREE.Color();
  return {
    group: g,
    update(elapsed: number) {
      // Smooth slow RGB aquarium cycle (cyan -> blue -> violet -> teal)
      const hue = 0.5 + Math.sin(elapsed * 0.55) * 0.14;
      rgbColor.setHSL(hue, 0.92, 0.58);
      stripMat.emissive.copy(rgbColor);
      stripMat.color.copy(rgbColor).lerp(new THREE.Color('#ffffff'), 0.45);
      for (const b of bubs) {
        b.m.position.y = ((elapsed * b.speed + b.phase) % 8.4) + 0.35;
        b.m.position.x = b.bx + Math.sin(elapsed * 2.4 + b.phase) * 0.1;
      }
    },
  };
}

function getMarbleTex(): THREE.CanvasTexture {
  return getDecorTex('white_marble', (ctx, w, h) => {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(148,163,184,0.28)' : 'rgba(100,116,139,0.18)';
      ctx.lineWidth = 1.2 + Math.random() * 2.2;
      ctx.beginPath();
      let x = Math.random() * w;
      let y = 0;
      ctx.moveTo(x, y);
      for (let s = 0; s < 8; s++) {
        x += (Math.random() - 0.5) * 44;
        y += h / 8;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

function createModernVillaLit(): THREE.Group {
  const g = new THREE.Group();
  g.add(getContactShadowDisc(4.0, 0.48));
  g.add(createFloorGlowDisc('#38bdf8', 4.2, 0.38));

  const whiteWall = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45, metalness: 0.08 });
  const slateMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.42 });
  const woodMat = new THREE.MeshStandardMaterial({ map: getWoodPlankTex(), roughness: 0.7 });
  const glowWarm = new THREE.MeshStandardMaterial({
    color: '#fef9c3',
    emissive: '#fbbf24',
    emissiveIntensity: 2.0,
    roughness: 0.12,
  });
  const poolMat = new THREE.MeshStandardMaterial({
    color: '#7dd3fc',
    emissive: '#06b6d4',
    emissiveIntensity: 1.5,
    roughness: 0.08,
    metalness: 0.3,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    roughness: 0.05,
    metalness: 0.15,
    transparent: true,
    opacity: 0.48,
    clearcoat: 1.0,
  });

  // Elevated travertine deck + glowing turquoise infinity pool
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.48, 4.4), slateMat);
  deck.position.y = 0.24;
  g.add(deck);
  const pool = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 1.8), poolMat);
  pool.position.set(1.75, 0.49, 1.15);
  g.add(pool);

  // Ground floor warm-lit glass pavilion
  const groundBack = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.0, 2.1), whiteWall);
  groundBack.position.set(-1.1, 1.48, -0.5);
  g.add(groundBack);
  const warmCore1 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.65, 0.3), glowWarm);
  warmCore1.position.set(-1.1, 1.42, 0.48);
  g.add(warmCore1);
  const glass1 = new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.75, 0.08), glassMat);
  glass1.position.set(-1.1, 1.42, 0.68);
  g.add(glass1);

  // Cantilevered upper luxury volume + warm LED soffit strip
  const upperBox = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.9, 2.55), whiteWall);
  upperBox.position.set(0.25, 3.35, -0.15);
  g.add(upperBox);
  const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.22, 2.95), slateMat);
  roofTrim.position.set(0.25, 4.38, -0.15);
  g.add(roofTrim);
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.08, 0.16), glowWarm);
  ledStrip.position.set(0.25, 2.4, 1.05);
  g.add(ledStrip);
  const woodPanel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 0.12), woodMat);
  woodPanel.position.set(2.15, 3.32, 1.15);
  g.add(woodPanel);

  // Panoramic upper lit window
  const upperGlow = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.28, 0.12), glowWarm);
  upperGlow.position.set(-0.65, 3.34, 1.12);
  g.add(upperGlow);
  const upperGlass = new THREE.Mesh(new THREE.BoxGeometry(3.75, 1.38, 0.08), glassMat);
  upperGlass.position.set(-0.65, 3.34, 1.2);
  g.add(upperGlass);

  // Steel support pillar over pool
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.0, 10), slateMat);
  pillar.position.set(2.6, 1.48, 0.95);
  g.add(pillar);

  if (!isMobileDevice) {
    const p = new THREE.PointLight('#fbbf24', 24, 16, 2);
    p.position.set(-0.5, 2.8, 2.2);
    g.add(p);
  }
  return g;
}

function createTempleLit(): { group: THREE.Group; update: (elapsed: number) => void } {
  const g = new THREE.Group();
  g.add(getContactShadowDisc(4.4, 0.5));
  g.add(createFloorGlowDisc('#fde047', 4.4, 0.34));

  const marble = new THREE.MeshStandardMaterial({ map: getMarbleTex(), roughness: 0.42, metalness: 0.12 });
  const gold = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.9, roughness: 0.2 });
  const aquaCore = new THREE.MeshStandardMaterial({
    color: '#a5f3fc',
    emissive: '#06b6d4',
    emissiveIntensity: 1.9,
    roughness: 0.12,
  });
  const fireMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f97316',
    emissiveIntensity: 2.2,
    roughness: 0.16,
  });

  // 3-stepped marble stylobate podium
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.34, 4.4), marble);
  step1.position.y = 0.17;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.34, 3.85), marble);
  step2.position.y = 0.51;
  const step3 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.34, 3.3), marble);
  step3.position.y = 0.85;
  g.add(step1, step2, step3);

  // 8 fluted classical columns
  const colGeo = new THREE.CylinderGeometry(0.24, 0.28, 3.55, 14);
  const capGeo = new THREE.BoxGeometry(0.68, 0.22, 0.68);
  for (const x of [-2.2, -0.75, 0.75, 2.2]) {
    for (const z of [-1.15, 1.15]) {
      const col = new THREE.Mesh(colGeo, marble);
      col.position.set(x, 2.8, z);
      g.add(col);
      const cap = new THREE.Mesh(capGeo, gold);
      cap.position.set(x, 4.62, z);
      g.add(cap);
    }
  }

  // Entablature beam & triangular pediment roof
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.48, 3.5), marble);
  beam.position.y = 4.95;
  g.add(beam);
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-3.2, 0);
  pedShape.lineTo(0, 1.48);
  pedShape.lineTo(3.2, 0);
  pedShape.closePath();
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 3.65, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2 });
  pedGeo.translate(0, 0, -1.825);
  const pediment = new THREE.Mesh(pedGeo, marble);
  pediment.position.y = 5.18;
  g.add(pediment);

  // Golden glowing Atlantis crest + central aqua altar crystal
  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), gold);
  crest.position.set(0, 5.75, 1.9);
  g.add(crest);
  const altar = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.9, 12), marble);
  altar.position.set(0, 1.48, 0);
  g.add(altar);
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 1), aquaCore);
  orb.position.set(0, 2.55, 0);
  g.add(orb);

  // Twin front golden braziers with glowing flames
  for (const bx of [-2.85, 2.85]) {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.2, 10), gold);
    stand.position.set(bx, 0.95, 1.95);
    g.add(stand);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.65, 8), fireMat);
    flame.position.set(bx, 1.82, 1.95);
    g.add(flame);
  }

  if (!isMobileDevice) {
    const p = new THREE.PointLight('#38bdf8', 22, 16, 2);
    p.position.set(0, 2.9, 1.0);
    g.add(p);
  }

  return {
    group: g,
    update(elapsed: number) {
      orb.position.y = 2.58 + Math.sin(elapsed * 2.2) * 0.16;
      orb.rotation.y = elapsed * 1.1;
      fireMat.emissiveIntensity = 1.95 + Math.sin(elapsed * 6.4) * 0.35;
    },
  };
}

function createLanternPagodaLit(): { group: THREE.Group; update: (elapsed: number) => void } {
  const g = new THREE.Group();
  g.add(getContactShadowDisc(3.2, 0.46));
  g.add(createFloorGlowDisc('#fb7185', 3.4, 0.36));

  const lacquer = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.38, metalness: 0.16 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.46, metalness: 0.4 });
  const stoneMat = new THREE.MeshStandardMaterial({ map: getStoneBrickTex(), roughness: 0.85 });
  const gold = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.9, roughness: 0.22 });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#f97316',
    emissiveIntensity: 2.3,
    roughness: 0.18,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.65, 4.2), stoneMat);
  base.position.y = 0.32;
  g.add(base);

  // 3 stacked Japanese pagoda tiers with sweeping dark eaves & hanging glowing lanterns
  const tiers = [
    { y: 0.65, w: 3.1, h: 1.55, roofW: 4.9 },
    { y: 2.48, w: 2.3, h: 1.32, roofW: 3.85 },
    { y: 4.08, w: 1.55, h: 1.15, roofW: 2.85 },
  ];
  const lanterns: { mesh: THREE.Mesh; baseX: number }[] = [];
  for (const t of tiers) {
    const core = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.w), lacquer);
    core.position.y = t.y + t.h * 0.5;
    g.add(core);
    const win = new THREE.Mesh(new THREE.BoxGeometry(t.w * 0.56, t.h * 0.55, t.w + 0.08), lanternMat);
    win.position.y = t.y + t.h * 0.52;
    g.add(win);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(t.roofW * 0.68, 0.72, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = t.y + t.h + 0.28;
    g.add(roof);

    // 2 glowing corner hanging lanterns per tier
    for (const sx of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), lanternMat);
      l.scale.set(0.85, 1.18, 0.85);
      const bx = sx * (t.roofW * 0.44);
      l.position.set(bx, t.y + t.h - 0.14, t.roofW * 0.44);
      g.add(l);
      lanterns.push({ mesh: l, baseX: bx });
    }
  }

  // Golden rooftop finial spire
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 1.35, 10), gold);
  spire.position.y = 6.2;
  g.add(spire);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), gold);
  orb.position.y = 6.85;
  g.add(orb);

  if (!isMobileDevice) {
    const p = new THREE.PointLight('#fb923c', 22, 15, 2);
    p.position.set(0, 2.8, 1.8);
    g.add(p);
  }

  return {
    group: g,
    update(elapsed: number) {
      lanternMat.emissiveIntensity = 1.95 + Math.sin(elapsed * 2.8) * 0.35;
      for (let i = 0; i < lanterns.length; i++) {
        lanterns[i].mesh.position.x = lanterns[i].baseX + Math.sin(elapsed * 1.9 + i) * 0.04;
      }
    },
  };
}

function createCrystalFountainLit(): { group: THREE.Group; update: (elapsed: number) => void } {
  const g = new THREE.Group();
  g.add(getContactShadowDisc(3.5, 0.46));
  g.add(createFloorGlowDisc('#a855f7', 3.8, 0.4));

  const marble = new THREE.MeshStandardMaterial({ map: getMarbleTex(), roughness: 0.32, metalness: 0.15 });
  const gold = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.92, roughness: 0.18 });
  const waterGlow = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    emissive: '#38bdf8',
    emissiveIntensity: 1.5,
    roughness: 0.06,
    metalness: 0.2,
    transparent: true,
    opacity: 0.9,
  });
  const prismMat = new THREE.MeshStandardMaterial({
    color: '#e879f9',
    emissive: '#a855f7',
    emissiveIntensity: 1.9,
    roughness: 0.06,
    metalness: 0.5,
  });

  // Tiered marble basin
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.2, 0.72, 20), marble);
  basin.position.y = 0.36;
  g.add(basin);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.58, 0.14, 10, 24), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.72;
  g.add(rim);
  const pool = new THREE.Mesh(new THREE.CylinderGeometry(2.38, 2.38, 0.08, 20), waterGlow);
  pool.position.y = 0.7;
  g.add(pool);

  // Mid pedestal & upper bowl
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 1.55, 14), marble);
  stem.position.y = 1.45;
  g.add(stem);
  const midBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.75, 0.45, 18), marble);
  midBowl.position.y = 2.25;
  g.add(midBowl);
  const midWater = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.08, 18), waterGlow);
  midWater.position.y = 2.48;
  g.add(midWater);

  // Floating rotating color-shifting crystal prism crown!
  const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.76, 0), prismMat);
  prism.scale.set(0.82, 1.52, 0.82);
  prism.position.y = 3.85;
  g.add(prism);

  // Rising glowing water droplet orbs
  const dropMat = new THREE.MeshBasicMaterial({ color: '#e0faff', transparent: true, opacity: 0.78 });
  const drops = Array.from({ length: 14 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), dropMat);
    const angle = (i / 14) * Math.PI * 2;
    g.add(m);
    return { m, angle, phase: i * 0.35 };
  });

  if (!isMobileDevice) {
    const p = new THREE.PointLight('#c084fc', 26, 17, 2);
    p.position.set(0, 3.8, 0.6);
    g.add(p);
  }

  const col = new THREE.Color();
  return {
    group: g,
    update(elapsed: number) {
      prism.rotation.y = elapsed * 1.3;
      prism.position.y = 3.85 + Math.sin(elapsed * 2.4) * 0.22;
      const hue = 0.56 + Math.sin(elapsed * 0.7) * 0.22;
      col.setHSL(hue, 0.9, 0.62);
      prismMat.emissive.copy(col);
      prismMat.color.copy(col).lerp(new THREE.Color('#ffffff'), 0.45);
      for (const d of drops) {
        const t = (elapsed * 1.1 + d.phase) % 1;
        const r = t * 1.95;
        const arcY = 2.5 + Math.sin(t * Math.PI) * 1.65 - t * 1.8;
        d.m.position.set(Math.cos(d.angle) * r, arcY, Math.sin(d.angle) * r);
      }
    },
  };
}

// --- Shared single-context offscreen 3D thumbnail generator for ALL decorations ---
const decorThumbCache = new Map<string, string>();
const decorThumbListeners = new Map<string, Set<(url: string) => void>>();
const decorThumbQueue: DecorDefinition[] = [];
const decorQueuedIds = new Set<string>();
let decorThumbRunning = false;
let decorContextLost = false;
let decorIdleTimer = 0;
let decorRenderer: THREE.WebGLRenderer | null = null;
let decorScene: THREE.Scene | null = null;
let decorCam: THREE.PerspectiveCamera | null = null;

function disposeDecorThumbStudio() {
  window.clearTimeout(decorIdleTimer);
  decorIdleTimer = 0;
  if (decorScene) {
    decorScene.clear();
    decorScene = null;
  }
  decorCam = null;
  if (decorRenderer) {
    try {
      decorRenderer.forceContextLoss();
    } catch {
      // ignore
    }
    try {
      decorRenderer.dispose();
    } catch {
      // ignore
    }
    decorRenderer = null;
  }
  decorContextLost = false;
}

function scheduleDecorThumbDispose() {
  window.clearTimeout(decorIdleTimer);
  decorIdleTimer = window.setTimeout(() => {
    if (!decorThumbRunning && decorThumbQueue.length === 0) {
      disposeDecorThumbStudio();
    }
  }, isMobileDevice ? 900 : 2500);
}

function ensureDecorThumbStudio(): boolean {
  if (decorRenderer && !decorContextLost) {
    try {
      const gl = decorRenderer.getContext();
      if (gl && !gl.isContextLost()) return true;
    } catch {
      // recreate below
    }
    disposeDecorThumbStudio();
  }
  try {
    const dw = isMobileDevice ? 144 : 192;
    const dh = isMobileDevice ? 96 : 128;
    decorRenderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !isMobileDevice,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    decorRenderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      decorContextLost = true;
    });
    decorRenderer.setSize(dw, dh);
    decorRenderer.setPixelRatio(1);
    decorRenderer.outputColorSpace = THREE.SRGBColorSpace;
    decorRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    decorRenderer.toneMappingExposure = 1.45;
    decorRenderer.setClearColor(0x000000, 0);

    decorScene = new THREE.Scene();
    decorScene.add(new THREE.HemisphereLight('#e0faff', '#235e78', 1.85));
    const key = new THREE.DirectionalLight('#fff8e6', 2.4);
    key.position.set(5, 7, 6);
    decorScene.add(key);
    const front = new THREE.DirectionalLight('#bae6fd', 1.35);
    front.position.set(-2, 2, 7);
    decorScene.add(front);
    const rim = new THREE.DirectionalLight('#67e8f9', 1.0);
    rim.position.set(-5, 3, -4);
    decorScene.add(rim);

    decorCam = new THREE.PerspectiveCamera(34, dw / dh, 0.1, 60);
    decorContextLost = false;
    return true;
  } catch {
    disposeDecorThumbStudio();
    return false;
  }
}

async function buildDecorPreviewGroup(def: DecorDefinition): Promise<THREE.Group> {
  const wrapper = new THREE.Group();
  let model: THREE.Object3D;

  if (isFerrariKind(def.kind)) {
    try {
      const gltf = await loadDecorGlb(def.modelFile ?? 'models/decor/ferrari.glb');
      const clone = gltf.scene.clone(true);
      styleFerrariClone(clone, def.kind);
      model = clone;
    } catch {
      model = createCarMesh(def.isLit);
    }
  } else if (def.kind === 'house_lit') {
    model = createLitVilla();
  } else if (def.kind === 'chest_lit') {
    model = createTreasureChestLit();
  } else if (def.kind === 'lighthouse_lit') {
    model = createLighthouseLit().group;
  } else if (def.kind === 'led_arch_lit') {
    model = createLedCoralArch().group;
  } else if (def.kind === 'pearl_lamp_lit') {
    model = createPearlLamp().group;
  } else if (def.kind === 'volcano_lit') {
    model = createNeonVolcano().group;
  } else if (def.kind === 'bubble_wall_lit') {
    model = createBubbleWall().group;
  } else if (def.kind === 'modern_villa_lit') {
    model = createModernVillaLit();
  } else if (def.kind === 'temple_lit') {
    model = createTempleLit().group;
  } else if (def.kind === 'lantern_pagoda_lit') {
    model = createLanternPagodaLit().group;
  } else if (def.kind === 'crystal_fountain_lit') {
    model = createCrystalFountainLit().group;
  } else if (def.modelFile) {
    const gltf = await loadDecorGlb(def.modelFile);
    model = gltf.scene.clone(true);
  } else {
    model = createTreasureChestLit();
  }

  // Strip PointLights for crisp clean studio thumbnail without blowing out tiny subjects
  model.traverse((obj) => {
    if ((obj as THREE.Light).isLight) {
      obj.visible = false;
    }
  });

  // Normalize & center model into a uniform cube for crisp framing
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(0.01, size.x, size.y, size.z);
  const s = 2.6 / maxDim;
  model.scale.setScalar(s);
  model.position.set(-center.x * s, -center.y * s, -center.z * s);
  wrapper.add(model);

  if (isFerrariKind(def.kind)) {
    wrapper.rotation.set(0.12, -2.35, 0);
  } else if (def.kind === 'lighthouse_lit' || def.kind === 'streetlight_lit' || def.kind === 'castle_lit') {
    wrapper.rotation.set(0.05, 0.35, 0);
  } else {
    wrapper.rotation.set(0.08, 0.45, 0);
  }
  return wrapper;
}

async function processDecorThumbQueue() {
  if (decorThumbRunning) return;
  decorThumbRunning = true;
  window.clearTimeout(decorIdleTimer);
  while (decorThumbQueue.length > 0) {
    const def = decorThumbQueue.shift()!;
    decorQueuedIds.delete(def.id);
    if (decorThumbCache.has(def.id)) continue;
    let group: THREE.Group | null = null;
    try {
      if (!ensureDecorThumbStudio()) break;
      group = await buildDecorPreviewGroup(def);
      if (!decorRenderer || !decorScene || !decorCam || decorContextLost) break;
      decorScene.add(group);
      decorCam.position.set(0, 0.55, 4.15);
      decorCam.lookAt(0, 0, 0);
      decorRenderer.render(decorScene, decorCam);
      const gl = decorRenderer.getContext();
      const dataUrl = gl && !gl.isContextLost() ? decorRenderer.domElement.toDataURL('image/png') : '';
      decorScene.remove(group);

      if (dataUrl && dataUrl.length > 500) {
        decorThumbCache.set(def.id, dataUrl);
        const subs = decorThumbListeners.get(def.id);
        if (subs) {
          subs.forEach((cb) => cb(dataUrl));
          decorThumbListeners.delete(def.id);
        }
      }
    } catch {
      // gracefully ignore thumbnail error
    } finally {
      if (group && decorScene) decorScene.remove(group);
    }
    await new Promise((r) => window.setTimeout(r, isMobileDevice ? 80 : 16));
  }
  decorThumbRunning = false;
  scheduleDecorThumbDispose();
}

export function getCachedDecorThumbnail(decorId: string): string | null {
  return decorThumbCache.get(decorId) ?? null;
}

export function subscribeDecorThumbnail(
  def: DecorDefinition,
  cb: (url: string) => void
): () => void {
  const existing = decorThumbCache.get(def.id);
  if (existing) {
    cb(existing);
    return () => {};
  }
  let set = decorThumbListeners.get(def.id);
  if (!set) {
    set = new Set();
    decorThumbListeners.set(def.id, set);
  }
  set.add(cb);

  if (isMobileDevice) {
    return () => {};
  }
  if (!decorQueuedIds.has(def.id)) {
    decorQueuedIds.add(def.id);
    decorThumbQueue.push(def);
    void processDecorThumbQueue();
  }
  return () => {
    decorThumbListeners.get(def.id)?.delete(cb);
  };
}

