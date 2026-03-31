import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, infoRows, money, readNumber, readString } from './helpers';

export const renderPaymentSuccess: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const planName = readString(payload, 'planName', 'Adealo subscription');
  const amount = readNumber(payload, 'amount', Number.NaN);
  const currency = readString(payload, 'currency', 'USD');
  const invoiceNumber = readString(payload, 'invoiceNumber', '');
  const billingUrl = readString(payload, 'billingUrl', context.settingsUrl);
  const invoiceUrl = readString(payload, 'invoiceUrl', billingUrl);

  const rows = infoRows([
    { label: 'Plan', value: planName },
    { label: 'Amount', value: Number.isFinite(amount) ? money(amount, currency) : '' },
    { label: 'Invoice', value: invoiceNumber }
  ]);

  return renderEmailLayout(
    {
      subject: 'Payment received',
      preview: 'Your payment was successful and your subscription remains active.',
      title: 'Payment successful',
      greeting: `Hi ${userName}`,
      paragraphs: [
        "We've successfully processed your payment.",
        'Your Adealo subscription remains active with no interruption.'
      ],
      infoRows: rows,
      primaryCta: {
        label: 'View billing',
        url: billingUrl
      },
      secondaryCta: {
        label: 'Download invoice',
        url: invoiceUrl
      },
      fallbackUrl: billingUrl
    },
    context
  );
};
