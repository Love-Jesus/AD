import { defineSecret } from 'firebase-functions/params';
import type { EmailTemplateContext } from './types';

export const resendApiKey = defineSecret('RESEND_API_KEY');

const trimSlash = (value: string) => value.replace(/\/+$/, '');
const DEFAULT_APP_BASE_URL = 'https://app.adealo.com';

export function getEmailContext(): EmailTemplateContext {
  const appBaseUrl = trimSlash(process.env.APP_BASE_URL || process.env.ADEALO_APP_URL || DEFAULT_APP_BASE_URL);
  const logoUrl = process.env.EMAIL_LOGO_URL || `${appBaseUrl}/assets/Adealo%20Email%20logo.png`;

  return {
    appBaseUrl,
    logoUrl,
    supportEmail: process.env.SUPPORT_EMAIL || 'support@adealo.com',
    companyName: process.env.COMPANY_NAME || 'Adealo',
    privacyUrl: process.env.PRIVACY_URL || `${appBaseUrl}/privacy`,
    settingsUrl: process.env.SETTINGS_URL || `${appBaseUrl}/settings?section=billing`
  };
}

export function getDefaultFromEmail(): string {
  return process.env.TRANSACTIONAL_FROM_EMAIL || 'noreply@adealo.com';
}

export function getDefaultFromName(): string {
  return process.env.TRANSACTIONAL_FROM_NAME || 'Adealo';
}
