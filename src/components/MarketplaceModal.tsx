import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  Clock,
  Eye,
  Handshake,
  Loader2,
  RefreshCw,
  Search,
  ShoppingBag,
  Tag,
  X,
} from 'lucide-react';
import { RARITIES, formatCoins, getSpeciesById } from '../game/catalog';
import { LangCode } from '../game/i18n';
import { MarketListingDoc, MarketOfferDoc } from '../game/onlineTypes';
import { getFishSellValue, isMarketOnlyFish } from '../game/rules';
import { GameSaveData, OwnedFish, RarityId } from '../game/types';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  MARKET_LISTING_TTL_MS,
  acceptMarketOffer,
  buyMarketListingNow,
  cancelMarketListing,
  createMarketListing,
  createMarketOffer,
  getCachedIncomingOffers,
  getCachedMyMarketListings,
  getCachedOpenMarketListings,
  getCachedOutgoingOffers,
  loadIncomingOffers,
  loadMyMarketListings,
  loadMyOutgoingOffers,
  loadOpenMarketListings,
  rejectOrCancelMarketOffer,
  subscribeOpenMarketListings,
} from '../lib/onlineService';
import { FishPreviewIcon } from './FishPreviewIcon';

interface MarketplaceModalProps {
  uid: string | null;
  save: GameSaveData;
  lang?: LangCode;
  onEnsurePlayerReady: () => Promise<string | null>;
  onRefreshOnlineState: () => Promise<void>;
  onVisitPlayer: (targetUid: string) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

type MarketTab = 'browse' | 'sell' | 'my_listings' | 'offers';
type RarityFilter = 'all' | RarityId;
type SortMode = 'newest' | 'price_asc' | 'price_desc';

const RARITY_FILTERS: Array<{ id: RarityFilter; tr: string; az: string; en: string }> = [
  { id: 'all', tr: 'Tümü', az: 'Hamısı', en: 'All' },
  { id: 'gold', tr: 'Sarı', az: 'Sarı', en: 'Gold' },
  { id: 'legendary', tr: 'Kırmızı', az: 'Qırmızı', en: 'Red' },
  { id: 'epic', tr: 'Mor', az: 'Bənövşəyi', en: 'Purple' },
  { id: 'rare', tr: 'Nadir', az: 'Nadir', en: 'Rare' },
  { id: 'common', tr: 'Sıradan', az: 'Adi', en: 'Common' },
];

export function MarketplaceModal({
  uid,
  save,
  lang = 'tr',
  onEnsurePlayerReady,
  onRefreshOnlineState,
  onVisitPlayer,
  onToast,
  onClose,
}: MarketplaceModalProps) {
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);
  const formatRemaining = (createdAtMs: number) => {
    const leftMs = Math.max(0, MARKET_LISTING_TTL_MS - (Date.now() - createdAtMs));
    const totalHours = Math.floor(leftMs / 3_600_000);
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    const mins = Math.max(1, Math.floor((leftMs % 3_600_000) / 60_000));
    if (leftMs <= 0) return L('Süresi doldu', 'Müddəti bitib', 'Expired');
    if (days >= 1) {
      return lang === 'en' ? `${days}d ${hours}h left` : `${days}g ${hours}s`;
    }
    if (hours >= 1) {
      return lang === 'en' ? `${hours}h ${mins}m left` : `${hours}s ${mins}d`;
    }
    return lang === 'en' ? `${mins}m left` : `${mins}d`;
  };
  const [tab, setTab] = useState<MarketTab>('browse');
  const [loading, setLoading] = useState(() => !getCachedOpenMarketListings());
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [listings, setListings] = useState<MarketListingDoc[]>(() => getCachedOpenMarketListings() ?? []);
  const [myListings, setMyListings] = useState<MarketListingDoc[]>(() =>
    uid ? (getCachedMyMarketListings(uid) ?? []) : []
  );
  const [incomingOffers, setIncomingOffers] = useState<MarketOfferDoc[]>(() =>
    uid ? (getCachedIncomingOffers(uid) ?? []) : []
  );
  const [outgoingOffers, setOutgoingOffers] = useState<MarketOfferDoc[]>(() =>
    uid ? (getCachedOutgoingOffers(uid) ?? []) : []
  );

