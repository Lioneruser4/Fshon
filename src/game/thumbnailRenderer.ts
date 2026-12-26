import * as THREE from 'three';

type SharedThumbJob = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  width: number;
  height: number;
  resolve: (dataUrl: string) => void;
};

let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedIsBlocked: () => boolean = () => true;
let sharedTarget: THREE.WebGLRenderTarget | null = null;
let sharedTargetW = 0;
let sharedTargetH = 0;
let sharedPixelBuf: Uint8Array | null = null;
let sharedCanvas: HTMLCanvasElement | null = null;
let sharedCtx: CanvasRenderingContext2D | null = null;
let sharedImageData: ImageData | null = null;

const jobQueue: SharedThumbJob[] = [];
let queueTimer = 0;
const _savedClearColor = new THREE.Color();

// Precomputed linear -> sRGB LUT with gentle exposure boost so offscreen thumbnails match live aquarium brightness
const LINEAR_TO_SRGB_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const lin = Math.min(1, (i / 255) * 1.12);
  const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

const isMobileThumb =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.innerWidth <= 900) ||
    (typeof window !== 'undefined' && 'ontouchstart' in window && navigator.maxTouchPoints > 1));

export function registerSharedThumbnailRenderer(
  renderer: THREE.WebGLRenderer,
  isBlocked: () => boolean
): void {
  sharedRenderer = renderer;
  sharedIsBlocked = isBlocked;
  schedulePump(30);
}

export function unregisterSharedThumbnailRenderer(renderer: THREE.WebGLRenderer): void {
  if (sharedRenderer !== renderer) return;
  sharedRenderer = null;
  sharedIsBlocked = () => true;
  if (queueTimer) {
    window.clearTimeout(queueTimer);
    queueTimer = 0;
  }
  if (sharedTarget) {
    try {
      sharedTarget.dispose();
    } catch {
      // ignore
    }
    sharedTarget = null;
    sharedTargetW = 0;
    sharedTargetH = 0;
  }
  sharedPixelBuf = null;
  sharedImageData = null;
}

export function isSharedThumbnailRendererReady(): boolean {
  return Boolean(sharedRenderer && !sharedIsBlocked());
}

function ensureTarget(w: number, h: number): boolean {
  if (!sharedTarget || sharedTargetW !== w || sharedTargetH !== h) {
    if (sharedTarget) {
      try {
        sharedTarget.dispose();
      } catch {
        // ignore
      }
    }
    sharedTarget = new THREE.WebGLRenderTarget(w, h, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 0,
    });
    sharedTargetW = w;
    sharedTargetH = h;
    sharedPixelBuf = new Uint8Array(w * h * 4);
    if (!sharedCanvas) {
      sharedCanvas = document.createElement('canvas');
      sharedCtx = sharedCanvas.getContext('2d');
    }
    if (sharedCanvas) {
      sharedCanvas.width = w;
      sharedCanvas.height = h;
    }
    sharedImageData = sharedCtx ? sharedCtx.createImageData(w, h) : null;
  }
  return Boolean(sharedTarget && sharedPixelBuf && sharedCanvas && sharedCtx && sharedImageData);
}

function renderJobNow(job: SharedThumbJob): string {
  const renderer = sharedRenderer;
  if (!renderer || sharedIsBlocked()) return '';
  const gl = renderer.getContext();
  if (!gl || gl.isContextLost()) return '';

  const w = Math.max(32, Math.min(320, Math.round(job.width)));
  const h = Math.max(32, Math.min(240, Math.round(job.height)));
  if (!ensureTarget(w, h) || !sharedTarget || !sharedPixelBuf || !sharedCanvas || !sharedCtx || !sharedImageData) {
    return '';
  }

  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevClearAlpha = renderer.getClearAlpha();
  const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
  renderer.getClearColor(_savedClearColor);

  try {
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = true;
    renderer.setRenderTarget(sharedTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(job.scene, job.camera);
    renderer.readRenderTargetPixels(sharedTarget, 0, 0, w, h, sharedPixelBuf);
  } catch {
    return '';
  } finally {
    try {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(_savedClearColor, prevClearAlpha);
      renderer.autoClear = prevAutoClear;
      renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
    } catch {
      // ignore restore race
    }
  }

  // Flip Y rows from WebGL origin (bottom-left) to 2D canvas origin (top-left) + encode sRGB
  const dst = sharedImageData.data;
  const src = sharedPixelBuf;
  const rowStride = w * 4;
  for (let y = 0; y < h; y++) {
    const srcRow = (h - 1 - y) * rowStride;
    const dstRow = y * rowStride;
    for (let x = 0; x < rowStride; x += 4) {
      const a = src[srcRow + x + 3];
      if (a === 0) {
        dst[dstRow + x] = 0;
        dst[dstRow + x + 1] = 0;
        dst[dstRow + x + 2] = 0;
        dst[dstRow + x + 3] = 0;
      } else {
        dst[dstRow + x] = LINEAR_TO_SRGB_LUT[src[srcRow + x]];
        dst[dstRow + x + 1] = LINEAR_TO_SRGB_LUT[src[srcRow + x + 1]];
        dst[dstRow + x + 2] = LINEAR_TO_SRGB_LUT[src[srcRow + x + 2]];
        dst[dstRow + x + 3] = a;
      }
    }
  }

  try {
    sharedCtx.putImageData(sharedImageData, 0, 0);
    return sharedCanvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

function schedulePump(delayMs: number): void {
  if (queueTimer || jobQueue.length === 0) return;
  queueTimer = window.setTimeout(pumpQueue, delayMs);
}

function pumpQueue(): void {
  queueTimer = 0;
  if (jobQueue.length === 0) return;
  if (!sharedRenderer || sharedIsBlocked() || (typeof document !== 'undefined' && document.hidden)) {
    schedulePump(220);
    return;
  }
  const job = jobQueue.shift()!;
  const url = renderJobNow(job);
  job.resolve(url);
  if (jobQueue.length > 0) {
    schedulePump(isMobileThumb ? 42 : 12);
  }
}

/**
 * Renders a 3D thumbnail onto a reused offscreen WebGLRenderTarget using the
 * app's single main WebGLRenderer — zero extra WebGL contexts, zero context loss!
 */
export function renderSharedThumbnail(
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number
): Promise<string> {
  return new Promise<string>((resolve) => {
    jobQueue.push({ scene, camera, width, height, resolve });
    schedulePump(isMobileThumb ? 28 : 8);
  });
}
