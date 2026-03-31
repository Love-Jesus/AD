/* eslint-disable no-console */
const assert = require('assert');

const {
  normalizeCanonicalSessionState,
  validateCanonicalState,
  canonicalStateEquals,
} = require('../lib/lifecycle-contract.js');

function run() {
  const legacyQueued = normalizeCanonicalSessionState({
    status: 'agent_requested',
    allowAI: false,
    modeAtCreation: 'human',
  });
  assert.equal(legacyQueued.status, 'waiting_on_team');
  assert.equal(legacyQueued.ownerType, 'queue');
  assert.equal(legacyQueued.normalizedFromLegacy, true);

  const valid = validateCanonicalState({
    ...legacyQueued,
    status: 'resolved',
    ownerType: 'none',
    ownerId: null,
    handoverState: 'none',
    aiPaused: true,
  });
  assert.equal(valid.ok, true);

  const invalidResolvedOwner = validateCanonicalState({
    ...legacyQueued,
    status: 'resolved',
    ownerType: 'queue',
    ownerId: null,
    handoverState: 'queued_for_human',
    aiPaused: true,
  });
  assert.equal(invalidResolvedOwner.ok, false);

  const invalidAgentOwner = validateCanonicalState({
    ...legacyQueued,
    status: 'open',
    ownerType: 'agent',
    ownerId: null,
    handoverState: 'human_engaged',
    aiPaused: true,
  });
  assert.equal(invalidAgentOwner.ok, false);

  const canonicalA = normalizeCanonicalSessionState({
    status: 'waiting_on_customer',
    ownerType: 'ai',
    handoverState: 'none',
    ownerId: null,
  });
  const canonicalB = normalizeCanonicalSessionState({
    status: 'waiting_on_customer',
    ownerType: 'ai',
    handoverState: 'none',
    ownerId: null,
  });
  assert.equal(canonicalStateEquals(canonicalA, canonicalB), true);

  console.log('lifecycle-contract self-test passed');
}

try {
  run();
} catch (error) {
  console.error('lifecycle-contract self-test failed');
  console.error(error);
  process.exit(1);
}
