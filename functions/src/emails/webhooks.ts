import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as admin from 'firebase-admin';
import { Resend, type WebhookEventPayload } from 'resend';
import { writeOpsEvent } from '../ops-events';
import { markRecipientSuppressed, normalizeEmailAddress } from './suppressions';

try {
  admin.initializeApp();
} catch (error) {
  // already initialized
}

const db = admin.firestore();
export const resendWebhookSecret = defineSecret('RESEND_WEBHOOK_SECRET');

const SUPPRESSION_EVENT_TYPES = new Set(['email.bounced', 'email.complained', 'email.suppressed']);
const INCIDENT_EVENT_TYPES = new Set(['email.bounced', 'email.complained', 'email.failed', 'email.suppressed']);

const sanitizeDocId = (value: string): string => value.replace(/[\/\\]/g, '_');

const normalizeOptional = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

const getTag = (tags: unknown, key: string): string | null => {
  if (!tags || typeof tags !== 'object') return null;
  const value = (tags as Record<string, unknown>)[key];
  return normalizeOptional(value);
};

async function resolveRecipientIdentity(email: string): Promise<{ userId: string | null; teamId: string | null }> {
  if (!email) return { userId: null, teamId: null };

  try {
    const userSnap = await db.collection('users').where('email', '==', email).limit(1).get();
    if (userSnap.empty) return { userId: null, teamId: null };

    const userId = userSnap.docs[0].id;
    const [memberDoc, userDoc] = await Promise.all([
      db.collection('teamMembers').doc(userId).get(),
      db.collection('users').doc(userId).get()
    ]);

    const memberData = memberDoc.data() || {};
    const userData = userDoc.data() || {};
    const teamId =
      (typeof memberData.teamId === 'string' && memberData.teamId) ||
      (typeof userData.teamId === 'string' && userData.teamId) ||
      null;

    return { userId, teamId };
  } catch (error) {
    console.error('Failed to resolve recipient identity', { email, error });
    return { userId: null, teamId: null };
  }
}

export const resendWebhookHttp = onRequest(
  {
    region: 'us-central1',
    secrets: [resendWebhookSecret]
  },
  async (req, res) => {
    if (req.method === 'OPTIONS') {
      return res.status(204).send('');
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }

    const webhookSecret = resendWebhookSecret.value();
    if (!webhookSecret) {
      console.error('Missing RESEND_WEBHOOK_SECRET');
      return res.status(500).json({ error: 'Webhook secret not configured' });
    }

    const svixId = normalizeOptional(req.get('svix-id'));
    const svixTimestamp = normalizeOptional(req.get('svix-timestamp'));
    const svixSignature = normalizeOptional(req.get('svix-signature'));
    if (!svixId || !svixTimestamp || !svixSignature) {
      return res.status(400).json({ error: 'Missing webhook signature headers' });
    }

    const rawPayload =
      (req.rawBody instanceof Buffer ? req.rawBody.toString('utf8') : '') ||
      JSON.stringify(req.body || {});

    let event: WebhookEventPayload;
    try {
      event = new Resend().webhooks.verify({
        payload: rawPayload,
        headers: {
          id: svixId,
          timestamp: svixTimestamp,
          signature: svixSignature
        },
        webhookSecret
      });
    } catch (error) {
      console.error('Invalid Resend webhook signature', error);
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    const dedupeDocId = sanitizeDocId(svixId);
    const existing = await db.collection('emailWebhookEvents').doc(dedupeDocId).get();
    if (existing.exists) {
      return res.status(200).json({ ok: true, deduped: true });
    }

    const eventAny = event as any;
    const eventType = normalizeOptional(eventAny?.type) || 'unknown';
    const eventData = (eventAny?.data || {}) as Record<string, unknown>;
    const tags = (eventData.tags || {}) as Record<string, string>;
    const recipientList = Array.isArray(eventData.to)
      ? (eventData.to as unknown[]).map((value) => normalizeEmailAddress(String(value || ''))).filter(Boolean)
      : [];
    const primaryRecipient = recipientList[0] || null;
    const emailId = normalizeOptional(eventData.email_id);

    const taggedTeamId = getTag(tags, 'team_id');
    const taggedUserId = getTag(tags, 'user_id');
    const resolvedIdentity = await resolveRecipientIdentity(primaryRecipient || '');
    const userId = taggedUserId || resolvedIdentity.userId;
    const teamId = taggedTeamId || resolvedIdentity.teamId;

    const storedPayload = {
      svixId,
      eventType,
      eventCreatedAt: normalizeOptional(eventAny?.created_at),
      emailId,
      subject: normalizeOptional(eventData.subject),
      recipientList,
      primaryRecipient,
      from: normalizeOptional(eventData.from),
      tags: tags || {},
      userId: userId || null,
      teamId: teamId || null,
      raw: eventAny,
      receivedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    await db.collection('emailWebhookEvents').doc(dedupeDocId).set(storedPayload, { merge: false });

    if (teamId) {
      await db
        .collection('teams')
        .doc(teamId)
        .collection('emailWebhookEvents')
        .doc(dedupeDocId)
        .set(storedPayload, { merge: false });
    }

    if (primaryRecipient && SUPPRESSION_EVENT_TYPES.has(eventType)) {
      const reason =
        eventType === 'email.bounced'
          ? normalizeOptional((eventData.bounce as Record<string, unknown> | undefined)?.message)
          : eventType === 'email.suppressed'
            ? normalizeOptional((eventData.suppressed as Record<string, unknown> | undefined)?.message)
            : null;

      await markRecipientSuppressed({
        email: primaryRecipient,
        eventType,
        reason: reason || undefined,
        emailId: emailId || undefined,
        svixId,
        userId,
        teamId,
        metadata: {
          subject: normalizeOptional(eventData.subject),
          from: normalizeOptional(eventData.from)
        }
      });
    }

    if (teamId && INCIDENT_EVENT_TYPES.has(eventType)) {
      await writeOpsEvent({
        teamId,
        type: 'email.delivery_issue',
        severity: eventType === 'email.complained' ? 'error' : 'warn',
        source: 'resend-webhook',
        message: `${eventType} for ${primaryRecipient || 'unknown recipient'}`,
        metadata: {
          eventType,
          emailId,
          recipient: primaryRecipient,
          subject: normalizeOptional(eventData.subject)
        }
      });
    }

    return res.status(200).json({ ok: true });
  }
);
