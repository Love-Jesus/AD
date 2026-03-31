"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderPrivacyDataDeleted = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderPrivacyDataDeleted = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const privacyUrl = (0, helpers_1.readString)(payload, 'privacyUrl', context.privacyUrl);
    return (0, base_1.renderEmailLayout)({
        subject: 'Your data deletion request has been completed',
        preview: 'This confirms that your requested data deletion has been completed.',
        title: 'Data deletion completed',
        greeting: `Hi ${userName}`,
        paragraphs: [
            'This email confirms that your requested privacy-related data deletion has been completed.',
            'Where required, some information may be retained for legal, compliance, fraud-prevention, or billing purposes.'
        ],
        primaryCta: {
            label: 'Review privacy policy',
            url: privacyUrl
        },
        fallbackUrl: privacyUrl,
        secondaryText: "If you have questions about your data or privacy rights, contact us and we'll help."
    }, context);
};
exports.renderPrivacyDataDeleted = renderPrivacyDataDeleted;
//# sourceMappingURL=privacy-data-deleted.js.map