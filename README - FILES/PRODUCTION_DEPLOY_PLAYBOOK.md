# Adealo Production Playbook

## 1) App Check setup

### Platform frontend (`/src`)
1. In Firebase Console:
   - App Check -> Apps -> select your Web app.
   - Provider: reCAPTCHA v3.
   - Add your production domains (`adealo.com`, `www.adealo.com`, Firebase hosting domains).
2. In runtime env (`.env` in local, CI secrets in pipeline):
   - `VITE_DISABLE_APPCHECK=false`
   - `VITE_FIREBASE_APPCHECK_SITE_KEY=<recaptcha_site_key>`
3. For local development only:
   - set `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN=<debug_token>`

### Backend enforcement (`functions`)
Use function env vars:

- Platform endpoints:
  - `PLATFORM_MONITOR_APPCHECK=true`
  - `PLATFORM_REQUIRE_APPCHECK=true`
- CSRF endpoint:
  - `CSRF_MONITOR_APPCHECK=true`
  - `CSRF_REQUIRE_APPCHECK=true`
- Widget endpoints:
  - `WIDGET_MONITOR_APPCHECK=true`
  - `WIDGET_REQUIRE_APPCHECK=false` (recommended unless widget host sends valid App Check tokens)

Why widget stays monitor-first:
- Widget is embedded on external sites.
- Enforcing App Check for all widget traffic can break real customer installs unless you control host-domain token generation.

## 2) Local build + deploy commands

From repo root:

```bash
npm run build:all
npm run deploy:platform
```

One-time hosting target setup (if not already configured):

```bash
firebase hosting:sites:create adealo-platform --project adealo-ce238
firebase target:apply hosting platform adealo-platform --project adealo-ce238
firebase target:apply hosting landing adealo-ce238 --project adealo-ce238
firebase target:apply hosting helpdesk adealo-help --project adealo-ce238
```

Rules only:

```bash
npm run deploy:rules
```

Hosting only:

```bash
npm run deploy:hosting
```

Hosting (single app):

```bash
npm run deploy:hosting:platform
npm run deploy:hosting:landing
npm run deploy:hosting:helpdesk
```

Functions only:

```bash
npm run deploy:functions
```

## 3) Git workflow

1. Create feature branch.
2. Open PR -> CI runs (`.github/workflows/ci.yml`).
3. Merge to `main` -> deploy workflow runs (`.github/workflows/platform-deploy.yml`).

## 4) Rollback

### Hosting rollback

Each deploy creates a preview hosting channel named `release-<sha7>`.

Rollback platform site:

```bash
firebase hosting:clone adealo-platform:release-<sha7> adealo-platform:live --project adealo-ce238
```

Rollback landing site:

```bash
firebase hosting:clone adealo-ce238:release-<sha7> adealo-ce238:live --project adealo-ce238
```

Rollback helpdesk site:

```bash
firebase hosting:clone adealo-help:release-<sha7> adealo-help:live --project adealo-ce238
```

### Functions/rules rollback

1. `git revert <commit>`
2. Re-deploy:

```bash
npm run deploy:platform
```

## 5) Post-deploy smoke checks

1. Platform login/signup works.
2. Dashboard metrics endpoint returns 200 with App Check enabled session.
3. Widget config + interaction + lead capture work from allowed origins.
4. 401 returned when App Check header missing on protected platform HTTP endpoints.
5. Firestore/Storage authz checks (cross-team/cross-user reads denied).
