"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyWidgetHttpAppCheck = verifyWidgetHttpAppCheck;
const app_check_1 = require("firebase-admin/app-check");
const ops_events_1 = require("../../ops-events");
const logger_1 = require("../../utils/logger");
const logger = (0, logger_1.createLogger)('WidgetAppCheck');
const isTrue = (value) => value === 'true';
const isFalse = (value) => value === 'false';
async function verifyWidgetHttpAppCheck(input) {
    const { req, res, isEmulator, teamId, widgetId, endpoint, allowMissingToken = false, } = input;
    // Default to enforcing App Check outside emulators unless explicitly disabled.
    const enforceMode = !isEmulator && !isFalse(process.env.WIDGET_REQUIRE_APPCHECK);
    const monitorMode = isTrue(process.env.WIDGET_MONITOR_APPCHECK) || enforceMode;
    if (isEmulator) {
        return true;
    }
    const appCheckToken = req.header('x-firebase-appcheck');
    if (!appCheckToken) {
        if ((monitorMode || enforceMode) && !allowMissingToken) {
            logger.warn('Missing App Check token', { endpoint, widgetId, teamId });
            if (teamId) {
                await (0, ops_events_1.writeOpsEvent)({
                    teamId,
                    type: 'security.app_check_missing',
                    severity: enforceMode ? 'error' : 'warn',
                    source: endpoint,
                    message: 'Request missing x-firebase-appcheck header',
                    metadata: { widgetId: widgetId || null },
                }).catch(() => null);
            }
        }
        if (enforceMode && !allowMissingToken) {
            res.status(401).json({ error: 'Missing App Check token' });
            return false;
        }
        return true;
    }
    try {
        await (0, app_check_1.getAppCheck)().verifyToken(appCheckToken);
        return true;
    }
    catch (error) {
        if (monitorMode || enforceMode) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.warn('Invalid App Check token', {
                endpoint,
                widgetId,
                teamId,
                error: errorMessage,
            });
            if (teamId) {
                await (0, ops_events_1.writeOpsEvent)({
                    teamId,
                    type: 'security.app_check_invalid',
                    severity: enforceMode ? 'error' : 'warn',
                    source: endpoint,
                    message: 'Invalid x-firebase-appcheck token',
                    metadata: {
                        widgetId: widgetId || null,
                        error: errorMessage,
                    },
                }).catch(() => null);
            }
        }
        if (enforceMode) {
            res.status(401).json({ error: 'Invalid App Check token' });
            return false;
        }
        return true;
    }
}
//# sourceMappingURL=appCheck.js.map