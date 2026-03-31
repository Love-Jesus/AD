"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderAccountDeleted = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderAccountDeleted = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const supportEmail = (0, helpers_1.readString)(payload, 'supportEmail', context.supportEmail);
    const supportUrl = (0, helpers_1.readString)(payload, 'supportUrl', `mailto:${supportEmail}`);
    return (0, base_1.renderEmailLayout)({
        subject: 'Your Adealo account has been deleted',
        preview: 'This confirms that your account has been deleted.',
        title: 'Account deleted',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'This email confirms that your Adealo account has been deleted.',
            'If this action was made by mistake or you believe this happened without your authorization, contact us immediately.'
        ],
        primaryCta: {
            label: 'Contact support',
            url: supportUrl
        },
        fallbackUrl: supportUrl,
        secondaryText: 'Some records may be retained for legal, security, or billing obligations as described in our policies.'
    }, context);
};
exports.renderAccountDeleted = renderAccountDeleted;
//# sourceMappingURL=account-deleted.js.map