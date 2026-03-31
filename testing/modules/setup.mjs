import { v4 as uuidv4 } from 'uuid';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';

const now = () => new Date();

export const run = async (context) => {
  const { auth, firestore } = getAdminServices();
  const runId = uuidv4().slice(0, 8);
  const checks = [];

  const teamAName = `Cert-Team-A-${runId}`;
  const teamBName = `Cert-Team-B-${runId}`;

  // Create users
  const users = {};
  const userSpecs = [
    { key: 'aAdmin', email: `cert-a-admin-${runId}@example.com`, role: 'admin' },
    { key: 'aAgent', email: `cert-a-agent-${runId}@example.com`, role: 'member' },
    { key: 'bAdmin', email: `cert-b-admin-${runId}@example.com`, role: 'admin' },
  ];

  for (const spec of userSpecs) {
    const user = await auth.createUser({
      email: spec.email,
      emailVerified: true,
      displayName: spec.email.split('@')[0]
    });
    users[spec.key] = { ...spec, uid: user.uid };
    context.created.users.push(user.uid);
  }

  // Create teams
  const teamARef = firestore.collection('teams').doc();
  const teamBRef = firestore.collection('teams').doc();

  await teamARef.set({
    name: teamAName,
    ownerId: users.aAdmin.uid,
    subscriptionTier: 'free',
    knowledge: {
      helpCenter: {
        publicEnabled: true,
        widgetEnabled: true,
        teamSlug: `cert-${runId}-a`
      }
    },
    createdAt: now(),
    updatedAt: now(),
  });
  await teamBRef.set({
    name: teamBName,
    ownerId: users.bAdmin.uid,
    subscriptionTier: 'free',
    knowledge: {
      helpCenter: {
        publicEnabled: true,
        widgetEnabled: true,
        teamSlug: `cert-${runId}-b`
      }
    },
    createdAt: now(),
    updatedAt: now(),
  });

  context.created.docs.push(teamARef.path, teamBRef.path);

  // Create team members
  const teamMembers = [
    { user: users.aAdmin, teamId: teamARef.id, role: 'admin', teamOwnerId: users.aAdmin.uid },
    { user: users.aAgent, teamId: teamARef.id, role: 'member', teamOwnerId: users.aAdmin.uid },
    { user: users.bAdmin, teamId: teamBRef.id, role: 'admin', teamOwnerId: users.bAdmin.uid },
  ];

  for (const member of teamMembers) {
    const memberRef = firestore.collection('teamMembers').doc(member.user.uid);
    await memberRef.set({
      userId: member.user.uid,
      teamId: member.teamId,
      teamOwnerId: member.teamOwnerId,
      role: member.role,
      status: 'active',
      createdAt: now(),
      updatedAt: now(),
    });
    context.created.docs.push(memberRef.path);
  }

  // Create users/{uid} docs so onboarding/billing checks can validate expected profile records.
  for (const member of teamMembers) {
    const userRef = firestore.collection('users').doc(member.user.uid);
    await userRef.set({
      email: member.user.email,
      displayName: member.user.email.split('@')[0],
      // Keep certifier users as regular app users. Team-level permissions are modeled
      // via teamMembers.role, while users.role=admin maps to global platform admin in rules.
      role: 'user',
      teamId: member.teamId,
      ownerId: member.teamOwnerId,
      createdAt: now(),
      updatedAt: now()
    });
    context.created.docs.push(userRef.path);
  }

  // Create widgets
  const widgetDocs = [];
  for (const team of [
    { teamId: teamARef.id, key: 'widgetA' },
    { teamId: teamBRef.id, key: 'widgetB' }
  ]) {
    const widgetRef = firestore.collection('widgets').doc();
    const widgetId = widgetRef.id;
    await widgetRef.set({
      base: {
        widgetId,
        teamId: team.teamId,
        name: `${team.key}-${runId}`,
        status: 'active',
        createdAt: now(),
        updatedAt: now(),
      },
      routing: {
        aiState: 'off',
        firstResponder: 'human'
      },
      allowedOrigins: [context.env.widgetOrigin],
      security: {
        allowedOrigins: [context.env.widgetOrigin]
      }
    });
    context.created.docs.push(widgetRef.path);
    context.widgets[team.key] = { widgetId, teamId: team.teamId };
    widgetDocs.push(widgetRef.path);
  }

  // Create help articles and rules for isolation tests
  const helpArticleRef = firestore.collection('teams').doc(teamARef.id).collection('help_articles').doc();
  const helpArticleSlug = `test-article-${runId}`;
  await helpArticleRef.set({
    title: 'Test Article',
    titleLower: 'test article',
    slug: helpArticleSlug,
    slugLower: helpArticleSlug,
    status: 'published',
    visibility: 'public',
    content: 'test',
    createdAt: now(),
    updatedAt: now(),
  });
  context.created.docs.push(helpArticleRef.path);
  const helpArticleBRef = firestore.collection('teams').doc(teamBRef.id).collection('help_articles').doc();
  const helpArticleBSlug = `test-article-b-${runId}`;
  await helpArticleBRef.set({
    title: 'Test Article B',
    titleLower: 'test article b',
    slug: helpArticleBSlug,
    slugLower: helpArticleBSlug,
    status: 'published',
    visibility: 'public',
    content: 'test',
    createdAt: now(),
    updatedAt: now(),
  });
  context.created.docs.push(helpArticleBRef.path);
  context.helpArticleBId = helpArticleBRef.id;

  const ruleRef = firestore.collection('teams').doc(teamARef.id).collection('rules').doc();
  await ruleRef.set({
    name: 'Test Rule',
    enabled: true,
    createdAt: now(),
    updatedAt: now(),
  });
  context.created.docs.push(ruleRef.path);

  // Ops/audit events for read tests
  const opsRef = firestore.collection('teams').doc(teamARef.id).collection('ops_events').doc();
  await opsRef.set({
    teamId: teamARef.id,
    type: 'certifier.test',
    severity: 'info',
    createdAt: now(),
  });
  context.created.docs.push(opsRef.path);

  const auditRef = firestore.collection('teams').doc(teamARef.id).collection('audit_events').doc();
  await auditRef.set({
    teamId: teamARef.id,
    type: 'certifier.test',
    createdAt: now(),
  });
  context.created.docs.push(auditRef.path);

  // Team messages
  const teamMessageRef = firestore.collection('teamMessages').doc();
  await teamMessageRef.set({
    teamId: teamARef.id,
    text: 'hello',
    createdAt: now(),
  });
  context.created.docs.push(teamMessageRef.path);
  context.teamMessageId = teamMessageRef.id;
  context.ruleId = ruleRef.id;

  // Connections (should be non-readable by clients)
  const connectionRef = firestore.collection('connections').doc();
  await connectionRef.set({
    teamId: teamARef.id,
    provider: 'test',
    accessToken: 'secret',
    createdAt: now(),
  });
  context.created.docs.push(connectionRef.path);
  context.connections.test = connectionRef.id;

  checks.push({ name: 'setup teams/users/widgets', ok: true, details: `teams=${teamARef.id},${teamBRef.id}` });

  context.teams = { a: teamARef.id, b: teamBRef.id };
  context.users = users;

  return { name: 'setup', status: 'PASS', checks, data: { teams: context.teams, widgets: context.widgets } };
};
