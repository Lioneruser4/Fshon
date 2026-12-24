import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Check,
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
import { MarketListingDoc, MarketOfferDoc } from '../game/onlineTypes';
import { getFishSellValue, isMarketOnlyFish } from '../game/rules';
import { GameSaveData, OwnedFish, RarityId } from '../game/types';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  acceptMarketOffer,
  buyMarketListingNow,
  cancelMarketListing,
  createMarketListing,
  createMarketOffer,
  loadIncomingOffers,
  loadMyMarketListings,
  loadMyOutgoingOffers,
  loadOpenMarketListings,
  rejectOrCancelMarketOffer,
} from '../lib/onlineService';
import { FishPreviewIcon } from './FishPreviewIcon';

interface MarketplaceModalProps {
  uid: string | null;
  save: GameSaveData;
  onRequireSignIn: () => void;
  onRefreshOnlineState: () => Promise<void>;
  onVisitPlayer: (targetUid: string) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

type MarketTab = 'browse' | 'sell' | 'my_listings' | 'offers';
type RarityFilter = 'all' | RarityId;
type SortMode = 'newest' | 'price_asc' | 'price_desc';

const RARITY_FILTERS: Array<{ id: RarityFilter; label: string }> = [
  { id: 'all', label: 'Tümü' },
  { id: 'gold', label: 'Sarı' },
  { id: 'legendary', label: 'Kırmızı' },
  { id: 'epic', label: 'Mor' },
  { id: 'rare', label: 'Nadir' },
  { id: 'common', label: 'Sıradan' },
];

export function MarketplaceModal({
  uid,
  save,
  onRequireSignIn,
  onRefreshOnlineState,
  onVisitPlayer,
  onToast,
  onClose,
}: MarketplaceModalProps) {
  const [tab, setTab] = useState<MarketTab>('browse');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [listings, setListings] = useState<MarketListingDoc[]>([]);
  const [myListings, setMyListings] = useState<MarketListingDoc[]>([]);
  const [incomingOffers, setIncomingOffers] = useState<MarketOfferDoc[]>([]);
  const [outgoingOffers, setOutgoingOffers] = useState<MarketOfferDoc[]>([]);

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

  const loadAll = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      if (!uid) {
        const open = await loadOpenMarketListings();
        setListings(open);
        setMyListings([]);
        setIncomingOffers([]);
        setOutgoingOffers([]);
        return;
      }
      const [open, mine, inc, out] = await Promise.all([
        loadOpenMarketListings(),
        loadMyMarketListings(uid),
        loadIncomingOffers(uid),
        loadMyOutgoingOffers(uid),
      ]);
      setListings(open);
      setMyListings(mine);
      setIncomingOffers(inc);
      setOutgoingOffers(out);
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err, 'Pazar yüklenemedi.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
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

  const handleCreateListing = async (fishUid: string) => {
    if (!uid) return onRequireSignIn();
    const price = Number(askPriceInput);
    if (!Number.isFinite(price) || price < 1) {
      setErrorMsg('Lütfen geçerli bir satış fiyatı gir.');
      return;
    }
    setBusyId(fishUid);
    setErrorMsg('');
    try {
      await createMarketListing(uid, fishUid, price);
      setSelectedFishUid(null);
      setAskPriceInput('');
      onToast('Balık pazara eklendi!');
      await onRefreshOnlineState();
      await loadAll();
      setTab('my_listings');
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleBuyNow = async (listing: MarketListingDoc) => {
    if (!uid) return onRequireSignIn();
    setBusyId(listing.id);
    setErrorMsg('');
    try {
      const res = await buyMarketListingNow(uid, listing.id);
      onToast(`${res.speciesName} satın alındı (-${formatCoins(res.paid)})!`);
      await onRefreshOnlineState();
      await loadAll();
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSendOffer = async (listing: MarketListingDoc) => {
    if (!uid) return onRequireSignIn();
    const amt = Number(offerAmount);
    if (!Number.isFinite(amt) || amt < 1) {
      setErrorMsg('Lütfen geçerli bir teklif tutarı gir.');
      return;
    }
    setBusyId(listing.id);
    setErrorMsg('');
    try {
      await createMarketOffer(uid, listing.id, amt, offerMessage);
      setOfferingListingId(null);
      setOfferAmount('');
      setOfferMessage('');
      onToast(`Teklif gönderildi (${formatCoins(amt)} emanette).`);
      await onRefreshOnlineState();
      await loadAll();
      setTab('offers');
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelListing = async (listingId: string) => {
    if (!uid) return;
    setBusyId(listingId);
    setErrorMsg('');
    try {
      await cancelMarketListing(uid, listingId);
      onToast('İlan iptal edildi, balık iade edildi.');
      await onRefreshOnlineState();
      await loadAll();
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptOffer = async (offerId: string) => {
    if (!uid) return;
    setBusyId(offerId);
    setErrorMsg('');
    try {
      await acceptMarketOffer(uid, offerId);
      onToast('Teklif kabul edildi! Para hesabında, balık alıcıda.');
      await onRefreshOnlineState();
      await loadAll();
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleOfferAction = async (offerId: string, mode: 'reject' | 'cancel' | 'refund') => {
    if (!uid) return;
    setBusyId(offerId);
    setErrorMsg('');
    try {
      await rejectOrCancelMarketOffer(uid, offerId, mode);
      onToast(
        mode === 'reject'
          ? 'Teklif reddedildi, tutar alıcıya iade edildi.'
          : 'Emanetteki tutarın hesabına iade edildi.'
      );
      await onRefreshOnlineState();
      await loadAll();
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
      style={{ backgroundColor: 'rgba(2, 12, 22, 0.9)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Online Pazar"
    >
      <div className="w-full max-w-5xl max-h-[92dvh] rounded-2xl border border-sky-300/25 bg-[#072034] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#051828]">
          <div className="flex items-center gap-3 min-w-0">
            <ShoppingBag className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-lg text-white leading-tight truncate">
                Online Pazar
              </h2>
              <p className="text-xs text-sky-200/75 truncate">
                Bakiye: <span className="font-mono-num text-amber-300 font-bold">{formatCoins(save.balance)}</span> · Mor, kırmızı ve sarı kasa balıkları burada satılır
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="p-2 rounded-lg text-sky-200 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Yenile"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-sky-200 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Kapat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Auth Gate only for write/personal tabs; browse works without Google login */}
        {!uid && tab !== 'browse' ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-4">
            <ShoppingBag className="w-12 h-12 text-amber-300/80" />
            <h3 className="font-display font-bold text-xl text-white">İşlem İçin Google Bağla (İsteğe Bağlı)</h3>
            <p className="text-sm text-sky-200/80 max-w-md">
              İlanları incelemek ücretsiz ve girişsizdir. Balık alıp satmak, teklif vermek ve akvaryumunu başka cihazlarda yedeklemek için Google hesabını bağlayabilirsin.
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              <button
                type="button"
                onClick={onRequireSignIn}
                className="px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#041824] font-display font-bold text-sm cursor-pointer"
              >
                Google Bağla
              </button>
              <button
                type="button"
                onClick={() => setTab('browse')}
                className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-sky-100 font-display font-bold text-sm cursor-pointer"
              >
                İlanlara Dön
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="shrink-0 flex items-center gap-1.5 px-4 py-2.5 border-b border-white/10 bg-[#061b2c] overflow-x-auto">
              {[
                { id: 'browse', label: `İlanlar (${listings.length})` },
                { id: 'sell', label: 'Balık Sat' },
                { id: 'my_listings', label: `İlanlarım (${myListings.filter((l) => l.status === 'open').length})` },
                { id: 'offers', label: pendingIncomingCount > 0 ? `Teklifler (${pendingIncomingCount} yeni)` : 'Teklifler' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id as MarketTab);
                    setErrorMsg('');
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    tab === t.id
                      ? 'bg-sky-400 text-[#041824]'
                      : 'text-sky-200 hover:bg-white/10'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {errorMsg && (
              <div className="shrink-0 mx-4 mt-3 px-3.5 py-2 rounded-lg bg-red-950/75 border border-red-400/40 text-xs text-red-200 flex items-center justify-between">
                <span>{errorMsg}</span>
                <button type="button" onClick={() => setErrorMsg('')} className="ml-2 cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Content */}
            <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-4">
              {loading && (
                <div className="py-10 flex items-center justify-center gap-2 text-sky-200 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Yükleniyor...
                </div>
              )}

              {/* BROWSE TAB */}
              {!loading && tab === 'browse' && (
                <div className="space-y-4">
                  {/* Filters */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-[#051828] border border-white/10 rounded-xl p-3">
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
                        {sortMode === 'newest' ? 'En Yeni' : sortMode === 'price_asc' ? 'En Ucuz' : 'En Pahalı'}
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
                        Kasa Özel
                      </button>
                    </div>
                    <div className="md:col-span-12 flex flex-wrap items-center gap-1.5 pt-1">
                      {RARITY_FILTERS.map((rf) => (
                        <button
                          key={rf.id}
                          type="button"
                          onClick={() => setRarityFilter(rf.id)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                            rarityFilter === rf.id
                              ? 'bg-white text-[#041824]'
                              : 'bg-[#092438] text-sky-200 hover:bg-white/10'
                          }`}
                        >
                          {rf.label}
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
                        const isMine = item.sellerUid === uid;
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
                              <span className="text-sky-200/75">Satış Fiyatı</span>
                              <span className="text-amber-300 font-bold text-sm">{formatCoins(item.askPrice)}</span>
                            </div>

                            {isMine ? (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleCancelListing(item.id)}
                                className="w-full py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                İlanı İptal Et
                              </button>
                            ) : isOffering ? (
                              <div className="space-y-2 bg-[#051828] p-2.5 rounded-lg border border-white/10">
                                <input
                                  type="number"
                                  min={1}
                                  value={offerAmount}
                                  onChange={(e) => setOfferAmount(e.target.value)}
                                  placeholder="Teklif ($)"
                                  className="w-full px-2.5 py-1.5 rounded bg-[#092438] border border-white/15 text-xs text-white font-mono-num"
                                />
                                <input
                                  type="text"
                                  maxLength={120}
                                  value={offerMessage}
                                  onChange={(e) => setOfferMessage(e.target.value)}
                                  placeholder="Kısa not (isteğe bağlı)"
                                  className="w-full px-2.5 py-1.5 rounded bg-[#092438] border border-white/15 text-xs text-white"
                                />
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyId === item.id}
                                    onClick={() => handleSendOffer(item)}
                                    className="flex-1 py-1.5 rounded bg-sky-400 text-[#041824] text-xs font-bold cursor-pointer"
                                  >
                                    Gönder
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setOfferingListingId(null)}
                                    className="px-3 py-1.5 rounded bg-white/10 text-sky-200 text-xs cursor-pointer"
                                  >
                                    Vazgeç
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
                                  Hemen Al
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
                                  Teklif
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
              {!loading && tab === 'sell' && (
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
                                className="flex-1 px-2.5 py-2 rounded-lg bg-[#051828] border border-amber-400/50 text-xs text-white font-mono-num"
                              />
                              <button
                                type="button"
                                disabled={busyId === fish.uid}
                                onClick={() => handleCreateListing(fish.uid)}
                                className="px-3.5 py-2 rounded-lg bg-amber-400 text-[#041824] text-xs font-bold cursor-pointer"
                              >
                                Koy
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
                              Pazara Koy
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* MY LISTINGS TAB */}
              {!loading && tab === 'my_listings' && (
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
                            <div className="text-xs text-sky-200/70 font-mono-num">
                              Fiyat: {formatCoins(item.askPrice)} · Durum:{' '}
                              {item.status === 'open' ? 'Aktif' : item.status === 'sold' ? `Satıldı (${formatCoins(item.soldPrice)})` : 'İptal'}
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
              {!loading && tab === 'offers' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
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
                              {o.buyerUsername ? `@${o.buyerUsername}` : o.buyerName} · Durum: {o.status === 'pending' ? 'Bekliyor' : o.status === 'accepted' ? 'Kabul edildi' : 'Reddedildi/Kapandı'}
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
          </>
        )}
      </div>
    </div>
  );
}
