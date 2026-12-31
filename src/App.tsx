import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Gift,
  Link2,
  Megaphone,
  RotateCcw,
  RotateCw,
  Shield,
  Swords,
  UserPlus,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { AdminPanelModal, AdminResetScope } from './components/AdminPanelModal';
import { CaseOpeningModal } from './components/CaseOpeningModal';
import { HudAndDock } from './components/HudAndDock';
import { LeaderboardModal } from './components/LeaderboardModal';
import { LoadingScreen } from './components/LoadingScreen';
import { MarketplaceModal } from './components/MarketplaceModal';
import { MoneyWheelModal, WheelSpinTicket } from './components/MoneyWheelModal';
import { LocalTransferPatch, PlayersModal } from './components/PlayersModal';
import { RaidModal } from './components/RaidModal';
import { RewardsModal } from './components/RewardsModal';
import { MiniGameHubModal } from './components/MiniGameHubModal';
import { TitleScreen } from './components/TitleScreen';
import { Aquarium3DController, AquariumLightMode, createAquarium3D } from './game/aquarium3d';
import { soundEngine } from './game/audio';
import {
  FISH_WHEEL_COST,
  FishWheelSpinResult,
  createFishWheelSpin,
  getFishWheelPityStatus,
} from './game/fishWheel';
import {
  DECOR_CATALOG,
  FISH_CATALOG,
  RARITIES,
  STORAGE_UPGRADES,
  TANK_THEMES,
  TANK_UPGRADES,
  formatCoins,
  getCaseById,
  getDecorById,
  getFoodById,
  getSpeciesById,
  getStorageTier,
  getTankThemeById,
  getTankTier,
} from './game/catalog';
import { LangCode, detectLanguage, getText } from './game/i18n';
import {
  addCaseFishWithAutoStorage,
  applyFishFightDamage,
  applyRealTimeElapsed,
  applySharkAttack,
  buyDecor,
  buyFish,
  buyFoodPack,
  buyFriendSlots,
  buyOrEquipTheme,
  buyProductionUnit,
  buyUpgrade,
  calculateNetWorth,
  claimCollectionMilestone,
  claimDailyMission,
  claimDailyReward,
  claimFreeStarterPack,
  claimPassiveIncome,
  claimPendingFish,
  claimProductionIncome,
  consumeFoodUnit,
  createCaseOpening,
  createInitialSaveState,
  createTradeUp,
  discardCarcass,
  feedFishWithFood,
  getClaimableRewardsCount,
  getFishSellValue,
  getOwnerAggression,
  getPendingPassiveIncome,
  getTreasurePearlValue,
  getWheelSpinStatus,
  hatchEgg,
  isAdminProfile,
  isMarketOnlyFish,
  isMarketOnlySpecies,
  isTankAndStorageFull,
  MAX_COLLECTED_EGGS,
  moveFishFromStorageToTank,
  type TradeUpResult,
  moveFishToStorage,
  parkPendingFish,
  removeFriendFromState,
  sanitizeSaveData,
  sellAllEggs,
  sellDecor,
  sellEgg,
  sellFish,
  sellPendingFish,
  sellStoredFish,
  spinMoneyWheel,
  toggleDecor,
  toggleRaidSquadFish,
  trackMissionProgress,
  upgradeStorage,
  upgradeTank,
} from './game/rules';
import { InboxEventDoc, LeaderboardEntry } from './game/onlineTypes';
import { getFriendlyErrorMessage, testFirestoreConnection } from './lib/firebase';
import {
  GlobalAnnouncement,
  ensureAndSyncPlayer,
  getCachedOnlinePlayer,
  getCachedOnlinePlayerAgeMs,
  getCloudRaidCarcassesFromDoc,
  loadIncomingFriendRequests,
  loadOnlinePlayer,
  loadOpenMarketListings,
  loadOutgoingFriendRequests,
  markInboxEventRead,
  mergeOnlineDocIntoSave,
  saveOnlinePlayerState,
  sendFriendRequest,
  subscribeGlobalAnnouncement,
  subscribeInboxNotifications,
  subscribeOnlinePlayer,
} from './lib/onlineService';
import { startSilentRenderBridge } from './lib/renderBridge';
import {
  createLocalProfile,
  createTelegramLinkProfile,
  flushSaveSync,
  loadBestStoredSave,
  loadGameSync,
  loadLocalProfileSync,
  requestPersistentStorage,
  runOneTimeFreshResetIfNeeded,
  saveGameSync,
  saveProfilePermanent,
} from './game/storage';
import {
  getTelegramLanguageCode,
  getTelegramProfile,
  initTelegramViewport,
  requestLandscapeLock,
} from './game/telegram';
import {
  CaseOpeningResult,
  DockTab,
  GameSaveData,
  GameScreenState,
  OwnedFish,
  PlayerProfile,
  ProductionUnitId,
  UpgradeTrackId,
} from './game/types';

function computeSyncFingerprint(s: GameSaveData): string {
  return JSON.stringify({
    n: s.profile?.name ?? '',
    tid: s.profile?.telegramId ?? '',
    tu: s.profile?.telegramUsername ?? s.profile?.username ?? '',
    b: Math.round(s.balance),
    tl: s.tankLevel,
    sl: s.storageLevel ?? 1,
    th: s.activeThemeId,
    ot: s.ownedThemeIds,
    od: s.ownedDecorIds,
    ad: s.activeDecorIds,
    dt: s.decorTransforms ?? {},
    fi: s.foodInventory,
    f: s.fish.map((x) => [
      x.uid,
      x.speciesId,
      Number(x.growth.toFixed(4)),
      x.source ?? 'shop',
      Math.round(x.hunger),
      Math.round(x.hp),
      Math.round((x.lastEggAt ?? 0) / 60000),
    ]),
    eg: s.eggs.filter((e) => !e.collected).map((e) => e.uid),
    sf: (s.storedFish ?? []).map((x) => [x.uid, x.speciesId, Number(x.growth.toFixed(4)), x.source ?? 'shop']),
    pf: (s.pendingFish ?? []).map((x) => [x.uid, x.speciesId, x.rolledSellPrice ?? 0]),
    u: s.upgrades ?? {},
    ww: s.wheelWindowStartAt ?? 0,
    wu: s.wheelSpinsUsedInWindow ?? 0,
    wf: s.wheelFreeSpins ?? 10,
    fr: s.friendUids ?? [],
    fs: s.friendSlotUpgrades ?? 0,
    tc: s.totalCasesOpened,
    ts: s.totalFishSold,
    te: s.totalEggsSold,
    tp: s.totalPearlsCollected ?? 0,
    bd: s.bestDropValue,
    ls: s.lastStarterPackAt ?? 0,
    pl: s.productionLevels ?? {},
    plc: s.productionLastClaimAt ?? 0,
    ds: (s.discoveredSpeciesIds ?? []).length,
    cc: (s.claimedCollectionIds ?? []).length,
  });
}

function sanitizePlayerUid(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : null;
}

// One-time cleanup of old bot saves per device before reading profile/save
const DID_FRESH_RESET_ON_BOOT = runOneTimeFreshResetIfNeeded();

