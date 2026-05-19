"use strict";
/**
 * Firebase Cloud Functions for Dashboard Analytics
 * Handles real-time data collection, aggregation, and metrics calculation
 */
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
exports.refreshDashboardMetrics = exports.updateMetricsOnLeadChange = exports.updateMetricsOnConversationChange = exports.getDashboardMetrics = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const app_check_1 = require("firebase-admin/app-check");
const firestore_2 = require("firebase-admin/firestore");
const db = admin.firestore();
const auth = admin.auth();
/**
 * Calculate percentage change between current and previous values
 */
function calculateChange(current, previous) {
    if (previous === 0)
        return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
}
const DAY_MS = 24 * 60 * 60 * 1000;
const DEMO_LEAD_TYPES = new Set(['demo_booking', 'demo_request', 'demo', 'book_demo']);
const CALL_LEAD_TYPES = new Set(['call_request', 'call']);
const CLOSED_STATUSES = new Set(['closed', 'resolved', 'ended']);
const ESCALATED_STATUSES = new Set(['agent_requested', 'assigned_pending', 'in_queue', 'assigned', 'agent_connected']);
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const isTrue = (value) => value === 'true';
const isFalse = (value) => value === 'false';
const getAuthToken = (request) => {
    const header = (request.headers?.authorization || request.headers?.Authorization || '').toString();
    if (!header)
        return null;
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token)
        return null;
    return token.trim();
};
const isCronRequest = (request) => {
    const cronHeader = (request.get?.('X-Appengine-Cron') || request.get?.('X-CloudScheduler') || '').toString();
    return cronHeader === 'true' || cronHeader === '1';
};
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
    const envOrigins = parseAllowedOrigins(process.env.DASHBOARD_ALLOWED_ORIGINS);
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
const applyCors = (request, response) => {
    const origin = (request.headers.origin || '').toString();
    const allowedOrigins = getAllowedOrigins();
    const cronRequest = isCronRequest(request);
    if (request.method === 'OPTIONS') {
        if (!origin || !isOriginAllowed(origin, allowedOrigins)) {
            response.status(403).json({ success: false, error: 'Not allowed by CORS' });
            return false;
        }
        response.set('Access-Control-Allow-Origin', origin);
        response.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        response.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Firebase-AppCheck');
        response.set('Access-Control-Max-Age', '3600');
        response.set('Vary', 'Origin');
        response.status(204).send('');
        return false;
    }
    if (!origin && cronRequest) {
        return true;
    }
    if (!origin || !isOriginAllowed(origin, allowedOrigins)) {
        response.status(403).json({ success: false, error: 'Not allowed by CORS' });
        return false;
    }
    response.set('Access-Control-Allow-Origin', origin);
    response.set('Vary', 'Origin');
    return true;
};
const verifyPlatformHttpAppCheck = async (request, response, endpoint) => {
    const isEmulator = Boolean(process.env.FUNCTIONS_EMULATOR);
    // Secure-by-default outside emulators unless explicitly disabled.
    const enforceMode = !isEmulator && !isFalse(process.env.PLATFORM_REQUIRE_APPCHECK);
    const monitorMode = isTrue(process.env.PLATFORM_MONITOR_APPCHECK) || enforceMode;
    if (isEmulator || isCronRequest(request)) {
        return true;
    }
    const appCheckToken = (request.get?.('x-firebase-appcheck') || '').toString().trim();
    if (!appCheckToken) {
        if (monitorMode) {
            console.warn(`Missing App Check token for ${endpoint}`);
        }
        if (enforceMode) {
            response.status(401).json({ success: false, error: 'Missing App Check token' });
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
            console.warn(`Invalid App Check token for ${endpoint}`, error);
        }
        if (enforceMode) {
            response.status(401).json({ success: false, error: 'Invalid App Check token' });
            return false;
        }
        return true;
    }
};
const assertTeamMember = async (uid, teamId) => {
    const memberDoc = await db.collection('teamMembers').doc(uid).get();
    if (!memberDoc.exists) {
        throw new Error('Not a team member');
    }
    const data = memberDoc.data() || {};
    if (data.teamId !== teamId) {
        throw new Error('Not a team member');
    }
    if (data.status && data.status !== 'active') {
        throw new Error('Team membership inactive');
    }
};
const assertTeamAdmin = async (uid, teamId) => {
    const memberDoc = await db.collection('teamMembers').doc(uid).get();
    if (!memberDoc.exists) {
        throw new Error('Not a team member');
    }
    const data = memberDoc.data() || {};
    if (data.teamId !== teamId) {
        throw new Error('Not a team member');
    }
    if (data.status && data.status !== 'active') {
        throw new Error('Team membership inactive');
    }
    const isAdmin = data.role === 'admin' || data.teamOwnerId === uid;
    if (isAdmin)
        return;
    const teamDoc = await db.collection('teams').doc(teamId).get();
    const teamData = teamDoc.exists ? (teamDoc.data() || {}) : {};
    if (teamData?.ownerId === uid)
        return;
    throw new Error('Admin access required');
};
const getCacheDocId = (teamId, timePeriod) => `${teamId}_${timePeriod}`;
const normalizeStatus = (status) => {
    if (!status)
        return 'new';
    return status.toLowerCase();
};
const isClosedStatus = (status) => CLOSED_STATUSES.has(normalizeStatus(status));
const isEscalatedStatus = (status) => ESCALATED_STATUSES.has(normalizeStatus(status));
const toMillis = (value) => {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (value && typeof value.toMillis === 'function')
        return value.toMillis();
    if (value instanceof Date)
        return value.getTime();
    return null;
};
const chunkArray = (arr, size) => {
    if (arr.length <= size)
        return [arr];
    const chunks = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
};
const getPeriodRange = (timePeriod) => {
    const endMs = Date.now();
    const start = new Date(endMs);
    switch (timePeriod) {
        case '7d':
            start.setDate(start.getDate() - 7);
            break;
        case '30d':
            start.setDate(start.getDate() - 30);
            break;
        case '90d':
            start.setDate(start.getDate() - 90);
            break;
        case 'year':
            start.setFullYear(start.getFullYear() - 1);
            break;
        default:
            start.setDate(start.getDate() - 30);
    }
    const startMs = start.getTime();
    const periodDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS));
    return { startMs, endMs, periodDays };
};
const buildDailyBuckets = (startMs, endMs, points = 7) => {
    const buckets = Array(points).fill(0);
    const rangeStart = endMs - (points - 1) * DAY_MS;
    const start = Math.max(rangeStart, startMs);
    return {
        start,
        buckets,
        add: (timestampMs) => {
            if (!timestampMs)
                return;
            if (timestampMs < start || timestampMs > endMs)
                return;
            const index = Math.floor((timestampMs - start) / DAY_MS);
            if (index >= 0 && index < buckets.length) {
                buckets[index] += 1;
            }
        }
    };
};
const bucketsToSparkline = (bucket) => bucket.buckets.map((value, index) => ({
    value,
    timestamp: new Date(bucket.start + index * DAY_MS)
}));
/**
 * Generate sparkline data for the last 7 days
 */
