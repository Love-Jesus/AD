import { onRequest } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { createLogger } from './utils/logger';
import { upsertIdentity } from './identity';
import { verifyWidgetHttpAppCheck } from './services/widget/appCheck';

const logger = createLogger('IdentityResolve');

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const db = admin.firestore();
let rtdbInstance: ReturnType<typeof admin.database> | null = null;
const getRtdb = () => {
  if (!rtdbInstance) {
    rtdbInstance = admin.database();
  }
  return rtdbInstance;
};

const LOCAL_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:5000',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5000',
];

const DEFAULT_ALLOWED_ORIGINS = [
  'https://adealo.com',
  'https://www.adealo.com',
  'https://adealo-ce238.web.app',
  'https://adealo-ce238.firebaseapp.com',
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

const buildAllowedOrigins = (
  widgetData: Record<string, any> | null,
  isEmulator: boolean
): string[] => {
  const envAllowedOrigins = parseAllowedOrigins(process.env.WIDGET_ALLOWED_ORIGINS);
  const baseAllowedOrigins = envAllowedOrigins.length ? envAllowedOrigins : DEFAULT_ALLOWED_ORIGINS;
  const configAllowedOrigins = parseAllowedOrigins(
    widgetData?.security?.allowedOrigins ?? widgetData?.allowedOrigins
  );
  const localAllowedOrigins = isEmulator ? LOCAL_ALLOWED_ORIGINS : [];

  return Array.from(
    new Set([...baseAllowedOrigins, ...configAllowedOrigins, ...localAllowedOrigins])
  );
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

const normalizeOrigin = (req: any): string => {
  const originHeader = (req.headers.origin || '').toString();
  if (originHeader) return originHeader;

  const refererHeader = (req.headers.referer || '').toString();
  if (!refererHeader) return '';

  try {
    return new URL(refererHeader).origin;
  } catch {
    return '';
  }
};

const setCorsHeaders = (res: any, origin: string) => {
  res.set('Access-Control-Allow-Origin', origin);
  res.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, X-Widget-Token, X-Firebase-AppCheck');
  res.set('Access-Control-Max-Age', '3600');
  res.set('Vary', 'Origin');
};

export const resolveIdentitySessionHttp = onRequest(async (req, res) => {
    const isEmulator = Boolean(process.env.FUNCTIONS_EMULATOR);
    const widgetId = String(req.query.widgetId || '');
    const sessionId = String(req.query.sessionId || '');
    const widgetIdFormatOk = /^[a-zA-Z0-9_-]+$/.test(widgetId);

    let widgetData: Record<string, any> | null = null;
    if (widgetId && widgetIdFormatOk) {
      const widgetDoc = await db.collection('widgets').doc(widgetId).get().catch(() => null);
      widgetData = widgetDoc?.exists ? (widgetDoc.data() as Record<string, any>) : null;
    }

    const allowedOrigins = buildAllowedOrigins(widgetData, isEmulator);
    const requestOrigin = normalizeOrigin(req);

    if (req.method === 'OPTIONS') {
      if (!requestOrigin || !isOriginAllowed(requestOrigin, allowedOrigins)) {
        res.status(403).json({ error: 'Not allowed by CORS' });
        return;
      }
      setCorsHeaders(res, requestOrigin);
      res.status(204).send('');
      return;
    }

    if (req.method !== 'GET') {
      res.status(405).json({ error: 'Method Not Allowed' });
      return;
    }

    if (!widgetId || !widgetIdFormatOk || !sessionId) {
      res.status(400).json({ error: 'widgetId and sessionId are required' });
      return;
    }

    if (!requestOrigin || !isOriginAllowed(requestOrigin, allowedOrigins)) {
      res.status(403).json({ error: 'Not allowed by CORS' });
      return;
    }
    setCorsHeaders(res, requestOrigin);

    const widgetToken = req.headers['x-widget-token'] as string;
    if (!widgetToken) {
      res.status(401).json({ error: 'Widget token required' });
      return;
    }

    try {
      const sessionRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}`);
      const sessionSnapshot = await sessionRef.get();
      if (!sessionSnapshot.exists()) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      const sessionData = sessionSnapshot.val() || {};
      const matchesSessionToken =
        sessionData.sessionToken && sessionData.sessionToken === widgetToken;

      if (!matchesSessionToken) {
        res.status(401).json({ error: 'Invalid token' });
        return;
      }

      const teamId = sessionData.teamId || widgetData?.base?.teamId || widgetData?.teamId;
      if (!teamId) {
        res.status(400).json({ error: 'Session missing teamId' });
        return;
      }

      if (
        !(await verifyWidgetHttpAppCheck({
          req,
          res,
          isEmulator,
          teamId,
          widgetId,
          endpoint: 'resolveIdentitySessionHttp',
        }))
      ) {
        return;
      }

      const visitor = sessionData.visitor || {};
      const email = visitor.email || null;
      const externalUserId = visitor.externalUserId || null;
      const visitorUid = sessionData.visitorUid || null;

      if (!email && !externalUserId && !visitorUid) {
        res.json({ identityId: null, resumeSessionId: null, conversationId: null });
        return;
      }

      const identity = await upsertIdentity({
        teamId,
        visitorId: visitorUid,
        email,
        externalUserId
      });

      let resumeSessionId: string | null = null;
      let conversationId: string | null = null;

      if (identity.identityId) {
        const convoSnapshot = await db
          .collection('teams')
          .doc(teamId)
          .collection('conversations')
          .where('identityId', '==', identity.identityId)
          .orderBy('lastMessageAt', 'desc')
          .limit(1)
          .get();

        if (!convoSnapshot.empty) {
          const doc = convoSnapshot.docs[0];
          const convo = doc.data() || {};
          if (convo.widgetId && convo.widgetId !== widgetId) {
            // Avoid cross-widget restores.
            resumeSessionId = null;
          } else {
            conversationId = convo.canonicalConversationId || convo.conversationId || doc.id;
            resumeSessionId = convo.lastSessionId || convo.sessionId || doc.id;
          }
        }
      }

      const updates: Record<string, any> = {};
      if (identity.identityId) updates.identityId = identity.identityId;
      if (conversationId) updates.conversationId = conversationId;
      if (Object.keys(updates).length) {
        await sessionRef.update(updates).catch(() => null);
      }

      res.json({
        identityId: identity.identityId || null,
        resumeSessionId,
        conversationId
      });
    } catch (error: any) {
      logger.error('Failed to resolve identity session', { error: error?.message || error });
      res.status(500).json({ error: 'Failed to resolve identity' });
    }
});
