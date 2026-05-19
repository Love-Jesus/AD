/**
 * Lead Capture Functions
 */
import { onRequest, onCall } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as admin from 'firebase-admin';
import * as crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';

import { createLogger } from './utils/logger';
import { verifyWidgetHttpAppCheck } from './services/widget/appCheck';

const logger = createLogger('LeadCapture');

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const API_SECRET = defineSecret('API_SECRET');

const LOCAL_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:4176',
  'http://localhost:4177',
  'http://localhost:5000',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:4176',
  'http://127.0.0.1:4177',
  'http://127.0.0.1:5000',
];

const DEFAULT_ALLOWED_ORIGINS = [
  'https://adealo.com',
  'https://www.adealo.com',
  'https://adealo-ce238.web.app',
  'https://adealo-ce238.firebaseapp.com',
];

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 20;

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

const isOriginAllowed = (origin: string, allowedOrigins: string[]): boolean => {
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  return allowedOrigins.some((allowed) => {
    if (allowed === origin) return true;

    if (allowed.endsWith(':*')) {
      try {
        const allowedUrl = new URL(allowed.replace(':*', ''));
        return (
          originUrl.protocol === allowedUrl.protocol &&
          originUrl.hostname === allowedUrl.hostname
        );
      } catch {
        return false;
      }
    }

    if (allowed.startsWith('*.')) {
      const suffix = allowed.slice(1);
      return originUrl.hostname.endsWith(suffix);
    }

    return false;
  });
};

const buildAllowedOrigins = (widgetData: Record<string, any> | null, isEmulator: boolean): string[] => {
  const explicitEnv = parseAllowedOrigins(process.env.LEAD_CAPTURE_ALLOWED_ORIGINS);
  const widgetEnv = parseAllowedOrigins(process.env.WIDGET_ALLOWED_ORIGINS);
  const configAllowedOrigins = parseAllowedOrigins(
    widgetData?.security?.allowedOrigins ?? widgetData?.allowedOrigins
  );

  const envAllowedOrigins = explicitEnv.length
    ? explicitEnv
    : (widgetEnv.length ? widgetEnv : DEFAULT_ALLOWED_ORIGINS);

  const localAllowedOrigins = LOCAL_ALLOWED_ORIGINS;

  return Array.from(
    new Set([...envAllowedOrigins, ...configAllowedOrigins, ...localAllowedOrigins])
  );
};

const ACTION_TYPES = new Set([
  'support_handoff',
  'sales_lead',
  'demo_request',
  'callback_request',
  'billing_review',
  'technical_issue',
]);

const normalizeActionType = (value: unknown): string | null => {
  const normalized = sanitizeText(value, 80)?.toLowerCase();
  return normalized && ACTION_TYPES.has(normalized) ? normalized : null;
};

const teamForAction = (actionType: string): string => {
  if (actionType === 'sales_lead' || actionType === 'demo_request' || actionType === 'callback_request') {
    return 'sales';
  }
  if (actionType === 'billing_review') return 'billing';
  return 'support';
};

const inferActionType = ({
  explicit,
  type,
  source,
  reason,
  message,
}: {
  explicit?: unknown;
  type?: unknown;
  source?: unknown;
  reason?: unknown;
  message?: unknown;
}): string => {
  const explicitType = normalizeActionType(explicit);
  if (explicitType) return explicitType;

  const combined = [type, source, reason, message]
    .map((item) => String(item || '').toLowerCase())
    .join(' ');

  if (/\b(invoice|card|billing|refund|cancel|subscription|data deletion|account access|password)\b/.test(combined)) {
    return 'billing_review';
  }
  if (/\b(demo|book|meeting|calendar)\b/.test(combined)) return 'demo_request';
  if (/\b(call|callback|phone)\b/.test(combined)) return 'callback_request';
  if (/\b(error|bug|log|technical|login|issue|broken)\b/.test(combined)) return 'technical_issue';
  if (/\b(sales|pricing|plan|quote)\b/.test(combined)) return 'sales_lead';
  return 'support_handoff';
};

const buildActionSummary = ({
  actionType,
  message,
  reason,
  email,
  phone,
}: {
  actionType: string;
  message?: string | null;
  reason?: string | null;
  email?: string | null;
  phone?: string | null;
}): string => {
  const subject = message || reason || actionType.replace(/_/g, ' ');
  const contact = email ? `Email: ${email}` : (phone ? `Phone: ${phone}` : 'No contact provided');
  const separator = /[.!?]$/.test(subject) ? ' ' : '. ';
  return sanitizeText(`${subject}${separator}${contact}`, 1000) || `${actionType.replace(/_/g, ' ')}. ${contact}`;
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

function base64UrlDecode(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLength), 'base64').toString('utf8');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b) return false;
  const aBuf = Buffer.from(a, 'hex');
  const bBuf = Buffer.from(b, 'hex');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

