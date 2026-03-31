import type {
  EmailTemplateContext,
  EmailTemplatePayload,
  EmailTemplateRenderer,
  RenderedEmail,
  TransactionalEmailTemplateName
} from '../types';
import { renderAccountDeleted } from './account-deleted';
import { renderAuthEmailVerification } from './auth-email-verification';
import { renderAuthPasswordReset } from './auth-password-reset';
import { renderPaymentFailed } from './payment-failed';
import { renderPaymentSuccess } from './payment-success';
import { renderPlanUpgraded } from './plan-upgraded';
import { renderPrivacyDataDeleted } from './privacy-data-deleted';
import { renderSubscriptionCanceled } from './subscription-canceled';
import { renderTeamInvitation } from './team-invitation';
import { renderTrialEnding24h } from './trial-ending-24h';
import { renderTrialEnding3d } from './trial-ending-3d';
import { renderTrialExpired } from './trial-expired';
import { renderTrialStarted } from './trial-started';
import { renderUsageThreshold } from './usage-threshold';
import { renderWidgetInstall } from './widget-install';

const templateRenderers: Record<TransactionalEmailTemplateName, EmailTemplateRenderer> = {
  'team-invitation': renderTeamInvitation,
  'widget-install': renderWidgetInstall,
  'auth-email-verification': renderAuthEmailVerification,
  'auth-password-reset': renderAuthPasswordReset,
  'trial-started': renderTrialStarted,
  'trial-ending-3d': renderTrialEnding3d,
  'trial-ending-24h': renderTrialEnding24h,
  'trial-expired': renderTrialExpired,
  'payment-failed': renderPaymentFailed,
  'subscription-canceled': renderSubscriptionCanceled,
  'payment-success': renderPaymentSuccess,
  'plan-upgraded': renderPlanUpgraded,
  'usage-threshold': renderUsageThreshold,
  'account-deleted': renderAccountDeleted,
  'privacy-data-deleted': renderPrivacyDataDeleted
};

export function renderTemplate(
  template: TransactionalEmailTemplateName,
  payload: EmailTemplatePayload,
  context: EmailTemplateContext
): RenderedEmail {
  const renderer = templateRenderers[template];
  return renderer(payload, context);
}
