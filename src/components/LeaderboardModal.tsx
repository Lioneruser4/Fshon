import { useEffect, useState } from 'react';
import { Clock, Eye, Loader2, RefreshCw, Trophy, UserPlus, X } from 'lucide-react';
import { formatCoins } from '../game/catalog';
import { LangCode } from '../game/i18n';
import { LeaderboardEntry } from '../game/onlineTypes';
import { calculateNetWorth } from '../game/rules';
import { GameSaveData } from '../game/types';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { getCachedLeaderboard, loadLeaderboard } from '../lib/onlineService';

interface LeaderboardModalProps {
  uid: string | null;
  save: GameSaveData;
  lang?: LangCode;
  pendingSentFriendUids?: Set<string>;
  onSendFriendRequest?: (target: {
    uid: string;
    displayName: string;
    telegramUsername?: string;
  }) => void;
  onVisitPlayer: (targetUid: string) => void;
  onClose: () => void;
}

export function LeaderboardModal({
  uid,
  save,
  lang = 'tr',
  pendingSentFriendUids,
  onSendFriendRequest,
  onVisitPlayer,
  onClose,
}: LeaderboardModalProps) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);
  const cachedBoard = getCachedLeaderboard(uid);
  const [top10, setTop10] = useState<LeaderboardEntry[]>(() => cachedBoard?.top10 ?? []);
  const [me, setMe] = useState<LeaderboardEntry | null>(() => cachedBoard?.me ?? null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const friendSet = new Set(save.friendUids ?? []);

  const fetchBoard = async () => {
    if (top10.length === 0) setLoading(true);
    setErrorMsg('');
    try {
      const localFallback = {
        displayName: save.profile?.name || 'Kaptan',
        telegramId: save.profile?.telegramId || '',
        telegramUsername: save.profile?.telegramUsername || save.profile?.username || '',
        hideTelegram: Boolean(save.profile?.hideTelegram),
        balance: save.balance,
        netWorth: calculateNetWorth(save),
        fishCount: save.fish.length + (save.storedFish?.length ?? 0),
        tankLevel: save.tankLevel,
      };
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
      className="fixed inset-0 z-50 flex items-start justify-center px-2.5 sm:px-4 overflow-y-auto overscroll-contain touch-pan-y tg-modal-safe"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.9)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Liderlik Tablosu"
    >
      <div className="my-auto w-full max-w-2xl max-h-[90dvh] rounded-2xl border border-amber-300/35 bg-[#072034] flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#051828]">
          <div className="flex items-center gap-3 min-w-0">
            <Trophy className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base sm:text-lg text-white leading-tight truncate">
                {L('Liderlik Tablosu', 'Liderlik Cədvəli', 'Leaderboard')}
              </h2>
              <p className="text-xs text-sky-200/75 truncate">
                {L('İlk 10 oyuncu ve senin sıralaman', 'İlk 10 oyunçu və sənin sıran', 'Top 10 players and your rank')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={fetchBoard}
              disabled={loading}
              className="p-2 rounded-lg text-sky-200 hover:bg-white/10 cursor-pointer"
              aria-label={L('Yenile', 'Yenilə', 'Refresh')}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-sky-200 hover:bg-white/10 cursor-pointer"
              aria-label={L('Kapat', 'Bağla', 'Close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto drawer-scroll p-3 sm:p-4 space-y-2">
            {loading && (
              <div className="py-10 flex items-center justify-center gap-2 text-sky-200 text-sm">
                <Loader2 className="w-4 h-4 animate-spin" />
                {L('Yükleniyor...', 'Yüklənir...', 'Loading...')}
              </div>
            )}
            {errorMsg && (
              <div className="px-4 py-2.5 rounded-lg bg-red-950/75 border border-red-400/40 text-xs text-red-200">
                {errorMsg}
              </div>
            )}
            {!loading && top10.length === 0 && (
              <div className="py-10 text-center text-sky-200/70 text-sm">
                {L('Henüz sıralamada oyuncu yok.', 'Hələ sıralamada oyunçu yoxdur.', 'No ranked players yet.')}
              </div>
            )}
            {!loading &&
              top10.map((entry) => {
                const isMe = Boolean(uid && entry.uid === uid);
                const isFriend = friendSet.has(entry.uid);
                return (
                  <div
                    key={entry.uid}
                    className={`flex items-center justify-between gap-2 sm:gap-3 rounded-xl border px-3 py-2.5 ${
                      isMe ? 'bg-sky-500/20 border-sky-400/60' : 'bg-[#092438] border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 text-center font-mono-num font-bold text-sm shrink-0 ${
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
                        <div className="font-display font-bold text-sm text-white truncate flex items-center gap-1.5">
                          <span className="truncate">
                            {entry.displayName} {isMe ? L('(Sen)', '(Sən)', '(You)') : ''}
                          </span>
                          {entry.hideTelegram && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-700/80 border border-slate-400/35 text-[9px] font-semibold text-slate-200 shrink-0">
                              {L('Gizli', 'Gizli', 'Hidden')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-sky-200/70 truncate">
                          {entry.hideTelegram
                            ? `${entry.fishCount} ${L('balık', 'balıq', 'fish')}`
                            : `${entry.telegramUsername ? `@${entry.telegramUsername}` : entry.telegramId ? `TG ${entry.telegramId}` : L('Oyuncu', 'Oyunçu', 'Player')} · ${entry.fishCount} ${L('balık', 'balıq', 'fish')}`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono-num font-bold text-xs sm:text-sm text-amber-300">
                        {formatCoins(entry.netWorth)}
                      </span>
                      {!isMe && !isFriend && pendingSentFriendUids?.has(entry.uid) ? (
                        <span
                          className="p-1.5 rounded-lg bg-amber-400/15 border border-amber-300/35 text-amber-200 inline-flex items-center"
                          title="Arkadaşlık isteği gönderildi"
                        >
                          <Clock className="w-3.5 h-3.5" />
                        </span>
                      ) : !isMe && onSendFriendRequest && !isFriend ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSendFriendRequest({
                              uid: entry.uid,
                              displayName: entry.displayName,
                              telegramUsername: entry.hideTelegram ? '' : entry.telegramUsername,
                            })
                          }
                          className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-400 hover:text-[#041824] text-emerald-200 cursor-pointer transition-colors"
                          aria-label="Arkadaşlık isteği gönder"
                          title="Arkadaşlık isteği gönder"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                      {!isMe && (
                        <button
                          type="button"
                          onClick={() => onVisitPlayer(entry.uid)}
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-sky-400 hover:text-[#041824] text-sky-200 cursor-pointer transition-colors"
                          aria-label="Akvaryuma bak"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Always pinned personal rank bar below Top 10 */}
          {me && (
            <div className="shrink-0 border-t border-amber-300/35 bg-[#051828] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono-num font-extrabold text-sm text-amber-300 whitespace-nowrap">
                  {me.rank} {L('sıra', 'yer', 'rank')}
                </span>
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-white truncate flex items-center gap-1.5">
                    <span className="truncate">{me.displayName}</span>
                    {me.hideTelegram && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-700/80 border border-slate-400/35 text-[9px] font-semibold text-slate-200 shrink-0">
                        {L('Gizli', 'Gizli', 'Hidden')}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-sky-200/70 truncate">
                    {me.hideTelegram
                      ? L('Telegram bilgilerin gizli', 'Telegram məlumatların gizlidir', 'Telegram details hidden')
                      : me.telegramUsername
                      ? `@${me.telegramUsername}`
                      : me.telegramId
                      ? `TG ${me.telegramId}`
                      : L('Senin sıran', 'Sənin yerin', 'Your rank')}
                  </div>
                </div>
              </div>
              <span className="font-mono-num font-bold text-sm text-amber-300 whitespace-nowrap">
                {formatCoins(me.netWorth)}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
