import { onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { writeAuditEvent } from './audit';
import { createLogger } from './utils/logger';

const logger = createLogger('AuditTriggers');

const summarizeChangedKeys = (before: Record<string, any>, after: Record<string, any>) => {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  const changed: string[] = [];
  keys.forEach((key) => {
    const left = JSON.stringify(before?.[key]);
    const right = JSON.stringify(after?.[key]);
    if (left !== right) changed.push(key);
  });
  if (!changed.length) return 'updated';
  const limited = changed.slice(0, 6).join(', ');
  return changed.length > 6 ? `changed: ${limited}…` : `changed: ${limited}`;
};

export const auditRuleWrite = onDocumentWritten(
  'teams/{teamId}/rules/{ruleId}',
  async (event) => {
    const teamId = event.params.teamId as string;
    const ruleId = event.params.ruleId as string;
    const beforeSnap = event.data?.before;
    const afterSnap = event.data?.after;
    const beforeExists = beforeSnap?.exists;
    const afterExists = afterSnap?.exists;
    const actorUserId = event.auth?.uid || null;

    if (!teamId || !ruleId) return;

    if (!beforeExists && afterExists) {
      await writeAuditEvent({
        teamId,
        type: 'rule.created',
        actorUserId,
        targetId: ruleId,
        diffSummary: 'created'
      });
      return;
    }

    if (beforeExists && afterExists) {
      const before = beforeSnap?.data() || {};
      const after = afterSnap?.data() || {};
      await writeAuditEvent({
        teamId,
        type: 'rule.updated',
        actorUserId,
        targetId: ruleId,
        diffSummary: summarizeChangedKeys(before, after)
      });
      return;
    }

    if (beforeExists && !afterExists) {
      await writeAuditEvent({
        teamId,
        type: 'rule.deleted',
        actorUserId,
        targetId: ruleId,
        diffSummary: 'deleted'
      });
    }
  }
);

export const auditWidgetAiStateUpdate = onDocumentUpdated(
  'widgets/{widgetId}',
  async (event) => {
    const before = event.data.before.data() || {};
    const after = event.data.after.data() || {};
    const beforeRouting = before.routing || {};
    const afterRouting = after.routing || {};

    const beforeAiState = beforeRouting.aiState || 'off';
    const afterAiState = afterRouting.aiState || 'off';
    if (beforeAiState === afterAiState) return;

    const teamId =
      after.teamId ||
      after.base?.teamId ||
      before.teamId ||
      before.base?.teamId ||
      null;
    if (!teamId) {
      logger.warn('Missing teamId for widget AI state audit', { widgetId: event.params.widgetId });
      return;
    }

    await writeAuditEvent({
      teamId,
      type: 'ai.state.updated',
      actorUserId: event.auth?.uid || null,
      targetId: event.params.widgetId as string,
      diffSummary: `aiState: ${beforeAiState} -> ${afterAiState}`
    });
  }
);
