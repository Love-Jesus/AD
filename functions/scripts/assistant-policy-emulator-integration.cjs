/* eslint-disable no-console */
const assert = require('assert');
const { getApps, initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getDatabase } = require('firebase-admin/database');

const requireEnv = (name) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var ${name}. Run with firebase emulators:exec.`);
  }
  return value;
};

const firestoreHost = requireEnv('FIRESTORE_EMULATOR_HOST');
const rtdbHost = requireEnv('FIREBASE_DATABASE_EMULATOR_HOST');
const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT || 'adealo-ce238';
process.env.GCLOUD_PROJECT = projectId;

if (!getApps().length) {
  initializeApp({
    projectId,
    databaseURL: `http://${rtdbHost}?ns=${projectId}`,
  });
}

const { onNewMessage } = require('../lib/adealo-assistant.js');

const db = getFirestore();
const rtdb = getDatabase();

const FORBIDDEN_TOP_LEVEL_OPTIONS = new Set(['support', 'sales', 'billing', 'other']);
const HANDOFF_ACTIONS = new Set(['show_handoff_form', 'confirm_handoff', 'handoff_waiting']);

const nowMs = () => Date.now();
const rand = () => Math.random().toString(36).slice(2, 10);
const uniqueId = (prefix) => `${prefix}_${nowMs()}_${rand()}`;

const readRtdb = async (path) => {
  const snapshot = await rtdb.ref(path).once('value');
  return snapshot.val();
};

const removeRtdb = async (path) => {
  await rtdb.ref(path).remove().catch(() => {});
};

const seedWidgetRoutingAiFirstLive = async ({ widgetId, teamId }) => {
  await db.collection('widgets').doc(widgetId).set({
    teamId,
    routing: {
      firstResponder: 'ai_first',
      aiState: 'live',
      routingAllowsAI: true,
      evaluatedAt: nowMs(),
    },
    updatedAt: FieldValue.serverTimestamp(),
  });
};

const seedTeamAiEntitled = async ({ teamId }) => {
  await db.collection('teams').doc(teamId).set({
    planType: 'pro',
    subscriptionStatus: 'trialing',
    aiUsageLimits: {
      enabled: false,
      dailyRequestLimit: 0,
      dailyTokenLimit: 0,
      action: 'handoff',
    },
    opsControls: {
      aiMode: 'normal',
    },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
};

const seedCanonicalSession = async ({
  widgetId,
  sessionId,
  teamId,
  overrides = {},
}) => {
  const timestamp = nowMs();
  const base = {
    createdAt: timestamp,
    visitorUid: uniqueId('visitor'),
    teamId,
    modeAtCreation: 'ai_first',
    status: 'open',
    ownerType: 'ai',
    ownerId: null,
    handoverState: 'none',
    allowAIAtCreation: true,
    humanFollowUpRequired: false,
    routingSnapshot: {
      firstResponder: 'ai_first',
      aiState: 'live',
      routingAllowsAI: true,
      availabilityDecision: 'unknown',
      evaluatedAt: timestamp,
    },
    ownershipUpdatedAt: timestamp,
    statusUpdatedAt: timestamp,
    aiPaused: false,
    transitionVersion: 1,
    assignmentPending: false,
  };

  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}`).set({
    ...base,
    ...overrides,
  });
};

const buildStarterMessageFixture = ({
  text = 'Support',
  optionValue = 'support',
  selectedLane = 'support',
  selectedSubtopic = null,
  requestId = uniqueId('req'),
  phaseAtRequest = 'lane_selected',
  eventType = 'starter_topic_selected',
  forMessageId = null,
  intent = 'support',
  uiAction = 'offer_choices',
} = {}) => {
  return {
    isUser: true,
    text,
    timestamp: nowMs(),
    intent,
    action: uiAction,
    ui_action: uiAction,
    optionValue,
    event_type: eventType,
    selected_lane: selectedLane,
    selected_subtopic: selectedSubtopic,
    request_id: requestId,
    for_message_id: forMessageId,
    phase_at_request: phaseAtRequest,
    aiProcessed: false,
  };
};

const seedUserMessage = async ({ widgetId, sessionId, messageId, message }) => {
  await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`).set({
    timestamp: nowMs(),
    aiProcessed: false,
    ...message,
  });
};

