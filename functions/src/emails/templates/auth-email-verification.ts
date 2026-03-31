import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, readString } from './helpers';

export const renderAuthEmailVerification: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const verificationUrl = readString(payload, 'verificationUrl', `${context.appBaseUrl}/login`);
  const expiryText = readString(payload, 'expiryText', '24 hours');

  return renderEmailLayout(
    {
      subject: 'Verify your email address',
      preview: 'Confirm your email to secure your account and continue.',
      title: 'Verify your email',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'Please confirm your email address to finish setting up your Adealo account.',
        'Verifying your email helps keep your account secure and ensures you receive important product and billing updates.'
      ],
      primaryCta: {
        label: 'Verify email',
        url: verificationUrl
      },
      fallbackUrl: verificationUrl,
      secondaryText: `This verification link will expire in ${expiryText}.`,
      supportNote: "If you didn't create an account, you can ignore this email."
    },
    context
  );
};
