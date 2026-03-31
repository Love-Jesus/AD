"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderPaymentSuccess = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderPaymentSuccess = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const planName = (0, helpers_1.readString)(payload, 'planName', 'Adealo subscription');
    const amount = (0, helpers_1.readNumber)(payload, 'amount', Number.NaN);
    const currency = (0, helpers_1.readString)(payload, 'currency', 'USD');
    const invoiceNumber = (0, helpers_1.readString)(payload, 'invoiceNumber', '');
    const billingUrl = (0, helpers_1.readString)(payload, 'billingUrl', context.settingsUrl);
    const invoiceUrl = (0, helpers_1.readString)(payload, 'invoiceUrl', billingUrl);
    const rows = (0, helpers_1.infoRows)([
        { label: 'Plan', value: planName },
        { label: 'Amount', value: Number.isFinite(amount) ? (0, helpers_1.money)(amount, currency) : '' },
        { label: 'Invoice', value: invoiceNumber }
    ]);
    return (0, base_1.renderEmailLayout)({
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
    }, context);
};
exports.renderPaymentSuccess = renderPaymentSuccess;
//# sourceMappingURL=payment-success.js.map