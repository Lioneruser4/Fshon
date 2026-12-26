import * as THREE from 'three';

type OffscreenThumbJob = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  width: number;
  height: number;
  resolve: (dataUrl: string) => void;
};

const THUMB_CACHE_NAME = 'onfish-thumbs-v2';
const memoryThumbCache = new Map<string, string>();
let cacheOpenPromise: Promise<Cache | null> | null = null;
let cacheLoaded = false;
let cacheLoadPromise: Promise<void> | null = null;

function openThumbCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return Promise.resolve(null);
  if (!cacheOpenPromise) {
    cacheOpenPromise = caches
      .open(THUMB_CACHE_NAME)
      .then((cache) => {
        // Prune older thumbnail cache versions cleanly
        if (typeof caches.keys === 'function') {
          void caches
            .keys()
            .then((keys) =>
              Promise.all(
                keys
                  .filter((k) => k.startsWith('onfish-thumbs-') && k !== THUMB_CACHE_NAME)
                  .map((k) => caches.delete(k))
              )
            )
            .catch(() => {});
        }
        return cache;
      })
      .catch(() => null);
  }
  return cacheOpenPromise;
}

export function getPersistedThumbnailSync(key: string): string | null {
  return memoryThumbCache.get(key) ?? null;
}

export async function getPersistedThumbnail(key: string): Promise<string | null> {
  const mem = memoryThumbCache.get(key);
  if (mem) return mem;
  const cache = await openThumbCache();
  if (!cache) return null;
  try {
    const res = await cache.match(`https://thumbs.onfish.local/${encodeURIComponent(key)}`);
    if (!res) return null;
    const text = await res.text();
    if (text && text.startsWith('data:image/')) {
      memoryThumbCache.set(key, text);
      return text;
    }
  } catch {
    // ignore storage read error
  }
  return null;
}

export function savePersistedThumbnail(key: string, dataUrl: string): void {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return;
  memoryThumbCache.set(key, dataUrl);
  void openThumbCache().then((cache) => {
    if (!cache) return;
    try {
      const res = new Response(dataUrl, {
        headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'max-age=31536000' },
      });
      void cache.put(`https://thumbs.onfish.local/${encodeURIComponent(key)}`, res).catch(() => {});
    } catch {
      // ignore quota/private mode errors
    }
  });
}

export function preloadPersistedThumbnails(): Promise<void> {
  if (cacheLoaded) return Promise.resolve();
  if (!cacheLoadPromise) {
    cacheLoadPromise = openThumbCache()
      .then(async (cache) => {
        if (!cache) return;
        const reqs = await cache.keys();
        await Promise.all(
          reqs.slice(0, 180).map(async (req) => {
            try {
              const rawKey = decodeURIComponent(req.url.split('/').pop() || '');
              if (!rawKey || memoryThumbCache.has(rawKey)) return;
              const res = await cache.match(req);
              if (!res) return;
              const txt = await res.text();
              if (txt && txt.startsWith('data:image/')) {
                memoryThumbCache.set(rawKey, txt);
              }
            } catch {
              // ignore individual entry failure
            }
          })
        );
      })
      .catch(() => {})
      .finally(() => {
        cacheLoaded = true;
      });
  }
  return cacheLoadPromise;
}

// Kick off cache hydration quietly on module load
preloadPersistedThumbnails();

let offscreenRenderer: THREE.WebGLRenderer | null = null;
let offscreenCanvas: HTMLCanvasElement | null = null;
let offscreenContextLost = false;
let idleDisposeTimer = 0;

const jobQueue: OffscreenThumbJob[] = [];
let queueTimer = 0;

const isMobileThumb =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.innerWidth <= 900) ||
    (typeof window !== 'undefined' && 'ontouchstart' in window && navigator.maxTouchPoints > 1));

// Allow external callers (e.g. LoadingScreen 3D dolphin) to pause thumbnail renderer
// while another temporary WebGL canvas is mounted so mobile devices never stack contexts.
let externalHoldCount = 0;

export function holdThumbnailRenderer(): () => void {
  externalHoldCount += 1;
  if (externalHoldCount === 1) {
    disposeOffscreenRenderer();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    externalHoldCount = Math.max(0, externalHoldCount - 1);
    if (externalHoldCount === 0 && jobQueue.length > 0) {
      schedulePump(180);
    }
  };
}

// Legacy no-op exports kept clean so callers never hijack the main aquarium WebGLRenderer
export function registerSharedThumbnailRenderer(
  _renderer: THREE.WebGLRenderer,
  _isBlocked: () => boolean
): void {
  // Intentionally decoupled: thumbnails NEVER call setRenderTarget or readRenderTargetPixels
  // on the live aquarium renderer to prevent mobile black-button / black-menu compositor stalls.
}

