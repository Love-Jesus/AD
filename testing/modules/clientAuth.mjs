import { getAdminServices } from '../utils/firebaseAdmin.mjs';
import { createClientApp, signInCustom, signInAnon } from '../utils/firebaseClient.mjs';

export const run = async (context) => {
  const { auth } = getAdminServices();
  const checks = [];

  const sessions = {};

  for (const key of ['aAdmin', 'aAgent', 'bAdmin']) {
    const user = context.users[key];
    const customToken = await auth.createCustomToken(user.uid);
    const client = createClientApp(`client-${key}-${Date.now()}`);
    const { idToken } = await signInCustom(client, customToken);
    sessions[key] = { ...user, idToken, client };
    checks.push({ name: `auth ${key}`, ok: Boolean(idToken), details: user.uid });
  }

  // Anonymous visitor session for widget
  const visitorClient = createClientApp(`visitor-${Date.now()}`);
  const visitor = await signInAnon(visitorClient);
  sessions.visitor = { ...visitor, client: visitorClient };
  checks.push({ name: 'auth visitor', ok: Boolean(visitor.idToken), details: visitor.uid });

  context.sessions = sessions;
  return { name: 'clientAuth', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks, data: { visitorUid: visitor.uid } };
};
