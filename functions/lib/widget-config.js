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
exports.widget = exports.getWidgetConfigHttp = exports.getWidgetConfig = void 0;
/**
 * Widget Configuration Functions
 *
 * This module provides Firebase Functions for the widget configuration system.
 */
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const admin = __importStar(require("firebase-admin"));
const configManager_1 = require("./services/widget/configManager"); // Assuming this fetches from Firestore
const appCheck_1 = require("./services/widget/appCheck");
const logger_1 = require("./utils/logger");
const plan_normalization_1 = require("./utils/plan-normalization");
const sentry_1 = require("./monitoring/sentry");
// Create a logger for this module
const logger = (0, logger_1.createLogger)('WidgetConfig');
const LOCAL_ALLOWED_ORIGINS = [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:5000',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5000',
];
function parseAllowedOrigins(value) {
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
}
function isOriginAllowed(origin, allowedOrigins) {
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
}
function buildAllowedOrigins(fullConfig, isEmulator) {
    const envAllowedOrigins = parseAllowedOrigins(process.env.WIDGET_ALLOWED_ORIGINS);
    const configAllowedOrigins = parseAllowedOrigins(fullConfig?.security?.allowedOrigins ?? fullConfig?.allowedOrigins);
    const localAllowedOrigins = isEmulator ? LOCAL_ALLOWED_ORIGINS : [];
    return Array.from(new Set([...envAllowedOrigins, ...configAllowedOrigins, ...localAllowedOrigins]));
}
function setCorsHeaders(res, origin) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, X-Firebase-AppCheck');
    res.set('Vary', 'Origin');
}
function getFunctionsBaseUrl() {
    if (process.env.WIDGET_FUNCTIONS_BASE_URL) {
        return process.env.WIDGET_FUNCTIONS_BASE_URL.replace(/\/$/, '');
    }
    const projectId = process.env.GCLOUD_PROJECT || 'adealo-ce238';
    return process.env.FUNCTIONS_EMULATOR
        ? `http://localhost:5001/${projectId}/us-central1`
        : 'https://us-central1-adealo-ce238.cloudfunctions.net';
}
const DEFAULT_WIDGET_SENTRY_DSN = 'https://6948834826433f306cbc61d09155af7c@o4510369065598976.ingest.de.sentry.io/4510923201249360';
function parseBooleanEnv(value, fallback) {
    if (typeof value === 'boolean')
        return value;
    if (typeof value !== 'string')
        return fallback;
    const normalized = value.trim().toLowerCase();
    if (!normalized)
        return fallback;
    return normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no';
}
function parseSampleRate(value, fallback) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed))
        return fallback;
    return Math.max(0, Math.min(1, parsed));
}
const DEFAULT_ROUTING = {
    firstResponder: "human",
    aiState: "off",
    agentId: null,
    talkToHumanEnabled: false,
    handoffPolicy: {
        onRequest: false,
        onLowConfidence: true,
        onNoAnswer: true,
        onSensitiveTopic: false
    },
    availability: {
        timezone: "UTC",
        schedule: [{ days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }],
        awayBehavior: "showContactForm"
    },
    offlineBehavior: {
        mode: "contactForm",
        contactFormFields: ["name", "email", "message"],
        autoReplyMessage: "We'll get back to you shortly."
    },
    endUserDisclosure: {
        showAIBadge: true,
        aiIntroMessage: "You're chatting with an AI assistant.",
        expectationsText: "Ask about pricing, support, or setup."
    },
    rollout: {
        testModeAudience: { type: "teammates" },
        liveAudience: { type: "all" },
        allowedDomains: []
    },
    lastAIPreviewAt: null
};
function normalizeFirstResponderMode(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'ai' || normalized === 'ai_first')
        return 'ai_first';
    if (normalized === 'hybrid')
        return 'hybrid';
    return 'human';
}
function firstResponderRoutesToAI(firstResponder) {
    const normalized = normalizeFirstResponderMode(firstResponder);
    return normalized === 'ai_first' || normalized === 'hybrid';
}
function normalizeRouting(input) {
    const firstResponder = normalizeFirstResponderMode(input?.firstResponder);
    return {
        ...DEFAULT_ROUTING,
        ...(input || {}),
        firstResponder,
        handoffPolicy: {
            ...DEFAULT_ROUTING.handoffPolicy,
            ...(input?.handoffPolicy || {})
        },
        availability: {
            ...DEFAULT_ROUTING.availability,
            ...(input?.availability || {}),
            schedule: input?.availability?.schedule?.length
                ? input.availability.schedule
                : DEFAULT_ROUTING.availability.schedule
        },
        offlineBehavior: {
            ...DEFAULT_ROUTING.offlineBehavior,
            ...(input?.offlineBehavior || {})
        },
        endUserDisclosure: {
            ...DEFAULT_ROUTING.endUserDisclosure,
            ...(input?.endUserDisclosure || {})
        },
        rollout: {
            ...DEFAULT_ROUTING.rollout,
            ...(input?.rollout || {}),
            testModeAudience: {
                ...DEFAULT_ROUTING.rollout.testModeAudience,
                ...(input?.rollout?.testModeAudience || {})
            },
            liveAudience: {
                ...DEFAULT_ROUTING.rollout.liveAudience,
                ...(input?.rollout?.liveAudience || {})
            },
            allowedDomains: input?.rollout?.allowedDomains ?? DEFAULT_ROUTING.rollout.allowedDomains
        }
    };
}
function resolveAiRuntimeIdentity(agentData, teamData) {
    const pickString = (...values) => {
        for (const value of values) {
            if (typeof value === 'string' && value.trim().length > 0) {
                return value.trim();
            }
        }
        return '';
    };
    const name = pickString(agentData?.agent_name, agentData?.name, teamData?.agent_name, 'Assistant');
    const avatar = pickString(agentData?.avatarUrl, agentData?.agent_avatar_url, agentData?.agentAvatarUrl, teamData?.avatarUrl, teamData?.agent_avatar_url);
    return { name, avatar };
}
function normalizeSlug(value) {
    return (value || "")
        .trim()
        .toLowerCase()
        .replace(/['"]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}
function normalizeHost(value) {
    let host = (value || "").trim().toLowerCase();
    host = host.replace(/^https?:\/\//, "");
    host = host.split("/")[0];
    host = host.replace(/:\d+$/, "");
    host = host.replace(/\.+$/, "");
    return host;
}
function getOriginHost(origin) {
    try {
        return new URL(origin).hostname.trim().toLowerCase();
    }
    catch {
        return '';
    }
}
function isLocalHost(host) {
    if (!host)
        return true;
    return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');
}
function shouldTrackInstallOrigin(origin, isEmulator) {
    if (!origin || isEmulator)
        return false;
    const host = getOriginHost(origin);
    if (!host)
        return false;
    return !isLocalHost(host);
}
// Define Firebase secrets
const webApiKey = (0, params_1.defineSecret)('WEB_API_KEY');
const authDomain = (0, params_1.defineSecret)('AUTH_DOMAIN');
const databaseUrl = (0, params_1.defineSecret)('DATABASE_URL');
const projectId = (0, params_1.defineSecret)('PROJECT_ID');
const storageBucket = (0, params_1.defineSecret)('STORAGE_BUCKET');
const messagingSenderId = (0, params_1.defineSecret)('MESSAGING_SENDER_ID');
const webAppId = (0, params_1.defineSecret)('WEB_APP_ID');
const safeSecretValue = (secret) => {
    try {
        return secret.value() || '';
    }
    catch {
        return '';
    }
};
// Initialize Firebase Admin SDK (if not already done in index.ts or similar)
if (admin.apps.length === 0) {
    admin.initializeApp();
}
/**
 * Get a widget configuration
 *
 * This function returns the configuration for a specific widget.
 *
 * @param widgetId The widget ID
 * @returns The widget configuration
 */
exports.getWidgetConfig = (0, https_1.onCall)({
    enforceAppCheck: true,
    secrets: [webApiKey, authDomain, databaseUrl, projectId, storageBucket, messagingSenderId, webAppId]
}, async (request) => {
    try {
        const widgetId = request.data.widgetId;
        if (!widgetId) {
            throw new Error('The function must be called with a widgetId.');
        }
        const config = await configManager_1.configManager.getConfig(widgetId);
        if (!config) {
            throw new Error('Widget configuration not found.');
        }
        const teamId = config.base?.teamId || config.teamId;
        const rawRouting = config.routing || config.base?.routing;
        const routing = normalizeRouting(rawRouting);
        const agentId = routing?.agentId || config.base?.agentId || config.agentId;
        if (!teamId) {
            return config;
        }
        const teamDoc = await admin.firestore().collection('teams').doc(teamId).get();
        const teamData = teamDoc.exists ? teamDoc.data() : null;
        let agentData = null;
        if (agentId) {
            const agentDoc = await admin.firestore().collection('agents').doc(agentId).get();
            agentData = agentDoc.exists ? agentDoc.data() : null;
        }
        const mergedConfig = {
            ...config,
            base: {
                ...(config.base || {}),
                teamId,
                widgetId: config.base?.widgetId || widgetId || config.widgetId || config.id,
                agentId
            },
            routing: {
                ...routing,
                agentId
            },
            chatConfig: {
                ...(config.chatConfig || {})
            }
        };
        const handoffSource = agentData?.handoff_settings || teamData?.handoff_settings;
        if (handoffSource) {
            mergedConfig.chatConfig = {
                ...(mergedConfig.chatConfig || {}),
                handoff: {
                    ...(handoffSource || {}),
                    ...((config.chatConfig && config.chatConfig.handoff) || {}),
                    capture: {
                        ...(handoffSource?.capture || {}),
                        ...((config.chatConfig && config.chatConfig.handoff && config.chatConfig.handoff.capture) || {}),
                        fields: {
                            ...(handoffSource?.capture?.fields || {}),
                            ...((config.chatConfig && config.chatConfig.handoff && config.chatConfig.handoff.capture && config.chatConfig.handoff.capture.fields) || {})
                        }
                    }
                }
            };
        }
        const aiIdentity = resolveAiRuntimeIdentity(agentData, teamData);
        const mergedChatFeature = {
            ...((config.features && config.features.chat) || {})
        };
        mergedChatFeature.agentName = aiIdentity.name;
        mergedChatFeature.aiName = aiIdentity.name;
        mergedChatFeature.name = aiIdentity.name;
        if (aiIdentity.avatar) {
            mergedChatFeature.agentAvatar = aiIdentity.avatar;
        }
        mergedConfig.features = {
            ...(config.features || {}),
            chat: mergedChatFeature
        };
        const billingBlocked = teamData?.subscriptionStatus === 'past_due' || teamData?.subscriptionStatus === 'unpaid';
        const isTrialing = teamData?.subscriptionStatus === 'trialing';
        const isActive = teamData?.subscriptionStatus === 'active';
        // planType is intended paid plan, not entitlement source of truth
        const hasPaidAIPlan = (0, plan_normalization_1.hasAiIncludedPlan)(teamData?.planType);
        const aiEntitled = Boolean(teamData) && (isTrialing || (hasPaidAIPlan && isActive)) && !billingBlocked;
        const routingAllowsAI = firstResponderRoutesToAI(routing.firstResponder) && routing.aiState !== 'off';
        const aiEnabled = aiEntitled && routingAllowsAI;
        mergedConfig.runtime = {
            ai: {
                enabled: aiEnabled,
                state: routing.aiState,
                firstResponder: routing.firstResponder,
                agentId,
                agentName: aiIdentity.name,
                agentAvatar: aiIdentity.avatar,
                disclosure: routing.endUserDisclosure,
                handoffPolicy: routing.handoffPolicy,
                talkToHumanEnabled: routing.talkToHumanEnabled,
                availability: routing.availability,
                offlineBehavior: routing.offlineBehavior,
                rollout: routing.rollout
            }
        };
        return mergedConfig;
    }
    catch (error) {
        logger.error('Error getting widget configuration:', error);
        (0, sentry_1.captureFunctionsException)(error, {
            module: 'widget-config',
            handler: 'getWidgetConfig',
            widgetId: request.data?.widgetId || null,
        });
        throw new Error('Error retrieving widget configuration.');
    }
});
/**
 * Get a widget configuration via HTTP
 *
 * This function returns the configuration for a specific widget via HTTP.
 *
 * @param widgetId The widget ID (query parameter)
 * @returns The filtered, client-safe widget configuration
 */
exports.getWidgetConfigHttp = (0, https_1.onRequest)({
    secrets: [webApiKey, authDomain, databaseUrl, projectId, storageBucket, messagingSenderId, webAppId]
}, async (req, res) => {
    const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true';
    const widgetId = req.query.widgetId;
    if (!widgetId) {
        logger.warn('getWidgetConfigHttp called without widgetId');
        res.status(400).json({ error: 'widgetId is required' });
        return;
    }
    // Basic validation for widgetId format (adjust regex as needed)
    if (!/^[a-zA-Z0-9_-]+$/.test(widgetId)) {
        logger.warn(`Invalid widgetId format received: ${widgetId}`);
        res.status(400).json({ error: 'Invalid widgetId format' });
        return;
    }
    try {
        logger.info('getWidgetConfigHttp called with request:', {
            method: req.method,
            url: req.url,
            query: req.query,
            headers: {
                origin: req.headers.origin,
                'user-agent': req.headers['user-agent'],
                'x-forwarded-for': req.headers['x-forwarded-for'],
            },
            emulator: isEmulator ? 'true' : 'false'
        });
        logger.info(`Getting widget configuration for widgetId: ${widgetId}`);
        // Fetch the full configuration
        const fullConfig = await configManager_1.configManager.getConfig(widgetId);
        if (!fullConfig) {
            logger.warn(`Widget configuration not found for widgetId: ${widgetId}`);
            res.status(404).json({ error: 'Widget configuration not found' });
            return;
        }
        const teamId = fullConfig.base?.teamId || fullConfig.teamId;
        const rawRouting = fullConfig.routing || fullConfig.base?.routing;
        const routing = normalizeRouting(rawRouting);
        const agentId = routing?.agentId || fullConfig.base?.agentId || fullConfig.agentId;
        let helpCenterConfig = null;
        let teamData = null;
        if (teamId) {
            const teamDoc = await admin.firestore().collection('teams').doc(teamId).get();
            teamData = teamDoc.exists ? teamDoc.data() : null;
            let agentData = null;
            if (agentId) {
                const agentDoc = await admin.firestore().collection('agents').doc(agentId).get();
                agentData = agentDoc.exists ? agentDoc.data() : null;
            }
            const handoffSource = agentData?.handoff_settings || teamData?.handoff_settings;
            const aiIdentity = resolveAiRuntimeIdentity(agentData, teamData);
            fullConfig.features = fullConfig.features || {};
            const runtimeChatFeature = {
                ...(fullConfig.features.chat || {})
            };
            runtimeChatFeature.agentName = aiIdentity.name;
            runtimeChatFeature.aiName = aiIdentity.name;
            runtimeChatFeature.name = aiIdentity.name;
            if (aiIdentity.avatar) {
                runtimeChatFeature.agentAvatar = aiIdentity.avatar;
            }
            fullConfig.features.chat = runtimeChatFeature;
            if (handoffSource) {
                fullConfig.chatConfig = fullConfig.chatConfig || {};
                fullConfig.chatConfig.handoff = {
                    ...(handoffSource || {}),
                    ...(fullConfig.chatConfig.handoff || {}),
                    capture: {
                        ...(handoffSource?.capture || {}),
                        ...(fullConfig.chatConfig.handoff?.capture || {}),
                        fields: {
                            ...(handoffSource?.capture?.fields || {}),
                            ...(fullConfig.chatConfig.handoff?.capture?.fields || {})
                        }
                    }
                };
            }
            const helpSettings = (teamData?.knowledge?.helpCenter || {});
            const teamSlug = helpSettings.teamSlug || normalizeSlug(teamData?.name || teamId || "");
            const verifiedDomain = helpSettings.customDomainVerified && helpSettings.customDomain
                ? normalizeHost(helpSettings.customDomain)
                : "";
            const publicSiteUrl = verifiedDomain
                ? `https://${verifiedDomain}`
                : teamSlug
                    ? `https://help.adealo.com/${teamSlug}`
                    : "";
            const functionsBase = getFunctionsBaseUrl();
            helpCenterConfig = {
                publicEnabled: helpSettings.publicEnabled !== false,
                widgetEnabled: helpSettings.widgetEnabled !== false,
                teamId,
                teamSlug,
                publicSiteUrl,
                apiBaseUrl: `${functionsBase}/help`,
                customDomain: verifiedDomain || null
            };
            const billingBlocked = teamData?.subscriptionStatus === 'past_due' || teamData?.subscriptionStatus === 'unpaid';
            const isTrialing = teamData?.subscriptionStatus === 'trialing';
            const isActive = teamData?.subscriptionStatus === 'active';
            // planType is intended paid plan, not entitlement source of truth
            const hasPaidAIPlan = (0, plan_normalization_1.hasAiIncludedPlan)(teamData?.planType);
            const aiEntitled = Boolean(teamData) && (isTrialing || (hasPaidAIPlan && isActive)) && !billingBlocked;
            const routingAllowsAI = firstResponderRoutesToAI(routing.firstResponder) && routing.aiState !== 'off';
            const aiEnabled = aiEntitled && routingAllowsAI;
            fullConfig.runtime = {
                ai: {
                    enabled: aiEnabled,
                    state: routing.aiState,
                    firstResponder: routing.firstResponder,
                    agentId,
                    agentName: aiIdentity.name,
                    agentAvatar: aiIdentity.avatar,
                    disclosure: routing.endUserDisclosure,
                    handoffPolicy: routing.handoffPolicy,
                    talkToHumanEnabled: routing.talkToHumanEnabled,
                    availability: routing.availability,
                    offlineBehavior: routing.offlineBehavior,
                    rollout: routing.rollout
                }
            };
            fullConfig.base = {
                ...(fullConfig.base || {}),
                teamId,
                widgetId: fullConfig.base?.widgetId || widgetId,
                agentId
            };
            fullConfig.routing = {
                ...routing,
                agentId
            };
        }
        const allowedOrigins = buildAllowedOrigins(fullConfig, isEmulator);
        const requestOrigin = req.headers.origin;
        const originAllowed = requestOrigin
            ? isOriginAllowed(requestOrigin, allowedOrigins)
            : isEmulator;
        if (!originAllowed) {
            logger.warn('CORS origin blocked for getWidgetConfigHttp', {
                widgetId,
                requestOrigin,
                allowedOrigins
            });
            res.status(403).json({ error: 'Not allowed by CORS' });
            return;
        }
        if (requestOrigin) {
            setCorsHeaders(res, requestOrigin);
        }
        // Handle preflight requests
        if (req.method === 'OPTIONS') {
            res.status(204).send('');
            return;
        }
        // Enforce GET method
        if (req.method !== 'GET') {
            res.status(405).json({ error: 'Method Not Allowed' });
            return;
        }
        if (!(await (0, appCheck_1.verifyWidgetHttpAppCheck)({
            req,
            res,
            isEmulator,
            teamId: teamId || null,
            widgetId,
            endpoint: 'getWidgetConfigHttp',
            // Bootstrap endpoint: allow missing token so widget can initialize App Check.
            allowMissingToken: true,
        }))) {
            return;
        }
        if (teamId && teamData && shouldTrackInstallOrigin(requestOrigin, isEmulator)) {
            const originHost = normalizeHost(getOriginHost(requestOrigin || ''));
            const currentInstallStatus = String(teamData.installStatus || '').trim().toLowerCase();
            const currentInstallDomain = normalizeHost(String(teamData.installDomain || ''));
            if (originHost && (currentInstallStatus !== 'installed' || currentInstallDomain !== originHost)) {
                admin
                    .firestore()
                    .collection('teams')
                    .doc(teamId)
                    .set({
                    installStatus: 'installed',
                    installDomain: originHost,
                    installDetectedAt: admin.firestore.FieldValue.serverTimestamp(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                }, { merge: true })
                    .catch((installError) => {
                    logger.error(`Failed to update install status for team ${teamId}: ${installError instanceof Error ? installError.message : String(installError)}`);
                });
            }
        }
        logger.info(`Widget configuration found for widgetId: ${widgetId}`);
        // --- Filter configuration to only include client-safe properties ---
        const widgetAppCheckSiteKey = (process.env.WIDGET_FIREBASE_APPCHECK_SITE_KEY || '').trim();
        const clientSafeConfig = {
            // Include only necessary fields, avoid exposing sensitive data
            base: {
                teamId: fullConfig.base?.teamId || fullConfig.teamId,
                widgetId: fullConfig.base?.widgetId || widgetId,
                agentId: fullConfig.base?.agentId || fullConfig.agentId
            },
            design: fullConfig.design || {}, // Send design settings
            content: fullConfig.content || {}, // Send content settings
            features: {
                helpSearch: fullConfig.features?.helpSearch !== false,
                scheduleDemo: fullConfig.features?.scheduleDemo === true,
                chat: {
                    enabled: fullConfig.features?.chat?.enabled, // Pass through actual value
                    agentAvatar: fullConfig.features?.chat?.agentAvatar,
                    greeting: fullConfig.features?.chat?.greeting,
                    quickReplies: fullConfig.features?.chat?.quickReplies,
                    supportOptions: fullConfig.features?.chat?.supportOptions,
                    demoOptions: fullConfig.features?.chat?.demoOptions,
                    callOptions: fullConfig.features?.chat?.callOptions,
                    calendlyUrl: fullConfig.features?.chat?.calendlyUrl, // Include Calendly URL
                    officeHours: fullConfig.features?.chat?.officeHours,
                    initialGreeting: fullConfig.features?.chat?.initialGreeting, // Moved from chatConfig
                    initialAgentName: fullConfig.features?.chat?.initialAgentName, // Moved from chatConfig
                    initialAgentQuestion: fullConfig.features?.chat?.initialAgentQuestion, // Moved from chatConfig
                    initialAgentAvatar: fullConfig.features?.chat?.initialAgentAvatar, // Moved from chatConfig
                    initialButtons: fullConfig.features?.chat?.initialButtons, // Moved from chatConfig
                    queueEnabled: fullConfig.features?.chat?.queueEnabled,
                    queueTimeoutSeconds: fullConfig.features?.chat?.queueTimeoutSeconds,
                    fallbackMessage: fullConfig.features?.chat?.fallbackMessage,
                    enableCallbackOption: fullConfig.features?.chat?.enableCallbackOption,
                    assignmentStrategy: fullConfig.features?.chat?.assignmentStrategy,
                    enableDepartmentRouting: fullConfig.features?.chat?.enableDepartmentRouting, // New: Pass department routing flag
                    departmentOptions: fullConfig.features?.chat?.departmentOptions, // New: Pass department options
                    // NEW: Offline lead capture configurations
                    offlineLeadCapture: {
                        enabled: fullConfig.features?.chat?.offlineLeadCapture?.enabled,
                        requiredFields: fullConfig.features?.chat?.offlineLeadCapture?.requiredFields,
                        optionalFields: fullConfig.features?.chat?.offlineLeadCapture?.optionalFields,
                        formTitle: fullConfig.features?.chat?.offlineLeadCapture?.formTitle,
                        successMessage: fullConfig.features?.chat?.offlineLeadCapture?.successMessage,
                        submitEndpoint: `${getFunctionsBaseUrl()}/submitLeadHttp`
                    },
                    // NEW: Dynamic response time configurations
                    dynamicResponseTime: {
                        enabled: fullConfig.features?.chat?.dynamicResponseTime?.enabled,
                        officeHoursMessage: fullConfig.features?.chat?.dynamicResponseTime?.officeHoursMessage,
                        offlineTimeFormat: fullConfig.features?.chat?.dynamicResponseTime?.offlineTimeFormat
                    }
                },
                enhancedFeatures: fullConfig.features?.enhancedFeatures || {},
                qualificationQuestions: fullConfig.features?.qualificationQuestions || [],
                faqHelper: fullConfig.features?.faqHelper || {}, // Include faqHelper
                demoButton: fullConfig.features?.demoButton || {}, // Include demoButton
                floatingBubble: fullConfig.features?.floatingBubble || {}, // Include floatingBubble
                voice: {
                    enabled: false,
                    voice: fullConfig.features?.voice?.voice,
                    model: fullConfig.features?.voice?.model
                }
            },
            functionsBaseUrl: getFunctionsBaseUrl(),
            sentry: {
                enabled: parseBooleanEnv(process.env.WIDGET_SENTRY_ENABLED, true),
                dsn: (process.env.WIDGET_SENTRY_DSN || DEFAULT_WIDGET_SENTRY_DSN).trim(),
                environment: (process.env.WIDGET_SENTRY_ENVIRONMENT || 'production').trim(),
                release: (process.env.WIDGET_SENTRY_RELEASE || 'adealo-widget@1.0.0').trim(),
                tracesSampleRate: parseSampleRate(process.env.WIDGET_SENTRY_TRACES_SAMPLE_RATE, 0.2),
                replaysSessionSampleRate: parseSampleRate(process.env.WIDGET_SENTRY_REPLAYS_SESSION_SAMPLE_RATE, 0.05),
                replaysOnErrorSampleRate: parseSampleRate(process.env.WIDGET_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE, 1)
            },
            firebase: {
                apiKey: safeSecretValue(webApiKey),
                authDomain: safeSecretValue(authDomain),
                databaseURL: safeSecretValue(databaseUrl),
                projectId: safeSecretValue(projectId),
                storageBucket: safeSecretValue(storageBucket),
                messagingSenderId: safeSecretValue(messagingSenderId),
                appId: safeSecretValue(webAppId),
                appCheckSiteKey: widgetAppCheckSiteKey,
            },
            externalLinks: fullConfig.externalLinks || [],
            faqItems: fullConfig.faqItems || [], // Include faqItems
            teamMembers: fullConfig.teamMembers || [], // Include teamMembers
            chatConfig: {
                enabled: fullConfig.chatConfig?.enabled,
                offlineMessage: fullConfig.chatConfig?.offlineMessage,
                inputPlaceholder: fullConfig.chatConfig?.inputPlaceholder,
                aiWelcomeMessage: fullConfig.chatConfig?.aiWelcomeMessage,
                aiModel: fullConfig.chatConfig?.aiModel,
                teamName: fullConfig.chatConfig?.teamName,
                responseTime: fullConfig.chatConfig?.responseTime,
                showAgentNames: fullConfig.chatConfig?.showAgentNames,
                showAgentAvatars: fullConfig.chatConfig?.showAgentAvatars,
                requiredVisitorFields: fullConfig.chatConfig?.requiredVisitorFields,
                fileAttachmentsEnabled: fullConfig.chatConfig?.fileAttachmentsEnabled,
                maxFileSize: fullConfig.chatConfig?.maxFileSize,
                allowedFileTypes: fullConfig.chatConfig?.allowedFileTypes,
                startConversationLabel: fullConfig.chatConfig?.startConversationLabel,
            },
            integration: {
                calendlyUrl: fullConfig.integration?.calendlyUrl || "",
                calendarSource: fullConfig.integration?.calendarSource || "calendly",
            },
            routing: fullConfig.routing,
            visibility: {
                showAllPages: fullConfig.visibility?.showAllPages !== false,
                showContains: Array.isArray(fullConfig.visibility?.showContains)
                    ? fullConfig.visibility.showContains
                    : [],
                hideContains: Array.isArray(fullConfig.visibility?.hideContains)
                    ? fullConfig.visibility.hideContains
                    : [],
            },
            runtime: fullConfig.runtime,
            helpCenter: helpCenterConfig,
        };
        // Track the widget view (consider doing this asynchronously or via logs)
        admin.firestore().collection('widgets').doc(widgetId).set({
            stats: {
                views: admin.firestore.FieldValue.increment(1),
                lastViewed: admin.firestore.FieldValue.serverTimestamp()
            }
        }, { merge: true }).catch(statsError => {
            // Log stats update error as a string
            logger.error(`Error updating widget stats for ${widgetId}: ${statsError instanceof Error ? statsError.message : String(statsError)}`);
        });
        res.status(200).json(clientSafeConfig);
        logger.info(`Client-safe widget configuration sent for widgetId: ${widgetId}`);
    }
    catch (error) {
        // Log error with a single object argument
        // Log main error as a formatted string
        const errorDetails = 'N/A';
        logger.error(`Error in getWidgetConfigHttp for widgetId ${req.query.widgetId}: ${error.message}. Stack: ${error.stack}. Details: ${errorDetails}`);
        (0, sentry_1.captureFunctionsException)(error, {
            module: 'widget-config',
            handler: 'getWidgetConfigHttp',
            widgetId: req.query.widgetId || null,
        });
        res.status(500).json({
            error: 'Internal server error',
            message: error.message || 'Unknown error'
        });
    }
});
// trackWidgetInteractionHttp has been moved to widget-interaction.ts
// with enhanced security features including CSRF protection
/**
 * Enhanced Widget Script
 *
 * This function serves the widget script that initializes the widget based on the configuration.
 * It automatically determines what features to show based on the configuration.
 *
 * @param widgetId The widget ID (query parameter)
 */
exports.widget = (0, https_1.onRequest)({
    secrets: [webApiKey, authDomain, databaseUrl, projectId, storageBucket, messagingSenderId, webAppId]
}, async (req, res) => {
    try {
        const widgetId = req.query.widgetId;
        if (!widgetId) {
            res.status(400).send('widgetId is required');
            return;
        }
        const config = await configManager_1.configManager.getConfig(widgetId);
        if (!config) {
            res.status(404).send('Widget configuration not found');
            return;
        }
        const isEmulator = Boolean(process.env.FUNCTIONS_EMULATOR);
        const allowedOrigins = buildAllowedOrigins(config, isEmulator);
        const requestOrigin = (req.headers.origin || '').toString();
        const referer = (req.headers.referer || '').toString();
        let originToCheck = requestOrigin;
        if (!originToCheck && referer) {
            try {
                originToCheck = new URL(referer).origin;
            }
            catch {
                originToCheck = '';
            }
        }
        if (originToCheck && allowedOrigins.length > 0 && !isOriginAllowed(originToCheck, allowedOrigins)) {
            res.status(403).send('Not allowed by CORS');
            return;
        }
        if (req.method === 'OPTIONS') {
            if (originToCheck && isOriginAllowed(originToCheck, allowedOrigins)) {
                setCorsHeaders(res, originToCheck);
            }
            else if (allowedOrigins.includes('*')) {
                setCorsHeaders(res, '*');
            }
            res.status(204).send('');
            return;
        }
        if (originToCheck && isOriginAllowed(originToCheck, allowedOrigins)) {
            setCorsHeaders(res, originToCheck);
        }
        else if (allowedOrigins.includes('*')) {
            setCorsHeaders(res, '*');
        }
        logger.info(`Generating enhanced widget script for widget ID: ${widgetId}`);
        // Generate the widget script based on the configuration
        const script = generateEnhancedWidgetScript(widgetId, config);
        // Set content type to JavaScript
        res.set('Content-Type', 'application/javascript');
        res.status(200).send(script);
    }
    catch (error) {
        logger.error('Error serving widget script:', error);
        (0, sentry_1.captureFunctionsException)(error, {
            module: 'widget-config',
            handler: 'widget',
            widgetId: req.query?.widgetId || null,
        });
        res.status(500).send('Internal server error');
    }
});
/**
 * Generates the enhanced widget script based on the configuration
 *
 * @param widgetId The widget ID
 * @param config The widget configuration
 * @returns The widget script
 */
function generateEnhancedWidgetScript(widgetId, config) {
    // Create a simplified version of the widget configuration to pass to the client
    const clientConfig = {
        id: widgetId,
        type: "MultiWidget",
        base: config.base,
        design: config.design,
        features: config.features,
        content: config.content,
        chatConfig: config.chatConfig
    };
    // Return a complete widget script that handles all features
    return `
    (function() {
      // Widget configuration
      const widgetConfig = ${JSON.stringify(clientConfig)};
      
      console.log('Initializing enhanced widget with ID:', widgetConfig.id);
      
      // Create widget container
      const container = document.createElement('div');
      container.id = 'adealo-widget-' + widgetConfig.id;
      container.style.position = 'fixed';
      
      // Set position based on configuration
      switch (widgetConfig.design.position) {
        case 'bottom-right':
          container.style.bottom = '20px';
          container.style.right = '20px';
          break;
        case 'bottom-left':
          container.style.bottom = '20px';
          container.style.left = '20px';
          break;
        case 'top-right':
          container.style.top = '20px';
          container.style.right = '20px';
          break;
        case 'top-left':
          container.style.top = '20px';
          container.style.left = '20px';
          break;
        default:
          container.style.bottom = '20px';
          container.style.right = '20px';
      }
      
      container.style.zIndex = '9999';
      document.body.appendChild(container);
      
      // Create launcher button
      const button = document.createElement('button');
      button.id = 'adealo-widget-button-' + widgetConfig.id;
      
      // Apply launcher configuration
      const launcherSize = widgetConfig.design.launcher?.size || 60;
      button.style.width = launcherSize + 'px';
      button.style.height = launcherSize + 'px';
      
      // Apply shape configuration
      if (widgetConfig.design.launcher?.shape === 'rounded-square') {
        button.style.borderRadius = (widgetConfig.design.borderRadius || 8) + 'px';
      } else {
        button.style.borderRadius = '50%';
      }
      
      // Apply color configuration
      if (widgetConfig.design.launcher?.useGradient && widgetConfig.design.colors.gradient) {
        const gradient = widgetConfig.design.colors.gradient;
        if (gradient.type === 'linear') {
          button.style.background = 'linear-gradient(' + (gradient.direction || '135deg') + ', ' + gradient.colors.join(', ') + ')';
        } else {
          button.style.background = 'radial-gradient(circle, ' + gradient.colors.join(', ') + ')';
        }
      } else {
        button.style.backgroundColor = widgetConfig.design.colors.primary;
      }
      
      button.style.color = '#ffffff';
      button.style.border = 'none';
      
      // Apply shadow configuration
      if (typeof widgetConfig.design.shadow === 'object') {
        const shadow = widgetConfig.design.shadow;
        button.style.boxShadow = \`\${shadow.x}px \${shadow.y}px \${shadow.blur}px \${shadow.spread}px \${shadow.color}\`;
      } else if (widgetConfig.design.shadow === 'sm') {
        button.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.12), 0 1px 2px rgba(0, 0, 0, 0.24)';
      } else if (widgetConfig.design.shadow === 'md') {
        button.style.boxShadow = '0 4px 6px rgba(0, 0, 0, 0.1)';
      } else if (widgetConfig.design.shadow === 'lg') {
        button.style.boxShadow = '0 10px 15px rgba(0, 0, 0, 0.1)';
      } else if (widgetConfig.design.shadow === 'xl') {
        button.style.boxShadow = '0 20px 25px rgba(0, 0, 0, 0.15)';
      } else {
        button.style.boxShadow = '0 4px 8px rgba(0, 0, 0, 0.1)';
      }
      
      button.style.cursor = 'pointer';
      button.style.display = 'flex';
      button.style.alignItems = 'center';
      button.style.justifyContent = 'center';
      button.style.transition = 'all 0.3s ease';
      
      // Add chat icon
      button.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>';
      
      // Add pulse animation if enabled
      if (widgetConfig.design.launcher?.pulseAnimation) {
        const keyframes = \`
          @keyframes pulse-animation-\${widgetConfig.id} {
            0% {
              box-shadow: 0 0 0 0 rgba(var(--pulse-color), 0.7);
            }
            70% {
              box-shadow: 0 0 0 10px rgba(var(--pulse-color), 0);
            }
            100% {
              box-shadow: 0 0 0 0 rgba(var(--pulse-color), 0);
            }
          }
        \`;
        
        const style = document.createElement('style');
        style.textContent = keyframes;
        document.head.appendChild(style);
        
        // Extract RGB values from primary color for pulse animation
        let primaryColor = widgetConfig.design.colors.primary;
        if (primaryColor.startsWith('#')) {
          const r = parseInt(primaryColor.slice(1, 3), 16);
          const g = parseInt(primaryColor.slice(3, 5), 16);
          const b = parseInt(primaryColor.slice(5, 7), 16);
          button.style.setProperty('--pulse-color', \`\${r}, \${g}, \${b}\`);
        } else {
          button.style.setProperty('--pulse-color', '110, 142, 251'); // Default blue color
        }
        
        button.style.animation = \`pulse-animation-\${widgetConfig.id} 2s infinite\`;
      }
      
      // Create widget content
      const content = document.createElement('div');
      content.id = 'adealo-widget-content-' + widgetConfig.id;
      content.style.display = 'none';
      content.style.width = '320px';
      content.style.height = '400px';
      content.style.backgroundColor = widgetConfig.design.theme === 'dark' ? '#1a1a1a' : '#ffffff';
      content.style.color = widgetConfig.design.theme === 'dark' ? '#ffffff' : '#1a1a1a';
      content.style.borderRadius = (widgetConfig.design.borderRadius || 8) + 'px';
      content.style.overflow = 'hidden';
      content.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.15)';
      content.style.fontFamily = widgetConfig.design.fontFamily || '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
      content.style.display = 'none';
      content.style.flexDirection = 'column';
      content.style.position = 'absolute';
      
      // Position the content based on the launcher position
      switch (widgetConfig.design.position) {
        case 'bottom-right':
          content.style.bottom = launcherSize + 10 + 'px';
          content.style.right = '0';
          break;
        case 'bottom-left':
          content.style.bottom = launcherSize + 10 + 'px';
          content.style.left = '0';
          break;
        case 'top-right':
          content.style.top = launcherSize + 10 + 'px';
          content.style.right = '0';
          break;
        case 'top-left':
          content.style.top = launcherSize + 10 + 'px';
          content.style.left = '0';
          break;
        default:
          content.style.bottom = launcherSize + 10 + 'px';
          content.style.right = '0';
      }
      
      // Create header
      const header = document.createElement('div');
      header.style.background = widgetConfig.design.launcher?.useGradient && widgetConfig.design.colors.gradient
        ? (widgetConfig.design.colors.gradient.type === 'linear'
            ? \`linear-gradient(\${widgetConfig.design.colors.gradient.direction || '135deg'}, \${widgetConfig.design.colors.gradient.colors.join(', ')})\`
            : \`radial-gradient(circle, \${widgetConfig.design.colors.gradient.colors.join(', ')})\`)
        : widgetConfig.design.colors.primary;
      header.style.color = '#ffffff';
      header.style.padding = '16px';
      header.style.position = 'relative';
      header.style.flexShrink = '0';
      
      const title = document.createElement('h3');
      title.style.margin = '0 0 8px 0';
      title.style.fontSize = '18px';
      title.style.fontWeight = '600';
      title.textContent = widgetConfig.content.greeting || 'Hello!';
      
      const description = document.createElement('p');
      description.style.margin = '0';
      description.style.fontSize = '14px';
      description.style.opacity = '0.9';
      description.textContent = widgetConfig.content.tagline || 'How can we help?';
      
      const closeButton = document.createElement('button');
      closeButton.style.position = 'absolute';
      closeButton.style.top = '12px';
      closeButton.style.right = '12px';
      closeButton.style.background = 'none';
      closeButton.style.border = 'none';
      closeButton.style.color = 'inherit';
      closeButton.style.cursor = 'pointer';
      closeButton.style.opacity = '0.7';
      closeButton.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      
      header.appendChild(title);
      header.appendChild(description);
      header.appendChild(closeButton);
      
      // Create body
      const body = document.createElement('div');
      body.style.padding = '16px';
      body.style.flex = '1';
      body.style.overflowY = 'auto';
      
      // Create feature buttons
      const featuresContainer = document.createElement('div');
      featuresContainer.style.display = 'flex';
      featuresContainer.style.flexDirection = 'column';
      featuresContainer.style.gap = '12px';
      
      // Helper function to create feature buttons
      function createFeatureButton(text, icon, onClick) {
        const button = document.createElement('button');
        button.style.display = 'flex';
        button.style.alignItems = 'center';
        button.style.justifyContent = 'space-between';
        button.style.width = '100%';
        button.style.padding = '12px 16px';
        button.style.backgroundColor = widgetConfig.design.theme === 'dark' ? '#333333' : '#f5f5f5';
        button.style.color = widgetConfig.design.theme === 'dark' ? '#ffffff' : '#333333';
        button.style.border = 'none';
        button.style.borderRadius = '8px';
        button.style.cursor = 'pointer';
        button.style.transition = 'all 0.2s ease';
        button.style.fontFamily = 'inherit';
        button.style.fontSize = '14px';
        button.style.fontWeight = '500';
        button.style.textAlign = 'left';
        
        button.innerHTML = \`
          <span style="display: flex; align-items: center; gap: 8px;">
            <span style="display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background-color: \${widgetConfig.design.colors.primary}; color: white;">
              \${icon}
            </span>
            \${text}
          </span>
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
        \`;
        
        button.addEventListener('mouseover', function() {
          this.style.backgroundColor = widgetConfig.design.theme === 'dark' ? '#444444' : '#e5e5e5';
        });
        
        button.addEventListener('mouseout', function() {
          this.style.backgroundColor = widgetConfig.design.theme === 'dark' ? '#333333' : '#f5f5f5';
        });
        
        button.addEventListener('click', onClick);
        
        return button;
      }
      
      // Chat feature
      if (widgetConfig.features.chat && widgetConfig.features.chat.enabled) {
        const chatButton = createFeatureButton(
          widgetConfig.content.labels?.chat || 'Chat with us',
          '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>',
          function() {
            showChatInterface(body);
            trackInteraction('chat_open');
          }
        );
        featuresContainer.appendChild(chatButton);
      }
      
      // Book demo feature
      if (widgetConfig.features.bookDemo && widgetConfig.features.bookDemo.enabled) {
        const bookDemoButton = createFeatureButton(
          widgetConfig.content.labels?.bookDemo || 'Book a demo',
          '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>',
          function() {
            showBookDemoInterface(body);
            trackInteraction('book_demo_open');
          }
        );
        featuresContainer.appendChild(bookDemoButton);
      }
      
      // Call me feature
      if (widgetConfig.features.callMe && widgetConfig.features.callMe.enabled) {
        const callMeButton = createFeatureButton(
          widgetConfig.content.labels?.callMe || 'Request a call',
          '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>',
          function() {
            showCallMeInterface(body);
            trackInteraction('call_me_open');
          }
        );
        featuresContainer.appendChild(callMeButton);
      }      
      body.appendChild(featuresContainer);
      
      // Add powered by
      const poweredBy = document.createElement('div');
      poweredBy.style.textAlign = 'center';
      poweredBy.style.fontSize = '11px';
      poweredBy.style.opacity = '0.5';
      poweredBy.style.padding = '8px 16px';
      poweredBy.textContent = 'Powered by Adealo';
      
      content.appendChild(header);
      content.appendChild(body);
      content.appendChild(poweredBy);
      container.appendChild(content);
      
      // Show chat interface
      function showChatInterface(container) {
        // Clear container
        container.innerHTML = '';
        
        // Create chat container
        const chatContainer = document.createElement('div');
        chatContainer.style.display = 'flex';
        chatContainer.style.flexDirection = 'column';
        chatContainer.style.height = '100%';
        
        // Create chat messages container
        const messagesContainer = document.createElement('div');
        messagesContainer.style.flex = '1';
        messagesContainer.style.overflowY = 'auto';
        messagesContainer.style.padding = '8px 0';
        
        // Add welcome message
        const welcomeMessage = document.createElement('div');
        welcomeMessage.style.display = 'flex';
        welcomeMessage.style.marginBottom = '12px';
        
        const agentAvatar = document.createElement('div');
        agentAvatar.style.width = '32px';
        agentAvatar.style.height = '32px';
        agentAvatar.style.borderRadius = '50%';
        agentAvatar.style.backgroundColor = widgetConfig.design.colors.primary;
        agentAvatar.style.color = '#ffffff';
        agentAvatar.style.display = 'flex';
        agentAvatar.style.alignItems = 'center';
        agentAvatar.style.justifyContent = 'center';
        agentAvatar.style.marginRight = '8px';
        agentAvatar.style.flexShrink = '0';
        agentAvatar.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
        
        const messageContent = document.createElement('div');
        
        const agentName = document.createElement('div');
        agentName.style.fontWeight = '600';
        agentName.style.fontSize = '13px';
        agentName.style.marginBottom = '4px';
        agentName.textContent = widgetConfig.features.chat?.agentName || 'Support';
        
        const messageText = document.createElement('div');
        messageText.style.padding = '8px 12px';
        messageText.style.backgroundColor = widgetConfig.design.theme === 'dark' ? '#333333' : '#f0f0f0';
        messageText.style.borderRadius = '0 8px 8px 8px';
        messageText.style.fontSize = '14px';
        messageText.textContent = widgetConfig.features.chat?.greeting || 'Hi there! 👋 How can I help you today?';
        
        messageContent.appendChild(agentName);
        messageContent.appendChild(messageText);
        
        welcomeMessage.appendChild(agentAvatar);
        welcomeMessage.appendChild(messageContent);
        
        messagesContainer.appendChild(welcomeMessage);
        
        // Create chat input
        const inputContainer = document.createElement('div');
        inputContainer.style.display = 'flex';
        inputContainer.style.alignItems = 'center';
        inputContainer.style.padding = '8px 0';
        inputContainer.style.borderTop = widgetConfig.design.theme === 'dark' ? '1px solid #333333' : '1px solid #e0e0e0';
        
        const chatInput = document.createElement('input');
        chatInput.type = 'text';
        chatInput.placeholder = widgetConfig.chatConfig?.inputPlaceholder || 'Type your message...';
        chatInput.style.flex = '1';
        chatInput.style.padding = '10px 12px';
        chatInput.style.border = 'none';
        chatInput.style.borderRadius = '4px';
        chatInput.style.backgroundColor = widgetConfig.design.theme === 'dark' ? '#333333' : '#f5f5f5';
        chatInput.style.color = widgetConfig.design.theme === 'dark' ? '#ffffff' : '#333333';
        chatInput.style.fontSize = '14px';
        chatInput.style.outline = 'none';
        
        const sendButton = document.createElement('button');
        sendButton.style.display = 'flex';
        sendButton.style.alignItems = 'center';
        sendButton.style.justifyContent = 'center';
        sendButton.style.width = '36px';
        sendButton.style.height = '36px';
        sendButton.style.marginLeft = '8px';
        sendButton.style.backgroundColor = widgetConfig.design.colors.primary;
        sendButton.style.color = '#ffffff';
        sendButton.style.border = 'none';
        sendButton.style.borderRadius = '4px';
        sendButton.style.cursor = 'pointer';
        sendButton.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>';
        
        // Add send message functionality
        function sendMessage() {
          const message = chatInput.value.trim();
          if (message) {
            // Create user message
            const userMessageElement = document.createElement('div');
            userMessageElement.style.display = 'flex';
            userMessageElement.style.flexDirection = 'row-reverse';
            userMessageElement.style.marginBottom = '12px';
            
            const userMessageContent = document.createElement('div');
            userMessageContent.style.maxWidth = '80%';
            
            const userMessageText = document.createElement('div');
            userMessageText.style.padding = '8px 12px';
            userMessageText.style.backgroundColor = widgetConfig.design.colors.primary;
            userMessageText.style.color = '#ffffff';
            userMessageText.style.borderRadius = '8px 0 8px 8px';
            userMessageText.style.fontSize = '14px';
            userMessageText.textContent = message;
            
            userMessageContent.appendChild(userMessageText);
            userMessageElement.appendChild(userMessageContent);
            messagesContainer.appendChild(userMessageElement);
            
            // Clear input
            chatInput.value = '';
            
            // Scroll to bottom
            messagesContainer.scrollTop = messagesContainer.scrollHeight;
            
            // Track interaction
            trackInteraction('chat_message_sent', { message });
          }
        }
        
        // Add event listeners
        chatInput.addEventListener('keypress', function(e) {
          if (e.key === 'Enter') {
            sendMessage();
          }
        });
        
        sendButton.addEventListener('click', sendMessage);
        
        inputContainer.appendChild(chatInput);
        inputContainer.appendChild(sendButton);
        
        chatContainer.appendChild(messagesContainer);
        chatContainer.appendChild(inputContainer);
        
        container.appendChild(chatContainer);
      }
      
      // Show book demo interface
      function showBookDemoInterface(container) {
        // Clear container
        container.innerHTML = '';
        
        // Create form
        const form = document.createElement('form');
        form.style.display = 'flex';
        form.style.flexDirection = 'column';
        form.style.gap = '12px';
        
        // Add name field
        const nameField = document.createElement('input');
        nameField.type = 'text';
        nameField.placeholder = 'Your name';
        nameField.style.padding = '10px 12px';
        nameField.style.border = '1px solid #e0e0e0';
        nameField.style.borderRadius = '4px';
        nameField.style.fontSize = '14px';
        nameField.style.outline = 'none';
        
        // Add email field
        const emailField = document.createElement('input');
        emailField.type = 'email';
        emailField.placeholder = 'Your email';
        emailField.style.padding = '10px 12px';
        emailField.style.border = '1px solid #e0e0e0';
        emailField.style.borderRadius = '4px';
        emailField.style.fontSize = '14px';
        emailField.style.outline = 'none';
        
        // Add date field
        const dateField = document.createElement('input');
        dateField.type = 'date';
        dateField.style.padding = '10px 12px';
        dateField.style.border = '1px solid #e0e0e0';
        dateField.style.borderRadius = '4px';
        dateField.style.fontSize = '14px';
        dateField.style.outline = 'none';
        
        // Add submit button
        const submitButton = document.createElement('button');
        submitButton.type = 'submit';
        submitButton.textContent = 'Book Demo';
        submitButton.style.padding = '12px 16px';
        submitButton.style.backgroundColor = widgetConfig.design.colors.primary;
        submitButton.style.color = '#ffffff';
        submitButton.style.border = 'none';
        submitButton.style.borderRadius = '4px';
        submitButton.style.cursor = 'pointer';
        submitButton.style.fontSize = '14px';
        submitButton.style.fontWeight = '500';
        
        // Add form submission handler
        form.addEventListener('submit', function(e) {
          e.preventDefault();
          
          const name = nameField.value.trim();
          const email = emailField.value.trim();
          const date = dateField.value;
          
          if (name && email && date) {
            // Track interaction
            trackInteraction('book_demo_submitted', { name, email, date });
            
            // Show success message
            container.innerHTML = '';
            const successMessage = document.createElement('div');
            successMessage.style.display = 'flex';
            successMessage.style.flexDirection = 'column';
            successMessage.style.alignItems = 'center';
            successMessage.style.justifyContent = 'center';
            successMessage.style.height = '100%';
            successMessage.style.textAlign = 'center';
            
            const successIcon = document.createElement('div');
            successIcon.style.width = '48px';
            successIcon.style.height = '48px';
            successIcon.style.borderRadius = '50%';
            successIcon.style.backgroundColor = widgetConfig.design.colors.primary;
            successIcon.style.color = '#ffffff';
            successIcon.style.display = 'flex';
            successIcon.style.alignItems = 'center';
            successIcon.style.justifyContent = 'center';
            successIcon.style.marginBottom = '16px';
            successIcon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
            
            const successText = document.createElement('div');
            successText.style.fontSize = '16px';
            successText.style.fontWeight = '500';
            successText.textContent = 'Demo booked successfully!';
            
            successMessage.appendChild(successIcon);
            successMessage.appendChild(successText);
            container.appendChild(successMessage);
          }
        });
        
        form.appendChild(nameField);
        form.appendChild(emailField);
        form.appendChild(dateField);
        form.appendChild(submitButton);
        
        container.appendChild(form);
      }
      
      // Show call me interface
      function showCallMeInterface(container) {
        // Clear container
        container.innerHTML = '';
        
        // Create form
        const form = document.createElement('form');
        form.style.display = 'flex';
        form.style.flexDirection = 'column';
        form.style.gap = '12px';
        
        // Add name field
        const nameField = document.createElement('input');
        nameField.type = 'text';
        nameField.placeholder = 'Your name';
        nameField.style.padding = '10px 12px';
        nameField.style.border = '1px solid #e0e0e0';
        nameField.style.borderRadius = '4px';
        nameField.style.fontSize = '14px';
        nameField.style.outline = 'none';
        
        // Add phone field
        const phoneField = document.createElement('input');
        phoneField.type = 'tel';
        phoneField.placeholder = 'Your phone number';
        phoneField.style.padding = '10px 12px';
        phoneField.style.border = '1px solid #e0e0e0';
        phoneField.style.borderRadius = '4px';
        phoneField.style.fontSize = '14px';
        phoneField.style.outline = 'none';
        
        // Add submit button
        const submitButton = document.createElement('button');
        submitButton.type = 'submit';
        submitButton.textContent = 'Request Call';
        submitButton.style.padding = '12px 16px';
        submitButton.style.backgroundColor = widgetConfig.design.colors.primary;
        submitButton.style.color = '#ffffff';
        submitButton.style.border = 'none';
        submitButton.style.borderRadius = '4px';
        submitButton.style.cursor = 'pointer';
        submitButton.style.fontSize = '14px';
        submitButton.style.fontWeight = '500';
        
        // Add form submission handler
        form.addEventListener('submit', function(e) {
          e.preventDefault();
          
          const name = nameField.value.trim();
          const phone = phoneField.value.trim();
          
          if (name && phone) {
            // Track interaction
            trackInteraction('call_me_submitted', { name, phone });
            
            // Show success message
            container.innerHTML = '';
            const successMessage = document.createElement('div');
            successMessage.style.display = 'flex';
            successMessage.style.flexDirection = 'column';
            successMessage.style.alignItems = 'center';
            successMessage.style.justifyContent = 'center';
            successMessage.style.height = '100%';
            successMessage.style.textAlign = 'center';
            
            const successIcon = document.createElement('div');
            successIcon.style.width = '48px';
            successIcon.style.height = '48px';
            successIcon.style.borderRadius = '50%';
            successIcon.style.backgroundColor = widgetConfig.design.colors.primary;
            successIcon.style.color = '#ffffff';
            successIcon.style.display = 'flex';
            successIcon.style.alignItems = 'center';
            successIcon.style.justifyContent = 'center';
            successIcon.style.marginBottom = '16px';
            successIcon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
            
            const successText = document.createElement('div');
            successText.style.fontSize = '16px';
            successText.style.fontWeight = '500';
            successText.textContent = 'Call request submitted!';
            
            successMessage.appendChild(successIcon);
            successMessage.appendChild(successText);
            container.appendChild(successMessage);
          }
        });
        
        form.appendChild(nameField);
        form.appendChild(phoneField);
        form.appendChild(submitButton);
        
        container.appendChild(form);
      }
      
      // Track interaction with CSRF protection
      function trackInteraction(eventType, data = {}) {
        const trackEndpoint = '${process.env.FUNCTIONS_EMULATOR ? 'http://localhost:5001/adealo-ce238/us-central1/trackWidgetInteractionHttp' : 'https://us-central1-adealo-ce238.cloudfunctions.net/trackWidgetInteractionHttp'}';
        
        // Generate CSRF token (base64 encoded widgetId:timestamp)
        const timestamp = Date.now();
        const token = btoa(widgetConfig.id + ':' + timestamp);
        
        fetch(trackEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Widget-Token': token
          },
          body: JSON.stringify({
            widgetId: widgetConfig.id,
            eventType,
            data,
            timestamp: new Date().toISOString(),
            url: window.location.href,
            referrer: document.referrer,
            userAgent: navigator.userAgent
          })
        }).catch(error => console.error('Error tracking interaction:', error));
      }
      
      // Toggle widget content visibility
      button.addEventListener('click', function() {
        if (content.style.display === 'none') {
          content.style.display = 'flex';
          trackInteraction('widget_opened');
        } else {
          content.style.display = 'none';
          trackInteraction('widget_closed');
        }
      });
      
      // Close widget content
      closeButton.addEventListener('click', function() {
        content.style.display = 'none';
        trackInteraction('widget_closed');
      });
    })();
  `;
}
//# sourceMappingURL=widget-config.js.map