const getWidgetTokenFromRequest = (req: any): string | null => {
  const header = req.headers?.['x-widget-token'] || req.headers?.['X-Widget-Token'];
  if (typeof header === 'string' && header.trim()) {
    return header.trim();
  }
  return null;
};

const verifyWidgetSessionToken = (
  token: string,
  widgetId: string,
  sessionId: string,
  secret: string,
): { valid: boolean; reason?: string } => {
  if (!secret) {
    return { valid: false, reason: 'API_SECRET missing' };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Invalid token format' };
  }

  const [payload, signature] = parts;
  const expected = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  if (!timingSafeEqualHex(signature, expected)) {
    return { valid: false, reason: 'Invalid token signature' };
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(payload)) as { w?: string; s?: string; e?: number };
    if (!decoded?.w || !decoded?.s || !decoded?.e) {
      return { valid: false, reason: 'Invalid token payload' };
    }
    if (decoded.w !== widgetId || decoded.s !== sessionId) {
      return { valid: false, reason: 'Token mismatch' };
    }
    if (Math.floor(Date.now() / 1000) > decoded.e) {
      return { valid: false, reason: 'Token expired' };
    }

    return { valid: true };
  } catch {
    return { valid: false, reason: 'Invalid token payload' };
  }
};

const normalizeIp = (value?: string | null): string => {
  if (!value) return '';
  const trimmed = String(value).trim();
  if (!trimmed) return '';
  const stripped = trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
  return stripped;
};

const getRequestIp = (req: any): string => {
  const xff = (req.headers?.['x-forwarded-for'] || '').toString();
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return normalizeIp(first);
  }

  return normalizeIp(req.ip) || normalizeIp(req.socket?.remoteAddress) || 'unknown';
};

