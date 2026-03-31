# Email Templates Checklist

Last updated: 2026-03-17

Status key: [x] implemented, [~] implemented but not yet wired to trigger, [ ] todo

## A) What is already wired in code

| Template | Trigger | Delivery path | HTML source now | Status |
|---|---|---|---|---|
| Team invitation | Admin invites teammate | Firebase Function `sendInvitationEmail` | Central template module `functions/src/emails/templates/team-invitation.ts` | Implemented |
| Widget install snippet | User clicks "send install email" from widget flow | Firebase Function `sendInstallEmail` | Central template module `functions/src/emails/templates/widget-install.ts` | Implemented |
| Email verification | New email/password signup or resend verification | Firebase Auth managed email | Template exists in central module + needs Firebase console sync | Partial |
| Password reset | Forgot password flow | Firebase Auth managed email | Template exists in central module + needs Firebase console sync | Partial |

## B) Ship-now template set you should create

| Priority | Template name | Recommended key/name |
|---|---|---|
| P0 | Team invitation | `team-invitation` [x] |
| P0 | Widget install instructions | `widget-install` [x] |
| P0 | Email verification (Firebase Auth template customization) | `auth-email-verification` [~] |
| P0 | Password reset (Firebase Auth template customization) | `auth-password-reset` [~] |
| P0 | Trial started confirmation | `trial-started` [x] |
| P0 | Trial ending soon (3 days left) | `trial-ending-3d` [x] |
| P0 | Trial ending soon (24 hours left) | `trial-ending-24h` [x] |
| P0 | Trial expired / upgrade required | `trial-expired` [x] |
| P0 | Payment failed / update payment method | `payment-failed` [x] |
| P0 | Subscription canceled confirmation | `subscription-canceled` [x] |
| P1 | Payment success confirmation (if not fully delegated to Stripe receipts) | `payment-success` [x] |
| P1 | Plan upgraded confirmation | `plan-upgraded` [x] |
| P1 | Account deletion confirmation | `account-deleted` [x] |
| P1 | Data deletion request completed (admin action) | `privacy-data-deleted` [x] |

## C) Template implementation notes

- Keep a shared header/footer component and compile to full HTML to avoid copy drift.
- Keep a plain-text fallback for every template.
- Use one canonical CTA style and one legal footer across all templates.
- Add UTM tags to all CTA links for launch analytics.
- Keep all URLs on final production domain before launch.

## D) Placeholders to standardize across templates

- `{{firstName}}`
- `{{workspaceName}}`
- `{{teamName}}`
- `{{planName}}`
- `{{trialEndDate}}`
- `{{billingUrl}}`
- `{{ctaUrl}}`
- `{{supportEmail}}`
- `{{companyAddress}}`

## E) QA checklist per template

- Subject line final and branded
- Preheader text set
- Desktop + mobile render tested
- Link targets verified
- Sender name and from-address verified
- Dark mode legibility checked
- Legal footer and unsubscribe/compliance requirements validated

## F) Launch-critical email ops

- [x] `verifyEmailDeliverability` callable implemented (SPF/DKIM/DMARC DNS check + Firestore status write)
- [x] `resendWebhookHttp` implemented (verified webhook signature + bounce/complaint/suppression ingestion)
- [x] Recipient suppression enforcement added to `sendTransactionalEmail` (skips suppressed addresses)
- [x] Automated template QA script added: `npm --prefix functions run qa:emails`
- [~] Production validation run pending (real DNS records + real Resend webhook test event)
