import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, formatDate, readString } from './helpers';

export const renderTrialStarted: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const trialEndsAtRaw = readString(payload, 'trialEndsAt', '');
  const trialEndsAt = formatDate(trialEndsAtRaw, 'in 14 days');
  const loginUrl = readString(payload, 'loginUrl', `${context.appBaseUrl}/dashboard/strategic-overview`);
  const installUrl = readString(payload, 'installUrl', `${context.appBaseUrl}/widgets`);

  return renderEmailLayout(
    {
      subject: 'Your Adealo trial has started',
      preview: "You're all set. Explore the platform and get everything up and running.",
      title: 'Your trial has started',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'Your Adealo trial is now active.',
        'You can now explore the platform, install your widget, invite your team, and see how Adealo fits into your workflow.',
        `Your trial ends on ${trialEndsAt}.`
      ],
      primaryCta: {
        label: 'Open Adealo',
        url: loginUrl
      },
      secondaryCta: {
        label: 'Install widget',
        url: installUrl
      },
      fallbackUrl: loginUrl,
      supportNote: 'Need help getting started? Our team is here to help.'
    },
    context
  );
};
