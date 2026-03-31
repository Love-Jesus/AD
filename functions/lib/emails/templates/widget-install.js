"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderWidgetInstall = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderWidgetInstall = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const workspaceName = (0, helpers_1.readString)(payload, 'workspaceName', 'Your workspace');
    const widgetName = (0, helpers_1.readString)(payload, 'widgetName', 'your widget');
    const installUrl = (0, helpers_1.readString)(payload, 'installUrl', `${context.appBaseUrl}/widgets`);
    const embedCode = (0, helpers_1.readString)(payload, 'embedCode', `<script src="https://adealo.com/dist/widget.js" data-widget-id="YOUR_WIDGET_ID" async></script>`);
    return (0, base_1.renderEmailLayout)({
        subject: 'Install your Adealo widget',
        preview: 'Complete your widget setup and start collecting leads.',
        title: 'Your widget is ready to install',
        greeting: `Hi ${userName}`,
        paragraphs: [
            `Your widget ${widgetName} is ready.`,
            'Install it on your site to start capturing leads, conversations, or bookings from visitors.',
            'Setup usually only takes a few minutes.'
        ],
        infoRows: [{ label: 'Workspace', value: workspaceName }],
        codeBlock: embedCode,
        primaryCta: {
            label: 'Install widget',
            url: installUrl
        },
        fallbackUrl: installUrl,
        secondaryText: 'Need help? Visit your setup guide with the button above.'
    }, context);
};
exports.renderWidgetInstall = renderWidgetInstall;
//# sourceMappingURL=widget-install.js.map