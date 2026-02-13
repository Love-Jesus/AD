"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditWidgetAiStateUpdate = exports.auditRuleWrite = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const audit_1 = require("./audit");
const logger_1 = require("./utils/logger");
const logger = (0, logger_1.createLogger)('AuditTriggers');
const summarizeChangedKeys = (before, after) => {
    const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
    const changed = [];
    keys.forEach((key) => {
        const left = JSON.stringify(before?.[key]);
        const right = JSON.stringify(after?.[key]);
        if (left !== right)
            changed.push(key);
    });
    if (!changed.length)
        return 'updated';
    const limited = changed.slice(0, 6).join(', ');
    return changed.length > 6 ? `changed: ${limited}…` : `changed: ${limited}`;
};
exports.auditRuleWrite = (0, firestore_1.onDocumentWritten)('teams/{teamId}/rules/{ruleId}', async (event) => {
    const teamId = event.params.teamId;
    const ruleId = event.params.ruleId;
    const beforeSnap = event.data?.before;
    const afterSnap = event.data?.after;
    const beforeExists = beforeSnap?.exists;
    const afterExists = afterSnap?.exists;
    const actorUserId = event.auth?.uid || null;
    if (!teamId || !ruleId)
        return;
    if (!beforeExists && afterExists) {
        await (0, audit_1.writeAuditEvent)({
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
        await (0, audit_1.writeAuditEvent)({
            teamId,
            type: 'rule.updated',
            actorUserId,
            targetId: ruleId,
            diffSummary: summarizeChangedKeys(before, after)
        });
        return;
    }
    if (beforeExists && !afterExists) {
        await (0, audit_1.writeAuditEvent)({
            teamId,
            type: 'rule.deleted',
            actorUserId,
            targetId: ruleId,
            diffSummary: 'deleted'
        });
    }
});
exports.auditWidgetAiStateUpdate = (0, firestore_1.onDocumentUpdated)('widgets/{widgetId}', async (event) => {
    const before = event.data.before.data() || {};
    const after = event.data.after.data() || {};
    const beforeRouting = before.routing || {};
    const afterRouting = after.routing || {};
    const beforeAiState = beforeRouting.aiState || 'off';
    const afterAiState = afterRouting.aiState || 'off';
    if (beforeAiState === afterAiState)
        return;
    const teamId = after.teamId ||
        after.base?.teamId ||
        before.teamId ||
        before.base?.teamId ||
        null;
    if (!teamId) {
        logger.warn('Missing teamId for widget AI state audit', { widgetId: event.params.widgetId });
        return;
    }
    await (0, audit_1.writeAuditEvent)({
        teamId,
        type: 'ai.state.updated',
        actorUserId: event.auth?.uid || null,
        targetId: event.params.widgetId,
        diffSummary: `aiState: ${beforeAiState} -> ${afterAiState}`
    });
});
//# sourceMappingURL=audit-triggers.js.map