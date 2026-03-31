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
exports.help = exports.helpCenterCategoryArticlesHttp = exports.helpCenterCategoriesHttp = exports.helpCenterArticleHttp = exports.helpCenterSearchHttp = exports.helpCenterTopHttp = exports.helpCenterCategoryUpdateHttp = exports.helpCenterCategoryCreateHttp = exports.helpCenterArticleUpdateHttp = exports.helpCenterArticleCreateHttp = exports.helpCenterDomainVerify = exports.helpCenterDomainCreate = void 0;
const https_1 = require("firebase-functions/v2/https");
const firestore_1 = require("firebase-admin/firestore");
const admin = __importStar(require("firebase-admin"));
const promises_1 = require("node:dns/promises");
const crypto = __importStar(require("node:crypto"));
const logger_1 = require("./utils/logger");
const audit_1 = require("./audit");
const logger = (0, logger_1.createLogger)('HelpCenter');
// Initialize Firebase Admin if not already initialized
try {
    admin.initializeApp();
}
catch (error) {
    // App already initialized
}
const db = (0, firestore_1.getFirestore)();
const HOST_IGNORE_SUFFIXES = ['cloudfunctions.net', 'web.app', 'firebaseapp.com'];
const SHARED_HELP_HOSTS = new Set(['help.adealo.com', 'www.help.adealo.com']);
const MAX_LIMIT = 20;
const normalizeHost = (value) => {
    let host = (value || '').trim().toLowerCase();
    host = host.replace(/^https?:\/\//, '');
    host = host.split('/')[0];
    host = host.replace(/:\d+$/, '');
    host = host.replace(/\.+$/, '');
    return host;
};
const isValidHost = (host) => {
    if (!host || host.length < 3)
        return false;
    if (!host.includes('.'))
        return false;
    if (host.includes('..'))
        return false;
    if (!/^[a-z0-9.-]+$/.test(host))
        return false;
    return true;
};
const normalizeSlug = (value) => {
    return (value || '')
        .trim()
        .toLowerCase()
        .replace(/['"]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
};
const normalizeQuery = (value) => {
    return (value || '').trim().toLowerCase();
};
const normalizeArticleStatus = (value, fallback = 'published') => {
    if (value === 'draft' || value === 'published')
        return value;
    return fallback;
};
const normalizeVisibility = (value) => {
    if (value === 'widget_only')
        return 'widget_only';
    return 'public';
};
const extractHost = (req) => {
    const raw = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
    const host = normalizeHost(raw.split(',')[0] || '');
    return host;
};
const hostLooksIgnorable = (host) => {
    return HOST_IGNORE_SUFFIXES.some((suffix) => host.endsWith(suffix));
};
const isSharedHelpHost = (host) => {
    return SHARED_HELP_HOSTS.has(host);
};
const buildArticleUrl = (publicHost, teamSlug, slug) => {
    if (publicHost) {
        return `https://${publicHost}/articles/${slug}`;
    }
    if (teamSlug) {
        return `https://help.adealo.com/${teamSlug}/articles/${slug}`;
    }
    return `/articles/${slug}`;
};
const setCors = (res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
};
const HELP_RATE_LIMIT_WINDOW_MS = 60 * 1000;
// 60 req/min normal + 20 burst
const HELP_RATE_LIMIT_MAX = 80;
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
    const userAgent = (req.headers['user-agent'] || '').toString();
    const seed = userAgent || 'unknown';
    const hash = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 16);
    return `unknown:${hash}`;
};
const getRequestIp = (req) => {
    const forwarded = (req.headers['x-forwarded-for'] || '').toString();
    if (forwarded) {
        const first = forwarded
            .split(',')
            .map((part) => normalizeIp(part))
            .find((ip) => ip && !isPrivateIp(ip));
        if (first)
            return first;
    }
    const realIp = normalizeIp(req.headers['x-real-ip']?.toString());
    if (realIp)
        return realIp;
    const reqIp = normalizeIp(req.ip);
    if (reqIp)
        return reqIp;
    const remote = normalizeIp((req.socket && req.socket.remoteAddress) || '');
    if (remote)
        return remote;
    return buildFallbackIp(req);
};
const enforceRateLimit = async (params) => {
    const { action, scopeId, ip } = params;
    const now = Date.now();
    const windowStart = Math.floor(now / HELP_RATE_LIMIT_WINDOW_MS) * HELP_RATE_LIMIT_WINDOW_MS;
    const docId = `${action}:${scopeId}:${ip}`;
    const ref = db.collection('rateLimits').doc(docId);
    try {
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) {
                tx.set(ref, {
                    action,
                    scopeId,
                    ip,
                    windowStart,
                    count: 1,
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    expiresAt: new Date(windowStart + HELP_RATE_LIMIT_WINDOW_MS * 2)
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
                    expiresAt: new Date(windowStart + HELP_RATE_LIMIT_WINDOW_MS * 2)
                });
                return;
            }
            const nextCount = (data.count || 0) + 1;
            if (nextCount > HELP_RATE_LIMIT_MAX) {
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
const assertAuthenticated = (uid) => {
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required');
    }
};
const assertTeamAdmin = async (uid, teamId) => {
    const memberDoc = await db.collection('teamMembers').doc(uid).get();
    if (!memberDoc.exists) {
        throw new https_1.HttpsError('permission-denied', 'Not a team member');
    }
    const data = memberDoc.data();
    if (!data?.teamId || data.teamId !== teamId) {
        throw new https_1.HttpsError('permission-denied', 'Not a team member');
    }
    if (data?.status && data.status !== 'active') {
        throw new https_1.HttpsError('permission-denied', 'Team membership inactive');
    }
    const isAdmin = data?.role === 'admin';
    const isOwner = data?.teamOwnerId === uid;
    if (isAdmin || isOwner) {
        return;
    }
    const teamDoc = await db.collection('teams').doc(teamId).get();
    if (teamDoc.exists) {
        const teamData = teamDoc.data();
        if (teamData?.ownerId === uid) {
            return;
        }
    }
    throw new https_1.HttpsError('permission-denied', 'Admin access required');
};
const ensureUniqueSlug = async (teamId, collection, slugLower, excludeId) => {
    const ref = db.collection('teams').doc(teamId).collection(collection);
    const query = ref.where('slugLower', '==', slugLower).limit(1);
    const snap = await query.get();
    if (!snap.empty) {
        const existing = snap.docs[0];
        if (!excludeId || existing.id !== excludeId) {
            throw new https_1.HttpsError('already-exists', 'Slug already exists');
        }
    }
};
const getTeamBySlug = async (teamSlug) => {
    const normalizedSlug = normalizeSlug(teamSlug);
    if (!normalizedSlug)
        return null;
    const snap = await db
        .collection('teams')
        .where('knowledge.helpCenter.teamSlug', '==', normalizedSlug)
        .limit(1)
        .get();
    if (snap.empty)
        return null;
    return snap.docs[0];
};
const teamSlugTakenByAnotherTeam = async (teamSlug, teamId) => {
    const snap = await db
        .collection('teams')
        .where('knowledge.helpCenter.teamSlug', '==', teamSlug)
        .limit(1)
        .get();
    if (snap.empty)
        return false;
    return snap.docs[0].id !== teamId;
};
const createUniqueTeamSlug = async (teamId, preferred) => {
    const base = normalizeSlug(preferred) || normalizeSlug(teamId) || teamId;
    let candidate = base;
    let suffix = 2;
    while (await teamSlugTakenByAnotherTeam(candidate, teamId)) {
        candidate = `${base}-${suffix}`;
        suffix += 1;
        if (suffix > 50) {
            candidate = `${base}-${teamId.slice(0, 6).toLowerCase()}`;
            break;
        }
    }
    return candidate;
};
const ensureTeamHelpSlug = async (teamId) => {
    const teamRef = db.collection('teams').doc(teamId);
    const teamDoc = await teamRef.get();
    if (!teamDoc.exists) {
        throw new https_1.HttpsError('not-found', 'Team not found');
    }
    const teamData = teamDoc.data() || {};
    const settings = (teamData.knowledge?.helpCenter || {});
    const existingRaw = typeof settings.teamSlug === 'string' ? settings.teamSlug : '';
    const existing = normalizeSlug(existingRaw);
    if (existing) {
        if (existing !== existingRaw) {
            await teamRef.set({
                'knowledge.helpCenter.teamSlug': existing,
                'knowledge.helpCenter.updatedAt': firestore_1.FieldValue.serverTimestamp()
            }, { merge: true });
        }
        return existing;
    }
    const preferred = normalizeSlug(teamData.name || teamId) || teamId;
    const uniqueSlug = await createUniqueTeamSlug(teamId, preferred);
    await teamRef.set({
        'knowledge.helpCenter.teamSlug': uniqueSlug,
        'knowledge.helpCenter.updatedAt': firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
    return uniqueSlug;
};
const resolveTeamForRequest = async (req) => {
    const overrideHostRaw = typeof req.query.host === 'string' ? req.query.host : '';
    const overrideHost = normalizeHost(overrideHostRaw);
    const host = overrideHost && isValidHost(overrideHost) ? overrideHost : extractHost(req);
    const requestedTeamSlug = normalizeSlug(typeof req.query.teamSlug === 'string' ? req.query.teamSlug : '');
    let teamId = null;
    let resolvedHost = null;
    const queryTeamId = typeof req.query.teamId === 'string' ? req.query.teamId : null;
    if (queryTeamId) {
        teamId = queryTeamId;
    }
    if (!teamId) {
        if (requestedTeamSlug) {
            const teamDoc = await getTeamBySlug(requestedTeamSlug);
            if (teamDoc) {
                teamId = teamDoc.id;
            }
            else {
                return { teamId: null, teamDoc: null, settings: null, resolvedHost: null };
            }
        }
    }
    if (!teamId && host && !hostLooksIgnorable(host) && !isSharedHelpHost(host)) {
        const domainDoc = await db.collection('help_domains').doc(host).get();
        if (domainDoc.exists && domainDoc.data()?.verified) {
            teamId = domainDoc.data()?.teamId || null;
            resolvedHost = host;
        }
    }
    if (!teamId) {
        return { teamId: null, teamDoc: null, settings: null, resolvedHost: null };
    }
    const teamDoc = await db.collection('teams').doc(teamId).get();
    if (!teamDoc.exists) {
        return { teamId: null, teamDoc: null, settings: null, resolvedHost: null };
    }
    const teamData = teamDoc.data() || {};
    const settings = (teamData.knowledge?.helpCenter || {});
    const teamSlug = normalizeSlug(settings.teamSlug || requestedTeamSlug || teamData.name || teamId) || teamId;
    return {
        teamId,
        teamDoc,
        settings: {
            ...settings,
            teamSlug
        },
        resolvedHost
    };
};
const getVisibilityFilter = (req) => {
    const scope = (typeof req.query.scope === 'string' && req.query.scope === 'widget') ||
        (typeof req.query.widget === 'string' && req.query.widget === '1');
    if (scope) {
        return ['public', 'widget_only'];
    }
    return ['public'];
};
const isHelpEnabled = (settings, req) => {
    const scope = (typeof req.query.scope === 'string' && req.query.scope === 'widget') ||
        (typeof req.query.widget === 'string' && req.query.widget === '1');
    if (!settings)
        return false;
    if (scope && settings.widgetEnabled === false) {
        return false;
    }
    if (!scope && settings.publicEnabled === false) {
        return false;
    }
    return true;
};
const buildPublicHost = (settings, resolvedHost) => {
    if (resolvedHost)
        return resolvedHost;
    if (settings?.customDomainVerified && settings?.customDomain) {
        return normalizeHost(settings.customDomain);
    }
    return null;
};
const sanitizeExcerpt = (value, maxLen = 200) => {
    const plain = (value || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (plain.length <= maxLen)
        return plain;
    return plain.slice(0, maxLen - 1).trim() + '...';
};
const parseLimit = (value, fallback = 6) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed))
        return fallback;
    return Math.min(Math.max(Math.floor(parsed), 1), MAX_LIMIT);
};
const verifyTxtRecord = async (domain, token) => {
    const tokenValue = `adealo-verify=${token}`;
    const targetHosts = [domain, `_adealo-verify.${domain}`];
    for (const host of targetHosts) {
        try {
            const records = await (0, promises_1.resolveTxt)(host);
            const flattened = records.map((entry) => entry.join('')).map((entry) => entry.trim());
            if (flattened.some((entry) => entry === tokenValue || entry === token)) {
                return true;
            }
        }
        catch (error) {
            // Ignore DNS lookup errors for this host
        }
    }
    return false;
};
// ---------------------------
// Domain Verification (Admin)
// ---------------------------
exports.helpCenterDomainCreate = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    assertAuthenticated(request.auth?.uid);
    const teamId = typeof request.data?.teamId === 'string' ? request.data.teamId : '';
    const customDomainRaw = typeof request.data?.customDomain === 'string' ? request.data.customDomain : '';
    const customDomain = normalizeHost(customDomainRaw);
    if (!teamId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId is required');
    }
    if (!customDomain || !isValidHost(customDomain)) {
        throw new https_1.HttpsError('invalid-argument', 'customDomain is invalid');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    const teamRef = db.collection('teams').doc(teamId);
    const teamDoc = await teamRef.get();
    if (!teamDoc.exists) {
        throw new https_1.HttpsError('not-found', 'Team not found');
    }
    const teamData = teamDoc.data() || {};
    const existingSettings = (teamData.knowledge?.helpCenter || {});
    const existingDomain = existingSettings.customDomain ? normalizeHost(existingSettings.customDomain) : null;
    const token = `hc_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    const teamSlug = existingSettings.teamSlug || normalizeSlug(teamData.name || teamId) || teamId;
    const updates = {
        'knowledge.helpCenter.customDomain': customDomain,
        'knowledge.helpCenter.verificationToken': token,
        'knowledge.helpCenter.customDomainVerified': false,
        'knowledge.helpCenter.teamSlug': teamSlug,
        'knowledge.helpCenter.updatedAt': firestore_1.FieldValue.serverTimestamp()
    };
    if (existingSettings.publicEnabled === undefined) {
        updates['knowledge.helpCenter.publicEnabled'] = true;
    }
    if (existingSettings.widgetEnabled === undefined) {
        updates['knowledge.helpCenter.widgetEnabled'] = true;
    }
    const targetDomainRef = db.collection('help_domains').doc(customDomain);
    const targetDomainSnap = await targetDomainRef.get();
    if (targetDomainSnap.exists) {
        const targetData = targetDomainSnap.data() || {};
        const existingTeamId = typeof targetData.teamId === 'string' ? targetData.teamId : '';
        if (existingTeamId && existingTeamId !== teamId) {
            throw new https_1.HttpsError('already-exists', 'This domain is already connected to another help center');
        }
    }
    await teamRef.set(updates, { merge: true });
    if (existingDomain && existingDomain !== customDomain) {
        await db.collection('help_domains').doc(existingDomain).delete().catch(() => null);
    }
    await db
        .collection('help_domains')
        .doc(customDomain)
        .set({
        teamId,
        verified: false,
        createdAt: firestore_1.FieldValue.serverTimestamp(),
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'help_domain.created',
        actorUserId: request.auth?.uid,
        targetId: customDomain,
        diffSummary: `domain=${customDomain}`
    });
    return {
        customDomain,
        verificationToken: token,
        verified: false
    };
});
exports.helpCenterDomainVerify = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    assertAuthenticated(request.auth?.uid);
    const teamId = typeof request.data?.teamId === 'string' ? request.data.teamId : '';
    if (!teamId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId is required');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    const teamRef = db.collection('teams').doc(teamId);
    const teamDoc = await teamRef.get();
    if (!teamDoc.exists) {
        throw new https_1.HttpsError('not-found', 'Team not found');
    }
    const teamData = teamDoc.data() || {};
    const settings = (teamData.knowledge?.helpCenter || {});
    const customDomain = settings.customDomain ? normalizeHost(settings.customDomain) : '';
    const token = settings.verificationToken;
    if (!customDomain || !isValidHost(customDomain)) {
        throw new https_1.HttpsError('failed-precondition', 'No custom domain configured');
    }
    if (!token) {
        throw new https_1.HttpsError('failed-precondition', 'Verification token missing');
    }
    const verified = await verifyTxtRecord(customDomain, token);
    if (!verified) {
        return { verified: false, customDomain };
    }
    await teamRef.set({
        'knowledge.helpCenter.customDomainVerified': true,
        'knowledge.helpCenter.verifiedAt': firestore_1.FieldValue.serverTimestamp(),
        'knowledge.helpCenter.updatedAt': firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
    await db
        .collection('help_domains')
        .doc(customDomain)
        .set({
        teamId,
        verified: true,
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'help_domain.verified',
        actorUserId: request.auth?.uid,
        targetId: customDomain,
        diffSummary: `domain=${customDomain}`
    });
    return {
        verified: true,
        customDomain
    };
});
// ---------------------------
// Admin Write APIs
// ---------------------------
exports.helpCenterArticleCreateHttp = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    assertAuthenticated(request.auth?.uid);
    const teamId = typeof request.data?.teamId === 'string' ? request.data.teamId : '';
    const article = request.data?.article;
    if (!teamId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId is required');
    }
    if (!article || typeof article.title !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'article.title is required');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    await ensureTeamHelpSlug(teamId);
    const title = article.title.trim();
    const slug = normalizeSlug(article.slug || title);
    if (!slug) {
        throw new https_1.HttpsError('invalid-argument', 'Unable to generate slug');
    }
    await ensureUniqueSlug(teamId, 'help_articles', slug);
    const now = firestore_1.FieldValue.serverTimestamp();
    const status = normalizeArticleStatus(article.status, 'published');
    const visibility = normalizeVisibility(article.visibility);
    const body = article.body || '';
    const data = {
        title,
        slug,
        slugLower: slug,
        titleLower: title.toLowerCase(),
        excerpt: article.excerpt || sanitizeExcerpt(body),
        body,
        status,
        visibility,
        categoryIds: Array.isArray(article.categoryIds) ? article.categoryIds : [],
        tags: Array.isArray(article.tags) ? article.tags : [],
        language: article.language || 'en',
        aiAllowed: article.aiAllowed !== false,
        authorUserId: request.auth.uid,
        createdAt: now,
        updatedAt: now
    };
    if (status === 'published') {
        data.publishedAt = now;
    }
    const docRef = await db.collection('teams').doc(teamId).collection('help_articles').add(data);
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'help_article.created',
        actorUserId: request.auth?.uid,
        targetId: docRef.id,
        diffSummary: `title=${title}`
    });
    return { articleId: docRef.id };
});
exports.helpCenterArticleUpdateHttp = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    assertAuthenticated(request.auth?.uid);
    const teamId = typeof request.data?.teamId === 'string' ? request.data.teamId : '';
    const articleId = typeof request.data?.articleId === 'string' ? request.data.articleId : '';
    const updates = request.data?.updates;
    if (!teamId || !articleId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId and articleId are required');
    }
    if (!updates || typeof updates !== 'object') {
        throw new https_1.HttpsError('invalid-argument', 'updates object is required');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    await ensureTeamHelpSlug(teamId);
    const ref = db.collection('teams').doc(teamId).collection('help_articles').doc(articleId);
    const snap = await ref.get();
    if (!snap.exists) {
        throw new https_1.HttpsError('not-found', 'Article not found');
    }
    const payload = {
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    };
    if (typeof updates.title === 'string') {
        payload.title = updates.title.trim();
        payload.titleLower = payload.title.toLowerCase();
    }
    if (typeof updates.slug === 'string' || typeof updates.title === 'string') {
        const slugBase = typeof updates.slug === 'string' ? updates.slug : payload.title || snap.data()?.title || '';
        const slug = normalizeSlug(slugBase);
        if (!slug) {
            throw new https_1.HttpsError('invalid-argument', 'Unable to generate slug');
        }
        await ensureUniqueSlug(teamId, 'help_articles', slug, articleId);
        payload.slug = slug;
        payload.slugLower = slug;
    }
    if (typeof updates.body === 'string') {
        payload.body = updates.body;
        if (!updates.excerpt) {
            payload.excerpt = sanitizeExcerpt(updates.body);
        }
    }
    if (typeof updates.excerpt === 'string') {
        payload.excerpt = updates.excerpt;
    }
    if (typeof updates.status === 'string') {
        const status = normalizeArticleStatus(updates.status, snap.data()?.status === 'draft' ? 'draft' : 'published');
        payload.status = status;
        if (status === 'published' && !snap.data()?.publishedAt) {
            payload.publishedAt = firestore_1.FieldValue.serverTimestamp();
        }
    }
    if (typeof updates.visibility === 'string') {
        payload.visibility = normalizeVisibility(updates.visibility);
    }
    if (Array.isArray(updates.categoryIds)) {
        payload.categoryIds = updates.categoryIds;
    }
    if (Array.isArray(updates.tags)) {
        payload.tags = updates.tags;
    }
    if (typeof updates.language === 'string') {
        payload.language = updates.language;
    }
    if (typeof updates.aiAllowed === 'boolean') {
        payload.aiAllowed = updates.aiAllowed;
    }
    await ref.set(payload, { merge: true });
    const changedKeys = Object.keys(payload).filter((key) => key !== 'updatedAt');
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'help_article.updated',
        actorUserId: request.auth?.uid,
        targetId: articleId,
        diffSummary: changedKeys.length ? `fields=${changedKeys.join(',')}` : 'updated'
    });
    return { updated: true };
});
exports.helpCenterCategoryCreateHttp = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    assertAuthenticated(request.auth?.uid);
    const teamId = typeof request.data?.teamId === 'string' ? request.data.teamId : '';
    const category = request.data?.category;
    if (!teamId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId is required');
    }
    if (!category || typeof category.name !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'category.name is required');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    await ensureTeamHelpSlug(teamId);
    const name = category.name.trim();
    const slug = normalizeSlug(category.slug || name);
    if (!slug) {
        throw new https_1.HttpsError('invalid-argument', 'Unable to generate slug');
    }
    await ensureUniqueSlug(teamId, 'help_categories', slug);
    const now = firestore_1.FieldValue.serverTimestamp();
    const data = {
        name,
        slug,
        slugLower: slug,
        order: Number.isFinite(Number(category.order)) ? Number(category.order) : 0,
        visibility: normalizeVisibility(category.visibility),
        createdAt: now,
        updatedAt: now
    };
    const docRef = await db.collection('teams').doc(teamId).collection('help_categories').add(data);
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'help_category.created',
        actorUserId: request.auth?.uid,
        targetId: docRef.id,
        diffSummary: `name=${name}`
    });
    return { categoryId: docRef.id };
});
exports.helpCenterCategoryUpdateHttp = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    assertAuthenticated(request.auth?.uid);
    const teamId = typeof request.data?.teamId === 'string' ? request.data.teamId : '';
    const categoryId = typeof request.data?.categoryId === 'string' ? request.data.categoryId : '';
    const updates = request.data?.updates;
    if (!teamId || !categoryId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId and categoryId are required');
    }
    if (!updates || typeof updates !== 'object') {
        throw new https_1.HttpsError('invalid-argument', 'updates object is required');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    await ensureTeamHelpSlug(teamId);
    const ref = db.collection('teams').doc(teamId).collection('help_categories').doc(categoryId);
    const snap = await ref.get();
    if (!snap.exists) {
        throw new https_1.HttpsError('not-found', 'Category not found');
    }
    const payload = {
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    };
    if (typeof updates.name === 'string') {
        payload.name = updates.name.trim();
    }
    if (typeof updates.slug === 'string' || typeof updates.name === 'string') {
        const slugBase = typeof updates.slug === 'string' ? updates.slug : payload.name || snap.data()?.name || '';
        const slug = normalizeSlug(slugBase);
        if (!slug) {
            throw new https_1.HttpsError('invalid-argument', 'Unable to generate slug');
        }
        await ensureUniqueSlug(teamId, 'help_categories', slug, categoryId);
        payload.slug = slug;
        payload.slugLower = slug;
    }
    if (typeof updates.visibility === 'string') {
        payload.visibility = normalizeVisibility(updates.visibility);
    }
    if (updates.order !== undefined) {
        payload.order = Number.isFinite(Number(updates.order)) ? Number(updates.order) : 0;
    }
    await ref.set(payload, { merge: true });
    const changedKeys = Object.keys(payload).filter((key) => key !== 'updatedAt');
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'help_category.updated',
        actorUserId: request.auth?.uid,
        targetId: categoryId,
        diffSummary: changedKeys.length ? `fields=${changedKeys.join(',')}` : 'updated'
    });
    return { updated: true };
});
// ---------------------------
// Public Read APIs
// ---------------------------
exports.helpCenterTopHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    try {
        const { teamId, teamDoc, settings, resolvedHost } = await resolveTeamForRequest(req);
        if (!teamId || !teamDoc) {
            res.status(404).json({ error: 'Team not found' });
            return;
        }
        if (!isHelpEnabled(settings, req)) {
            res.status(404).json({ error: 'Help center disabled' });
            return;
        }
        const visibilityFilter = getVisibilityFilter(req);
        const limit = parseLimit(req.query.limit, 5);
        const publicHost = buildPublicHost(settings, resolvedHost);
        const teamSlug = settings?.teamSlug || null;
        let query = db
            .collection('teams')
            .doc(teamId)
            .collection('help_articles')
            .where('status', '==', 'published')
            .orderBy('updatedAt', 'desc')
            .limit(limit);
        if (visibilityFilter.length === 1) {
            query = query.where('visibility', '==', visibilityFilter[0]);
        }
        else {
            query = query.where('visibility', 'in', visibilityFilter);
        }
        const snap = await query.get();
        const articles = snap.docs.map((doc) => {
            const data = doc.data();
            return {
                id: doc.id,
                title: data.title,
                slug: data.slug,
                excerpt: data.excerpt || sanitizeExcerpt(data.body || ''),
                updatedAt: data.updatedAt || data.publishedAt || null,
                categoryIds: data.categoryIds || [],
                url: buildArticleUrl(publicHost, teamSlug, data.slug)
            };
        });
        res.json({ articles });
    }
    catch (error) {
        logger.error('helpCenterTopHttp failed', error);
        res.status(500).json({ error: 'Internal error' });
    }
});
exports.helpCenterSearchHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    try {
        const { teamId, teamDoc, settings, resolvedHost } = await resolveTeamForRequest(req);
        if (!teamId || !teamDoc) {
            res.status(404).json({ error: 'Team not found' });
            return;
        }
        if (!isHelpEnabled(settings, req)) {
            res.status(404).json({ error: 'Help center disabled' });
            return;
        }
        const rateOk = await enforceRateLimit({
            action: 'help_search',
            scopeId: teamId,
            ip: getRequestIp(req)
        });
        if (!rateOk) {
            res.status(429).json({ error: 'Rate limit exceeded' });
            return;
        }
        const q = normalizeQuery(typeof req.query.q === 'string' ? req.query.q : '');
        const visibilityFilter = getVisibilityFilter(req);
        const limit = parseLimit(req.query.limit, 6);
        const publicHost = buildPublicHost(settings, resolvedHost);
        const teamSlug = settings?.teamSlug || null;
        if (!q) {
            res.json({ articles: [] });
            return;
        }
        let query = db
            .collection('teams')
            .doc(teamId)
            .collection('help_articles')
            .where('status', '==', 'published');
        if (visibilityFilter.length === 1) {
            query = query.where('visibility', '==', visibilityFilter[0]);
        }
        else {
            query = query.where('visibility', 'in', visibilityFilter);
        }
        query = query
            .orderBy('titleLower')
            .startAt(q)
            .endAt(q + '\uf8ff')
            .limit(limit);
        const snap = await query.get();
        const articles = snap.docs.map((doc) => {
            const data = doc.data();
            return {
                id: doc.id,
                title: data.title,
                slug: data.slug,
                excerpt: data.excerpt || sanitizeExcerpt(data.body || ''),
                updatedAt: data.updatedAt || data.publishedAt || null,
                categoryIds: data.categoryIds || [],
                url: buildArticleUrl(publicHost, teamSlug, data.slug)
            };
        });
        res.json({ articles });
    }
    catch (error) {
        logger.error('helpCenterSearchHttp failed', error);
        res.status(500).json({ error: 'Internal error' });
    }
});
exports.helpCenterArticleHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    try {
        const slug = normalizeSlug(typeof req.query.slug === 'string' ? req.query.slug : '');
        if (!slug) {
            res.status(400).json({ error: 'slug is required' });
            return;
        }
        const { teamId, teamDoc, settings, resolvedHost } = await resolveTeamForRequest(req);
        if (!teamId || !teamDoc) {
            res.status(404).json({ error: 'Team not found' });
            return;
        }
        if (!isHelpEnabled(settings, req)) {
            res.status(404).json({ error: 'Help center disabled' });
            return;
        }
        const visibilityFilter = getVisibilityFilter(req);
        const publicHost = buildPublicHost(settings, resolvedHost);
        const teamSlug = settings?.teamSlug || null;
        const acceptHeader = (req.headers.accept || '').toString();
        const wantsHtml = acceptHeader.includes('text/html');
        const isWidgetScope = visibilityFilter.length > 1;
        const pathSegments = (req.path || '').split('/').filter(Boolean);
        const pathHasCanonicalSlug = pathSegments.length >= 2 &&
            pathSegments[0] === 'articles' &&
            normalizeSlug(pathSegments[1]) === slug;
        if (wantsHtml && !isWidgetScope && !pathHasCanonicalSlug) {
            const canonicalUrl = buildArticleUrl(publicHost, teamSlug, slug);
            res.setHeader('Location', canonicalUrl);
            res.status(301).send('');
            return;
        }
        let query = db
            .collection('teams')
            .doc(teamId)
            .collection('help_articles')
            .where('slugLower', '==', slug)
            .where('status', '==', 'published')
            .limit(1);
        if (visibilityFilter.length === 1) {
            query = query.where('visibility', '==', visibilityFilter[0]);
        }
        else {
            query = query.where('visibility', 'in', visibilityFilter);
        }
        const snap = await query.get();
        if (snap.empty) {
            res.status(404).json({ error: 'Article not found' });
            return;
        }
        const doc = snap.docs[0];
        const data = doc.data();
        res.json({
            id: doc.id,
            title: data.title,
            slug: data.slug,
            body: data.body || '',
            updatedAt: data.updatedAt || data.publishedAt || null,
            categoryIds: data.categoryIds || [],
            url: buildArticleUrl(publicHost, teamSlug, data.slug)
        });
    }
    catch (error) {
        logger.error('helpCenterArticleHttp failed', error);
        res.status(500).json({ error: 'Internal error' });
    }
});
exports.helpCenterCategoriesHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    try {
        const { teamId, teamDoc, settings } = await resolveTeamForRequest(req);
        if (!teamId || !teamDoc) {
            res.status(404).json({ error: 'Team not found' });
            return;
        }
        if (!isHelpEnabled(settings, req)) {
            res.status(404).json({ error: 'Help center disabled' });
            return;
        }
        const visibilityFilter = getVisibilityFilter(req);
        let query = db
            .collection('teams')
            .doc(teamId)
            .collection('help_categories')
            .orderBy('order', 'asc')
            .orderBy('name', 'asc');
        if (visibilityFilter.length === 1) {
            query = query.where('visibility', '==', visibilityFilter[0]);
        }
        else {
            query = query.where('visibility', 'in', visibilityFilter);
        }
        const snap = await query.get();
        const categories = snap.docs.map((doc) => {
            const data = doc.data();
            return {
                id: doc.id,
                name: data.name,
                slug: data.slug,
                order: data.order ?? 0,
                visibility: data.visibility || 'public'
            };
        });
        res.json({ categories });
    }
    catch (error) {
        logger.error('helpCenterCategoriesHttp failed', error);
        res.status(500).json({ error: 'Internal error' });
    }
});
exports.helpCenterCategoryArticlesHttp = (0, https_1.onRequest)(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    try {
        const categorySlug = normalizeSlug(typeof req.query.slug === 'string' ? req.query.slug : '');
        if (!categorySlug) {
            res.status(400).json({ error: 'slug is required' });
            return;
        }
        const { teamId, teamDoc, settings, resolvedHost } = await resolveTeamForRequest(req);
        if (!teamId || !teamDoc) {
            res.status(404).json({ error: 'Team not found' });
            return;
        }
        if (!isHelpEnabled(settings, req)) {
            res.status(404).json({ error: 'Help center disabled' });
            return;
        }
        const visibilityFilter = getVisibilityFilter(req);
        const publicHost = buildPublicHost(settings, resolvedHost);
        const teamSlug = settings?.teamSlug || null;
        let categoryQuery = db
            .collection('teams')
            .doc(teamId)
            .collection('help_categories')
            .where('slugLower', '==', categorySlug)
            .limit(1);
        if (visibilityFilter.length === 1) {
            categoryQuery = categoryQuery.where('visibility', '==', visibilityFilter[0]);
        }
        else {
            categoryQuery = categoryQuery.where('visibility', 'in', visibilityFilter);
        }
        const categorySnap = await categoryQuery.get();
        if (categorySnap.empty) {
            res.status(404).json({ error: 'Category not found' });
            return;
        }
        const categoryDoc = categorySnap.docs[0];
        const categoryData = categoryDoc.data();
        let articlesQuery = db
            .collection('teams')
            .doc(teamId)
            .collection('help_articles')
            .where('status', '==', 'published')
            .where('categoryIds', 'array-contains', categoryDoc.id)
            .orderBy('updatedAt', 'desc');
        if (visibilityFilter.length === 1) {
            articlesQuery = articlesQuery.where('visibility', '==', visibilityFilter[0]);
        }
        else {
            articlesQuery = articlesQuery.where('visibility', 'in', visibilityFilter);
        }
        const articleSnap = await articlesQuery.get();
        const articles = articleSnap.docs.map((doc) => {
            const data = doc.data();
            return {
                id: doc.id,
                title: data.title,
                slug: data.slug,
                excerpt: data.excerpt || sanitizeExcerpt(data.body || ''),
                updatedAt: data.updatedAt || data.publishedAt || null,
                categoryIds: data.categoryIds || [],
                url: buildArticleUrl(publicHost, teamSlug, data.slug)
            };
        });
        res.json({
            category: {
                id: categoryDoc.id,
                name: categoryData.name,
                slug: categoryData.slug,
                order: categoryData.order ?? 0,
                visibility: categoryData.visibility || 'public'
            },
            articles
        });
    }
    catch (error) {
        logger.error('helpCenterCategoryArticlesHttp failed', error);
        res.status(500).json({ error: 'Internal error' });
    }
});
// ---------------------------
// Public Router (/help/*)
// ---------------------------
exports.help = (0, https_1.onRequest)(async (req, res) => {
    const path = (req.path || '').replace(/^\/+/, '');
    const [route, slug] = path.split('/');
    if (!route || route === '') {
        return exports.helpCenterTopHttp(req, res);
    }
    if (route === 'top')
        return exports.helpCenterTopHttp(req, res);
    if (route === 'search')
        return exports.helpCenterSearchHttp(req, res);
    if (route === 'article' || route === 'articles') {
        if (slug && !req.query.slug) {
            req.query.slug = slug;
        }
        return exports.helpCenterArticleHttp(req, res);
    }
    if (route === 'categories') {
        if (slug && !req.query.slug) {
            req.query.slug = slug;
            return exports.helpCenterCategoryArticlesHttp(req, res);
        }
        return exports.helpCenterCategoriesHttp(req, res);
    }
    if (route === 'category') {
        if (slug && !req.query.slug) {
            req.query.slug = slug;
        }
        return exports.helpCenterCategoryArticlesHttp(req, res);
    }
    setCors(res);
    res.status(404).json({ error: 'Not found' });
});
//# sourceMappingURL=help-center.js.map