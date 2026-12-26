import { assetUrl } from './paths';

const CACHE_NAME = 'onfish-models-v2';

// In-memory deduplication for concurrent fetches (stores promises temporarily, never duplicates GPU textures)
const inFlightFetches = new Map<string, Promise<ArrayBuffer>>();

function hasCacheApi(): boolean {
  try {
    return typeof window !== 'undefined' && 'caches' in window && typeof window.caches?.open === 'function';
  } catch {
    return false;
  }
}

let cachePromise: Promise<Cache | null> | null = null;
function getModelCache(): Promise<Cache | null> {
  if (!hasCacheApi()) return Promise.resolve(null);
  if (!cachePromise) {
    cachePromise = (async () => {
      try {
        // Prune older model cache versions to keep device storage clean and small
        const keys = await window.caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith('onfish-models-') && k !== CACHE_NAME)
            .map((k) => window.caches.delete(k).catch(() => false))
        );
        return await window.caches.open(CACHE_NAME);
      } catch {
        return null;
      }
    })();
  }
  return cachePromise;
}

/**
 * Fetches a GLB file from persistent browser Cache API first (zero re-download on return visits).
 * Falls back transparently to normal network fetch if Cache API is unavailable.
 */
export async function fetchModelArrayBuffer(url: string): Promise<ArrayBuffer> {
  const existing = inFlightFetches.get(url);
  if (existing) return existing;

  const task = (async () => {
    const cache = await getModelCache();
    if (cache) {
      try {
        const hit = await cache.match(url);
        if (hit && hit.ok) {
          return await hit.arrayBuffer();
        }
      } catch {
        // proceed to network fetch
      }
    }

    const res = await fetch(url, { cache: 'default' });
    if (!res.ok) {
      throw new Error(`Model yüklenemedi (${res.status}): ${url}`);
    }
    const buf = await res.arrayBuffer();

    if (cache && buf.byteLength > 0) {
      try {
        await cache.put(
          url,
          new Response(buf.slice(0), {
            status: 200,
            headers: { 'Content-Type': 'model/gltf-binary' },
          })
        );
      } catch {
        // Ignore storage quota errors gracefully — app still works normally
      }
    }
    return buf;
  })();

  inFlightFetches.set(url, task);
  try {
    return await task;
  } finally {
    inFlightFetches.delete(url);
  }
}

export interface ModelPreloadProgress {
  loaded: number;
  total: number;
  cachedHits: number;
  downloaded: number;
  bytesDownloaded: number;
  done: boolean;
}

let preloadRunPromise: Promise<void> | null = null;

/**
 * Downloads all unique fish GLB models into persistent browser disk storage (Cache API)
 * WITHOUT parsing all 60+ meshes into GPU/RAM memory at once — keeps device storage small
 * and prevents phones from lagging or crashing while ensuring instant future loads!
 */
export function preloadFishModels(
  modelFiles: string[],
  onProgress?: (progress: ModelPreloadProgress) => void
): Promise<void> {
  const uniqueUrls = Array.from(
    new Set(
      modelFiles
        .filter((f) => Boolean(f) && !f.startsWith('procedural:'))
        .map((f) => assetUrl(f))
    )
  );

  if (uniqueUrls.length === 0) {
    onProgress?.({ loaded: 0, total: 0, cachedHits: 0, downloaded: 0, bytesDownloaded: 0, done: true });
    return Promise.resolve();
  }

  if (preloadRunPromise) return preloadRunPromise;

  preloadRunPromise = (async () => {
    const total = uniqueUrls.length;
    let loaded = 0;
    let cachedHits = 0;
    let downloaded = 0;
    let bytesDownloaded = 0;

    const emit = (done = false) => {
      onProgress?.({ loaded, total, cachedHits, downloaded, bytesDownloaded, done });
    };

    const cache = await getModelCache();
    const missingUrls: string[] = [];

    // Fast check: count everything already saved on device disk (0 network traffic!)
    if (cache) {
      await Promise.all(
        uniqueUrls.map(async (url) => {
          try {
            const hit = await cache.match(url);
            if (hit && hit.ok) {
              cachedHits++;
              loaded++;
              return;
            }
          } catch {
            // treat as missing
          }
          missingUrls.push(url);
        })
      );
    } else {
      missingUrls.push(...uniqueUrls);
    }

    emit(missingUrls.length === 0);
    if (missingUrls.length === 0) return;

    // Small bounded concurrency keeps mobile connections responsive and avoids memory spikes
    const CONCURRENCY = 3;
    let cursor = 0;

    const worker = async () => {
      while (cursor < missingUrls.length) {
        const idx = cursor++;
        const url = missingUrls[idx];
        try {
          const res = await fetch(url, { cache: 'default' });
          if (res.ok) {
            const blob = await res.blob();
            bytesDownloaded += blob.size;
            downloaded++;
            if (cache && blob.size > 0) {
              try {
                await cache.put(
                  url,
                  new Response(blob, {
                    status: 200,
                    headers: { 'Content-Type': 'model/gltf-binary' },
                  })
                );
              } catch {
                // Storage quota reached — stop gracefully without crashing
              }
            }
          }
        } catch {
          // Network hiccup for one model should never block loading the rest
        } finally {
          loaded++;
          emit(false);
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missingUrls.length) }, () => worker()));
    emit(true);
  })();

  return preloadRunPromise;
}
