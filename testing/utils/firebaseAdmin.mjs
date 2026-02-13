import admin from 'firebase-admin';
import { config } from './env.mjs';

let app;

export const initAdmin = () => {
  if (app) return app;
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      projectId: config.projectId,
      databaseURL: config.databaseURL,
      storageBucket: config.storageBucket,
    });
  }
  app = admin.app();
  return app;
};

export const getAdminServices = () => {
  initAdmin();
  return {
    admin,
    auth: admin.auth(),
    firestore: admin.firestore(),
    rtdb: admin.database(),
    storage: admin.storage(),
  };
};
