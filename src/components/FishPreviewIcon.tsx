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

  useEffect(() => {
    let active = true;
    const cached = getCachedFishThumbnail(species.id);
    if (cached) {
      setSrc(cached);
      return;
    }
    setSrc(null);
    const unsub = subscribeFishThumbnail(species, (url) => {
      if (active) setSrc(url);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [species]);

  if (!src) {
    return (
      <div
        className={`${className} rounded-lg flex items-center justify-center`}
        style={{
          background: `radial-gradient(circle at 40% 40%, ${species.primaryColor}cc, ${species.primaryColor}55 70%, #0a2a3a 100%)`,
        }}
        aria-hidden="true"
      >
        <span style={{ fontSize: '1.4em', filter: 'drop-shadow(0 1px 2px #0008)' }}>🐟</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={species.name}
      className={`${className} object-contain select-none`}
      draggable={false}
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

  useEffect(() => {
    let active = true;
    const cached = getCachedDecorThumbnail(decor.id);
    if (cached) {
      setSrc(cached);
      return;
    }
    setSrc(null);
    const unsub = subscribeDecorThumbnail(decor, (url) => {
      if (active) setSrc(url);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [decor]);

  if (!src) {
    return (
      <div
        className={`${className} rounded-lg flex items-center justify-center shrink-0`}
        style={{ backgroundColor: 'rgba(14, 52, 78, 0.45)' }}
        aria-hidden="true"
      >
        <div
          className="w-6 h-6 rounded-md opacity-55"
          style={{ backgroundColor: decor.accentColor }}
        />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={decor.name}
      className={`${className} object-contain select-none shrink-0`}
      draggable={false}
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
