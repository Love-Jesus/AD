import { resolveCname, resolveTxt } from 'dns/promises';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';

type DeliverabilityState = 'unknown' | 'ok' | 'missing';

type DeliverabilityStatus = {
  spf: DeliverabilityState;
  dkim: DeliverabilityState;
  dmarc: DeliverabilityState;
  lastCheckedAt: number;
  domain: string;
  dkimSelector: string | null;
  checks: {
    spfHost: string;
    dmarcHost: string;
    dkimHosts: string[];
    spfRecords: string[];
    dmarcRecords: string[];
    dkimRecords: string[];
  };
  providerChecks: {
    microsoftMailboxConnected: boolean;
    microsoftSendAs: boolean;
    defaultMailboxId: string | null;
    mailboxStatus: string | null;
    mailboxAddress: string | null;
    connectedMailboxCount: number;
    sendAsReadyMailboxCount: number;
  };
};

try {
  admin.initializeApp();
} catch (error) {
  // already initialized
}

const db = admin.firestore();
const EMAIL_SETTINGS_DOC_ID = 'default';

const normalizeDomain = (value: string): string => {
  const trimmed = (value || '').trim().toLowerCase();
  if (!trimmed) return '';

  const withoutProtocol = trimmed.replace(/^https?:\/\//, '');
  const withoutPath = withoutProtocol.split('/')[0] || '';
  const withoutAt = withoutPath.startsWith('@') ? withoutPath.slice(1) : withoutPath;
  return withoutAt.replace(/\.$/, '');
};

const normalizeSelector = (value: string): string => {
  const cleaned = (value || '').trim().toLowerCase();
  return cleaned.replace(/\._domainkey.*/, '').replace(/[^a-z0-9_-]/g, '');
};

const domainFromEmail = (value: string): string => {
  const trimmed = (value || '').trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex === -1) return '';
  return normalizeDomain(trimmed.slice(atIndex + 1));
};

const unique = (values: string[]): string[] => Array.from(new Set(values.filter(Boolean)));

const flattenTxt = (records: string[][]): string[] =>
  records
    .map((parts) => parts.join('').trim())
    .filter(Boolean);

const safeResolveTxt = async (host: string): Promise<string[]> => {
  try {
    const records = await resolveTxt(host);
    return flattenTxt(records);
  } catch (error: any) {
    if (error?.code === 'ENODATA' || error?.code === 'ENOTFOUND' || error?.code === 'SERVFAIL') {
      return [];
    }
    console.warn('TXT lookup failed', { host, error: error?.message || error });
    return [];
  }
};

const safeResolveCname = async (host: string): Promise<string[]> => {
  try {
    return await resolveCname(host);
  } catch (error: any) {
    if (error?.code === 'ENODATA' || error?.code === 'ENOTFOUND' || error?.code === 'SERVFAIL') {
      return [];
    }
    console.warn('CNAME lookup failed', { host, error: error?.message || error });
    return [];
  }
};

const includesToken = (records: string[], token: string): boolean => {
  const needle = token.toLowerCase();
  return records.some((record) => record.toLowerCase().includes(needle));
};

const assertTeamAdmin = async (uid: string, teamId: string): Promise<void> => {
  const memberDoc = await db.collection('teamMembers').doc(uid).get();
  if (!memberDoc.exists) {
    throw new HttpsError('permission-denied', 'Not a team member');
  }

  const memberData = memberDoc.data() || {};
  if (memberData.teamId !== teamId) {
    throw new HttpsError('permission-denied', 'Not a team member');
  }
  if (memberData.status && memberData.status !== 'active') {
    throw new HttpsError('permission-denied', 'Team membership inactive');
  }

  if (memberData.role === 'admin' || memberData.teamOwnerId === uid) return;

  const teamDoc = await db.collection('teams').doc(teamId).get();
  if (teamDoc.exists && teamDoc.data()?.ownerId === uid) return;

  throw new HttpsError('permission-denied', 'Admin access required');
};

const resolveSenderDomain = (settings: Record<string, unknown>, requestedDomain: string): string => {
  const fromRequest = normalizeDomain(requestedDomain || '');
  if (fromRequest) return fromRequest;

  const defaultAlias = typeof settings.defaultAlias === 'string' ? settings.defaultAlias : '';
  const aliases = Array.isArray(settings.allowedAliases)
    ? settings.allowedAliases.map((value) => String(value || ''))
    : [];

  return domainFromEmail(defaultAlias) || domainFromEmail(aliases[0] || '');
};

async function checkDkim(
  domain: string,
  selectors: string[]
): Promise<{ status: DeliverabilityState; selector: string | null; hosts: string[]; records: string[] }> {
  const hosts: string[] = [];
  const allRecords: string[] = [];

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

export const verifyEmailDeliverability = onCall({ enforceAppCheck: true }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required');
  }

  const { teamId, domain, dkimSelector } = (request.data || {}) as {
    teamId?: string;
    domain?: string;
    dkimSelector?: string;
  };
  if (!teamId) {
    throw new HttpsError('invalid-argument', 'teamId is required');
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
  const settings = (settingsSnap.data() || {}) as Record<string, unknown>;

  const senderDomain = resolveSenderDomain(settings, domain || '');
  if (!senderDomain) {
    throw new HttpsError(
      'failed-precondition',
      'No sender domain found. Add a default alias like support@yourdomain.com first.'
    );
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

  const teamData = (teamSnap.data() || {}) as Record<string, unknown>;
  const defaultMailboxId =
    typeof teamData.defaultMailboxId === 'string' && teamData.defaultMailboxId.trim()
      ? teamData.defaultMailboxId.trim()
      : null;
  const mailboxDocs = mailboxesSnap.docs.map((docSnap) => ({
    id: docSnap.id,
    ...(docSnap.data() || {})
  })) as Array<{
    id: string;
    mailboxAddress?: string;
    status?: string;
    requiredCapabilities?: { sendAs?: boolean };
  }>;
  const preferredMailbox =
    mailboxDocs.find((mailbox) => defaultMailboxId && mailbox.id === defaultMailboxId) ||
    mailboxDocs[0] ||
    null;
  const sendAsReadyMailboxCount = mailboxDocs.filter(
    (mailbox) => mailbox?.requiredCapabilities?.sendAs === true
  ).length;

  const status: DeliverabilityStatus = {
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

  await settingsRef.set(
    {
      deliverabilityStatus: status,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedBy: request.auth.uid
    },
    { merge: true }
  );

  return {
    success: true,
    status
  };
});
