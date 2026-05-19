/* eslint-disable no-console */
const { getApps, initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const requireEnv = (name, fallback = '') => {
  const value = String(process.env[name] || fallback).trim();
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
};

const projectId = requireEnv('GCLOUD_PROJECT', process.env.FIREBASE_PROJECT || 'adealo-ce238');
const firestoreHost = requireEnv('FIRESTORE_EMULATOR_HOST');
const rtdbHost = requireEnv('FIREBASE_DATABASE_EMULATOR_HOST');
const teamId = requireEnv('BACKEND_INTEGRATION_TEAM_ID', 'team_test');
const widgetPrefix = requireEnv('BACKEND_INTEGRATION_WIDGET_PREFIX', 'widget_backend_integration');
const widgetCount = Number(process.env.BACKEND_INTEGRATION_WIDGET_COUNT || '32');
const widgetIdWidth = Number(process.env.BACKEND_INTEGRATION_WIDGET_ID_WIDTH || '4');

if (!Number.isFinite(widgetCount) || widgetCount <= 0) {
  throw new Error(`Invalid BACKEND_INTEGRATION_WIDGET_COUNT: ${process.env.BACKEND_INTEGRATION_WIDGET_COUNT}`);
}

process.env.GCLOUD_PROJECT = projectId;

if (!getApps().length) {
  initializeApp({
    projectId,
    databaseURL: `http://${rtdbHost}?ns=${projectId}`,
  });
}

const db = getFirestore();

function buildWidgetId(index) {
  return `${widgetPrefix}_${String(index).padStart(widgetIdWidth, '0')}`;
}

async function seedTeam() {
  await db.collection('teams').doc(teamId).set(
    {
      planType: 'autonomous',
      subscriptionStatus: 'trialing',
      opsControls: {
        aiMode: 'normal',
      },
      aiUsageLimits: {
        enabled: false,
        dailyRequestLimit: 0,
        dailyTokenLimit: 0,
        action: 'handoff',
      },
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

async function seedWidgets() {
  const writes = [];
  for (let index = 1; index <= widgetCount; index += 1) {
    const widgetId = buildWidgetId(index);
    writes.push(
      db.collection('widgets').doc(widgetId).set(
        {
          teamId,
          base: {
            teamId,
            agentId: `agent_${teamId}`,
          },
          routing: {
            firstResponder: 'ai_first',
            aiState: 'live',
            routingAllowsAI: true,
            talkToHumanEnabled: true,
            agentId: `agent_${teamId}`,
            evaluatedAt: Date.now(),
          },
          runtime: {
            ai: {
              enabled: true,
              state: 'live',
              firstResponder: 'ai_first',
              talkToHumanEnabled: true,
            },
          },
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
    );
  }
  await Promise.all(writes);
}

async function main() {
  console.log(`[seed-backend-integration] project=${projectId}`);
  console.log(`[seed-backend-integration] FIRESTORE_EMULATOR_HOST=${firestoreHost}`);
  console.log(`[seed-backend-integration] FIREBASE_DATABASE_EMULATOR_HOST=${rtdbHost}`);
  console.log(`[seed-backend-integration] team=${teamId}`);
  console.log(
    `[seed-backend-integration] widgets=${widgetPrefix}_[1..${widgetCount}] width=${widgetIdWidth}`
  );

  await seedTeam();
  await seedWidgets();

  console.log('[seed-backend-integration] done');
}

main().catch((error) => {
  console.error('[seed-backend-integration] failed:', error);
  process.exit(1);
});
