import process from 'node:process';
import { fetch, Headers, Request, Response } from 'undici';
import { config, missing } from './utils/env.mjs';
import { createLogger } from './utils/logger.mjs';
import { createReport } from './utils/report.mjs';
import { getAdminServices } from './utils/firebaseAdmin.mjs';

import { run as discovery } from './modules/discovery.mjs';
import { run as setup } from './modules/setup.mjs';
import { run as clientAuth } from './modules/clientAuth.mjs';
import { run as widgetSession } from './modules/widgetSession.mjs';
import { run as tenantIsolation } from './modules/tenantIsolation.mjs';
import { run as rtdbRules } from './modules/rtdbRules.mjs';
import { run as storageRules } from './modules/storageRules.mjs';
import { run as mintingEndpoints } from './modules/mintingEndpoints.mjs';
import { run as rateLimits } from './modules/rateLimits.mjs';
import { run as eventsIntegrity } from './modules/eventsIntegrity.mjs';
import { run as aiDrills } from './modules/aiDrills.mjs';
import { run as aiConversationEvals } from './modules/aiConversationEvals.mjs';
import { run as agentEndpoints } from './modules/agentEndpoints.mjs';
import { run as billingFlows } from './modules/billingFlows.mjs';
import { run as privacyFlows } from './modules/privacyFlows.mjs';
import { run as goLiveFlow } from './modules/goLiveFlow.mjs';

const args = process.argv.slice(2);
const verbose = args.includes('--verbose');
const cleanup = args.includes('--cleanup');
const staging = args.includes('--staging');
const allowProduction = args.includes('--allow-production');
const failedOnly = args.includes('--failed');
const liveAi = args.includes('--live-ai');

const readOption = (flag) => {
  const inline = args.find((arg) => arg.startsWith(`${flag}=`));
  if (inline) {
    const value = inline.slice(flag.length + 1).trim();
    return value || undefined;
  }

  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
    return args[idx + 1].trim();
  }

  return undefined;
};

const reportPathOverride = readOption('--report');
const scenarioFilter = readOption('--scenario');
const batchFilter = readOption('--batch');
const kbSource = readOption('--kb-source') || 'fixture';
const maxLiveCost = readOption('--max-live-cost');
const maxTurns = readOption('--max-turns');
const visitorMode = readOption('--visitor') || null;
const onlyArg = args.find((arg) => arg === '--only' || arg.startsWith('--only='));
let onlyList = [];
if (onlyArg) {
  if (onlyArg === '--only') {
    const idx = args.indexOf('--only');
    if (idx >= 0 && args[idx + 1]) {
      onlyList = args[idx + 1].split(',').map((v) => v.trim()).filter(Boolean);
    }
  } else {
    onlyList = onlyArg.replace('--only=', '').split(',').map((v) => v.trim()).filter(Boolean);
  }
}

// Ensure stable fetch for Firebase client SDK
globalThis.fetch = fetch;
globalThis.Headers = Headers;
globalThis.Request = Request;
globalThis.Response = Response;

const offlineOnlyModules = new Set(['aiConversationEvals']);
const isOfflineOnlyRun = onlyList.length > 0 && onlyList.every((name) => offlineOnlyModules.has(name));

if (missing.length && !isOfflineOnlyRun) {
  console.error('Missing required env vars:', missing.join(', '));
  process.exit(1);
}

if (!staging && !allowProduction && !isOfflineOnlyRun) {
  console.error(
    'Safety gate: pass --staging for normal launch validation runs, or --allow-production only when intentionally targeting production.'
  );
  process.exit(1);
}

const logger = createLogger(verbose);
const report = createReport(reportPathOverride || config.reportPath);

const context = {
  env: config,
  logger,
  paths: {},
  created: { users: [], docs: [], rtdbPaths: [] },
  widgets: {},
  sessions: {},
  users: {},
  teams: {},
  connections: {},
  ruleId: null,
  teamMessageId: null,
  options: {
    scenario: scenarioFilter,
    batch: batchFilter,
    failedOnly,
    liveAi,
    kbSource,
    maxLiveCost,
    maxTurns,
    visitorMode,
    command: ['node', ...process.argv.slice(1)].join(' '),
  },
};

