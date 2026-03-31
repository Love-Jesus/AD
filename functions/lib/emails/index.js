"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getEmailContext = exports.resendApiKey = void 0;
exports.renderTransactionalEmail = renderTransactionalEmail;
exports.sendTransactionalEmail = sendTransactionalEmail;
const resend_1 = require("resend");
const config_1 = require("./config");
Object.defineProperty(exports, "resendApiKey", { enumerable: true, get: function () { return config_1.resendApiKey; } });
const suppressions_1 = require("./suppressions");
const templates_1 = require("./templates");
var config_2 = require("./config");
Object.defineProperty(exports, "getEmailContext", { enumerable: true, get: function () { return config_2.getEmailContext; } });
function renderTransactionalEmail(template, payload) {
    const context = (0, config_1.getEmailContext)();
    return (0, templates_1.renderTemplate)(template, payload, context);
}
async function sendTransactionalEmail(params) {
    const context = (0, config_1.getEmailContext)();
    const rendered = (0, templates_1.renderTemplate)(params.template, params.payload, context);
    const fromAddress = params.from || `${(0, config_1.getDefaultFromName)()} <${(0, config_1.getDefaultFromEmail)()}>`;
    const toList = Array.isArray(params.to) ? params.to : [params.to];
    const { allowed, suppressed } = await (0, suppressions_1.filterSuppressedRecipients)(toList);
    if (!allowed.length) {
        console.warn(`Skipping email template ${params.template}; all recipients are suppressed`, {
            recipients: suppressed
        });
        return rendered;
    }
    const resend = new resend_1.Resend(params.apiKey);
    await resend.emails.send({
        from: fromAddress,
        to: allowed,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        ...(params.replyTo ? { replyTo: params.replyTo } : {}),
        ...(params.headers ? { headers: params.headers } : {}),
        tags: [
            { name: 'template', value: params.template },
            { name: 'provider', value: 'resend' },
            ...(params.tags || [])
        ]
    });
    if (suppressed.length) {
        console.warn(`Skipped suppressed recipients for template ${params.template}`, { suppressed });
    }
    return rendered;
}
//# sourceMappingURL=index.js.map