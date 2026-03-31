import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { HttpsError } from 'firebase-functions/v1/https';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getDatabase, ServerValue } from 'firebase-admin/database';
import fetch from 'node-fetch';
import { createLogger } from './utils/logger';
import { writeOpsEvent } from './ops-events';
import { applySessionTransition } from './lifecycle-transitions';
import { normalizeCanonicalSessionState } from './lifecycle-contract';

try {
  initializeApp();
} catch (error) {
  // App already initialized
}

const db = getFirestore();
let rtdbInstance: ReturnType<typeof getDatabase> | null = null;
const getRtdb = () => {
  if (!rtdbInstance) {
    rtdbInstance = getDatabase();
  }
  return rtdbInstance;
};
const logger = createLogger('RulesEngine');

type RuleCondition = {
  type: string;
  value?: any;
};

type RuleAction = {
  type: string;
  value?: any;
};

type RuleDoc = {
  name?: string;
  enabled?: boolean;
  priority?: number;
  triggerType?: string;
  conditions?: RuleCondition[];
  actions?: RuleAction[];
};

type RuleEvaluationContext = {
  teamId: string;
  conversationId: string;
  eventId: string;
  widgetId: string | null;
  sessionId: string | null;
  conversation: Record<string, any>;
  payload: Record<string, any>;
  getSessionData: () => Promise<any | null>;
  getMessageText: () => Promise<string | null>;
  getWidgetDoc: () => Promise<any | null>;
};

type SlackAlert = {
  text: string;
  channelId?: string;
  throttleMinutes: number;
};

type ActionPlanEntry = {
  type: string;
  willRun: boolean;
  reason?: string;
};

type ActionPlan = {
  actions: ActionPlanEntry[];
  updates: Record<string, any>;
  updatedFields: Set<string>;
  noteMessages: string[];
  slackAlerts: SlackAlert[];
  transitions: TransitionPlan[];
  sessionData: any | null;
};

type TransitionPlan = {
  action: 'assign_agent' | 'set_waiting_on_customer' | 'set_waiting_on_team' | 'resolve' | 'reopen';
  actorType: 'system';
  actorId: string;
  source: string;
  reason: string;
  idempotencyKey: string;
  payload: Record<string, any>;
  postUpdates: Record<string, any>;
  postUpdatedFields: string[];
};

const DEFAULT_PRIORITY = 100;
const AUTOMATION_TTL_MS = 60 * 1000;
const AUTOMATION_ACTOR_ID = 'automation';

const normalizeString = (value: any) => String(value || '').trim().toLowerCase();

const normalizeRuleLifecycleStatus = (value: unknown): 'open' | 'waiting_on_customer' | 'waiting_on_team' | 'resolved' | '' => {
  const normalized = normalizeString(value);
  if (!normalized) return '';
  if (normalized === 'open' || normalized === 'active' || normalized === 'new') return 'open';
  if (normalized === 'waiting_on_customer' || normalized === 'waiting_customer') return 'waiting_on_customer';
  if (
    normalized === 'waiting_on_team' ||
    normalized === 'waiting_internal' ||
    normalized === 'pending' ||
    normalized === 'agent_requested' ||
    normalized === 'in_queue' ||
    normalized === 'assigned_pending'
  ) {
    return 'waiting_on_team';
  }
  if (normalized === 'resolved' || normalized === 'closed' || normalized === 'ended') return 'resolved';
  return '';
};

const getSlackTokenForTeam = async (teamId: string, teamData?: Record<string, any>) => {
  if (teamData?.slack_connection_id) {
    const connSnap = await db.collection('connections').doc(teamData.slack_connection_id).get();
    if (connSnap.exists) {
      const conn = connSnap.data() || {};
      if (conn.provider === 'slack' && conn.teamId === teamId && conn.access_token) {
        return String(conn.access_token);
      }
    }
  }

  const connQuery = await db
    .collection('connections')
    .where('provider', '==', 'slack')
    .where('teamId', '==', teamId)
    .orderBy('createdAt', 'desc')
    .limit(1)
    .get();
  if (!connQuery.empty) {
    const conn = connQuery.docs[0].data() || {};
    if (conn.access_token) {
      return String(conn.access_token);
    }
  }

  return null;
};

const parseTagValues = (value: any): string[] => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry || '').trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  if (typeof value === 'object') {
    const raw = value.tags ?? value.tag ?? value.value;
    return parseTagValues(raw);
  }
  return [];
};

const parseConditionValue = (value: any): string => {
  if (value === null || value === undefined) return '';
  return String(value).trim();
};

