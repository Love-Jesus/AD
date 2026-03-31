# Transactional Email System

All transactional templates are centralized in this folder.

## Layout and templates
- Shared layout: `layout/base.ts`
- Shared helpers: `layout/components.ts`
- Templates: `templates/*.ts`
- Registry: `templates/index.ts`
- Send/render entrypoint: `index.ts`

## Available template keys
- `team-invitation`
- `widget-install`
- `auth-email-verification`
- `auth-password-reset`
- `trial-started`
- `trial-ending-3d`
- `trial-ending-24h`
- `trial-expired`
- `payment-failed`
- `subscription-canceled`
- `payment-success`
- `plan-upgraded`
- `usage-threshold`
- `account-deleted`
- `privacy-data-deleted`

## Environment configuration
- `APP_BASE_URL` (default: `https://adealo.com`)
- `EMAIL_LOGO_URL` (default: `${APP_BASE_URL}/assets/Adealo%20Email%20logo.png`)
- `SUPPORT_EMAIL` (default: `support@adealo.com`)
- `TRANSACTIONAL_FROM_EMAIL` (default: `noreply@adealo.com`)
- `TRANSACTIONAL_FROM_NAME` (default: `Adealo`)
- `PRIVACY_URL` (default: `${APP_BASE_URL}/privacy`)
- `SETTINGS_URL` (default: `${APP_BASE_URL}/settings?section=billing`)

## Secrets
- `RESEND_API_KEY` (required for sending)
- `RESEND_WEBHOOK_SECRET` (required for webhook signature validation)

## Operational functions
- `verifyEmailDeliverability` callable:
  - Checks SPF/DKIM/DMARC via DNS
  - Writes `teams/{teamId}/emailSettings/default.deliverabilityStatus`
- `resendWebhookHttp` HTTP:
  - Verifies Resend webhook signatures
  - Stores webhook events
  - Marks bounced/complained/suppressed recipients as suppressed

## QA command
- `npm --prefix functions run qa:emails`
  - Renders every template with sample data
  - Verifies links/domains/footer/legal lines
- `npm --prefix functions run ops:email:dns-verify -- --domain=adealo.com --selector=resend`
  - Checks SPF/DKIM/DMARC DNS records from CLI
  - Exits non-zero if any required record is missing
- `npm --prefix functions run ops:email:webhook-smoke -- --url=https://us-central1-<project>.cloudfunctions.net/resendWebhookHttp`
  - Confirms webhook endpoint is reachable
  - Confirms signature guard rejects unsigned/invalid payloads

## Note on Firebase Auth emails
`auth-email-verification` and `auth-password-reset` templates are available in this module for copy/design consistency.
Firebase Auth system emails are still configured in Firebase Console unless you switch those flows to custom email sending.
