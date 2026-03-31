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
exports.verifyEmailDeliverability = void 0;
const promises_1 = require("dns/promises");
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
try {
    admin.initializeApp();
}
catch (error) {
    // already initialized
}
const db = admin.firestore();
const EMAIL_SETTINGS_DOC_ID = 'default';
const normalizeDomain = (value) => {
    const trimmed = (value || '').trim().toLowerCase();
    if (!trimmed)
        return '';
    const withoutProtocol = trimmed.replace(/^https?:\/\//, '');
    const withoutPath = withoutProtocol.split('/')[0] || '';
    const withoutAt = withoutPath.startsWith('@') ? withoutPath.slice(1) : withoutPath;
    return withoutAt.replace(/\.$/, '');
};
const normalizeSelector = (value) => {
    const cleaned = (value || '').trim().toLowerCase();
    return cleaned.replace(/\._domainkey.*/, '').replace(/[^a-z0-9_-]/g, '');
};
const domainFromEmail = (value) => {
    const trimmed = (value || '').trim().toLowerCase();
    const atIndex = trimmed.lastIndexOf('@');
    if (atIndex === -1)
        return '';
    return normalizeDomain(trimmed.slice(atIndex + 1));
};
const unique = (values) => Array.from(new Set(values.filter(Boolean)));
const flattenTxt = (records) => records
    .map((parts) => parts.join('').trim())
    .filter(Boolean);
const safeResolveTxt = async (host) => {
    try {
        const records = await (0, promises_1.resolveTxt)(host);
        return flattenTxt(records);
    }
    catch (error) {
        if (error?.code === 'ENODATA' || error?.code === 'ENOTFOUND' || error?.code === 'SERVFAIL') {
            return [];
        }
        console.warn('TXT lookup failed', { host, error: error?.message || error });
        return [];
    }
};
const safeResolveCname = async (host) => {
    try {
        return await (0, promises_1.resolveCname)(host);
    }
    catch (error) {
        if (error?.code === 'ENODATA' || error?.code === 'ENOTFOUND' || error?.code === 'SERVFAIL') {
            return [];
        }
        console.warn('CNAME lookup failed', { host, error: error?.message || error });
        return [];
    }
};
const includesToken = (records, token) => {
    const needle = token.toLowerCase();
    return records.some((record) => record.toLowerCase().includes(needle));
};
const assertTeamAdmin = async (uid, teamId) => {
    const memberDoc = await db.collection('teamMembers').doc(uid).get();
    if (!memberDoc.exists) {
        throw new https_1.HttpsError('permission-denied', 'Not a team member');
    }
    const memberData = memberDoc.data() || {};
    if (memberData.teamId !== teamId) {
        throw new https_1.HttpsError('permission-denied', 'Not a team member');
    }
    if (memberData.status && memberData.status !== 'active') {
        throw new https_1.HttpsError('permission-denied', 'Team membership inactive');
    }
    if (memberData.role === 'admin' || memberData.teamOwnerId === uid)
        return;
    const teamDoc = await db.collection('teams').doc(teamId).get();
    if (teamDoc.exists && teamDoc.data()?.ownerId === uid)
        return;
    throw new https_1.HttpsError('permission-denied', 'Admin access required');
};
const resolveSenderDomain = (settings, requestedDomain) => {
    const fromRequest = normalizeDomain(requestedDomain || '');
    if (fromRequest)
        return fromRequest;
    const defaultAlias = typeof settings.defaultAlias === 'string' ? settings.defaultAlias : '';
    const aliases = Array.isArray(settings.allowedAliases)
        ? settings.allowedAliases.map((value) => String(value || ''))
        : [];
    return domainFromEmail(defaultAlias) || domainFromEmail(aliases[0] || '');
};
async function checkDkim(domain, selectors) {
    const hosts = [];
    const allRecords = [];
    for (const selector of selectors) {
        const host = `${selector}._domainkey.${domain}`;
        hosts.push(host);
        const [txtRecords, cnameRecords] = await Promise.all([
            safeResolveTxt(host),
            safeResolveCname(host)
        ]);
        const found = [
            ...txtRecords.filter((record) => /v=dkim1|k=rsa|k=ed25519|p=/i.test(record)),
            ...cnameRecords
        ];
        allRecords.push(...found);
        if (found.length > 0) {
            return {
                status: 'ok',
                selector,
                hosts,
                records: unique(allRecords)
            };
        }
    }
    return {
        status: 'missing',
        selector: null,
        hosts,
        records: unique(allRecords)
    };
}
exports.verifyEmailDeliverability = (0, https_1.onCall)({ enforceAppCheck: true }, async (request) => {
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required');
    }
    const { teamId, domain, dkimSelector } = (request.data || {});
    if (!teamId) {
        throw new https_1.HttpsError('invalid-argument', 'teamId is required');
    }
    await assertTeamAdmin(request.auth.uid, teamId);
    const settingsRef = db
        .collection('teams')
        .doc(teamId)
        .collection('emailSettings')
        .doc(EMAIL_SETTINGS_DOC_ID);
    const teamRef = db.collection('teams').doc(teamId);
    const [settingsSnap, teamSnap, mailboxesSnap] = await Promise.all([
        settingsRef.get(),
        teamRef.get(),
        db.collection('mailboxes').where('teamId', '==', teamId).get()
    ]);
    const settings = (settingsSnap.data() || {});
    const senderDomain = resolveSenderDomain(settings, domain || '');
    if (!senderDomain) {
        throw new https_1.HttpsError('failed-precondition', 'No sender domain found. Add a default alias like support@yourdomain.com first.');
    }
    const requestedSelector = normalizeSelector(dkimSelector || '');
    const selectorCandidates = unique([requestedSelector, 'resend', 'default', 'selector1', 'selector2']);
    const spfHost = senderDomain;
    const dmarcHost = `_dmarc.${senderDomain}`;
    const [spfRecords, dmarcRecords, dkimResult] = await Promise.all([
        safeResolveTxt(spfHost),
        safeResolveTxt(dmarcHost),
        checkDkim(senderDomain, selectorCandidates)
    ]);
    const teamData = (teamSnap.data() || {});
    const defaultMailboxId = typeof teamData.defaultMailboxId === 'string' && teamData.defaultMailboxId.trim()
        ? teamData.defaultMailboxId.trim()
        : null;
    const mailboxDocs = mailboxesSnap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() || {})
    }));
    const preferredMailbox = mailboxDocs.find((mailbox) => defaultMailboxId && mailbox.id === defaultMailboxId) ||
        mailboxDocs[0] ||
        null;
    const sendAsReadyMailboxCount = mailboxDocs.filter((mailbox) => mailbox?.requiredCapabilities?.sendAs === true).length;
    const status = {
        spf: includesToken(spfRecords, 'v=spf1') ? 'ok' : 'missing',
        dkim: dkimResult.status,
        dmarc: includesToken(dmarcRecords, 'v=dmarc1') ? 'ok' : 'missing',
        lastCheckedAt: Date.now(),
        domain: senderDomain,
        dkimSelector: dkimResult.selector || (requestedSelector || null),
        checks: {
            spfHost,
            dmarcHost,
            dkimHosts: dkimResult.hosts,
            spfRecords: unique(spfRecords).slice(0, 10),
            dmarcRecords: unique(dmarcRecords).slice(0, 10),
            dkimRecords: unique(dkimResult.records).slice(0, 10)
        },
        providerChecks: {
            microsoftMailboxConnected: mailboxDocs.length > 0,
            microsoftSendAs: sendAsReadyMailboxCount > 0,
            defaultMailboxId: preferredMailbox?.id || null,
            mailboxStatus: preferredMailbox?.status || null,
            mailboxAddress: preferredMailbox?.mailboxAddress || null,
            connectedMailboxCount: mailboxDocs.length,
            sendAsReadyMailboxCount
        }
    };
    await settingsRef.set({
        deliverabilityStatus: status,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedBy: request.auth.uid
    }, { merge: true });
    return {
        success: true,
        status
    };
});
//# sourceMappingURL=deliverability.js.map