import { getAdminServices } from './firebaseAdmin.mjs';
import { config } from './env.mjs';

let cachedToken = null;
let cachedExpiresAt = 0;

export const getAppCheckToken = async () => {
  const now = Date.now();
  if (cachedToken && now < cachedExpiresAt - 60_000) {
    return cachedToken;
  }

  const { admin } = getAdminServices();
  const appId = config.appId;
  if (!appId) return null;

  const tokenResult = await admin.appCheck().createToken(appId);
  const ttlMillis = Number(tokenResult?.ttlMillis || 3_600_000);
  cachedToken = tokenResult?.token || null;
  cachedExpiresAt = now + (Number.isFinite(ttlMillis) ? ttlMillis : 3_600_000);
  return cachedToken;
};

