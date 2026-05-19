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
exports.captureFunctionsException = exports.initFunctionsSentry = void 0;
const Sentry = __importStar(require("@sentry/node"));
const firebase_functions_1 = require("firebase-functions");
const DEFAULT_FUNCTIONS_SENTRY_DSN = 'https://7f77f0e39b9436751a00a4dce9935cdd@o4510369065598976.ingest.de.sentry.io/4510929156440144';
const SENSITIVE_KEY_PATTERN = /(authorization|cookie|token|secret|password|api[-_]?key|session|email|phone)/i;
let sentryInitialized = false;
function parseBooleanEnv(name, fallback) {
    const rawValue = process.env[name];
    if (typeof rawValue !== 'string')
        return fallback;
    const normalized = rawValue.trim().toLowerCase();
    if (!normalized)
        return fallback;
    return normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no';
}
function parseNumberEnv(name, fallback) {
    const rawValue = process.env[name];
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed))
        return fallback;
    return parsed;
}
function clampSampleRate(value) {
    return Math.max(0, Math.min(1, value));
}
function sanitizeSentryPayload(value, depth = 0) {
    if (depth > 6)
        return '[Truncated]';
    if (Array.isArray(value)) {
        return value.map((entry) => sanitizeSentryPayload(entry, depth + 1));
    }
    if (value && typeof value === 'object') {
        const inputRecord = value;
        const outputRecord = {};
        for (const [key, nestedValue] of Object.entries(inputRecord)) {
            if (SENSITIVE_KEY_PATTERN.test(key)) {
                outputRecord[key] = '[Redacted]';
            }
            else {
                outputRecord[key] = sanitizeSentryPayload(nestedValue, depth + 1);
            }
        }
        return outputRecord;
    }
    return value;
}
const beforeSend = (event) => {
    try {
        return sanitizeSentryPayload(event);
    }
    catch {
        return event;
    }
};
const beforeBreadcrumb = (breadcrumb) => {
    try {
        return sanitizeSentryPayload(breadcrumb);
    }
    catch {
        return breadcrumb;
    }
};
const toError = (error) => {
    if (error instanceof Error)
        return error;
    if (typeof error === 'string')
        return new Error(error);
    try {
        return new Error(JSON.stringify(error));
    }
    catch {
        return new Error(String(error));
    }
};
const initFunctionsSentry = () => {
    if (sentryInitialized)
        return;
    const dsn = (process.env.FUNCTIONS_SENTRY_DSN ||
        process.env.SENTRY_DSN ||
        DEFAULT_FUNCTIONS_SENTRY_DSN).trim();
    if (!dsn) {
        firebase_functions_1.logger.info('Functions Sentry disabled: no DSN configured');
        sentryInitialized = true;
        return;
    }
    try {
        Sentry.init({
            dsn,
            environment: (process.env.FUNCTIONS_SENTRY_ENVIRONMENT ||
                process.env.SENTRY_ENVIRONMENT ||
                process.env.GCLOUD_PROJECT ||
                'production').trim(),
            release: (process.env.FUNCTIONS_SENTRY_RELEASE ||
                process.env.SENTRY_RELEASE ||
                process.env.K_REVISION ||
                'adealo-functions@local').trim(),
            sendDefaultPii: parseBooleanEnv('FUNCTIONS_SENTRY_SEND_DEFAULT_PII', false),
            tracesSampleRate: clampSampleRate(parseNumberEnv('FUNCTIONS_SENTRY_TRACES_SAMPLE_RATE', 0.2)),
            profilesSampleRate: clampSampleRate(parseNumberEnv('FUNCTIONS_SENTRY_PROFILES_SAMPLE_RATE', 0.05)),
            maxBreadcrumbs: Math.max(0, Math.floor(parseNumberEnv('FUNCTIONS_SENTRY_MAX_BREADCRUMBS', 100))),
            beforeSend,
            beforeBreadcrumb,
        });
        Sentry.setTag('service', 'adealo-functions');
        Sentry.setTag('component', 'firebase-functions');
        Sentry.setContext('runtime', {
            gcloudProject: process.env.GCLOUD_PROJECT || null,
            kService: process.env.K_SERVICE || null,
            kRevision: process.env.K_REVISION || null,
        });
        process.on('uncaughtExceptionMonitor', (error) => {
            Sentry.captureException(error);
        });
        process.on('unhandledRejection', (reason) => {
            Sentry.captureException(toError(reason));
        });
        firebase_functions_1.logger.info('Functions Sentry initialized');
    }
    catch (error) {
        firebase_functions_1.logger.error('Functions Sentry initialization failed', toError(error));
    }
    sentryInitialized = true;
};
exports.initFunctionsSentry = initFunctionsSentry;
const captureFunctionsException = (error, context) => {
    (0, exports.initFunctionsSentry)();
    const normalizedError = toError(error);
    if (context && typeof context === 'object') {
        Sentry.withScope((scope) => {
            for (const [key, value] of Object.entries(context)) {
                scope.setExtra(key, sanitizeSentryPayload(value));
            }
            Sentry.captureException(normalizedError);
        });
        return;
    }
    Sentry.captureException(normalizedError);
};
exports.captureFunctionsException = captureFunctionsException;
//# sourceMappingURL=sentry.js.map