async function generateSparklineData(teamId, metric, currentValue) {
    const sparklineData = [];
    const now = new Date();
    // Generate sample data for the last 7 days
    for (let i = 6; i >= 0; i--) {
        const date = new Date(now);
        date.setDate(date.getDate() - i);
        // Add some realistic variation to the data
        const variation = (Math.random() - 0.5) * 0.2; // ±10% variation
        const value = Math.max(0, currentValue * (1 + variation));
        sparklineData.push({
            value: Math.round(value * 100) / 100,
            timestamp: date
        });
    }
    return sparklineData;
}
const loadWidgets = async (teamId) => {
    const snap = await db.collection('widgets').where('teamId', '==', teamId).get();
    return snap.docs.map(doc => ({ id: doc.id, ...(doc.data() || {}) }));
};
const loadTeamMembers = async (teamId) => {
    const snap = await db.collection('teamMembers').where('teamId', '==', teamId).get();
    return snap.docs.map(doc => ({ id: doc.id, ...(doc.data() || {}) }));
};
const loadInteractions = async (widgetIds, startMs, endMs) => {
    if (widgetIds.length === 0)
        return [];
    const chunks = chunkArray(widgetIds, 30);
    const startTs = admin.firestore.Timestamp.fromMillis(startMs);
    const endTs = admin.firestore.Timestamp.fromMillis(endMs);
    const all = [];
    for (const chunk of chunks) {
        const snap = await db
            .collection('widget-interactions')
            .where('widgetId', 'in', chunk)
            .where('timestamp', '>=', startTs)
            .where('timestamp', '<=', endTs)
            .get();
        snap.docs.forEach(doc => {
            all.push({ id: doc.id, ...(doc.data() || {}) });
        });
    }
    return all;
};
const loadLeads = async (teamId, startMs, endMs) => {
    const startTs = admin.firestore.Timestamp.fromMillis(startMs);
    const endTs = admin.firestore.Timestamp.fromMillis(endMs);
    const snap = await db
        .collection('leads')
        .where('teamId', '==', teamId)
        .where('createdAt', '>=', startTs)
        .where('createdAt', '<=', endTs)
        .get();
    return snap.docs.map(doc => ({ id: doc.id, ...(doc.data() || {}) }));
};
const loadConversations = async (teamId, startMs, endMs) => {
    const snap = await db
        .collection('teams')
        .doc(teamId)
        .collection('conversations')
        .where('lastActivityAt', '>=', startMs)
        .where('lastActivityAt', '<=', endMs)
        .get();
    return snap.docs.map(doc => ({ id: doc.id, ...(doc.data() || {}) }));
};
/**
 * Calculate dashboard metrics from aggregated data
 */
