import { getAdminServices } from '../utils/firebaseAdmin.mjs';

export const run = async (context) => {
  const { firestore } = getAdminServices();
  const checks = [];

  // Detect widget collection path
  let widgetCollection = 'widgets';
  try {
    const snap = await firestore.collection('widgets').limit(1).get();
    if (!snap.empty) {
      widgetCollection = 'widgets';
      checks.push({ name: 'widgets collection', ok: true, details: 'widgets (top-level) detected' });
    } else {
      checks.push({ name: 'widgets collection', ok: true, details: 'widgets collection empty (assuming top-level)' });
    }
  } catch (error) {
    checks.push({ name: 'widgets collection', ok: false, details: `Failed to query widgets: ${error.message}` });
  }

  context.paths = {
    widgets: widgetCollection,
    teams: 'teams',
    teamMembers: 'teamMembers',
    conversations: `teams/{teamId}/conversations`,
    rules: `teams/{teamId}/rules`,
    helpArticles: `teams/{teamId}/help_articles`,
    helpCategories: `teams/{teamId}/help_categories`,
    opsEvents: `teams/{teamId}/ops_events`,
    auditEvents: `teams/{teamId}/audit_events`,
    connections: 'connections',
    teamMessages: 'teamMessages'
  };

  const ok = checks.every((c) => c.ok);
  return { name: 'discovery', status: ok ? 'PASS' : 'FAIL', checks, data: { paths: context.paths } };
};
