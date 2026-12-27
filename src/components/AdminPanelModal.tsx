import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Crown,
  Fish,
  Gift,
  Heart,
  Megaphone,
  RefreshCw,
  RotateCcw,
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
import {
  CASE_CATALOG,
  DECOR_CATALOG,
  FISH_CATALOG,
  PRODUCTION_UNITS,
  RARITIES,
  formatCoins,
  getSpeciesById,
} from '../game/catalog';
import { LeaderboardEntry } from '../game/onlineTypes';
import { GameSaveData, RarityId } from '../game/types';
import {
  GlobalAnnouncement,
  adminDeletePlayer,
  adminLoadAllPlayers,
  adminSendFish,
  adminSendMoney,
  adminSetPlayerBalance,
  clearGlobalAnnouncement,
  publishGlobalAnnouncement,
  searchPlayersByTelegram,
  subscribeGlobalAnnouncement,
} from '../lib/onlineService';

export type AdminResetScope =
  | 'production'
  | 'upgrades'
  | 'tank_storage_themes'
  | 'decor'
  | 'foods'
  | 'tank_fish'
  | 'stored_fish'
  | 'missions_collections'
  | 'balance'
  | 'full_account';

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
  onResetSelf: (scope: AdminResetScope) => void;
  onRemoveSelfFish: (fishUid: string, fromStorage: boolean) => void;
  onRemoveSelfDecor: (decorId: string) => void;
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
  onResetSelf,
  onRemoveSelfFish,
  onRemoveSelfDecor,
  onToast,
  onClose,
}: AdminPanelModalProps) {
  const [tab, setTab] = useState<'self' | 'fish' | 'cases' | 'reset' | 'players' | 'broadcast'>('self');
  const [annTitle, setAnnTitle] = useState('Güncelleme Duyurusu');
  const [annMessage, setAnnMessage] = useState('');
  const [activeAnn, setActiveAnn] = useState<GlobalAnnouncement | null>(null);
  const [annBusy, setAnnBusy] = useState(false);
  const [confirmResetScope, setConfirmResetScope] = useState<AdminResetScope | null>(null);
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

  useEffect(() => {
    const unsub = subscribeGlobalAnnouncement((ann) => setActiveAnn(ann));
    return () => unsub();
  }, []);

  const handlePublishAnnouncement = async () => {
    if (annBusy) return;
    if (!annMessage.trim()) {
      onToast('Lütfen bir duyuru mesajı yaz.');
      return;
    }
    setAnnBusy(true);
    soundEngine.playTap();
    try {
      await publishGlobalAnnouncement(adminUid, annTitle, annMessage);
      setAnnMessage('');
      onToast('Duyuru tüm oyunculara gönderildi!');
    } catch {
      onToast('Duyuru gönderilemedi. Bağlantını kontrol et.');
    } finally {
      setAnnBusy(false);
    }
  };

  const handleClearAnnouncement = async () => {
    if (annBusy) return;
    setAnnBusy(true);
    soundEngine.playTap();
    try {
      await clearGlobalAnnouncement();
      onToast('Aktif duyuru kaldırıldı.');
    } catch {
      onToast('Duyuru kaldırılamadı.');
    } finally {
      setAnnBusy(false);
    }
  };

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
      className="tg-modal-safe fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto overscroll-contain touch-pan-y"
      style={{ backgroundColor: 'rgba(2, 10, 20, 0.92)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Yönetici Paneli"
    >
      <div className="my-auto w-full max-w-3xl max-h-[94dvh] rounded-3xl border border-amber-400/55 bg-[#071c2e] flex flex-col overflow-hidden shadow-2xl">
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
        <div className="shrink-0 px-3.5 pt-3 pb-2 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {[
            { id: 'self', label: 'Kendim', icon: Crown },
            { id: 'fish', label: 'Balık Ekle', icon: Fish },
            { id: 'cases', label: 'Kasa Dene', icon: Box },
            { id: 'reset', label: 'Sıfırla / Sil', icon: RotateCcw },
            { id: 'players', label: 'Oyuncular', icon: Users },
            { id: 'broadcast', label: 'Duyuru', icon: Megaphone },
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

          {tab === 'reset' && (() => {
            const activeProdCount = Object.values(save.productionLevels ?? {}).filter((v) => (v ?? 0) > 0).length;
            const activeUpgradeCount = Object.entries(save.upgrades ?? {}).filter(
              ([k, v]) => !k.startsWith('__') && typeof v === 'number' && v > 0
            ).length;
            const totalFoodQty = Object.values(save.foodInventory ?? {}).reduce((a, b) => a + Math.max(0, b || 0), 0);
            const resetItems: Array<{
              scope: AdminResetScope;
              title: string;
              detail: string;
              danger?: boolean;
            }> = [
              {
                scope: 'production',
                title: 'Para Üretimini Sıfırla',
                detail: `${activeProdCount} / ${PRODUCTION_UNITS.length} üretim tesisi (istiridye, mercan, yosun, lab) sıfırlanır.`,
              },
              {
                scope: 'upgrades',
                title: 'Yükseltmeleri Sıfırla',
                detail: `${activeUpgradeCount} aktif geliştirme (filtre, yumurta, inci, büyüme, otomatik yem) 0 yapılır.`,
              },
              {
                scope: 'tank_storage_themes',
                title: 'Tank, Depo ve Temaları Sıfırla',
                detail: `Tank Lv.${save.tankLevel}, Depo Lv.${save.storageLevel ?? 1} ve ${(save.ownedThemeIds ?? []).length} tema başlangıca döner.`,
              },
              {
                scope: 'decor',
                title: 'Tüm Akvaryum Dekorlarını Sil',
                detail: `${save.ownedDecorIds.length} sahip olunan eşya / dekor kaldırılır.`,
              },
              {
                scope: 'foods',
                title: 'Tüm Yemleri Sıfırla',
                detail: `Envanterdeki toplam ${totalFoodQty} yem silinir.`,
              },
              {
                scope: 'tank_fish',
                title: 'Akvaryumdaki Tüm Balıkları Sil',
                detail: `${save.fish.length} balık, ${save.eggs.length} yumurta ve ${save.carcasses.length} kalıntı silinir.`,
              },
              {
                scope: 'stored_fish',
                title: 'Depodaki Tüm Balıkları Sil',
                detail: `Depodaki ${(save.storedFish ?? []).length} balık silinir.`,
              },
              {
                scope: 'missions_collections',
                title: 'Görev, Günlük Ödül ve Koleksiyonu Sıfırla',
                detail: `${(save.missionClaimed ?? []).length} görev, ${(save.claimedCollectionIds ?? []).length} koleksiyon ödülü ve seri sıfırlanır.`,
              },
              {
                scope: 'balance',
                title: 'Bakiyeyi $0 Yap',
                detail: `Mevcut bakiye: ${formatCoins(save.balance)}`,
              },
              {
                scope: 'full_account',
                title: 'TÜM HESABI SIFIRLA (Baştan Başlat)',
                detail: 'Tüm balık, para, yükseltme, üretim, dekor, görev ve istatistikleri ilk günkü haline döndürür.',
                danger: true,
              },
            ];

            return (
              <div className="space-y-3">
                <p className="text-xs text-rose-200/85">
                  İstediğin bölümü tek tek sıfırlayabilir veya aşağıdan tekil balık/dekor silebilirsin.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {resetItems.map((item) => {
                    const isConfirming = confirmResetScope === item.scope;
                    return (
                      <div
                        key={item.scope}
                        className={`rounded-2xl p-3 border flex flex-col justify-between gap-2 ${
                          item.danger
                            ? 'border-red-400/70 bg-red-950/50 sm:col-span-2'
                            : 'border-rose-400/30 bg-white/5'
                        }`}
                      >
                        <div>
                          <div className={`text-xs font-extrabold ${item.danger ? 'text-red-200' : 'text-white'}`}>
                            {item.title}
                          </div>
                          <div className="text-[11px] text-sky-200/75 mt-0.5">{item.detail}</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playTap();
                                  onResetSelf(item.scope);
                                  setConfirmResetScope(null);
                                }}
                                className="flex-1 py-1.5 rounded-lg bg-red-500 hover:bg-red-400 text-white text-[11px] font-extrabold cursor-pointer"
                              >
                                Emin misin? Sıfırla
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmResetScope(null)}
                                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Vazgeç
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playTap();
                                setConfirmResetScope(item.scope);
                              }}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                                item.danger
                                  ? 'bg-red-500/30 hover:bg-red-500/45 border border-red-400/70 text-red-100'
                                  : 'bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/45 text-rose-100'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Sıfırla
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Single fish remove */}
                {(save.fish.length > 0 || (save.storedFish ?? []).length > 0) && (
                  <div className="rounded-2xl p-3 border border-white/12 bg-white/5 space-y-2">
                    <div className="text-xs font-extrabold text-sky-200">
                      Tekil Balık Sil ({save.fish.length} tank · {(save.storedFish ?? []).length} depo)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
                      {save.fish.map((f) => {
                        const sp = getSpeciesById(f.speciesId);
                        return (
                          <div
                            key={f.uid}
                            className="rounded-lg px-2.5 py-1.5 bg-[#051828] border border-white/10 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-white truncate">{sp.name}</div>
                              <div className="text-[10px] text-sky-300/75">Akvaryum · Boyut x{f.growth.toFixed(2)}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveSelfFish(f.uid, false)}
                              className="p-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/45 text-rose-200 cursor-pointer shrink-0"
                              aria-label="Balığı sil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                      {(save.storedFish ?? []).map((f) => {
                        const sp = getSpeciesById(f.speciesId);
                        return (
                          <div
                            key={f.uid}
                            className="rounded-lg px-2.5 py-1.5 bg-[#051828] border border-white/10 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-white truncate">{sp.name}</div>
                              <div className="text-[10px] text-amber-300/75">Depo · Boyut x{f.growth.toFixed(2)}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveSelfFish(f.uid, true)}
                              className="p-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/45 text-rose-200 cursor-pointer shrink-0"
                              aria-label="Balığı sil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Single decor remove */}
                {save.ownedDecorIds.length > 0 && (
                  <div className="rounded-2xl p-3 border border-white/12 bg-white/5 space-y-2">
                    <div className="text-xs font-extrabold text-sky-200">
                      Tekil Eşya / Dekor Sil ({save.ownedDecorIds.length})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
                      {save.ownedDecorIds.map((decorId) => {
                        const d = DECOR_CATALOG.find((x) => x.id === decorId);
                        return (
                          <div
                            key={decorId}
                            className="rounded-lg px-2.5 py-1.5 bg-[#051828] border border-white/10 flex items-center justify-between gap-2"
                          >
                            <span className="text-[11px] font-bold text-white truncate">
                              {d ? d.name : decorId}
                            </span>
                            <button
                              type="button"
                              onClick={() => onRemoveSelfDecor(decorId)}
                              className="p-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/45 text-rose-200 cursor-pointer shrink-0"
                              aria-label="Eşyayı sil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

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

          {tab === 'broadcast' && (
            <div className="space-y-3">
              <div className="rounded-2xl p-4 border border-sky-400/35 bg-[#0a2236] space-y-3">
                <div className="flex items-center gap-2 text-sm font-display font-extrabold text-white">
                  <Megaphone className="w-4 h-4 text-[#fde047]" />
                  <span>Tüm Oyunculara Bildirim Gönder</span>
                </div>
                <p className="text-xs text-sky-200/80 leading-relaxed">
                  Gönderdiğin mesaj oyuna giren ve şu an oyunda olan herkesin ekranının ortasında{' '}
                  <strong className="text-[#fde047]">sadece 1 kez</strong> açılır. Oyuncu X’e basıp kapattığı an bir daha görmez.
                </p>

                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-sky-200/90">
                    Başlık
                  </label>
                  <input
                    type="text"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    maxLength={80}
                    placeholder="Örn: Yeni Güncelleme!"
                    className="w-full rounded-xl bg-[#041522] border border-sky-300/25 px-3 py-2 text-sm text-white outline-none focus:border-[#fde047]"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-sky-200/90">
                    Mesaj
                  </label>
                  <textarea
                    value={annMessage}
                    onChange={(e) => setAnnMessage(e.target.value)}
                    maxLength={800}
                    rows={4}
                    placeholder="Herkese merhaba, oyuna yeni özellikler getirdim. İyi oyunlar!"
                    className="w-full rounded-xl bg-[#041522] border border-sky-300/25 px-3 py-2.5 text-sm text-white outline-none focus:border-[#fde047] resize-none"
                  />
                  <div className="text-right text-[10px] font-mono-num text-sky-200/60">
                    {annMessage.length}/800
                  </div>
                </div>

                <button
                  type="button"
                  disabled={annBusy || !annMessage.trim()}
                  onClick={() => void handlePublishAnnouncement()}
                  className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#f5b727] hover:bg-[#fde047] text-[#041824] font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  <Send className="w-4 h-4" />
                  <span>{annBusy ? 'Gönderiliyor...' : 'Tüm Oyunculara Gönder'}</span>
                </button>
              </div>

              {activeAnn && (
                <div className="rounded-2xl p-3.5 border border-emerald-400/35 bg-emerald-950/30 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Şu An Yayındaki Duyuru
                    </span>
                    <button
                      type="button"
                      disabled={annBusy}
                      onClick={() => void handleClearAnnouncement()}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/45 text-rose-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                    >
                      <Trash2 className="w-3 h-3" />
                      Kaldır
                    </button>
                  </div>
                  <div className="text-sm font-bold text-white">{activeAnn.title}</div>
                  <div className="text-xs text-sky-100/90 whitespace-pre-wrap leading-relaxed">
                    {activeAnn.message}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
