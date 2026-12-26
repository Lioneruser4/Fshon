import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl } from '../game/paths';

interface LoadingScreenProps {
  onDone: () => void;
  durationMs?: number;
}

export function LoadingScreen({ onDone, durationMs = 3000 }: LoadingScreenProps) {
  const [fading, setFading] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const barFillRef = useRef<HTMLDivElement | null>(null);
  const pctTextRef = useRef<HTMLSpanElement | null>(null);
  const statusTextRef = useRef<HTMLSpanElement | null>(null);
  const doneCalledRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  // Real animated 3D swimming fish on the loading screen!
  useEffect(() => {
    const mobileLoad = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 900;
    if (mobileLoad) return; // Skip heavy 3D on phones
    const host = stageRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let rafId = 0;
    let disposed = false;

    try {
      const w = 260;
      const h = 165;
      const mobileLoad = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 900;
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !mobileLoad, powerPreference: mobileLoad ? 'low-power' : 'high-performance' });
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileLoad ? 1 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.38;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      host.innerHTML = '';
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 40);
      camera.position.set(0, 0.25, 4.35);

      scene.add(new THREE.HemisphereLight('#e0faff', '#0f4c6e', 2.0));
      const key = new THREE.DirectionalLight('#fff8df', 3.0);
      key.position.set(4, 5, 6);
      scene.add(key);
      const rim = new THREE.DirectionalLight('#38bdf8', 1.8);
      rim.position.set(-4, 2, -4);
      scene.add(rim);

      // Subtle rising 3D bubbles behind the swimming fish
      const bubbleGeo = new THREE.SphereGeometry(0.06, 8, 8);
      const bubbleMat = new THREE.MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.55 });
      const bubbles = Array.from({ length: 12 }, (_, i) => {
        const m = new THREE.Mesh(bubbleGeo, bubbleMat);
        const bx = -1.6 + (i / 11) * 3.2;
        m.position.set(bx, -1.2 + Math.random() * 2.4, -0.8 - Math.random() * 0.9);
        const s = 0.55 + (i % 3) * 0.4;
        m.scale.setScalar(s);
        scene.add(m);
        return { m, bx, phase: i * 0.7, speed: 0.65 + (i % 4) * 0.2 };
      });

      const pivot = new THREE.Group();
      scene.add(pivot);

      let mixer: THREE.AnimationMixer | null = null;
      const clock = new THREE.Clock();
      const loader = new GLTFLoader();
      loader.load(
        assetUrl('models/fish/mint_bottlenose_dolphin.glb'),
        (gltf) => {
          if (disposed) return;
          const model = gltf.scene;
          model.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              mats.forEach((m) => {
                if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                  const sm = m as THREE.MeshStandardMaterial;
                  sm.flatShading = false;
                  if (sm.map) {
                    sm.map.colorSpace = THREE.SRGBColorSpace;
                    sm.color.set('#e0faff');
                    sm.metalness = 0.16;
                    sm.roughness = 0.34;
                    sm.envMapIntensity = 1.4;
                  } else {
                    sm.metalness = 0.48;
                    sm.roughness = 0.2;
                    sm.envMapIntensity = 1.8;
                    sm.color.set('#38bdf8');
                  }
                  sm.needsUpdate = true;
                }
              });
            }
          });
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(0.01, size.x, size.y, size.z);
          const s = 2.85 / maxDim;
          model.scale.setScalar(s);
          model.position.set(-center.x * s, -center.y * s, -center.z * s);
          pivot.add(model);

          if (gltf.animations && gltf.animations.length > 0) {
            mixer = new THREE.AnimationMixer(model);
            const clip = gltf.animations[0];
            const action = mixer.clipAction(clip);
            action.play();
          }
        },
        undefined,
        () => {
          // Graceful fallback glowing sphere ring if GLB cannot load
          if (disposed) return;
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.75, 0.08, 12, 32),
            new THREE.MeshBasicMaterial({ color: '#38bdf8' })
          );
          pivot.add(ring);
        }
      );

      let elapsed = 0;
      const animate = () => {
        if (disposed) return;
        const dt = Math.min(0.05, clock.getDelta());
        elapsed += dt;
        if (mixer) mixer.update(dt * 1.15);

        // Smooth graceful 3D swimming figure-8 turn + vertical dolphin arc
        pivot.rotation.y = Math.PI * 0.48 + Math.sin(elapsed * 1.15) * 0.36;
        pivot.rotation.x = Math.cos(elapsed * 2.1) * 0.11;
        pivot.rotation.z = Math.sin(elapsed * 1.6) * 0.08;
        pivot.position.y = Math.sin(elapsed * 2.1) * 0.16;
        pivot.position.x = Math.cos(elapsed * 0.9) * 0.18;

        for (const b of bubbles) {
          b.m.position.y = ((elapsed * b.speed + b.phase) % 2.6) - 1.3;
          b.m.position.x = b.bx + Math.sin(elapsed * 2.0 + b.phase) * 0.08;
        }

        renderer!.render(scene, camera);
        rafId = requestAnimationFrame(animate);
      };
      rafId = requestAnimationFrame(animate);
    } catch {
      // WebGL unavailable fallback stays clean
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
      }
    };
  }, []);

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    let holdTimer = 0;
    let fadeTimer = 0;
    const safeDuration = Math.max(800, durationMs);
    if (barFillRef.current) barFillRef.current.style.transform = 'scaleX(0)';
    if (pctTextRef.current) pctTextRef.current.textContent = '0%';
    if (statusTextRef.current) statusTextRef.current.textContent = 'Yükleniyor...';

    const tick = (now: number) => {
      const elapsedMs = now - start;
      const p = Math.min(1, Math.max(0, elapsedMs / safeDuration));
      const pct = Math.min(100, Math.round(p * 100));
      if (barFillRef.current) barFillRef.current.style.transform = `scaleX(${p})`;
      if (pctTextRef.current) pctTextRef.current.textContent = `${pct}%`;
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        if (barFillRef.current) barFillRef.current.style.transform = 'scaleX(1)';
        if (pctTextRef.current) pctTextRef.current.textContent = '100%';
        if (statusTextRef.current) statusTextRef.current.textContent = 'Hazır!';
        holdTimer = window.setTimeout(() => {
          setFading(true);
          fadeTimer = window.setTimeout(() => {
            if (!doneCalledRef.current) {
              doneCalledRef.current = true;
              onDoneRef.current();
            }
          }, 300);
        }, 160);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(holdTimer);
      window.clearTimeout(fadeTimer);
    };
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
      {/* Real 3D Animated Swimming Fish Stage */}
      <div className="relative w-[260px] h-[165px] sm:w-[310px] sm:h-[195px] mb-1">
        <div
          className="absolute inset-4 rounded-full blur-3xl opacity-55 pointer-events-none"
          style={{ background: 'radial-gradient(circle, #38bdf8 0%, rgba(56,189,248,0) 70%)' }}
        />
        <div ref={stageRef} className="relative w-full h-full" />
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
