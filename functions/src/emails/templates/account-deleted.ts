import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, readString } from './helpers';

export const renderAccountDeleted: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const supportEmail = readString(payload, 'supportEmail', context.supportEmail);
  const supportUrl = readString(payload, 'supportUrl', `mailto:${supportEmail}`);

  return renderEmailLayout(
    {
      subject: 'Your Adealo account has been deleted',
      preview: 'This confirms that your account has been deleted.',
      title: 'Account deleted',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'This email confirms that your Adealo account has been deleted.',
        'If this action was made by mistake or you believe this happened without your authorization, contact us immediately.'
      ],
      primaryCta: {
        label: 'Contact support',
        url: supportUrl
      },
      fallbackUrl: supportUrl,
      secondaryText: 'Some records may be retained for legal, security, or billing obligations as described in our policies.'
    },
    context
  );
};