async function calculateDashboardMetrics(teamId, timePeriod = '30d') {
    const { startMs, endMs, periodDays } = getPeriodRange(timePeriod);
    const prevStartMs = startMs - (endMs - startMs);
    const prevEndMs = startMs - 1;
    const [widgets, teamMembers] = await Promise.all([
        loadWidgets(teamId),
        loadTeamMembers(teamId)
    ]);
    const widgetIds = widgets.map(widget => widget.id);
    const [conversations, leads, interactions, prevConversations, prevLeads, prevInteractions] = await Promise.all([
        loadConversations(teamId, startMs, endMs),
        loadLeads(teamId, startMs, endMs),
        loadInteractions(widgetIds, startMs, endMs),
        loadConversations(teamId, prevStartMs, prevEndMs),
        loadLeads(teamId, prevStartMs, prevEndMs),
        loadInteractions(widgetIds, prevStartMs, prevEndMs)
    ]);
    const totalWidgets = widgets.length;
    const activeWidgets = widgets.filter(widget => {
        const status = normalizeStatus(widget.status || widget.base?.status);
        return status === 'active';
    }).length;
    const totalInteractions = interactions.length;
    const totalLeads = leads.length;
    const demoLeads = leads.filter((lead) => DEMO_LEAD_TYPES.has(String(lead.type || '').toLowerCase()) ||
        String(lead.status || '').toLowerCase() === 'demo_booked').length;
    const callLeads = leads.filter((lead) => CALL_LEAD_TYPES.has(String(lead.type || '').toLowerCase())).length;
    const qualifiedLeads = leads.filter((lead) => lead.qualified === true || String(lead.status || '').toLowerCase() === 'qualified').length;
    const prevTotalInteractions = prevInteractions.length;
    const prevTotalLeads = prevLeads.length;
    const prevDemoLeads = prevLeads.filter((lead) => DEMO_LEAD_TYPES.has(String(lead.type || '').toLowerCase()) ||
        String(lead.status || '').toLowerCase() === 'demo_booked').length;
    const prevQualifiedLeads = prevLeads.filter((lead) => lead.qualified === true || String(lead.status || '').toLowerCase() === 'qualified').length;
    const hasHuman = (conv) => Boolean(conv.agentId || conv.assignedUserId);
    const isAiResolved = (conv) => isClosedStatus(conv.status) && !hasHuman(conv) && conv.assignmentPending !== true;
    const activeConversations = conversations.filter((conv) => !isClosedStatus(conv.status)).length;
    const aiResolvedChats = conversations.filter(isAiResolved).length;
    const escalatedChats = conversations.filter((conv) => hasHuman(conv) || conv.assignedByAI === true || isEscalatedStatus(conv.status)).length;
    const aiChatCount = conversations.filter((conv) => !hasHuman(conv)).length;
    const manualChatCount = conversations.filter((conv) => hasHuman(conv)).length;
    const responseTimes = conversations
        .map((conv) => Number(conv.firstResponseSeconds))
        .filter((value) => Number.isFinite(value) && value >= 0);
    const avgResponseTime = responseTimes.length > 0
        ? responseTimes.reduce((sum, value) => sum + value, 0) / responseTimes.length
        : 0;
    const medianResponseTime = responseTimes.length > 0
        ? (() => {
            const sorted = [...responseTimes].sort((a, b) => a - b);
            const mid = Math.floor(sorted.length / 2);
            return sorted.length % 2 !== 0
                ? sorted[mid]
                : (sorted[mid - 1] + sorted[mid]) / 2;
        })()
        : 0;
    const satisfactionRatings = conversations
        .map((conv) => Number(conv.satisfaction))
        .filter((value) => Number.isFinite(value) && value > 0);
    const customerSatisfaction = satisfactionRatings.length > 0
        ? (satisfactionRatings.reduce((sum, value) => sum + value, 0) / satisfactionRatings.length) * 20
        : 0;
    const activeAgents = teamMembers.filter(member => member.status === 'online' || member.isAvailable === true).length;
    const totalAgents = teamMembers.length;
    const widgetPerformance = widgets.map(widget => {
        const interactionsCount = Number(widget.stats?.interactions || 0);
        const leadsCount = Number(widget.stats?.leads || 0);
        const conversion = interactionsCount > 0 ? (leadsCount / interactionsCount) * 100 : 0;
        return {
            name: widget.name || widget.id,
            interactions: interactionsCount,
            leads: leadsCount,
            conversion: Math.round(conversion * 10) / 10
        };
    });
    const leadSourcesCounts = {};
    leads.forEach((lead) => {
        const source = String(lead.source || 'Unknown').trim() || 'Unknown';
        leadSourcesCounts[source] = (leadSourcesCounts[source] || 0) + 1;
    });
    const leadSources = Object.entries(leadSourcesCounts)
        .map(([source, count]) => ({
        source,
        percentage: totalLeads > 0 ? Math.round((count / totalLeads) * 100) : 0
    }))
        .sort((a, b) => b.percentage - a.percentage);
    const conversionFunnel = {
        interaction: totalInteractions,
        lead: totalLeads,
        demoBooked: demoLeads
    };
    const aiResolutionRate = conversations.length > 0
        ? (aiResolvedChats / conversations.length) * 100
        : 0;
    const escalationRate = conversations.length > 0
        ? (escalatedChats / conversations.length) * 100
        : 0;
    const widgetEngagementRate = totalInteractions > 0
        ? (conversations.length / totalInteractions) * 100
        : 0;
    const leadCaptureRate = totalInteractions > 0
        ? (totalLeads / totalInteractions) * 100
        : 0;
    const demoBookingRate = totalInteractions > 0
        ? (demoLeads / totalInteractions) * 100
        : 0;
    const leadQualityScore = totalLeads > 0
        ? (qualifiedLeads / totalLeads) * 100
        : 0;
    const demoConversionRate = totalLeads > 0
        ? (demoLeads / totalLeads) * 100
        : 0;
    const prevLeadCaptureRate = prevTotalInteractions > 0
        ? (prevTotalLeads / prevTotalInteractions) * 100
        : 0;
    const prevWidgetEngagementRate = prevTotalInteractions > 0
        ? (prevConversations.length / prevTotalInteractions) * 100
        : 0;
    const prevDemoBookingRate = prevTotalInteractions > 0
        ? (prevDemoLeads / prevTotalInteractions) * 100
        : 0;
    const prevLeadQualityScore = prevTotalLeads > 0
        ? (prevQualifiedLeads / prevTotalLeads) * 100
        : 0;
    const last7Conversations = buildDailyBuckets(startMs, endMs, 7);
    const last7Leads = buildDailyBuckets(startMs, endMs, 7);
    const last7AiResolved = buildDailyBuckets(startMs, endMs, 7);
    conversations.forEach((conv) => {
        const timestamp = toMillis(conv.lastActivityAt) || toMillis(conv.createdAt);
        if (timestamp) {
            last7Conversations.add(timestamp);
            if (isAiResolved(conv)) {
                last7AiResolved.add(timestamp);
            }
        }
    });
    leads.forEach((lead) => {
        const timestamp = toMillis(lead.createdAt);
        if (timestamp)
            last7Leads.add(timestamp);
    });
    const leadGenerationOverTime = [];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const endDate = new Date(endMs);
    for (let i = 11; i >= 0; i--) {
        const date = new Date(endDate.getFullYear(), endDate.getMonth() - i, 1);
        const monthLabel = months[date.getMonth()];
        const monthStart = date.getTime();
        const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime() - 1;
        const monthChats = conversations.filter((conv) => {
            const ts = toMillis(conv.createdAt) || toMillis(conv.lastActivityAt);
            return ts !== null && ts >= monthStart && ts <= monthEnd;
        }).length;
        const monthLeads = leads.filter((lead) => {
            const ts = toMillis(lead.createdAt);
            return ts !== null && ts >= monthStart && ts <= monthEnd;
        }).length;
        leadGenerationOverTime.push({ month: monthLabel, chats: monthChats, leads: monthLeads });
    }
    const botIntentCounts = {
        Pricing: 0,
        Support: 0,
        'Demo Request': 0,
        'Feature Inquiry': 0,
        Other: 0
    };
    conversations.forEach((conv) => {
        const tags = Array.isArray(conv.tags) ? conv.tags.map((t) => t.toLowerCase()) : [];
        const preview = String(conv.lastMessagePreview || '').toLowerCase();
        const chatType = String(conv.chatType || '').toLowerCase();
        if (tags.includes('pricing') || preview.includes('price')) {
            botIntentCounts.Pricing += 1;
        }
        else if (tags.includes('feature') || preview.includes('feature')) {
            botIntentCounts['Feature Inquiry'] += 1;
        }
        else if (chatType === 'support') {
            botIntentCounts.Support += 1;
        }
        else if (chatType === 'sales') {
            botIntentCounts['Demo Request'] += 1;
        }
        else {
            botIntentCounts.Other += 1;
        }
    });
    const botIntentAnalytics = Object.entries(botIntentCounts).map(([name, value]) => ({ name, value }));
    const recentActivity = [
        ...leads.map((lead) => ({
            type: 'lead',
            company: lead.company || lead.name || lead.email?.split('@')[1] || 'Unknown Company',
            action: 'New lead captured',
            timestamp: toMillis(lead.createdAt) ? new Date(toMillis(lead.createdAt)) : new Date(),
            priority: DEMO_LEAD_TYPES.has(String(lead.type || '').toLowerCase()) ? 'high' : 'medium'
        })),
        ...conversations.map((conv) => ({
            type: 'widget',
            company: conv.visitor?.company || conv.visitor?.email?.split('@')[1] || 'Unknown Company',
            action: conv.lastMessagePreview ? 'Conversation updated' : 'Widget interaction',
            timestamp: toMillis(conv.lastActivityAt) ? new Date(toMillis(conv.lastActivityAt)) : new Date(),
            priority: isEscalatedStatus(conv.status) ? 'high' : 'low'
        }))
    ]
        .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
        .slice(0, 5);
    const nowMs = Date.now();
    const needsAttention = {
        unassigned: conversations.filter((conv) => !isClosedStatus(conv.status) &&
            !conv.assignedUserId &&
            !conv.agentId &&
            conv.assignmentPending !== true).length,
        waitingCustomer: conversations.filter((conv) => String(conv.lifecycleStatus || '').toLowerCase() === 'waiting_customer').length,
        waitingInternal: conversations.filter((conv) => String(conv.lifecycleStatus || '').toLowerCase() === 'waiting_internal').length,
        remindersDue: conversations.filter((conv) => typeof conv.reminderAt === 'number' && conv.reminderAt <= nowMs).length,
        breached: conversations.filter((conv) => String(conv.slaStatus || '').toLowerCase() === 'breached').length
    };
    const metrics = {
        teamId,
        timestamp: new Date(),
        totalLeads,
        totalInteractions,
        totalWidgets,
        activeWidgets,
        widgetPerformance,
        leadSources,
        needsAttention,
        // Widget Performance
        widgetEngagementRate: {
            value: Math.round(widgetEngagementRate * 10) / 10,
            change: calculateChange(widgetEngagementRate, prevWidgetEngagementRate),
            target: 20,
            thresholds: { good: 20, warning: 15, red: 10 },
            contextualInsight: '% of widget interactions that become conversations.',
            timestamp: new Date()
        },
        demoBookingRate: {
            value: Math.round(demoBookingRate * 10) / 10,
            change: calculateChange(demoBookingRate, prevDemoBookingRate),
            target: 15,
            thresholds: { good: 15, warning: 10, red: 5 },
            contextualInsight: '% of widget interactions that convert to scheduled demos.',
            timestamp: new Date()
        },
        leadQualityScore: {
            value: Math.round(leadQualityScore * 10) / 10,
            change: calculateChange(leadQualityScore, prevLeadQualityScore),
            target: 75,
            thresholds: { good: 75, warning: 60, red: 45 },
            contextualInsight: '% of captured leads that are qualified.',
            timestamp: new Date()
        },
        monthlyDemoGrowth: {
            value: Math.round(calculateChange(demoLeads, Math.max(1, prevDemoLeads)) * 10) / 10,
            change: calculateChange(demoLeads, Math.max(1, prevDemoLeads)),
            target: 20,
            thresholds: { good: 20, warning: 10, red: 0 },
            contextualInsight: 'Change in demo bookings vs previous period.',
            timestamp: new Date()
        },
        conversionFunnel,
        // Team & Operations
        demoConversionRate: {
            value: Math.round(demoConversionRate * 10) / 10,
            change: calculateChange(demoConversionRate, prevDemoLeads > 0 && prevTotalLeads > 0 ? (prevDemoLeads / prevTotalLeads) * 100 : 0),
            target: 70,
            thresholds: { good: 70, warning: 60, red: 50 },
            contextualInsight: '% of leads that resulted in demo bookings.',
            timestamp: new Date()
        },
        leadResponseTime: {
            value: Math.round(medianResponseTime),
            change: 0,
            target: 30,
            thresholds: { good: 30, warning: 60, red: 90 },
            contextualInsight: 'Median first response time (seconds).',
            timestamp: new Date()
        },
        channelDistribution: {
            aiChat: aiChatCount,
            manualChat: manualChatCount,
            demoRequests: demoLeads,
            callRequests: callLeads
        },
        agentEfficiency: {
            value: Math.round((conversations.length / Math.max(activeAgents, 1)) / periodDays * 10) / 10,
            change: 0,
            target: 18,
            thresholds: { good: 18, warning: 12, red: 8 },
            contextualInsight: 'Conversations per agent per day.',
            timestamp: new Date()
        },
        averageResponseTime: {
            value: Math.round(avgResponseTime),
            change: 0,
            target: 120,
            thresholds: { good: 60, warning: 90, red: 120 },
            contextualInsight: 'Average time for agents to send first response (seconds).',
            sparklineData: bucketsToSparkline(last7Conversations),
            timestamp: new Date()
        },
        activeConversations: {
            value: activeConversations,
            change: calculateChange(activeConversations, prevConversations.filter((conv) => !isClosedStatus(conv.status)).length),
            target: 20,
            thresholds: { good: 20, warning: 30, red: 40 },
            contextualInsight: 'Current number of ongoing chats across all agents.',
            sparklineData: bucketsToSparkline(last7Conversations),
            timestamp: new Date()
        },
        customerSatisfaction: {
            value: Math.round(customerSatisfaction * 10) / 10,
            change: 0,
            target: 90,
            thresholds: { good: 90, warning: 80, red: 70 },
            contextualInsight: '% of customers rating interactions positively.',
            sparklineData: satisfactionRatings.length > 0 ? bucketsToSparkline(last7Conversations) : [],
            timestamp: new Date()
        },
        escalationRate: {
            value: Math.round(escalationRate * 10) / 10,
            change: calculateChange(escalationRate, prevConversations.length > 0 ? (prevConversations.filter((conv) => hasHuman(conv) || conv.assignedByAI === true || isEscalatedStatus(conv.status)).length / prevConversations.length) * 100 : 0),
            target: 5,
            thresholds: { good: 5, warning: 15, red: 25 },
            contextualInsight: '% of AI chats handed off to humans.',
            sparklineData: bucketsToSparkline(last7AiResolved),
            timestamp: new Date()
        },
        peakHoursCoverage: {
            value: Math.round((activeAgents / Math.max(totalAgents, 1)) * 100),
            change: 0,
            target: 95,
            thresholds: { good: 95, warning: 80, red: 70 },
            contextualInsight: '% agent availability during highest demand periods.',
            timestamp: new Date()
        },
        // AI & Automation
        aiResolutionRate: {
            value: Math.round(aiResolutionRate * 10) / 10,
            change: calculateChange(aiResolutionRate, prevConversations.length > 0 ? (prevConversations.filter(isAiResolved).length / prevConversations.length) * 100 : 0),
            target: 80,
            thresholds: { good: 80, warning: 70, red: 60 },
            contextualInsight: '% of AI chats that end without human handoff.',
            sparklineData: bucketsToSparkline(last7AiResolved),
            timestamp: new Date()
        },
        leadCaptureRate: {
            value: Math.round(leadCaptureRate * 10) / 10,
            change: calculateChange(leadCaptureRate, prevLeadCaptureRate),
            target: 20,
            thresholds: { good: 20, warning: 10, red: 5 },
            contextualInsight: '% of widget interactions that become qualified leads.',
            sparklineData: bucketsToSparkline(last7Leads),
            timestamp: new Date()
        },
        aiResponseAccuracy: {
            value: Math.round(Math.max(0, 100 - escalationRate) * 10) / 10,
            change: 0,
            target: 95,
            thresholds: { good: 95, warning: 85, red: 75 },
            contextualInsight: '% of AI responses that don\'t get escalated within 2 minutes.',
            timestamp: new Date()
        },
        automationROI: {
            value: Math.round(aiResolvedChats * 25),
            change: 0,
            target: 15000,
            thresholds: { good: 15000, warning: 10000, red: 5000 },
            contextualInsight: 'Estimated monthly savings from AI handling.',
            timestamp: new Date()
        },
        leadGenerationOverTime,
        botIntentAnalytics,
        recentActivity
    };
    return metrics;
}
/**
 * HTTP function to get dashboard metrics
 */