const invokeOnNewMessageRun = async ({ widgetId, sessionId, messageId, message }) => {
  let payload = message;
  if (!payload) {
    payload = await readRtdb(`widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`);
  }
  assert.ok(payload, 'invokeOnNewMessageRun missing message payload');

  await onNewMessage.run({
    params: { widgetId, sessionId, messageId },
    data: { _data: payload },
  });
};

const readMessagesMap = async ({ widgetId, sessionId }) => {
  const value = await readRtdb(`widget_sessions/${widgetId}/${sessionId}/messages`);
  return value && typeof value === 'object' ? value : {};
};

const readAssistantRepliesForSource = async ({ widgetId, sessionId, sourceMessageId }) => {
  const map = await readMessagesMap({ widgetId, sessionId });
  return Object.entries(map)
    .map(([id, message]) => ({ id, message }))
    .filter(({ id, message }) => {
      if (id === sourceMessageId) return false;
      if (!message || typeof message !== 'object') return false;
      if (message.isUser === true) return false;
      return String(message.for_message_id || '') === String(sourceMessageId);
    })
    .sort((a, b) => Number(a.message.timestamp || 0) - Number(b.message.timestamp || 0));
};

const readSourceMessage = async ({ widgetId, sessionId, messageId }) => {
  return await readRtdb(`widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`);
};

const assertNoTopLevelStarterOptions = (reply) => {
  const options = Array.isArray(reply?.options) ? reply.options : [];
  const labelsOrValues = options
    .map((opt) => {
      if (!opt || typeof opt !== 'object') return '';
      const value = String(opt.value || opt.label || opt.text || '')
        .trim()
        .toLowerCase();
      return value;
    })
    .filter(Boolean);

  const hasOnlyTopLevel =
    labelsOrValues.length >= 2 && labelsOrValues.every((value) => FORBIDDEN_TOP_LEVEL_OPTIONS.has(value));

  assert.equal(hasOnlyTopLevel, false, 'Reply restarted with top-level starter options');
};

const assertSourceProcessingMarkers = async ({
  widgetId,
  sessionId,
  messageId,
  expectedProcessedBy,
  processedByPrefix,
  expectSkipReason,
}) => {
  const source = await readSourceMessage({ widgetId, sessionId, messageId });
  assert.ok(source, 'Source message missing');
  assert.equal(source.aiProcessed, true, 'Source aiProcessed must be true');
  assert.ok(source.processedAt !== undefined && source.processedAt !== null, 'Source processedAt missing');
  assert.ok(typeof source.processedBy === 'string' && source.processedBy.length > 0, 'Source processedBy missing');

  if (expectedProcessedBy) {
    assert.equal(source.processedBy, expectedProcessedBy, `Expected processedBy=${expectedProcessedBy}`);
  }
  if (processedByPrefix) {
    assert.ok(
      String(source.processedBy).startsWith(processedByPrefix),
      `Expected processedBy prefix ${processedByPrefix}, got ${source.processedBy}`
    );
  }

  if (expectSkipReason) {
    assert.ok(source.aiSkipReason, 'Expected aiSkipReason on skipped source');
    if (typeof expectSkipReason === 'string') {
      assert.equal(source.aiSkipReason, expectSkipReason);
    }
  }

  return source;
};

const withFetchStub = async (stub, fn) => {
  const originalFetch = global.fetch;
  global.fetch = stub;
  try {
    return await fn();
  } finally {
    global.fetch = originalFetch;
  }
};

const stubFetchSuccess = (payload) => {
  return async () =>
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
};

const stubFetchError = (errorLike) => {
  return async () => {
    if (errorLike instanceof Error) throw errorLike;
    throw new Error(String(errorLike || 'fetch_error'));
  };
};

const stubFetchNonOk = ({ status = 500, body = 'upstream error', statusText = 'Internal Server Error' } = {}) => {
  return async () =>
    new Response(body, {
      status,
      statusText,
      headers: { 'Content-Type': 'text/plain' },
    });
};

