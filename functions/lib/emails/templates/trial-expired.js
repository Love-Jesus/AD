"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderTrialExpired = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderTrialExpired = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const upgradeUrl = (0, helpers_1.readString)(payload, 'upgradeUrl', `${context.appBaseUrl}/checkout`);
    return (0, base_1.renderEmailLayout)({
        subject: 'Your Adealo trial has ended',
        preview: 'Choose a plan to reactivate your workspace.',
        title: 'Your trial has ended',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'Your Adealo trial has ended.',
            'To regain access and continue using your workspace, choose a plan and reactivate your account.'
        ],
        primaryCta: {
            label: 'Reactivate workspace',
            url: upgradeUrl
        },
        fallbackUrl: upgradeUrl,
        secondaryText: "Questions about plans or billing? We're happy to help."
    }, context);
};
exports.renderTrialExpired = renderTrialExpired;
//# sourceMappingURL=trial-expired.js.map