/* eslint-disable no-console */
const { URL } = require('url');
const { renderTransactionalEmail } = require('../lib/emails');
const { getEmailContext } = require('../lib/emails/config');

const context = getEmailContext();
const appHost = new URL(context.appBaseUrl).host;
const allowedHosts = new Set([appHost, 'adealo.com', 'www.adealo.com']);
const blockedHostPatterns = ['firebaseapp.com', 'web.app', 'localhost', '127.0.0.1'];
const requiredFooterLines = [
  "You're receiving this email because you have an Adealo account or interacted with Adealo services.",
  'For account and billing notifications, these emails are transactional and required for service-related communication.'
];

const SAMPLE_DATA = {
  'team-invitation': {
    userName: 'Alex Founder',
    inviterName: 'Jamie Admin',
    teamName: 'Adealo Team',
    invitationUrl: `${context.appBaseUrl}/invitation/sample-token`
  },
  'widget-install': {
    userName: 'Alex Founder',
    workspaceName: 'Adealo Team',
    widgetName: 'Main Site Widget',
    installUrl: `${context.appBaseUrl}/widgets`,
    embedCode: '<script src="https://adealo.com/dist/widget.js" data-widget-id="widget_123" async></script>'
  },
  'auth-email-verification': {
    userName: 'Alex Founder',
    verificationUrl: `${context.appBaseUrl}/auth/verify?code=abc123`,
    expiryText: '24 hours'
  },
  'auth-password-reset': {
    userName: 'Alex Founder',
    resetUrl: `${context.appBaseUrl}/auth/reset-password?code=abc123`,
    expiryText: '1 hour'
  },
  'trial-started': {
    userName: 'Alex Founder',
    trialEndsAt: '2026-03-24T00:00:00.000Z',
    loginUrl: `${context.appBaseUrl}/dashboard/strategic-overview`,
    installUrl: `${context.appBaseUrl}/widgets`
  },
  'trial-ending-3d': {
    userName: 'Alex Founder',
    trialEndsAt: '2026-03-24T00:00:00.000Z',
    upgradeUrl: `${context.appBaseUrl}/checkout`
  },
  'trial-ending-24h': {
    userName: 'Alex Founder',
    trialEndsAt: '2026-03-24T00:00:00.000Z',
    upgradeUrl: `${context.appBaseUrl}/checkout`
  },
  'trial-expired': {
    userName: 'Alex Founder',
    upgradeUrl: `${context.appBaseUrl}/checkout`
  },
  'payment-failed': {
    userName: 'Alex Founder',
    planName: 'Core',
    amount: 49,
    currency: 'USD',
    last4: '4242',
    billingUrl: context.settingsUrl
  },
  'subscription-canceled': {
    userName: 'Alex Founder',
    accessEndsAt: '2026-03-30T00:00:00.000Z',
    reactivateUrl: `${context.appBaseUrl}/checkout`
  },
  'payment-success': {
    userName: 'Alex Founder',
    planName: 'Core',
    amount: 49,
    currency: 'USD',
    invoiceNumber: 'INV-1001',
    billingUrl: context.settingsUrl,
    invoiceUrl: `${context.appBaseUrl}/settings?section=billing`
  },
  'plan-upgraded': {
    userName: 'Alex Founder',
    planName: 'Autonomous',
    loginUrl: `${context.appBaseUrl}/dashboard/strategic-overview`
  },
  'usage-threshold': {
    userName: 'Alex Founder',
    planName: 'Autonomous',
    thresholdPercent: 80,
    usedResolutions: 400,
    includedResolutions: 500,
    overageRateEuro: 0.49,
    periodEndsAt: '2026-03-31T00:00:00.000Z',
    billingUrl: `${context.appBaseUrl}/settings?section=billing`
  },
  'account-deleted': {
    userName: 'Alex Founder',
    supportEmail: context.supportEmail,
    supportUrl: `mailto:${context.supportEmail}`
  },
  'privacy-data-deleted': {
    userName: 'Alex Founder',
    privacyUrl: context.privacyUrl
  }
};

const templates = Object.keys(SAMPLE_DATA);
const findings = [];

for (const template of templates) {
  const rendered = renderTransactionalEmail(template, SAMPLE_DATA[template]);
  const html = rendered.html || '';
  const text = rendered.text || '';
  const hrefMatches = Array.from(html.matchAll(/href="([^"]+)"/g)).map((match) => match[1]);

  for (const line of requiredFooterLines) {
    if (!html.includes(line) || !text.includes(line)) {
      findings.push(`[${template}] Missing required legal footer line: "${line}"`);
    }
  }

  if (!html.includes(`mailto:${context.supportEmail}`)) {
    findings.push(`[${template}] Missing support mailto footer link for ${context.supportEmail}`);
  }

  for (const href of hrefMatches) {
    if (href.startsWith('mailto:')) continue;

    let url;
    try {
      url = new URL(href);
    } catch (error) {
      findings.push(`[${template}] Invalid URL: ${href}`);
      continue;
    }

    if (url.protocol !== 'https:') {
      findings.push(`[${template}] Non-HTTPS URL detected: ${href}`);
    }

    if (blockedHostPatterns.some((pattern) => url.host.includes(pattern))) {
      findings.push(`[${template}] Blocked host pattern detected: ${url.host}`);
    }

    if (!allowedHosts.has(url.host)) {
      findings.push(`[${template}] Non-Adealo host detected: ${url.host}`);
    }
  }
}

if (findings.length > 0) {
  console.error(`Email QA failed with ${findings.length} finding(s):`);
  findings.forEach((item) => console.error(`- ${item}`));
  process.exit(1);
}

console.log(`Email QA passed for ${templates.length} templates.`);
