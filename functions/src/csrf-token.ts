/**
 * CSRF Token Functions
 */
import { onRequest, onCall } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { getAppCheck } from 'firebase-admin/app-check';
import * as crypto from 'crypto';

import { createLogger } from './utils/logger';

const logger = createLogger('CSRFToken');

try {
  admin.initializeApp();
} catch {
  logger.info('Firebase admin already initialized');
}

const TOKEN_EXPIRY = 30 * 60 * 1000;
const isTrue = (value?: string): boolean => value === 'true';
const isFalse = (value?: string): boolean => value === 'false';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://adealo.com',
  'https://www.adealo.com',
  'https://adealo-ce238.web.app',
  'https://adealo-ce238.firebaseapp.com',
];

const LOCAL_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
];

const parseAllowedOrigins = (value: unknown): string[] => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string => typeof entry === 'string')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  return [];
};

const getAllowedOrigins = (): string[] => {
  const envOrigins = parseAllowedOrigins(process.env.CSRF_ALLOWED_ORIGINS);
  const base = envOrigins.length ? envOrigins : DEFAULT_ALLOWED_ORIGINS;
  if (process.env.FUNCTIONS_EMULATOR) {
    return Array.from(new Set([...base, ...LOCAL_ALLOWED_ORIGINS]));
  }
  return base;
};

const isOriginAllowed = (origin: string, allowedOrigins: string[]): boolean => {
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  return allowedOrigins.some((allowed) => {
    if (allowed === origin) return true;

    if (allowed.startsWith('*.')) {
      return originUrl.hostname.endsWith(allowed.slice(1));
    }

    if (allowed.endsWith(':*')) {
      try {
        const allowedUrl = new URL(allowed.replace(':*', ''));
        return originUrl.protocol === allowedUrl.protocol && originUrl.hostname === allowedUrl.hostname;
      } catch {
        return false;
      }
    }

    return false;
  });
};

const setCorsHeaders = (res: any, origin: string) => {
  res.set('Access-Control-Allow-Origin', origin);
  res.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Firebase-AppCheck');
  res.set('Access-Control-Expose-Headers', 'Content-Type, X-CSRF-Token');
  res.set('Access-Control-Max-Age', '3600');
  res.set('Vary', 'Origin');
};

const verifyCsrfHttpAppCheck = async (req: any, res: any): Promise<boolean> => {
  const isEmulator = Boolean(process.env.FUNCTIONS_EMULATOR);
  // Secure-by-default outside emulators unless explicitly disabled.
  const enforceMode = !isEmulator && !isFalse(process.env.CSRF_REQUIRE_APPCHECK);
  const monitorMode = isTrue(process.env.CSRF_MONITOR_APPCHECK) || enforceMode;

  if (isEmulator) {
    return true;
  }

  const appCheckToken = (req.get?.('x-firebase-appcheck') || '').toString().trim();
  if (!appCheckToken) {
    if (monitorMode) {
      logger.warn('Missing App Check token for csrfToken');
    }

    if (enforceMode) {
      res.status(401).json({ error: 'Missing App Check token' });
      return false;
    }

    return true;
  }

  try {
    await getAppCheck().verifyToken(appCheckToken);
    return true;
  } catch (error) {
    if (monitorMode) {
      logger.warn('Invalid App Check token for csrfToken', error);
    }

    if (enforceMode) {
      res.status(401).json({ error: 'Invalid App Check token' });
      return false;
    }

    return true;
  }
};

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

async function storeToken(token: string, expiry: number): Promise<string> {
  const tokenDoc = await admin.firestore().collection('csrf-tokens').add({
    token,
    expiry,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return tokenDoc.id;
}

async function validateToken(token: string): Promise<boolean> {
  if (!token) {
    return false;
  }

  const tokensSnapshot = await admin.firestore()
    .collection('csrf-tokens')
    .where('token', '==', token)
    .where('expiry', '>', Date.now())
    .limit(1)
    .get();

  return !tokensSnapshot.empty;
}

async function cleanupExpiredTokens(): Promise<void> {
  const expiredTokensSnapshot = await admin.firestore()
    .collection('csrf-tokens')
    .where('expiry', '<', Date.now())
    .limit(100)
    .get();

  let count = 0;
  for (const doc of expiredTokensSnapshot.docs) {
    try {
      await (doc as any).ref.delete();
      count++;
    } catch (error) {
      logger.error('Error deleting token', error);
    }
  }

  if (count > 0) {
    logger.info(`Cleaned up ${count} expired CSRF tokens`);
  }
}

export const csrfToken = onRequest(async (req, res) => {
  const origin = (req.headers.origin || '').toString();
  const allowedOrigins = getAllowedOrigins();

  if (req.method === 'OPTIONS') {
    if (!origin || !isOriginAllowed(origin, allowedOrigins)) {
      res.status(403).json({ error: 'Not allowed by CORS' });
      return;
    }
    setCorsHeaders(res, origin);
    res.status(204).send('');
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (!origin || !isOriginAllowed(origin, allowedOrigins)) {
    res.status(403).json({ error: 'Not allowed by CORS' });
    return;
  }

  if (!(await verifyCsrfHttpAppCheck(req, res))) {
    return;
  }

  setCorsHeaders(res, origin);

  try {
    const token = generateToken();
    const expiry = Date.now() + TOKEN_EXPIRY;

    await storeToken(token, expiry);
    cleanupExpiredTokens().catch((error) => logger.error('Error cleaning up expired tokens', error));

    res.set('X-CSRF-Token', token);
    res.status(200).json({ token, expiry });
  } catch (error: any) {
    logger.error('Error generating CSRF token', error);
    res.status(500).json({
      error: 'Internal server error',
      message: error.message || 'Unknown error',
    });
  }
});

export const validateCsrfToken = onCall({ enforceAppCheck: true }, async (request) => {
  try {
    const token = request.data.token;

    if (!token) {
      throw new Error('Token is required');
    }

    const isValid = await validateToken(token);

    return { valid: isValid };
  } catch (error: any) {
    logger.error('Error validating CSRF token', error);
    throw new Error('Error validating CSRF token');
  }
});
