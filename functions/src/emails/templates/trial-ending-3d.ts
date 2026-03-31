import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, formatDate, readString } from './helpers';

export const renderTrialEnding3d: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const trialEndsAt = formatDate(readString(payload, 'trialEndsAt', ''), 'soon');
  const upgradeUrl = readString(payload, 'upgradeUrl', `${context.appBaseUrl}/checkout`);

  return renderEmailLayout(
    {
      subject: 'Your Adealo trial ends in 3 days',
      preview: 'Keep your workspace active by choosing a plan.',
      title: 'Your trial ends soon',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'Your Adealo trial ends in 3 days.',
        'To keep your workspace, widget, and account features active without interruption, choose a plan before your trial ends.'
      ],
      primaryCta: {
        label: 'Choose a plan',
        url: upgradeUrl
      },
      fallbackUrl: upgradeUrl,
      secondaryText: `Trial end date: ${trialEndsAt}`
    },
    context
  );
};
