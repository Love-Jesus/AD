import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, formatDate, infoRows, readNumber, readString } from './helpers';

export const renderUsageThreshold: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const planName = readString(payload, 'planName', 'Autonomous');
  const thresholdPercent = readNumber(payload, 'thresholdPercent', 80);
  const usedResolutions = readNumber(payload, 'usedResolutions', 0);
  const includedResolutions = readNumber(payload, 'includedResolutions', 500);
  const overageRateEuro = readNumber(payload, 'overageRateEuro', 0.49);
  const periodEndsAt = formatDate(readString(payload, 'periodEndsAt', ''), 'this billing period');
  const billingUrl = readString(payload, 'billingUrl', context.settingsUrl);

  const rows = infoRows([
    { label: 'Plan', value: planName },
    { label: 'Usage', value: `${usedResolutions.toLocaleString()} of ${includedResolutions.toLocaleString()} included` },
    { label: 'Overage rate', value: `EUR ${overageRateEuro.toFixed(2)} per AI resolution` }
  ]);

  const reachedFullAllowance = thresholdPercent >= 100;
  const subject = reachedFullAllowance
    ? `You reached 100% of included AI usage`
    : `You reached ${thresholdPercent}% of included AI usage`;
  const preview = reachedFullAllowance
    ? 'Included AI usage is fully used for this billing period.'
    : 'Included AI usage is approaching the monthly allowance.';

  return renderEmailLayout(
    {
      subject,
      preview,
      title: reachedFullAllowance ? 'Included AI usage fully used' : 'Included AI usage is running high',
      greeting: `Hi ${userName}`,
      paragraphs: reachedFullAllowance
        ? [
            `Your workspace has used all ${includedResolutions.toLocaleString()} included AI resolutions for this billing period.`,
            `Additional AI resolutions are billed at EUR ${overageRateEuro.toFixed(2)} each until ${periodEndsAt}.`
          ]
        : [
            `Your workspace has reached ${thresholdPercent}% of its included AI resolutions.`,
            `You have used ${usedResolutions.toLocaleString()} of ${includedResolutions.toLocaleString()} included AI resolutions for this billing period.`
          ],
      infoRows: rows,
      primaryCta: {
        label: 'View billing usage',
        url: billingUrl
      },
      fallbackUrl: billingUrl
    },
    context
  );
};
