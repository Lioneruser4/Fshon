import { useEffect, useState } from 'react';
import { Bell, Eye, Gift, Loader2, Search, Send, User, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { formatCoins, getFoodById, getSpeciesById } from '../game/catalog';
import { InboxEventDoc, LeaderboardEntry } from '../game/onlineTypes';
import { getFriendCapacity, getNextFriendSlotPrice } from '../game/rules';
import { GameSaveData } from '../game/types';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  loadInboxEvents,
  loadOnlinePlayersBatch,
  markInboxEventRead,
  searchPlayersByTelegram,
  sendFishGiftToPlayer,
  sendFoodGiftToPlayer,
  sendMoneyToPlayer,
  updateTelegramIdentity,
} from '../lib/onlineService';

interface PlayersModalProps {
  uid: string | null;
  save: GameSaveData;
  initialTargetPlayer?: LeaderboardEntry | null;
  initialGiftMode?: 'money' | 'fish' | 'food';
  initialTab?: 'friends' | 'search' | 'profile' | 'inbox';
  onEnsurePlayerReady: () => Promise<string | null>;
  onAddFriend: (targetUid: string, displayName: string) => void;
  onRemoveFriend: (targetUid: string) => void;
  onBuyFriendSlots: () => void;
  onRefreshOnlineState: () => Promise<void>;
  onVisitPlayer: (targetUid: string) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export function PlayersModal({
  uid,
  save,
  initialTargetPlayer = null,
  initialGiftMode = 'money',
  initialTab = 'friends',
  onEnsurePlayerReady,
  onAddFriend,
  onRemoveFriend,
  onBuyFriendSlots,
  onRefreshOnlineState,
  onVisitPlayer,
  onToast,
  onClose,
}: PlayersModalProps) {
  const [tab, setTab] = useState<'friends' | 'search' | 'profile' | 'inbox'>(initialTab);
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<LeaderboardEntry[]>([]);
  const [friendsList, setFriendsList] = useState<LeaderboardEntry[]>([]);
  const [inbox, setInbox] = useState<InboxEventDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Selected target for sending money/gift
  const [giftTarget, setGiftTarget] = useState<LeaderboardEntry | null>(initialTargetPlayer);
  const [giftMode, setGiftMode] = useState<'money' | 'fish' | 'food'>(initialGiftMode);
  const [moneyAmount, setMoneyAmount] = useState('100');
  const [moneyNote, setMoneyNote] = useState('');
  const [selectedFishUid, setSelectedFishUid] = useState('');
  const [selectedFoodId, setSelectedFoodId] = useState('');
  const [foodQty, setFoodQty] = useState('1');

  // Profile fields
  const [nameInput, setNameInput] = useState(save.profile?.name || 'Kaptan');
  const [tgIdInput, setTgIdInput] = useState(
    save.profile?.telegramId || (save.profile?.id?.startsWith('tg_') ? save.profile.id.replace('tg_', '') : '')
  );
  const [tgUserInput, setTgUserInput] = useState(
    save.profile?.telegramUsername || save.profile?.username || ''
  );

  const friendUids = save.friendUids ?? [];
  const friendSet = new Set(friendUids);
  const friendCapacity = getFriendCapacity(save);
  const nextSlotPrice = getNextFriendSlotPrice(save);

  const fetchFriends = async () => {
    if (friendUids.length === 0) {
      setFriendsList([]);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await loadOnlinePlayersBatch(friendUids);
      setFriendsList(list);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async (text: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await searchPlayersByTelegram(text);
      setResults(list);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const fetchInbox = async () => {
    const actorUid = uid || (await onEnsurePlayerReady());
    if (!actorUid) return;
    setLoading(true);
    try {
      const list = await loadInboxEvents(actorUid);
      setInbox(list);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'friends') void fetchFriends();
    if (tab === 'search') void runSearch(queryText);
    if (tab === 'inbox') void fetchInbox();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, tab, friendUids.length]);

  const handleSaveProfile = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const actorUid = uid || (await onEnsurePlayerReady());
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');
      await updateTelegramIdentity(actorUid, nameInput, tgIdInput, tgUserInput);
      onToast('Profil ve Telegram bilgileri güncellendi!');
      await onRefreshOnlineState();
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendTransfer = async () => {
    if (!giftTarget) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const actorUid = uid || (await onEnsurePlayerReady());
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');
      if (giftMode === 'money') {
        const amt = Number(moneyAmount);
        await sendMoneyToPlayer(actorUid, giftTarget.uid, amt, moneyNote);
        onToast(`${giftTarget.displayName} oyuncusuna ${formatCoins(amt)} gönderildi!`);
        setMoneyNote('');
      } else if (giftMode === 'fish') {
        if (!selectedFishUid) throw new Error('Göndereceğin balığı seç.');
        const res = await sendFishGiftToPlayer(actorUid, giftTarget.uid, selectedFishUid);
        onToast(`${res.giftedSpeciesName} hediye olarak gönderildi!`);
        setSelectedFishUid('');
      } else {
        if (!selectedFoodId) throw new Error('Göndereceğin yemi seç.');
        await sendFoodGiftToPlayer(actorUid, giftTarget.uid, selectedFoodId, Number(foodQty) || 1);
        onToast('Yem hediyesi gönderildi!');
      }
      await onRefreshOnlineState();
      setGiftTarget(null);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const ownedFoodEntries = Object.entries(save.foodInventory).filter(([, qty]) => qty > 0);
  const allMyFish = [...save.fish, ...(save.storedFish ?? [])];
  const unreadCount = inbox.filter((e) => !e.read).length;

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.9)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Arkadaşlar ve Hediye"
    >
      <div className="w-full max-w-3xl max-h-[90dvh] rounded-2xl border border-sky-300/25 bg-[#072034] flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#051828]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="w-5 h-5 text-sky-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base sm:text-lg text-white leading-tight truncate">
                Arkadaşlar & Hediye
              </h2>
              <p className="text-[11px] sm:text-xs text-sky-200/75 truncate">
                Kapasite: {friendUids.length}/{friendCapacity} · Doğrudan para & balık gönder
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-sky-200 hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="shrink-0 flex items-center gap-1.5 px-3 sm:px-4 py-2 border-b border-white/10 bg-[#061b2c] overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setTab('friends');
              setGiftTarget(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'friends' ? 'bg-sky-400 text-[#041824]' : 'text-sky-200 hover:bg-white/10'
            }`}
          >
            Arkadaşlar ({friendUids.length}/{friendCapacity})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('search');
              setGiftTarget(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'search' ? 'bg-sky-400 text-[#041824]' : 'text-sky-200 hover:bg-white/10'
            }`}
          >
            Ara & Ekle
          </button>
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
              tab === 'profile' ? 'bg-sky-400 text-[#041824]' : 'text-sky-200 hover:bg-white/10'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            Profilim
          </button>
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
              tab === 'inbox' ? 'bg-sky-400 text-[#041824]' : 'text-sky-200 hover:bg-white/10'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            Gelen {unreadCount > 0 ? `(${unreadCount})` : ''}
          </button>
        </div>

        {errorMsg && (
          <div className="shrink-0 mx-3 sm:mx-4 mt-2.5 px-3.5 py-2 rounded-lg bg-red-950/75 border border-red-400/40 text-xs text-red-200 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="shrink-0 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-3 sm:p-4 space-y-3.5">
          {/* Gift / Money Panel */}
          {giftTarget && (
            <div className="rounded-xl border border-amber-300/40 bg-[#051828] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-display font-bold text-sm text-white truncate">
                  Gönder: {giftTarget.displayName}{' '}
                  {giftTarget.telegramUsername ? `(@${giftTarget.telegramUsername})` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => setGiftTarget(null)}
                  className="text-sky-200 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex gap-1.5">
                {(['money', 'fish', 'food'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setGiftMode(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      giftMode === m ? 'bg-amber-400 text-[#041824]' : 'bg-[#092438] text-sky-200'
                    }`}
                  >
                    {m === 'money' ? 'Para' : m === 'fish' ? 'Balık' : 'Yem'}
                  </button>
                ))}
              </div>

              {giftMode === 'money' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={moneyAmount}
                    onChange={(e) => setMoneyAmount(e.target.value)}
                    placeholder="Tutar ($)"
                    className="px-3 py-2 rounded-lg bg-[#092438] border border-white/15 text-xs text-white font-mono-num"
                  />
                  <input
                    type="text"
                    maxLength={100}
                    value={moneyNote}
                    onChange={(e) => setMoneyNote(e.target.value)}
                    placeholder="Mesaj (isteğe bağlı)"
                    className="px-3 py-2 rounded-lg bg-[#092438] border border-white/15 text-xs text-white"
                  />
                </div>
              )}

              {giftMode === 'fish' && (
                <select
                  value={selectedFishUid}
                  onChange={(e) => setSelectedFishUid(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#092438] border border-white/15 text-xs text-white"
                >
                  <option value="">Hediye balık seç...</option>
                  {allMyFish.map((f) => (
                    <option key={f.uid} value={f.uid}>
                      {getSpeciesById(f.speciesId).name} ({f.source === 'case' ? 'Kasa' : 'Normal'})
                    </option>
                  ))}
                </select>
              )}

              {giftMode === 'food' && (
                <div className="flex gap-2">
                  <select
                    value={selectedFoodId}
                    onChange={(e) => setSelectedFoodId(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#092438] border border-white/15 text-xs text-white"
                  >
                    <option value="">Yem seç...</option>
                    {ownedFoodEntries.map(([fid, qty]) => (
                      <option key={fid} value={fid}>
                        {getFoodById(fid).name} (stok: {qty})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={foodQty}
                    onChange={(e) => setFoodQty(e.target.value)}
                    className="w-20 px-2.5 py-2 rounded-lg bg-[#092438] border border-white/15 text-xs text-white font-mono-num"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleSendTransfer}
                className="w-full py-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[#041824] font-bold text-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {busy ? 'Gönderiliyor...' : 'Hediye / Para Gönder'}
              </button>
            </div>
          )}

          {/* FRIENDS TAB */}
          {tab === 'friends' && (
            <div className="space-y-3">
              {/* Expandable Friends Slot Card (10 base, +10 per buy, price doubles: 10k -> 20k -> 40k...) */}
              <div className="rounded-xl border border-emerald-400/35 bg-[#051828] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-white">
                    Arkadaş Yeri: <span className="font-mono-num text-emerald-300">{friendUids.length} / {friendCapacity}</span>
                  </div>
                  <div className="text-[11px] text-sky-200/75">
                    Limitsiz genişletme: her +10 yer fiyatı 2 katına çıkar (10k → 20k → 40k...)
                  </div>
                </div>
                <button
                  type="button"
                  disabled={save.balance < nextSlotPrice}
                  onClick={onBuyFriendSlots}
                  className="px-3.5 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-700 disabled:text-slate-400 text-[#041824] font-mono-num font-extrabold text-xs cursor-pointer shrink-0 whitespace-nowrap"
                >
                  +10 Yer Al · {formatCoins(nextSlotPrice)}
                </button>
              </div>

              {loading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-sky-200 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Arkadaşlar yükleniyor...
                </div>
              ) : friendUids.length === 0 ? (
                <div className="py-8 text-center space-y-2.5">
                  <p className="text-sm text-sky-200/75">Henüz arkadaş eklemedin.</p>
                  <button
                    type="button"
                    onClick={() => setTab('search')}
                    className="px-4 py-2 rounded-lg bg-sky-400 text-[#041824] font-bold text-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Oyuncu Ara & Ekle
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {friendsList.map((p) => (
                    <div
                      key={p.uid}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#092438] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-white truncate">{p.displayName}</div>
                        <div className="text-[11px] text-sky-200/70 truncate font-mono-num">
                          {p.telegramUsername ? `@${p.telegramUsername}` : p.telegramId ? `TG: ${p.telegramId}` : 'Oyuncu'} · {p.fishCount} balık · {formatCoins(p.netWorth)}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onVisitPlayer(p.uid)}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Akvaryum
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setGiftTarget(p);
                            setGiftMode('money');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          Gönder
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFriend(p.uid)}
                          className="p-1.5 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200 hover:bg-red-500/30 cursor-pointer"
                          aria-label="Arkadaşlıktan çıkar"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SEARCH TAB */}
          {tab === 'search' && (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSearch(queryText);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-sky-300/60 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder="Telegram ID (ör. 123456789) veya @username..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#092438] border border-white/15 text-xs text-white placeholder-sky-200/40 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-lg bg-sky-400 text-[#041824] text-xs font-bold cursor-pointer shrink-0"
                >
                  Ara
                </button>
              </form>

              {loading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-sky-200 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Aranıyor...
                </div>
              ) : results.length === 0 ? (
                <p className="text-sm text-sky-200/70 text-center py-8">Oyuncu bulunamadı.</p>
              ) : (
                <div className="space-y-2">
                  {results.map((p) => {
                    const isMe = Boolean(uid && p.uid === uid);
                    const isFriend = friendSet.has(p.uid);
                    return (
                      <div
                        key={p.uid}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#092438] px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-white truncate">
                            {p.displayName} {isMe ? '(Sen)' : ''}
                          </div>
                          <div className="text-[11px] text-sky-200/70 truncate font-mono-num">
                            {p.telegramUsername ? `@${p.telegramUsername}` : 'Username yok'} · TG: {p.telegramId || '—'} · {formatCoins(p.netWorth)}
                          </div>
                        </div>
                        {!isMe && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isFriend ? (
                              <button
                                type="button"
                                onClick={() => onRemoveFriend(p.uid)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <Users className="w-3.5 h-3.5" />
                                Ekli
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onAddFriend(p.uid, p.displayName)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-400/20 hover:bg-emerald-400/35 border border-emerald-400/40 text-emerald-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                Ekle
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onVisitPlayer(p.uid)}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Akvaryum
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setGiftTarget(p);
                                setGiftMode('money');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Gift className="w-3.5 h-3.5" />
                              Gönder
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* PROFILE TAB */}
          {tab === 'profile' && (
            <div className="max-w-md space-y-3">
              <div>
                <label className="text-xs text-sky-200/80 block mb-1">Görünür İsim</label>
                <input
                  type="text"
                  maxLength={40}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#092438] border border-white/15 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-sky-200/80 block mb-1">Telegram ID (rakam)</label>
                <input
                  type="text"
                  maxLength={24}
                  value={tgIdInput}
                  onChange={(e) => setTgIdInput(e.target.value)}
                  placeholder="Ör: 123456789"
                  className="w-full px-3 py-2 rounded-lg bg-[#092438] border border-white/15 text-sm text-white font-mono-num"
                />
              </div>
              <div>
                <label className="text-xs text-sky-200/80 block mb-1">Telegram Kullanıcı Adı (@ olmadan)</label>
                <input
                  type="text"
                  maxLength={32}
                  value={tgUserInput}
                  onChange={(e) => setTgUserInput(e.target.value)}
                  placeholder="Ör: xaliq_fish"
                  className="w-full px-3 py-2 rounded-lg bg-[#092438] border border-white/15 text-sm text-white"
                />
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveProfile}
                  className="w-full py-2.5 rounded-lg bg-emerald-400 text-[#041824] font-bold text-xs cursor-pointer"
                >
                  {busy ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </div>
            </div>
          )}

          {/* INBOX TAB */}
          {tab === 'inbox' && (
            <div className="space-y-2">
              {inbox.length === 0 ? (
                <p className="text-sm text-sky-200/70 text-center py-8">Gelen kutun boş.</p>
              ) : (
                inbox.map((evt) => (
                  <div
                    key={evt.id}
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                      evt.read ? 'bg-[#092438]/70 border-white/10' : 'bg-sky-500/15 border-sky-400/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-white truncate">{evt.title}</div>
                      <div className="text-xs text-sky-200/80">{evt.detail}</div>
                    </div>
                    {!evt.read && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!uid) return;
                          await markInboxEventRead(uid, evt.id);
                          setInbox((prev) => prev.map((x) => (x.id === evt.id ? { ...x, read: true } : x)));
                        }}
                        className="px-2.5 py-1 rounded bg-white/10 text-[11px] text-sky-100 cursor-pointer shrink-0"
                      >
                        Okundu
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
