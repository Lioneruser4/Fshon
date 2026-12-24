import express from 'express';
import 'dotenv/config';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { FISH_CATALOG, getDecorById, getTankTier } from './src/game/catalog';
import { getFishSellValue } from './src/game/rules';
import { OwnedFish } from './src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const ADMIN_TELEGRAM_ID = '976640409';

class AdminRouteError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

function getAdminFirestore() {
  const serviceAccountText = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountText) throw new AdminRouteError('Admin server açarları qurulmayıb.', 503);
  let serviceAccount: { project_id?: string; client_email?: string; private_key?: string };
  try {
    serviceAccount = JSON.parse(serviceAccountText);
  } catch {
    throw new AdminRouteError('Firebase Admin açarı düzgün JSON deyil.', 503);
  }
  if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new AdminRouteError('Firebase Admin açarında project_id, client_email və private_key tələb olunur.', 503);
  }

  const adminApp =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key.replace(/\\n/g, '\n'),
      }),
      projectId: serviceAccount.project_id,
    });
  const configPath = path.join(__dirname, 'firebase-applet-config.json');
  const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { firestoreDatabaseId?: string };
  return getFirestore(adminApp, firebaseConfig.firestoreDatabaseId || '(default)');
}

function verifyTelegramInitData(initData: string): string | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken || !initData || initData.length > 8192) return null;
  const params = new URLSearchParams(initData);
  if (new Set(params.keys()).size !== [...params.keys()].length) return null;
  const suppliedHash = params.get('hash') ?? '';
  if (!/^[a-f0-9]{64}$/i.test(suppliedHash)) return null;

  const authDate = Number(params.get('auth_date'));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(authDate) || authDate > now + 60 || now - authDate > 24 * 60 * 60) return null;

  const dataCheckString = [...params.entries()]
    .filter(([key]) => key !== 'hash' && key !== 'signature')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculatedHash = createHmac('sha256', secretKey).update(dataCheckString).digest();
  const expectedHash = Buffer.from(suppliedHash, 'hex');
  if (calculatedHash.length !== expectedHash.length || !timingSafeEqual(calculatedHash, expectedHash)) return null;

  try {
    const user = JSON.parse(params.get('user') ?? '{}') as { id?: number | string };
    return user.id === undefined ? null : String(user.id);
  } catch {
    return null;
  }
}

function authorizeAdmin(req: express.Request, res: express.Response): boolean {
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    res.status(503).json({ error: 'Admin API üçün Telegram bot tokeni və Firebase Admin açarı qurulmalıdır.' });
    return false;
  }
  const telegramId = verifyTelegramInitData(String(req.header('X-Telegram-Init-Data') ?? ''));
  if (!telegramId) {
    res.status(401).json({ error: 'Telegram sessiyası təsdiqlənmədi.' });
    return false;
  }
  if (telegramId !== ADMIN_TELEGRAM_ID) {
    res.status(403).json({ error: 'Bu panel yalnız admin üçün açıqdır.' });
    return false;
  }
  return true;
}

