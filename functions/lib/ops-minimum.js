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
exports.opsSetTeamAiMode = exports.opsGetTeamDrilldown = exports.opsGetMinimumSnapshot = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
try {
    admin.initializeApp();
}
catch (error) {
    // already initialized
}
const db = admin.firestore();
const OPS_MODE_VALUES = new Set(['normal', 'disabled', 'degraded', 'handoff_only']);
const allowListFromEnv = () => {
    const raw = process.env.SUPER_ADMIN_UIDS || process.env.OPS_ALLOWLIST_UIDS || '';
    return raw
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean);
};
const toMillis = (value) => {
    if (!value)
        return 0;
    if (typeof value === 'number')
        return value;
    if (value?.toMillis)
        return value.toMillis();
    if (value?.toDate)
        return value.toDate().getTime();
    return 0;
};
const getDateKey = (date = new Date()) => {
    const yyyy = date.getUTCFullYear();
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(date.getUTCDate()).padStart(2, '0');
    return `${yyyy}${mm}${dd}`;
};
const getDateKeyNDaysAgo = (daysAgo) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - daysAgo);
    return getDateKey(date);
};
async function assertSuperAdmin(uid) {
    const allowList = allowListFromEnv();
    if (allowList.includes(uid))
        return;
    const userSnap = await db.collection('users').doc(uid).get();
    if (!userSnap.exists) {
        throw new https_1.HttpsError('permission-denied', 'Super admin access required');
    }
    const role = userSnap.data()?.role;
    if (role !== 'super_admin') {
        throw new https_1.HttpsError('permission-denied', 'Super admin access required');
    }
}
const classifyComponent = (type, source) => {
    const normalizedType = (type || '').toLowerCase();
    const normalizedSource = (source || '').toLowerCase();
    if (normalizedType.startsWith('ai.') || normalizedSource.includes('assistant') || normalizedSource.includes('openai')) {
        return 'ai';
    }
    if (normalizedType.startsWith('email.') ||
        normalizedSource.includes('email') ||
        normalizedSource.includes('resend') ||
        normalizedSource.includes('microsoftgraph')) {
        return 'email';
    }
    if (normalizedSource.includes('widget') ||
        normalizedType.startsWith('widget.') ||
        normalizedType.startsWith('security.app_check')) {
        return 'widget';
    }
    return 'functions';
};
async function getRecentOpsEvents(maxEvents = 200) {
    try {
        const snap = await db.collectionGroup('ops_events').orderBy('createdAt', 'desc').limit(maxEvents).get();
        return snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
    }
    catch (error) {
        // Fallback for environments where collectionGroup index is not ready.
        const teamSnap = await db.collection('teams').limit(80).get();
        const perTeam = await Promise.all(teamSnap.docs.map((teamDoc) => db
            .collection('teams')
            .doc(teamDoc.id)
            .collection('ops_events')
            .orderBy('createdAt', 'desc')
            .limit(20)
            .get()
            .then((eventsSnap) => eventsSnap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })))
            .catch(() => [])));
        return perTeam.flat();
    }
}
function aggregateUsageRows(rows, todayKey) {
    const usageByTeam = new Map();
    rows.forEach((row) => {
        const teamId = typeof row.teamId === 'string' ? row.teamId : '';
        if (!teamId)
            return;
        const dateKey = typeof row.dateKey === 'string' ? row.dateKey : '';
        const aiRequests = Number(row.aiRequests || 0);
        const aiTokens = Number(row.aiTokens || 0);
        const existing = usageByTeam.get(teamId) || {
            teamId,
            requestsToday: 0,
            tokensToday: 0,
            requests7d: 0,
            tokens7d: 0
        };
        existing.requests7d += aiRequests;
        existing.tokens7d += aiTokens;
        if (dateKey === todayKey) {
            existing.requestsToday += aiRequests;
            existing.tokensToday += aiTokens;
        }
        usageByTeam.set(teamId, existing);
    });
    return usageByTeam;
}
exports.opsGetMinimumSnapshot = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required');
    }
    await assertSuperAdmin(request.auth.uid);
    const now = Date.now();
    const fiveMinutesAgo = now - 5 * 60 * 1000;
    const oneHourAgo = now - 60 * 60 * 1000;
    const oneDayAgo = now - 24 * 60 * 60 * 1000;
    const todayKey = getDateKey();
    const sevenDayStartKey = getDateKeyNDaysAgo(6);
    const [teamSnap, usageSnap, rawEvents] = await Promise.all([
        db.collection('teams').limit(500).get(),
        db.collection('teamUsageDaily').where('dateKey', '>=', sevenDayStartKey).get(),
        getRecentOpsEvents(260)
    ]);
    const teamsById = new Map();
    teamSnap.docs.forEach((docSnap) => teamsById.set(docSnap.id, docSnap.data() || {}));
    const usageRows = usageSnap.docs.map((docSnap) => docSnap.data() || {});
    const usageByTeam = aggregateUsageRows(usageRows, todayKey);
    const events = rawEvents
        .map((event) => {
        const teamId = typeof event.teamId === 'string' ? event.teamId : null;
        const team = teamId ? teamsById.get(teamId) : null;
        const createdAtMs = toMillis(event.createdAt);
        const component = classifyComponent(String(event.type || ''), String(event.source || ''));
        return {
            id: String(event.id || ''),
            type: String(event.type || 'ops.event'),
            source: String(event.source || 'unknown'),
            severity: String(event.severity || 'error'),
            message: String(event.message || ''),
            createdAtMs,
            component,
            teamId,
            teamName: team ? String(team.name || teamId || '') : (teamId || '')
        };
    })
        .filter((event) => event.createdAtMs > 0)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    const cardCounters = {
        ai: { count5m: 0, count1h: 0 },
        email: { count5m: 0, count1h: 0 },
        widget: { count5m: 0, count1h: 0 },
        functions: { count5m: 0, count1h: 0 }
    };
    events.forEach((event) => {
        const isRecent5m = event.createdAtMs >= fiveMinutesAgo;
        const isRecent1h = event.createdAtMs >= oneHourAgo;
        if (!isRecent1h)
            return;
        const bucket = cardCounters[event.component];
        if (!bucket)
            return;
        if (isRecent1h)
            bucket.count1h += 1;
        if (isRecent5m)
            bucket.count5m += 1;
    });
    const incidents = events
        .filter((event) => event.createdAtMs >= oneDayAgo)
        .slice(0, 80)
        .map((event) => ({
        id: event.id,
        time: new Date(event.createdAtMs).toISOString(),
        component: event.component,
        teamId: event.teamId,
        teamName: event.teamName,
        severity: event.severity,
        type: event.type,
        source: event.source,
        message: event.message
    }));
    const topOffenders = Array.from(usageByTeam.values())
        .sort((a, b) => {
        const tokenDelta = b.tokens7d - a.tokens7d;
        if (tokenDelta !== 0)
            return tokenDelta;
        return b.requests7d - a.requests7d;
    })
        .slice(0, 10)
        .map((row) => {
        const team = teamsById.get(row.teamId) || {};
        const limits = (team.aiUsageLimits || {});
        return {
            teamId: row.teamId,
            teamName: String(team.name || row.teamId),
            aiMode: String(team.opsControls?.aiMode || 'normal'),
            requestsToday: row.requestsToday,
            tokensToday: row.tokensToday,
            requests7d: row.requests7d,
            tokens7d: row.tokens7d,
            requestLimit: Number(limits.dailyRequestLimit || 0),
            tokenLimit: Number(limits.dailyTokenLimit || 0),
            limitsEnabled: Boolean(limits.enabled === true)
        };
    });
    const nearQuota = [];
    const overQuota = [];
    topOffenders.forEach((team) => {
        if (!team.limitsEnabled)
            return;
        const requestRatio = team.requestLimit > 0 ? team.requestsToday / team.requestLimit : 0;
        const tokenRatio = team.tokenLimit > 0 ? team.tokensToday / team.tokenLimit : 0;
        const maxRatio = Math.max(requestRatio, tokenRatio);
        if (maxRatio >= 1) {
            overQuota.push({ ...team, ratio: maxRatio });
        }
        else if (maxRatio >= 0.8) {
            nearQuota.push({ ...team, ratio: maxRatio });
        }
    });
    return {
        generatedAt: new Date().toISOString(),
        cards: {
            aiErrors: cardCounters.ai,
            emailFailures: cardCounters.email,
            widgetErrors: cardCounters.widget,
            functionErrors: cardCounters.functions
        },
        usage: {
            topOffenders,
            nearQuota,
            overQuota
        },
        incidents
    };
});
exports.opsGetTeamDrilldown = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required');
    }
    await assertSuperAdmin(request.auth.uid);
    const teamId = String(request.data?.teamId || '').trim();
    if (!teamId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId is required');
    }
    const todayKey = getDateKey();
    const sevenDayStartKey = getDateKeyNDaysAgo(6);
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const teamRef = db.collection('teams').doc(teamId);
    const [teamSnap, usageSnap, emailSettingsSnap, recentOpsSnap] = await Promise.all([
        teamRef.get(),
        db
            .collection('teamUsageDaily')
            .where('teamId', '==', teamId)
            .where('dateKey', '>=', sevenDayStartKey)
            .get()
            .catch(() => ({ docs: [] })),
        teamRef.collection('emailSettings').doc('default').get(),
        teamRef.collection('ops_events').orderBy('createdAt', 'desc').limit(120).get().catch(() => ({ docs: [] }))
    ]);
    if (!teamSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Team not found');
    }
    const teamData = teamSnap.data() || {};
    const usage = aggregateUsageRows(usageSnap.docs.map((docSnap) => docSnap.data() || {}), todayKey).get(teamId) || {
        teamId,
        requestsToday: 0,
        tokensToday: 0,
        requests7d: 0,
        tokens7d: 0
    };
    const recentOps = recentOpsSnap.docs
        .map((docSnap) => ({ id: docSnap.id, ...(docSnap.data() || {}) }))
        .map((row) => ({
        id: String(row.id || ''),
        type: String(row.type || 'ops.event'),
        source: String(row.source || 'unknown'),
        severity: String(row.severity || 'error'),
        message: String(row.message || ''),
        createdAtMs: toMillis(row.createdAt),
        component: classifyComponent(String(row.type || ''), String(row.source || ''))
    }));
    const errorCounts = {
        ai: 0,
        email: 0,
        widget: 0,
        functions: 0,
        rules: 0
    };
    recentOps.forEach((event) => {
        if (event.createdAtMs < oneDayAgo)
            return;
        if (event.severity !== 'error' && event.severity !== 'warn')
            return;
        if (event.component === 'ai')
            errorCounts.ai += 1;
        if (event.component === 'email')
            errorCounts.email += 1;
        if (event.component === 'widget')
            errorCounts.widget += 1;
        if (event.component === 'functions')
            errorCounts.functions += 1;
        if (event.type.startsWith('rules.'))
            errorCounts.rules += 1;
    });
    let lastConversationActivityAt = null;
    try {
        const convoSnap = await teamRef.collection('conversations').orderBy('lastActivityAt', 'desc').limit(1).get();
        if (!convoSnap.empty) {
            const value = toMillis(convoSnap.docs[0].data()?.lastActivityAt);
            if (value > 0)
                lastConversationActivityAt = new Date(value).toISOString();
        }
    }
    catch {
        lastConversationActivityAt = null;
    }
    const emailSettings = emailSettingsSnap.exists ? emailSettingsSnap.data() || {} : {};
    const deliverability = (emailSettings.deliverabilityStatus || {});
    const helpCenter = (teamData.knowledge?.helpCenter || {});
    return {
        team: {
            id: teamId,
            name: String(teamData.name || teamId),
            subscriptionStatus: String(teamData.subscriptionStatus || 'unknown'),
            aiMode: String(teamData.opsControls?.aiMode || 'normal')
        },
        usage,
        errorCounts,
        health: {
            helpCenterEnabled: Boolean(helpCenter.publicEnabled || helpCenter.widgetEnabled),
            helpCenterDomainVerified: Boolean(helpCenter.customDomainVerified),
            emailDeliverability: {
                spf: String(deliverability.spf || 'unknown'),
                dkim: String(deliverability.dkim || 'unknown'),
                dmarc: String(deliverability.dmarc || 'unknown'),
                lastCheckedAt: deliverability.lastCheckedAt || null
            },
            lastConversationActivityAt
        },
        recentIncidents: recentOps.slice(0, 25).map((event) => ({
            id: event.id,
            time: event.createdAtMs ? new Date(event.createdAtMs).toISOString() : null,
            type: event.type,
            source: event.source,
            severity: event.severity,
            component: event.component,
            message: event.message
        }))
    };
});
exports.opsSetTeamAiMode = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required');
    }
    await assertSuperAdmin(request.auth.uid);
    const teamId = String(request.data?.teamId || '').trim();
    const mode = String(request.data?.mode || '').trim().toLowerCase();
    if (!teamId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId is required');
    }
    if (!OPS_MODE_VALUES.has(mode)) {
        throw new https_1.HttpsError('invalid-argument', 'Invalid mode');
    }
    const teamRef = db.collection('teams').doc(teamId);
    const teamSnap = await teamRef.get();
    if (!teamSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Team not found');
    }
    await teamRef.set({
        opsControls: {
            ...(teamSnap.data()?.opsControls || {}),
            aiMode: mode,
            updatedAt: firestore_1.Timestamp.now(),
            updatedBy: request.auth.uid
        },
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    await teamRef.collection('ops_events').add({
        teamId,
        type: 'ops.ai_mode_changed',
        severity: mode === 'normal' ? 'info' : 'warn',
        source: 'ops-console',
        message: `AI mode set to ${mode}`,
        actorUserId: request.auth.uid,
        metadata: { mode },
        createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    return { success: true, teamId, mode };
});
//# sourceMappingURL=ops-minimum.js.map