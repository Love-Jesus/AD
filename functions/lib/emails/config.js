"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resendApiKey = void 0;
exports.getEmailContext = getEmailContext;
exports.getDefaultFromEmail = getDefaultFromEmail;
exports.getDefaultFromName = getDefaultFromName;
const params_1 = require("firebase-functions/params");
exports.resendApiKey = (0, params_1.defineSecret)('RESEND_API_KEY');
const trimSlash = (value) => value.replace(/\/+$/, '');
const DEFAULT_APP_BASE_URL = 'https://app.adealo.com';
function getEmailContext() {
    const appBaseUrl = trimSlash(process.env.APP_BASE_URL || process.env.ADEALO_APP_URL || DEFAULT_APP_BASE_URL);
    const logoUrl = process.env.EMAIL_LOGO_URL || `${appBaseUrl}/assets/Adealo%20Email%20logo.png`;
    return {
        appBaseUrl,
        logoUrl,
        supportEmail: process.env.SUPPORT_EMAIL || 'support@adealo.com',
        companyName: process.env.COMPANY_NAME || 'Adealo',
        privacyUrl: process.env.PRIVACY_URL || `${appBaseUrl}/privacy`,
        settingsUrl: process.env.SETTINGS_URL || `${appBaseUrl}/settings?section=billing`
    };
}
function getDefaultFromEmail() {
    return process.env.TRANSACTIONAL_FROM_EMAIL || 'noreply@adealo.com';
}
function getDefaultFromName() {
    return process.env.TRANSACTIONAL_FROM_NAME || 'Adealo';
}
//# sourceMappingURL=config.js.map