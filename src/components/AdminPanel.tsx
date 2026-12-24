import { useEffect, useMemo, useState } from 'react';
import { Fish, Loader2, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { FISH_CATALOG, formatCoins } from '../game/catalog';
import {
  AdminPlayer,
  grantAdminFish,
  loadAdminPlayers,
  sendAdminMoney,
  setAdminLeaderboardHidden,
  updateAdminPlayerBalance,
} from '../lib/adminService';

interface AdminPanelProps {
  onClose: () => void;
  onPlayerUpdated: (uid: string) => void;
}

export function AdminPanel({ onClose, onPlayerUpdated }: AdminPanelProps) {
  const [players, setPlayers] = useState<AdminPlayer[]>([]);
  const [query, setQuery] = useState('');
  const [balances, setBalances] = useState<Record<string, string>>({});
  const [moneyGifts, setMoneyGifts] = useState<Record<string, string>>({});
  const [fishSpecies, setFishSpecies] = useState('neon_tetra');
  const [fishQuantity, setFishQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadPlayers = async (search = query) => {
    setLoading(true);
    setError('');
    try {
      setPlayers(await loadAdminPlayers(search));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Oyunçular yüklənmədi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void loadPlayers(query), query ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [query]);

  const filteredPlayers = useMemo(() => {
    const needle = query.trim().replace(/^@/, '').toLowerCase();
    if (!needle) return players;
    return players.filter((player) =>
      [player.displayName, player.telegramId, player.telegramUsername, player.uid]
        .some((value) => value.toLowerCase().includes(needle))
    );
  }, [players, query]);

  const runPlayerAction = async (uid: string, action: () => Promise<void>, success: string) => {
    setBusyUid(uid);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(success);
      await loadPlayers();
      onPlayerUpdated(uid);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Əməliyyat alınmadı.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-5 bg-[#020c16]/90" role="dialog" aria-modal="true" aria-label="Admin panel">
      <section className="w-full max-w-5xl h-[min(92dvh,850px)] flex flex-col overflow-hidden rounded-2xl border border-rose-300/35 bg-[#071c2b] shadow-2xl">
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-[#061522] border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <ShieldCheck className="w-6 h-6 text-rose-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">Admin panel</h2>
              <p className="text-[11px] text-sky-100/70">Yalnız Telegram hesabı təsdiqlənmiş admin əməliyyatları</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Bağla" className="modal-close-button">
            <X className="w-6 h-6" />
          </button>
        </header>

        <div className="shrink-0 flex flex-wrap items-center gap-2 px-3 sm:px-5 py-3 border-b border-white/10">
          <label className="flex-1 min-w-[180px] flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
            <Search className="w-4 h-4 text-sky-200/70" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Ad, Telegram ID, @username və ya UID"
              className="w-full bg-transparent outline-none text-sm text-white placeholder:text-sky-100/40"
            />
          </label>
          <button type="button" onClick={() => void loadPlayers(query)} disabled={loading} className="h-10 px-3 inline-flex items-center gap-2 rounded-xl bg-white/8 hover:bg-white/15 text-sky-100 text-xs font-bold disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Yenilə
          </button>
          <label className="text-xs text-sky-100/70">Balıq
            <select value={fishSpecies} onChange={(event) => setFishSpecies(event.target.value)} className="ml-2 max-w-36 rounded-lg bg-[#0c2a3d] border border-white/15 px-2 py-2 text-white">
              {FISH_CATALOG.map((species) => <option key={species.id} value={species.id}>{species.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-sky-100/70">Say
            <input type="number" min={1} max={1000} value={fishQuantity} onChange={(event) => setFishQuantity(Math.min(1000, Math.max(1, Number(event.target.value) || 1)))} className="ml-2 w-20 rounded-lg bg-[#0c2a3d] border border-white/15 px-2 py-2 text-white" />
          </label>
        </div>

        {(error || notice) && (
          <div className={`mx-3 mt-3 rounded-xl px-3 py-2 text-xs ${error ? 'bg-rose-500/15 text-rose-200 border border-rose-300/20' : 'bg-emerald-500/15 text-emerald-200 border border-emerald-300/20'}`}>
            {error || notice}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-3 sm:p-5 space-y-2">
          {loading && players.length === 0 ? (
            <div className="h-40 grid place-items-center text-sky-100/70"><Loader2 className="w-6 h-6 animate-spin" /></div>
          ) : filteredPlayers.length === 0 ? (
            <p className="py-12 text-center text-sm text-sky-100/60">Oyunçu tapılmadı.</p>
          ) : filteredPlayers.map((player) => (
            <article key={player.uid} className="rounded-xl border border-white/10 bg-white/[.035] p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">{player.displayName} {player.telegramUsername && <span className="text-sky-200/65 font-medium">@{player.telegramUsername}</span>}</div>
                  <div className="text-[11px] text-sky-100/55 break-all">Telegram: {player.telegramId || '—'} · UID: {player.uid}</div>
                  <div className="mt-1 text-xs text-sky-100/80">Balans <strong className="text-amber-200">{formatCoins(player.balance)}</strong> · Balıq {player.fishCount} · Net dəyər {formatCoins(player.netWorth)}</div>
                </div>
                <button
                  type="button"
                  disabled={busyUid === player.uid}
                  onClick={() => void runPlayerAction(
                    player.uid,
                    () => setAdminLeaderboardHidden(player.uid, !player.leaderboardHidden),
                    player.leaderboardHidden ? 'Oyunçu liderliyə qaytarıldı.' : 'Oyunçu liderlikdən gizlədildi.'
                  )}
                  className={`rounded-lg px-3 py-2 text-xs font-bold ${player.leaderboardHidden ? 'bg-emerald-500/15 text-emerald-200' : 'bg-rose-500/15 text-rose-200'} disabled:opacity-50`}
                >
                  {player.leaderboardHidden ? 'Liderliyə qaytar' : 'Liderlikdən sil'}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="text-[11px] text-sky-100/65">Yeni balans
                  <input
                    type="number"
                    min={0}
                    max={1_000_000_000}
                    value={balances[player.uid] ?? String(player.balance)}
                    onChange={(event) => setBalances((current) => ({ ...current, [player.uid]: event.target.value }))}
                    className="ml-2 w-36 rounded-lg bg-[#0c2a3d] border border-white/15 px-2 py-2 text-white text-xs"
                  />
                </label>
                <button type="button" disabled={busyUid === player.uid} onClick={() => void runPlayerAction(
                  player.uid,
                  () => updateAdminPlayerBalance(player.uid, Number(balances[player.uid] ?? player.balance)),
                  'Balans yeniləndi.'
                )} className="rounded-lg bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-100 disabled:opacity-50">Balansı dəyiş</button>
                <label className="text-[11px] text-sky-100/65">Pul göndər
                  <input
                    type="number"
                    min={1}
                    max={1_000_000_000}
                    value={moneyGifts[player.uid] ?? '100000'}
                    onChange={(event) => setMoneyGifts((current) => ({ ...current, [player.uid]: event.target.value }))}
                    className="ml-2 w-32 rounded-lg bg-[#0c2a3d] border border-white/15 px-2 py-2 text-white text-xs"
                  />
                </label>
                <button type="button" disabled={busyUid === player.uid} onClick={() => void runPlayerAction(
                  player.uid,
                  () => sendAdminMoney(player.uid, Number(moneyGifts[player.uid] ?? 100000)),
                  'Pul oyunçunun balansına əlavə edildi.'
                )} className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-100 disabled:opacity-50">Pul göndər</button>
                <button type="button" disabled={busyUid === player.uid} onClick={() => void runPlayerAction(
                  player.uid,
                  () => grantAdminFish(player.uid, fishSpecies, fishQuantity),
                  'Balıq anbara göndərildi.'
                )} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400/15 px-3 py-2 text-xs font-bold text-cyan-100 disabled:opacity-50">
                  <Fish className="w-4 h-4" /> Balıq göndər
                </button>
                {busyUid === player.uid && <Loader2 className="w-4 h-4 animate-spin text-sky-100/70" />}
              </div>
            </article>
          ))}
        </div>
        <footer className="shrink-0 px-4 py-2 text-[10px] text-sky-100/45 border-t border-white/10">Pul göndərişi Firestore limitlərinə uyğun olaraq 1 milyarda qədərdir; admin əməliyyatları serverdə qeydə alınır.</footer>
      </section>
    </div>
  );
}
