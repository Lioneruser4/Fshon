import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Crown,
  Fish,
  Gift,
  Heart,
  RefreshCw,
  Search,
  Send,
  Shield,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { CASE_CATALOG, FISH_CATALOG, RARITIES, formatCoins } from '../game/catalog';
import { LeaderboardEntry } from '../game/onlineTypes';
import { GameSaveData, RarityId } from '../game/types';
import {
  adminDeletePlayer,
  adminLoadAllPlayers,
  adminSendFish,
  adminSendMoney,
  adminSetPlayerBalance,
  searchPlayersByTelegram,
} from '../lib/onlineService';

interface AdminPanelModalProps {
  adminUid: string;
  save: GameSaveData;
  onAddSelfMoney: (amount: number) => void;
  onSetSelfMoney: (amount: number) => void;
  onAddSelfFish: (speciesId: string) => void;
  onRefillFreeSpins: () => void;
  onHealAndFeedAll: () => void;
  onUnlockAllMax: () => void;
  onTestFreeCase: (caseId: string) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

const RARITY_FILTERS: Array<{ id: 'all' | RarityId; label: string }> = [
  { id: 'all', label: 'Tümü' },
  { id: 'gold', label: 'Sarı' },
  { id: 'legendary', label: 'Kırmızı' },
  { id: 'epic', label: 'Mor' },
  { id: 'rare', label: 'Mavi' },
  { id: 'common', label: 'Sıradan' },
];

export function AdminPanelModal({
  adminUid,
  save,
  onAddSelfMoney,
  onSetSelfMoney,
  onAddSelfFish,
  onRefillFreeSpins,
  onHealAndFeedAll,
  onUnlockAllMax,
  onTestFreeCase,
  onToast,
  onClose,
}: AdminPanelModalProps) {
  const [tab, setTab] = useState<'self' | 'fish' | 'cases' | 'players'>('self');
  const [customMoney, setCustomMoney] = useState('1000000');
  const [fishSearch, setFishSearch] = useState('');
  const [fishRarity, setFishRarity] = useState<'all' | RarityId>('all');

  const [players, setPlayers] = useState<LeaderboardEntry[]>([]);
  const [playerQuery, setPlayerQuery] = useState('');
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<LeaderboardEntry | null>(null);
  const [sendAmount, setSendAmount] = useState('100000');
  const [sendSpeciesId, setSendSpeciesId] = useState(FISH_CATALOG[FISH_CATALOG.length - 1]?.id ?? 'goldfish');
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const filteredFish = useMemo(() => {
    const q = fishSearch.trim().toLowerCase();
    return FISH_CATALOG.filter((sp) => {
      if (fishRarity !== 'all' && sp.rarity !== fishRarity) return false;
      if (!q) return true;
      return sp.name.toLowerCase().includes(q) || sp.id.toLowerCase().includes(q);
    });
  }, [fishSearch, fishRarity]);

  const loadPlayersList = async (qStr = playerQuery) => {
    setLoadingPlayers(true);
    try {
      const list = qStr.trim()
        ? await searchPlayersByTelegram(qStr.trim())
        : await adminLoadAllPlayers(50);
      setPlayers(list);
    } catch {
      onToast('Oyuncu listesi yüklenemedi.');
    } finally {
      setLoadingPlayers(false);
    }
  };

  useEffect(() => {
    if (tab === 'players' && players.length === 0) {
      void loadPlayersList('');
    }
  }, [tab]);

  const handleAdminSendMoney = async () => {
    if (!selectedPlayer || busyAction) return;
    const amt = Math.round(Number(sendAmount));
    if (!Number.isFinite(amt) || amt <= 0) {
      onToast('Geçerli bir tutar gir.');
      return;
    }
    setBusyAction(true);
    try {
      const nextBal = await adminSendMoney(selectedPlayer.uid, amt, adminUid);
      soundEngine.playCoin();
      setPlayers((prev) =>
        prev.map((p) => (p.uid === selectedPlayer.uid ? { ...p, balance: nextBal } : p))
      );
      setSelectedPlayer((prev) => (prev ? { ...prev, balance: nextBal } : prev));
      onToast(`${selectedPlayer.displayName} hesabına +${formatCoins(amt)} gönderildi!`);
    } catch {
      onToast('Para gönderilemedi.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAdminResetBalance = async (target: LeaderboardEntry) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await adminSetPlayerBalance(target.uid, 0);
      soundEngine.playTap();
      setPlayers((prev) => prev.map((p) => (p.uid === target.uid ? { ...p, balance: 0 } : p)));
      if (selectedPlayer?.uid === target.uid) setSelectedPlayer({ ...target, balance: 0 });
      onToast(`${target.displayName} bakiyesi sıfırlandı.`);
    } catch {
      onToast('Bakiye sıfırlanamadı.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAdminSendFish = async () => {
    if (!selectedPlayer || busyAction) return;
    setBusyAction(true);
    try {
      const res = await adminSendFish(selectedPlayer.uid, sendSpeciesId, adminUid);
      soundEngine.playHatch();
      onToast(`${selectedPlayer.displayName} hesabına ${res.speciesName} gönderildi!`);
    } catch {
      onToast('Balık gönderilemedi.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAdminDelete = async (target: LeaderboardEntry) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await adminDeletePlayer(target.uid);
      soundEngine.playTap();
      setPlayers((prev) => prev.filter((p) => p.uid !== target.uid));
      if (selectedPlayer?.uid === target.uid) setSelectedPlayer(null);
      setConfirmDeleteUid(null);
      onToast(`${target.displayName} liderlik tablosundan ve veritabanından silindi.`);
    } catch {
      onToast('Oyuncu silinemedi.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="tg-modal-safe fixed inset-0 z-[80] flex items-center justify-center"
      style={{ backgroundColor: 'rgba(2, 10, 20, 0.92)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Yönetici Paneli"
    >
      <div className="w-full max-w-3xl max-h-full rounded-3xl border border-amber-400/55 bg-[#071c2e] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div
          className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-amber-300/20"
          style={{ background: 'linear-gradient(90deg, rgba(245,158,11,0.22) 0%, rgba(168,85,247,0.18) 100%)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/25 border border-amber-300/60 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-base sm:text-lg text-white leading-tight truncate">
                GOD MODE · Admin Panel
              </h2>
              <p className="text-[11px] text-amber-200/85 truncate font-mono-num">
                @xaliqmustafayev · Bakiye: {formatCoins(save.balance)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="shrink-0 px-3.5 pt-3 pb-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {[
            { id: 'self', label: 'Kendim', icon: Crown },
            { id: 'fish', label: 'Balık Ekle', icon: Fish },
            { id: 'cases', label: 'Kasa Dene', icon: Box },
            { id: 'players', label: 'Oyuncular', icon: Users },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  soundEngine.playTap();
                  setTab(t.id as typeof tab);
                }}
                className="min-h-[38px] rounded-xl px-2.5 py-1.5 text-xs font-display font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-pointer"
                style={{
                  background: active ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)' : 'rgba(255,255,255,0.06)',
                  borderColor: active ? '#fef08a' : 'rgba(255,255,255,0.12)',
                  color: active ? '#041824' : '#e2f4ff',
                }}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3">
          {tab === 'self' && (
            <div className="space-y-3">
              <div className="rounded-2xl p-3.5 border border-amber-300/30 bg-white/5 space-y-2.5">
                <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                  <Wallet className="w-4 h-4" />
                  Hızlı Para Ekle / Sınırsız Test
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[10_000, 100_000, 1_000_000, 100_000_000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => onAddSelfMoney(amt)}
                      className="py-2 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/45 text-emerald-200 text-xs font-mono-num font-extrabold cursor-pointer"
                    >
                      +{formatCoins(amt)}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="1"
                    value={customMoney}
                    onChange={(e) => setCustomMoney(e.target.value)}
                    placeholder="Tutar gir..."
                    className="flex-1 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-sm font-mono-num text-white focus:outline-none focus:border-amber-300"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = Math.round(Number(customMoney));
                      if (Number.isFinite(v) && v > 0) onAddSelfMoney(v);
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#041824] text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    +Ekle
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetSelfMoney(999_999_999)}
                    className="px-3 py-2 rounded-xl bg-purple-500 hover:bg-purple-400 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    $999M
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={onRefillFreeSpins}
                  className="p-3 rounded-2xl border border-sky-300/35 bg-sky-500/15 hover:bg-sky-500/25 text-sky-100 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Gift className="w-4 h-4 text-sky-300" />
                  10 Bedava Spin Doldur
                </button>
                <button
                  type="button"
                  onClick={onHealAndFeedAll}
                  className="p-3 rounded-2xl border border-emerald-300/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Heart className="w-4 h-4 text-emerald-300" />
                  Tüm Balıkları Doyur
                </button>
                <button
                  type="button"
                  onClick={onUnlockAllMax}
                  className="p-3 rounded-2xl border border-amber-300/45 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  Tank & Depo MAX Yap
                </button>
              </div>
            </div>
          )}

          {tab === 'fish' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-sky-200/60 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fishSearch}
                    onChange={(e) => setFishSearch(e.target.value)}
                    placeholder="Balık ara..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-300"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {RARITY_FILTERS.map((rf) => (
                    <button
                      key={rf.id}
                      type="button"
                      onClick={() => setFishRarity(rf.id)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer"
                      style={{
                        background: fishRarity === rf.id ? '#fde047' : 'rgba(255,255,255,0.06)',
                        borderColor: fishRarity === rf.id ? '#fef08a' : 'rgba(255,255,255,0.12)',
                        color: fishRarity === rf.id ? '#041824' : '#e2f4ff',
                      }}
                    >
                      {rf.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[50vh] overflow-y-auto pr-1">
                {filteredFish.map((sp) => {
                  const r = RARITIES[sp.rarity];
                  return (
                    <div
                      key={sp.id}
                      className="rounded-xl p-2.5 border bg-white/5 flex items-center justify-between gap-2"
                      style={{ borderColor: r.borderTint }}
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold" style={{ color: r.color }}>
                          {r.label}
                        </div>
                        <div className="text-xs font-bold text-white truncate">{sp.name}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAddSelfFish(sp.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[#041824] text-[11px] font-extrabold cursor-pointer shrink-0"
                      >
                        +Ekle
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'cases' && (
            <div className="space-y-2.5">
              <p className="text-xs text-sky-200/80">
                İstediğin kasayı <strong>$0 ücretsiz</strong> olarak test edebilirsin (bakiye düşmez):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {CASE_CATALOG.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl p-3 border bg-white/5 flex items-center justify-between gap-2"
                    style={{ borderColor: `${c.accentColor}66` }}
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-white truncate">{c.name}</div>
                      <div className="text-[11px] text-sky-200/75 font-mono-num">
                        Normal fiyat: {formatCoins(c.price)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onTestFreeCase(c.id)}
                      className="px-3 py-2 rounded-xl text-[#041824] text-xs font-extrabold cursor-pointer shrink-0"
                      style={{ backgroundColor: c.accentColor }}
                    >
                      Ücretsiz Aç
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'players' && (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadPlayersList(playerQuery);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={playerQuery}
                  onChange={(e) => setPlayerQuery(e.target.value)}
                  placeholder="Telegram ID, @kullaniciadi veya boş bırak (ilk 50)"
                  className="flex-1 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-300"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-[#041824] text-xs font-extrabold cursor-pointer"
                >
                  Ara
                </button>
                <button
                  type="button"
                  onClick={() => void loadPlayersList('')}
                  aria-label="Yenile"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingPlayers ? 'animate-spin' : ''}`} />
                </button>
              </form>

              {selectedPlayer && (
                <div className="rounded-2xl p-3.5 border border-amber-300/50 bg-amber-500/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display font-extrabold text-sm text-white truncate">
                        Seçili: {selectedPlayer.displayName}{' '}
                        {selectedPlayer.telegramUsername ? `(@${selectedPlayer.telegramUsername})` : ''}
                      </div>
                      <div className="text-[11px] font-mono-num text-amber-200/90">
                        UID: {selectedPlayer.uid} · Bakiye: {formatCoins(selectedPlayer.balance)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPlayer(null)}
                      className="text-sky-200 hover:text-white p-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      min="1"
                      value={sendAmount}
                      onChange={(e) => setSendAmount(e.target.value)}
                      className="w-36 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-mono-num text-white"
                    />
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleAdminSendMoney()}
                      className="px-3 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-[#041824] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Para Gönder
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleAdminResetBalance(selectedPlayer)}
                      className="px-3 py-2 rounded-xl bg-orange-500/30 border border-orange-400/50 text-orange-100 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Bakiyeyi $0 Yap
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <select
                      value={sendSpeciesId}
                      onChange={(e) => setSendSpeciesId(e.target.value)}
                      className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-[#0b2a42] border border-white/15 text-xs text-white"
                    >
                      {FISH_CATALOG.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          [{RARITIES[sp.rarity].label}] {sp.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleAdminSendFish()}
                      className="px-3 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-[#041824] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Fish className="w-3.5 h-3.5" />
                      Balık Gönder
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5 max-h-[42vh] overflow-y-auto pr-1">
                {loadingPlayers && players.length === 0 ? (
                  <div className="text-center text-xs text-sky-200/75 py-6">Yükleniyor...</div>
                ) : players.length === 0 ? (
                  <div className="text-center text-xs text-sky-200/75 py-6">Oyuncu bulunamadı.</div>
                ) : (
                  players.map((p) => (
                    <div
                      key={p.uid}
                      className="rounded-xl px-3 py-2 border border-white/10 bg-white/5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">
                          #{p.rank || '—'} {p.displayName}{' '}
                          {p.telegramUsername ? <span className="text-sky-300">@{p.telegramUsername}</span> : null}
                        </div>
                        <div className="text-[10px] font-mono-num text-sky-200/75 truncate">
                          Bakiye: {formatCoins(p.balance)} · Net: {formatCoins(p.netWorth)} · {p.fishCount} balık
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedPlayer(p)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-400/20 border border-amber-300/45 text-amber-200 text-[11px] font-bold cursor-pointer"
                        >
                          Yönet
                        </button>
                        {confirmDeleteUid === p.uid ? (
                          <>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleAdminDelete(p)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-500 text-white text-[11px] font-extrabold cursor-pointer"
                            >
                              Sil!
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUid(null)}
                              className="px-2 py-1.5 rounded-lg bg-white/10 text-white text-[11px] cursor-pointer"
                            >
                              Vazgeç
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUid(p.uid)}
                            aria-label="Oyuncuyu sil"
                            className="w-8 h-8 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