  // Filters
  const [search, setSearch] = useState('');
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>('all');
  const [caseOnlyFilter, setCaseOnlyFilter] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [maxPrice, setMaxPrice] = useState('');

  // Offer composer
  const [offeringListingId, setOfferingListingId] = useState<string | null>(null);
  const [offerAmount, setOfferAmount] = useState('');
  const [offerMessage, setOfferMessage] = useState('');

  // Listing composer
  const [selectedFishUid, setSelectedFishUid] = useState<string | null>(null);
  const [askPriceInput, setAskPriceInput] = useState('');

  const loadPersonal = async (targetUid?: string | null) => {
    const actor = targetUid ?? uid;
    if (!actor) {
      setMyListings([]);
      setIncomingOffers([]);
      setOutgoingOffers([]);
      return;
    }
    const [mine, inc, out] = await Promise.all([
      loadMyMarketListings(actor).catch(() => []),
      loadIncomingOffers(actor).catch(() => []),
      loadMyOutgoingOffers(actor).catch(() => []),
    ]);
    setMyListings(mine);
    setIncomingOffers(inc);
    setOutgoingOffers(out);
  };

  const loadAll = async () => {
    const hasCache = listings.length > 0 || Boolean(getCachedOpenMarketListings());
    if (!hasCache) setLoading(true);
    setRefreshing(true);
    setErrorMsg('');
    try {
      await Promise.all([
        loadOpenMarketListings().then((open) => {
          setListings(open);
          setLoading(false);
        }),
        loadPersonal(uid),
      ]);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err, 'Pazar yüklenemedi.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Real-time open market listener while modal is open (renders cached listings on frame 1!)
  useEffect(() => {
    const unsub = subscribeOpenMarketListings((open) => {
      setListings(open);
      setLoading(false);
    });
    setRefreshing(true);
    void loadPersonal(uid).finally(() => setRefreshing(false));
    return () => unsub();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const filteredListings = useMemo(() => {
    const q = search.trim().toLowerCase();
    const maxP = Number(maxPrice);
    const list = listings.filter((item) => {
      if (rarityFilter !== 'all' && item.rarity !== rarityFilter) return false;
      if (caseOnlyFilter && !item.fromCase) return false;
      if (Number.isFinite(maxP) && maxP > 0 && item.askPrice > maxP) return false;
      if (q) {
        const hay = `${item.speciesName} ${item.sellerName} ${item.sellerUsername} ${item.sellerTelegramId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sortMode === 'price_asc') return [...list].sort((a, b) => a.askPrice - b.askPrice);
    if (sortMode === 'price_desc') return [...list].sort((a, b) => b.askPrice - a.askPrice);
    return [...list].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [listings, search, rarityFilter, caseOnlyFilter, maxPrice, sortMode]);

  const allOwnedFish = useMemo(() => {
    const combined: Array<{ fish: OwnedFish; location: 'tank' | 'storage' }> = [
      ...save.fish.map((fish) => ({ fish, location: 'tank' as const })),
      ...(save.storedFish ?? []).map((fish) => ({ fish, location: 'storage' as const })),
    ];
    return combined.sort((a, b) => {
      const am = isMarketOnlyFish(a.fish) ? 0 : 1;
      const bm = isMarketOnlyFish(b.fish) ? 0 : 1;
      if (am !== bm) return am - bm;
      return getFishSellValue(b.fish) - getFishSellValue(a.fish);
    });
  }, [save.fish, save.storedFish]);

  const pendingIncomingCount = incomingOffers.filter((o) => o.status === 'pending').length;

  const resolveActorUid = async (): Promise<string | null> => {
    if (uid) return uid;
    return await onEnsurePlayerReady();
  };

  const handleCreateListing = async (fishUid: string) => {
    const price = Number(askPriceInput);
    if (!Number.isFinite(price) || price < 1) {
      setErrorMsg('Lütfen geçerli bir satış fiyatı gir.');
      return;
    }
    setBusyId(fishUid);
    setErrorMsg('');
    try {
      const actorUid = await resolveActorUid();
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');
      await createMarketListing(actorUid, fishUid, price);
      setSelectedFishUid(null);
      setAskPriceInput('');
      setBusyId(null);
      onToast('Balık pazara eklendi!');
      setTab('my_listings');
      void onRefreshOnlineState().catch(() => {});
      void loadPersonal(actorUid);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
      setBusyId(null);
    }
  };

  const handleBuyNow = async (listing: MarketListingDoc) => {
    setBusyId(listing.id);
    setErrorMsg('');
    try {
      const actorUid = await resolveActorUid();
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');
      const res = await buyMarketListingNow(actorUid, listing.id);
      setListings((prev) => prev.filter((item) => item.id !== listing.id));
      setBusyId(null);
      onToast(`${res.speciesName} satın alındı (-${formatCoins(res.paid)})!`);
      void onRefreshOnlineState().catch(() => {});
      void loadPersonal(actorUid);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
      setBusyId(null);
    }
  };

  const handleSendOffer = async (listing: MarketListingDoc) => {
    const amt = Number(offerAmount);
    if (!Number.isFinite(amt) || amt < 1) {
      setErrorMsg('Lütfen geçerli bir teklif tutarı gir.');
      return;
    }
    setBusyId(listing.id);
    setErrorMsg('');
    try {
      const actorUid = await resolveActorUid();
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');
      await createMarketOffer(actorUid, listing.id, amt, offerMessage);
      setOfferingListingId(null);
      setOfferAmount('');
      setOfferMessage('');
      setBusyId(null);
      onToast(`Teklif gönderildi (${formatCoins(amt)} emanette).`);
      setTab('offers');
      void onRefreshOnlineState().catch(() => {});
      void loadPersonal(actorUid);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
      setBusyId(null);
    }
  };

  const handleCancelListing = async (listingId: string) => {
    setBusyId(listingId);
    setErrorMsg('');
    try {
      const actorUid = await resolveActorUid();
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');
      await cancelMarketListing(actorUid, listingId);
      setListings((prev) => prev.filter((item) => item.id !== listingId));
      setMyListings((prev) =>
        prev.map((item) => (item.id === listingId ? { ...item, status: 'cancelled' } : item))
      );
      setBusyId(null);
      onToast('İlan iptal edildi, balık iade edildi.');
      void onRefreshOnlineState().catch(() => {});
      void loadPersonal(actorUid);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
      setBusyId(null);
    }
  };

  const handleAcceptOffer = async (offerId: string) => {
    setBusyId(offerId);
    setErrorMsg('');
    try {
      const actorUid = await resolveActorUid();
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');
      await acceptMarketOffer(actorUid, offerId);
      setIncomingOffers((prev) =>
        prev.map((o) => (o.id === offerId ? { ...o, status: 'accepted' } : o))
      );
      setBusyId(null);
      onToast('Teklif kabul edildi! Para hesabında, balık alıcıda.');
      void onRefreshOnlineState().catch(() => {});
      void loadPersonal(actorUid);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
      setBusyId(null);
    }
  };

  const handleOfferAction = async (offerId: string, mode: 'reject' | 'cancel' | 'refund') => {
    setBusyId(offerId);
    setErrorMsg('');
    try {
      const actorUid = await resolveActorUid();
      if (!actorUid) throw new Error('Sunucuya bağlanılamadı. Tekrar dene.');
      await rejectOrCancelMarketOffer(actorUid, offerId, mode);
      const nextStatus = mode === 'reject' ? 'rejected' : mode === 'refund' ? 'refunded' : 'cancelled';
      if (mode === 'reject') {
        setIncomingOffers((prev) => prev.map((o) => (o.id === offerId ? { ...o, status: nextStatus } : o)));
      } else {
        setOutgoingOffers((prev) => prev.map((o) => (o.id === offerId ? { ...o, status: nextStatus } : o)));
      }
      setBusyId(null);
      onToast(
        mode === 'reject'
          ? 'Teklif reddedildi, tutar alıcıya iade edildi.'
          : 'Emanetteki tutarın hesabına iade edildi.'
      );
      void onRefreshOnlineState().catch(() => {});
      void loadPersonal(actorUid);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
      setBusyId(null);
    }
  };

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center px-2 sm:px-4 tg-modal-safe"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.9)' }}
      role="dialog"
      aria-modal="true"
      aria-label={L('Online Pazar', 'Onlayn Bazar', 'Online Market')}
    >
      <div className="w-full max-w-5xl max-h-[92dvh] rounded-2xl border border-sky-300/25 bg-[#072034] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#051828]">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingBag className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base sm:text-lg text-white leading-tight truncate">
                {L('Online Pazar', 'Onlayn Bazar', 'Online Market')}
              </h2>
              <p className="text-[11px] sm:text-xs text-sky-200/75 truncate">
                {L('Bakiye', 'Balans', 'Balance')}: <span className="font-mono-num text-amber-300 font-bold">{formatCoins(save.balance)}</span> · {L('İlanlar 7 gün sonra silinir', 'Elanlar 7 gün sonra silinir', 'Listings expire after 7 days')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={refreshing}
              className="p-2 rounded-lg text-sky-200 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label={L('Yenile', 'Yenilə', 'Refresh')}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-sky-200 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label={L('Kapat', 'Bağla', 'Close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="shrink-0 flex items-center gap-1.5 px-3 sm:px-4 py-2 border-b border-white/10 bg-[#061b2c] overflow-x-auto">
          {[
            { id: 'browse', label: `${L('İlanlar', 'Elanlar', 'Listings')} (${listings.length})` },
            { id: 'sell', label: L('Balık Sat', 'Balıq Sat', 'Sell Fish') },
            { id: 'my_listings', label: `${L('İlanlarım', 'Elanlarım', 'My Listings')} (${myListings.filter((l) => l.status === 'open').length})` },
            {
              id: 'offers',
              label:
                pendingIncomingCount > 0
                  ? `${L('Teklifler', 'Təkliflər', 'Offers')} (${pendingIncomingCount} ${L('yeni', 'yeni', 'new')})`
                  : L('Teklifler', 'Təkliflər', 'Offers'),
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id as MarketTab);
                setErrorMsg('');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === t.id ? 'bg-sky-400 text-[#041824]' : 'text-sky-200 hover:bg-white/10'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="shrink-0 mx-3 sm:mx-4 mt-2.5 px-3.5 py-2 rounded-lg bg-red-950/75 border border-red-400/40 text-xs text-red-200 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="shrink-0 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-3 sm:p-4">
          {loading && tab === 'browse' && listings.length === 0 && (
            <div className="py-10 flex items-center justify-center gap-2 text-sky-200 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Yükleniyor...
            </div>
          )}

          {/* BROWSE TAB */}
          {!(loading && listings.length === 0) && tab === 'browse' && (
            <div className="space-y-3.5">
              {/* Filters */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 bg-[#051828] border border-white/10 rounded-xl p-3">
                <div className="md:col-span-5 relative">
                  <Search className="w-4 h-4 text-sky-300/60 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Balık adı veya @satıcı ara..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#092438] border border-white/10 text-xs text-white placeholder-sky-200/40 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div className="md:col-span-3">
                  <input
                    type="number"
                    min={1}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="Maks fiyat ($)"
                    className="w-full px-3 py-2 rounded-lg bg-[#092438] border border-white/10 text-xs text-white placeholder-sky-200/40 focus:outline-none focus:border-sky-400 font-mono-num"
                  />
                </div>
                <div className="md:col-span-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSortMode((m) => (m === 'newest' ? 'price_asc' : m === 'price_asc' ? 'price_desc' : 'newest'))
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#092438] border border-white/10 text-xs text-sky-100 hover:border-sky-400 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowDownUp className="w-3.5 h-3.5" />
                    {sortMode === 'newest'
                      ? L('En Yeni', 'Ən Yeni', 'Newest')
                      : sortMode === 'price_asc'
                      ? L('En Ucuz', 'Ən Ucuz', 'Cheapest')
                      : L('En Pahalı', 'Ən Bahalı', 'Highest')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCaseOnlyFilter((v) => !v)}
                    className={`px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      caseOnlyFilter
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-[#092438] border-white/10 text-sky-200'
                    }`}
                  >
                    {L('Kasa Özel', 'Qutu Xüsusi', 'Case Only')}
                  </button>
                </div>
                <div className="md:col-span-12 flex flex-wrap items-center gap-1.5 pt-1">
                  {RARITY_FILTERS.map((rf) => (
                    <button
                      key={rf.id}
                      type="button"
                      onClick={() => setRarityFilter(rf.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        rarityFilter === rf.id ? 'bg-white text-[#041824]' : 'bg-[#092438] text-sky-200 hover:bg-white/10'
                      }`}
                    >
                      {L(rf.tr, rf.az, rf.en)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Listing Cards */}
              {filteredListings.length === 0 ? (
                <div className="py-12 text-center text-sky-200/70 text-sm">
                  Filtreye uygun aktif ilan bulunamadı.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredListings.map((item) => {
                    const sp = getSpeciesById(item.speciesId);
                    const rar = RARITIES[item.rarity];
                    const isMine = Boolean(uid && item.sellerUid === uid);
                    const isOffering = offeringListingId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border bg-[#092438] p-3.5 flex flex-col gap-2.5"
                        style={{ borderColor: rar.borderTint }}
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-20 h-14 rounded-lg bg-[#051828] flex items-center justify-center shrink-0">
                            <FishPreviewIcon species={sp} className="w-16 h-12" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold" style={{ color: rar.color }}>
                              {rar.label} {item.fromCase ? '· Kasa' : ''}
                            </div>
                            <div className="font-display font-bold text-sm text-white truncate">
                              {item.speciesName}
                            </div>
                            <button
                              type="button"
                              onClick={() => onVisitPlayer(item.sellerUid)}
                              className="text-[11px] text-sky-300 hover:underline inline-flex items-center gap-1 cursor-pointer truncate max-w-full"
                            >
                              <Eye className="w-3 h-3 shrink-0" />
                              {item.sellerUsername ? `@${item.sellerUsername}` : item.sellerName}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs font-mono-num border-t border-white/10 pt-2">
                          <span className="inline-flex items-center gap-1 text-[11px] text-sky-200/70">
                            <Clock className="w-3 h-3 shrink-0" />
                            {formatRemaining(item.createdAtMs)}
                          </span>
                          <span className="text-amber-300 font-bold text-sm">{formatCoins(item.askPrice)}</span>
                        </div>

                        {isMine ? (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleCancelListing(item.id)}
                            className="w-full py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            {L('İlanı İptal Et', 'Elanı Ləğv Et', 'Cancel Listing')}
                          </button>
                        ) : isOffering ? (
                          <div className="space-y-2 bg-[#051828] p-2.5 rounded-lg border border-white/10">
                            <input
                              type="number"
                              min={1}
                              value={offerAmount}
                              onChange={(e) => setOfferAmount(e.target.value)}
                              placeholder={L('Teklif ($)', 'Təklif ($)', 'Offer ($)')}
                              className="w-full px-2.5 py-1.5 rounded bg-[#092438] border border-white/15 text-xs text-white font-mono-num"
                            />
                            <input
                              type="text"
                              maxLength={120}
                              value={offerMessage}
                              onChange={(e) => setOfferMessage(e.target.value)}
                              placeholder={L('Kısa not (isteğe bağlı)', 'Qısa qeyd (istəyə bağlı)', 'Short note (optional)')}
                              className="w-full px-2.5 py-1.5 rounded bg-[#092438] border border-white/15 text-xs text-white"
                            />
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleSendOffer(item)}
                                className="flex-1 py-1.5 rounded bg-sky-400 text-[#041824] text-xs font-bold cursor-pointer"
                              >
                                {busyId === item.id ? L('Gönderiliyor...', 'Göndərilir...', 'Sending...') : L('Gönder', 'Göndər', 'Send')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setOfferingListingId(null)}
                                className="px-3 py-1.5 rounded bg-white/10 text-sky-200 text-xs cursor-pointer"
                              >
                                {L('Vazgeç', 'İmtina', 'Cancel')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busyId === item.id || save.balance < item.askPrice}
                              onClick={() => handleBuyNow(item)}
                              className="flex-1 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-700 disabled:text-slate-400 text-[#041824] text-xs font-bold cursor-pointer"
                            >
                              {L('Hemen Al', 'Dərhal Al', 'Buy Now')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOfferingListingId(item.id);
                                setOfferAmount(String(Math.max(1, Math.round(item.askPrice * 0.8))));
                              }}
                              className="px-3 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Handshake className="w-3.5 h-3.5" />
                              {L('Teklif', 'Təklif', 'Offer')}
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

          {/* SELL TAB */}
          {tab === 'sell' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {allOwnedFish.length === 0 ? (
                <div className="col-span-full py-12 text-center text-sky-200/70 text-sm">
                  Satabileceğin balık yok.
                </div>
              ) : (
                allOwnedFish.map(({ fish, location }) => {
                  const sp = getSpeciesById(fish.speciesId);
                  const rar = RARITIES[sp.rarity];
                  const refVal = getFishSellValue(fish);
                  const marketOnly = isMarketOnlyFish(fish);
                  const isSel = selectedFishUid === fish.uid;
                  return (
                    <div
                      key={fish.uid}
                      className="rounded-xl border bg-[#092438] p-3.5 flex flex-col gap-2.5"
                      style={{ borderColor: rar.borderTint }}
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-16 h-12 rounded-lg bg-[#051828] flex items-center justify-center shrink-0">
                          <FishPreviewIcon species={sp} className="w-14 h-10" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold" style={{ color: rar.color }}>
                            {rar.label} · {location === 'tank' ? 'Akvaryum' : 'Depo'}
                          </div>
                          <div className="font-display font-bold text-sm text-white truncate">{sp.name}</div>
                          <div className="text-[11px] text-sky-200/75 font-mono-num">
                            {marketOnly ? 'Fiyatı sen belirle · Sadece Pazar' : `Ref: ${formatCoins(refVal)}`}
                          </div>
                        </div>
                      </div>

                      {isSel ? (
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min={1}
                            value={askPriceInput}
                            onChange={(e) => setAskPriceInput(e.target.value)}
                            placeholder="Fiyat ($)"
                            className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#051828] border border-amber-400/50 text-xs text-white font-mono-num"
                          />
                          <button
                            type="button"
                            disabled={busyId === fish.uid}
                            onClick={() => handleCreateListing(fish.uid)}
                            className="px-3.5 py-2 rounded-lg bg-amber-400 text-[#041824] text-xs font-bold cursor-pointer shrink-0"
                          >
                            {busyId === fish.uid ? '...' : 'Koy'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFishUid(fish.uid);
                            setAskPriceInput(marketOnly ? '' : String(refVal));
                          }}
                          className="w-full py-2 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/40 text-amber-200 text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <Tag className="w-3.5 h-3.5" />
                          {L('Pazara Koy', 'Bazara Qoy', 'List for Sale')}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* MY LISTINGS TAB */}
          {tab === 'my_listings' && (
            <div className="space-y-2.5">
              {myListings.length === 0 ? (
                <div className="py-12 text-center text-sky-200/70 text-sm">Henüz ilanın yok.</div>
              ) : (
                myListings.map((item) => {
                  const rar = RARITIES[item.rarity];
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#092438] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-white">
                          {item.speciesName} <span className="text-xs font-normal" style={{ color: rar.color }}>· {rar.label}</span>
                        </div>
                        <div className="text-xs text-sky-200/70 font-mono-num flex flex-wrap items-center gap-2">
                          <span>
                            {L('Fiyat', 'Qiymət', 'Price')}: {formatCoins(item.askPrice)} · {L('Durum', 'Vəziyyət', 'Status')}:{' '}
                            {item.status === 'open' ? L('Aktif', 'Aktiv', 'Open') : item.status === 'sold' ? `${L('Satıldı', 'Satıldı', 'Sold')} (${formatCoins(item.soldPrice)})` : L('İptal', 'Ləğv', 'Cancelled')}
                          </span>
                          {item.status === 'open' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-200/85">
                              <Clock className="w-3 h-3 shrink-0" />
                              {formatRemaining(item.createdAtMs)}
                            </span>
                          )}
                        </div>
                      </div>
                      {item.status === 'open' && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleCancelListing(item.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          İptal Et
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* OFFERS TAB */}
          {tab === 'offers' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <h3 className="font-display font-bold text-sm text-white mb-2.5">Gelen Teklifler</h3>
                {incomingOffers.length === 0 ? (
                  <p className="text-xs text-sky-200/65">Henüz gelen teklif yok.</p>
                ) : (
                  <div className="space-y-2.5">
                    {incomingOffers.map((o) => (
                      <div key={o.id} className="rounded-xl border border-white/10 bg-[#092438] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-white truncate">{o.listingSpeciesName}</span>
                          <span className="font-mono-num text-amber-300 font-bold text-sm">{formatCoins(o.amount)}</span>
                        </div>
                        <div className="text-xs text-sky-200/75">
                          {o.buyerUsername ? `@${o.buyerUsername}` : o.buyerName} · Durum:{' '}
                          {o.status === 'pending' ? 'Bekliyor' : o.status === 'accepted' ? 'Kabul edildi' : 'Reddedildi/Kapandı'}
                        </div>
                        {o.message && <p className="text-xs text-sky-100/85 bg-[#051828] rounded px-2.5 py-1.5">{o.message}</p>}
                        {o.status === 'pending' && (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => handleAcceptOffer(o.id)}
                              className="flex-1 py-1.5 rounded-lg bg-emerald-400 text-[#041824] text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Kabul Et
                            </button>
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => handleOfferAction(o.id, 'reject')}
                              className="px-3.5 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-red-200 text-xs font-semibold cursor-pointer"
                            >
                              Reddet
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-display font-bold text-sm text-white mb-2.5">Verdiğim Teklifler</h3>
                {outgoingOffers.length === 0 ? (
                  <p className="text-xs text-sky-200/65">Henüz teklif vermedin.</p>
                ) : (
                  <div className="space-y-2.5">
                    {outgoingOffers.map((o) => (
                      <div key={o.id} className="rounded-xl border border-white/10 bg-[#092438] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-white truncate">{o.listingSpeciesName}</span>
                          <span className="font-mono-num text-amber-300 font-bold text-sm">{formatCoins(o.amount)}</span>
                        </div>
                        <div className="text-xs text-sky-200/75">
                          Durum: {o.status === 'pending' ? 'Emanette (Bekliyor)' : o.status === 'accepted' ? 'Kabul edildi!' : 'İade edildi'}
                        </div>
                        {o.status === 'pending' && (
                          <button
                            type="button"
                            disabled={busyId === o.id}
                            onClick={() => handleOfferAction(o.id, 'cancel')}
                            className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            İptal Et ve İade Al
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
