import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, formatDate, readString } from './helpers';

export const renderSubscriptionCanceled: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const accessEndsAt = formatDate(readString(payload, 'accessEndsAt', ''), 'the end of your billing period');
  const reactivateUrl = readString(payload, 'reactivateUrl', `${context.appBaseUrl}/checkout`);

  return renderEmailLayout(
    {
      subject: 'Your Adealo subscription has been canceled',
      preview: 'Your subscription is canceled and will remain active until the end of the billing period.',
      title: 'Subscription canceled',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'Your Adealo subscription has been canceled.',
        `You'll continue to have access until ${accessEndsAt}.`,
        'After that, your paid features may no longer be available unless you reactivate your subscription.'
      ],
      primaryCta: {
        label: 'Reactivate subscription',
        url: reactivateUrl
      },
      fallbackUrl: reactivateUrl,
      secondaryText: 'If this was a mistake, you can reactivate your subscription anytime before access ends.'
    },
    context
  );
};
