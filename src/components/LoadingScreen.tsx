import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LangCode } from '../game/i18n';
import { fetchModelArrayBuffer, ModelPreloadProgress, preloadFishModels } from '../game/modelCache';
import { assetUrl } from '../game/paths';
import { holdThumbnailRenderer } from '../game/thumbnailRenderer';

interface LoadingScreenProps {
  onDone: () => void;
  durationMs?: number;
  modelFiles?: string[];
  lang?: LangCode;
}

const DOLPHIN_MODEL = 'models/fish/mint_bottlenose_dolphin.glb';

/**
 * Displays a crisp, bright swimming 3D dolphin during loading while downloading
 * & caching all compressed fish GLB models once to persistent browser storage.
 * Releases its WebGLRenderer completely BEFORE invoking onDone so only 1 WebGL
 * context is ever active at a time!
 */
export function LoadingScreen({
  onDone,
  durationMs = 2000,
  modelFiles = [],
  lang = 'tr',
}: LoadingScreenProps) {
  const [fading, setFading] = useState(false);
  const [dolphinReady, setDolphinReady] = useState(false);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const barFillRef = useRef<HTMLDivElement | null>(null);
  const pctTextRef = useRef<HTMLSpanElement | null>(null);
  const statusTextRef = useRef<HTMLSpanElement | null>(null);
  const doneCalledRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const disposeDolphinRef = useRef<(() => void) | null>(null);

  // Mount standalone 3D swimming dolphin (holds thumbnail renderer so max contexts = 1)
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const releaseHold = holdThumbnailRenderer();

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let dolphinPivot: THREE.Group | null = null;
    let meshRoot: THREE.Object3D | null = null;
    let canvas: HTMLCanvasElement | null = null;

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      if (scene) {
        scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.geometry?.dispose();
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            mats.forEach((mat) => {
              if (!mat) return;
              const std = mat as THREE.MeshStandardMaterial;
              std.map?.dispose();
              std.normalMap?.dispose();
              std.roughnessMap?.dispose();
              std.emissiveMap?.dispose();
              mat.dispose();
            });
          }
        });
        scene.clear();
        scene = null;
      }
      if (renderer) {
        try {
          renderer.dispose();
        } catch {
          // ignore
        }
        renderer = null;
      }
      if (canvas && canvas.parentElement === host) {
        host.removeChild(canvas);
      }
      canvas = null;
      dolphinPivot = null;
      meshRoot = null;
      releaseHold();
    };
    disposeDolphinRef.current = cleanup;

    try {
      const w = Math.max(180, host.clientWidth || 240);
      const h = Math.max(110, host.clientHeight || 150);
      canvas = document.createElement('canvas');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      host.appendChild(canvas);

      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
        stencil: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.28;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setClearColor(0x000000, 0);
      renderer.setSize(w, h, false);

      scene = new THREE.Scene();
      scene.add(new THREE.AmbientLight('#e6f7ff', 0.95));
      scene.add(new THREE.HemisphereLight('#e0faff', '#1d617c', 1.8));
      const key = new THREE.DirectionalLight('#fff8e6', 2.2);
      key.position.set(3.2, 2.8, 3.0);
      scene.add(key);
      const rim = new THREE.DirectionalLight('#7dd3fc', 1.15);
      rim.position.set(-2.8, 1.4, -2.0);
      scene.add(rim);

      const cam = new THREE.PerspectiveCamera(32, w / h, 0.1, 20);
      cam.position.set(2.3, 0.25, 0.65);
      cam.lookAt(0, 0, 0);

      const draco = new DRACOLoader();
      draco.setDecoderPath(assetUrl('draco/gltf/'));
      const loader = new GLTFLoader();
      loader.setDRACOLoader(draco);

      void fetchModelArrayBuffer(assetUrl(DOLPHIN_MODEL))
        .then((buf) => {
          if (disposed || !scene) return;
          const resolvedUrl = assetUrl(DOLPHIN_MODEL);
          const basePath = resolvedUrl.slice(0, resolvedUrl.lastIndexOf('/') + 1);
          loader.parse(
            buf,
            basePath,
            (gltf) => {
              if (disposed || !scene) return;
              const model = gltf.scene;
              model.traverse((obj) => {
                const m = obj as THREE.Mesh;
                if (!m.isMesh || !m.material) return;
                const mats = Array.isArray(m.material) ? m.material : [m.material];
                const nextMats = mats.map((mat) => {
                  const std = mat as THREE.MeshStandardMaterial;
                  if (!std.isMeshStandardMaterial) return mat.clone();
                  const clean = new THREE.MeshStandardMaterial({
                    color: std.map ? new THREE.Color('#f1f9ff') : std.color.clone(),
                    map: std.map,
                    normalMap: std.normalMap,
                    roughnessMap: std.roughnessMap,
                    metalness: Math.min(0.14, std.metalness ?? 0.08),
                    roughness: Math.max(0.28, Math.min(0.65, std.roughness ?? 0.38)),
                    side: THREE.FrontSide,
                  });
                  if (clean.map) clean.map.colorSpace = THREE.SRGBColorSpace;
                  return clean;
                });
                m.material = Array.isArray(m.material) ? nextMats : nextMats[0];
              });

              const box = new THREE.Box3().setFromObject(model);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);
              const maxDim = Math.max(0.01, size.x, size.y, size.z);
              const s = 1.65 / maxDim;
              model.scale.setScalar(s);
              model.position.copy(center.negate().multiplyScalar(s));

              dolphinPivot = new THREE.Group();
              meshRoot = model;
              dolphinPivot.add(model);
              scene.add(dolphinPivot);
              setDolphinReady(true);

              const t0 = performance.now();
              const animate = (now: number) => {
                if (disposed || !renderer || !scene || !dolphinPivot) return;
                const t = (now - t0) * 0.001;
                dolphinPivot.position.y = Math.sin(t * 2.2) * 0.09;
                dolphinPivot.rotation.y = 0.28 + Math.sin(t * 1.45) * 0.2;
                dolphinPivot.rotation.x = Math.sin(t * 2.2 + 0.6) * 0.1;
                dolphinPivot.rotation.z = Math.cos(t * 1.6) * 0.06;
                if (meshRoot) {
                  meshRoot.scale.z = (1.65 / maxDim) * (1 + Math.sin(t * 3.8) * 0.025);
                }
                try {
                  renderer.render(scene, cam);
                } catch {
                  cleanup();
                  return;
                }
                rafId = requestAnimationFrame(animate);
              };
              rafId = requestAnimationFrame(animate);
            },
            () => {
              // Keep graceful emblem fallback if model parse fails
            }
          );
        })
        .catch(() => {
          // Graceful fallback if offline
        });
    } catch {
      cleanup();
    }

    return () => {
      disposeDolphinRef.current = null;
      cleanup();
    };
  }, []);

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    let holdTimer = 0;
    let fadeTimer = 0;
    let finished = false;
    const minDuration = Math.max(700, durationMs);
    const maxWaitMs = 24_000;
    const hasModels = modelFiles.length > 0;

    let dlDone = !hasModels;
    let dlLoaded = 0;
    let dlTotal = modelFiles.length;
    let dlCachedHits = 0;

    const L = (tr: string, az: string, en: string) =>
      lang === 'en' ? en : lang === 'az' ? az : tr;

    if (barFillRef.current) barFillRef.current.style.transform = 'scaleX(0)';
    if (pctTextRef.current) pctTextRef.current.textContent = '0%';
    if (statusTextRef.current) {
      statusTextRef.current.textContent = hasModels
        ? L('Balıklar kontrol ediliyor...', 'Balıqlar yoxlanılır...', 'Checking fish models...')
        : L('Yükleniyor...', 'Yüklənir...', 'Loading...');
    }

    if (hasModels) {
      void preloadFishModels(modelFiles, (prog: ModelPreloadProgress) => {
        dlLoaded = prog.loaded;
        dlTotal = prog.total || 1;
        dlCachedHits = prog.cachedHits;
        if (prog.done) {
          dlDone = true;
        }
      });
    }

    const tick = (now: number) => {
      if (finished) return;
      const elapsedMs = now - start;
      const timeP = Math.min(1, Math.max(0, elapsedMs / minDuration));
      const dlP = hasModels && dlTotal > 0 ? Math.min(1, dlLoaded / dlTotal) : 1;

      const allCached = dlTotal > 0 && dlCachedHits >= dlTotal;
      const p = allCached
        ? timeP
        : Math.min(1, Math.max(timeP * 0.15, dlP * 0.92 + (dlDone ? 0.08 : 0)));
      const pct = Math.min(100, Math.round(p * 100));

      if (barFillRef.current) barFillRef.current.style.transform = `scaleX(${p})`;
      if (pctTextRef.current) pctTextRef.current.textContent = `${pct}%`;

      if (statusTextRef.current && hasModels) {
        if (dlDone && allCached) {
          statusTextRef.current.textContent = L('Önbellekten hazır!', 'Keşdən hazırdır!', 'Ready from cache!');
        } else if (dlDone) {
          statusTextRef.current.textContent = L('Hazır!', 'Hazırdır!', 'Ready!');
        } else {
          statusTextRef.current.textContent = L(
            `Balıklar indiriliyor (${dlLoaded}/${dlTotal})`,
            `Balıqlar endirilir (${dlLoaded}/${dlTotal})`,
            `Downloading fish (${dlLoaded}/${dlTotal})`
          );
        }
      }

      const readyToExit = (timeP >= 1 && dlDone) || elapsedMs >= maxWaitMs;
      if (!readyToExit) {
        raf = requestAnimationFrame(tick);
      } else {
        finished = true;
        if (barFillRef.current) barFillRef.current.style.transform = 'scaleX(1)';
        if (pctTextRef.current) pctTextRef.current.textContent = '100%';
        if (statusTextRef.current) {
          statusTextRef.current.textContent = L('Hazır!', 'Hazırdır!', 'Ready!');
        }
        holdTimer = window.setTimeout(() => {
          setFading(true);
          fadeTimer = window.setTimeout(() => {
            // Fully destroy the dolphin WebGL context BEFORE mounting the main aquarium!
            disposeDolphinRef.current?.();
            disposeDolphinRef.current = null;
            if (!doneCalledRef.current) {
              doneCalledRef.current = true;
              onDoneRef.current();
            }
          }, 260);
        }, 120);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      finished = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(holdTimer);
      window.clearTimeout(fadeTimer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationMs]);

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 select-none transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(ellipse 92% 82% at 50% 20%, #108cb8 0%, #074469 48%, #031a2a 100%)',
      }}
      aria-label="onFish yükleniyor"
    >
      {/* 3D Swimming Dolphin Stage (disposed completely before aquarium mounts) */}
      <div className="relative w-56 h-36 sm:w-64 sm:h-40 mb-1 flex items-center justify-center">
        <div
          className="absolute inset-2 rounded-full opacity-45 pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.58) 0%, rgba(56,189,248,0) 72%)' }}
        />
        <div ref={canvasHostRef} className="relative w-full h-full" />
        {!dolphinReady && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <svg viewBox="0 0 160 100" className="w-36 h-24 drop-shadow-lg opacity-80" aria-hidden="true">
              <defs>
                <linearGradient id="onfish-hero-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#7dd3fc" />
                  <stop offset="55%" stopColor="#0ea5e9" />
                  <stop offset="100%" stopColor="#0369a1" />
                </linearGradient>
              </defs>
              <path d="M20 50 L46 32 L42 50 L46 68 Z" fill="#38bdf8" opacity="0.92" />
              <path d="M40 50 C52 22, 102 18, 136 50 C102 82, 52 78, 40 50 Z" fill="url(#onfish-hero-grad)" stroke="#bae6fd" strokeWidth="2.5" />
              <circle cx="114" cy="44" r="5.5" fill="#031a2a" />
              <circle cx="116" cy="42.2" r="2" fill="#ffffff" />
            </svg>
          </div>
        )}
      </div>

      {/* Main Game Title */}
      <h1
        className="font-display font-extrabold text-4xl sm:text-6xl tracking-tight text-white text-center"
        style={{
          textShadow: '0 6px 26px rgba(56, 189, 248, 0.5), 0 2px 6px rgba(0, 0, 0, 0.6)',
        }}
      >
        onFish
      </h1>

      {/* Owner Credit */}
      <div className="mt-2.5 px-4 py-1 rounded-full border border-[#fde047]/45 bg-[#041824]/60 text-xs sm:text-sm font-bold tracking-[0.22em] text-[#fde047] uppercase">
        BTbots
      </div>

      {/* Animated Progress Bar */}
      <div className="mt-7 w-64 sm:w-80">
        <div
          className="h-2.5 w-full rounded-full overflow-hidden border border-sky-200/25 p-[2px]"
          style={{ backgroundColor: 'rgba(3, 18, 30, 0.78)' }}
        >
          <div
            ref={barFillRef}
            className="h-full w-full rounded-full"
            style={{
              transform: 'scaleX(0)',
              transformOrigin: 'left center',
              willChange: 'transform',
              background: 'linear-gradient(90deg, #38bdf8 0%, #22d3ee 50%, #fde047 100%)',
              boxShadow: '0 0 14px rgba(56, 189, 248, 0.7)',
            }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] font-mono-num font-bold text-sky-200/80">
          <span ref={statusTextRef}>Yükleniyor...</span>
          <span ref={pctTextRef} className="text-[#fde047]">0%</span>
        </div>
      </div>
    </div>
  );
}
