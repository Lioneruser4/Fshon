import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Egg,
  FastForward,
  Fish,
  Loader2,
  Shield,
  Skull,
  Swords,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { RARITIES, formatCoins, getSpeciesById } from '../game/catalog';
import { LangCode } from '../game/i18n';
import {
  RAID_SQUAD_SIZE,
  getFishSellValue,
  getRaidBlockReason,
  getRaidSquadFish,
  isRaidAggressiveFish,
  isTargetOnline,
  type RaidResult,
} from '../game/rules';
import { soundEngine } from '../game/audio';
import { GameSaveData } from '../game/types';
import { fetchRaidTargetInfo, performPlayerRaid, type RaidTargetInfo } from '../lib/raidService';
import { FishPreviewIcon } from './FishPreviewIcon';

interface RaidModalProps {
  uid: string;
  save: GameSaveData;
  lang: LangCode;
  target: { uid: string; displayName: string };
  onToggleSquadFish: (fishUid: string) => void;
  onRaidComplete: (newState: GameSaveData) => void;
  onClose: () => void;
}

export function RaidModal({
  uid,
  save,
  lang,
  target,
  onToggleSquadFish,
  onRaidComplete,
  onClose,
}: RaidModalProps) {
  const isEn = lang === 'en';
  const isAz = lang === 'az';
  const L = (tr: string, az: string, en: string) => (isEn ? en : isAz ? az : tr);

  const [info, setInfo] = useState<RaidTargetInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [attackError, setAttackError] = useState('');
  const [phase, setPhase] = useState<'prep' | 'battle' | 'result'>('prep');
  const [result, setResult] = useState<RaidResult | null>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    setInfo(null);
    void fetchRaidTargetInfo(target.uid, save)
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          setLoadError(res.error);
          return;
        }
        setInfo(res.info);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.uid]);

  const squad = useMemo(() => getRaidSquadFish(save), [save]);
  const squadUidSet = useMemo(() => new Set(squad.map((f) => f.uid)), [squad]);
  const ownedFish = useMemo(
    () =>
      [...save.fish, ...(save.storedFish ?? [])].sort((a, b) => getFishSellValue(b) - getFishSellValue(a)),
    [save.fish, save.storedFish]
  );

  const blockReason = useMemo(() => {
    if (!info) return null;
    return getRaidBlockReason(save, info.snapshot);
  }, [info, save]);
  const targetOnline = info ? isTargetOnline(info.snapshot.onlineAt) : false;

  // Reveal battle events one by one (fast forward when the fight is long).
  useEffect(() => {
    if (phase !== 'battle' || !result) return;
    if (shown >= result.events.length) {
      const t = window.setTimeout(() => {
        setPhase('result');
      }, 450);
      return () => window.clearTimeout(t);
    }
    const stepMs = result.events.length > 45 ? 160 : result.events.length > 25 ? 300 : 550;
    const t = window.setTimeout(() => setShown((n) => Math.min(result.events.length, n + 1)), stepMs);
    return () => window.clearTimeout(t);
  }, [phase, result, shown]);

  const handleAttack = async () => {
    if (busy || phase !== 'prep') return;
    setBusy(true);
    setAttackError('');
    soundEngine.playTap();
    try {
      const res = await performPlayerRaid({
        attackerState: save,
        attackerUid: uid,
        attackerName: save.profile?.name || 'Kaptan',
        targetUid: target.uid,
      });
      if (!res.ok) {
        setAttackError(res.error);
        setBusy(false);
        return;
      }
      setResult(res);
      setShown(0);
      setPhase('battle');
      onRaidComplete(res.newState);
      soundEngine.playCaseReveal('legendary');
    } catch {
      setAttackError(L('Saldırı başarısız oldu.', 'Hücum alınmadı.', 'Attack failed.'));
    }
    setBusy(false);
  };

  const eventText = (kind: 'attackerKilledDefender' | 'defenderKilledAttacker', killerId: string, victimId: string) => {
    const killer = getSpeciesById(killerId).name;
    const victim = getSpeciesById(victimId).name;
    if (kind === 'attackerKilledDefender') {
      return L(`Senin ${killer} → rakip ${victim} öldü`, `Sənin ${killer} → rəqib ${victim} öldü`, `Your ${killer} → enemy ${victim} died`);
    }
    return L(`Rakibin ${killer} → senin ${victim} öldü`, `Rəqibin ${killer} → sənin ${victim} öldü`, `Enemy ${killer} → your ${victim} died`);
  };

  const visibleEvents = result ? result.events.slice(Math.max(0, shown - 6), shown) : [];
  const currentEvent = result && shown > 0 ? result.events[shown - 1] : null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center px-2.5 sm:px-4 overflow-y-auto overscroll-contain touch-pan-y tg-modal-safe"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.86)' }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="my-auto w-full max-w-lg rounded-3xl overflow-hidden border border-red-400/35 flex flex-col max-h-[90dvh]"
        style={{
          background: 'linear-gradient(180deg, rgba(22, 12, 20, 0.99) 0%, rgba(5, 16, 28, 0.99) 100%)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.72), inset 0 1px 0 rgba(254,202,202,0.16)',
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-3.5 border-b border-red-200/12 flex items-center justify-between gap-2 shrink-0"
          style={{ background: 'linear-gradient(90deg, rgba(248,113,113,0.18) 0%, rgba(14,165,233,0.1) 100%)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-500/20 border border-red-300/40 flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5 text-red-200" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-extrabold text-base text-white truncate">
                {L('Saldırı', 'Hücum', 'Attack')}: {target.displayName}
              </div>
              <div className="text-[11px] text-sky-200/70">
                {L('Sadece çevrimdışı oyunculara saldırılabilir', 'Yalnız oflayn oyunçulara hücum etmək olar', 'Only offline players can be attacked')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-white/8 hover:bg-white/15 text-sky-200 cursor-pointer shrink-0"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-4 space-y-3.5">
          {/* PREP PHASE */}
          {phase === 'prep' && (
            <>
              {/* Target status */}
              <div className="rounded-2xl border border-white/10 bg-[#0a1f33] p-3.5 space-y-2">
                {loading ? (
                  <div className="flex items-center gap-2 text-sky-200 text-xs py-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {L('Rakip kontrol ediliyor...', 'Rəqib yoxlanılır...', 'Checking target...')}
                  </div>
                ) : loadError ? (
                  <div className="text-xs text-red-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {loadError}
                  </div>
                ) : info ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 border ${
                          targetOnline
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                            : 'bg-slate-600/40 border-slate-400/40 text-slate-200'
                        }`}
                      >
                        {targetOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                        {targetOnline ? L('Çevrimiçi', 'Onlayn', 'Online') : L('Çevrimdışı', 'Oflayn', 'Offline')}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-300/40 text-[10px] font-bold text-amber-100 inline-flex items-center gap-1 font-mono-num">
                        <Fish className="w-3 h-3" />
                        {info.snapshot.fish.length} {L('balık', 'balıq', 'fish')} · {formatCoins(info.fishValue)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-sky-400/15 border border-sky-300/40 text-[10px] font-bold text-sky-100 inline-flex items-center gap-1 font-mono-num">
                        <Egg className="w-3 h-3" />
                        {info.snapshot.eggs.filter((e) => !e.collected).length} {L('yumurta', 'yumurta', 'eggs')}
                      </span>
                    </div>
                    <div className="text-[11px] text-sky-200/65 leading-snug">
                      {L(
                        'Rakibin tüm akvaryum balıkları savunmaya katılır. Saldırgan balıklar daha çok vurur; pahalı balıklar saldırgan olmasa da iyi direnir. Ganimet: ölen balıkların 5\'te 2\'si ve yumurtaların %80\'i.',
                        'Rəqibin bütün akvarium balıqları müdafiəyə qatılır. Hücumçu balıqlar daha çox vurur; bahalı balıqlar hücumçu olmasa da yaxşı müqavimət göstərir. Qənimət: ölən balıqların 5-də 2-si və yumurtaların 80%-i.',
                        'All of the target\'s tank fish defend. Predators hit harder; expensive fish resist well even when peaceful. Loot: 2 of 5 defeated fish and 80% of eggs.'
                      )}
                    </div>
                  </>
                ) : null}
              </div>

              {info && blockReason && !loading && (
                <div className="rounded-xl border border-amber-300/45 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{blockReason}</span>
                </div>
              )}

              {attackError && (
                <div className="rounded-xl border border-red-400/45 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{attackError}</span>
                </div>
              )}

              {/* Persistent squad */}
              <div
                className="rounded-2xl p-3 border-2"
                style={{
                  borderColor: squad.length > 0 ? '#f87171' : 'rgba(186,230,253,0.22)',
                  background:
                    squad.length > 0
                      ? 'radial-gradient(circle at 50% 0%, rgba(248,113,113,0.14) 0%, rgba(6,25,40,0.96) 70%)'
                      : 'rgba(6, 25, 40, 0.82)',
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-red-100/90">
                    <Swords className="w-3.5 h-3.5 text-red-300" />
                    {L('Saldırı Timin', 'Hücum Dəstən', 'Your Attack Squad')}
                    <span className="font-mono-num text-amber-200">
                      {squad.length}/{RAID_SQUAD_SIZE}
                    </span>
                  </div>
                  <span className="text-[10px] text-sky-200/60">
                    {L('Seçim kalıcıdır', 'Seçim qalıcıdır', 'Selection is saved')}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {Array.from({ length: RAID_SQUAD_SIZE }).map((_, slot) => {
                    const fish = squad[slot];
                    if (!fish) {
                      return (
                        <div
                          key={`empty-${slot}`}
                          className="aspect-square rounded-xl border-2 border-dashed border-sky-200/20 flex items-center justify-center text-sky-200/30 text-lg font-bold"
                        >
                          +
                        </div>
                      );
                    }
                    const sp = getSpeciesById(fish.speciesId);
                    return (
                      <button
                        key={fish.uid}
                        type="button"
                        onClick={() => onToggleSquadFish(fish.uid)}
                        className="aspect-square rounded-xl border-2 border-red-300/60 bg-red-500/10 flex flex-col items-center justify-center overflow-hidden cursor-pointer relative"
                        title={sp.name}
                      >
                        <FishPreviewIcon species={sp} className="w-full h-[70%]" />
                        <span className="text-[9px] font-bold text-white truncate w-full px-0.5 text-center">
                          {sp.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fish picker grid */}
              <div>
                <div className="text-[11px] font-bold text-sky-200/80 mb-1.5">
                  {L('Balıkların — dokun, saldırı timine ekle/çıkar', 'Balıqların — toxun, hücum dəstəsinə əlavə et/çıxar', 'Your fish — tap to add/remove from squad')}
                </div>
                <div className="grid grid-cols-4 gap-1.5" data-testid="raid-fish-grid">
                  {ownedFish.map((fish) => {
                    const sp = getSpeciesById(fish.speciesId);
                    const selected = squadUidSet.has(fish.uid);
                    const value = getFishSellValue(fish);
                    const aggressive = isRaidAggressiveFish(fish);
                    return (
                      <button
                        key={fish.uid}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          soundEngine.playTap();
                          onToggleSquadFish(fish.uid);
                        }}
                        className={`relative rounded-xl border-2 p-1 flex flex-col items-center gap-0.5 cursor-pointer transition-all active:scale-[0.97] overflow-hidden ${
                          selected
                            ? 'border-amber-300 bg-amber-400/15'
                            : 'border-white/10 bg-[#08203a] hover:border-sky-300/40'
                        }`}
                        style={
                          !selected && value === 0
                            ? { opacity: 0.78 }
                            : undefined
                        }
                      >
                        {selected && (
                          <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber-300 text-[#041824] flex items-center justify-center z-10">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                        <FishPreviewIcon species={sp} className="w-full h-12" />
                        <span className="text-[9px] font-bold text-white truncate w-full text-center leading-tight">
                          {sp.name}
                        </span>
                        <span className="text-[9px] font-mono-num font-bold text-amber-200 leading-none">
                          {value > 0 ? formatCoins(value) : '$0'}
                        </span>
                        <span
                          className="text-[8px] font-bold leading-none"
                          style={{ color: RARITIES[sp.rarity].color }}
                        >
                          {aggressive ? L('Saldırgan', 'Hücumçu', 'Aggressive') : L('Barışçıl', 'Sülhsevər', 'Peaceful')}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {ownedFish.length === 0 && (
                  <div className="text-xs text-sky-200/60 text-center py-4">
                    {L('Hiç balığın yok.', 'Heç balığın yoxdur.', 'You have no fish.')}
                  </div>
                )}
              </div>

              <button
                type="button"
                data-testid="raid-attack-btn"
                disabled={busy || loading || !info || Boolean(blockReason)}
                onClick={() => void handleAttack()}
                className="w-full py-3 rounded-2xl font-display font-extrabold text-sm text-white cursor-pointer inline-flex items-center justify-center gap-2 transition-all disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98]"
                style={{
                  background: 'linear-gradient(90deg, #dc2626 0%, #f97316 100%)',
                  boxShadow: '0 8px 24px rgba(220,38,38,0.35)',
                }}
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Swords className="w-4 h-4" />}
                {busy
                  ? L('Saldırı hazırlanıyor...', 'Hücum hazırlanır...', 'Preparing attack...')
                  : L('Saldır!', 'Hücum et!', 'Attack!')}
              </button>
            </>
          )}

          {/* BATTLE PHASE */}
          {phase === 'battle' && result && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-red-300/35 bg-[#0a1f33] p-4 min-h-[180px] flex flex-col items-center justify-center gap-2 text-center">
                <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-red-200">
                  <Shield className="w-3.5 h-3.5" />
                  {L('Savaş sürüyor', 'Döyüş gedir', 'Battle in progress')}
                </div>
                {currentEvent ? (
                  <div
                    className={`w-full rounded-xl border px-3 py-3 text-sm font-bold ${
                      currentEvent.kind === 'attackerKilledDefender'
                        ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-100'
                        : 'border-red-400/40 bg-red-500/10 text-red-100'
                    }`}
                  >
                    {eventText(currentEvent.kind, currentEvent.killerSpeciesId, currentEvent.victimSpeciesId)}
                  </div>
                ) : (
                  <div className="text-xs text-sky-200/70">{L('Balıklar hücuma geçiyor...', 'Balıqlar hücuma keçir...', 'Fish are charging...')}</div>
                )}
                <div className="w-full max-w-xs h-1.5 rounded-full bg-white/10 overflow-hidden mt-1">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-red-500 to-amber-400 transition-all"
                    style={{ width: `${Math.round((shown / Math.max(1, result.events.length)) * 100)}%` }}
                  />
                </div>
                <div className="text-[10px] text-sky-200/60 font-mono-num">
                  {shown} / {result.events.length}
                </div>
                <div className="w-full space-y-1 mt-1">
                  {visibleEvents
                    .slice(0, -1)
                    .reverse()
                    .map((ev, idx) => (
                      <div
                        key={`${shown}-${idx}`}
                        className="text-[10px] text-sky-200/55 truncate"
                      >
                        {eventText(ev.kind, ev.killerSpeciesId, ev.victimSpeciesId)}
                      </div>
                    ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShown(result.events.length)}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sky-100 text-xs font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <FastForward className="w-4 h-4" />
                {L('Geç', 'Keç', 'Skip')}
              </button>
            </div>
          )}

          {/* RESULT PHASE */}
          {phase === 'result' && result && (
            <div className="space-y-3" data-testid="raid-result">
              <div
                className="rounded-2xl border-2 p-4 text-center space-y-1.5"
                style={{
                  borderColor: result.attackerWon ? '#4ade80' : '#f87171',
                  background: result.attackerWon
                    ? 'radial-gradient(circle at 50% 0%, rgba(74,222,128,0.18) 0%, rgba(5,20,33,0.96) 70%)'
                    : 'radial-gradient(circle at 50% 0%, rgba(248,113,113,0.18) 0%, rgba(5,20,33,0.96) 70%)',
                }}
              >
                <div className="flex items-center justify-center gap-2">
                  {result.attackerWon ? (
                    <Swords className="w-6 h-6 text-emerald-300" />
                  ) : (
                    <Shield className="w-6 h-6 text-red-300" />
                  )}
                  <div className="font-display font-extrabold text-xl text-white">
                    {result.attackerWon
                      ? L('Saldırı başarılı!', 'Hücum uğurlu!', 'Attack succeeded!')
                      : L('Savunma kazandı!', 'Müdafiə qazandı!', 'Defense won!')}
                  </div>
                </div>
                <div className="text-[11px] text-sky-200/70">
                  {target.displayName} · {result.defenderDeadCount} {L('rakip balık öldü', 'rəqib balıq öldü', 'enemy fish died')} ·{' '}
                  {result.defenderAliveCount} {L('kaldı', 'qaldı', 'left')}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-amber-300/30 bg-amber-500/5 p-3">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200/85 mb-1">
                    {L('Ganimet Balık', 'Qənimət Balıq', 'Loot Fish')}
                  </div>
                  {result.lootFish.length === 0 ? (
                    <div className="text-xs text-sky-200/55">—</div>
                  ) : (
                    <div className="space-y-1">
                      {result.lootFish.map((lf, i) => (
                        <div key={i} className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="text-white font-semibold truncate">
                            {getSpeciesById(lf.speciesId).name}
                          </span>
                          <span className="font-mono-num text-amber-200 shrink-0">{formatCoins(lf.value)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-sky-300/30 bg-sky-500/5 p-3">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-200/85 mb-1">
                    {L('Ganimet Yumurta', 'Qənimət Yumurta', 'Loot Eggs')}
                  </div>
                  <div className="text-lg font-mono-num font-extrabold text-white flex items-center gap-1.5">
                    <Egg className="w-4 h-4 text-sky-200" />
                    +{result.eggsTaken}
                  </div>
                  <div className="text-[10px] text-sky-200/60 mt-0.5">
                    {L('yumurtaların %80\'i', 'yumurtaların 80%-i', '80% of eggs')}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-red-300/25 bg-red-500/5 p-3">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-200/85 mb-1 flex items-center gap-1">
                  <Skull className="w-3.5 h-3.5" />
                  {L('Kaybettiğin Balıklar', 'İtirdiyin Balıqlar', 'Your Lost Fish')}
                </div>
                {result.attackerDead.length === 0 ? (
                  <div className="text-xs text-emerald-200/80">
                    {L('Hiç balık kaybetmedin.', 'Heç balıq itirmədin.', 'You lost no fish.')}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {result.attackerDead.map((df, i) => (
                      <div key={i} className="flex items-center justify-between gap-1 text-[11px]">
                        <span className="text-white font-semibold truncate">{getSpeciesById(df.speciesId).name}</span>
                        <span className="font-mono-num text-red-200 shrink-0">-{formatCoins(df.value)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {result.richAfter && (
                <div className="rounded-xl border border-amber-300/45 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {L(
                      `Çok zenginsin: ${Math.max(1, Math.round((result.cooldownUntil - Date.now()) / 3600000))} saat saldırı molası. Güç dengesi için balıkların daha zayıf savaştı.`,
                      `Çox zənginsən: ${Math.max(1, Math.round((result.cooldownUntil - Date.now()) / 3600000))} saat hücum fasiləsi. Güc balansı üçün balıqların daha zəif döyüşdü.`,
                      `You are very rich: ${Math.max(1, Math.round((result.cooldownUntil - Date.now()) / 3600000))} hour attack break. Your fish fought weaker for balance.`
                    )}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 rounded-2xl bg-[#4ade80] hover:bg-[#86efac] text-[#041824] font-display font-extrabold text-sm cursor-pointer active:scale-[0.98] transition-transform"
              >
                {L('Tamam', 'Oldu', 'OK')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