exports.getDashboardMetrics = (0, https_1.onRequest)(async (request, response) => {
    try {
        if (!applyCors(request, response)) {
            return;
        }
        if (request.method !== 'GET') {
            response.status(405).json({ success: false, error: 'Method not allowed' });
            return;
        }
        if (!(await verifyPlatformHttpAppCheck(request, response, 'getDashboardMetrics'))) {
            return;
        }
        const { teamId, timePeriod = '30d' } = request.query;
        if (!teamId || typeof teamId !== 'string') {
            response.status(400).json({
                success: false,
                error: 'Team ID is required'
            });
            return;
        }
        const token = getAuthToken(request);
        if (!token) {
            response.status(401).json({ success: false, error: 'Authentication required' });
            return;
        }
        let decoded;
        try {
            decoded = await auth.verifyIdToken(token);
        }
        catch (authError) {
            response.status(401).json({ success: false, error: 'Invalid auth token' });
            return;
        }
        try {
            await assertTeamMember(decoded.uid, teamId);
        }
        catch (membershipError) {
            response.status(403).json({ success: false, error: 'Not authorized for this team' });
            return;
        }
        console.log(`Getting dashboard metrics for team: ${teamId}, period: ${timePeriod}`);
        const cacheDocId = getCacheDocId(teamId, String(timePeriod));
        const cacheRef = db.collection('dashboardMetricsCache').doc(cacheDocId);
        const cacheSnap = await cacheRef.get();
        if (cacheSnap.exists) {
            const cacheData = cacheSnap.data() || {};
            const lastUpdated = cacheData.lastUpdated?.toMillis
                ? cacheData.lastUpdated.toMillis()
                : null;
            if (lastUpdated && Date.now() - lastUpdated < CACHE_TTL_MS) {
                response.json({
                    success: true,
                    data: cacheData.data || cacheData.metrics || cacheData
                });
                return;
            }
        }
        const metrics = await calculateDashboardMetrics(teamId, timePeriod);
        // Store metrics in Firestore for caching
        await db.collection('dashboardMetrics').doc(teamId).set({
            ...metrics,
            lastUpdated: firestore_2.FieldValue.serverTimestamp(),
            period: timePeriod
        });
        await cacheRef.set({
            teamId,
            timePeriod,
            data: metrics,
            lastUpdated: firestore_2.FieldValue.serverTimestamp()
        }, { merge: true });
        response.json({
            success: true,
            data: metrics
        });
    }
    catch (error) {
        console.error('Error getting dashboard metrics:', error);
        if (error.message && error.message.includes('Team ID is required')) {
            response.status(400).json({
                success: false,
                error: error.message
            });
        }
        else {
            response.status(500).json({
                success: false,
                error: 'Internal server error'
            });
        }
    }
});
/**
 * Firestore trigger to update metrics when conversations change
 */
