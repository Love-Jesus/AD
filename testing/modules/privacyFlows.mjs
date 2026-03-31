import crypto from 'node:crypto';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';
import { httpRequest } from '../utils/http.mjs';
import { getAppCheckToken } from '../utils/appCheck.mjs';

const normalizeEmail = (value = '') => value.trim().toLowerCase();
const hashEmail = (email) => crypto.createHash('sha256').update(email).digest('hex');

const callCallable = async ({ baseUrl, fnName, idToken, data, headers = {} }) => {
  const res = await httpRequest({
    method: 'POST',
    url: `${baseUrl}/${fnName}`,
    json: true,
    headers: {
      Authorization: `Bearer ${idToken}`,
      ...headers
    },
    body: { data }
  });
  return res;
};

export const run = async (context) => {
  if (!context.env.allowDestructive) {
    return {
      name: 'privacyFlows',
      status: 'SKIP',
      checks: [{ name: 'privacy flows', ok: true, details: 'SKIP: set ALLOW_DESTRUCTIVE=1 to run' }]
    };
  }

  const checks = [];
  const baseUrl = context.env.baseUrl.replace(/\/$/, '');
  const { firestore, rtdb } = getAdminServices();
  let appCheckHeaders = {};
  try {
    const appCheckToken = await getAppCheckToken();
    if (appCheckToken) {
      appCheckHeaders = { 'x-firebase-appcheck': appCheckToken };
    }
  } catch {
    appCheckHeaders = {};
  }
  const teamId = context.teams.a;
  const widgetId = context.sessions.widgetA.widgetId;
  const sessionId = context.sessions.widgetA.sessionId;
  const visitorUid = context.sessions.widgetA.visitor.uid;
  const email = `cert-${Date.now()}@example.com`;
  const emailNorm = normalizeEmail(email);
  const emailHash = hashEmail(emailNorm);
  const identityId = `email_${emailHash}`;

  // Seed identity and a conversation so deleteUserData has something to remove
  const identityPath = `teams/${teamId}/identities/${identityId}`;
  await firestore
    .collection('teams')
    .doc(teamId)
    .collection('identities')
    .doc(identityId)
    .set({
      email: emailNorm,
      emailHash,
      visitorIds: [visitorUid],
      createdAt: new Date()
    });
  context.created.docs.push(identityPath);

  const conversationPath = `teams/${teamId}/conversations/${sessionId}`;
  await firestore
    .collection('teams')
    .doc(teamId)
    .collection('conversations')
    .doc(sessionId)
    .set({
      identityId,
      emailHash,
      teamId,
      createdAt: new Date(),
      lastActivityAt: Date.now()
    }, { merge: true });
  context.created.docs.push(conversationPath);

  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}/visitor/email`).set(emailNorm);

  // exportConversation should succeed for team member
  const exportRes = await callCallable({
    baseUrl,
    fnName: 'exportConversation',
    idToken: context.sessions.aAdmin.idToken,
    headers: appCheckHeaders,
    data: { teamId, widgetId, sessionId }
  });
  const exportOk = exportRes.status >= 200 && exportRes.status < 300;
  const exportDetail = exportRes.text ? exportRes.text.slice(0, 200) : '';
  checks.push({
    name: 'exportConversation allowed for team member',
    ok: exportOk,
    details: exportOk ? 'ok' : `status ${exportRes.status}${exportDetail ? ` ${exportDetail}` : ''}`
  });

  // exportConversation should be denied for other team
  const exportDeniedRes = await callCallable({
    baseUrl,
    fnName: 'exportConversation',
    idToken: context.sessions.bAdmin.idToken,
    headers: appCheckHeaders,
    data: { teamId, widgetId, sessionId }
  });
  const exportDenied = exportDeniedRes.status === 403 || exportDeniedRes.status === 401;
  const exportDeniedDetail = exportDeniedRes.text ? exportDeniedRes.text.slice(0, 200) : '';
  checks.push({
    name: 'exportConversation blocked cross-team',
    ok: exportDenied,
    details: exportDenied ? 'denied' : `status ${exportDeniedRes.status}${exportDeniedDetail ? ` ${exportDeniedDetail}` : ''}`
  });

  // deleteUserData should delete identity + RTDB session for that visitor
  const deleteRes = await callCallable({
    baseUrl,
    fnName: 'deleteUserData',
    idToken: context.sessions.aAdmin.idToken,
    headers: appCheckHeaders,
    data: { teamId, email: emailNorm }
  });
  const deleteOk = deleteRes.status >= 200 && deleteRes.status < 300;
  const deleteDetail = deleteRes.text ? deleteRes.text.slice(0, 200) : '';
  checks.push({
    name: 'deleteUserData allowed for admin',
    ok: deleteOk,
    details: deleteOk ? 'ok' : `status ${deleteRes.status}${deleteDetail ? ` ${deleteDetail}` : ''}`
  });

  const identitySnap = await firestore
    .collection('teams')
    .doc(teamId)
    .collection('identities')
    .doc(identityId)
    .get();
  checks.push({
    name: 'identity removed',
    ok: !identitySnap.exists,
    details: identitySnap.exists ? 'still exists' : 'deleted'
  });

  const sessionSnap = await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}`).get();
  checks.push({
    name: 'RTDB session removed',
    ok: !sessionSnap.exists(),
    details: sessionSnap.exists() ? 'still exists' : 'deleted'
  });

  return { name: 'privacyFlows', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};
