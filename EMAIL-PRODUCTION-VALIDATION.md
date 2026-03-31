# Email Production Validation (Launch-Critical)

Last updated: 2026-03-17

Use this to close the remaining email checklist items:
- SPF/DKIM/DMARC production verification
- Bounce + complaint handling end-to-end

## 1) DNS authentication (SPF/DKIM/DMARC)

Run:

```bash
cd /Users/junior/Documents/adealo.com/Adealo
npm --prefix functions run ops:email:dns-verify -- --domain=adealo.com --selector=resend
```

Pass criteria:
- SPF = `OK`
- DKIM = `OK`
- DMARC = `OK`

If any check is missing:
- Update DNS records in your DNS provider (values from Resend domain settings).
- Wait for propagation, then rerun.

## 2) Deliverability status write-back in app

In app settings, run the deliverability verification action for your workspace/team email settings.

Pass criteria:
- Firestore doc `teams/{teamId}/emailSettings/default` contains `deliverabilityStatus`.
- `deliverabilityStatus.spf`, `.dkim`, `.dmarc` are `ok`.
- `deliverabilityStatus.lastCheckedAt` updated recently.

## 3) Resend webhook configuration

Webhook endpoint:

`https://us-central1-adealo-ce238.cloudfunctions.net/resendWebhookHttp`

Recommended events:
- `email.bounced`
- `email.complained`
- `email.failed`
- `email.suppressed`
- `email.delivered`
- `email.sent`

Set secret:

```bash
firebase functions:secrets:set RESEND_WEBHOOK_SECRET
```

Then redeploy functions that use this secret.

## 4) Webhook smoke check (reachability + signature guard)

Run:

```bash
cd /Users/junior/Documents/adealo.com/Adealo
npm --prefix functions run ops:email:webhook-smoke -- --url=https://us-central1-adealo-ce238.cloudfunctions.net/resendWebhookHttp
```

Pass criteria:
- Unsigned payload returns `400`.
- Invalid signature payload returns `401`.

## 5) End-to-end event validation

Send live test emails from your production sender:
- one to a valid inbox (delivery path)
- one intentionally invalid recipient (bounce path)

Then verify:
- `emailWebhookEvents/{svixId}` created
- `teams/{teamId}/emailWebhookEvents/{svixId}` created (when team resolvable)
- bounced/complained/suppressed recipient added under suppression collection
- corresponding ops incident event appears in `teams/{teamId}/ops_events`

## 6) Sign-off

Mark checklist item complete only when all are true:
- DNS auth all `OK`
- webhook receives real provider events
- suppression and ops incident writes confirmed
- no template QA failures (`npm --prefix functions run qa:emails`)