exports.updateMetricsOnConversationChange = (0, firestore_1.onDocumentWritten)('teams/{teamId}/conversations/{conversationId}', async (event) => {
    try {
        const { teamId } = event.params;
        if (!teamId)
            return;
        console.log(`Marking metrics dirty for team ${teamId} due to conversation change`);
        await db.collection('dashboardMetrics').doc(teamId).set({
            dirtyAt: firestore_2.FieldValue.serverTimestamp(),
            dirtyReason: 'conversation_change'
        }, { merge: true });
    }
    catch (error) {
        console.error('Error updating metrics on conversation change:', error);
    }
});
/**
 * Firestore trigger to update metrics when leads change
 */
exports.updateMetricsOnLeadChange = (0, firestore_1.onDocumentCreated)('leads/{leadId}', async (event) => {
    try {
        const lead = event.data?.after?.data?.();
        if (!lead?.teamId)
            return;
        console.log(`Marking metrics dirty for team ${lead.teamId} due to new lead`);
        await db.collection('dashboardMetrics').doc(lead.teamId).set({
            dirtyAt: firestore_2.FieldValue.serverTimestamp(),
            dirtyReason: 'lead_change'
        }, { merge: true });
    }
    catch (error) {
        console.error('Error updating metrics on lead change:', error);
    }
});
/**
 * Optimized function to refresh metrics (reduced resource usage)
 */
