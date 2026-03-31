"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderTrialEnding3d = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderTrialEnding3d = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const trialEndsAt = (0, helpers_1.formatDate)((0, helpers_1.readString)(payload, 'trialEndsAt', ''), 'soon');
    const upgradeUrl = (0, helpers_1.readString)(payload, 'upgradeUrl', `${context.appBaseUrl}/checkout`);
    return (0, base_1.renderEmailLayout)({
        subject: 'Your Adealo trial ends in 3 days',
        preview: 'Keep your workspace active by choosing a plan.',
        title: 'Your trial ends soon',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'Your Adealo trial ends in 3 days.',
            'To keep your workspace, widget, and account features active without interruption, choose a plan before your trial ends.'
        ],
        primaryCta: {
            label: 'Choose a plan',
            url: upgradeUrl
        },
        fallbackUrl: upgradeUrl,
        secondaryText: `Trial end date: ${trialEndsAt}`
    }, context);
};
exports.renderTrialEnding3d = renderTrialEnding3d;
//# sourceMappingURL=trial-ending-3d.js.map