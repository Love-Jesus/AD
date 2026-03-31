import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, readString } from './helpers';

export const renderAuthPasswordReset: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const resetUrl = readString(payload, 'resetUrl', `${context.appBaseUrl}/forgot-password`);
  const expiryText = readString(payload, 'expiryText', '1 hour');

  return renderEmailLayout(
    {
      subject: 'Reset your Adealo password',
      preview: 'Use this secure link to reset your password.',
      title: 'Reset your password',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'We received a request to reset the password for your Adealo account.',
        'Use the button below to choose a new password.'
      ],
      primaryCta: {
        label: 'Reset password',
        url: resetUrl
      },
      fallbackUrl: resetUrl,
      secondaryText: `This reset link will expire in ${expiryText}.`,
      supportNote: "If you didn't request a password reset, you can safely ignore this email."
    },
    context
  );
};