exports.refreshDashboardMetrics = (0, https_1.onRequest)({
    timeoutSeconds: 60,
    memory: '256MiB'
}, async (request, response) => {
    try {
        if (!applyCors(request, response)) {
            return;
        }
        if (request.method !== 'GET') {
            response.status(405).json({ success: false, error: 'Method not allowed' });
            return;
        }
        if (!(await verifyPlatformHttpAppCheck(request, response, 'refreshDashboardMetrics'))) {
            return;
        }
        const allowCron = isCronRequest(request);
        let adminTeamId = null;
        if (!allowCron) {
            const token = getAuthToken(request);
            if (!token) {
                response.status(401).json({ success: false, error: 'Authentication required' });
                return;
            }
            let decoded;
            try {
                decoded = await auth.verifyIdToken(token);
            }
            catch (authError) {
                response.status(401).json({ success: false, error: 'Invalid auth token' });
                return;
            }
            const teamIdParam = typeof request.query.teamId === 'string' ? request.query.teamId : '';
            if (!teamIdParam) {
                response.status(400).json({ success: false, error: 'teamId is required for manual refresh' });
                return;
            }
            try {
                await assertTeamAdmin(decoded.uid, teamIdParam);
            }
            catch (membershipError) {
                response.status(403).json({ success: false, error: 'Admin access required' });
                return;
            }
            adminTeamId = teamIdParam;
        }
        console.log('Starting optimized metrics refresh');
        const teamIds = new Set();
        if (adminTeamId) {
            teamIds.add(adminTeamId);
        }
        else {
            // Only get teams with activity in the last 7 days (reduced from 1 day)
            const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
            // Limit query to reduce resource usage
            const teamsQuery = await db
                .collectionGroup('conversations')
                .where('updatedAt', '>=', admin.firestore.Timestamp.fromDate(sevenDaysAgo))
                .limit(50)
                .get();
            teamsQuery.docs.forEach((doc) => {
                const teamRef = doc.ref.parent.parent;
                if (teamRef) {
                    teamIds.add(teamRef.id);
                }
            });
        }
        // Limit to max 5 teams per execution to prevent quota issues
        const limitedTeamIds = adminTeamId ? [adminTeamId] : Array.from(teamIds).slice(0, 5);
        console.log(`Refreshing metrics for ${limitedTeamIds.length} teams (limited from ${teamIds.size})`);
        // Process teams sequentially instead of parallel to reduce load
        for (const teamId of limitedTeamIds) {
            try {
                console.log(`Processing team: ${teamId}`);
                const metrics = await calculateDashboardMetrics(teamId, '7d'); // Use shorter period
                await db.collection('dashboardMetrics').doc(teamId).set({
                    ...metrics,
                    lastUpdated: firestore_2.FieldValue.serverTimestamp()
                });
                console.log(`Metrics refreshed for team ${teamId}`);
            }
            catch (error) {
                console.error(`Error refreshing metrics for team ${teamId}:`, error);
                // Continue with next team instead of failing completely
            }
        }
        response.json({
            success: true,
            message: `Metrics refreshed for ${limitedTeamIds.length} teams`,
            totalTeamsFound: teamIds.size,
            teamsProcessed: limitedTeamIds.length
        });
    }
    catch (error) {
        console.error('Error in scheduled metrics refresh:', error);
        response.status(500).json({
            success: false,
            error: 'Failed to refresh metrics'
        });
    }
});
//# sourceMappingURL=dashboard-analytics.js.map