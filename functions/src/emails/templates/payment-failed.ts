import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, infoRows, money, readNumber, readString } from './helpers';

export const renderPaymentFailed: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const planName = readString(payload, 'planName', 'Adealo subscription');
  const amount = readNumber(payload, 'amount', Number.NaN);
  const currency = readString(payload, 'currency', 'USD');
  const last4 = readString(payload, 'last4', '');
  const billingUrl = readString(payload, 'billingUrl', context.settingsUrl);

  const rows = infoRows([
    { label: 'Plan', value: planName },
    { label: 'Amount', value: Number.isFinite(amount) ? money(amount, currency) : '' },
    { label: 'Card ending in', value: last4 }
  ]);

  return renderEmailLayout(
    {
      subject: "We couldn't process your payment",
      preview: 'Update your payment method to keep your subscription active.',
      title: 'Payment failed',
      greeting: `Hi ${userName}`,
      paragraphs: [
        'We were unable to process your latest payment for your Adealo subscription.',
        'Please update your payment method to avoid any interruption to your service.'
      ],
      infoRows: rows,
      primaryCta: {
        label: 'Update billing',
        url: billingUrl
      },
      fallbackUrl: billingUrl,
      secondaryText: "If you've already updated your payment details, you can ignore this email."
    },
    context
  );
};