const getTriggerCandidates = (eventType: string, payload: Record<string, any>) => {
  const triggers = new Set<string>();
  if (eventType) triggers.add(eventType);

  if (eventType === 'message.created') {
    const sender = normalizeString(payload.sender);
    if (sender === 'visitor') {
      triggers.add('customer.message');
    }
  }

  return Array.from(triggers);
};

const buildBusinessHoursCheck = (
  schedule: Array<{ days?: number[]; start?: string; end?: string }>,
  timezone: string
) => {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || 'UTC',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const parts = formatter.formatToParts(now);
  const weekday = parts.find((part) => part.type === 'weekday')?.value || '';
  const hour = parseInt(parts.find((part) => part.type === 'hour')?.value || '0', 10);
  const minute = parseInt(parts.find((part) => part.type === 'minute')?.value || '0', 10);

  const dayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6
  };
  const dayZero = dayMap[weekday] ?? now.getUTCDay();
  const dayIso = dayZero === 0 ? 7 : dayZero;
  const minutesNow = hour * 60 + minute;

  const parsedSchedule = Array.isArray(schedule) ? schedule : [];
  if (parsedSchedule.length === 0) return false;

  return parsedSchedule.some((slot) => {
    const days = Array.isArray(slot.days) ? slot.days : [];
    const dayMatches = days.includes(dayZero) || days.includes(dayIso);
    if (!dayMatches) return false;

    const [startHour, startMinute] = String(slot.start || '00:00')
      .split(':')
      .map((part) => parseInt(part, 10));
    const [endHour, endMinute] = String(slot.end || '23:59')
      .split(':')
      .map((part) => parseInt(part, 10));
    const startMinutes = (startHour || 0) * 60 + (startMinute || 0);
    const endMinutes = (endHour || 0) * 60 + (endMinute || 0);

    if (endMinutes < startMinutes) {
      return minutesNow >= startMinutes || minutesNow <= endMinutes;
    }

    return minutesNow >= startMinutes && minutesNow <= endMinutes;
  });
};

const assertTeamMember = async (uid: string, teamId: string) => {
  const memberDoc = await db.collection('teamMembers').doc(uid).get();
  if (!memberDoc.exists) {
    throw new HttpsError('permission-denied', 'Not a team member');
  }
  const data = memberDoc.data();
  if (!data?.teamId || data.teamId !== teamId) {
    throw new HttpsError('permission-denied', 'Not a team member');
  }
  if (data?.status && data.status !== 'active') {
    throw new HttpsError('permission-denied', 'Team membership inactive');
  }
};

