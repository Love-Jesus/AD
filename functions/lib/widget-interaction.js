"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.trackWidgetInteractionHttp = void 0;
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const admin = __importStar(require("firebase-admin"));
const crypto = __importStar(require("crypto"));
const logger_1 = require("./utils/logger");
const appCheck_1 = require("./services/widget/appCheck");
const firestore_1 = require("firebase-admin/firestore");
// Create a logger for this module
const logger = (0, logger_1.createLogger)('WidgetInteraction');
// Initialize Firebase Admin SDK (if not already done)
if (admin.apps.length === 0) {
    admin.initializeApp();
}
const API_SECRET = (0, params_1.defineSecret)('API_SECRET');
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
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
// 60 req/min normal + 20 burst
const RATE_LIMIT_MAX = 80;
const stripPort = (ip) => {
    if (!ip)
        return '';
    if (ip.startsWith('[') && ip.includes(']')) {
        const end = ip.indexOf(']');
        return ip.slice(1, end);
    }
    const parts = ip.split(':');
    if (parts.length === 2 && /^\d+$/.test(parts[1])) {
        return parts[0];
    }
    return ip;
};
const isPrivateIpv4 = (ip) => {
    const parts = ip.split('.');
    if (parts.length !== 4)
        return false;
    const [a, b] = parts.map((p) => parseInt(p, 10));
    if ([a, b].some((n) => Number.isNaN(n)))
        return false;
    if (a === 10)
        return true;
    if (a === 127)
        return true;
    if (a === 192 && b === 168)
        return true;
    if (a === 172 && b >= 16 && b <= 31)
        return true;
    if (a === 100 && b >= 64 && b <= 127)
        return true;
    return false;
};
const isPrivateIpv6 = (ip) => {
    const normalized = ip.toLowerCase();
    if (normalized === '::1')
        return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd'))
        return true;
    return false;
};
const normalizeIp = (value) => {
    if (!value)
        return '';
    const trimmed = String(value).trim();
    if (!trimmed)
        return '';
    const stripped = stripPort(trimmed);
    return stripped.startsWith('::ffff:') ? stripped.slice(7) : stripped;
};
const isPrivateIp = (value) => {
    if (!value)
        return false;
    const ip = normalizeIp(value);
    if (!ip)
        return false;
    if (ip.includes('.'))
        return isPrivateIpv4(ip);
    if (ip.includes(':'))
        return isPrivateIpv6(ip);
    return false;
};
const buildFallbackIp = (req) => {
    const userAgent = (req.headers?.['user-agent'] || '').toString();
    const seed = userAgent || 'unknown';
    const hash = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 16);
    return `unknown:${hash}`;
};
const getRequestIp = (req) => {
    const realIp = normalizeIp(req.headers?.['x-real-ip']);
    if (realIp && !isPrivateIp(realIp))
        return realIp;
    const forwarded = (req.headers?.['x-forwarded-for'] || '').toString();
    if (forwarded) {
        const first = forwarded
            .split(',')
            .map((part) => normalizeIp(part))
            .find((ip) => ip && !isPrivateIp(ip));
        if (first)
            return first;
    }
    const reqIp = normalizeIp(req.ip);
    if (reqIp)
        return reqIp;
    const remote = normalizeIp(req.socket?.remoteAddress);
    if (remote)
        return remote;
    return buildFallbackIp(req);
};
const parseAllowedOrigins = (value) => {
    if (!value) {
        return [];
    }
    if (Array.isArray(value)) {
        return value
            .filter((entry) => typeof entry === 'string')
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
const isOriginAllowed = (origin, allowedOrigins) => {
    if (allowedOrigins.includes('*')) {
        return true;
    }
    let originUrl;
    try {
        originUrl = new URL(origin);
    }
    catch {
        return false;
    }
    return allowedOrigins.some((allowed) => {
        if (allowed === origin) {
            return true;
        }
        if (allowed.endsWith(':*')) {
            try {
                const allowedUrl = new URL(`${allowed.replace(':*', '')}`);
                return (originUrl.protocol === allowedUrl.protocol &&
                    originUrl.hostname === allowedUrl.hostname);
            }
            catch {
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
const buildAllowedOrigins = (widgetData, isEmulator) => {
    const envAllowedOrigins = parseAllowedOrigins(process.env.WIDGET_ALLOWED_ORIGINS);
    const baseAllowedOrigins = envAllowedOrigins.length ? envAllowedOrigins : DEFAULT_ALLOWED_ORIGINS;
    const configAllowedOrigins = parseAllowedOrigins(widgetData?.security?.allowedOrigins ?? widgetData?.allowedOrigins);
    const localAllowedOrigins = isEmulator ? LOCAL_ALLOWED_ORIGINS : [];
    return Array.from(new Set([...baseAllowedOrigins, ...configAllowedOrigins, ...localAllowedOrigins]));
};
function base64UrlDecode(value) {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (padded.length % 4)) % 4;
    return Buffer.from(padded + '='.repeat(padLength), 'base64').toString('utf8');
}
function timingSafeEqualHex(a, b) {
    if (!a || !b)
        return false;
    const aBuf = Buffer.from(a, 'hex');
    const bBuf = Buffer.from(b, 'hex');
    if (aBuf.length !== bBuf.length)
        return false;
    return crypto.timingSafeEqual(aBuf, bBuf);
}
function getWidgetTokenFromRequest(req) {
    const header = req.headers?.['x-widget-token'] || req.headers?.['X-Widget-Token'];
    if (typeof header === 'string' && header.trim()) {
        return header.trim();
    }
    return null;
}
function verifyWidgetSessionToken(token, widgetId, sessionId, secret) {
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
        const decoded = JSON.parse(base64UrlDecode(payload));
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
    }
    catch {
        return { valid: false, reason: 'Invalid token payload' };
    }
}
const enforceRateLimit = async (params) => {
    const { action, scopeId, ip } = params;
    const now = Date.now();
    const windowStart = Math.floor(now / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;
    const docId = `${action}:${scopeId}:${ip}`;
    const ref = admin.firestore().collection('rateLimits').doc(docId);
    try {
        await admin.firestore().runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) {
                tx.set(ref, {
                    action,
                    scopeId,
                    ip,
                    windowStart,
                    count: 1,
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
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
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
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
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            });
        });
        return true;
    }
    catch (error) {
        if (error?.message === 'rate_limit_exceeded') {
            return false;
        }
        logger.warn('Rate limit error', { action, scopeId, ip, error: error?.message || error });
        return false;
    }
};
/**
 * Track widget interaction
 * This function tracks interactions with the widget using visitor UID for authentication
 */
exports.trackWidgetInteractionHttp = (0, https_1.onRequest)({ region: 'us-central1', secrets: [API_SECRET] }, async (req, res) => {
    res.set('Vary', 'Origin');
    const requestOrigin = (req.headers.origin || '').toString();
    const globalAllowedOrigins = buildAllowedOrigins(null, Boolean(process.env.FUNCTIONS_EMULATOR));
    if (req.method === 'OPTIONS') {
        if (!requestOrigin || !isOriginAllowed(requestOrigin, globalAllowedOrigins)) {
            res.status(403).json({ error: 'Not allowed by CORS' });
            return;
        }
        res.set('Access-Control-Allow-Origin', requestOrigin);
        res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.set('Access-Control-Allow-Headers', 'Content-Type, Origin, X-Widget-Token, X-Firebase-AppCheck');
        res.set('Access-Control-Max-Age', '86400');
        res.status(204).end();
        return;
    }
    // Enforce POST method
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    try {
        const { widgetId, sessionId, eventType, data, timestamp: eventTimestamp, url, referrer, userAgent, visitorUid } = req.body;
        // Validate required fields
        if (!widgetId || !eventType || !visitorUid) {
            logger.warn('Missing required fields', { widgetId, eventType, visitorUid });
            res.status(400).json({ error: 'Missing required fields' });
            return;
        }
        // Validate field types
        if (typeof widgetId !== 'string' || typeof eventType !== 'string' || typeof visitorUid !== 'string') {
            logger.warn('Invalid field types', { widgetId, eventType, visitorUid });
            res.status(400).json({ error: 'Invalid field types' });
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
        if (!(await (0, appCheck_1.verifyWidgetHttpAppCheck)({
            req,
            res,
            isEmulator,
            teamId,
            widgetId,
            endpoint: 'trackWidgetInteractionHttp',
        }))) {
            return;
        }
        const allowedOrigins = buildAllowedOrigins(widgetData, isEmulator);
        const originHeader = (req.headers.origin || '').toString();
        const refererHeader = (req.headers.referer || '').toString();
        let originToCheck = originHeader;
        if (!originToCheck && refererHeader) {
            try {
                originToCheck = new URL(refererHeader).origin;
            }
            catch {
                originToCheck = '';
            }
        }
        if (!originToCheck || !isOriginAllowed(originToCheck, allowedOrigins)) {
            res.status(403).json({ error: 'Not allowed by CORS' });
            return;
        }
        res.set('Access-Control-Allow-Origin', originToCheck);
        const token = getWidgetTokenFromRequest(req);
        if (token) {
            if (!sessionId || typeof sessionId !== 'string') {
                res.status(400).json({ error: 'sessionId is required when using widget token' });
                return;
            }
            const secret = API_SECRET.value() || '';
            const validation = verifyWidgetSessionToken(token, widgetId, sessionId, secret);
            if (!validation.valid) {
                res.status(401).json({ error: validation.reason || 'Unauthorized' });
                return;
            }
        }
        const rateOk = await enforceRateLimit({
            action: 'widget_interaction',
            scopeId: widgetId,
            ip: getRequestIp(req)
        });
        if (!rateOk) {
            res.status(429).json({ error: 'Rate limit exceeded' });
            return;
        }
        // Create interaction document
        const interactionData = {
            widgetId,
            sessionId: sessionId || null,
            eventType,
            data: data || {},
            timestamp: eventTimestamp ? new Date(eventTimestamp) : firestore_1.FieldValue.serverTimestamp(),
            url: url || '',
            referrer: referrer || '',
            userAgent: userAgent || '',
            visitorUid,
            createdAt: firestore_1.FieldValue.serverTimestamp()
        };
        // Save interaction
        await admin.firestore().collection('widget-interactions').add(interactionData);
        // Update widget stats
        await admin.firestore().collection('widgets').doc(widgetId).set({
            stats: {
                interactions: firestore_1.FieldValue.increment(1),
                lastInteraction: firestore_1.FieldValue.serverTimestamp()
            }
        }, { merge: true });
        res.status(200).json({ success: true });
    }
    catch (error) {
        logger.error('Error tracking widget interaction', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
//# sourceMappingURL=widget-interaction.js.map