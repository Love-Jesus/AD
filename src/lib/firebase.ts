// src/lib/firebase.ts
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider, getToken, type AppCheck } from 'firebase/app-check';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, OAuthProvider, signInWithPopup, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { getStorage, connectStorageEmulator } from 'firebase/storage';

// Firebase configuration from environment variables
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize App Check unless explicitly disabled.
const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY as string | undefined;
const appEnv = import.meta.env.VITE_ENVIRONMENT;
const isLocalEnv = appEnv === 'development' || import.meta.env.DEV;
const disableAppCheckFlag = import.meta.env.VITE_DISABLE_APPCHECK === 'true';
const disableAppCheck = isLocalEnv && disableAppCheckFlag;
let appCheck: AppCheck | null = null;

if (disableAppCheckFlag && !isLocalEnv) {
  console.warn('Ignoring VITE_DISABLE_APPCHECK outside local development.');
}

if (!disableAppCheck && appCheckSiteKey && typeof window !== 'undefined') {
  const debugToken =
    (import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN as string | undefined) ||
    (import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined);
  if (isLocalEnv && debugToken) {
    // Required for localhost validation while developing.
    (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
  }

  appCheck = initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
} else if (!isLocalEnv && !disableAppCheck) {
  console.warn(
    'App Check is not initialized because VITE_FIREBASE_APPCHECK_SITE_KEY is missing.'
  );
}

// Initialize Firebase services
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const microsoftProvider = new OAuthProvider('microsoft.com');
export { signInWithPopup, signInWithEmailAndPassword };
export const db = getFirestore(app);
export const functions = getFunctions(app);
export const storage = getStorage(app);

// Connect to emulators in development environment
if (import.meta.env.VITE_ENVIRONMENT === 'development') {
  // Connect to Auth emulator
  connectAuthEmulator(auth, 'http://127.0.0.1:9093');
  
  // Connect to Firestore emulator
  connectFirestoreEmulator(db, '127.0.0.1', 8085);
  
  // Connect to Functions emulator
  connectFunctionsEmulator(functions, '127.0.0.1', 5009);
  
  // Connect to Storage emulator
  connectStorageEmulator(storage, '127.0.0.1', 9193);
  
  console.log('Connected to Firebase emulators');
}

export default app;

export async function getAppCheckToken(forceRefresh = false): Promise<string | null> {
  if (!appCheck) {
    return null;
  }

  try {
    const tokenResult = await getToken(appCheck, forceRefresh);
    return tokenResult?.token || null;
  } catch (error) {
    console.warn('Failed to get App Check token:', error);
    return null;
  }
}

// User role management functions
export async function getUserRole(userId: string) {
  try {
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (userDoc.exists()) {
      return userDoc.data();
    }
    return { role: 'user' }; // Default role
  } catch (error) {
    console.error('Error getting user role:', error);
    return { role: 'user' }; // Default role on error
  }
}

export async function updateUserRole(userId: string, role: 'admin' | 'super_admin' | 'user') {
  try {
    await setDoc(doc(db, 'users', userId), { role }, { merge: true });
    return true;
  } catch (error) {
    console.error('Error updating user role:', error);
    throw error;
  }
}

// Test Firebase Storage connection
export async function testFirebaseStorage() {
  try {
    // Simple test to check if storage is initialized
    if (storage) {
      return true;
    }
    return false;
  } catch (error) {
    console.error('Error testing Firebase Storage:', error);
    return false;
  }
}
