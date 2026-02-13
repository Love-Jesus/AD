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
exports.validateCsrfToken = exports.csrfToken = void 0;
/**
 * CSRF Token Functions
 */
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const app_check_1 = require("firebase-admin/app-check");
const crypto = __importStar(require("crypto"));
const logger_1 = require("./utils/logger");
const logger = (0, logger_1.createLogger)('CSRFToken');
try {
    admin.initializeApp();
}
catch {
    logger.info('Firebase admin already initialized');
}
const TOKEN_EXPIRY = 30 * 60 * 1000;
const isTrue = (value) => value === 'true';
const isFalse = (value) => value === 'false';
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
const parseAllowedOrigins = (value) => {
    if (!value)
        return [];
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
const getAllowedOrigins = () => {
    const envOrigins = parseAllowedOrigins(process.env.CSRF_ALLOWED_ORIGINS);
    const base = envOrigins.length ? envOrigins : DEFAULT_ALLOWED_ORIGINS;
    if (process.env.FUNCTIONS_EMULATOR) {
        return Array.from(new Set([...base, ...LOCAL_ALLOWED_ORIGINS]));
    }
    return base;
};
const isOriginAllowed = (origin, allowedOrigins) => {
    let originUrl;
    try {
        originUrl = new URL(origin);
    }
    catch {
        return false;
    }
    return allowedOrigins.some((allowed) => {
        if (allowed === origin)
            return true;
        if (allowed.startsWith('*.')) {
            return originUrl.hostname.endsWith(allowed.slice(1));
        }
        if (allowed.endsWith(':*')) {
            try {
                const allowedUrl = new URL(allowed.replace(':*', ''));
                return originUrl.protocol === allowedUrl.protocol && originUrl.hostname === allowedUrl.hostname;
            }
            catch {
                return false;
            }
        }
        return false;
    });
};
const setCorsHeaders = (res, origin) => {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Firebase-AppCheck');
    res.set('Access-Control-Expose-Headers', 'Content-Type, X-CSRF-Token');
    res.set('Access-Control-Max-Age', '3600');
    res.set('Vary', 'Origin');
};
const verifyCsrfHttpAppCheck = async (req, res) => {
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
        await (0, app_check_1.getAppCheck)().verifyToken(appCheckToken);
        return true;
    }
    catch (error) {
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
function generateToken() {
    return crypto.randomBytes(32).toString('hex');
}
async function storeToken(token, expiry) {
    const tokenDoc = await admin.firestore().collection('csrf-tokens').add({
        token,
        expiry,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return tokenDoc.id;
}
async function validateToken(token) {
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
async function cleanupExpiredTokens() {
    const expiredTokensSnapshot = await admin.firestore()
        .collection('csrf-tokens')
        .where('expiry', '<', Date.now())
        .limit(100)
        .get();
    let count = 0;
    for (const doc of expiredTokensSnapshot.docs) {
        try {
            await doc.ref.delete();
            count++;
        }
        catch (error) {
            logger.error('Error deleting token', error);
        }
    }
    if (count > 0) {
        logger.info(`Cleaned up ${count} expired CSRF tokens`);
    }
}
exports.csrfToken = (0, https_1.onRequest)(async (req, res) => {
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
    }
    catch (error) {
        logger.error('Error generating CSRF token', error);
        res.status(500).json({
            error: 'Internal server error',
            message: error.message || 'Unknown error',
        });
    }
});
exports.validateCsrfToken = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    try {
        const token = request.data.token;
        if (!token) {
            throw new Error('Token is required');
        }
        const isValid = await validateToken(token);
        return { valid: isValid };
    }
    catch (error) {
        logger.error('Error validating CSRF token', error);
        throw new Error('Error validating CSRF token');
    }
});
//# sourceMappingURL=csrf-token.js.map