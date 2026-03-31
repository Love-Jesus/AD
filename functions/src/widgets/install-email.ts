import { onCall } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { getEmailContext, resendApiKey, sendTransactionalEmail } from '../emails';

try {
  admin.initializeApp();
} catch (error) {
  console.log('Firebase admin already initialized');
}

export const sendInstallEmail = onCall(
  { enforceAppCheck: true, secrets: [resendApiKey], cors: true },
  async (request) => {
    if (!request.auth) {
      throw new Error('The function must be called while authenticated.');
    }

    const { widgetId, toEmail } = request.data || {};

    if (!widgetId || typeof widgetId !== 'string') {
      throw new Error('widgetId is required.');
    }

    if (!toEmail || typeof toEmail !== 'string' || !toEmail.includes('@')) {
      throw new Error('A valid recipient email is required.');
    }

    const apiKey = resendApiKey.value();
    if (!apiKey) {
      throw new Error('Resend API key not configured.');
    }

    const db = admin.firestore();

    const rateRef = db.collection('installEmailRateLimits').doc(request.auth.uid);
    const rateDoc = await rateRef.get();
    const now = Date.now();
    const oneHourMs = 60 * 60 * 1000;

    if (rateDoc.exists) {
      const rateData = rateDoc.data() || {};
      const windowStart = rateData.windowStart || 0;
      const count = rateData.count || 0;
      if (now - windowStart < oneHourMs && count >= 5) {
        throw new Error('Too many emails sent. Please wait and try again.');
      }
    }

    const widgetDoc = await db.collection('widgets').doc(widgetId).get();
    if (!widgetDoc.exists) {
      throw new Error('Widget not found.');
    }

    const widgetData = widgetDoc.data() || {};
    const widgetTeamId = widgetData.teamId || widgetData.base?.teamId;
    const widgetName = widgetData.name || widgetData.base?.name || 'widget';

    if (widgetTeamId) {
      const memberDoc = await db.collection('teamMembers').doc(request.auth.uid).get();
      const memberData = memberDoc.data();
      if (!memberDoc.exists || memberData?.teamId !== widgetTeamId) {
        throw new Error('You do not have access to this widget.');
      }
    }

    const emailCtx = getEmailContext();
    const installUrl = `${emailCtx.appBaseUrl}/widgets`;
    const embedCode = `<script src="https://widget.adealo.com/widget.js" data-widget-id="${widgetId}" async></script>`;
    await sendTransactionalEmail({
      apiKey,
      to: toEmail,
      template: 'widget-install',
      tags: [
        { name: 'team_id', value: String(widgetTeamId || '') },
        { name: 'user_id', value: request.auth.uid }
      ].filter((tag) => Boolean(tag.value)),
      payload: {
        userName: toEmail,
        workspaceName: widgetData.workspaceName || widgetData.teamName || 'Your workspace',
        widgetName,
        installUrl,
        embedCode
      }
    });

    const existingWindowStart = rateDoc.exists ? rateDoc.data()?.windowStart || 0 : 0;
    const nextWindowStart = now - existingWindowStart < oneHourMs ? existingWindowStart : now;
    const nextCount =
      now - existingWindowStart < oneHourMs
        ? (rateDoc.data()?.count || 0) + 1
        : 1;

    await rateRef.set(
      {
        windowStart: nextWindowStart,
        count: nextCount,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    return { success: true };
  }
);
