"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderTrialEnding24h = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderTrialEnding24h = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const trialEndsAt = (0, helpers_1.formatDate)((0, helpers_1.readString)(payload, 'trialEndsAt', ''), 'soon');
    const upgradeUrl = (0, helpers_1.readString)(payload, 'upgradeUrl', `${context.appBaseUrl}/checkout`);
    return (0, base_1.renderEmailLayout)({
        subject: 'Your Adealo trial ends in 24 hours',
        preview: 'Upgrade now to avoid interruption.',
        title: 'Your trial ends in 24 hours',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'Your Adealo trial will end in about 24 hours.',
            'Upgrade now to keep your workspace active and avoid interruption.'
        ],
        primaryCta: {
            label: 'Upgrade now',
            url: upgradeUrl
        },
        fallbackUrl: upgradeUrl,
        secondaryText: `Trial end date: ${trialEndsAt}`
    }, context);
};
exports.renderTrialEnding24h = renderTrialEnding24h;
//# sourceMappingURL=trial-ending-24h.js.map