export default function App() {
  const initialProfile = useMemo<PlayerProfile | null>(() => {
    const tg = getTelegramProfile();
    if (tg) {
      saveProfilePermanent(tg);
      return tg;
    }
    if (DID_FRESH_RESET_ON_BOOT) return null;
    return loadLocalProfileSync();
  }, []);

    const bootHadLocalSaveRef = useRef(false);
  const bootLocalRawTickRef = useRef(0);
  const [save, setSave] = useState<GameSaveData>(() => {
    if (DID_FRESH_RESET_ON_BOOT) {
      bootHadLocalSaveRef.current = false;
      bootLocalRawTickRef.current = 0;
      return createInitialSaveState(initialProfile);
    }

    let loaded: GameSaveData;
    try {
      const raw = loadGameSync(initialProfile?.id);
      loaded = raw ? sanitizeSaveData(JSON.parse(raw), initialProfile) : createInitialSaveState(initialProfile);
      bootHadLocalSaveRef.current = Boolean(raw);
      bootLocalRawTickRef.current = raw ? loaded.lastTickAt : 0;
    } catch {
      loaded = createInitialSaveState(initialProfile);
      bootHadLocalSaveRef.current = false;
      bootLocalRawTickRef.current = 0;
    }
    // Recover any unpaid wheel win if the app closed/reloaded mid-spin!
    if (loaded.pendingWheelWin && loaded.pendingWheelWin.winAmount > 0) {
      loaded = {
        ...loaded,
        balance: loaded.balance + loaded.pendingWheelWin.winAmount,
        pendingWheelWin: null,
      };
    }
    // Catch up real elapsed hunger since last close!
    const deltaMs = Date.now() - loaded.lastTickAt;
    if (deltaMs > 5000) {
      return applyRealTimeElapsed(loaded, deltaMs).state;
    }
    return loaded;
  });

  const [screenState, setScreenState] = useState<GameScreenState>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && initialProfile) return 'playing';
    return initialProfile ? 'title' : 'login';
  });

  const [activeTab, setActiveTab] = useState<DockTab>('none');
  const [dockHidden, setDockHidden] = useState(false);
  const [feedMode, setFeedMode] = useState(false);
  const [lightMode, setLightMode] = useState<AquariumLightMode>('day');
  const [selectedFishUid, setSelectedFishUid] = useState<string | null>(null);
  const [decorEditMode, setDecorEditMode] = useState(false);
  const [selectedDecorId, setSelectedDecorId] = useState<string | null>(null);
  const [activeCase, setActiveCase] = useState<CaseOpeningResult | null>(null);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [miniGameOpen, setMiniGameOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [pauseTgInput, setPauseTgInput] = useState('');
  const [pauseTgLinking, setPauseTgLinking] = useState(false);
  const [showLoading, setShowLoading] = useState(true);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [incomeClock, setIncomeClock] = useState(() => Date.now());

  // Online state (Direct Telegram / local ID over Firestore — NO Google popup!)
  const [onlineUid, setOnlineUid] = useState<string | null>(() => sanitizePlayerUid(initialProfile?.id));
  const [marketOpen, setMarketOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [playersModalTab, setPlayersModalTab] = useState<'friends' | 'search' | 'profile' | 'inbox'>('friends');
  const [playersGiftTarget, setPlayersGiftTarget] = useState<LeaderboardEntry | null>(null);
  const [playersGiftMode, setPlayersGiftMode] = useState<'money' | 'fish' | 'food'>('money');
  const [raidTarget, setRaidTarget] = useState<{ uid: string; displayName: string } | null>(null);
  const [raidBattleOn, setRaidBattleOn] = useState(false);
  const [visitingSave, setVisitingSave] = useState<GameSaveData | null>(null);
  const [visitingMeta, setVisitingMeta] = useState<LeaderboardEntry | null>(null);
  const [incomingFriendReqCount, setIncomingFriendReqCount] = useState(0);
  const [pendingSentFriendUids, setPendingSentFriendUids] = useState<Set<string>>(() => new Set());
  const [inboxEvents, setInboxEvents] = useState<InboxEventDoc[]>([]);
  const [unreadInboxCount, setUnreadInboxCount] = useState(0);
  const [liveNotification, setLiveNotification] = useState<InboxEventDoc | null>(null);
  const [hungerAlert, setHungerAlert] = useState<{ id: number; text: string } | null>(null);
  const [sentPopup, setSentPopup] = useState<{ id: number; title: string; detail: string } | null>(null);
  const [activeAnnouncement, setActiveAnnouncement] = useState<GlobalAnnouncement | null>(null);
  const [localDismissedAnnId, setLocalDismissedAnnId] = useState<string>(() => {
    try {
      return localStorage.getItem('onfish_seen_announcement_id') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    return subscribeGlobalAnnouncement((ann) => {
      setActiveAnnouncement(ann);
    });
  }, []);

  const cloudSeenAnnId = useMemo(() => {
    const raw = (save.upgrades as Record<string, unknown> | undefined)?.__seenAnnId;
    return typeof raw === 'string' ? raw : '';
  }, [save.upgrades]);

  const visibleAnnouncement =
    !showLoading &&
    activeAnnouncement &&
    activeAnnouncement.id !== localDismissedAnnId &&
    activeAnnouncement.id !== cloudSeenAnnId
      ? activeAnnouncement
      : null;

  const handleDismissAnnouncement = useCallback((annId: string) => {
    try {
      localStorage.setItem('onfish_seen_announcement_id', annId);
    } catch {
      // ignore storage quota errors
    }
    setLocalDismissedAnnId(annId);
    setSave((prev) => ({
      ...prev,
      upgrades: {
        ...(prev.upgrades ?? {}),
        __seenAnnId: annId,
      } as unknown as GameSaveData['upgrades'],
    }));
  }, []);

  const isAdmin = useMemo(() => isAdminProfile(save.profile), [save.profile]);

  const lang: LangCode = useMemo(
    () => save.language ?? detectLanguage(getTelegramLanguageCode()),
    [save.language]
  );
  const t = getText(lang);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<Aquarium3DController | null>(null);

  useEffect(() => {
    const onError = (e: ErrorEvent) => setRuntimeError(e.message || String(e));
    const onRejection = (e: PromiseRejectionEvent) => {
      const msg = String(e.reason ?? '');
      if (!msg || /Failed to fetch|NetworkError|AbortError|Load failed|permission-denied|offline/i.test(msg)) {
        return;
      }
      setRuntimeError(msg);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const saveRef = useRef<GameSaveData>(save);
  const screenRef = useRef<GameScreenState>(screenState);
  const feedModeRef = useRef<boolean>(feedMode);
  const visitingRef = useRef<boolean>(false);
  const lastCaseFishUidRef = useRef<string | null>(null);
  const lastSyncedFingerprintRef = useRef<string>('');
  const cloudReadyRef = useRef<boolean>(false);
  const inFlightCloudWritesRef = useRef<number>(0);
  const lastLocalWriteAtRef = useRef<number>(0);
  const cloudRefreshLockRef = useRef<boolean>(false);
  const didFreshResetPendingRef = useRef<boolean>(DID_FRESH_RESET_ON_BOOT);
  const seenInboxIdsRef = useRef<Set<string>>(new Set());
  const inboxInitializedRef = useRef<boolean>(false);
  const prevHungryCountRef = useRef<number>(0);
  const lastHungerAlertAtRef = useRef<number>(0);
  saveRef.current = save;
  screenRef.current = screenState;
  feedModeRef.current = feedMode;
  visitingRef.current = Boolean(visitingSave);

  const persistNow = useCallback(
    (nextState: GameSaveData) => {
      const now = Date.now();
      const deltaMs = Math.max(0, now - (nextState.lastTickAt || now));
      const stamped: GameSaveData =
        deltaMs >= 1000 && !visitingRef.current
          ? applyRealTimeElapsed(nextState, deltaMs, now).state
          : { ...nextState, lastTickAt: nextState.lastTickAt || now };
      saveRef.current = stamped;
      setSave(stamped);
      saveGameSync(stamped);
      flushSaveSync();
      if (onlineUid && cloudReadyRef.current && !visitingRef.current && !cloudRefreshLockRef.current) {
        lastLocalWriteAtRef.current = now;
        lastSyncedFingerprintRef.current = computeSyncFingerprint(stamped);
        inFlightCloudWritesRef.current += 1;
        void saveOnlinePlayerState(onlineUid, stamped)
          .catch((err) => {
            console.error('Immediate cloud sync error:', err);
          })
          .finally(() => {
            inFlightCloudWritesRef.current = Math.max(0, inFlightCloudWritesRef.current - 1);
          });
      }
    },
    [onlineUid]
  );

  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now() + Math.random(), text });
  }, []);

  const showSentConfirm = useCallback((title: string, detail: string) => {
    soundEngine.playCoin();
    setSentPopup({ id: Date.now() + Math.random(), title, detail });
  }, []);

  useEffect(() => {
    if (!sentPopup) return;
    const timer = window.setTimeout(() => setSentPopup(null), 2200);
    return () => window.clearTimeout(timer);
  }, [sentPopup]);

  useEffect(() => {
    if (!liveNotification) return;
    const timer = window.setTimeout(() => setLiveNotification(null), 6500);
    return () => window.clearTimeout(timer);
  }, [liveNotification]);

  useEffect(() => {
    if (!hungerAlert) return;
    const timer = window.setTimeout(() => setHungerAlert(null), 5000);
    return () => window.clearTimeout(timer);
  }, [hungerAlert]);

  // 5-second alert whenever fish get hungry (< 35%) with cooldown to prevent spam
  useEffect(() => {
    if (screenState !== 'playing' || visitingSave) return;
    const hungryFish = save.fish.filter((f) => f.hunger > 0 && f.hunger < 35);
    const count = hungryFish.length;
    const prev = prevHungryCountRef.current;
    const now = Date.now();
    prevHungryCountRef.current = count;
    if (count === 0) return;

    const shouldNotify =
      prev === 0 || count > prev || now - lastHungerAlertAtRef.current >= 120_000;
    if (!shouldNotify) return;

    lastHungerAlertAtRef.current = now;
    const name = getSpeciesById(hungryFish[0].speciesId).name;
    const text =
      count === 1
        ? lang === 'en'
          ? `${name} is hungry! Feed now.`
          : lang === 'az'
            ? `${name} acdı! Dərhal yem ver.`
            : `${name} acıktı! Hemen yem ver.`
        : lang === 'en'
          ? `${count} fish are hungry! Feed now.`
          : lang === 'az'
            ? `${count} balığın acdı! Dərhal yem ver.`
            : `${count} balığın acıktı! Hemen yem ver.`;
    setHungerAlert({ id: now + Math.random(), text });
  }, [lang, save.fish, screenState, visitingSave]);

  // Telegram fullscreen landscape init + permanent storage persistence + IndexedDB/Cloud hydration
  useEffect(() => {
    initTelegramViewport();
    void requestPersistentStorage();
    if (DID_FRESH_RESET_ON_BOOT) return;

    void loadBestStoredSave(initialProfile?.id).then((bestRaw) => {
      if (!bestRaw) return;
      try {
        const parsed = sanitizeSaveData(JSON.parse(bestRaw), initialProfile);
        if (parsed.lastTickAt > saveRef.current.lastTickAt) {
          const deltaMs = Date.now() - parsed.lastTickAt;
          const hydrated = deltaMs > 5000 ? applyRealTimeElapsed(parsed, deltaMs).state : parsed;
          setSave(hydrated);
        }
      } catch {
        // ignore corrupt backup
      }
    });
  }, [initialProfile]);

  // Unlock & preload all real MP3 sound effects on first user interaction (iOS / Telegram WebView / Desktop)
  useEffect(() => {
    const unlock = () => {
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('touchstart', unlock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, []);

  // Permanent local sync on every save state change
  useEffect(() => {
    saveGameSync(save);
    soundEngine.setMuted(save.muted);
  }, [save]);

  // Keep onlineUid in sync with the player's Telegram/local profile ID (no Google login!)
  useEffect(() => {
    const derived = sanitizePlayerUid(save.profile?.id);
    if (derived && derived !== onlineUid) {
      setOnlineUid(derived);
    }
  }, [save.profile?.id, onlineUid]);

  const refreshFriendRequestsMeta = useCallback(async (targetUid?: string | null) => {
    const actor = targetUid ?? onlineUid;
    if (!actor) return;
    try {
      const [incoming, outgoing] = await Promise.all([
        loadIncomingFriendRequests(actor),
        loadOutgoingFriendRequests(actor),
      ]);
      setIncomingFriendReqCount(incoming.length);
      setPendingSentFriendUids(new Set(outgoing.map((r) => r.toUid)));
    } catch {
      // ignore offline
    }
  }, [onlineUid]);

  // Direct Firestore hydration on boot (zero popup, single source of truth across PC & mobile!)
  useEffect(() => {
    void testFirestoreConnection();
    if (!onlineUid) {
      cloudReadyRef.current = false;
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        // NEVER blindly overwrite an existing cloud Telegram account during fresh device reset!
        didFreshResetPendingRef.current = false;
        const docData = await ensureAndSyncPlayer(onlineUid, saveRef.current);
        if (cancelled) return;
        if (docData) {
          setSave((prev) => {
            // Keep local offline progress (hunger, eggs, growth) unless the cloud save is newer.
            const merged = mergeOnlineDocIntoSave(prev, docData, {
              localTickAt: bootLocalRawTickRef.current,
              preferCloud: !bootHadLocalSaveRef.current,
            });
            lastSyncedFingerprintRef.current = computeSyncFingerprint(merged);
            return merged;
          });
        } else {
          lastSyncedFingerprintRef.current = computeSyncFingerprint(saveRef.current);
        }
        cloudReadyRef.current = true;
        // Mark presence as soon as the merged state is in place (online window = 60s).
        window.setTimeout(() => {
          if (document.visibilityState !== 'visible') return;
          if (!cloudReadyRef.current || visitingRef.current || cloudRefreshLockRef.current) return;
          void saveOnlinePlayerState(onlineUid, saveRef.current).catch(() => {});
        }, 1200);
        void refreshFriendRequestsMeta(onlineUid);
        void loadOpenMarketListings().catch(() => {});
      } catch {
        // Stay seamlessly playable offline; silent bridge retries when reachable
        cloudReadyRef.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onlineUid, refreshFriendRequestsMeta]);

  // Real-time cross-device player document sync (mobile & PC share the exact same Telegram doc!)
  useEffect(() => {
    if (!onlineUid) return;
    const unsub = subscribeOnlinePlayer(onlineUid, (docData, hasPendingWrites) => {
      if (
        hasPendingWrites ||
        visitingRef.current ||
        !cloudReadyRef.current ||
        inFlightCloudWritesRef.current > 0 ||
        Date.now() - lastLocalWriteAtRef.current < 3000
      ) {
        return;
      }
      setSave((prev) => {
        const merged = mergeOnlineDocIntoSave(prev, docData);
        const fp = computeSyncFingerprint(merged);
        if (fp === lastSyncedFingerprintRef.current) return prev;
        lastSyncedFingerprintRef.current = fp;
        return merged;
      });
    });
    return () => unsub();
  }, [onlineUid]);

  // Real-time recipient notifications (money, gifts, friend requests, accepted requests, market sales)
  useEffect(() => {
    if (!onlineUid) return;
    inboxInitializedRef.current = false;
    seenInboxIdsRef.current = new Set();

    const unsub = subscribeInboxNotifications(onlineUid, (events) => {
      setInboxEvents(events);
      const unread = events.filter((e) => !e.read).length;
      setUnreadInboxCount(unread);

      if (!inboxInitializedRef.current) {
        for (const e of events) seenInboxIdsRef.current.add(e.id);
        inboxInitializedRef.current = true;
        return;
      }

      const newestNew = events.find((e) => !e.read && !seenInboxIdsRef.current.has(e.id));
      for (const e of events) seenInboxIdsRef.current.add(e.id);

      if (newestNew) {
        setLiveNotification(newestNew);
        if (newestNew.type === 'money_received' || newestNew.type === 'market_sold' || newestNew.type === 'offer_accepted') {
          soundEngine.playCoin();
        } else {
          soundEngine.playBubble(1.25);
        }
        if (
          newestNew.type === 'money_received' ||
          newestNew.type === 'fish_gift' ||
          newestNew.type === 'food_gift' ||
          newestNew.type === 'friend_accepted' ||
          newestNew.type === 'market_sold' ||
          newestNew.type === 'offer_accepted'
        ) {
          void loadOnlinePlayer(onlineUid)
            .then((docData) => {
              if (!docData) return;
              setSave((prev) => {
                const merged = mergeOnlineDocIntoSave(prev, docData);
                lastSyncedFingerprintRef.current = computeSyncFingerprint(merged);
                return merged;
              });
            })
            .catch(() => {});
        }
        if (newestNew.type === 'friend_request' || newestNew.type === 'friend_accepted') {
          void refreshFriendRequestsMeta(onlineUid);
        }
      }
    });

    return () => unsub();
  }, [onlineUid, refreshFriendRequestsMeta]);

  // Debounced cloud save (skips no-op writes and never runs during visitor mode)
  useEffect(() => {
    if (!onlineUid || !cloudReadyRef.current || visitingSave) return;
    const fp = computeSyncFingerprint(save);
    if (fp === lastSyncedFingerprintRef.current) return;
    const timer = window.setTimeout(() => {
      // Do not write over an incoming raid report before the fresh server state is merged.
      if (visitingRef.current || cloudRefreshLockRef.current) return;
      const latest = saveRef.current;
      const latestFp = computeSyncFingerprint(latest);
      if (latestFp === lastSyncedFingerprintRef.current) return;
      lastSyncedFingerprintRef.current = latestFp;
      lastLocalWriteAtRef.current = Date.now();
      inFlightCloudWritesRef.current += 1;
      void saveOnlinePlayerState(onlineUid, latest)
        .catch((err) => {
          console.error('Cloud sync error:', err);
        })
        .finally(() => {
          inFlightCloudWritesRef.current = Math.max(0, inFlightCloudWritesRef.current - 1);
        });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [onlineUid, save, visitingSave]);

  // Flush unsynced meaningful changes when leaving/backgrounding the app
  useEffect(() => {
    if (!onlineUid) return;
    const flushCloud = () => {
      if (!cloudReadyRef.current || visitingRef.current || cloudRefreshLockRef.current) return;
      const latest = saveRef.current;
      const latestFp = computeSyncFingerprint(latest);
      if (latestFp === lastSyncedFingerprintRef.current) return;
      lastSyncedFingerprintRef.current = latestFp;
      void saveOnlinePlayerState(onlineUid, latest).catch(() => {});
    };
    const onVis = () => {
      if (document.hidden) flushCloud();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flushCloud);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flushCloud);
    };
  }, [onlineUid]);

  // Silent Render / connectivity bridge: stays completely offline if Render sleeps,
  // and silently syncs any local changes as soon as the server responds again.
  useEffect(() => {
    if (!onlineUid) return;
    return startSilentRenderBridge(() => {
      if (!cloudReadyRef.current || visitingRef.current) return;
      const latest = saveRef.current;
      const latestFp = computeSyncFingerprint(latest);
      if (latestFp === lastSyncedFingerprintRef.current) return;
      lastSyncedFingerprintRef.current = latestFp;
      void saveOnlinePlayerState(onlineUid, latest).catch(() => {});
    });
  }, [onlineUid]);

  const refreshOnlineState = useCallback(async () => {
    if (!onlineUid) return;
    const docData = await loadOnlinePlayer(onlineUid);
    if (!docData) return;
    setSave((prev) => {
      const merged = mergeOnlineDocIntoSave(prev, docData);
      lastSyncedFingerprintRef.current = computeSyncFingerprint(merged);
      return merged;
    });
  }, [onlineUid]);

  // Online presence heartbeat (raid mode: online players cannot be attacked)
  useEffect(() => {
    if (!onlineUid) return;
    const beat = () => {
      if (document.visibilityState !== 'visible') return;
      if (!cloudReadyRef.current || visitingRef.current || cloudRefreshLockRef.current) return;
      void saveOnlinePlayerState(onlineUid, saveRef.current).catch(() => {});
    };
    const timer = window.setInterval(beat, 25_000);
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      cloudRefreshLockRef.current = true;
      void refreshOnlineState()
        .catch(() => {})
        .finally(() => {
          window.setTimeout(() => {
            cloudRefreshLockRef.current = false;
            beat();
          }, 700);
        });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [onlineUid, refreshOnlineState]);

  const ensurePlayerReady = useCallback(async (): Promise<string | null> => {
    let targetUid = onlineUid || sanitizePlayerUid(saveRef.current.profile?.id);
    if (!targetUid) {
      const generated = createLocalProfile(saveRef.current.profile?.name || 'Kaptan');
      saveProfilePermanent(generated);
      setSave((prev) => ({ ...prev, profile: generated }));
      targetUid = sanitizePlayerUid(generated.id);
    }
    if (!targetUid) return null;
    if (onlineUid !== targetUid) setOnlineUid(targetUid);
    try {
      await ensureAndSyncPlayer(targetUid, saveRef.current);
      cloudReadyRef.current = true;
    } catch (err) {
      console.error('ensurePlayerReady error:', err);
    }
    return targetUid;
  }, [onlineUid]);

  const handleLocalTransferApplied = useCallback((patch: LocalTransferPatch) => {
    setSave((prev) => {
      if (patch.kind === 'money') {
        const next = { ...prev, balance: Math.max(0, Math.round(patch.newBalance)) };
        lastSyncedFingerprintRef.current = computeSyncFingerprint(next);
        return next;
      }
      if (patch.kind === 'fish') {
        const next = {
          ...prev,
          fish: prev.fish.filter((f) => f.uid !== patch.fishUid),
          storedFish: (prev.storedFish ?? []).filter((f) => f.uid !== patch.fishUid),
        };
        lastSyncedFingerprintRef.current = computeSyncFingerprint(next);
        return next;
      }
      const inv = { ...prev.foodInventory };
      const left = Math.max(0, (inv[patch.foodId] ?? 0) - patch.qty);
      if (left === 0) delete inv[patch.foodId];
      else inv[patch.foodId] = left;
      const next = { ...prev, foodInventory: inv };
      lastSyncedFingerprintRef.current = computeSyncFingerprint(next);
      return next;
    });
  }, []);

  const handleSendFriendRequest = useCallback(
    async (target: { uid: string; displayName: string; telegramUsername?: string }): Promise<boolean> => {
      const actorUid = await ensurePlayerReady();
      if (!actorUid) {
        showToast('Sunucuya bağlanılamadı. Tekrar dene.');
        return false;
      }
      if ((saveRef.current.friendUids ?? []).includes(target.uid)) {
        showToast('Zaten arkadaş listenizdesiniz.');
        return false;
      }
      try {
        await sendFriendRequest(
          actorUid,
          saveRef.current.profile?.name || 'Kaptan',
          saveRef.current.profile?.telegramUsername || saveRef.current.profile?.username || '',
          target
        );
        setPendingSentFriendUids((prev) => {
          const next = new Set(prev);
          next.add(target.uid);
          return next;
        });
        showSentConfirm(
          'İstek Gönderildi!',
          `${target.displayName} kabul edince arkadaş olacaksınız.`
        );
        return true;
      } catch (err) {
        showToast(getFriendlyErrorMessage(err, 'İstek gönderilemedi.'));
        return false;
      }
    },
    [ensurePlayerReady, showSentConfirm, showToast]
  );

  const handleRemoveFriend = useCallback(
    (targetUid: string) => {
      setSave((prev) => removeFriendFromState(prev, targetUid));
      soundEngine.playTap();
      showToast('Arkadaş listesinden çıkarıldı.');
    },
    [showToast]
  );

  const handleBuyFriendSlots = useCallback(() => {
    const res = buyFriendSlots(saveRef.current);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    setSave(res.state);
    soundEngine.playCoin();
    showToast(`+10 arkadaş yeri açıldı! Toplam: ${res.newCapacity} (-${formatCoins(res.spent)})`);
  }, [showToast]);

  const handleToggleRaidSquad = useCallback(
    (fishUid: string) => {
      const res = toggleRaidSquadFish(saveRef.current, fishUid);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      setSave(res.state);
    },
    [showToast]
  );

  const handleRaidComplete = useCallback(
    (next: GameSaveData) => {
      persistNow(next);
      soundEngine.playTradeComplete();
    },
    [persistNow]
  );

  // Battle scene: open the target's 3D aquarium, highlight enemies red, and spawn attacker's blue squad.
  const handleRaidBattleStart = useCallback(
    (tank: GameSaveData, attackerSquad: OwnedFish[]) => {
      if (!raidTarget) return;
      setActiveTab('none');
      setFeedMode(false);
      setDecorEditMode(false);
      setSelectedFishUid(null);
      setVisitingMeta({
        uid: raidTarget.uid,
        displayName: raidTarget.displayName,
        telegramId: '',
        telegramUsername: '',
        hideTelegram: true,
        balance: 0,
        netWorth: 0,
        fishCount: 0,
        tankLevel: tank.tankLevel,
        rank: 0,
      });
      setVisitingSave(tank);
      setRaidBattleOn(true);
      window.setTimeout(() => {
        sceneRef.current?.setThrottled(false);
        sceneRef.current?.setRaidBattleScene(true, attackerSquad);
      }, 60);
    },
    [raidTarget]
  );

  const handleRaidBattleEvent = useCallback(
    (event: {
      kind: 'attackerKilledDefender' | 'defenderKilledAttacker';
      killerSpeciesId: string;
      victimSpeciesId: string;
      killerUid?: string;
      victimUid?: string;
    }) => {
      sceneRef.current?.triggerRaidEvent(event);
    },
    []
  );

  const handleRaidBattleEnd = useCallback(() => {
    sceneRef.current?.setRaidBattleScene(false);
    setRaidBattleOn(false);
    setVisitingSave(null);
    setVisitingMeta(null);
  }, []);

  const dismissRaidReport = useCallback(() => {
    setSave((prev) => (prev.pendingRaidReport ? { ...prev, pendingRaidReport: null } : prev));
  }, []);

  const applyVisitorData = useCallback((targetUid: string, docData: Record<string, unknown>) => {
    const merged = mergeOnlineDocIntoSave(createInitialSaveState(null), docData, { preferCloud: true });
    const visitorState: GameSaveData = {
      ...merged,
      eggs: [],
      carcasses: getCloudRaidCarcassesFromDoc(docData),
      pendingRaidReport: null,
    };
    const meta: LeaderboardEntry = {
      uid: targetUid,
      displayName: String(docData.displayName || 'Kaptan'),
      telegramId: String(docData.telegramId || ''),
      telegramUsername: String(docData.telegramUsername || ''),
      balance: Number(docData.balance || 0),
      netWorth: calculateNetWorth(visitorState),
      fishCount: Number(docData.fishCount || visitorState.fish.length),
      tankLevel: Number(docData.tankLevel || 1),
      rank: 0,
    };
    setVisitingMeta(meta);
    setVisitingSave(visitorState);
    setScreenState('playing');
    return meta;
  }, []);

  const handleVisitPlayer = useCallback(
    async (targetUid: string) => {
      // Close overlays immediately so switching aquariums feels instant!
      setMarketOpen(false);
      setLeaderboardOpen(false);
      setPlayersOpen(false);
      setActiveTab('none');
      setFeedMode(false);
      setDecorEditMode(false);
      setSelectedFishUid(null);

      const cached = getCachedOnlinePlayer(targetUid);
      if (cached) {
        const meta = applyVisitorData(targetUid, cached);
        soundEngine.playBubble(1.1);
        showToast(`${meta.displayName} akvaryumu açıldı!`);
        // Only refresh in background if cache is older than 3 minutes (saves mobile data!)
        if (getCachedOnlinePlayerAgeMs(targetUid) > 180_000) {
          void loadOnlinePlayer(targetUid)
            .then((fresh) => {
              if (fresh && visitingRef.current) applyVisitorData(targetUid, fresh);
            })
            .catch(() => {});
        }
        return;
      }

      showToast('Akvaryum yükleniyor...');
      try {
        const docData = await loadOnlinePlayer(targetUid);
        if (!docData) {
          showToast('Oyuncu akvaryumu bulunamadı.');
          return;
        }
        const meta = applyVisitorData(targetUid, docData);
        soundEngine.playBubble(1.1);
        showToast(`${meta.displayName} akvaryumu açıldı!`);
      } catch (err) {
        showToast(getFriendlyErrorMessage(err, 'Akvaryum yüklenemedi.'));
      }
    },
    [applyVisitorData, showToast]
  );

  const handleExitVisitor = useCallback(() => {
    setVisitingSave(null);
    setVisitingMeta(null);
    setSelectedFishUid(null);
    soundEngine.playTap();
  }, []);

  // Ensure offline hunger & egg timers ALWAYS advance even while tab/app is closed or backgrounded
  useEffect(() => {
    const flushTimestamp = () => {
      const now = Date.now();
      const current = saveRef.current;
      const deltaMs = Math.max(0, now - (current.lastTickAt || now));
      const next = deltaMs >= 1000 ? applyRealTimeElapsed(current, deltaMs, now).state : current;
      saveRef.current = next;
      saveGameSync(next);
      flushSaveSync();
    };
    const handleVisibility = () => {
      if (document.hidden) {
        flushTimestamp();
        return;
      }
      const now = Date.now();
      const deltaMs = now - saveRef.current.lastTickAt;
      if (deltaMs > 5000) {
        const res = applyRealTimeElapsed(saveRef.current, deltaMs, now);
        setSave(res.state);
        if (res.starved.length > 0) {
          soundEngine.playFishDied();
          showToast(
            res.starved.length === 1
              ? `${getSpeciesById(res.starved[0].speciesId).name} sen yokken açlıktan öldü!`
              : `${res.starved.length} balık sen yokken açlıktan öldü!`
          );
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushTimestamp);
    window.addEventListener('beforeunload', flushTimestamp);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushTimestamp);
      window.removeEventListener('beforeunload', flushTimestamp);
    };
  }, [showToast]);

  useEffect(() => {
    document.body.dataset.state = screenState;
    sceneRef.current?.setScreenState(screenState);
  }, [screenState]);

  const handleEggClickInWorld = useCallback(
    (eggUid: string) => {
      if (visitingRef.current) return;
      const target = saveRef.current.eggs.find((e) => e.uid === eggUid);
      if (!target) return;
      if (saveRef.current.eggs.filter((e) => e.collected).length >= MAX_COLLECTED_EGGS) {
        showToast('Yumurta bölümü dolu. Önce yumurtaları sat veya çatlat.');
        return;
      }
      const sp = getSpeciesById(target.speciesId);
      soundEngine.playEggCollect();
      setSave((prev) =>
        trackMissionProgress(
          {
            ...prev,
            eggs: prev.eggs.map((e) => (e.uid === eggUid ? { ...e, collected: true } : e)),
          },
          'egg',
          1
        )
      );
      showToast(`${sp.name} yumurtası toplandı (${formatCoins(target.value)})! Yumurtalar bölümüne eklendi.`);
    },
    [showToast]
  );

  const handleCarcassClick = useCallback(
    (carcassUid: string) => {
      if (visitingRef.current) return;
      const res = discardCarcass(saveRef.current, carcassUid);
      if (!res.ok) return;
      const bonus = 15;
      setSave(trackMissionProgress({ ...res.state, balance: res.state.balance + bonus }, 'clean', 1));
      soundEngine.playCoin();
      showToast(`Ölü balık temizlendi! (+${formatCoins(bonus)})`);
    },
    [showToast]
  );

  const handlePearlClick = useCallback(() => {
    if (visitingRef.current) return;
    const reward = getTreasurePearlValue(saveRef.current);
    setSave((prev) =>
      trackMissionProgress(
        {
          ...prev,
          balance: prev.balance + reward,
          totalPearlsCollected: (prev.totalPearlsCollected ?? 0) + 1,
        },
        'pearl',
        1
      )
    );
    soundEngine.playCoin();
    showToast(`Altın inci! +${formatCoins(reward)}`);
  }, [showToast]);

  const handleFishClickInWorld = useCallback((fishUid: string) => {
    soundEngine.playBubble(1.2);
    setSelectedFishUid((prev) => (prev === fishUid ? null : fishUid));
  }, []);

  const handleWaterTapFeed = useCallback((): string | null => {
    if (visitingRef.current) return null;
    // Only drop food when the user explicitly turns ON the Yem Kabı (feed bowl) toggle!
    if (!feedModeRef.current) return null;
    const current = saveRef.current;
    const res = consumeFoodUnit(current, current.selectedFoodId);
    if (!res.ok) {
      showToast(res.error);
      return null;
    }
    setSave(trackMissionProgress(res.state, 'feed', 1));
    soundEngine.playFeedPlop();
    return res.food.id;
  }, [showToast]);

  const handleFishFedWithFood = useCallback((fishUid: string, foodId: string) => {
    setSave((prev) => feedFishWithFood(prev, fishUid, foodId));
  }, []);

  const handleSharkAttack = useCallback(
    (sharkUid: string, targetUid: string) => {
      if (visitingRef.current) return;
      soundEngine.playBite();
      const shark = saveRef.current.fish.find((f) => f.uid === sharkUid);
      const tgt = saveRef.current.fish.find((f) => f.uid === targetUid);
      if (!shark || !tgt) return;

      const res = applySharkAttack(saveRef.current, sharkUid, targetUid);
      setSave(res.state);

      if (res.killed) {
        soundEngine.playFishDied();
        setSelectedFishUid((prev) => (prev === tgt.uid ? null : prev));
        showToast(
          `${getSpeciesById(shark.speciesId).name}, ${getSpeciesById(tgt.speciesId).name} balığını yedi! Kalanı çöpe at.`
        );
      }
    },
    [showToast]
  );

  const handleFishFight = useCallback(
    (attackerUid: string, victimUid: string) => {
      if (visitingRef.current) return;
      const res = applyFishFightDamage(saveRef.current, attackerUid, victimUid);
      setSave(res.state);
      if (res.killed) {
        soundEngine.playFishDied();
        setSelectedFishUid((prev) => (prev === victimUid ? null : prev));
        showToast(`${getSpeciesById(res.killed.speciesId).name} kavgada ağır yaralanıp öldü!`);
      }
    },
    [showToast]
  );

  const handleDecorSelectInWorld = useCallback((decorId: string | null) => {
    setSelectedDecorId(decorId);
  }, []);

  const handleDecorMoveInWorld = useCallback((decorId: string, x: number, z: number, rotY: number) => {
    setSave((prev) => ({
      ...prev,
      decorTransforms: {
        ...(prev.decorTransforms ?? {}),
        [decorId]: { x, z, rotY },
      },
    }));
  }, []);

  const handleToggleDecorEditMode = useCallback((next?: boolean, decorId?: string) => {
    soundEngine.playTap();
    setDecorEditMode((prev) => {
      const enabled = next ?? !prev;
      if (enabled) {
        setActiveTab('none');
        setFeedMode(false);
        setSelectedFishUid(null);
        setSelectedDecorId(decorId ?? saveRef.current.activeDecorIds[0] ?? null);
      } else {
        setSelectedDecorId(null);
      }
      return enabled;
    });
  }, []);

  const handleNudgeDecor = useCallback((decorId: string, dx: number, dz: number, dRotY = 0) => {
    soundEngine.playTap();
    setSave((prev) => {
      const def = getDecorById(decorId);
      const tier = getTankTier(prev.tankLevel);
      const cur = prev.decorTransforms?.[decorId] ?? { x: def.defaultX, z: def.defaultZ, rotY: 0 };
      const limitX = Math.max(4, tier.worldHalfWidth - 2.2);
      const nextX = Math.max(-limitX, Math.min(limitX, Number((cur.x + dx).toFixed(2))));
      const nextZ = Math.max(-4.6, Math.min(3.0, Number((cur.z + dz).toFixed(2))));
      const nextRotY = cur.rotY + dRotY;
      return {
        ...prev,
        decorTransforms: {
          ...(prev.decorTransforms ?? {}),
          [decorId]: { x: nextX, z: nextZ, rotY: nextRotY },
        },
      };
    });
  }, []);

  const handleResetDecorTransform = useCallback((decorId: string) => {
    soundEngine.playTap();
    const cur = saveRef.current;
    const next = { ...(cur.decorTransforms ?? {}) };
    delete next[decorId];
    persistNow({ ...cur, decorTransforms: next });
  }, [persistNow]);

  // Mount flat-2D-camera 3D aquarium ONLY after LoadingScreen's 3D dolphin disposes (strictly 1 WebGL context!)
  useEffect(() => {
    if (showLoading) return;
    const container = mountRef.current;
    if (!container) return;
    let ctrl: Aquarium3DController | null = null;
    try {
      ctrl = createAquarium3D(
        container,
        {
          onFishClick: handleFishClickInWorld,
          onEggClick: handleEggClickInWorld,
          onCarcassClick: handleCarcassClick,
          onWaterTapFeed: handleWaterTapFeed,
          onFishFedWithFood: handleFishFedWithFood,
          onSharkAttack: handleSharkAttack,
          onFishFight: handleFishFight,
          onDecorSelect: handleDecorSelectInWorld,
          onDecorMove: handleDecorMoveInWorld,
          onPearlClick: handlePearlClick,
        },
        saveRef.current.fish,
        saveRef.current.eggs,
        saveRef.current.carcasses,
        saveRef.current.activeDecorIds,
        saveRef.current.decorTransforms,
        screenRef.current
      );
    } catch (e) {
      console.error('3D scene failed to init', e);
      setSceneFailed(true);
      return;
    }
    if (!ctrl) {
      setSceneFailed(true);
      return;
    }
    sceneRef.current = ctrl;
    // Immediately apply saved tank size, theme, light mode, and entities on scene mount
    // (fixes tank visually reverting to small Level 1 after every page reload!).
    const curSceneSave = saveRef.current;
    const initTier = getTankTier(curSceneSave.tankLevel);
    const initTheme = getTankThemeById(curSceneSave.activeThemeId);
    ctrl.setTankBounds(initTier.worldHalfWidth, initTier.maxY);
    ctrl.setThemeColors(initTheme.sceneBg, initTheme.wallBg);
    ctrl.setOwnerAggression(getOwnerAggression(curSceneSave));
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [
    showLoading,
    handleEggClickInWorld,
    handleCarcassClick,
    handlePearlClick,
    handleFishClickInWorld,
    handleWaterTapFeed,
    handleFishFedWithFood,
    handleSharkAttack,
    handleFishFight,
    handleDecorSelectInWorld,
    handleDecorMoveInWorld,
  ]);

  // Throttle background 3D frame rate when any full-screen modal is open to save battery & eliminate mobile lag
  useEffect(() => {
    const modalOpen =
      !raidBattleOn &&
      (activeTab !== 'none' ||
        Boolean(activeCase) ||
        wheelOpen ||
        rewardsOpen ||
        miniGameOpen ||
        adminOpen ||
        marketOpen ||
        leaderboardOpen ||
        playersOpen);
    sceneRef.current?.setThrottled(modalOpen);
  }, [
    raidBattleOn,
    activeTab,
    activeCase,
    wheelOpen,
    rewardsOpen,
    miniGameOpen,
    adminOpen,
    marketOpen,
    leaderboardOpen,
    playersOpen,
  ]);

  const activeSceneSave = visitingSave ?? save;

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.syncFish(activeSceneSave.fish);
  }, [showLoading, activeSceneSave.fish]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.setOwnerAggression(getOwnerAggression(activeSceneSave));
  }, [showLoading, activeSceneSave]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.syncEggs(activeSceneSave.eggs);
  }, [showLoading, activeSceneSave.eggs]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.syncCarcasses(activeSceneSave.carcasses);
  }, [showLoading, activeSceneSave.carcasses]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.syncDecorations(activeSceneSave.activeDecorIds, activeSceneSave.decorTransforms);
  }, [showLoading, activeSceneSave.activeDecorIds, activeSceneSave.decorTransforms]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.setDecorEditMode(visitingSave ? false : decorEditMode, visitingSave ? null : selectedDecorId);
  }, [showLoading, visitingSave, decorEditMode, selectedDecorId]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.setFeedMode(visitingSave ? false : feedMode);
  }, [showLoading, visitingSave, feedMode]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.setVisitorMode(Boolean(visitingSave));
  }, [showLoading, visitingSave]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.setEnemyHighlight(raidBattleOn && Boolean(visitingSave));
  }, [showLoading, raidBattleOn, visitingSave]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.setSelectedFish(selectedFishUid);
  }, [showLoading, selectedFishUid]);

  useEffect(() => {
    if (showLoading) return;
    sceneRef.current?.setLightMode(lightMode);
  }, [showLoading, lightMode]);

  useEffect(() => {
    if (showLoading) return;
    const tier = getTankTier(activeSceneSave.tankLevel);
    sceneRef.current?.setTankBounds(tier.worldHalfWidth, tier.maxY);
  }, [showLoading, activeSceneSave.tankLevel]);

  useEffect(() => {
    if (showLoading) return;
    const theme = getTankThemeById(activeSceneSave.activeThemeId);
    sceneRef.current?.setThemeColors(theme.sceneBg, theme.wallBg);
  }, [showLoading, activeSceneSave.activeThemeId]);

  // Keep the 3D scene rendering at all times to avoid black screens on mobile.
  useEffect(() => {
    sceneRef.current?.setSuspended(false);
  }, []);

  useEffect(() => {
    sceneRef.current?.setQualityMode(save.qualityMode ?? 'auto');
  }, [save.qualityMode]);

  // Real-time Wall-Clock Hunger Tick (every 10 seconds based on exact Date.now() delta!)
  useEffect(() => {
    if (screenState !== 'playing' || visitingSave) return;
    const timer = window.setInterval(() => {
      const current = saveRef.current;
      const now = Date.now();
      const deltaMs = now - current.lastTickAt;
      if (deltaMs < 1000) return;
      const res = applyRealTimeElapsed(current, deltaMs, now);
      setSave(res.state);
      if (res.starved.length > 0) {
        soundEngine.playFishDied();
        setSelectedFishUid((prev) => (res.starved.some((d) => d.uid === prev) ? null : prev));
        showToast(
          res.starved.length === 1
            ? `${getSpeciesById(res.starved[0].speciesId).name} açlıktan öldü! Tıklayıp çöpe at.`
            : `${res.starved.length} balık açlıktan öldü! Tıklayıp çöpe at.`
        );
      }
    }, 10000);
    return () => clearInterval(timer);
  }, [screenState, visitingSave, showToast]);

  // Live passive income clock (updates HUD every 4s so player sees earnings grow smoothly)
  useEffect(() => {
    if (screenState !== 'playing') return;
    const tId = window.setInterval(() => setIncomeClock(Date.now()), 4000);
    return () => clearInterval(tId);
  }, [screenState]);

  const pendingIncome = useMemo(
    () => getPendingPassiveIncome(save, incomeClock),
    [save, incomeClock]
  );

  const claimableRewardsCount = useMemo(
    () => getClaimableRewardsCount(save, incomeClock),
    [save, incomeClock]
  );

  const handleClaimDailyReward = useCallback(() => {
    const res = claimDailyReward(saveRef.current);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    soundEngine.playCoin();
    showToast(`${res.streak}. Gün ödülü: +${formatCoins(res.tier.cash)}${res.tier.freeSpins ? ` +${res.tier.freeSpins} SPIN` : ''}!`);
  }, [persistNow, showToast]);

  const handleClaimMission = useCallback(
    (missionId: string) => {
      const res = claimDailyMission(saveRef.current, missionId);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      soundEngine.playCoin();
      showToast(`Görev ödülü: +${formatCoins(res.rewardCash)}!`);
    },
    [persistNow, showToast]
  );

  const handleBuyProductionUnit = useCallback(
    (unitId: ProductionUnitId) => {
      const now = Date.now();
      const res = buyProductionUnit(saveRef.current, unitId, now);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      setIncomeClock(now);
      showToast(`Üretim tesisi Lv.${res.newLevel} aktif! (-${formatCoins(res.price)})`);
    },
    [persistNow, showToast]
  );

  const handleClaimProduction = useCallback(() => {
    const now = Date.now();
    const res = claimProductionIncome(saveRef.current, now);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    setIncomeClock(now);
    soundEngine.playCoin();
    showToast(
      res.tax > 0
        ? `Üretim geliri: +${formatCoins(res.earned)} · Günlük vergi: -${formatCoins(res.tax)}`
        : `Üretim geliri toplandı: +${formatCoins(res.earned)}`
    );
  }, [persistNow, showToast]);

  const handleClaimCollectionMilestone = useCallback(
    (milestoneId: string) => {
      const res = claimCollectionMilestone(saveRef.current, milestoneId);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      setSave(res.state);
      soundEngine.playCoin();
      showToast(`Koleksiyon ödülü: +${formatCoins(res.rewardCash)}!`);
    },
    [showToast]
  );

  const handleLogin = useCallback(
    (name: string) => {
      requestLandscapeLock();
      const prof = createLocalProfile(name);
      saveProfilePermanent(prof);
      setSave((prev) => ({ ...prev, profile: prof, lastTickAt: Date.now() }));
      setScreenState('playing');
      soundEngine.playBubble(1.1);
      showToast(`Hoş geldin, ${prof.name}! Akvaryumun kalıcı kaydedildi.`);
    },
    [showToast]
  );

  const handleLinkTelegramAccount = useCallback(
    async (telegramIdRaw: string): Promise<boolean> => {
      const cleanId = telegramIdRaw.replace(/^tg_/i, '').replace(/[^\d]/g, '').slice(0, 24);
      if (!cleanId || cleanId.length < 4) {
        showToast('Geçerli bir Telegram ID gir (en az 4 rakam).');
        return false;
      }
      const targetUid = `tg_${cleanId}`;
      try {
        const cloudDoc = await loadOnlinePlayer(targetUid);
        const prof = createTelegramLinkProfile(
          cleanId,
          cloudDoc ? String(cloudDoc.displayName || '') : undefined,
          cloudDoc ? String(cloudDoc.telegramUsername || '') : undefined
        );
        if (!prof) {
          showToast('Geçersiz Telegram ID.');
          return false;
        }
        saveProfilePermanent(prof);
        setOnlineUid(targetUid);
        if (cloudDoc) {
          const merged = mergeOnlineDocIntoSave(createInitialSaveState(prof), cloudDoc, { preferCloud: true });
          merged.profile = prof;
          lastSyncedFingerprintRef.current = computeSyncFingerprint(merged);
          setSave(merged);
          showToast(`Telegram hesabına bağlanıldı! (${prof.name})`);
        } else {
          const next = { ...createInitialSaveState(prof), profile: prof, lastTickAt: Date.now() };
          lastSyncedFingerprintRef.current = '';
          setSave(next);
          await saveOnlinePlayerState(targetUid, next);
          lastSyncedFingerprintRef.current = computeSyncFingerprint(next);
          showToast('Telegram ID kaydedildi ve yeni bulut hesabı oluşturuldu!');
        }
        cloudReadyRef.current = true;
        setScreenState('playing');
        soundEngine.playCoin();
        return true;
      } catch (err) {
        showToast(getFriendlyErrorMessage(err, 'Telegram hesabına bağlanılamadı.'));
        return false;
      }
    },
    [showToast]
  );

  const handleStarCatchComplete = useCallback(
    (rewardCash: number, bonusFoodQty: number, score: number, gameLabel?: string) => {
      setSave((prev) => ({
        ...prev,
        balance: prev.balance + Math.max(0, Math.round(rewardCash)),
        foodInventory: {
          ...prev.foodInventory,
          ...(bonusFoodQty > 0
            ? { food_krill: (prev.foodInventory.food_krill ?? 0) + bonusFoodQty }
            : {}),
        },
      }));
      soundEngine.playCoin();
      showToast(
        `${gameLabel || 'Mini Oyun'} (${score} puan): +${formatCoins(rewardCash)}${bonusFoodQty > 0 ? ` · Krill x${bonusFoodQty}` : ''}`
      );
    },
    [showToast]
  );

  const handleToggleHideTelegram = useCallback((hidden: boolean) => {
    setSave((prev) => {
      if (!prev.profile) return prev;
      return {
        ...prev,
        profile: {
          ...prev.profile,
          hideTelegram: hidden,
        },
      };
    });
  }, []);

  // Admin God Mode Handlers (strictly gated behind isAdmin!)
  const handleAdminAddSelfMoney = useCallback(
    (amount: number) => {
      if (!isAdmin) return;
      const safe = Math.max(0, Math.round(amount));
      setSave((prev) => ({ ...prev, balance: Math.max(0, prev.balance + safe) }));
      soundEngine.playCoin();
      showToast(`God Mode: +${formatCoins(safe)} eklendi.`);
    },
    [isAdmin, showToast]
  );

  const handleAdminSetSelfMoney = useCallback(
    (amount: number) => {
      if (!isAdmin) return;
      const safe = Math.max(0, Math.round(amount));
      setSave((prev) => ({ ...prev, balance: safe }));
      soundEngine.playCoin();
      showToast(`God Mode: Bakiye ${formatCoins(safe)} yapıldı.`);
    },
    [isAdmin, showToast]
  );

  const handleAdminAddSelfFish = useCallback(
    (speciesId: string) => {
      if (!isAdmin) return;
      const res = addCaseFishWithAutoStorage(saveRef.current, speciesId);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      setSave(res.state);
      soundEngine.playHatch();
      showToast(`God Mode: ${getSpeciesById(speciesId).name} eklendi!`);
    },
    [isAdmin, showToast]
  );

  const handleAdminRefillFreeSpins = useCallback(() => {
    if (!isAdmin) return;
    setSave((prev) => ({
      ...prev,
      wheelFreeSpins: 10,
      wheelSpinsUsedInWindow: 0,
      wheelWindowStartAt: Date.now(),
    }));
    soundEngine.playCoin();
    showToast('God Mode: 10 bedava çark hakkı dolduruldu!');
  }, [isAdmin, showToast]);

  const handleAdminHealAndFeedAll = useCallback(() => {
    if (!isAdmin) return;
    setSave((prev) => ({
      ...prev,
      carcasses: [],
      fish: prev.fish.map((f) => ({
        ...f,
        hunger: 100,
        hp: getSpeciesById(f.speciesId).maxHp,
      })),
    }));
    soundEngine.playBubble(1.3);
    showToast('God Mode: Tüm balıklar iyileştirildi ve doyuruldu!');
  }, [isAdmin, showToast]);

  const handleAdminUnlockAllMax = useCallback(() => {
    if (!isAdmin) return;
    const maxTank = TANK_UPGRADES[TANK_UPGRADES.length - 1]?.level ?? 5;
    const maxStorage = STORAGE_UPGRADES[STORAGE_UPGRADES.length - 1]?.level ?? 5;
    const allThemes = TANK_THEMES.map((th) => th.id);
    const allDecorIds = DECOR_CATALOG.map((d) => d.id);
    const prev = saveRef.current;
    persistNow({
      ...prev,
      tankLevel: maxTank,
      storageLevel: maxStorage,
      ownedThemeIds: Array.from(new Set([...(prev.ownedThemeIds ?? []), ...allThemes])),
      ownedDecorIds: Array.from(new Set([...prev.ownedDecorIds, ...allDecorIds])),
    });
    showToast('God Mode: Maks tank, depo, tema ve dekorlar açıldı!');
  }, [isAdmin, persistNow, showToast]);

  const handleAdminTestFreeCase = useCallback(
    (caseId: string) => {
      if (!isAdmin) return;
      const result = createCaseOpening(caseId);
      lastCaseFishUidRef.current = null;
      setAdminOpen(false);
      setActiveCase(result);
      soundEngine.playClick();
      showToast(`God Mode: ${getCaseById(caseId).name} ücretsiz açılıyor!`);
    },
    [isAdmin, showToast]
  );

  const handleAdminResetSelf = useCallback(
    (scope: AdminResetScope) => {
      if (!isAdmin) return;
      const now = Date.now();
      setSave((prev) => {
        switch (scope) {
          case 'production':
            return { ...prev, productionLevels: {}, productionLastClaimAt: now };
          case 'upgrades':
            return { ...prev, upgrades: {} };
          case 'tank_storage_themes':
            return {
              ...prev,
              tankLevel: 1,
              storageLevel: 1,
              ownedThemeIds: ['ocean_blue'],
              activeThemeId: 'ocean_blue',
            };
          case 'decor':
            return {
              ...prev,
              ownedDecorIds: [],
              activeDecorIds: [],
              decorTransforms: {},
            };
          case 'foods':
            return {
              ...prev,
              foodInventory: {},
              selectedFoodId: 'food_basic',
            };
          case 'tank_fish':
            return {
              ...prev,
              fish: [],
              eggs: [],
              carcasses: [],
            };
          case 'stored_fish':
            return {
              ...prev,
              storedFish: [],
            };
          case 'missions_collections':
            return {
              ...prev,
              missionDay: null,
              missionProgress: {},
              missionClaimed: [],
              lastDailyRewardDay: null,
              dailyRewardStreak: 0,
              discoveredSpeciesIds: [],
              claimedCollectionIds: [],
            };
          case 'balance':
            return { ...prev, balance: 0 };
          case 'full_account': {
            const fresh = createInitialSaveState(prev.profile);
            return {
              ...fresh,
              language: prev.language,
              muted: prev.muted,
              qualityMode: prev.qualityMode,
              lastTickAt: now,
              lastIncomeClaimAt: now,
              productionLastClaimAt: now,
            };
          }
          default:
            return prev;
        }
      });
      soundEngine.playTap();
      const labels: Record<AdminResetScope, string> = {
        production: 'Para üretimi sıfırlandı.',
        upgrades: 'Yükseltmeler sıfırlandı.',
        tank_storage_themes: 'Tank, depo ve temalar sıfırlandı.',
        decor: 'Tüm akvaryum dekorları silindi.',
        foods: 'Tüm yemler sıfırlandı.',
        tank_fish: 'Akvaryumdaki tüm balıklar silindi.',
        stored_fish: 'Depodaki tüm balıklar silindi.',
        missions_collections: 'Görev ve koleksiyonlar sıfırlandı.',
        balance: 'Bakiye $0 yapıldı.',
        full_account: 'Hesap tamamen baştan başlatıldı.',
      };
      showToast(`God Mode: ${labels[scope]}`);
    },
    [isAdmin, showToast]
  );

  const handleAdminRemoveSelfFish = useCallback(
    (fishUid: string, fromStorage: boolean) => {
      if (!isAdmin) return;
      setSave((prev) =>
        fromStorage
          ? { ...prev, storedFish: (prev.storedFish ?? []).filter((f) => f.uid !== fishUid) }
          : {
              ...prev,
              fish: prev.fish.filter((f) => f.uid !== fishUid),
              eggs: prev.eggs.filter((e) => e.parentFishUid !== fishUid),
            }
      );
      soundEngine.playTap();
      showToast('God Mode: Balık silindi.');
    },
    [isAdmin, showToast]
  );

  const handleAdminRemoveSelfDecor = useCallback(
    (decorId: string) => {
      if (!isAdmin) return;
      setSave((prev) => {
        const nextTransforms = { ...(prev.decorTransforms ?? {}) };
        delete nextTransforms[decorId];
        return {
          ...prev,
          ownedDecorIds: prev.ownedDecorIds.filter((id) => id !== decorId),
          activeDecorIds: prev.activeDecorIds.filter((id) => id !== decorId),
          decorTransforms: nextTransforms,
        };
      });
      soundEngine.playTap();
      showToast('God Mode: Eşya/dekor silindi.');
    },
    [isAdmin, showToast]
  );

  const startGame = useCallback(() => {
    requestLandscapeLock();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setScreenState('playing');
    soundEngine.playBubble(1.1);
  }, []);

  const handleBuyFood = (foodId: string) => {
    const res = buyFoodPack(saveRef.current, foodId);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    soundEngine.playCoin();
    showToast(`${res.food.name} x${res.food.packQty} alındı!`);
  };

  const handleBuyFish = (speciesId: string) => {
    const res = buyFish(saveRef.current, speciesId);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    soundEngine.playBubble(1.3);
    const spName = getSpeciesById(speciesId).name;
    if (res.placement === 'swapped' && res.swappedOut) {
      const oldName = getSpeciesById(res.swappedOut.speciesId).name;
      showToast(`${spName} akvaryuma eklendi! ${oldName} depoya taşındı.`);
    } else if (res.placement === 'storage') {
      showToast(`Akvaryum dolu: ${spName} otomatik depoya düştü!`);
    } else {
      showToast(`${spName} akvaryuma eklendi!`);
    }
  };

  const handleSellFish = (fishUid: string) => {
    const res = sellFish(saveRef.current, fishUid);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    if (selectedFishUid === fishUid) setSelectedFishUid(null);
    soundEngine.playCoin();
    showToast(`${res.species.name} satıldı: +${formatCoins(res.earned)}`);
  };

  const handleBuyDecor = (decorId: string) => {
    const res = buyDecor(saveRef.current, decorId);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    soundEngine.playCoin();
    showToast('Eşya akvaryuma yerleştirildi!');
  };

  const handleSellDecor = (decorId: string) => {
    const decor = getDecorById(decorId);
    const res = sellDecor(saveRef.current, decorId);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    if (selectedDecorId === decorId) setSelectedDecorId(null);
    soundEngine.playCoin();
    showToast(`${decor.name} satıldı: +${formatCoins(res.earned)}`);
  };

  const handleClaimIncome = useCallback(() => {
    const now = Date.now();
    const res = claimPassiveIncome(saveRef.current, now);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    setIncomeClock(now);
    soundEngine.playCoin();
    showToast(
      res.tax > 0
        ? `Akvaryum geliri: +${formatCoins(res.earned)} · Günlük vergi: -${formatCoins(res.tax)}`
        : `Akvaryum geliri toplandı: +${formatCoins(res.earned)}`
    );
  }, [persistNow, showToast]);

  const handleTradeUp = useCallback(
    (fishUids: string[]): TradeUpResult => {
      if (visitingRef.current) {
        return { ok: false, error: 'Ziyaret sırasında takas yapılamaz.' };
      }
      const res = createTradeUp(saveRef.current, fishUids);
      if (!res.ok) {
        showToast(res.error);
        return res;
      }
      persistNow(res.state);
      setSelectedFishUid((prev) => (prev && fishUids.includes(prev) ? null : prev));
      if (res.species.rarity === 'epic' || res.species.rarity === 'legendary' || res.species.rarity === 'gold') {
        showToast(
          `Takas tamamlandı: ${res.species.name} (${formatCoins(res.outputValue)})${
            res.placement === 'storage' ? ' depoya eklendi' : ''
          }`
        );
      }
      return res;
    },
    [persistNow, showToast]
  );

  const handleOpenCase = (caseId: string) => {
    const caseDef = getCaseById(caseId);
    if (saveRef.current.balance < caseDef.price) {
      showToast('Kasa açmak için yeterli bakiye yok.');
      return;
    }
    const cur = saveRef.current;
    const result = createCaseOpening(caseId, Math.random, cur.totalCasesOpened);
    lastCaseFishUidRef.current = null;
    soundEngine.playClick();
    persistNow(
      trackMissionProgress(
        {
          ...cur,
          balance: cur.balance - caseDef.price,
          totalCasesOpened: cur.totalCasesOpened + 1,
        },
        'case',
        1
      )
    );
    setActiveCase(result);
  };

  const handleClaimFood = (foodId: string, qty: number) => {
    const f = getFoodById(foodId);
    const cur = saveRef.current;
    persistNow({
      ...cur,
      foodInventory: { ...cur.foodInventory, [f.id]: (cur.foodInventory[f.id] ?? 0) + qty },
      selectedFoodId: f.id,
    });
  };

  const handleAddCaseFishWinner = (speciesId: string, rolledSellPrice?: number) => {
    const sp = getSpeciesById(speciesId);
    const res = addCaseFishWithAutoStorage(saveRef.current, speciesId, Math.random, rolledSellPrice);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    lastCaseFishUidRef.current = res.fish.uid;
    persistNow(res.state);
    if (sp.rarity === 'epic' || sp.rarity === 'legendary' || sp.rarity === 'gold') {
      if (res.placement === 'storage') {
        showToast(`Akvaryum dolu: ${sp.name} depoya eklendi!`);
      } else {
        showToast(`Kasadan çıkan ${sp.name} akvaryuma eklendi!`);
      }
    }
  };

  const handleParkPendingFish = (speciesId: string, rolledSellPrice?: number) => {
    const sp = getSpeciesById(speciesId);
    const res = parkPendingFish(saveRef.current, speciesId, rolledSellPrice);
    persistNow(res.state);
    showToast(`${sp.name} bekleme listesine alındı! Akvaryum sekmesinden alabilir veya satabilirsin.`);
  };

  const handleSellPendingFishNow = (speciesId: string, _rolledSellPrice?: number) => {
    const sp = getSpeciesById(speciesId);
    if (isMarketOnlySpecies(speciesId, 'case')) {
      showToast('Bu nadir balık oyunun kendisine satılamaz, sadece online pazarda satılabilir!');
      return;
    }
    const earn = Math.max(1, Math.round(sp.sellPrice));
    const cur = saveRef.current;
    persistNow({
      ...cur,
      balance: cur.balance + earn,
      totalFishSold: cur.totalFishSold + 1,
      bestDropValue: Math.max(cur.bestDropValue, earn),
    });
    showToast(`${sp.name} satıldı: +${formatCoins(earn)}`);
  };

  const handleQuickSellLastFish = (speciesId: string) => {
    const fishUid = lastCaseFishUidRef.current;
    if (!fishUid) {
      showToast('Satılacak balık bulunamadı.');
      return;
    }
    const inTank = saveRef.current.fish.find((f) => f.uid === fishUid);
    const inStorage = !inTank ? (saveRef.current.storedFish ?? []).find((f) => f.uid === fishUid) : undefined;
    const target = inTank ?? inStorage;
    if (!target) {
      showToast('Bu balık zaten taşındı veya satıldı.');
      return;
    }
    if (isMarketOnlyFish(target)) {
      showToast('Bu nadir balık oyunun kendisine satılamaz, sadece online pazarda satılabilir!');
      return;
    }
    const res = inTank ? sellFish(saveRef.current, fishUid) : sellStoredFish(saveRef.current, fishUid);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    lastCaseFishUidRef.current = null;
    persistNow(res.state);
    soundEngine.playCoin();
    const sp = getSpeciesById(speciesId);
    showToast(`${sp.name} satıldı: +${formatCoins(res.earned)}`);
  };

  const handleSellEgg = (eggUid: string) => {
    const res = sellEgg(saveRef.current, eggUid);
    if (!res.ok) return;
    persistNow(trackMissionProgress(res.state, 'egg', 1));
    soundEngine.playCoin();
    showToast(`${res.species.name} yumurtası satıldı: +${formatCoins(res.earned)}`);
  };

  const handleSellAllEggs = () => {
    const res = sellAllEggs(saveRef.current);
    if (res.count === 0) return;
    persistNow(trackMissionProgress(res.state, 'egg', res.count));
    soundEngine.playCoin();
    showToast(`${res.count} yumurta satıldı: +${formatCoins(res.earned)}`);
  };

  const handleHatchEgg = (eggUid: string) => {
    const res = hatchEgg(saveRef.current, eggUid);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    soundEngine.playHatch();
    const spName = getSpeciesById(res.fish.speciesId).name;
    if (res.placement === 'swapped' && res.swappedOut) {
      const oldName = getSpeciesById(res.swappedOut.speciesId).name;
      showToast(`${spName} yumurtadan çıktı! ${oldName} depoya taşındı.`);
    } else if (res.placement === 'storage') {
      showToast(`Akvaryum dolu: ${spName} depoya gönderildi!`);
    } else {
      showToast(`${spName} yumurtadan çıktı!`);
    }
  };

  const handleSetLang = useCallback((nextLang: LangCode) => {
    soundEngine.playTap();
    persistNow({ ...saveRef.current, language: nextLang });
  }, [persistNow]);

  const handleRescueStarterFish = useCallback(() => {
    const res = claimFreeStarterPack(saveRef.current, Math.random, Date.now());
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    soundEngine.playHatch();
    showToast('+5 ücretsiz sade balık akvaryuma eklendi! (12 saatte bir)');
  }, [persistNow, showToast]);

  const handleUpgradeTank = useCallback(() => {
    const res = upgradeTank(saveRef.current);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    showToast(`${getTankTier(res.newLevel).name[lang]} · ${res.maxFish} ${t.fish}!`);
  }, [lang, persistNow, showToast, t.fish]);

  const handleUpgradeStorage = useCallback(() => {
    const res = upgradeStorage(saveRef.current);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    persistNow(res.state);
    showToast(`${getStorageTier(res.newLevel).name[lang]} · ${res.capacity} slot!`);
  }, [lang, persistNow, showToast]);

  const handleMoveToStorage = useCallback(
    (fishUid: string) => {
      const res = moveFishToStorage(saveRef.current, fishUid);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      if (selectedFishUid === fishUid) setSelectedFishUid(null);
      soundEngine.playBubble(0.95);
      showToast(`${res.species.name} depoya taşındı.`);
    },
    [persistNow, selectedFishUid, showToast]
  );

  const handleMoveFromStorage = useCallback(
    (fishUid: string) => {
      const res = moveFishFromStorageToTank(saveRef.current, fishUid);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      soundEngine.playBubble(1.2);
      if (res.swappedOut) {
        showToast(`${res.species.name} akvaryuma alındı! ${getSpeciesById(res.swappedOut.speciesId).name} depoya düştü.`);
      } else {
        showToast(`${res.species.name} akvaryuma alındı!`);
      }
    },
    [persistNow, showToast]
  );

  const handleSellStoredFish = useCallback(
    (fishUid: string) => {
      const res = sellStoredFish(saveRef.current, fishUid);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      soundEngine.playCoin();
      showToast(`${res.species.name} satıldı: +${formatCoins(res.earned)}`);
    },
    [persistNow, showToast]
  );

  const handleClaimPendingFish = useCallback(
    (fishUid: string) => {
      const res = claimPendingFish(saveRef.current, fishUid);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      soundEngine.playBubble(1.25);
      const spName = getSpeciesById(res.fish.speciesId).name;
      showToast(
        res.placement === 'storage'
          ? `${spName} depoya alındı!`
          : `${spName} akvaryuma alındı!`
      );
    },
    [persistNow, showToast]
  );

  const handleSellPendingFish = useCallback(
    (fishUid: string) => {
      const res = sellPendingFish(saveRef.current, fishUid);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      soundEngine.playCoin();
      showToast(`${res.species.name} satıldı: +${formatCoins(res.earned)}`);
    },
    [persistNow, showToast]
  );

  const handleBuyUpgrade = useCallback(
    (id: UpgradeTrackId) => {
      const res = buyUpgrade(saveRef.current, id);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      showToast(`Yükseltme Lv.${res.newLevel} aktif!`);
    },
    [persistNow, showToast]
  );

  const handleSelectTheme = useCallback(
    (themeId: string) => {
      const res = buyOrEquipTheme(saveRef.current, themeId);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistNow(res.state);
      const theme = getTankThemeById(themeId);
      if (res.purchased) {
        soundEngine.playCoin();
        showToast(`${theme.name[lang]} satın alındı ve uygulandı!`);
      } else {
        soundEngine.playTap();
        showToast(`${theme.name[lang]} uygulandı!`);
      }
    },
    [lang, persistNow, showToast]
  );

  const handleWheelRevealWin = useCallback((ticket: WheelSpinTicket) => {
    const prev = saveRef.current;
    if (prev.pendingWheelWin && prev.pendingWheelWin.ticketId === ticket.ticketId) {
      persistNow({
        ...prev,
        balance: prev.balance + prev.pendingWheelWin.winAmount,
        pendingWheelWin: null,
      });
    }
  }, [persistNow]);

  const handleWheelRequestSpin = useCallback(
    (bet: number, useFreeSpin = false): WheelSpinTicket | null => {
      const now = Date.now();
      const res = spinMoneyWheel(saveRef.current, bet, Math.random, now, useFreeSpin);
      if (!res.ok) {
        showToast(res.error);
        return null;
      }
      const ticketId = `wh_${now}_${Math.floor(Math.random() * 1_000_000)}`;
      const pending =
        res.winAmount > 0
          ? {
              ticketId,
              winAmount: res.winAmount,
              bet: res.effectiveBet,
              multiplier: res.multiplier,
            }
          : null;
      // Deduct paid bet immediately (free spins cost $0!) and store 12h window + crash-safe pendingWheelWin
      const prev = saveRef.current;
      persistNow(
        trackMissionProgress(
          {
            ...prev,
            balance: res.usedFreeSpin ? prev.balance : Math.max(0, prev.balance - res.effectiveBet),
            lastWheelMultiplier: res.multiplier,
            lastWheelSpinAt: res.state.lastWheelSpinAt,
            wheelWindowStartAt: res.state.wheelWindowStartAt,
            wheelSpinsUsedInWindow: res.state.wheelSpinsUsedInWindow,
            wheelFreeSpins: res.state.wheelFreeSpins,
            wheelFreeSpinBet: res.state.wheelFreeSpinBet,
            pendingWheelWin: pending,
            totalWheelSpins: (prev.totalWheelSpins ?? 0) + 1,
          },
          'wheel',
          1
        )
      );
      const ticket: WheelSpinTicket = {
        ticketId,
        segmentIndex: res.segmentIndex,
        multiplier: res.multiplier,
        winAmount: res.winAmount,
        bet: res.effectiveBet,
        bonusSpins: res.bonusSpins,
        usedFreeSpin: res.usedFreeSpin,
      };
      if (pending) {
        window.setTimeout(() => {
          handleWheelRevealWin(ticket);
        }, 4400);
      }
      return ticket;
    },
    [showToast, handleWheelRevealWin, persistNow]
  );

  const claimedFishWheelIdsRef = useRef<Set<string>>(new Set());
  const lastFishWheelFishRef = useRef<{ ticketId: string; uid: string } | null>(null);

  const handleFishWheelSpin = useCallback((): FishWheelSpinResult | null => {
    const cur = saveRef.current;
    if (cur.balance < FISH_WHEEL_COST) {
      showToast(`Balık çarkı için en az ${formatCoins(FISH_WHEEL_COST)} gerekli.`);
      return null;
    }
    const res = createFishWheelSpin(cur);
    const nextUpgrades = {
      ...(cur.upgrades ?? {}),
      __fwLoss: res.nextLoss,
      __fwMiss: res.nextMissStreak,
      __fwProfit: res.nextProfit,
      __fwCool: res.nextCooldown,
    } as GameSaveData['upgrades'];
    const next = trackMissionProgress(
      {
        ...cur,
        balance: Math.max(0, cur.balance - FISH_WHEEL_COST),
        upgrades: nextUpgrades,
        totalWheelSpins: (cur.totalWheelSpins ?? 0) + 1,
      },
      'wheel',
      1
    );
    persistNow(next);
    return res;
  }, [persistNow, showToast]);

  const handleFishWheelClaim = useCallback(
    (res: FishWheelSpinResult) => {
      if (claimedFishWheelIdsRef.current.has(res.ticketId)) return;
      claimedFishWheelIdsRef.current.add(res.ticketId);
      const cur = saveRef.current;
      let next: GameSaveData = cur;
      const w = res.winner;
      if (w.kind === 'cash') {
        const amt = Math.max(0, Math.round(w.amount ?? 0));
        if (amt > 0) {
          next = {
            ...cur,
            balance: cur.balance + amt,
            bestDropValue: Math.max(cur.bestDropValue, amt),
          };
          if (amt >= 25_000) {
            showToast(`Balık Çarkı: +${formatCoins(amt)}!`);
          }
        }
      } else if (w.kind === 'food' && w.foodId) {
        const f = getFoodById(w.foodId);
        const qty = Math.max(1, Math.round(w.foodQty ?? 1));
        next = {
          ...cur,
          foodInventory: { ...cur.foodInventory, [f.id]: (cur.foodInventory[f.id] ?? 0) + qty },
          selectedFoodId: f.id,
        };
      } else if (w.kind === 'decor' && w.decorId) {
        const dc = getDecorById(w.decorId);
        const alreadyOwned = cur.ownedDecorIds.includes(dc.id);
        if (!alreadyOwned) {
          next = {
            ...cur,
            ownedDecorIds: [...cur.ownedDecorIds, dc.id],
            activeDecorIds: cur.activeDecorIds.includes(dc.id)
              ? cur.activeDecorIds
              : [...cur.activeDecorIds, dc.id],
            bestDropValue: Math.max(cur.bestDropValue, dc.price),
          };
          if (dc.rarity === 'epic' || dc.rarity === 'legendary' || dc.rarity === 'gold') {
            showToast(`Balık Çarkı: ${dc.name} dekoru akvaryuma eklendi!`);
          }
        } else {
          const fallbackAmt = 5_000;
          next = { ...cur, balance: cur.balance + fallbackAmt };
        }
      } else if (w.kind === 'fish' && w.speciesId) {
        const sp = getSpeciesById(w.speciesId);
        const isHighRarity = sp.rarity === 'epic' || sp.rarity === 'legendary' || sp.rarity === 'gold';
        const placed = addCaseFishWithAutoStorage(cur, w.speciesId);
        if (placed.ok) {
          next = placed.state;
          lastFishWheelFishRef.current = {
            ticketId: res.ticketId,
            uid: placed.fish.uid,
          };
          if (isHighRarity) {
            showToast(
              placed.placement === 'storage'
                ? `Balık Çarkı: ${sp.name} depoya eklendi!`
                : `Balık Çarkı: ${sp.name} akvaryuma eklendi!`
            );
          }
        } else {
          const parked = parkPendingFish(cur, w.speciesId);
          next = parked.state;
          lastFishWheelFishRef.current = {
            ticketId: res.ticketId,
            uid: parked.fish.uid,
          };
          if (isHighRarity) {
            showToast(`Yer dolu: ${sp.name} bekleme listesine eklendi!`);
          }
        }
      }
      if (next !== cur) {
        persistNow(next);
      }
    },
    [persistNow, showToast]
  );

  const handleSellFishWheelReward = useCallback(
    (ticketId: string, speciesId: string): boolean => {
      const ref = lastFishWheelFishRef.current;
      if (!ref || ref.ticketId !== ticketId) {
        showToast('Satılacak balık bulunamadı.');
        return false;
      }
      const cur = saveRef.current;
      const inTank = cur.fish.find((f) => f.uid === ref.uid);
      const inStorage = !inTank ? (cur.storedFish ?? []).find((f) => f.uid === ref.uid) : undefined;
      const inPending = !inTank && !inStorage ? (cur.pendingFish ?? []).find((f) => f.uid === ref.uid) : undefined;
      const target = inTank ?? inStorage ?? inPending;
      if (!target) {
        showToast('Bu balık zaten taşındı veya satıldı.');
        return false;
      }
      if (isMarketOnlyFish(target)) {
        showToast('Bu nadir balık oyunun kendisine satılamaz, sadece online pazarda satılabilir!');
        return false;
      }
      const res = inTank
        ? sellFish(cur, ref.uid)
        : inStorage
        ? sellStoredFish(cur, ref.uid)
        : sellPendingFish(cur, ref.uid);
      if (!res.ok) {
        showToast(res.error);
        return false;
      }
      lastFishWheelFishRef.current = null;
      persistNow(res.state);
      showToast(`${getSpeciesById(speciesId).name} satıldı: +${formatCoins(res.earned)}`);
      return true;
    },
    [persistNow, showToast]
  );

  const handleCycleLightMode = useCallback(() => {
    setLightMode((prev) => {
      const next: AquariumLightMode = prev === 'day' ? 'reef' : prev === 'reef' ? 'night' : 'day';
      showToast(
        next === 'day'
          ? 'Akvaryum Işığı: Günışığı'
          : next === 'reef'
          ? 'Akvaryum Işığı: Resif Mavisi LED'
          : 'Akvaryum Işığı: Gece LED'
      );
      return next;
    });
  }, [showToast]);

  const selectedFish = useMemo(
    () => activeSceneSave.fish.find((f) => f.uid === selectedFishUid) ?? null,
    [activeSceneSave.fish, selectedFishUid]
  );

  const tankPortfolioValue = useMemo(
    () => save.fish.reduce((sum, f) => sum + getFishSellValue(f), 0),
    [save.fish]
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#062133]">
      <div
        ref={mountRef}
        data-testid="aquarium-canvas-mount"
        className="fixed inset-0 w-full h-full"
      />
      {sceneFailed && (
        <div className="fixed inset-0 flex items-center justify-center text-sky-100/70 text-sm">
          3D akvaryum bu cihazda açılamadı. Menüler kullanılabilir.
        </div>
      )}
      {runtimeError && (
        <div className="fixed bottom-2 left-2 right-2 z-[9999] rounded-lg bg-red-900/90 text-white text-xs p-2 max-h-40 overflow-auto">
          {runtimeError}
        </div>
      )}

      {showLoading && (
        <LoadingScreen
          durationMs={2000}
          lang={lang}
          modelFiles={Array.from(
            new Set([
              ...save.fish.map((f) => getSpeciesById(f.speciesId).modelFile),
              ...FISH_CATALOG.map((sp) => sp.modelFile),
            ])
          )}
          onDone={() => setShowLoading(false)}
        />
      )}

      {(screenState === 'login' || screenState === 'title') && (
        <TitleScreen
          profile={save.profile}
          needsLogin={screenState === 'login'}
          lang={lang}
          onSetLang={handleSetLang}
          onLogin={handleLogin}
          onLinkTelegram={handleLinkTelegramAccount}
          onStart={startGame}
        />
      )}

      {screenState === 'playing' && visitingSave && !raidBattleOn && visitingMeta && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-4 py-2.5 rounded-2xl border border-sky-300/45 max-w-[96vw]"
          style={{
            top: 'max(12px, calc(env(safe-area-inset-top) + 8px), calc(var(--tg-top-inset, 0px) + 8px))',
            backgroundColor: 'rgba(5, 22, 36, 0.96)',
            boxShadow: '0 14px 32px rgba(0,0,0,0.55)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 text-sky-300 shrink-0" />
            <div className="min-w-0">
              <div className="font-display font-bold text-xs sm:text-sm text-white truncate">
                {visitingMeta.displayName} {visitingMeta.telegramUsername ? `(@${visitingMeta.telegramUsername})` : ''}
              </div>
              <div className="text-[11px] text-sky-200/80 font-mono-num truncate">
                Ziyaret Modu · {visitingMeta.fishCount} balık · {formatCoins(visitingMeta.netWorth)}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {(save.friendUids ?? []).includes(visitingMeta.uid) ? (
              <span className="px-2.5 py-1.5 rounded-xl bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap">
                <Users className="w-3.5 h-3.5" />
                Arkadaş
              </span>
            ) : pendingSentFriendUids.has(visitingMeta.uid) ? (
              <span className="px-2.5 py-1.5 rounded-xl bg-amber-400/20 border border-amber-300/45 text-amber-200 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap">
                <Clock className="w-3.5 h-3.5" />
                İstek Gitti
              </span>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void handleSendFriendRequest({
                    uid: visitingMeta.uid,
                    displayName: visitingMeta.displayName,
                    telegramUsername: visitingMeta.telegramUsername,
                  })
                }
                className="px-2.5 py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-[#041824] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                İstek Gönder
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPlayersGiftTarget(visitingMeta);
                setPlayersGiftMode('money');
                setPlayersModalTab('friends');
                setPlayersOpen(true);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#041824] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              Para
            </button>
            <button
              type="button"
              onClick={() => {
                setPlayersGiftTarget(visitingMeta);
                setPlayersGiftMode('fish');
                setPlayersModalTab('friends');
                setPlayersOpen(true);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-[#041824] text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Gift className="w-3.5 h-3.5" />
              Hediye
            </button>
            <button
              type="button"
              onClick={handleExitVisitor}
              className="px-2.5 py-1.5 rounded-xl bg-white/12 hover:bg-white/22 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Dön
            </button>
          </div>
        </div>
      )}

      {screenState === 'playing' && raidBattleOn && raidTarget && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[69] flex items-center gap-2 px-3.5 py-2 rounded-2xl border-2 border-red-400/70 max-w-[94vw] pointer-events-none"
          style={{
            top: 'max(12px, calc(env(safe-area-inset-top) + 8px), calc(var(--tg-top-inset, 0px) + 8px))',
            backgroundColor: 'rgba(42, 12, 22, 0.92)',
            boxShadow: '0 12px 30px rgba(0,0,0,0.55)',
          }}
          data-testid="raid-battle-banner"
        >
          <Swords className="w-4 h-4 text-red-300 shrink-0" />
          <div className="min-w-0">
            <div className="font-display font-extrabold text-xs sm:text-sm text-white truncate">
              Saldırı: {raidTarget.displayName}
            </div>
            <div className="text-[10px] text-red-100/90 truncate">
              Senin balıkların mavi, düşman balıkları kırmızı işaretli
            </div>
          </div>
        </div>
      )}

      {screenState === 'playing' && visitingSave && !raidBattleOn && selectedFish && (() => {
        const sp = getSpeciesById(selectedFish.speciesId);
        const r = RARITIES[sp.rarity];
        const value = getFishSellValue(selectedFish);
        return (
          <div
            className="fixed left-1/2 -translate-x-1/2 z-40 rounded-2xl border px-4 py-3 flex items-center gap-3 max-w-[92vw] min-w-[240px]"
            style={{
              bottom: 'max(22px, calc(env(safe-area-inset-bottom) + 14px), calc(var(--tg-bottom-inset, 0px) + 14px))',
              backgroundColor: 'rgba(5, 22, 36, 0.96)',
              borderColor: r.borderTint,
              boxShadow: '0 14px 34px rgba(0,0,0,0.6)',
            }}
          >
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wide" style={{ color: r.color }}>
                {r.label}
              </div>
              <div className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                {selectedFish.nickname || sp.name}
              </div>
              <div className="text-[11px] font-mono-num text-sky-200/80 flex items-center gap-2 mt-0.5">
                <span>
                  {lang === 'en' ? 'Size' : lang === 'az' ? 'Ölçü' : 'Boyut'}: x{selectedFish.growth.toFixed(2)}
                </span>
                <span>·</span>
                <span className="text-amber-300 font-bold">
                  {isMarketOnlyFish(selectedFish)
                    ? (lang === 'en' ? 'Online Market Only' : lang === 'az' ? 'Yalnız Onlayn Bazar' : 'Sadece Online Pazar')
                    : `${lang === 'en' ? 'Value' : lang === 'az' ? 'Dəyər' : 'Değer'}: ${formatCoins(value)}`}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFishUid(null)}
              aria-label={lang === 'en' ? 'Close' : lang === 'az' ? 'Bağla' : 'Kapat'}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })()}

      {screenState === 'playing' && !visitingSave && (
        <HudAndDock
          save={save}
          lang={lang}
          activeTab={activeTab}
          dockHidden={dockHidden}
          feedMode={feedMode}
          lightMode={lightMode}
          selectedFish={selectedFish}
          pendingIncome={pendingIncome}
          claimableRewardsCount={claimableRewardsCount}
          unreadNotificationsCount={unreadInboxCount + incomingFriendReqCount}
          onClaimIncome={handleClaimIncome}
          onOpenRewards={() => setRewardsOpen(true)}
          onSelectTab={(tab) => {
            if (tab !== 'none') {
              setDecorEditMode(false);
              setFeedMode(false);
            }
            setActiveTab(tab);
          }}
          onToggleFeedMode={() => {
            setFeedMode((prev) => {
              const next = !prev;
              if (next) {
                setActiveTab('none');
                setDecorEditMode(false);
              }
              return next;
            });
          }}
          onCycleLightMode={handleCycleLightMode}
          onOpenWheel={() => setWheelOpen(true)}
          onRescueStarterFish={handleRescueStarterFish}
          onUpgradeTank={handleUpgradeTank}
          onUpgradeStorage={handleUpgradeStorage}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectTheme={handleSelectTheme}
          onMoveToStorage={handleMoveToStorage}
          onMoveFromStorage={handleMoveFromStorage}
          onSellStoredFish={handleSellStoredFish}
          onClaimPendingFish={handleClaimPendingFish}
          onSellPendingFish={handleSellPendingFish}
          onToggleDockHidden={() => setDockHidden((p) => !p)}
          onToggleMute={() => setSave((p) => ({ ...p, muted: !p.muted }))}
          onPause={() => setScreenState('paused')}
          onZoomIn={() => sceneRef.current?.zoomIn()}
          onZoomOut={() => sceneRef.current?.zoomOut()}
          onResetZoom={() => sceneRef.current?.resetCamera()}
          onSelectFood={(id) => {
            soundEngine.playTap();
            setSave((p) => ({ ...p, selectedFoodId: id }));
            showToast(`${getFoodById(id).name} ✓`);
          }}
          onBuyFood={handleBuyFood}
          onBuyFish={handleBuyFish}
          onSellFish={handleSellFish}
          onBuyDecor={handleBuyDecor}
          onSellDecor={handleSellDecor}
          onToggleDecor={(id) => persistNow(toggleDecor(saveRef.current, id))}
          onMoveDecor={(decorId) => handleToggleDecorEditMode(true, decorId)}
          onOpenCase={handleOpenCase}
          onTradeUp={handleTradeUp}
          onSellEgg={handleSellEgg}
          onSellAllEggs={handleSellAllEggs}
          onHatchEgg={handleHatchEgg}
          onDiscardCarcass={handleCarcassClick}
          onCloseSelectedFish={() => setSelectedFishUid(null)}
          onOpenMarket={() => setMarketOpen(true)}
          onOpenLeaderboard={() => setLeaderboardOpen(true)}
          onOpenPlayers={() => {
            setPlayersGiftTarget(null);
            setPlayersGiftMode('money');
            setPlayersModalTab('friends');
            setPlayersOpen(true);
          }}
          onOpenMiniGame={() => setMiniGameOpen(true)}
          isAdmin={isAdmin}
          onOpenAdmin={() => setAdminOpen(true)}
        />
      )}

      {screenState === 'playing' && !visitingSave && decorEditMode && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 px-3 py-2.5 rounded-2xl border border-[#38bdf8]/55 max-w-[96vw]"
          style={{
            bottom: 'max(92px, calc(env(safe-area-inset-bottom) + 84px))',
            backgroundColor: 'rgba(5, 22, 36, 0.96)',
            boxShadow: '0 14px 36px rgba(0,0,0,0.6)',
          }}
        >
          <div className="flex items-center justify-between gap-3 w-full text-xs">
            <span className="font-display font-bold text-[#7dd3fc] truncate max-w-[180px]">
              {selectedDecorId ? getDecorById(selectedDecorId).name : 'Sürüklemek için eşyaya dokun'}
            </span>
            <button
              type="button"
              onClick={() => handleToggleDecorEditMode(false)}
              className="px-3 py-1 rounded-xl text-[11px] font-extrabold bg-[#4ade80] text-[#041824] inline-flex items-center gap-1 cursor-pointer shrink-0 active:scale-[0.95]"
            >
              <Check className="w-3.5 h-3.5" />
              Tamam
            </button>
          </div>
          {selectedDecorId && (
            <div className="flex items-center gap-1.5 flex-wrap justify-center">
              <button
                type="button"
                aria-label="Sola taşı"
                onClick={() => handleNudgeDecor(selectedDecorId, -1.2, 0)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer active:scale-[0.94]"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="İleri taşı"
                onClick={() => handleNudgeDecor(selectedDecorId, 0, -0.8)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer active:scale-[0.94]"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Geri taşı"
                onClick={() => handleNudgeDecor(selectedDecorId, 0, 0.8)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer active:scale-[0.94]"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Sağa taşı"
                onClick={() => handleNudgeDecor(selectedDecorId, 1.2, 0)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer active:scale-[0.94]"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Döndür"
                onClick={() => handleNudgeDecor(selectedDecorId, 0, 0, Math.PI / 4)}
                className="h-9 px-2.5 rounded-xl bg-[#0ea5e9]/25 hover:bg-[#0ea5e9]/40 border border-[#38bdf8]/40 text-[#7dd3fc] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-[0.94]"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Döndür
              </button>
              <button
                type="button"
                aria-label="Sıfırla"
                onClick={() => handleResetDecorTransform(selectedDecorId)}
                className="h-9 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sky-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-[0.94]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Sıfırla
              </button>
            </div>
          )}
        </div>
      )}

      {wheelOpen && (
        <MoneyWheelModal
          balance={save.balance}
          lang={lang}
          spinStatus={getWheelSpinStatus(save)}
          fishWheelPity={getFishWheelPityStatus(save)}
          ownedDecorIds={save.ownedDecorIds}
          onRequestSpin={handleWheelRequestSpin}
          onRevealWin={handleWheelRevealWin}
          onRequestFishWheelSpin={handleFishWheelSpin}
          onClaimFishWheelReward={handleFishWheelClaim}
          onSellFishWheelReward={handleSellFishWheelReward}
          onClose={() => setWheelOpen(false)}
        />
      )}

      {activeCase && (
        <CaseOpeningModal
          opening={activeCase}
          balance={save.balance}
          lang={lang}
          isCompletelyFull={isTankAndStorageFull(save)}
          onAddFishToTank={handleAddCaseFishWinner}
          onQuickSellLastFish={handleQuickSellLastFish}
          onParkPendingFish={handleParkPendingFish}
          onSellPendingFishNow={handleSellPendingFishNow}
          onClaimFood={handleClaimFood}
          onOpenMarket={() => {
            setActiveCase(null);
            setMarketOpen(true);
          }}
          onOpenAnother={handleOpenCase}
          onClose={() => setActiveCase(null)}
        />
      )}

      {rewardsOpen && (
        <RewardsModal
          save={save}
          lang={lang}
          onClaimDaily={handleClaimDailyReward}
          onClaimMission={handleClaimMission}
          onBuyProduction={handleBuyProductionUnit}
          onClaimProduction={handleClaimProduction}
          onClaimCollection={handleClaimCollectionMilestone}
          onClose={() => setRewardsOpen(false)}
        />
      )}

      {marketOpen && (
        <MarketplaceModal
          uid={onlineUid}
          save={save}
          lang={lang}
          onEnsurePlayerReady={ensurePlayerReady}
          onRefreshOnlineState={refreshOnlineState}
          onVisitPlayer={(targetUid) => void handleVisitPlayer(targetUid)}
          onToast={showToast}
          onClose={() => setMarketOpen(false)}
        />
      )}

      {leaderboardOpen && (
        <LeaderboardModal
          uid={onlineUid}
          save={save}
          lang={lang}
          pendingSentFriendUids={pendingSentFriendUids}
          onSendFriendRequest={(target) => void handleSendFriendRequest(target)}
          onVisitPlayer={(targetUid) => void handleVisitPlayer(targetUid)}
          onClose={() => setLeaderboardOpen(false)}
        />
      )}

      {playersOpen && (
        <PlayersModal
          uid={onlineUid}
          save={save}
          lang={lang}
          initialTargetPlayer={playersGiftTarget}
          initialGiftMode={playersGiftMode}
          initialTab={playersModalTab}
          liveInboxEvents={inboxEvents}
          pendingSentFriendUids={pendingSentFriendUids}
          onEnsurePlayerReady={ensurePlayerReady}
          onSendFriendRequest={handleSendFriendRequest}
          onRemoveFriend={handleRemoveFriend}
          onBuyFriendSlots={handleBuyFriendSlots}
          onRefreshOnlineState={refreshOnlineState}
          onLocalTransferApplied={handleLocalTransferApplied}
          onSentConfirm={showSentConfirm}
          onFriendRequestsChanged={() => void refreshFriendRequestsMeta(onlineUid)}
          onInboxUnreadChange={setUnreadInboxCount}
          onVisitPlayer={(targetUid) => void handleVisitPlayer(targetUid)}
          onAttackPlayer={(t) => setRaidTarget(t)}
          onToggleHideTelegram={handleToggleHideTelegram}
          onToast={showToast}
          onClose={() => setPlayersOpen(false)}
        />
      )}

      {raidTarget && onlineUid && (
        <RaidModal
          uid={onlineUid}
          save={save}
          lang={lang}
          target={raidTarget}
          onToggleSquadFish={handleToggleRaidSquad}
          onRaidComplete={handleRaidComplete}
          onBattleStart={handleRaidBattleStart}
          onBattleEvent={handleRaidBattleEvent}
          onBattleEnd={handleRaidBattleEnd}
          onClose={() => setRaidTarget(null)}
        />
      )}

      {miniGameOpen && (
        <MiniGameHubModal
          lang={lang}
          onComplete={handleStarCatchComplete}
          onClose={() => setMiniGameOpen(false)}
        />
      )}

      {isAdmin && adminOpen && onlineUid && (
        <AdminPanelModal
          adminUid={onlineUid}
          save={save}
          onAddSelfMoney={handleAdminAddSelfMoney}
          onSetSelfMoney={handleAdminSetSelfMoney}
          onAddSelfFish={handleAdminAddSelfFish}
          onRefillFreeSpins={handleAdminRefillFreeSpins}
          onHealAndFeedAll={handleAdminHealAndFeedAll}
          onUnlockAllMax={handleAdminUnlockAllMax}
          onTestFreeCase={handleAdminTestFreeCase}
          onResetSelf={handleAdminResetSelf}
          onRemoveSelfFish={handleAdminRemoveSelfFish}
          onRemoveSelfDecor={handleAdminRemoveSelfDecor}
          onToast={showToast}
          onClose={() => setAdminOpen(false)}
        />
      )}

      {screenState === 'paused' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center px-4 overflow-y-auto tg-modal-safe"
          style={{
            backgroundColor: 'rgba(2, 12, 22, 0.84)',
          }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-sm rounded-3xl overflow-hidden border border-sky-200/26 text-center"
            style={{
              background: 'linear-gradient(180deg, rgba(10, 38, 60, 0.98) 0%, rgba(4, 18, 30, 0.99) 100%)',
              boxShadow: '0 26px 70px rgba(0,0,0,0.7), inset 0 1px 0 rgba(186,230,253,0.2)',
            }}
          >
            <div
              className="px-6 pt-6 pb-4 border-b border-sky-200/12"
              style={{ background: 'linear-gradient(90deg, rgba(56,189,248,0.12) 0%, rgba(245,183,39,0.1) 100%)' }}
            >
              <h2 className="font-display font-extrabold text-2xl text-white tracking-tight">{t.menuTitle}</h2>
              {save.profile && (
                <p className="text-xs font-medium text-sky-200/80 mt-1">
                  {save.profile.name} · {t.permanentActive}
                </p>
              )}
            </div>

            <div className="p-5 space-y-3.5">
              {/* Language Selector */}
              <div className="flex items-center justify-between gap-2 rounded-2xl p-2 bg-white/5 border border-sky-200/12">
                <span className="text-xs font-semibold text-sky-200/80 pl-2">{t.languageLabel}</span>
                <div className="flex items-center gap-1">
                  {(['tr', 'az', 'en'] as LangCode[]).map((code) => {
                    const active = lang === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => handleSetLang(code)}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all active:scale-[0.95]"
                        style={{
                          background: active ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)' : 'rgba(255,255,255,0.06)',
                          color: active ? '#041824' : '#e2f4ff',
                        }}
                      >
                        {code.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Graphics Quality Selector (Mobile Lag Relief!) */}
              <div className="flex items-center justify-between gap-2 rounded-2xl p-2 bg-white/5 border border-sky-200/12">
                <span className="text-xs font-semibold text-sky-200/80 pl-2">
                  {lang === 'en' ? 'Graphics' : lang === 'az' ? 'Qrafika' : 'Grafik'}
                </span>
                <div className="flex items-center gap-1">
                  {([
                    { id: 'low', label: lang === 'en' ? 'Smooth' : lang === 'az' ? 'Axıcı' : 'Akıcı' },
                    { id: 'auto', label: lang === 'en' ? 'Auto' : lang === 'az' ? 'Avto' : 'Oto' },
                    { id: 'high', label: lang === 'en' ? 'High' : lang === 'az' ? 'Yüksək' : 'Yüksek' },
                  ] as const).map((opt) => {
                    const active = (save.qualityMode ?? 'auto') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playTap();
                          setSave((prev) => ({ ...prev, qualityMode: opt.id }));
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all active:scale-[0.95]"
                        style={{
                          background: active ? 'linear-gradient(180deg, #7dd3fc 0%, #0284c7 100%)' : 'rgba(255,255,255,0.06)',
                          color: active ? '#041824' : '#e2f4ff',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className="rounded-2xl px-4 py-3 border border-emerald-400/35 flex items-center justify-between text-xs sm:text-sm"
                style={{ background: 'linear-gradient(90deg, rgba(6,78,59,0.5) 0%, rgba(16,185,129,0.16) 100%)' }}
              >
                <span className="font-semibold text-emerald-100/90">
                  {lang === 'en' ? 'Aquarium Value' : lang === 'az' ? 'Akvarium Dəyəri' : 'Akvaryum Değeri'}
                </span>
                <span className="font-mono-num font-extrabold text-emerald-300">{formatCoins(tankPortfolioValue)}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-2xl p-2.5 bg-white/6 border border-white/10">
                  <div className="text-[11px] text-sky-200/75">{t.soldStat}</div>
                  <div className="font-mono-num font-extrabold text-lg text-white mt-0.5">{save.totalFishSold}</div>
                </div>
                <div className="rounded-2xl p-2.5 bg-[#f5b727]/10 border border-[#f5b727]/25">
                  <div className="text-[11px] text-amber-200/85">{t.casesStat}</div>
                  <div className="font-mono-num font-extrabold text-lg text-[#fde047] mt-0.5">{save.totalCasesOpened}</div>
                </div>
                <div className="rounded-2xl p-2.5 bg-emerald-500/10 border border-emerald-400/25">
                  <div className="text-[11px] text-emerald-200/85">{t.cleanedStat}</div>
                  <div className="font-mono-num font-extrabold text-lg text-[#4ade80] mt-0.5">{save.totalCarcassesCleaned}</div>
                </div>
              </div>

              {/* Cross-device Telegram ID link (PC / secondary browsers) */}
              <div className="rounded-2xl p-2.5 bg-sky-500/10 border border-sky-300/25 text-left space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-sky-200 inline-flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5 text-sky-300" />
                    {lang === 'en' ? 'Telegram Account' : lang === 'az' ? 'Telegram Hesabı' : 'Telegram Hesabı'}
                  </span>
                  {save.profile?.id.startsWith('tg_') && (
                    <span className="text-[10px] font-mono-num font-bold text-emerald-300">
                      {lang === 'en' ? 'Linked' : lang === 'az' ? 'Qoşulub' : 'Bağlı'}: {save.profile.telegramId || save.profile.id.replace('tg_', '')}
                    </span>
                  )}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!pauseTgInput.trim() || pauseTgLinking) return;
                    setPauseTgLinking(true);
                    try {
                      const ok = await handleLinkTelegramAccount(pauseTgInput);
                      if (ok) setPauseTgInput('');
                    } finally {
                      setPauseTgLinking(false);
                    }
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    value={pauseTgInput}
                    onChange={(e) => setPauseTgInput(e.target.value.replace(/\D/g, ''))}
                    placeholder={lang === 'en' ? 'Telegram ID (e.g. 976640409)' : lang === 'az' ? 'Telegram ID (məs: 976640409)' : 'Telegram ID (ör: 976640409)'}
                    maxLength={20}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#051828] border border-sky-200/20 text-xs font-mono-num text-white placeholder-sky-200/40 focus:outline-none focus:border-sky-300"
                  />
                  <button
                    type="submit"
                    disabled={pauseTgLinking || pauseTgInput.length < 4}
                    className="px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-[#041824] text-xs font-extrabold disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    {pauseTgLinking ? '...' : lang === 'en' ? 'Link' : lang === 'az' ? 'Qoş' : 'Bağla'}
                  </button>
                </form>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playTap();
                      setScreenState('playing');
                      setAdminOpen(true);
                    }}
                    className="w-full min-h-[42px] py-2 rounded-2xl font-display font-extrabold text-sm text-amber-100 bg-amber-500/20 hover:bg-amber-500/35 border border-amber-300/60 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Shield className="w-4 h-4 text-amber-300" />
                    Admin Paneli (God Mode)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setScreenState('playing');
                  }}
                  className="w-full min-h-[48px] py-3 rounded-2xl font-display font-extrabold text-base text-[#041824] border border-[#fef08a]/75 active:scale-[0.97] transition-transform cursor-pointer"
                  style={{
                    background: 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)',
                    boxShadow: '0 8px 22px rgba(245,183,39,0.32)',
                  }}
                >
                  {t.resume}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setScreenState('title');
                  }}
                  className="w-full min-h-[42px] py-2.5 rounded-2xl font-bold text-sm text-sky-100/85 hover:text-white bg-white/6 hover:bg-white/12 border border-white/10 active:scale-[0.97] transition-all cursor-pointer"
                >
                  {t.home}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          key={toast.id}
          className="toast-anim fixed left-1/2 z-50 pointer-events-none px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold text-white border border-sky-200/32 whitespace-nowrap"
          style={{
            top: 'max(78px, calc(env(safe-area-inset-top) + 68px), calc(var(--tg-top-inset, 0px) + 56px))',
            backgroundColor: 'rgba(6, 26, 40, 0.96)',
            boxShadow: '0 10px 26px rgba(0,0,0,0.5)',
          }}
        >
          {toast.text}
        </div>
      )}

      {/* Incoming Raid Attack Banner */}
      {save.pendingRaidReport && (
        <div
          className="fixed left-1/2 z-[68] w-[94vw] max-w-md rounded-2xl border-2 border-red-400/80 bg-[#2a0c16] px-4 py-3.5 raid-banner-in"
          style={{
            top: 'max(14px, calc(env(safe-area-inset-top) + 10px), calc(var(--tg-top-inset, 0px) + 10px))',
            boxShadow: '0 16px 38px rgba(0,0,0,0.7), inset 0 1px 0 rgba(254,202,202,0.18)',
          }}
          data-testid="raid-incoming-banner"
        >
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-500/25 border border-red-300/50 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-red-200" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-display font-extrabold text-sm text-white">
                {save.pendingRaidReport.attackerName} akvaryumuna saldırdı!
              </div>
              <div className="text-[11px] text-red-100/85 mt-0.5 leading-snug">
                {save.pendingRaidReport.deadFish.length} balığın öldü
                {save.pendingRaidReport.eggsTaken > 0 ? `, ${save.pendingRaidReport.eggsTaken} yumurtan alındı` : ''}
                {save.pendingRaidReport.lootedFish.length > 0
                  ? `, ${save.pendingRaidReport.lootedFish.length} balık ganimet gitti`
                  : ''}
                {save.pendingRaidReport.attackerDead.length > 0
                  ? ` · Saldıranın ${save.pendingRaidReport.attackerDead.length} balığı da öldü`
                  : ''}
                .
              </div>
              <div className="text-[10px] text-red-200/65 mt-0.5">
                Ölü balıklar akvaryumda duruyor. İntikam için Oyuncular listesinden{' '}
                {save.pendingRaidReport.attackerName} adlı oyuncuya saldır.
              </div>
            </div>
            <button
              type="button"
              onClick={dismissRaidReport}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-red-100 cursor-pointer shrink-0"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* One-time Global Admin Announcement Modal (center screen, shows once per ID) */}
      {visibleAnnouncement && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="global-ann-title"
          data-testid="global-announcement-modal"
        >
          <div
            className="w-full max-w-md rounded-3xl border-2 border-[#fde047]/70 bg-[#071f33] p-5 sm:p-6 relative"
            style={{
              boxShadow: '0 24px 64px rgba(0,0,0,0.8), inset 0 1px 0 rgba(253,224,71,0.22)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                soundEngine.playTap();
                handleDismissAnnouncement(visibleAnnouncement.id);
              }}
              className="absolute top-3.5 right-3.5 w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-sky-100 flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Kapat"
              data-testid="global-announcement-close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 pr-10 mb-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#fde047]/20 border border-[#fde047]/55 flex items-center justify-center shrink-0">
                <Megaphone className="w-6 h-6 text-[#fde047]" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#fde047]">
                  Yönetici Duyurusu
                </div>
                <h2
                  id="global-ann-title"
                  className="font-display font-extrabold text-lg text-white leading-tight break-words"
                >
                  {visibleAnnouncement.title || 'Duyuru'}
                </h2>
              </div>
            </div>

            <div className="rounded-2xl bg-black/30 border border-sky-200/18 p-4 max-h-[50vh] overflow-y-auto">
              <p className="text-sm text-sky-50/95 leading-relaxed whitespace-pre-wrap break-words">
                {visibleAnnouncement.message}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playTap();
                handleDismissAnnouncement(visibleAnnouncement.id);
              }}
              className="mt-4 w-full min-h-[46px] py-3 rounded-2xl font-display font-extrabold text-sm text-[#041824] bg-[#fde047] hover:bg-[#fef08a] active:scale-[0.98] transition-all cursor-pointer"
              data-testid="global-announcement-ok"
            >
              Tamam, Anladım
            </button>
          </div>
        </div>
      )}

      {/* Real-time Recipient Notification Banner (red until read) */}
      {liveNotification && (
        <div
          key={liveNotification.id}
          onClick={() => {
            const evt = liveNotification;
            const goFriends = evt.type === 'friend_request';
            setLiveNotification(null);
            if (onlineUid && !evt.read) {
              setInboxEvents((prev) => {
                const next = prev.map((x) => (x.id === evt.id ? { ...x, read: true } : x));
                setUnreadInboxCount(next.filter((x) => !x.read).length);
                return next;
              });
              void markInboxEventRead(onlineUid, evt.id).catch(() => {});
            }
            setPlayersGiftTarget(null);
            setPlayersModalTab(goFriends ? 'friends' : 'inbox');
            setPlayersOpen(true);
          }}
          className="fixed left-1/2 -translate-x-1/2 z-[65] w-[92vw] max-w-md rounded-2xl border border-rose-400/75 bg-[#2a0c16] px-4 py-3 flex items-center gap-3 cursor-pointer"
          style={{
            top: 'max(14px, calc(env(safe-area-inset-top) + 10px), calc(var(--tg-top-inset, 0px) + 10px))',
            boxShadow: '0 16px 38px rgba(0,0,0,0.68)',
          }}
          role="status"
        >
          <div className="w-9 h-9 rounded-xl bg-rose-500/25 border border-rose-400/55 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4 text-rose-300" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold text-sm text-white truncate flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
              <span className="truncate">{liveNotification.title}</span>
            </div>
            <div className="text-xs text-rose-100/85 truncate">{liveNotification.detail}</div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const evt = liveNotification;
              const goFriends = evt.type === 'friend_request';
              setLiveNotification(null);
              if (onlineUid && !evt.read) {
                setInboxEvents((prev) => {
                  const next = prev.map((x) => (x.id === evt.id ? { ...x, read: true } : x));
                  setUnreadInboxCount(next.filter((x) => !x.read).length);
                  return next;
                });
                void markInboxEventRead(onlineUid, evt.id).catch(() => {});
              }
              setPlayersGiftTarget(null);
              setPlayersModalTab(goFriends ? 'friends' : 'inbox');
              setPlayersOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-extrabold cursor-pointer shrink-0"
          >
            {lang === 'en' ? 'Open' : lang === 'az' ? 'Aç' : 'Aç'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLiveNotification(null);
            }}
            className="p-1 text-rose-200/80 hover:text-white cursor-pointer shrink-0"
            aria-label={lang === 'en' ? 'Dismiss' : lang === 'az' ? 'Bağla' : 'Bildirimi kapat'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 5-second Hungry Fish Alert Banner */}
      {hungerAlert && screenState === 'playing' && !visitingSave && (
        <div
          key={hungerAlert.id}
          onClick={() => {
            soundEngine.playTap();
            setHungerAlert(null);
            setFeedMode(true);
          }}
          className="fixed left-1/2 -translate-x-1/2 z-[64] w-[92vw] max-w-md rounded-2xl border border-amber-400/75 bg-[#2a1508] px-4 py-2.5 flex items-center gap-3 cursor-pointer"
          style={{
            top: 'max(74px, calc(env(safe-area-inset-top) + 64px), calc(var(--tg-top-inset, 0px) + 58px))',
            boxShadow: '0 14px 32px rgba(0,0,0,0.65)',
          }}
          role="alert"
        >
          <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/55 flex items-center justify-center shrink-0">
            <Utensils className="w-4 h-4 text-amber-300" />
          </div>
          <div className="min-w-0 flex-1 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0 animate-pulse" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-bold text-amber-50 truncate">{hungerAlert.text}</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHungerAlert(null);
            }}
            className="p-1 text-amber-200/80 hover:text-white cursor-pointer shrink-0"
            aria-label={lang === 'en' ? 'Dismiss' : lang === 'az' ? 'Bağla' : 'Kapat'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Centered "Gönderildi!" Confirmation Overlay */}
      {sentPopup && (
        <div
          key={sentPopup.id}
          onClick={() => setSentPopup(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 cursor-pointer"
          style={{ backgroundColor: 'rgba(2, 12, 22, 0.55)' }}
          role="alert"
        >
          <div
            className="rounded-3xl border border-emerald-300/60 bg-[#062436] px-7 py-6 text-center max-w-xs w-full"
            style={{ boxShadow: '0 22px 60px rgba(0,0,0,0.72)' }}
          >
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-400/20 border-2 border-emerald-300 flex items-center justify-center mb-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-300" />
            </div>
            <div className="font-display font-extrabold text-xl text-white">
              {sentPopup.title}
            </div>
            <p className="text-sm text-sky-100/90 mt-1.5">{sentPopup.detail}</p>
          </div>
        </div>
      )}
    </div>
  );
}
