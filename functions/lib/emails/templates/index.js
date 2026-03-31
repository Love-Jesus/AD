"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderTemplate = renderTemplate;
const account_deleted_1 = require("./account-deleted");
const auth_email_verification_1 = require("./auth-email-verification");
const auth_password_reset_1 = require("./auth-password-reset");
const payment_failed_1 = require("./payment-failed");
const payment_success_1 = require("./payment-success");
const plan_upgraded_1 = require("./plan-upgraded");
const privacy_data_deleted_1 = require("./privacy-data-deleted");
const subscription_canceled_1 = require("./subscription-canceled");
const team_invitation_1 = require("./team-invitation");
const trial_ending_24h_1 = require("./trial-ending-24h");
const trial_ending_3d_1 = require("./trial-ending-3d");
const trial_expired_1 = require("./trial-expired");
const trial_started_1 = require("./trial-started");
const usage_threshold_1 = require("./usage-threshold");
const widget_install_1 = require("./widget-install");
const templateRenderers = {
    'team-invitation': team_invitation_1.renderTeamInvitation,
    'widget-install': widget_install_1.renderWidgetInstall,
    'auth-email-verification': auth_email_verification_1.renderAuthEmailVerification,
    'auth-password-reset': auth_password_reset_1.renderAuthPasswordReset,
    'trial-started': trial_started_1.renderTrialStarted,
    'trial-ending-3d': trial_ending_3d_1.renderTrialEnding3d,
    'trial-ending-24h': trial_ending_24h_1.renderTrialEnding24h,
    'trial-expired': trial_expired_1.renderTrialExpired,
    'payment-failed': payment_failed_1.renderPaymentFailed,
    'subscription-canceled': subscription_canceled_1.renderSubscriptionCanceled,
    'payment-success': payment_success_1.renderPaymentSuccess,
    'plan-upgraded': plan_upgraded_1.renderPlanUpgraded,
    'usage-threshold': usage_threshold_1.renderUsageThreshold,
    'account-deleted': account_deleted_1.renderAccountDeleted,
    'privacy-data-deleted': privacy_data_deleted_1.renderPrivacyDataDeleted
};
function renderTemplate(template, payload, context) {
    const renderer = templateRenderers[template];
    return renderer(payload, context);
}
//# sourceMappingURL=index.js.map