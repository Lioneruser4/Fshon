import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  Eye,
  EyeOff,
  Gift,
  Loader2,
  Lock,
  Search,
  Send,
  Swords,
  User,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatCoins, getFoodById, getSpeciesById } from '../game/catalog';
import { LangCode } from '../game/i18n';
import { FriendRequestDoc, InboxEventDoc, LeaderboardEntry } from '../game/onlineTypes';
import { getFriendCapacity, getNextFriendSlotPrice, isTargetOnline } from '../game/rules';
import { GameSaveData } from '../game/types';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  acceptFriendRequest,
  computeFishNetWorthFromDoc,
  getCachedInboxEvents,
  getCachedIncomingFriendRequests,
  getCachedOnlinePlayer,
  getCachedOutgoingFriendRequests,
  getDocUpdatedAtMs,
  getCachedSearchPlayers,
  loadInboxEvents,
  loadIncomingFriendRequests,
  loadOnlinePlayersBatch,
  loadOutgoingFriendRequests,
  markInboxEventRead,
  rejectOrCancelFriendRequest,
  searchPlayersByTelegram,
  sendFishGiftToPlayer,
  sendFoodGiftToPlayer,
  sendMoneyToPlayer,
  updateTelegramVisibility,
} from '../lib/onlineService';

export type LocalTransferPatch =
  | { kind: 'money'; newBalance: number }
  | { kind: 'fish'; fishUid: string }
  | { kind: 'food'; foodId: string; qty: number };

