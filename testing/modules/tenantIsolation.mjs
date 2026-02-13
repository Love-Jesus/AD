import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';

const expectDenied = async (fn) => {
  try {
    await fn();
    return false;
  } catch (error) {
    const code = error?.code || error?.message || '';
    return String(code).includes('permission-denied');
  }
};

const safeGet = async (fn) => {
  try {
    const snap = await fn();
    return { ok: true, snap, error: null };
  } catch (error) {
    return { ok: false, snap: null, error };
  }
};

export const run = async (context) => {
  const { firestore } = getAdminServices();
  const checks = [];

  const teamA = context.teams.a;
  const teamB = context.teams.b;

  // Create session summaries for testing (conversations are materialized there)
  const summaryARef = firestore.collection('teams').doc(teamA).collection('session_summaries').doc();
  const summaryBRef = firestore.collection('teams').doc(teamB).collection('session_summaries').doc();
  await summaryARef.set({ teamId: teamA, updatedAt: new Date(), status: 'active' });
  await summaryBRef.set({ teamId: teamB, updatedAt: new Date(), status: 'active' });
  context.created.docs.push(summaryARef.path, summaryBRef.path);

  const aAdmin = context.sessions.aAdmin;
  const aAgent = context.sessions.aAgent;
  const bAdmin = context.sessions.bAdmin;

  const aAdminDb = aAdmin.client.db;
  const aAgentDb = aAgent.client.db;
  const bAdminDb = bAdmin.client.db;

  // A-admin can read A conversation
  const readA = await safeGet(() => getDoc(doc(aAdminDb, `teams/${teamA}/session_summaries/${summaryARef.id}`)));
  checks.push({
    name: 'A-admin read A session_summary',
    ok: readA.ok && readA.snap.exists(),
    details: readA.ok ? (readA.snap.exists() ? 'ok' : 'missing') : (readA.error?.code || readA.error?.message || 'error')
  });

  // A-admin cannot read B conversation
  const deniedAReadB = await expectDenied(() => getDoc(doc(aAdminDb, `teams/${teamB}/session_summaries/${summaryBRef.id}`)));
  checks.push({ name: 'A-admin blocked from B session_summary', ok: deniedAReadB, details: deniedAReadB ? 'denied' : 'allowed' });

  // B-admin cannot read A conversation
  const deniedBReadA = await expectDenied(() => getDoc(doc(bAdminDb, `teams/${teamA}/session_summaries/${summaryARef.id}`)));
  checks.push({ name: 'B-admin blocked from A session_summary', ok: deniedBReadA, details: deniedBReadA ? 'denied' : 'allowed' });

  // A-agent cannot write admin-only rules
  const deniedRuleWrite = await expectDenied(() => updateDoc(doc(aAgentDb, `teams/${teamA}/rules/${context.ruleId || 'missing'}`), { name: 'nope' }));
  checks.push({ name: 'A-agent cannot update rules', ok: deniedRuleWrite, details: deniedRuleWrite ? 'denied' : 'allowed' });

  // A-admin can update rules
  let adminUpdateOk = true;
  try {
    await updateDoc(doc(aAdminDb, `teams/${teamA}/rules/${context.ruleId || 'missing'}`), { updatedAt: new Date() });
  } catch {
    adminUpdateOk = false;
  }
  checks.push({ name: 'A-admin can update rules', ok: adminUpdateOk, details: adminUpdateOk ? 'ok' : 'failed' });

  // A-admin cannot read B help article
  const deniedHelpRead = await expectDenied(() => getDoc(doc(aAdminDb, `teams/${teamB}/help_articles/${context.helpArticleBId}`)));
  checks.push({ name: 'A-admin blocked from B help article', ok: deniedHelpRead, details: deniedHelpRead ? 'denied' : 'allowed' });

  // Connections should be unreadable
  const deniedConnectionRead = await expectDenied(() => getDoc(doc(aAdminDb, `connections/${context.connections.test}`)));
  checks.push({ name: 'Connections not readable by team member', ok: deniedConnectionRead, details: deniedConnectionRead ? 'denied' : 'allowed' });

  // TeamMessages isolation
  const teamMessageRef = doc(aAdminDb, `teamMessages/${context.teamMessageId}`);
  const aTeamMsg = await safeGet(() => getDoc(teamMessageRef));
  checks.push({
    name: 'A-admin can read teamMessage',
    ok: aTeamMsg.ok && aTeamMsg.snap.exists(),
    details: aTeamMsg.ok ? (aTeamMsg.snap.exists() ? 'ok' : 'missing') : (aTeamMsg.error?.code || aTeamMsg.error?.message || 'error')
  });
  const deniedBTeamMessage = await expectDenied(() => getDoc(doc(bAdminDb, `teamMessages/${context.teamMessageId}`)));
  checks.push({ name: 'B-admin blocked from A teamMessage', ok: deniedBTeamMessage, details: deniedBTeamMessage ? 'denied' : 'allowed' });

  return { name: 'tenantIsolation', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};
