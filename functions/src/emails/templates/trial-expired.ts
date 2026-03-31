import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, readString } from './helpers';

export const renderTrialExpired: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const upgradeUrl = readString(payload, 'upgradeUrl', `${context.appBaseUrl}/checkout`);

  return renderEmailLayout(
    {
      subject: 'Your Adealo trial has ended',
      preview: 'Choose a plan to reactivate your workspace.',
      title: 'Your trial has ended',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'Your Adealo trial has ended.',
        'To regain access and continue using your workspace, choose a plan and reactivate your account.'
      ],
      primaryCta: {
        label: 'Reactivate workspace',
        url: upgradeUrl
      },
      fallbackUrl: upgradeUrl,
      secondaryText: "Questions about plans or billing? We're happy to help."
    },
    context
  );
};
