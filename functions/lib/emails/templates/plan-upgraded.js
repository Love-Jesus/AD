"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderPlanUpgraded = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderPlanUpgraded = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const planName = (0, helpers_1.readString)(payload, 'planName', 'your selected plan');
    const loginUrl = (0, helpers_1.readString)(payload, 'loginUrl', `${context.appBaseUrl}/dashboard/strategic-overview`);
    return (0, base_1.renderEmailLayout)({
        subject: 'Your plan has been upgraded',
        preview: 'Your new Adealo plan is now active.',
        title: 'Your plan is now active',
        greeting: `Hi ${userName}`,
        paragraphs: [
            `Your Adealo plan has been upgraded to ${planName}.`,
            'Your new plan is now active, and included features are available in your workspace.'
        ],
        primaryCta: {
            label: 'Open workspace',
            url: loginUrl
        },
        fallbackUrl: loginUrl,
        secondaryText: 'You can review plan details and billing anytime in your account settings.'
    }, context);
};
exports.renderPlanUpgraded = renderPlanUpgraded;
//# sourceMappingURL=plan-upgraded.js.map