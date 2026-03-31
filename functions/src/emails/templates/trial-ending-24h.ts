import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, formatDate, readString } from './helpers';

export const renderTrialEnding24h: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const trialEndsAt = formatDate(readString(payload, 'trialEndsAt', ''), 'soon');
  const upgradeUrl = readString(payload, 'upgradeUrl', `${context.appBaseUrl}/checkout`);

  return renderEmailLayout(
    {
      subject: 'Your Adealo trial ends in 24 hours',
      preview: 'Upgrade now to avoid interruption.',
      title: 'Your trial ends in 24 hours',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'Your Adealo trial will end in about 24 hours.',
        'Upgrade now to keep your workspace active and avoid interruption.'
      ],
      primaryCta: {
        label: 'Upgrade now',
        url: upgradeUrl
      },
      fallbackUrl: upgradeUrl,
      secondaryText: `Trial end date: ${trialEndsAt}`
    },
    context
  );
};
