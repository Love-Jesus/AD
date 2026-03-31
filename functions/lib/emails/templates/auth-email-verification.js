"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderAuthEmailVerification = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderAuthEmailVerification = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const verificationUrl = (0, helpers_1.readString)(payload, 'verificationUrl', `${context.appBaseUrl}/login`);
    const expiryText = (0, helpers_1.readString)(payload, 'expiryText', '24 hours');
    return (0, base_1.renderEmailLayout)({
        subject: 'Verify your email address',
        preview: 'Confirm your email to secure your account and continue.',
        title: 'Verify your email',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'Please confirm your email address to finish setting up your Adealo account.',
            'Verifying your email helps keep your account secure and ensures you receive important product and billing updates.'
        ],
        primaryCta: {
            label: 'Verify email',
            url: verificationUrl
        },
        fallbackUrl: verificationUrl,
        secondaryText: `This verification link will expire in ${expiryText}.`,
        supportNote: "If you didn't create an account, you can ignore this email."
    }, context);
};
exports.renderAuthEmailVerification = renderAuthEmailVerification;
//# sourceMappingURL=auth-email-verification.js.map