const registry = [
  { name: 'discovery', fn: discovery, requires: [] },
  { name: 'setup', fn: setup, requires: ['discovery'] },
  { name: 'clientAuth', fn: clientAuth, requires: ['setup'] },
  { name: 'widgetSession', fn: widgetSession, requires: ['clientAuth'] },
  { name: 'tenantIsolation', fn: tenantIsolation, requires: ['widgetSession'] },
  { name: 'rtdbRules', fn: rtdbRules, requires: ['widgetSession'] },
  { name: 'storageRules', fn: storageRules, requires: ['widgetSession'] },
  { name: 'mintingEndpoints', fn: mintingEndpoints, requires: ['widgetSession'] },
  { name: 'rateLimits', fn: rateLimits, requires: ['widgetSession'] },
  { name: 'eventsIntegrity', fn: eventsIntegrity, requires: ['widgetSession'] },
  { name: 'aiDrills', fn: aiDrills, requires: ['widgetSession'] },
  { name: 'aiConversationEvals', fn: aiConversationEvals, requires: [] },
  { name: 'agentEndpoints', fn: agentEndpoints, requires: ['widgetSession'] },
  { name: 'billingFlows', fn: billingFlows, requires: ['widgetSession'] },
  { name: 'privacyFlows', fn: privacyFlows, requires: ['widgetSession'] },
  { name: 'goLiveFlow', fn: goLiveFlow, requires: ['widgetSession'] },
];

let selectedModules = registry;
if (onlyList.length) {
  const byName = new Map(registry.map((entry) => [entry.name, entry]));
  const include = new Set();

  const addWithDeps = (name) => {
    const entry = byName.get(name);
    if (!entry || include.has(name)) return;
    include.add(name);
    for (const dep of entry.requires) addWithDeps(dep);
  };

  for (const name of onlyList) addWithDeps(name);
  selectedModules = registry.filter((entry) => include.has(entry.name));
}

let hasFail = false;
const moduleStatus = new Map();

for (const moduleEntry of selectedModules) {
  const blockedDependencies = moduleEntry.requires
    .map((dep) => ({ dep, status: moduleStatus.get(dep) || 'NOT_RUN' }))
    .filter((entry) => entry.status !== 'PASS');

  if (blockedDependencies.length > 0) {
    const details = blockedDependencies.map((entry) => `${entry.dep}:${entry.status}`).join(', ');
    const skippedResult = {
      name: moduleEntry.name,
      status: 'SKIP',
      checks: [{ name: 'dependency gate', ok: true, details: `SKIP: dependencies not PASS (${details})` }]
    };
    report.addModule(skippedResult);
    moduleStatus.set(moduleEntry.name, 'SKIP');
    logger.warn(`Module ${moduleEntry.name}: SKIP (${details})`);
    continue;
  }

  try {
    const result = await moduleEntry.fn(context);
    report.addModule(result);
    moduleStatus.set(moduleEntry.name, result.status);
    logger.info(`Module ${result.name}: ${result.status}`);
    if (result.status === 'FAIL') hasFail = true;
  } catch (error) {
    hasFail = true;
    moduleStatus.set(moduleEntry.name, 'FAIL');
    report.addModule({
      name: moduleEntry.name,
      status: 'FAIL',
      checks: [{ name: 'uncaught', ok: false, details: error.message }]
    });
    logger.error(`Module ${moduleEntry.name} crashed:`, error);
  }
}

if (cleanup || config.allowDestructive) {
  const { auth, firestore, rtdb } = getAdminServices();
  logger.info('Running cleanup...');
  for (const path of context.created.docs) {
    try {
      await firestore.doc(path).delete();
    } catch (error) {
      logger.warn(`Failed to delete doc ${path}: ${error.message}`);
    }
  }
  for (const userId of context.created.users) {
    try {
      await auth.deleteUser(userId);
    } catch (error) {
      logger.warn(`Failed to delete user ${userId}: ${error.message}`);
    }
  }
  for (const path of context.created.rtdbPaths) {
    try {
      await rtdb.ref(path).remove();
    } catch (error) {
      logger.warn(`Failed to delete rtdb path ${path}: ${error.message}`);
    }
  }
}

report.finalize();
logger.info(`Report written to ${report.path}`);

process.exit(hasFail ? 1 : 0);