const enforceRateLimit = async (params: { action: string; scopeId: string; ip: string }) => {
  const { action, scopeId, ip } = params;
  const now = Date.now();
  const windowStart = Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;
  const docId = `${action}:${scopeId}:${ip}`;
  const ref = admin.firestore().collection('rateLimits').doc(docId);

  try {
    await admin.firestore().runTransaction(async (tx: admin.firestore.Transaction) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        tx.set(ref, {
          action,
          scopeId,
          ip,
          windowStart,
          count: 1,
          updatedAt: FieldValue.serverTimestamp(),
          expiresAt: new Date(windowStart + RATE_LIMIT_WINDOW_MS * 2)
        });
        return;
      }

      const data = snap.data() || {};
      if (data.windowStart !== windowStart) {
        tx.set(ref, {
          action,
          scopeId,
          ip,
          windowStart,
          count: 1,
          updatedAt: FieldValue.serverTimestamp(),
          expiresAt: new Date(windowStart + RATE_LIMIT_WINDOW_MS * 2)
        });
        return;
      }

      const nextCount = (data.count || 0) + 1;
      if (nextCount > RATE_LIMIT_MAX) {
        throw new Error('rate_limit_exceeded');
      }

      tx.update(ref, {
        count: nextCount,
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    return true;
  } catch (error: any) {
    if (error?.message === 'rate_limit_exceeded') {
      return false;
    }

    logger.warn('Rate limit error', {
      action,
      scopeId,
      ip,
      error: error?.message || error
    });

    return false;
  }
};

const sanitizeText = (value: unknown, maxLen = 2000): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
};

const getFunctionsBaseUrl = (): string => {
  if (process.env.WIDGET_FUNCTIONS_BASE_URL) {
    return process.env.WIDGET_FUNCTIONS_BASE_URL.replace(/\/$/, '');
  }

  if (process.env.FUNCTIONS_EMULATOR) {
    return 'http://localhost:5001/adealo-ce238/us-central1';
  }

  return 'https://us-central1-adealo-ce238.cloudfunctions.net';
};

/**
 * Submit Lead via HTTP
 */
export const submitLeadHttp = onRequest(
  { region: 'us-central1', secrets: [API_SECRET] },
  async (req, res) => {
    res.set('Vary', 'Origin');

    if (req.method === 'OPTIONS') {
      const origin = normalizeOrigin(req);
      const globalAllowedOrigins = buildAllowedOrigins(null, Boolean(process.env.FUNCTIONS_EMULATOR));
      if (!origin || !isOriginAllowed(origin, globalAllowedOrigins)) {
        res.status(403).json({ error: 'Not allowed by CORS' });
        return;
      }

      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Content-Type, Origin, X-Widget-Token, X-Firebase-AppCheck');
      res.status(204).send('');
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method Not Allowed' });
      return;
    }

    try {
      const {
        widgetId,
        sessionId,
        type = 'offline_lead_capture',
        source = 'widget_offline',
        additionalData = {},
        conversationContext = {},
        actionType: requestedActionType,
        actionTeam: requestedActionTeam,
        actionSummary: requestedActionSummary,
        idempotencyKey: requestedIdempotencyKey,
      } = req.body || {};

      if (!widgetId || typeof widgetId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(widgetId)) {
        res.status(400).json({ error: 'Invalid widgetId' });
        return;
      }

      if (!sessionId || typeof sessionId !== 'string') {
        res.status(400).json({ error: 'sessionId is required' });
        return;
      }

      const widgetDoc = await admin.firestore().collection('widgets').doc(widgetId).get();
      if (!widgetDoc.exists) {
        res.status(404).json({ error: 'Widget not found' });
        return;
      }

      const widgetData = widgetDoc.data() || {};
      const isEmulator = Boolean(process.env.FUNCTIONS_EMULATOR);
      const teamId = widgetData.base?.teamId || widgetData.teamId || null;

      if (
        !(await verifyWidgetHttpAppCheck({
          req,
          res,
          isEmulator,
          teamId,
          widgetId,
          endpoint: 'submitLeadHttp',
        }))
      ) {
        return;
      }

      const originToCheck = normalizeOrigin(req);
      const allowedOrigins = buildAllowedOrigins(widgetData as Record<string, any>, isEmulator);
      if (!originToCheck || !isOriginAllowed(originToCheck, allowedOrigins)) {
        res.status(403).json({ error: 'Not allowed by CORS' });
        return;
      }

      res.set('Access-Control-Allow-Origin', originToCheck);

      const widgetToken = getWidgetTokenFromRequest(req);
      if (!widgetToken) {
        res.status(401).json({ error: 'Widget token required' });
        return;
      }

      const validation = verifyWidgetSessionToken(
        widgetToken,
        widgetId,
        sessionId,
        API_SECRET.value() || '',
      );
      if (!validation.valid) {
        res.status(401).json({ error: validation.reason || 'Unauthorized' });
        return;
      }

      const rateOk = await enforceRateLimit({
        action: 'lead_capture',
        scopeId: widgetId,
        ip: getRequestIp(req),
      });
      if (!rateOk) {
        res.status(429).json({ error: 'Rate limit exceeded' });
        return;
      }

      // Basic bot trap.
      if (sanitizeText((req.body || {}).website)) {
        res.status(200).json({ success: true, ignored: true });
        return;
      }

      const name = sanitizeText((req.body || {}).name, 200);
      const email = sanitizeText((req.body || {}).email, 320)?.toLowerCase();
      const message = sanitizeText((req.body || {}).message, 5000);
      const phone = sanitizeText((req.body || {}).phone, 50);
      const reason = sanitizeText((additionalData as any)?.reason, 200);
      const actionType = inferActionType({
        explicit: requestedActionType,
        type,
        source,
        reason,
        message,
      });
      const actionTeam = sanitizeText(requestedActionTeam, 80) || teamForAction(actionType);
      const idempotencyKey = sanitizeText(requestedIdempotencyKey, 256);
      const idempotencyHash = idempotencyKey
        ? crypto
            .createHash('sha256')
            .update(`${widgetId}:${sessionId}:${idempotencyKey}`)
            .digest('hex')
            .slice(0, 32)
        : null;

      if (idempotencyHash) {
        const existing = await admin
          .database()
          .ref(`/widget_sessions/${widgetId}/${sessionId}/nextActionIdempotency/${idempotencyHash}`)
          .get();
        if (existing.exists()) {
          const value = existing.val() || {};
          res.status(200).json({
            success: true,
            deduped: true,
            leadId: value.leadId || null,
            nextAction: value.nextAction || null,
            message: 'Request already captured',
            type: value.nextAction?.type || actionType,
            timestamp: new Date().toISOString(),
          });
          return;
        }
      }

      if (!email && !phone && !message) {
        res.status(400).json({
          error: 'At least one contact method (email, phone) or message is required',
        });
        return;
      }

      if (email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
          res.status(400).json({ error: 'Invalid email format' });
          return;
        }
      }

      const leadData: Record<string, any> = {
        widgetId,
        sessionId,
        teamId: teamId || 'unknown',
        type: sanitizeText(type, 100) || 'offline_lead_capture',
        source: sanitizeText(source, 100) || 'widget_offline',
        additionalData: typeof additionalData === 'object' && additionalData ? additionalData : {},
        conversationContext: typeof conversationContext === 'object' && conversationContext ? conversationContext : {},
        timestamp: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        url: sanitizeText((req.body || {}).url || req.headers.referer || 'unknown', 2000),
        userAgent: sanitizeText(req.headers['user-agent'] || 'unknown', 1024),
        ipAddress: getRequestIp(req),
        status: 'new',
        processed: false,
      };

      if (name) {
        leadData.name = name;
        leadData.customerName = name;
      }

      if (email) {
        leadData.email = email;
        leadData.customerEmail = email;
      }

      if (message) {
        leadData.message = message;
      }

      if (phone) {
        leadData.phone = phone;
      }

      const nextAction = {
        type: actionType,
        status: 'new',
        team: actionTeam,
        visitorEmail: email || null,
        visitorPhone: phone || null,
        summary:
          sanitizeText(requestedActionSummary, 1000) ||
          buildActionSummary({ actionType, message, reason, email, phone }),
        sourceConversationId: sessionId,
        sourceSessionId: sessionId,
        createdBy: 'ai_agent',
        requiresHuman: true,
        sourceLeadType: leadData.type,
      };

      leadData.nextAction = nextAction;

      const leadRef = await admin.firestore().collection('leads').add(leadData);
      const rtdbAction = {
        ...nextAction,
        leadId: leadRef.id,
        createdAt: { '.sv': 'timestamp' },
      };

      const sessionUpdate: Record<string, any> = {
        nextAction: rtdbAction,
        [`nextActions/${leadRef.id}`]: rtdbAction,
        humanFollowUpRequired: true,
        handoffSource: leadData.source,
        handoffRequestedAt: { '.sv': 'timestamp' },
      };

      if (idempotencyHash) {
        sessionUpdate[`nextActionIdempotency/${idempotencyHash}`] = {
          leadId: leadRef.id,
          nextAction: rtdbAction,
          createdAt: { '.sv': 'timestamp' },
        };
      }

      await admin
        .database()
        .ref(`/widget_sessions/${widgetId}/${sessionId}`)
        .update(sessionUpdate);

      await admin.firestore().collection('widgets').doc(widgetId).set({
        stats: {
          leads: FieldValue.increment(1),
          lastLeadCaptured: FieldValue.serverTimestamp(),
        },
      }, { merge: true });

      res.status(200).json({
        success: true,
        leadId: leadRef.id,
        message: 'Lead captured successfully',
        type: leadData.type,
        nextAction: {
          ...nextAction,
          leadId: leadRef.id,
          createdAt: new Date().toISOString(),
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error: any) {
      logger.error('Error in submitLeadHttp', {
        message: error?.message,
        stack: error?.stack,
      });

      res.status(500).json({
        error: 'Internal server error',
      });
    }
  }
);

/**
 * Get Lead Capture Configuration
 */
export const getLeadCaptureConfig = onCall({ enforceAppCheck: true }, async (request) => {
  try {
    const widgetId = request.data.widgetId;

    if (!widgetId) {
      throw new Error('The function must be called with a widgetId.');
    }

    const widgetDoc = await admin.firestore().collection('widgets').doc(widgetId).get();

    if (!widgetDoc.exists) {
      throw new Error('Widget configuration not found.');
    }

    const widgetConfig = widgetDoc.data();

    return {
      enabled: widgetConfig?.features?.chat?.offlineLeadCapture?.enabled || true,
      requiredFields: widgetConfig?.features?.chat?.offlineLeadCapture?.requiredFields || ['name', 'email', 'message'],
      optionalFields: widgetConfig?.features?.chat?.offlineLeadCapture?.optionalFields || ['phone'],
      formTitle: widgetConfig?.features?.chat?.offlineLeadCapture?.formTitle || 'Leave us a message',
      successMessage: widgetConfig?.features?.chat?.offlineLeadCapture?.successMessage || 'Thank you! We\'ll get back to you soon.',
      submitEndpoint: `${getFunctionsBaseUrl()}/submitLeadHttp`,
    };
  } catch (error: any) {
    logger.error('Error getting lead capture configuration', {
      message: error?.message,
      stack: error?.stack,
    });

    throw new Error('Error retrieving lead capture configuration.');
  }
});
