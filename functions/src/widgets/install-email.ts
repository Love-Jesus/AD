import { onCall } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as admin from 'firebase-admin';
import { Resend } from 'resend';

const resendApiKey = defineSecret('RESEND_API_KEY');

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

    const embedCode = `<script src="https://adealo.com/dist/widget.js" data-widget-id="${widgetId}" async></script>`;
    const html = `
      <p>Hi there,</p>
      <p>Here is the install snippet for the widget <strong>${widgetName}</strong>:</p>
      <pre style="background:#f4f4f5;padding:12px;border-radius:8px;font-size:12px;">${embedCode}</pre>
      <p>Paste it right before the closing &lt;/body&gt; tag.</p>
    `;

    const resend = new Resend(apiKey);
    await resend.emails.send({
      from: 'noreply@adealo.com',
      to: toEmail,
      subject: `Install ${widgetName} on your site`,
      html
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
