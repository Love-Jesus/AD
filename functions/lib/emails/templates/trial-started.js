"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderTrialStarted = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderTrialStarted = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const trialEndsAtRaw = (0, helpers_1.readString)(payload, 'trialEndsAt', '');
    const trialEndsAt = (0, helpers_1.formatDate)(trialEndsAtRaw, 'in 14 days');
    const loginUrl = (0, helpers_1.readString)(payload, 'loginUrl', `${context.appBaseUrl}/dashboard/strategic-overview`);
    const installUrl = (0, helpers_1.readString)(payload, 'installUrl', `${context.appBaseUrl}/widgets`);
    return (0, base_1.renderEmailLayout)({
        subject: 'Your Adealo trial has started',
        preview: "You're all set. Explore the platform and get everything up and running.",
        title: 'Your trial has started',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'Your Adealo trial is now active.',
            'You can now explore the platform, install your widget, invite your team, and see how Adealo fits into your workflow.',
            `Your trial ends on ${trialEndsAt}.`
        ],
        primaryCta: {
            label: 'Open Adealo',
            url: loginUrl
        },
        secondaryCta: {
            label: 'Install widget',
            url: installUrl
        },
        fallbackUrl: loginUrl,
        supportNote: 'Need help getting started? Our team is here to help.'
    }, context);
};
exports.renderTrialStarted = renderTrialStarted;
//# sourceMappingURL=trial-started.js.map