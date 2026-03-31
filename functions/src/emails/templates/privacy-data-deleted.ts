import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, readString } from './helpers';

export const renderPrivacyDataDeleted: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const privacyUrl = readString(payload, 'privacyUrl', context.privacyUrl);

  return renderEmailLayout(
    {
      subject: 'Your data deletion request has been completed',
      preview: 'This confirms that your requested data deletion has been completed.',
      title: 'Data deletion completed',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'This email confirms that your requested privacy-related data deletion has been completed.',
        'Where required, some information may be retained for legal, compliance, fraud-prevention, or billing purposes.'
      ],
      primaryCta: {
        label: 'Review privacy policy',
        url: privacyUrl
      },
      fallbackUrl: privacyUrl,
      secondaryText: "If you have questions about your data or privacy rights, contact us and we'll help."
    },
    context
  );
};
