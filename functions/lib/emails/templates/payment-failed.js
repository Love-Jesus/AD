"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderPaymentFailed = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderPaymentFailed = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const planName = (0, helpers_1.readString)(payload, 'planName', 'Adealo subscription');
    const amount = (0, helpers_1.readNumber)(payload, 'amount', Number.NaN);
    const currency = (0, helpers_1.readString)(payload, 'currency', 'USD');
    const last4 = (0, helpers_1.readString)(payload, 'last4', '');
    const billingUrl = (0, helpers_1.readString)(payload, 'billingUrl', context.settingsUrl);
    const rows = (0, helpers_1.infoRows)([
        { label: 'Plan', value: planName },
        { label: 'Amount', value: Number.isFinite(amount) ? (0, helpers_1.money)(amount, currency) : '' },
        { label: 'Card ending in', value: last4 }
    ]);
    return (0, base_1.renderEmailLayout)({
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
    }, context);
};
exports.renderPaymentFailed = renderPaymentFailed;
//# sourceMappingURL=payment-failed.js.map