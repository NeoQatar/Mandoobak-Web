
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';

const local = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true';
if (local && process.env.NODE_ENV === 'production') throw new Error('Emulator mode requires a development build.');

const firebaseConfig = local ? {
  apiKey: 'demo-auditx-local', projectId: 'demo-auditx', authDomain: 'demo-auditx.firebaseapp.com',
  storageBucket: 'demo-auditx.appspot.com', messagingSenderId: '123456789', appId: '1:123456789:web:local',
} : {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const missingConfig = Object.entries(firebaseConfig)
  .filter(([key, value]) => key !== 'measurementId' && !value)
  .map(([key]) => key);

if (missingConfig.length) {
  throw new Error(`Missing Firebase configuration: ${missingConfig.join(', ')}`);
}

const name = local ? 'auditx-local' : '[DEFAULT]';
const existing = getApps().find(candidate => candidate.name === name);
const app = existing ? getApp(name) : initializeApp(firebaseConfig, name);
const db = getFirestore(app);
const storage = getStorage(app);
const auth = getAuth(app);

export function configureAuth(instance: Auth) {
  if (local && !instance.emulatorConfig) connectAuthEmulator(instance, 'http://127.0.0.1:9099');
  return instance;
}
if (local && !existing) {
  configureAuth(auth);
  connectFirestoreEmulator(db, '127.0.0.1', 8188);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}

export { app, db, storage, auth };
