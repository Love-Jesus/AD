import { ref, update, set, get } from 'firebase/database';
import { sleep } from '../utils/http.mjs';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';

const waitForTeamAuth = async (teamId, uid) => {
  const { rtdb } = getAdminServices();
  const start = Date.now();
  while (Date.now() - start < 20000) {
    const snap = await rtdb.ref(`team_auth/${teamId}/members/${uid}`).get();
    if (snap.exists()) return true;
    await sleep(500);
  }
  return false;
};

const isDenied = (error) => {
  const code = error?.code || error?.message || '';
  return String(code).toLowerCase().includes('permission');
};

const expectDenied = async (fn) => {
  try {
    await fn();
    return false;
  } catch (error) {
    return isDenied(error);
  }
};

export const run = async (context) => {
  const checks = [];
  const sessionA = context.sessions.widgetA;
  const sessionB = context.sessions.widgetB;

  // ensure team_auth mirror for A-admin
  const teamAuthReady = await waitForTeamAuth(sessionA.teamId, context.users.aAdmin.uid);
  checks.push({ name: 'team_auth mirror ready', ok: teamAuthReady, details: teamAuthReady ? 'ok' : 'missing' });

  // Visitor cannot update agentId
  const agentDenied = await expectDenied(() =>
    update(ref(sessionA.visitor.client.rtdb, `widget_sessions/${sessionA.widgetId}/${sessionA.sessionId}`), { agentId: 'fake-agent' })
  );
  checks.push({ name: 'visitor cannot set agentId', ok: agentDenied, details: agentDenied ? 'denied' : 'allowed' });

  // Visitor cannot write tags
  const tagsDenied = await expectDenied(() =>
    set(ref(sessionA.visitor.client.rtdb, `widget_sessions/${sessionA.widgetId}/${sessionA.sessionId}/tags`), { test: true })
  );
  checks.push({ name: 'visitor cannot write session tags', ok: tagsDenied, details: tagsDenied ? 'denied' : 'allowed' });

  // Team member can write tags
  let teamTagOk = true;
  try {
    await set(ref(context.sessions.aAdmin.client.rtdb, `widget_sessions/${sessionA.widgetId}/${sessionA.sessionId}/tags`), { test: true });
  } catch (error) {
    teamTagOk = false;
  }
  checks.push({ name: 'team member can write session tags', ok: teamTagOk, details: teamTagOk ? 'ok' : 'denied' });

  // Cross-team access denied
  const crossTeamDenied = await expectDenied(() =>
    get(ref(context.sessions.aAdmin.client.rtdb, `widget_sessions/${sessionB.widgetId}/${sessionB.sessionId}`))
  );
  checks.push({ name: 'team member cannot read other team session', ok: crossTeamDenied, details: crossTeamDenied ? 'denied' : 'allowed' });

  return { name: 'rtdbRules', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};
