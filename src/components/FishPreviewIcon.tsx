import { useEffect, useState } from 'react';
import { getCachedDecorThumbnail, subscribeDecorThumbnail } from '../game/decorBuilder3d';
import { getCachedFishThumbnail, subscribeFishThumbnail } from '../game/fishModels3d';
import { DecorDefinition, FishSpecies } from '../game/types';

export function FishPreviewIcon({
  species,
  className = 'w-16 h-11',
}: {
  species: FishSpecies;
  className?: string;
  phase?: number;
}) {
  const [src, setSrc] = useState<string | null>(() => getCachedFishThumbnail(species.id));
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImgFailed(false);
    const cached = getCachedFishThumbnail(species.id);
    if (cached) {
      setSrc(cached);
      return;
    }
    setSrc(null);
    const unsub = subscribeFishThumbnail(species, (url) => {
      if (active) {
        setImgFailed(false);
        setSrc(url);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [species]);

  if (!src || imgFailed) {
    return (
      <div
        className={`${className} rounded-lg flex items-center justify-center`}
        style={{ backgroundColor: 'rgba(14, 52, 78, 0.35)' }}
        aria-label={species.name}
      >
        <svg viewBox="0 0 80 48" className="w-[82%] h-[82%]" aria-hidden="true">
          <path d="M10 24 L24 12 L21 24 L24 36 Z" fill={species.secondaryColor || species.primaryColor} opacity="0.9" />
          <path
            d="M20 24 C28 9, 54 8, 71 24 C54 40, 28 39, 20 24 Z"
            fill={species.primaryColor}
            stroke={species.secondaryColor || '#e0f2fe'}
            strokeWidth="1.5"
            opacity="0.95"
          />
          <circle cx="58" cy="21" r="2.8" fill="#071824" />
          <circle cx="59" cy="20" r="1" fill="#ffffff" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={species.name}
      className={`${className} object-contain select-none`}
      draggable={false}
      onError={() => setImgFailed(true)}
    />
  );
}

export function DecorPreviewIcon({
  decor,
  className = 'w-20 h-14',
}: {
  decor: DecorDefinition;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(() => getCachedDecorThumbnail(decor.id));
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImgFailed(false);
    const cached = getCachedDecorThumbnail(decor.id);
    if (cached) {
      setSrc(cached);
      return;
    }
    setSrc(null);
    const unsub = subscribeDecorThumbnail(decor, (url) => {
      if (active) {
        setImgFailed(false);
        setSrc(url);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [decor]);

  if (!src || imgFailed) {
    return (
      <div
        className={`${className} rounded-lg flex items-center justify-center shrink-0`}
        style={{ backgroundColor: 'rgba(14, 52, 78, 0.35)' }}
        aria-label={decor.name}
      >
        <svg viewBox="0 0 60 44" className="w-[70%] h-[70%]" aria-hidden="true">
          <rect x="10" y="16" width="40" height="20" rx="5" fill={decor.accentColor} opacity="0.82" />
          <path d="M18 16 L30 7 L42 16 Z" fill="#e0f2fe" opacity="0.55" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={decor.name}
      className={`${className} object-contain select-none shrink-0`}
      draggable={false}
      onError={() => setImgFailed(true)}
    />
  );
}

export function CoinSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#f5b727" stroke="#6b3d04" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="7" fill="#fde047" opacity="0.85" />
      <text x="12" y="16" textAnchor="middle" fontSize="11" fontWeight="800" fill="#78350f">$</text>
    </svg>
  );
}

export function EggSvg({ color = '#7dd3fc', className = 'w-4 h-4' }: { color?: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 2.5 C16.8 2.5 19.5 9.2 19.5 14 C19.5 18.6 16.2 21.5 12 21.5 C7.8 21.5 4.5 18.6 4.5 14 C4.5 9.2 7.2 2.5 12 2.5 Z"
        fill="#e0f7ff"
        stroke="#0a334a"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="14.5" r="4.2" fill={color} />
      <path d="M9.5 8.5 Q10.5 6 12.6 6.2" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function CaseSvg({ accent = '#f5b727', className = 'w-12 h-10' }: { accent?: string; className?: string }) {
  return (
    <svg viewBox="0 0 64 52" className={className} aria-hidden="true">
      <rect x="4" y="12" width="56" height="36" rx="5" fill="#10293d" stroke={accent} strokeWidth="2.4" />
      <path d="M18 12 V7 C18 4.8 19.8 3 22 3 H42 C44.2 3 46 4.8 46 7 V12" stroke={accent} strokeWidth="2.4" fill="none" />
      <rect x="4" y="23" width="56" height="4" fill={accent} opacity="0.85" />
      <rect x="26" y="20" width="12" height="10" rx="2" fill={accent} stroke="#071926" strokeWidth="1.5" />
      <circle cx="32" cy="25" r="1.8" fill="#071926" />
    </svg>
  );
}
