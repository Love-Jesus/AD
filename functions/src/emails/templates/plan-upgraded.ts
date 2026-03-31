import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, readString } from './helpers';

export const renderPlanUpgraded: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const planName = readString(payload, 'planName', 'your selected plan');
  const loginUrl = readString(payload, 'loginUrl', `${context.appBaseUrl}/dashboard/strategic-overview`);

  return renderEmailLayout(
    {
      subject: 'Your plan has been upgraded',
      preview: 'Your new Adealo plan is now active.',
      title: 'Your plan is now active',
      greeting: `Hi ${userName}`,
      paragraphs: [
        `Your Adealo plan has been upgraded to ${planName}.`,
        'Your new plan is now active, and included features are available in your workspace.'
      ],
      primaryCta: {
        label: 'Open workspace',
        url: loginUrl
      },
      fallbackUrl: loginUrl,
      secondaryText: 'You can review plan details and billing anytime in your account settings.'
    },
    context
  );
};