const evaluateRuleCondition = async (
  condition: RuleCondition,
  context: RuleEvaluationContext
) => {
  const type = normalizeString(condition.type);
  const value = condition.value;
  const { teamId, conversation, widgetId, getSessionData, getMessageText, getWidgetDoc } =
    context;

  if (!type) return false;

  switch (type) {
    case 'channel_is': {
      const sessionData = await getSessionData();
      const channel = normalizeString(conversation.channel || sessionData?.channel);
      const expected = normalizeString(value);
      return channel.length > 0 && channel === expected;
    }
    case 'widget_id_is': {
      const expected = parseConditionValue(value);
      return !!widgetId && widgetId === expected;
    }
    case 'page_url_contains': {
      const sessionData = await getSessionData();
      const pageUrl =
        sessionData?.page_url ||
        sessionData?.pageUrl ||
        sessionData?.last_page_url ||
        conversation?.visitor?.url ||
        '';
      const expected = normalizeString(value);
      return normalizeString(pageUrl).includes(expected);
    }
    case 'customer_email_contains': {
      const sessionData = await getSessionData();
      const email =
        conversation?.visitor?.email ||
        sessionData?.visitor?.email ||
        '';
      const expected = normalizeString(value);
      return normalizeString(email).includes(expected);
    }
    case 'has_tag': {
      const sessionData = await getSessionData();
      const tags = Array.isArray(sessionData?.tags)
        ? sessionData?.tags
        : Array.isArray(conversation?.tags)
          ? conversation?.tags
          : [];
      const expected = normalizeString(value);
      return tags.some((tag: string) => normalizeString(tag) === expected);
    }
    case 'message_contains': {
      const text = await getMessageText();
      if (!text) return false;
      const expected = normalizeString(value);
      return normalizeString(text).includes(expected);
    }
    case 'business_hours': {
      const mode =
        normalizeString(typeof value === 'object' ? value.mode : value) ||
        'in';
      const widgetDoc = await getWidgetDoc();
      const availability = widgetDoc?.routing?.availability || {};
      const schedule =
        value?.schedule ||
        availability?.schedule ||
        [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' }];
      const timezone =
        value?.timezone ||
        availability?.timezone ||
        'UTC';
      const isInHours = buildBusinessHoursCheck(schedule, timezone);
      return mode === 'out' ? !isInHours : isInHours;
    }
    case 'assigned_is_empty': {
      const sessionData = await getSessionData();
      const assigned = sessionData?.assignedUserId || conversation?.assignedUserId;
      const expected = value === false ? false : true;
      return expected ? !assigned : !!assigned;
    }
    case 'lifecycle_status_is': {
      const sessionData = await getSessionData();
      const canonicalStatus = sessionData
        ? normalizeCanonicalSessionState(sessionData).status
        : normalizeRuleLifecycleStatus(conversation?.status || conversation?.lifecycleStatus);
      const expected = normalizeRuleLifecycleStatus(value);
      return canonicalStatus.length > 0 && expected.length > 0 && canonicalStatus === expected;
    }
    case 'status_is': {
      const sessionData = await getSessionData();
      const canonicalStatus = sessionData
        ? normalizeCanonicalSessionState(sessionData).status
        : normalizeRuleLifecycleStatus(conversation?.status || conversation?.lifecycleStatus);
      const expected = normalizeRuleLifecycleStatus(value);
      return canonicalStatus.length > 0 && expected.length > 0 && canonicalStatus === expected;
    }
    default:
      logger.warn('Unknown rule condition type', { teamId, type });
      return false;
  }
};

const buildRuleActionPlan = async (
  context: RuleEvaluationContext,
  ruleId: string,
  rule: RuleDoc
): Promise<ActionPlan> => {
  const { teamId, eventId, widgetId, sessionId, getSessionData } = context;
  const actions: ActionPlanEntry[] = [];
  const updates: Record<string, any> = {};
  const updatedFields = new Set<string>();
  const noteMessages: string[] = [];
  const slackAlerts: SlackAlert[] = [];
  const transitions: TransitionPlan[] = [];

  if (!widgetId || !sessionId) {
    return {
      actions: (rule.actions || []).map((action) => ({
        type: normalizeString(action.type),
        willRun: false,
        reason: 'missing widget/session'
      })),
      updates,
      updatedFields,
      noteMessages,
      slackAlerts,
      transitions,
      sessionData: null
    };
  }

  const sessionData = await getSessionData();
  const sessionPath = (suffix: string) =>
    `widget_sessions/${widgetId}/${sessionId}/${suffix}`;

  for (const action of rule.actions || []) {
    const actionType = normalizeString(action.type);
    switch (actionType) {
      case 'assign_user': {
        const userId =
          action.value?.userId ||
          action.value?.user_id ||
          action.value ||
          null;
        if (!userId) {
          logger.warn('Assign action missing userId', { teamId, ruleId });
          actions.push({ type: actionType, willRun: false, reason: 'missing userId' });
          break;
        }
        const alreadyAssigned =
          sessionData?.assignedUserId === userId &&
          sessionData?.assignmentPending === true &&
          (sessionData?.ownerId === userId || sessionData?.agentId === userId || sessionData?.ownerType === 'agent');
        if (alreadyAssigned) {
          actions.push({ type: actionType, willRun: false, reason: 'already assigned' });
          break;
        }
        const assignmentReason = action.value?.reason || rule.name || 'Rule automation';
        transitions.push({
          action: 'assign_agent',
          actorType: 'system',
          actorId: AUTOMATION_ACTOR_ID,
          source: 'rules_engine.assign_user',
          reason: assignmentReason,
          idempotencyKey: `rule_assign:${teamId}:${widgetId}:${sessionId}:${ruleId}:${eventId}:${userId}`,
          payload: { assigneeUserId: userId },
          postUpdates: {
            [sessionPath('assignedUserId')]: userId,
            [sessionPath('assignedBy')]: AUTOMATION_ACTOR_ID,
            [sessionPath('assignedByName')]: 'Automation',
            [sessionPath('assignedByAI')]: true,
            [sessionPath('assignmentReason')]: assignmentReason,
            [sessionPath('assignmentPending')]: true,
            [sessionPath('assignedAt')]: ServerValue.TIMESTAMP,
            [sessionPath('lastAssignmentRequestId')]: `rule:${ruleId}:${eventId}`
          },
          postUpdatedFields: ['assignedUserId', 'assignmentPending']
        });
        actions.push({ type: actionType, willRun: true });
        break;
      }
      case 'add_tag': {
        const newTags = parseTagValues(action.value);
        if (newTags.length === 0) {
          actions.push({ type: actionType, willRun: false, reason: 'no tags' });
          break;
        }
        const existingTags = Array.isArray(sessionData?.tags)
          ? sessionData?.tags
          : [];
        const merged = Array.from(new Set([...existingTags, ...newTags]));
        if (merged.length === existingTags.length) {
          actions.push({ type: actionType, willRun: false, reason: 'already tagged' });
          break;
        }
        updates[sessionPath('tags')] = merged;
        updatedFields.add('tags');
        actions.push({ type: actionType, willRun: true });
        break;
      }
      case 'set_lifecycle_status': {
        const requestedStatus =
          action.value?.status ||
          action.value?.lifecycleStatus ||
          action.value ||
          null;
        const canonicalTarget = normalizeRuleLifecycleStatus(requestedStatus);
        if (!canonicalTarget) {
          actions.push({ type: actionType, willRun: false, reason: 'missing status' });
          break;
        }
        const currentCanonical = normalizeCanonicalSessionState(sessionData || {}).status;
        if (currentCanonical === canonicalTarget) {
          actions.push({ type: actionType, willRun: false, reason: 'already set' });
          break;
        }

        let transitionAction:
          | 'set_waiting_on_customer'
          | 'set_waiting_on_team'
          | 'resolve'
          | 'reopen'
          | null = null;

        if (canonicalTarget === 'waiting_on_customer') {
          transitionAction = 'set_waiting_on_customer';
        } else if (canonicalTarget === 'waiting_on_team') {
          transitionAction = 'set_waiting_on_team';
        } else if (canonicalTarget === 'resolved') {
          transitionAction = 'resolve';
        } else if (canonicalTarget === 'open' && currentCanonical === 'resolved') {
          transitionAction = 'reopen';
        }

        if (!transitionAction) {
          actions.push({ type: actionType, willRun: false, reason: 'unsupported status transition' });
          break;
        }

        transitions.push({
          action: transitionAction,
          actorType: 'system',
          actorId: AUTOMATION_ACTOR_ID,
          source: 'rules_engine.set_lifecycle_status',
          reason: `rule_set_status:${canonicalTarget}`,
          idempotencyKey: `rule_status:${teamId}:${widgetId}:${sessionId}:${ruleId}:${eventId}:${canonicalTarget}`,
          payload: {},
          postUpdates: {
            [sessionPath('statusChangedBy')]: AUTOMATION_ACTOR_ID,
            [sessionPath('statusChangedAt')]: ServerValue.TIMESTAMP
          },
          postUpdatedFields: ['statusChangedBy', 'statusChangedAt']
        });

        actions.push({ type: actionType, willRun: true });
        break;
      }
      case 'snooze': {
        const hours = Number(action.value?.hours ?? action.value?.hour ?? 0);
        const minutes = Number(action.value?.minutes ?? action.value?.minute ?? 0);
        let snoozeUntil = Number(action.value?.until ?? action.value?.timestamp ?? 0);
        if (!snoozeUntil) {
          const durationMs =
            (Number.isFinite(hours) ? hours * 60 : 0) * 60 * 1000 +
            (Number.isFinite(minutes) ? minutes * 60 : 0) * 1000;
          if (durationMs > 0) {
            snoozeUntil = Date.now() + durationMs;
          }
        }
        if (!snoozeUntil) {
          actions.push({ type: actionType, willRun: false, reason: 'missing snooze time' });
          break;
        }
        if (sessionData?.snoozeUntil === snoozeUntil) {
          actions.push({ type: actionType, willRun: false, reason: 'already snoozed' });
          break;
        }
        updates[sessionPath('snoozeUntil')] = snoozeUntil;
        updates[sessionPath('snoozedBy')] = AUTOMATION_ACTOR_ID;
        updatedFields.add('snoozeUntil');
        actions.push({ type: actionType, willRun: true });
        break;
      }
      case 'slack_alert': {
        const text =
          action.value?.text ||
          action.value?.message ||
          action.value ||
          null;
        if (!text) {
          actions.push({ type: actionType, willRun: false, reason: 'missing text' });
          break;
        }
        const throttleMinutesRaw =
          action.value?.throttleMinutes ??
          action.value?.throttle_min ??
          action.value?.throttle;
        const throttleMinutes = Math.max(
          1,
          Number.isFinite(Number(throttleMinutesRaw)) ? Number(throttleMinutesRaw) : 2
        );
        slackAlerts.push({
          text: String(text),
          channelId: action.value?.channelId || action.value?.channel_id,
          throttleMinutes
        });
        actions.push({ type: actionType, willRun: true });
        break;
      }
      case 'add_note': {
        const text =
          action.value?.text ||
          action.value?.note ||
          action.value ||
          null;
        if (!text) {
          actions.push({ type: actionType, willRun: false, reason: 'missing note' });
          break;
        }
        const normalized = String(text).trim();
        if (!normalized) {
          actions.push({ type: actionType, willRun: false, reason: 'empty note' });
          break;
        }
        noteMessages.push(normalized);
        updatedFields.add('note');
        actions.push({ type: actionType, willRun: true });
        break;
      }
      default:
        logger.warn('Unknown rule action type', { teamId, actionType, ruleId });
        actions.push({ type: actionType || 'unknown', willRun: false });
    }
  }

  return {
    actions,
    updates,
    updatedFields,
    noteMessages,
    slackAlerts,
    transitions,
    sessionData
  };
};

const buildConditionDetail = async (
  condition: RuleCondition,
  context: RuleEvaluationContext,
  passed: boolean
) => {
  const type = normalizeString(condition.type);
  const expected = parseConditionValue(condition.value);

  if (type === 'message_contains') {
    const text = await context.getMessageText();
    if (!text) return 'No message available';
    return passed ? `Matched "${expected}"` : `Did not match "${expected}"`;
  }

  if (type === 'page_url_contains') {
    const sessionData = await context.getSessionData();
    const pageUrl =
      sessionData?.page_url ||
      sessionData?.pageUrl ||
      sessionData?.last_page_url ||
      context.conversation?.visitor?.url ||
      '';
    if (!pageUrl) return 'No page URL available';
    return passed ? `Matched "${expected}"` : `Did not match "${expected}"`;
  }

  if (type === 'customer_email_contains') {
    const sessionData = await context.getSessionData();
    const email =
      context.conversation?.visitor?.email ||
      sessionData?.visitor?.email ||
      '';
    if (!email) return 'No email available';
    return passed ? `Matched "${expected}"` : `Did not match "${expected}"`;
  }

  return undefined;
};

export const runConversationRules = onDocumentCreated(
  'teams/{teamId}/conversation_events/{eventId}',
  async (event) => {
    const snapshot = (event.data as any)?.after ?? (event.data as any);
    if (!snapshot) return null;

    const data = snapshot.data() || {};
    const { teamId, eventId } = event.params;
    const eventType = String(data.eventType || '');
    if (!teamId || !eventType) return null;

    const payload = (data.payload || {}) as Record<string, any>;
    if (payload.automationRunId) {
      logger.info('Skipping automation-generated event', { teamId, eventId, eventType });
      return null;
    }

    const triggerCandidates = getTriggerCandidates(eventType, payload);
    if (triggerCandidates.length === 0) return null;

    const conversationId = data.conversationId || null;
    if (!conversationId) return null;

    const conversationRef = db
      .collection('teams')
      .doc(teamId)
      .collection('conversations')
      .doc(conversationId);
    const conversationSnap = await conversationRef.get();
    const conversation = conversationSnap.exists ? conversationSnap.data() || {} : {};

    const widgetId = data.widgetId || conversation.widgetId || null;
    const sessionId = data.sessionId || conversation.lastSessionId || conversation.sessionId || null;

    let sessionDataPromise: Promise<any | null> | null = null;
    const getSessionData = async () => {
      if (!widgetId || !sessionId) return null;
      if (!sessionDataPromise) {
        sessionDataPromise = getRtdb()
          .ref(`widget_sessions/${widgetId}/${sessionId}`)
          .get()
          .then((snap) => (snap.exists() ? snap.val() : null))
          .catch((error) => {
            logger.warn('Failed to load session data', { teamId, widgetId, sessionId, error });
            return null;
          });
      }
      return sessionDataPromise;
    };

    let messageTextPromise: Promise<string | null> | null = null;
    const getMessageText = async () => {
      if (!widgetId || !sessionId) return null;
      const messageId = payload.messageId;
      if (!messageId) return null;
      if (!messageTextPromise) {
        messageTextPromise = getRtdb()
          .ref(`widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
          .get()
          .then((snap) => {
            if (!snap.exists()) return null;
            const msg = snap.val() || {};
            const text = typeof msg.text === 'string' ? msg.text : '';
            return text.trim() || null;
          })
          .catch((error) => {
            logger.warn('Failed to load message text', { teamId, widgetId, sessionId, messageId, error });
            return null;
          });
      }
      return messageTextPromise;
    };

    let widgetDocPromise: Promise<any | null> | null = null;
    const getWidgetDoc = async () => {
      if (!widgetId) return null;
      if (!widgetDocPromise) {
        widgetDocPromise = db
          .collection('widgets')
          .doc(widgetId)
          .get()
          .then((snap) => (snap.exists ? snap.data() || null : null))
          .catch((error) => {
            logger.warn('Failed to load widget config', { teamId, widgetId, error });
            return null;
          });
      }
      return widgetDocPromise;
    };

    const ruleContext: RuleEvaluationContext = {
      teamId,
      conversationId,
      eventId,
      widgetId,
      sessionId,
      conversation,
      payload,
      getSessionData,
      getMessageText,
      getWidgetDoc
    };

    const rulesRef = db.collection('teams').doc(teamId).collection('rules');
    let rulesQuery = rulesRef.where('enabled', '==', true);
    if (triggerCandidates.length === 1) {
      rulesQuery = rulesQuery.where('triggerType', '==', triggerCandidates[0]);
    } else {
      rulesQuery = rulesQuery.where('triggerType', 'in', triggerCandidates);
    }

    const rulesSnap = await rulesQuery.get();
    if (rulesSnap.empty) return null;

    const rules = rulesSnap.docs
      .map((doc) => ({ id: doc.id, ...(doc.data() as RuleDoc) }))
      .filter((rule) => rule.triggerType && rule.actions && rule.actions.length > 0)
      .sort(
        (a, b) =>
          (a.priority ?? DEFAULT_PRIORITY) - (b.priority ?? DEFAULT_PRIORITY)
      );

    const applyActions = async (ruleId: string, rule: RuleDoc) => {
      if (!widgetId || !sessionId) {
        logger.warn('Missing widget/session for rule actions', { teamId, conversationId, ruleId });
        return { updated: false };
      }
      const plan = await buildRuleActionPlan(ruleContext, ruleId, rule);
      const { updates, updatedFields, noteMessages, slackAlerts, transitions, sessionData } = plan;
      const sessionPath = (suffix: string) =>
        `widget_sessions/${widgetId}/${sessionId}/${suffix}`;
      let transitionApplied = false;

      for (const transition of transitions) {
        const result = await applySessionTransition({
          widgetId,
          sessionId,
          action: transition.action,
          actorType: transition.actorType,
          actorId: transition.actorId,
          source: transition.source,
          reason: transition.reason,
          idempotencyKey: transition.idempotencyKey,
          payload: transition.payload
        });

        if (result.requestStatus === 'rejected') {
          logger.warn('Rules engine transition rejected', {
            teamId,
            widgetId,
            sessionId,
            ruleId,
            action: transition.action,
            errorCode: result.errorCode,
            errorMessage: result.errorMessage
          });
          continue;
        }

        transitionApplied = true;
        Object.assign(updates, transition.postUpdates);
        for (const field of transition.postUpdatedFields) {
          updatedFields.add(field);
        }
      }

      if (Object.keys(updates).length > 0 || noteMessages.length > 0) {
        updates[sessionPath('automation')] = {
          runId: `${eventId}:${ruleId}`,
          ruleId,
          triggerEventId: eventId,
          fields: Array.from(updatedFields),
          createdAt: ServerValue.TIMESTAMP,
          expiresAt: Date.now() + AUTOMATION_TTL_MS
        };
        await getRtdb().ref().update(updates);
      }

      if (noteMessages.length > 0) {
        const messagesRef = getRtdb().ref(`widget_sessions/${widgetId}/${sessionId}/messages`);
        const visitorUid = sessionData?.visitorUid || 'unknown';
        await Promise.all(
          noteMessages.map((text) =>
            messagesRef.push({
              text,
              isUser: false,
              sender: 'bot',
              isInternal: true,
              timestamp: ServerValue.TIMESTAMP,
              visitorUid,
              automationRuleId: ruleId,
              automationRunId: `${eventId}:${ruleId}`
            })
          )
        );
      }

      if (slackAlerts.length > 0) {
        const teamSnap = await db.collection('teams').doc(teamId).get();
        const teamData = teamSnap.exists ? teamSnap.data() || {} : {};
        const token = await getSlackTokenForTeam(teamId, teamData);
        const defaultChannel = teamData.slack_channel_id || null;
        if (token && (defaultChannel || slackAlerts.some((alert) => alert.channelId))) {
          await Promise.all(
            slackAlerts.map(async (alert) => {
              const channel = alert.channelId || defaultChannel;
              if (!channel) return;
              const bucket = Math.floor(
                Date.now() / (alert.throttleMinutes * 60 * 1000)
              );
              const dedupeKey = `slack:${ruleId}:${conversationId}:${channel}:${bucket}`;
              const dedupeRef = db
                .collection('teams')
                .doc(teamId)
                .collection('rule_alerts')
                .doc(dedupeKey);
              try {
                await dedupeRef.create({
                  ruleId,
                  conversationId,
                  channelId: channel,
                  throttleMinutes: alert.throttleMinutes,
                  createdAt: FieldValue.serverTimestamp(),
                  expiresAt: new Date(Date.now() + alert.throttleMinutes * 60 * 1000)
                });
              } catch (error: any) {
                const code = error?.code || error?.details;
                if (code === 6 || code === 'already-exists') {
                  return;
                }
                logger.warn('Slack alert dedupe failed', { teamId, dedupeKey, error });
              }
              const response = await fetch('https://slack.com/api/chat.postMessage', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ channel, text: alert.text })
              });
              try {
                const body = (await response.json()) as { ok?: boolean; error?: string };
                if (!body?.ok) {
                  logger.warn('Slack alert failed', {
                    teamId,
                    channel,
                    error: body?.error || 'unknown'
                  });
                }
              } catch (error) {
                logger.warn('Slack alert response parse failed', { teamId, channel, error });
              }
            })
          );
        } else {
          logger.warn('Slack alert skipped (missing token or channel)', {
            teamId,
            hasToken: !!token,
            defaultChannel
          });
        }
      }

      return {
        updated: Object.keys(updates).length > 0 || slackAlerts.length > 0 || transitionApplied
      };
    };

    for (const rule of rules) {
      const ruleId = rule.id;
      const runId = `${eventId}__${ruleId}`;
      const runRef = db
        .collection('teams')
        .doc(teamId)
        .collection('rule_runs')
        .doc(runId);

      try {
        await runRef.create({
          ruleId,
          ruleName: rule.name || null,
          triggerType: rule.triggerType || null,
          eventId,
          conversationId,
          status: 'running',
          createdAt: FieldValue.serverTimestamp()
        });
      } catch (error: any) {
        const code = error?.code || error?.details;
        if (code === 6 || code === 'already-exists') {
          continue;
        }
        logger.error('Failed to create rule run record', { teamId, ruleId, error });
        continue;
      }

      try {
        const conditions = Array.isArray(rule.conditions) ? rule.conditions : [];
        let matches = true;
        for (const condition of conditions) {
          const ok = await evaluateRuleCondition(condition, ruleContext);
          if (!ok) {
            matches = false;
            break;
          }
        }

        if (!matches) {
          await runRef.set(
            {
              status: 'skipped',
              completedAt: FieldValue.serverTimestamp()
            },
            { merge: true }
          );
          continue;
        }

        const result = await applyActions(ruleId, rule);

        await runRef.set(
          {
            status: 'completed',
            completedAt: FieldValue.serverTimestamp(),
            updated: result.updated
          },
          { merge: true }
        );

        await rulesRef.doc(ruleId).set(
          {
            lastFiredAt: FieldValue.serverTimestamp(),
            lastFiredEventId: eventId,
            firedCount: FieldValue.increment(1)
          },
          { merge: true }
        );
      } catch (error) {
        logger.error('Rule execution failed', { teamId, ruleId, error });
        await writeOpsEvent({
          teamId,
          type: "rules.error",
          severity: "error",
          source: "rules-engine",
          message: (error as Error)?.message || "Rule execution failed",
          requestId: eventId,
          metadata: { ruleId, eventId }
        });
        await runRef.set(
          {
            status: 'failed',
            completedAt: FieldValue.serverTimestamp(),
            error: String((error as Error)?.message || error)
          },
          { merge: true }
        );
      }
    }

    return null;
  }
);

export const rulesSimulate = onCall({ enforceAppCheck: true }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required');
  }

  const teamId = String(request.data?.teamId || '').trim();
  const ruleId = String(request.data?.ruleId || '').trim();
  const conversationId = String(request.data?.conversationId || '').trim();
  const test = request.data?.test || {};

  if (!teamId || !ruleId || !conversationId) {
    throw new HttpsError('invalid-argument', 'teamId, ruleId, and conversationId are required');
  }

  await assertTeamMember(request.auth.uid, teamId);

  const ruleSnap = await db
    .collection('teams')
    .doc(teamId)
    .collection('rules')
    .doc(ruleId)
    .get();
  if (!ruleSnap.exists) {
    throw new HttpsError('not-found', 'Rule not found');
  }
  const rule = ruleSnap.data() as RuleDoc;

  const conversationSnap = await db
    .collection('teams')
    .doc(teamId)
    .collection('conversations')
    .doc(conversationId)
    .get();
  if (!conversationSnap.exists) {
    throw new HttpsError('not-found', 'Conversation not found');
  }
  const conversation = conversationSnap.data() || {};

  const eventType =
    String(test?.eventType || rule.triggerType || '').trim();
  if (!eventType) {
    throw new HttpsError('invalid-argument', 'eventType is required');
  }

  const payload: Record<string, any> = {};
  if (typeof test?.messageId === 'string') {
    payload.messageId = test.messageId;
  }
  if (typeof test?.sender === 'string') {
    payload.sender = test.sender;
  }
  if (typeof test?.message === 'string') {
    payload.message = test.message;
  }

  const triggerCandidates = getTriggerCandidates(eventType, payload);
  const triggerMatched =
    !!rule.triggerType && triggerCandidates.includes(rule.triggerType);

  const widgetId =
    conversation.widgetId ||
    conversation.widgetID ||
    conversation.widget_id ||
    null;
  const sessionId =
    conversation.lastSessionId ||
    conversation.sessionId ||
    conversation.sessionID ||
    conversation.session_id ||
    null;

  const pageUrlOverride =
    typeof test?.pageUrl === 'string' ? test.pageUrl.trim() : '';

  let sessionDataPromise: Promise<any | null> | null = null;
  const getSessionData = async () => {
    if (!widgetId || !sessionId) return null;
    if (!sessionDataPromise) {
      sessionDataPromise = getRtdb()
        .ref(`widget_sessions/${widgetId}/${sessionId}`)
        .get()
        .then((snap) => {
          if (!snap.exists()) return null;
          const data = snap.val() || {};
          if (pageUrlOverride) {
            return {
              ...data,
              page_url: pageUrlOverride,
              pageUrl: pageUrlOverride,
              last_page_url: pageUrlOverride
            };
          }
          return data;
        })
        .catch((error) => {
          logger.warn('Failed to load session data for simulation', {
            teamId,
            widgetId,
            sessionId,
            error
          });
          return null;
        });
    }
    return sessionDataPromise;
  };

  let messageTextPromise: Promise<string | null> | null = null;
  const getMessageText = async () => {
    if (typeof test?.message === 'string' && test.message.trim().length > 0) {
      return test.message.trim();
    }
    if (!widgetId || !sessionId) return null;
    const messageId = payload.messageId;
    if (!messageId) return null;
    if (!messageTextPromise) {
      messageTextPromise = getRtdb()
        .ref(`widget_sessions/${widgetId}/${sessionId}/messages/${messageId}`)
        .get()
        .then((snap) => {
          if (!snap.exists()) return null;
          const msg = snap.val() || {};
          const text = typeof msg.text === 'string' ? msg.text : '';
          return text.trim() || null;
        })
        .catch((error) => {
          logger.warn('Failed to load message text for simulation', {
            teamId,
            widgetId,
            sessionId,
            messageId,
            error
          });
          return null;
        });
    }
    return messageTextPromise;
  };

  let widgetDocPromise: Promise<any | null> | null = null;
  const getWidgetDoc = async () => {
    if (!widgetId) return null;
    if (!widgetDocPromise) {
      widgetDocPromise = db
        .collection('widgets')
        .doc(widgetId)
        .get()
        .then((snap) => (snap.exists ? snap.data() || null : null))
        .catch((error) => {
          logger.warn('Failed to load widget config for simulation', {
            teamId,
            widgetId,
            error
          });
          return null;
        });
    }
    return widgetDocPromise;
  };

  const ruleContext: RuleEvaluationContext = {
    teamId,
    conversationId,
    eventId: `simulate:${Date.now()}`,
    widgetId,
    sessionId,
    conversation,
    payload,
    getSessionData,
    getMessageText,
    getWidgetDoc
  };

  const conditions = Array.isArray(rule.conditions) ? rule.conditions : [];
  const conditionResults = [];
  for (let index = 0; index < conditions.length; index += 1) {
    const condition = conditions[index];
    const passed = await evaluateRuleCondition(condition, ruleContext);
    const detail = await buildConditionDetail(condition, ruleContext, passed);
    conditionResults.push({
      index,
      type: condition.type || '',
      passed,
      ...(detail ? { detail } : {})
    });
  }

  const enabled = rule.enabled !== false;
  const matched =
    enabled &&
    triggerMatched &&
    conditionResults.every((result) => result.passed);

  const plan =
    rule.actions && rule.actions.length > 0
      ? await buildRuleActionPlan(ruleContext, ruleId, rule)
      : null;

  const actions = (plan?.actions || (rule.actions || []).map((action) => ({
    type: normalizeString(action.type),
    willRun: false
  }))).map((action) => ({
    type: action.type,
    willRun: matched && action.willRun
  }));

  return {
    matched,
    triggerMatched,
    conditions: conditionResults,
    actions,
    dryRun: true
  };
});
