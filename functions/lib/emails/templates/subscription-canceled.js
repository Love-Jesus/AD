"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderSubscriptionCanceled = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderSubscriptionCanceled = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const accessEndsAt = (0, helpers_1.formatDate)((0, helpers_1.readString)(payload, 'accessEndsAt', ''), 'the end of your billing period');
    const reactivateUrl = (0, helpers_1.readString)(payload, 'reactivateUrl', `${context.appBaseUrl}/checkout`);
    return (0, base_1.renderEmailLayout)({
        subject: 'Your Adealo subscription has been canceled',
        preview: 'Your subscription is canceled and will remain active until the end of the billing period.',
        title: 'Subscription canceled',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'Your Adealo subscription has been canceled.',
            `You'll continue to have access until ${accessEndsAt}.`,
            'After that, your paid features may no longer be available unless you reactivate your subscription.'
        ],
        primaryCta: {
            label: 'Reactivate subscription',
            url: reactivateUrl
        },
        fallbackUrl: reactivateUrl,
        secondaryText: 'If this was a mistake, you can reactivate your subscription anytime before access ends.'
    }, context);
};
exports.renderSubscriptionCanceled = renderSubscriptionCanceled;
//# sourceMappingURL=subscription-canceled.js.map