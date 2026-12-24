import { useEffect, useState } from 'react';
import { Cloud, Eye, Loader2, RefreshCw, Trophy, X } from 'lucide-react';
import { formatCoins } from '../game/catalog';
import { LeaderboardEntry } from '../game/onlineTypes';
import { calculateNetWorth } from '../game/rules';
import { GameSaveData } from '../game/types';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { loadLeaderboard } from '../lib/onlineService';

interface LeaderboardModalProps {
  uid: string | null;
  save: GameSaveData;
  onRequireSignIn: () => void;
  onVisitPlayer: (targetUid: string) => void;
  onClose: () => void;
}

export function LeaderboardModal({
  uid,
  save,
  onRequireSignIn,
  onVisitPlayer,
  onClose,
}: LeaderboardModalProps) {
  const [top10, setTop10] = useState<LeaderboardEntry[]>([]);
  const [me, setMe] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchBoard = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const localFallback = !uid
        ? {
            displayName: save.profile?.name || 'Kaptan',
            telegramId: save.profile?.telegramId || '',
            telegramUsername: save.profile?.telegramUsername || save.profile?.username || '',
            balance: save.balance,
            netWorth: calculateNetWorth(save),
            fishCount: save.fish.length + (save.storedFish?.length ?? 0),
            tankLevel: save.tankLevel,
          }
        : undefined;
      const res = await loadLeaderboard(uid, localFallback);
      setTop10(res.top10);
      setMe(res.me);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err, 'Liderlik tablosu yüklenemedi.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchBoard();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.9)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Liderlik Tablosu"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] rounded-2xl border border-amber-300/35 bg-[#072034] flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#051828]">
          <div className="flex items-center gap-3">
            <Trophy className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="font-display font-bold text-lg text-white leading-tight">Liderlik Tablosu</h2>
              <p className="text-xs text-sky-200/75">İlk 10 oyuncu ve senin sıralaman</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchBoard}
              disabled={loading}
              className="p-2 rounded-lg text-sky-200 hover:bg-white/10 cursor-pointer"
              aria-label="Yenile"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-sky-200 hover:bg-white/10 cursor-pointer"
              aria-label="Kapat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto drawer-scroll p-4 space-y-2">
            {loading && (
              <div className="py-10 flex items-center justify-center gap-2 text-sky-200 text-sm">
                <Loader2 className="w-4 h-4 animate-spin" />
                Yükleniyor...
              </div>
            )}
            {errorMsg && (
              <div className="px-4 py-2.5 rounded-lg bg-red-950/75 border border-red-400/40 text-xs text-red-200">
                {errorMsg}
              </div>
            )}
            {!loading && top10.length === 0 && (
              <div className="py-10 text-center text-sky-200/70 text-sm">Henüz sıralamada oyuncu yok.</div>
            )}
            {!loading &&
              top10.map((entry) => {
                const isMe = Boolean(uid && entry.uid === uid);
                return (
                  <div
                    key={entry.uid}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                      isMe ? 'bg-sky-500/20 border-sky-400/60' : 'bg-[#092438] border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 text-center font-mono-num font-bold text-sm shrink-0 ${
                          entry.rank === 1
                            ? 'text-amber-300'
                            : entry.rank === 2
                            ? 'text-slate-200'
                            : entry.rank === 3
                            ? 'text-orange-300'
                            : 'text-sky-300'
                        }`}
                      >
                        {entry.rank}.
                      </span>
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-white truncate">
                          {entry.displayName} {isMe ? '(Sen)' : ''}
                        </div>
                        <div className="text-[11px] text-sky-200/70 truncate">
                          {entry.telegramUsername ? `@${entry.telegramUsername}` : entry.telegramId ? `TG ${entry.telegramId}` : 'Oyuncu'} · {entry.fishCount} balık
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono-num font-bold text-sm text-amber-300">
                        {formatCoins(entry.netWorth)}
                      </span>
                      {!isMe && (
                        <button
                          type="button"
                          onClick={() => onVisitPlayer(entry.uid)}
                          className="p-2 rounded-lg bg-white/10 hover:bg-sky-400 hover:text-[#041824] text-sky-200 cursor-pointer transition-colors"
                          aria-label="Akvaryuma bak"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Always pinned personal rank bar below Top 10 (works with or without Google login!) */}
          {me && (
            <div className="shrink-0 border-t border-amber-300/35 bg-[#051828] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono-num font-extrabold text-sm text-amber-300 whitespace-nowrap">
                  {me.rank} sıra
                </span>
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-white truncate">{me.displayName}</div>
                  <div className="text-[11px] text-sky-200/70 truncate">
                    {me.telegramUsername
                      ? `@${me.telegramUsername}`
                      : me.telegramId
                      ? `TG ${me.telegramId}`
                      : uid
                      ? 'Senin sıran'
                      : 'Tahmini sıra (buluta bağlanmadı)'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="font-mono-num font-bold text-sm text-amber-300 whitespace-nowrap">
                  {formatCoins(me.netWorth)}
                </span>
                {!uid && (
                  <button
                    type="button"
                    onClick={onRequireSignIn}
                    className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    Google Bağla
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
