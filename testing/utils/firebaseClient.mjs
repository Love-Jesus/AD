import { initializeApp, getApps, deleteApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getDatabase } from 'firebase/database';
import { config } from './env.mjs';

const baseConfig = {
  apiKey: config.apiKey,
  authDomain: config.authDomain,
  projectId: config.projectId,
  storageBucket: config.storageBucket,
  appId: config.appId,
  databaseURL: config.databaseURL,
};

export const createClientApp = (name) => {
  const app = initializeApp(baseConfig, name);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const rtdb = getDatabase(app);
  return { app, auth, db, rtdb };
};

export const signInCustom = async (client, customToken) => {
  const credential = await signInWithCustomToken(client.auth, customToken);
  const idToken = await credential.user.getIdToken();
  return { uid: credential.user.uid, idToken };
};

export const signInAnon = async (client) => {
  const credential = await signInAnonymously(client.auth);
  const idToken = await credential.user.getIdToken();
  return { uid: credential.user.uid, idToken };
};

export const disposeClient = async (client) => {
  if (!client?.app) return;
  await deleteApp(client.app);
};