export function unregisterSharedThumbnailRenderer(_renderer: THREE.WebGLRenderer): void {
  // No-op
}

export function isSharedThumbnailRendererReady(): boolean {
  return externalHoldCount === 0;
}

function disposeOffscreenRenderer(): void {
  if (idleDisposeTimer) {
    window.clearTimeout(idleDisposeTimer);
    idleDisposeTimer = 0;
  }
  if (offscreenRenderer) {
    try {
      offscreenRenderer.dispose();
    } catch {
      // ignore
    }
    offscreenRenderer = null;
  }
  offscreenCanvas = null;
  offscreenContextLost = false;
}

function ensureOffscreenRenderer(w: number, h: number): THREE.WebGLRenderer | null {
  if (externalHoldCount > 0) return null;
  if (offscreenContextLost) {
    disposeOffscreenRenderer();
  }
  if (!offscreenRenderer) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const r = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: !isMobileThumb,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
        stencil: false,
      });
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.28;
      r.setPixelRatio(1);
      r.setClearColor(0x000000, 0);
      r.setSize(w, h, false);
      canvas.addEventListener(
        'webglcontextlost',
        (e) => {
          e.preventDefault();
          offscreenContextLost = true;
        },
        false
      );
      offscreenCanvas = canvas;
      offscreenRenderer = r;
    } catch {
      return null;
    }
  } else if (offscreenCanvas && (offscreenCanvas.width !== w || offscreenCanvas.height !== h)) {
    offscreenRenderer.setSize(w, h, false);
  }
  return offscreenRenderer;
}

/**
 * Prevents metallic PBR materials from rendering solid black when no environment map is bound.
 */
function sanitizeMaterialsForNoEnv(scene: THREE.Scene): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !std.isMeshStandardMaterial) continue;
      if (std.metalness > 0.22) {
        std.metalness = 0.2;
      }
      if (std.roughness < 0.24) {
        std.roughness = 0.24;
      }
      if ((std as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
        const phys = std as THREE.MeshPhysicalMaterial;
        phys.envMapIntensity = Math.min(phys.envMapIntensity ?? 1, 0.9);
      }
    }
  });
}

function renderJobNow(job: OffscreenThumbJob): string {
  if (externalHoldCount > 0) return '';
  const w = Math.max(64, Math.min(256, Math.round(job.width)));
  const h = Math.max(48, Math.min(192, Math.round(job.height)));
  const renderer = ensureOffscreenRenderer(w, h);
  if (!renderer || !offscreenCanvas) return '';
  const gl = renderer.getContext();
  if (!gl || gl.isContextLost()) {
    offscreenContextLost = true;
    return '';
  }

  try {
    sanitizeMaterialsForNoEnv(job.scene);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(job.scene, job.camera);
    // Hardware-backed canvas export — zero synchronous readRenderTargetPixels stall!
    const webp = offscreenCanvas.toDataURL('image/webp', 0.86);
    if (webp && webp.startsWith('data:image/webp') && webp.length > 400) {
      return webp;
    }
    return offscreenCanvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

function scheduleIdleDispose(): void {
  if (idleDisposeTimer) window.clearTimeout(idleDisposeTimer);
  // Gently release the single small thumbnail renderer after 18s of idle (never forceContextLoss!)
  idleDisposeTimer = window.setTimeout(() => {
    idleDisposeTimer = 0;
    if (jobQueue.length === 0) {
      disposeOffscreenRenderer();
    }
  }, 18_000);
}

function schedulePump(delayMs: number): void {
  if (queueTimer || jobQueue.length === 0) return;
  queueTimer = window.setTimeout(pumpQueue, delayMs);
}

function pumpQueue(): void {
  queueTimer = 0;
  if (jobQueue.length === 0) {
    scheduleIdleDispose();
    return;
  }
  if (externalHoldCount > 0 || (typeof document !== 'undefined' && document.hidden)) {
    schedulePump(260);
    return;
  }
  const job = jobQueue.shift()!;
  const url = renderJobNow(job);
  job.resolve(url);
  if (jobQueue.length > 0) {
    schedulePump(isMobileThumb ? 56 : 16);
  } else {
    scheduleIdleDispose();
  }
}

/**
 * Renders a crisp, bright 3D thumbnail on a dedicated tiny offscreen canvas
 * completely isolated from the main aquarium WebGLRenderer — zero black buttons,
 * zero black menus, zero readRenderTargetPixels stalls!
 */
export function renderSharedThumbnail(
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number
): Promise<string> {
  return new Promise<string>((resolve) => {
    jobQueue.push({ scene, camera, width, height, resolve });
    schedulePump(isMobileThumb ? 40 : 12);
  });
}
