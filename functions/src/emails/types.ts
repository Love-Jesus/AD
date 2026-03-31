export type TransactionalEmailTemplateName =
  | 'team-invitation'
  | 'widget-install'
  | 'auth-email-verification'
  | 'auth-password-reset'
  | 'trial-started'
  | 'trial-ending-3d'
  | 'trial-ending-24h'
  | 'trial-expired'
  | 'payment-failed'
  | 'subscription-canceled'
  | 'payment-success'
  | 'plan-upgraded'
  | 'usage-threshold'
  | 'account-deleted'
  | 'privacy-data-deleted';

export type EmailTemplatePayload = Record<string, unknown>;

export type EmailInfoRow = {
  label: string;
  value: string;
};

export type EmailCta = {
  label: string;
  url: string;
};

export type EmailLayoutInput = {
  subject: string;
  preview: string;
  title: string;
  greeting: string;
  paragraphs: string[];
  primaryCta?: EmailCta;
  secondaryCta?: EmailCta;
  fallbackUrl?: string;
  fallbackLabel?: string;
  infoRows?: EmailInfoRow[];
  codeBlock?: string;
  secondaryText?: string;
  supportNote?: string;
};

export type RenderedEmail = {
  subject: string;
  preview: string;
  html: string;
  text: string;
};

export type EmailTemplateContext = {
  appBaseUrl: string;
  logoUrl: string;
  supportEmail: string;
  companyName: string;
  privacyUrl: string;
  settingsUrl: string;
};

export type EmailTemplateRenderer = (
  payload: EmailTemplatePayload,
  context: EmailTemplateContext
) => RenderedEmail;