interface PlayersModalProps {
  uid: string | null;
  save: GameSaveData;
  lang?: LangCode;
  initialTargetPlayer?: LeaderboardEntry | null;
  initialGiftMode?: 'money' | 'fish' | 'food';
  initialTab?: 'friends' | 'search' | 'profile' | 'inbox';
  liveInboxEvents?: InboxEventDoc[];
  pendingSentFriendUids: Set<string>;
  onEnsurePlayerReady: () => Promise<string | null>;
  onSendFriendRequest: (target: {
    uid: string;
    displayName: string;
    telegramUsername?: string;
  }) => Promise<boolean>;
  onRemoveFriend: (targetUid: string) => void;
  onBuyFriendSlots: () => void;
  onRefreshOnlineState: () => Promise<void>;
  onLocalTransferApplied: (patch: LocalTransferPatch) => void;
  onSentConfirm: (title: string, detail: string) => void;
  onFriendRequestsChanged?: () => void;
  onInboxUnreadChange?: (count: number) => void;
  onVisitPlayer: (targetUid: string) => void;
  onAttackPlayer?: (target: { uid: string; displayName: string }) => void;
  onToggleHideTelegram?: (hidden: boolean) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export function PlayersModal({
  uid,
  save,
  lang = 'tr',
  initialTargetPlayer = null,
  initialGiftMode = 'money',
  initialTab = 'friends',
  liveInboxEvents,
  pendingSentFriendUids,
  onEnsurePlayerReady,
  onSendFriendRequest,
  onRemoveFriend,
  onBuyFriendSlots,
  onRefreshOnlineState,
  onLocalTransferApplied,
  onSentConfirm,
  onFriendRequestsChanged,
  onInboxUnreadChange,
  onVisitPlayer,
  onAttackPlayer,
  onToggleHideTelegram,
  onToast,
  onClose,
}: PlayersModalProps) {
  const isAz = lang === 'az';
  const isEn = lang === 'en';
  const L = (tr: string, az: string, en: string) => (isEn ? en : isAz ? az : tr);
  const [tab, setTab] = useState<'friends' | 'search' | 'profile' | 'inbox'>(initialTab);
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<LeaderboardEntry[]>(() => getCachedSearchPlayers() ?? []);
  const [friendsList, setFriendsList] = useState<LeaderboardEntry[]>(() => {
    const uids = save.friendUids ?? [];
    const hydrated: LeaderboardEntry[] = [];
    for (const id of uids) {
      const data = getCachedOnlinePlayer(id);
      if (!data) continue;
      hydrated.push({
        uid: String(data.uid || id),
        displayName: String(data.displayName || 'Kaptan'),
        telegramId: String(data.telegramId || ''),
        telegramUsername: String(data.telegramUsername || ''),
        hideTelegram: Boolean(data.hideTelegram),
        balance: Number(data.balance || 0),
        netWorth: computeFishNetWorthFromDoc(data),
        fishCount: Number(data.fishCount || 0),
        tankLevel: Number(data.tankLevel || 1),
        rank: 0,
      });
    }
    return hydrated;
  });
  const [incomingReqs, setIncomingReqs] = useState<FriendRequestDoc[]>(() =>
    uid ? (getCachedIncomingFriendRequests(uid) ?? []) : []
  );
  const [outgoingReqs, setOutgoingReqs] = useState<FriendRequestDoc[]>(() =>
    uid ? (getCachedOutgoingFriendRequests(uid) ?? []) : []
  );
  const [inbox, setInbox] = useState<InboxEventDoc[]>(() =>
    liveInboxEvents ?? (uid ? (getCachedInboxEvents(uid) ?? []) : [])
  );
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reqBusyId, setReqBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Selected target for sending money/gift
  const [giftTarget, setGiftTarget] = useState<LeaderboardEntry | null>(initialTargetPlayer);
  const [giftMode, setGiftMode] = useState<'money' | 'fish' | 'food'>(initialGiftMode);
  const [moneyAmount, setMoneyAmount] = useState('100');
  const [moneyNote, setMoneyNote] = useState('');
  const [selectedFishUid, setSelectedFishUid] = useState('');
  const [selectedFoodId, setSelectedFoodId] = useState('');
  const [foodQty, setFoodQty] = useState('1');

  // Read-only Telegram identity (cannot be edited or deleted, only hidden!)
  const myDisplayName = save.profile?.name || 'Kaptan';
  const myTgId =
    save.profile?.telegramId || (save.profile?.id?.startsWith('tg_') ? save.profile.id.replace('tg_', '') : '');
  const myTgUsername = save.profile?.telegramUsername || save.profile?.username || '';
  const [hideTg, setHideTg] = useState<boolean>(Boolean(save.profile?.hideTelegram));

  useEffect(() => {
    setHideTg(Boolean(save.profile?.hideTelegram));
  }, [save.profile?.hideTelegram]);

  const friendUids = save.friendUids ?? [];
  const friendSet = new Set(friendUids);
  const isPlayerOnline = (playerUid: string): boolean => {
    const docData = getCachedOnlinePlayer(playerUid);
    if (!docData) return false;
    return isTargetOnline(getDocUpdatedAtMs(docData));
  };
  const friendCapacity = getFriendCapacity(save);
  const nextSlotPrice = getNextFriendSlotPrice(save);

  useEffect(() => {
    if (liveInboxEvents) {
      setInbox(liveInboxEvents);
    }
  }, [liveInboxEvents]);

  const fetchFriendsAndRequests = async () => {
    const hasCachedFriends = friendUids.length === 0 || friendsList.length > 0;
    if (!hasCachedFriends) setLoading(true);
    setErrorMsg('');
    try {
      const actorUid = uid;
      const [friends, incoming, outgoing] = await Promise.all([
        friendUids.length > 0 ? loadOnlinePlayersBatch(friendUids) : Promise.resolve([]),
        actorUid ? loadIncomingFriendRequests(actorUid).catch(() => []) : Promise.resolve([]),
        actorUid ? loadOutgoingFriendRequests(actorUid).catch(() => []) : Promise.resolve([]),
      ]);
      setFriendsList(friends);
      setIncomingReqs(incoming);
      setOutgoingReqs(outgoing);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async (text: string, force = false) => {
    const hasCached = !text.trim() && results.length > 0;
    if (!hasCached) setLoading(true);
    setErrorMsg('');
    try {
      const list = await searchPlayersByTelegram(text, { force });
      setResults(list);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const fetchInbox = async () => {
    if (liveInboxEvents && liveInboxEvents.length > 0) {
      setInbox(liveInboxEvents);
      setLoading(false);
      return;
    }
    const actorUid = uid;
    if (!actorUid) return;
    if (inbox.length === 0) setLoading(true);
    try {
      const list = await loadInboxEvents(actorUid);
      setInbox(list);
      onInboxUnreadChange?.(list.filter((e) => !e.read).length);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'friends') void fetchFriendsAndRequests();
    if (tab === 'search') void runSearch(queryText);
    if (tab === 'inbox') void fetchInbox();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, tab, friendUids.length]);

  const handleTogglePrivacy = async () => {
    const nextHide = !hideTg;
    setBusy(true);
    setErrorMsg('');
    try {
      setHideTg(nextHide);
      onToggleHideTelegram?.(nextHide);
      const actorUid = uid || (await onEnsurePlayerReady());
      if (actorUid) {
        await updateTelegramVisibility(actorUid, nextHide);
      }
      onToast(
        nextHide
          ? L('Telegram ID ve @username gizlendi.', 'Telegram ID və @username gizlədildi.', 'Telegram ID & @username hidden.')
          : L('Telegram bilgilerin artık görünür.', 'Telegram məlumatların artıq görünür.', 'Telegram details are visible.')
      );
      void onRefreshOnlineState().catch(() => {});
    } catch (err) {
      setHideTg(!nextHide);
      onToggleHideTelegram?.(!nextHide);
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendTransfer = async () => {
    if (!giftTarget || busy) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const actorUid = uid || (await onEnsurePlayerReady());
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');

      if (giftMode === 'money') {
        const amt = Math.round(Number(moneyAmount));
        if (!Number.isFinite(amt) || amt < 1) {
          throw new Error('Geçerli bir tutar gir.');
        }
        const res = await sendMoneyToPlayer(actorUid, giftTarget.uid, amt, moneyNote);
        onLocalTransferApplied({ kind: 'money', newBalance: res.newBalance });
        const targetName = giftTarget.displayName;
        setMoneyNote('');
        setGiftTarget(null);
        setBusy(false);
        onSentConfirm('Gönderildi!', `${targetName} oyuncusuna ${formatCoins(amt)} gönderildi.`);
        void onRefreshOnlineState().catch(() => {});
      } else if (giftMode === 'fish') {
        if (!selectedFishUid) throw new Error('Göndereceğin balığı seç.');
        const fishUidToRemove = selectedFishUid;
        const targetName = giftTarget.displayName;
        const res = await sendFishGiftToPlayer(actorUid, giftTarget.uid, fishUidToRemove);
        onLocalTransferApplied({ kind: 'fish', fishUid: fishUidToRemove });
        setSelectedFishUid('');
        setGiftTarget(null);
        setBusy(false);
        onSentConfirm('Gönderildi!', `${targetName} oyuncusuna ${res.giftedSpeciesName} hediye edildi.`);
        void onRefreshOnlineState().catch(() => {});
      } else {
        if (!selectedFoodId) throw new Error('Göndereceğin yemi seç.');
        const qty = Math.max(1, Math.floor(Number(foodQty) || 1));
        const foodName = getFoodById(selectedFoodId).name;
        const targetName = giftTarget.displayName;
        const foodIdToSend = selectedFoodId;
        await sendFoodGiftToPlayer(actorUid, giftTarget.uid, foodIdToSend, qty);
        onLocalTransferApplied({ kind: 'food', foodId: foodIdToSend, qty });
        setFoodQty('1');
        setGiftTarget(null);
        setBusy(false);
        onSentConfirm('Gönderildi!', `${targetName} oyuncusuna ${foodName} x${qty} gönderildi.`);
        void onRefreshOnlineState().catch(() => {});
      }
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
      setBusy(false);
    }
  };

  const handleAcceptRequest = async (req: FriendRequestDoc) => {
    setReqBusyId(req.id);
    setErrorMsg('');
    try {
      const actorUid = uid || (await onEnsurePlayerReady());
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı.');
      const res = await acceptFriendRequest(actorUid, req.id);
      setIncomingReqs((prev) => prev.filter((r) => r.id !== req.id));
      if (res.alreadyResolved) {
        onToast(`${req.fromName} isteği temizlendi.`);
      } else {
        onSentConfirm('Arkadaş Oldunuz!', `${res.friendName} artık arkadaş listende.`);
      }
      onFriendRequestsChanged?.();
      void onRefreshOnlineState()
        .then(() => fetchFriendsAndRequests())
        .catch(() => {});
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      if (/bulunamadı|beklemede değil|sonuçlanmış|zaten|onayla/i.test(msg)) {
        setIncomingReqs((prev) => prev.filter((r) => r.id !== req.id));
        onFriendRequestsChanged?.();
        onToast('Bu istek zaten onaylanmış veya kaldırılmış.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setReqBusyId(null);
    }
  };

  const handleRejectOrCancel = async (req: FriendRequestDoc, mode: 'reject' | 'cancel') => {
    setReqBusyId(req.id);
    setErrorMsg('');
    try {
      const actorUid = uid || (await onEnsurePlayerReady());
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı.');
      await rejectOrCancelFriendRequest(actorUid, req.id, mode);
      if (mode === 'reject') {
        setIncomingReqs((prev) => prev.filter((r) => r.id !== req.id));
        onToast(`${req.fromName} isteği reddedildi.`);
      } else {
        setOutgoingReqs((prev) => prev.filter((r) => r.id !== req.id));
        onToast('İstek iptal edildi.');
      }
      onFriendRequestsChanged?.();
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setReqBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!uid) return;
    const unread = inbox.filter((e) => !e.read);
    if (unread.length === 0) return;
    setInbox((prev) => prev.map((e) => ({ ...e, read: true })));
    onInboxUnreadChange?.(0);
    await Promise.all(unread.map((e) => markInboxEventRead(uid, e.id).catch(() => {})));
  };

  const ownedFoodEntries = Object.entries(save.foodInventory).filter(([, qty]) => qty > 0);
  const allMyFish = [...save.fish, ...(save.storedFish ?? [])];
  const unreadCount = inbox.filter((e) => !e.read).length;

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-start justify-center px-2.5 sm:px-4 overflow-y-auto overscroll-contain touch-pan-y tg-modal-safe"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.9)' }}
      role="dialog"
      aria-modal="true"
      aria-label={L('Arkadaşlar ve Hediye', 'Dostlar və Hədiyyə', 'Friends & Gifts')}
    >
      <div className="my-auto w-full max-w-3xl max-h-[90dvh] rounded-2xl border border-sky-300/25 bg-[#072034] flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#051828]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="w-5 h-5 text-sky-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base sm:text-lg text-white leading-tight truncate">
                {L('Arkadaşlar & Hediye', 'Dostlar & Hədiyyə', 'Friends & Gifts')}
              </h2>
              <p className="text-[11px] sm:text-xs text-sky-200/75 truncate">
                {L(
                  `Kapasite: ${friendUids.length}/${friendCapacity} · İstekler karşılıklı onayla eklenir`,
                  `Tutum: ${friendUids.length}/${friendCapacity} · İstəklər qarşılıqlı təsdiqlə əlavə olunur`,
                  `Capacity: ${friendUids.length}/${friendCapacity} · Requests need mutual approval`
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-sky-200 hover:bg-white/10 cursor-pointer shrink-0"
            aria-label={L('Kapat', 'Bağla', 'Close')}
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
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'friends' ? 'bg-sky-400 text-[#041824]' : 'text-sky-200 hover:bg-white/10'
            }`}
          >
            {L('Arkadaşlar', 'Dostlar', 'Friends')} ({friendUids.length}/{friendCapacity})
            {incomingReqs.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-none">
                {incomingReqs.length}
              </span>
            )}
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
            {L('Ara & Ekle', 'Axtar & Əlavə Et', 'Search & Add')}
          </button>
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
              tab === 'profile' ? 'bg-sky-400 text-[#041824]' : 'text-sky-200 hover:bg-white/10'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            {L('Profilim', 'Profilim', 'Profile')}
          </button>
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'inbox' ? 'bg-sky-400 text-[#041824]' : 'text-sky-200 hover:bg-white/10'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            {L('Bildirimler', 'Bildirişlər', 'Inbox')}
            {unreadCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" aria-label="unread" />
            )}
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
                    {m === 'money' ? L('Para', 'Pul', 'Cash') : m === 'fish' ? L('Balık', 'Balıq', 'Fish') : L('Yem', 'Yem', 'Food')}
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
                onClick={() => void handleSendTransfer()}
                className="w-full py-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-[#041824] font-bold text-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                {busy ? L('Gönderiliyor...', 'Göndərilir...', 'Sending...') : L('Hediye / Para Gönder', 'Hədiyyə / Pul Göndər', 'Send Gift / Cash')}
              </button>
            </div>
          )}

          {/* FRIENDS TAB */}
          {tab === 'friends' && (
            <div className="space-y-3">
              {/* Incoming Friend Requests */}
              {incomingReqs.length > 0 && (
                <div className="rounded-xl border border-rose-400/45 bg-[#1e1222] p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 font-display font-bold text-sm text-rose-200">
                    <UserPlus className="w-4 h-4 text-rose-300" />
                    Gelen Arkadaşlık İstekleri ({incomingReqs.length})
                  </div>
                  <div className="space-y-2">
                    {incomingReqs.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#092438] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-white truncate">{req.fromName}</div>
                          <div className="text-[11px] text-sky-200/70 truncate">
                            {req.fromUsername ? `@${req.fromUsername}` : 'Oyuncu'} · Arkadaş olmak istiyor
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={reqBusyId === req.id}
                            onClick={() => void handleAcceptRequest(req)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-[#041824] text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {L('Kabul Et', 'Qəbul Et', 'Accept')}
                          </button>
                          <button
                            type="button"
                            disabled={reqBusyId === req.id}
                            onClick={() => void handleRejectOrCancel(req, 'reject')}
                            className="px-2.5 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/35 border border-red-400/40 text-red-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" />
                            {L('Reddet', 'Rədd Et', 'Reject')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Expandable Friends Slot Card (10 base, +10 per buy, price doubles: 10k -> 20k -> 40k...) */}
              <div className="rounded-xl border border-emerald-400/35 bg-[#051828] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-white">
                    Arkadaş Yeri:{' '}
                    <span className="font-mono-num text-emerald-300">
                      {friendUids.length} / {friendCapacity}
                    </span>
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
                  <p className="text-sm text-sky-200/75">Henüz arkadaşın yok.</p>
                  <button
                    type="button"
                    onClick={() => setTab('search')}
                    className="px-4 py-2 rounded-lg bg-sky-400 text-[#041824] font-bold text-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Oyuncu Ara & İstek Gönder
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
                        <div className="font-display font-bold text-sm text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{p.displayName}</span>
                          {p.hideTelegram && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-700/80 border border-slate-400/35 text-[9px] font-semibold text-slate-200 shrink-0">
                              {L('Gizli', 'Gizli', 'Hidden')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-sky-200/70 truncate font-mono-num">
                          <span className={isPlayerOnline(p.uid) ? 'text-emerald-300' : 'text-slate-400'}>
                            {isPlayerOnline(p.uid) ? L('● Çevrimiçi', '● Onlayn', '● Online') : L('● Çevrimdışı', '● Oflayn', '● Offline')}
                          </span>{' '}
                          ·{' '}
                          {p.hideTelegram
                            ? `${p.fishCount} ${L('balık', 'balıq', 'fish')} · ${formatCoins(p.netWorth)}`
                            : `${p.telegramUsername ? `@${p.telegramUsername}` : p.telegramId ? `TG: ${p.telegramId}` : L('Oyuncu', 'Oyunçu', 'Player')} · ${p.fishCount} ${L('balık', 'balıq', 'fish')} · ${formatCoins(p.netWorth)}`}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onVisitPlayer(p.uid)}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {L('Akvaryum', 'Akvarium', 'Tank')}
                        </button>
                        {onAttackPlayer && (
                          <button
                            type="button"
                            onClick={() => onAttackPlayer({ uid: p.uid, displayName: p.displayName })}
                            className="px-2.5 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-red-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Swords className="w-3.5 h-3.5" />
                            {L('Saldır', 'Hücum et', 'Attack')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setGiftTarget(p);
                            setGiftMode('money');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          {L('Gönder', 'Göndər', 'Send')}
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

              {/* Outgoing Pending Friend Requests */}
              {outgoingReqs.length > 0 && (
                <div className="rounded-xl border border-amber-300/25 bg-[#051828] p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                    <Clock className="w-3.5 h-3.5" />
                    Onay Bekleyen İsteklerin ({outgoingReqs.length})
                  </div>
                  {outgoingReqs.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#092438] border border-white/10 px-3 py-2 text-xs"
                    >
                      <span className="text-white font-semibold truncate">
                        {req.toName} {req.toUsername ? `(@${req.toUsername})` : ''}
                      </span>
                      <button
                        type="button"
                        disabled={reqBusyId === req.id}
                        onClick={() => void handleRejectOrCancel(req, 'cancel')}
                        className="px-2.5 py-1 rounded bg-white/10 hover:bg-red-500/25 text-sky-200 hover:text-red-200 text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        İptal
                      </button>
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
                    placeholder={L('Telegram ID veya @username ara...', 'Telegram ID və ya @username axtar...', 'Search Telegram ID or @username...')}
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#092438] border border-white/15 text-xs text-white placeholder-sky-200/40 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-lg bg-sky-400 text-[#041824] text-xs font-bold cursor-pointer shrink-0"
                >
                  {L('Ara', 'Axtar', 'Search')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTogglePrivacy()}
                  title={
                    hideTg
                      ? L('Gizli — göstermek için dokun', 'Gizlidir — göstərmək üçün toxun', 'Hidden — tap to show')
                      : L('ID ve @username gizle', 'ID və @username gizlət', 'Hide ID & @username')
                  }
                  aria-label={L('Telegram gizle/göster', 'Telegram gizlət/göstər', 'Toggle Telegram privacy')}
                  className={`px-3 py-2.5 rounded-lg border text-xs font-bold cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                    hideTg
                      ? 'bg-slate-700/80 border-slate-400/50 text-slate-100'
                      : 'bg-[#092438] border-sky-300/35 text-sky-200 hover:bg-white/10'
                  }`}
                >
                  {hideTg ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                    const isPending = pendingSentFriendUids.has(p.uid);
                    return (
                      <div
                        key={p.uid}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#092438] px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-white truncate flex items-center gap-1.5">
                            <span className="truncate">
                              {p.displayName} {isMe ? L('(Sen)', '(Sən)', '(You)') : ''}
                            </span>
                            {p.hideTelegram && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-700/80 border border-slate-400/35 text-[9px] font-semibold text-slate-200 shrink-0">
                                {L('Gizli', 'Gizli', 'Hidden')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-sky-200/70 truncate font-mono-num">
                            <span className={isPlayerOnline(p.uid) ? 'text-emerald-300' : 'text-slate-400'}>
                              {isPlayerOnline(p.uid) ? L('● Çevrimiçi', '● Onlayn', '● Online') : L('● Çevrimdışı', '● Oflayn', '● Offline')}
                            </span>{' '}
                            ·{' '}
                            {p.hideTelegram
                              ? formatCoins(p.netWorth)
                              : `${p.telegramUsername ? `@${p.telegramUsername}` : L('Username yok', 'Username yoxdur', 'No username')} · TG: ${p.telegramId || '—'} · ${formatCoins(p.netWorth)}`}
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
                            ) : isPending ? (
                              <span className="px-2.5 py-1.5 rounded-lg bg-amber-400/15 border border-amber-300/40 text-amber-200 text-xs font-semibold inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                İstek Gitti
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  const ok = await onSendFriendRequest({
                                    uid: p.uid,
                                    displayName: p.displayName,
                                    telegramUsername: p.hideTelegram ? '' : p.telegramUsername,
                                  });
                                  setBusy(false);
                                  if (ok) void fetchFriendsAndRequests();
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-400/20 hover:bg-emerald-400/35 border border-emerald-400/40 text-emerald-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                İstek Gönder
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
                            {onAttackPlayer && (
                              <button
                                type="button"
                                onClick={() => onAttackPlayer({ uid: p.uid, displayName: p.displayName })}
                                className="px-2.5 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-red-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <Swords className="w-3.5 h-3.5" />
                                Saldır
                              </button>
                            )}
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

          {/* PROFILE TAB (Read-only Telegram identity + Hide/Show toggle ONLY) */}
          {tab === 'profile' && (
            <div className="max-w-md space-y-3">
              <div className="rounded-xl border border-sky-300/25 bg-[#051828] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-sky-200/85">
                <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  {L(
                    'Telegram isim, ID ve kullanıcı adı sabittir; silinemez veya değiştirilemez. İstersen aşağıdan sadece gizleyebilirsin.',
                    'Telegram ad, ID və istifadəçi adı sabitdir; silinə və ya dəyişdirilə bilməz. İstəsən aşağıdan yalnız gizlədə bilərsən.',
                    'Telegram name, ID, and username are locked and cannot be edited or deleted. You can only hide them below.'
                  )}
                </span>
              </div>
              <div>
                <div className="text-xs text-sky-200/75 mb-1">{L('Görünür İsim', 'Görünən Ad', 'Display Name')}</div>
                <div className="w-full px-3 py-2.5 rounded-lg bg-[#092438]/75 border border-white/10 text-sm text-white font-semibold flex items-center justify-between gap-2">
                  <span className="truncate">{myDisplayName}</span>
                  <Lock className="w-3.5 h-3.5 text-sky-200/50 shrink-0" />
                </div>
              </div>
              <div>
                <div className="text-xs text-sky-200/75 mb-1">Telegram ID</div>
                <div className="w-full px-3 py-2.5 rounded-lg bg-[#092438]/75 border border-white/10 text-sm text-white font-mono-num flex items-center justify-between gap-2">
                  <span className="truncate">{myTgId || '—'}</span>
                  <Lock className="w-3.5 h-3.5 text-sky-200/50 shrink-0" />
                </div>
              </div>
              <div>
                <div className="text-xs text-sky-200/75 mb-1">Telegram @username</div>
                <div className="w-full px-3 py-2.5 rounded-lg bg-[#092438]/75 border border-white/10 text-sm text-white flex items-center justify-between gap-2">
                  <span className="truncate">{myTgUsername ? `@${myTgUsername}` : '—'}</span>
                  <Lock className="w-3.5 h-3.5 text-sky-200/50 shrink-0" />
                </div>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTogglePrivacy()}
                  className={`w-full py-2.5 px-4 rounded-lg font-bold text-xs cursor-pointer inline-flex items-center justify-center gap-2 border transition-colors ${
                    hideTg
                      ? 'bg-slate-700/85 hover:bg-slate-600/85 border-slate-400/50 text-white'
                      : 'bg-sky-500/20 hover:bg-sky-500/35 border-sky-400/50 text-sky-100'
                  }`}
                >
                  {hideTg ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  {hideTg
                    ? L('Gizli (Tekrar Göster)', 'Gizlidir (Yenidən Göstər)', 'Hidden (Show Again)')
                    : L('ID & @username Gizle', 'ID və @username Gizlət', 'Hide ID & @username')}
                </button>
              </div>
            </div>
          )}

          {/* INBOX TAB */}
          {tab === 'inbox' && (
            <div className="space-y-2">
              {unreadCount > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-semibold text-rose-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    {L('Tümünü Okundu Yap', 'Hamısını Oxundu Et', 'Mark All Read')}
                  </button>
                </div>
              )}
              {loading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-sky-200 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {L('Bildirimler yükleniyor...', 'Bildirişlər yüklənir...', 'Loading notifications...')}
                </div>
              ) : inbox.length === 0 ? (
                <p className="text-sm text-sky-200/70 text-center py-8">
                  {L('Gelen kutun boş.', 'Bildiriş qutun boşdur.', 'No notifications yet.')}
                </p>
              ) : (
                inbox.map((evt) => {
                  const markRowRead = async () => {
                    if (evt.read || !uid) return;
                    const next = inbox.map((x) => (x.id === evt.id ? { ...x, read: true } : x));
                    setInbox(next);
                    onInboxUnreadChange?.(next.filter((x) => !x.read).length);
                    await markInboxEventRead(uid, evt.id).catch(() => {});
                  };
                  return (
                    <div
                      key={evt.id}
                      onClick={() => void markRowRead()}
                      role={!evt.read ? 'button' : undefined}
                      tabIndex={!evt.read ? 0 : undefined}
                      onKeyDown={(e) => {
                        if (!evt.read && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          void markRowRead();
                        }
                      }}
                      className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                        evt.read
                          ? 'bg-[#092438]/70 border-white/10'
                          : 'bg-rose-500/14 border-rose-400/55 hover:bg-rose-500/20 cursor-pointer'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sm text-white truncate flex items-center gap-2">
                          {!evt.read && (
                            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{evt.title}</span>
                        </div>
                        <div className={`text-xs ${evt.read ? 'text-sky-200/75' : 'text-rose-100/90'}`}>
                          {evt.detail}
                        </div>
                      </div>
                      {evt.type === 'friend_request' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void markRowRead();
                            setTab('friends');
                          }}
                          className="px-2.5 py-1 rounded bg-rose-500/30 hover:bg-rose-500/45 border border-rose-400/50 text-[11px] font-bold text-rose-50 cursor-pointer shrink-0"
                        >
                          {L('İsteklere Git', 'İstəklərə Keç', 'View Requests')}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
