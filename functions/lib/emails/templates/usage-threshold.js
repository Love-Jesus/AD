"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderUsageThreshold = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderUsageThreshold = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const planName = (0, helpers_1.readString)(payload, 'planName', 'Autonomous');
    const thresholdPercent = (0, helpers_1.readNumber)(payload, 'thresholdPercent', 80);
    const usedResolutions = (0, helpers_1.readNumber)(payload, 'usedResolutions', 0);
    const includedResolutions = (0, helpers_1.readNumber)(payload, 'includedResolutions', 500);
    const overageRateEuro = (0, helpers_1.readNumber)(payload, 'overageRateEuro', 0.49);
    const periodEndsAt = (0, helpers_1.formatDate)((0, helpers_1.readString)(payload, 'periodEndsAt', ''), 'this billing period');
    const billingUrl = (0, helpers_1.readString)(payload, 'billingUrl', context.settingsUrl);
    const rows = (0, helpers_1.infoRows)([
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
    return (0, base_1.renderEmailLayout)({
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
    }, context);
};
exports.renderUsageThreshold = renderUsageThreshold;
//# sourceMappingURL=usage-threshold.js.map