function handleAdminError(res: express.Response, error: unknown) {
  if (error instanceof AdminRouteError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error('Admin API failed:', error);
  res.status(500).json({ error: 'Admin əməliyyatı tamamlanmadı.' });
}

function isValidPlayerUid(uid: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}

function netWorthForPlayer(data: Record<string, unknown>, balance: number, fish: OwnedFish[], storedFish: OwnedFish[]) {
  const decorIds = Array.isArray(data.ownedDecorIds) ? (data.ownedDecorIds as string[]) : [];
  const decorValue = decorIds.reduce((sum, id) => sum + Math.round(getDecorById(id).price * 0.5), 0);
  const fishValue = [...fish, ...storedFish].reduce((sum, item) => sum + getFishSellValue(item), 0);
  return Math.max(0, Math.round(balance + fishValue + decorValue));
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.post('/api/admin/session', (req, res) => {
    if (!authorizeAdmin(req, res)) return;
    try {
      getAdminFirestore();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ admin: true, telegramId: ADMIN_TELEGRAM_ID });
    } catch (error) {
      handleAdminError(res, error);
    }
  });

  app.get('/api/admin/players', async (req, res) => {
    if (!authorizeAdmin(req, res)) return;
    try {
      const db = getAdminFirestore();
      const needle = String(req.query.search ?? '').trim().replace(/^@/, '').slice(0, 64);
      const snapshot = await db.collection('players').orderBy('netWorth', 'desc').limit(150).get();
      const records = new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
      if (needle) {
        const [byTelegramId, byUsername] = await Promise.all([
          db.collection('players').where('telegramId', '==', needle).limit(20).get(),
          db.collection('players').where('telegramUsernameLower', '==', needle.toLowerCase()).limit(20).get(),
        ]);
        for (const doc of [...byTelegramId.docs, ...byUsername.docs]) records.set(doc.id, doc.data());
        if (isValidPlayerUid(needle)) {
          const direct = await db.collection('players').doc(needle).get();
          if (direct.exists) records.set(direct.id, direct.data()!);
        }
      }
      const players = [...records.entries()].map(([uid, data]) => {
        return {
          uid,
          displayName: String(data.displayName ?? 'Kaptan'),
          telegramId: String(data.telegramId ?? ''),
          telegramUsername: String(data.telegramUsername ?? ''),
          balance: Number(data.balance ?? 0),
          fishCount: Number(data.fishCount ?? 0),
          netWorth: Number(data.netWorth ?? 0),
          leaderboardHidden: data.leaderboardHidden === true,
        };
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ players });
    } catch (error) {
      handleAdminError(res, error);
    }
  });

  app.patch('/api/admin/players/:uid/balance', async (req, res) => {
    if (!authorizeAdmin(req, res)) return;
    if (!isValidPlayerUid(req.params.uid)) {
      res.status(400).json({ error: 'Oyunçu ID-si düzgün deyil.' });
      return;
    }
    const balance = Number(req.body?.balance);
    if (!Number.isSafeInteger(balance) || balance < 0 || balance > 1_000_000_000) {
      res.status(400).json({ error: 'Balans 0 ilə 1,000,000,000 arasında tam ədəd olmalıdır.' });
      return;
    }
    try {
      const db = getAdminFirestore();
      const playerRef = db.collection('players').doc(req.params.uid);
      const logRef = db.collection('adminActionLogs').doc(randomUUID());
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(playerRef);
        if (!snapshot.exists) throw new AdminRouteError('Oyunçu tapılmadı.', 404);
        const data = snapshot.data()!;
        const fish = Array.isArray(data.fish) ? (data.fish as OwnedFish[]) : [];
        const storedFish = Array.isArray(data.storedFish) ? (data.storedFish as OwnedFish[]) : [];
        transaction.update(playerRef, {
          balance,
          netWorth: netWorthForPlayer(data, balance, fish, storedFish),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.create(logRef, {
          adminTelegramId: ADMIN_TELEGRAM_ID,
          targetUid: playerRef.id,
          action: 'set_balance',
          value: balance,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      res.json({ ok: true });
    } catch (error) {
      handleAdminError(res, error);
    }
  });

  app.post('/api/admin/players/:uid/money', async (req, res) => {
    if (!authorizeAdmin(req, res)) return;
    if (!isValidPlayerUid(req.params.uid)) {
      res.status(400).json({ error: 'Oyunçu ID-si düzgün deyil.' });
      return;
    }
    const amount = Number(req.body?.amount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000) {
      res.status(400).json({ error: 'Göndərilən məbləğ 1 ilə 1,000,000,000 arasında tam ədəd olmalıdır.' });
      return;
    }
    try {
      const db = getAdminFirestore();
      const playerRef = db.collection('players').doc(req.params.uid);
      const logRef = db.collection('adminActionLogs').doc(randomUUID());
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(playerRef);
        if (!snapshot.exists) throw new AdminRouteError('Oyunçu tapılmadı.', 404);
        const data = snapshot.data()!;
        const balance = Number(data.balance ?? 0) + amount;
        if (balance > 1_000_000_000) {
          throw new AdminRouteError('Bu oyunçunun balansı 1,000,000,000 həddini keçə bilməz.', 400);
        }
        const fish = Array.isArray(data.fish) ? (data.fish as OwnedFish[]) : [];
        const storedFish = Array.isArray(data.storedFish) ? (data.storedFish as OwnedFish[]) : [];
        transaction.update(playerRef, {
          balance,
          netWorth: netWorthForPlayer(data, balance, fish, storedFish),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.create(logRef, {
          adminTelegramId: ADMIN_TELEGRAM_ID,
          targetUid: playerRef.id,
          action: 'grant_money',
          amount,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      res.json({ ok: true });
    } catch (error) {
      handleAdminError(res, error);
    }
  });

  app.post('/api/admin/players/:uid/fish', async (req, res) => {
    if (!authorizeAdmin(req, res)) return;
    if (!isValidPlayerUid(req.params.uid)) {
      res.status(400).json({ error: 'Oyunçu ID-si düzgün deyil.' });
      return;
    }
    const species = FISH_CATALOG.find((item) => item.id === req.body?.speciesId);
    const quantity = Number(req.body?.quantity);
    if (!species || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
      res.status(400).json({ error: 'Balıq növü və say (1–1000) düzgün seçilməyib.' });
      return;
    }
    try {
      const db = getAdminFirestore();
      const playerRef = db.collection('players').doc(req.params.uid);
      const logRef = db.collection('adminActionLogs').doc(randomUUID());
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(playerRef);
        if (!snapshot.exists) throw new AdminRouteError('Oyunçu tapılmadı.', 404);
        const data = snapshot.data()!;
        const fish = Array.isArray(data.fish) ? [...(data.fish as OwnedFish[])] : [];
        const storedFish = Array.isArray(data.storedFish) ? [...(data.storedFish as OwnedFish[])] : [];
        if (storedFish.length + Math.max(0, quantity - Math.max(0, getTankTier(Number(data.tankLevel ?? 1)).maxFish - fish.length)) > 1000) {
          throw new AdminRouteError('Oyunçunun balıq anbarında kifayət qədər yer yoxdur.', 400);
        }
        for (let index = 0; index < quantity; index++) {
          const newFish: OwnedFish = {
            uid: `admin_${randomUUID()}`,
            speciesId: species.id,
            nickname: '',
            acquiredAt: Date.now(),
            source: 'case',
            growth: 1,
            hueShift: 0,
            hunger: 100,
            hp: species.maxHp,
          };
          const maxFish = getTankTier(Number(data.tankLevel ?? 1)).maxFish;
          if (fish.length < maxFish) fish.push(newFish);
          else storedFish.push(newFish);
        }
        const balance = Number(data.balance ?? 0);
        transaction.update(playerRef, {
          fish,
          storedFish,
          fishCount: fish.length + storedFish.length,
          netWorth: netWorthForPlayer(data, balance, fish, storedFish),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.create(logRef, {
          adminTelegramId: ADMIN_TELEGRAM_ID,
          targetUid: playerRef.id,
          action: 'grant_fish',
          speciesId: species.id,
          quantity,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      res.json({ ok: true });
    } catch (error) {
      handleAdminError(res, error);
    }
  });

  app.patch('/api/admin/players/:uid/leaderboard', async (req, res) => {
    if (!authorizeAdmin(req, res)) return;
    if (!isValidPlayerUid(req.params.uid)) {
      res.status(400).json({ error: 'Oyunçu ID-si düzgün deyil.' });
      return;
    }
    if (typeof req.body?.hidden !== 'boolean') {
      res.status(400).json({ error: 'Liderlik görünürlüyü seçilməyib.' });
      return;
    }
    try {
      const db = getAdminFirestore();
      const playerRef = db.collection('players').doc(req.params.uid);
      const logRef = db.collection('adminActionLogs').doc(randomUUID());
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(playerRef);
        if (!snapshot.exists) throw new AdminRouteError('Oyunçu tapılmadı.', 404);
        transaction.update(playerRef, {
          leaderboardHidden: req.body.hidden,
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.create(logRef, {
          adminTelegramId: ADMIN_TELEGRAM_ID,
          targetUid: playerRef.id,
          action: req.body.hidden ? 'hide_leaderboard' : 'restore_leaderboard',
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      res.json({ ok: true });
    } catch (error) {
      handleAdminError(res, error);
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h', index: false }));

    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
        return;
      }
      res.status(503).send('Build output not found. Run npm run build first.');
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
