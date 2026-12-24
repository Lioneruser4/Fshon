import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', errInfo.operationType, errInfo.path, errInfo.error);
  const raw = errInfo.error;
  if (raw.includes('permission') || raw.includes('PERMISSION_DENIED')) {
    throw new Error('Sunucu izni reddedildi. Lütfen birkaç saniye sonra tekrar dene.');
  }
  if (raw.includes('network') || raw.includes('unavailable') || raw.includes('offline')) {
    throw new Error('Bağlantı kurulamadı. İnternetini kontrol et.');
  }
  if (raw.includes('quota') || raw.includes('RESOURCE_EXHAUSTED')) {
    throw new Error('Sunucu günlük limite ulaştı. Lütfen daha sonra tekrar dene.');
  }
  throw new Error('İşlem tamamlanamadı. Lütfen tekrar dene.');
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function signInWithGooglePopup() {
  return await signInWithPopup(auth, googleProvider);
}

export async function signOutAccount() {
  return await signOut(auth);
}

export function getFriendlyErrorMessage(err: unknown, fallback = 'İşlem başarısız.'): string {
  if (err instanceof Error) {
    const raw = err.message || '';
    // Never expose raw JSON, tokens, auth info, or stack traces in the UI
    if (raw.includes('authInfo') || raw.includes('apiKey') || raw.includes('token') || raw.trim().startsWith('{')) {
      if (raw.toLowerCase().includes('permission')) {
        return 'İşlem şu an tamamlanamadı. Lütfen tekrar dene.';
      }
      return fallback;
    }
    if (raw.includes('permission') || raw.includes('PERMISSION_DENIED')) {
      return 'İşlem izni reddedildi. Lütfen tekrar dene.';
    }
    if (raw.includes('popup-closed-by-user')) return 'Giriş penceresi kapatıldı.';
    if (raw.includes('popup-blocked')) return 'Tarayıcı pencereyi engelledi.';
    if (raw.includes('network') || raw.includes('offline') || raw.includes('unavailable')) {
      return 'Bağlantı hatası. İnternetini kontrol et.';
    }
    if (raw.includes('not-found')) return 'Aranan kayıt bulunamadı.';
    if (raw.includes('quota') || raw.includes('RESOURCE_EXHAUSTED')) {
      return 'Sunucu yoğun, biraz sonra tekrar dene.';
    }
    if (raw.length > 0 && raw.length <= 120) return raw;
  }
  return fallback;
}
