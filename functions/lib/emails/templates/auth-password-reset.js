"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderAuthPasswordReset = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderAuthPasswordReset = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const resetUrl = (0, helpers_1.readString)(payload, 'resetUrl', `${context.appBaseUrl}/forgot-password`);
    const expiryText = (0, helpers_1.readString)(payload, 'expiryText', '1 hour');
    return (0, base_1.renderEmailLayout)({
        subject: 'Reset your Adealo password',
        preview: 'Use this secure link to reset your password.',
        title: 'Reset your password',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'We received a request to reset the password for your Adealo account.',
            'Use the button below to choose a new password.'
        ],
        primaryCta: {
            label: 'Reset password',
            url: resetUrl
        },
        fallbackUrl: resetUrl,
        secondaryText: `This reset link will expire in ${expiryText}.`,
        supportNote: "If you didn't request a password reset, you can safely ignore this email."
    }, context);
};
exports.renderAuthPasswordReset = renderAuthPasswordReset;
//# sourceMappingURL=auth-password-reset.js.map