const stubFetchInvalidPayload = () => {
  return async () =>
    new Response('null', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
};

const stubFetchDeferred = ({ beforeResolve, payload, error }) => {
  return async () => {
    if (typeof beforeResolve === 'function') {
      await beforeResolve();
    }

    if (error) {
      if (error instanceof Error) throw error;
      throw new Error(String(error));
    }

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
};

const buildAiResponse = ({
  text = 'I can help with that.',
  uiAction = 'free_text_reply',
  intent = 'support',
  options,
  handoffStarted = false,
  extra = {},
} = {}) => {
  return {
    text,
    response: text,
    agent_name: 'Assistant',
    intent_detected: intent,
    knowledge_sources: 0,
    search_strategy: 'policy_test',
    response_time_ms: 12,
    handoff_started: handoffStarted,
    intent,
    action: uiAction,
    ui_action: uiAction,
    options,
    ...extra,
  };
};

const makeBaseScenario = async ({ sessionOverrides = {}, teamOverrides = {}, widgetOverrides = {} } = {}) => {
  const widgetId = uniqueId('widget_policy');
  const sessionId = uniqueId('session_policy');
  const teamId = uniqueId('team_policy');

  await seedWidgetRoutingAiFirstLive({ widgetId, teamId });
  if (Object.keys(widgetOverrides).length) {
    await db.collection('widgets').doc(widgetId).set(widgetOverrides, { merge: true });
  }

  await seedTeamAiEntitled({ teamId });
  if (Object.keys(teamOverrides).length) {
    await db.collection('teams').doc(teamId).set(teamOverrides, { merge: true });
  }

  await seedCanonicalSession({ widgetId, sessionId, teamId, overrides: sessionOverrides });

  return { widgetId, sessionId, teamId };
};

const cleanupScenario = async ({ widgetId, sessionId, teamId }) => {
  await removeRtdb(`widget_sessions/${widgetId}`);
  await db.collection('widgets').doc(widgetId).delete().catch(() => {});
  await db.collection('teams').doc(teamId).delete().catch(() => {});
  await db.collection('widgetSessionOwners').doc(`${widgetId}_${sessionId}`).delete().catch(() => {});
};

const assertSingleReplyForSource = async ({ widgetId, sessionId, sourceMessageId }) => {
  const replies = await readAssistantRepliesForSource({ widgetId, sessionId, sourceMessageId });
  assert.equal(
    replies.length,
    1,
    `Expected exactly one assistant follow-up for source ${sourceMessageId}, got ${replies.length}`
  );
  return replies[0].message;
};

const assertNoReplyForSource = async ({ widgetId, sessionId, sourceMessageId }) => {
  const replies = await readAssistantRepliesForSource({ widgetId, sessionId, sourceMessageId });
  assert.equal(replies.length, 0, `Expected no assistant follow-up for source ${sourceMessageId}`);
};

const runPolicyCases = async () => {
  const cases = [];

  cases.push({
    name: 'starter_topic_selected_writes_one_lane_followup',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg');
        const message = buildStarterMessageFixture({
          text: 'Support',
          optionValue: 'support',
          selectedLane: 'support',
          phaseAtRequest: 'lane_selected',
        });
        await seedUserMessage({ ...scenario, messageId, message });

        await withFetchStub(
          stubFetchSuccess(
            buildAiResponse({
              text: 'I can help with support. Choose a path:',
              uiAction: 'offer_choices',
              intent: 'support',
              options: [
                { label: 'Using the product', value: 'support_product_usage' },
                { label: 'Billing or invoices', value: 'support_billing_invoices' },
                { label: 'Account or access', value: 'support_account_access' },
              ],
            })
          ),
          async () => {
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
          }
        );

        const reply = await assertSingleReplyForSource({ ...scenario, sourceMessageId: messageId });
        assert.equal(reply.ui_action, 'offer_choices');
        await assertSourceProcessingMarkers({ ...scenario, messageId, expectedProcessedBy: 'ai' });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'starter_fastapi_timeout_error_invalid_fallback_once',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const subcases = [
          { name: 'timeout_throw', stub: stubFetchError(new Error('REQUEST_TIMEOUT')) },
          { name: 'non_ok_response', stub: stubFetchNonOk({ status: 504, body: 'gateway timeout' }) },
          { name: 'invalid_payload', stub: stubFetchInvalidPayload() },
        ];

        for (const subcase of subcases) {
          const messageId = uniqueId(`msg_${subcase.name}`);
          const message = buildStarterMessageFixture({
            text: 'Support',
            optionValue: 'support',
            selectedLane: 'support',
            phaseAtRequest: 'lane_selected',
            requestId: uniqueId('req'),
          });
          await seedUserMessage({ ...scenario, messageId, message });

          await withFetchStub(subcase.stub, async () => {
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
          });

          const reply = await assertSingleReplyForSource({ ...scenario, sourceMessageId: messageId });
          assert.equal(reply.ui_action, 'offer_choices');
          assert.match(String(reply.text || ''), /what kind of support/i);

          await assertSourceProcessingMarkers({
            ...scenario,
            messageId,
            expectedProcessedBy: 'ai_starter_fallback',
          });
        }
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'malformed_or_undesired_ai_output_repaired_by_policy',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg');
        const message = buildStarterMessageFixture({
          text: 'Support',
          optionValue: 'support',
          selectedLane: 'support',
          phaseAtRequest: 'lane_selected',
        });
        await seedUserMessage({ ...scenario, messageId, message });

        const malformed = buildAiResponse({
          text: "I'm Ai Agent, your AI assistant for this chat. What do you need help with?",
          uiAction: 'show_handoff_form',
          handoffStarted: true,
          options: [
            { label: 'Support', value: 'support' },
            { label: 'Sales', value: 'sales' },
            { label: 'Billing', value: 'billing' },
            { label: 'Other', value: 'other' },
          ],
          extra: {
            showEmailInput: true,
            showReasonInput: true,
          },
        });

        await withFetchStub(stubFetchSuccess(malformed), async () => {
          await invokeOnNewMessageRun({ ...scenario, messageId, message });
        });

        const reply = await assertSingleReplyForSource({ ...scenario, sourceMessageId: messageId });
        assert.equal(reply.ui_action, 'offer_choices');
        assertNoTopLevelStarterOptions(reply);
        assert.doesNotMatch(String(reply.text || ''), /i'?m ai agent|ai assistant for this chat/i);

        await assertSourceProcessingMarkers({ ...scenario, messageId, expectedProcessedBy: 'ai' });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'no_duplicate_lane_followup_on_duplicate_source_processing',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg');
        const message = buildStarterMessageFixture({
          text: 'Support',
          optionValue: 'support',
          selectedLane: 'support',
        });
        await seedUserMessage({ ...scenario, messageId, message });

        const stub = stubFetchSuccess(
          buildAiResponse({
            text: 'I can help with that. Which area?',
            uiAction: 'offer_choices',
            intent: 'support',
            options: [
              { label: 'Using the product', value: 'support_product_usage' },
              { label: 'Billing or invoices', value: 'support_billing_invoices' },
            ],
          })
        );

        await withFetchStub(stub, async () => {
          await invokeOnNewMessageRun({ ...scenario, messageId, message });
          await invokeOnNewMessageRun({ ...scenario, messageId, message });
        });

        const replies = await readAssistantRepliesForSource({ ...scenario, sourceMessageId: messageId });
        assert.equal(replies.length, 1, 'Duplicate source processing must not write duplicate follow-up');

        await assertSourceProcessingMarkers({ ...scenario, messageId, expectedProcessedBy: 'ai' });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'starter_retry_same_message_no_duplicate_followup',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg_retry');
        const requestId = uniqueId('req_retry');
        const message = buildStarterMessageFixture({
          text: 'Support',
          optionValue: 'support',
          selectedLane: 'support',
          requestId,
          phaseAtRequest: 'lane_selected',
        });
        await seedUserMessage({ ...scenario, messageId, message });

        await withFetchStub(
          stubFetchSuccess(
            buildAiResponse({
              text: 'Got it. Choose one:',
              uiAction: 'offer_choices',
              intent: 'support',
              options: [
                { label: 'Using the product', value: 'support_product_usage' },
                { label: 'Billing or invoices', value: 'support_billing_invoices' },
                { label: 'Account or access', value: 'support_account_access' },
              ],
            })
          ),
          async () => {
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
            // Simulate retried same event with preserved metadata envelope.
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
          }
        );

        const replies = await readAssistantRepliesForSource({ ...scenario, sourceMessageId: messageId });
        assert.equal(replies.length, 1, 'Retrying same starter message must still produce one follow-up');
        assert.equal(replies[0].message.request_id, requestId);

        await assertSourceProcessingMarkers({ ...scenario, messageId, expectedProcessedBy: 'ai' });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'no_capture_form_in_active_ai_without_explicit_handoff',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg_active');
        const message = {
          isUser: true,
          text: "can't login",
          timestamp: nowMs(),
          intent: 'support',
          ui_action: 'free_text_reply',
          action: 'free_text_reply',
          event_type: 'post_greeting_user_message',
          selected_lane: 'support',
          selected_subtopic: 'support_account_access',
          request_id: uniqueId('req'),
          phase_at_request: 'active_ai',
          aiProcessed: false,
        };
        await seedUserMessage({ ...scenario, messageId, message });

        await withFetchStub(
          stubFetchSuccess(
            buildAiResponse({
              text: 'Please fill this form.',
              uiAction: 'show_handoff_form',
              intent: 'support',
              handoffStarted: true,
              extra: {
                showEmailInput: true,
                showReasonInput: true,
                showDescriptionInput: true,
                reasonOptions: ['Support', 'Sales'],
              },
            })
          ),
          async () => {
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
          }
        );

        const reply = await assertSingleReplyForSource({ ...scenario, sourceMessageId: messageId });
        const disallowedUiActions = new Set([
          'ask_email',
          'ask_phone',
          'ask_name',
          'ask_reason',
          'collect_description',
          'show_handoff_form',
          'confirm_handoff',
          'handoff_waiting',
        ]);
        assert.equal(
          disallowedUiActions.has(String(reply.ui_action || '')),
          false,
          'Active AI lane must not emit capture/handoff form without explicit request'
        );
        assert.equal(Boolean(reply.showEmailInput), false);
        assert.equal(Boolean(reply.showReasonInput), false);
        assert.equal(Boolean(reply.showDescriptionInput), false);

        await assertSourceProcessingMarkers({ ...scenario, messageId, expectedProcessedBy: 'ai' });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'no_top_level_menu_restart_after_lane_lock',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg_lane_lock');
        const message = {
          isUser: true,
          text: 'Using the product',
          timestamp: nowMs(),
          intent: 'support',
          ui_action: 'offer_choices',
          action: 'offer_choices',
          optionValue: 'support_product_usage',
          event_type: 'triage_option_selected',
          selected_lane: 'support',
          selected_subtopic: 'support_product_usage',
          request_id: uniqueId('req'),
          phase_at_request: 'active_ai',
          aiProcessed: false,
        };
        await seedUserMessage({ ...scenario, messageId, message });

        const restarted = buildAiResponse({
          text: "I'm Ai Agent, your AI assistant for this chat. What do you need help with?",
          uiAction: 'offer_choices',
          intent: 'support',
          options: [
            { label: 'Support', value: 'support' },
            { label: 'Sales', value: 'sales' },
            { label: 'Billing', value: 'billing' },
            { label: 'Other', value: 'other' },
          ],
        });

        await withFetchStub(stubFetchSuccess(restarted), async () => {
          await invokeOnNewMessageRun({ ...scenario, messageId, message });
        });

        const reply = await assertSingleReplyForSource({ ...scenario, sourceMessageId: messageId });
        assertNoTopLevelStarterOptions(reply);

        await assertSourceProcessingMarkers({ ...scenario, messageId, expectedProcessedBy: 'ai' });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'correlation_metadata_echoed_on_ai_reply',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg_corr');
        const message = buildStarterMessageFixture({
          text: 'Support',
          optionValue: 'support',
          selectedLane: 'support',
          selectedSubtopic: 'support_account_access',
          requestId: uniqueId('req_corr'),
          phaseAtRequest: 'lane_selected',
          forMessageId: uniqueId('client_msg_ref'),
        });
        await seedUserMessage({ ...scenario, messageId, message });

        await withFetchStub(
          stubFetchSuccess(
            buildAiResponse({
              text: 'I can help with account access.',
              uiAction: 'offer_choices',
              options: [
                { label: 'Reset/login help', value: 'support_reset_login' },
                { label: 'Talk to human', value: 'talk_to_human' },
              ],
            })
          ),
          async () => {
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
          }
        );

        const reply = await assertSingleReplyForSource({ ...scenario, sourceMessageId: messageId });
        assert.equal(reply.request_id, message.request_id);
        assert.equal(reply.selected_lane, message.selected_lane);
        assert.equal(reply.selected_subtopic, message.selected_subtopic);
        assert.equal(reply.phase_at_request, message.phase_at_request);
        assert.equal(reply.for_message_id, messageId);

        await assertSourceProcessingMarkers({ ...scenario, messageId, expectedProcessedBy: 'ai' });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'starter_fallback_only_when_ai_eligible',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg_noneligible');
        const message = buildStarterMessageFixture({
          text: 'Support',
          optionValue: 'support',
          selectedLane: 'support',
        });
        await seedUserMessage({ ...scenario, messageId, message });

        await withFetchStub(
          stubFetchDeferred({
            beforeResolve: async () => {
              await rtdb.ref(`widget_sessions/${scenario.widgetId}/${scenario.sessionId}`).update({
                ownerType: 'queue',
                status: 'open',
                handoverState: 'none',
                aiPaused: false,
                ownershipUpdatedAt: nowMs(),
                statusUpdatedAt: nowMs(),
              });
            },
            error: new Error('REQUEST_TIMEOUT'),
          }),
          async () => {
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
          }
        );

        await assertNoReplyForSource({ ...scenario, sourceMessageId: messageId });

        const source = await assertSourceProcessingMarkers({
          ...scenario,
          messageId,
          expectedProcessedBy: 'ai_skipped_owner_recheck',
          expectSkipReason: true,
        });
        assert.equal(source.aiSkipReason, 'owner_queue');
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  return cases;
};

const runOwnershipRaceCases = async () => {
  const cases = [];

  cases.push({
    name: 'post_llm_recheck_allows_when_ai_eligible',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg_allow');
        const message = {
          isUser: true,
          text: 'I need help with account creation',
          timestamp: nowMs(),
          intent: 'support',
          ui_action: 'free_text_reply',
          action: 'free_text_reply',
          event_type: 'post_greeting_user_message',
          selected_lane: 'support',
          selected_subtopic: 'support_account_access',
          request_id: uniqueId('req'),
          phase_at_request: 'active_ai',
          aiProcessed: false,
        };
        await seedUserMessage({ ...scenario, messageId, message });

        await withFetchStub(
          stubFetchSuccess(
            buildAiResponse({
              text: 'I can help with account creation. What error do you see?',
              uiAction: 'free_text_reply',
              intent: 'support',
            })
          ),
          async () => {
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
          }
        );

        await assertSingleReplyForSource({ ...scenario, sourceMessageId: messageId });
        await assertSourceProcessingMarkers({ ...scenario, messageId, expectedProcessedBy: 'ai' });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'post_llm_recheck_skips_when_owner_changes_before_write',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const messageId = uniqueId('msg_owner_change');
        const message = {
          isUser: true,
          text: 'can you help me?',
          timestamp: nowMs(),
          intent: 'support',
          ui_action: 'free_text_reply',
          action: 'free_text_reply',
          event_type: 'post_greeting_user_message',
          selected_lane: 'support',
          request_id: uniqueId('req'),
          phase_at_request: 'active_ai',
          aiProcessed: false,
        };
        await seedUserMessage({ ...scenario, messageId, message });

        await withFetchStub(
          stubFetchDeferred({
            beforeResolve: async () => {
              await rtdb.ref(`widget_sessions/${scenario.widgetId}/${scenario.sessionId}`).update({
                ownerType: 'queue',
                status: 'open',
                handoverState: 'none',
                aiPaused: false,
                ownershipUpdatedAt: nowMs(),
              });
            },
            payload: buildAiResponse({
              text: 'Sure, here is help.',
              uiAction: 'free_text_reply',
              intent: 'support',
            }),
          }),
          async () => {
            await invokeOnNewMessageRun({ ...scenario, messageId, message });
          }
        );

        await assertNoReplyForSource({ ...scenario, sourceMessageId: messageId });
        const source = await assertSourceProcessingMarkers({
          ...scenario,
          messageId,
          expectedProcessedBy: 'ai_skipped_owner_recheck',
          expectSkipReason: true,
        });
        assert.equal(source.aiSkipReason, 'owner_queue');
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'post_llm_recheck_skips_for_human_owned_pending_resolved_states',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const variants = [
          {
            name: 'human_owned',
            mutate: {
              ownerType: 'agent',
              ownerId: 'agent_123',
              status: 'open',
              handoverState: 'human_engaged',
              aiPaused: true,
              ownershipUpdatedAt: nowMs(),
              statusUpdatedAt: nowMs(),
            },
            expectedReason: 'owner_agent',
          },
          {
            name: 'handoff_pending',
            mutate: {
              ownerType: 'ai',
              ownerId: null,
              status: 'waiting_on_team',
              handoverState: 'queued_for_human',
              aiPaused: false,
              ownershipUpdatedAt: nowMs(),
              statusUpdatedAt: nowMs(),
            },
            expectedReason: 'handoff_pending',
          },
          {
            name: 'resolved',
            mutate: {
              ownerType: 'none',
              ownerId: null,
              status: 'resolved',
              handoverState: 'none',
              aiPaused: false,
              ownershipUpdatedAt: nowMs(),
              statusUpdatedAt: nowMs(),
            },
            expectedReason: 'resolved',
          },
        ];

        for (const variant of variants) {
          await rtdb.ref(`widget_sessions/${scenario.widgetId}/${scenario.sessionId}`).update({
            ownerType: 'ai',
            ownerId: null,
            status: 'open',
            handoverState: 'none',
            aiPaused: false,
            ownershipUpdatedAt: nowMs(),
            statusUpdatedAt: nowMs(),
          });

          const messageId = uniqueId(`msg_${variant.name}`);
          const message = {
            isUser: true,
            text: 'need help',
            timestamp: nowMs(),
            intent: 'support',
            ui_action: 'free_text_reply',
            action: 'free_text_reply',
            event_type: 'post_greeting_user_message',
            selected_lane: 'support',
            request_id: uniqueId('req'),
            phase_at_request: 'active_ai',
            aiProcessed: false,
          };
          await seedUserMessage({ ...scenario, messageId, message });

          await withFetchStub(
            stubFetchDeferred({
              beforeResolve: async () => {
                await rtdb.ref(`widget_sessions/${scenario.widgetId}/${scenario.sessionId}`).update(variant.mutate);
              },
              payload: buildAiResponse({
                text: 'Here is help.',
                uiAction: 'free_text_reply',
                intent: 'support',
              }),
            }),
            async () => {
              await invokeOnNewMessageRun({ ...scenario, messageId, message });
            }
          );

          await assertNoReplyForSource({ ...scenario, sourceMessageId: messageId });
          const source = await assertSourceProcessingMarkers({
            ...scenario,
            messageId,
            expectedProcessedBy: 'ai_skipped_owner_recheck',
            expectSkipReason: true,
          });
          assert.equal(source.aiSkipReason, variant.expectedReason);
        }
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  cases.push({
    name: 'handoff_branching_policy_level_gating',
    run: async () => {
      const scenario = await makeBaseScenario();
      try {
        const explicitMessageId = uniqueId('msg_explicit_handoff');
        const explicitMessage = {
          isUser: true,
          text: 'Talk to human',
          timestamp: nowMs(),
          intent: 'support',
          ui_action: 'offer_choices',
          action: 'offer_choices',
          optionValue: 'talk_to_human',
          event_type: 'triage_option_selected',
          selected_lane: 'support',
          selected_subtopic: 'support_account_access',
          request_id: uniqueId('req'),
          phase_at_request: 'active_ai',
          aiProcessed: false,
        };
        await seedUserMessage({ ...scenario, messageId: explicitMessageId, message: explicitMessage });

        const handoffLikeResponse = buildAiResponse({
          text: 'Connecting you with a human agent now. One moment!',
          uiAction: 'show_handoff_form',
          intent: 'handoff',
          handoffStarted: true,
          extra: {
            showEmailInput: true,
            showReasonInput: true,
          },
        });

        await withFetchStub(stubFetchSuccess(handoffLikeResponse), async () => {
          await invokeOnNewMessageRun({ ...scenario, messageId: explicitMessageId, message: explicitMessage });
        });

        const explicitReply = await assertSingleReplyForSource({
          ...scenario,
          sourceMessageId: explicitMessageId,
        });
        assert.ok(
          HANDOFF_ACTIONS.has(String(explicitReply.ui_action || '')) || explicitReply.handoff_started === true,
          'Explicit handoff intent should stay in handoff path'
        );
        await assertSourceProcessingMarkers({
          ...scenario,
          messageId: explicitMessageId,
          expectedProcessedBy: 'ai',
        });

        const starterMessageId = uniqueId('msg_starter_nonexplicit');
        const starterMessage = buildStarterMessageFixture({
          text: 'Support',
          optionValue: 'support',
          selectedLane: 'support',
          requestId: uniqueId('req'),
          phaseAtRequest: 'lane_selected',
          eventType: 'starter_topic_selected',
        });
        await seedUserMessage({ ...scenario, messageId: starterMessageId, message: starterMessage });

        await withFetchStub(stubFetchSuccess(handoffLikeResponse), async () => {
          await invokeOnNewMessageRun({ ...scenario, messageId: starterMessageId, message: starterMessage });
        });

        const starterReply = await assertSingleReplyForSource({
          ...scenario,
          sourceMessageId: starterMessageId,
        });
        assert.equal(starterReply.ui_action, 'offer_choices');
        assert.equal(Boolean(starterReply.handoff_started), false);
        assertNoTopLevelStarterOptions(starterReply);

        await assertSourceProcessingMarkers({
          ...scenario,
          messageId: starterMessageId,
          expectedProcessedBy: 'ai',
        });
      } finally {
        await cleanupScenario(scenario);
      }
    },
  });

  return cases;
};

const runGroup = async (label, cases) => {
  console.log(`\n${label}`);
  let passed = 0;
  const failures = [];

  for (const testCase of cases) {
    const startedAt = nowMs();
    try {
      await testCase.run();
      passed += 1;
      const elapsed = nowMs() - startedAt;
      console.log(`  ✓ ${testCase.name} (${elapsed}ms)`);
    } catch (error) {
      const elapsed = nowMs() - startedAt;
      console.error(`  ✗ ${testCase.name} (${elapsed}ms)`);
      console.error(`    ${error?.stack || error}`);
      failures.push({ name: testCase.name, error });
    }
  }

  console.log(`\n${label} summary: ${passed}/${cases.length} passed`);

  return {
    label,
    total: cases.length,
    passed,
    failures,
  };
};

const shutdownAndExit = async (code) => {
  const apps = getApps();
  await Promise.all(apps.map((app) => app.delete().catch(() => {})));
  process.exit(code);
};

const main = async () => {
  console.log('assistant-policy-emulator-integration start');
  console.log(`Using FIRESTORE_EMULATOR_HOST=${firestoreHost}`);
  console.log(`Using FIREBASE_DATABASE_EMULATOR_HOST=${rtdbHost}`);
  console.log(`Using projectId=${projectId}`);

  const policyCases = await runPolicyCases();
  const ownershipCases = await runOwnershipRaceCases();

  const groupResults = [];
  groupResults.push(await runGroup('POLICY CASES', policyCases));
  groupResults.push(await runGroup('OWNERSHIP/RACE CASES', ownershipCases));

  const total = groupResults.reduce((sum, item) => sum + item.total, 0);
  const passed = groupResults.reduce((sum, item) => sum + item.passed, 0);
  const failed = total - passed;

  console.log('\nOVERALL SUMMARY');
  console.log(`  Passed: ${passed}`);
  console.log(`  Failed: ${failed}`);
  console.log(`  Total: ${total}`);

  await shutdownAndExit(failed > 0 ? 1 : 0);
};

main().catch((error) => {
  console.error('assistant-policy-emulator-integration fatal error');
  console.error(error?.stack || error);
  shutdownAndExit(1).catch(() => process.exit(1));
});
