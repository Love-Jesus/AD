import * as Sentry from '@sentry/node';
import { logger } from 'firebase-functions';

const DEFAULT_FUNCTIONS_SENTRY_DSN = 'https://7f77f0e39b9436751a00a4dce9935cdd@o4510369065598976.ingest.de.sentry.io/4510929156440144';
const SENSITIVE_KEY_PATTERN = /(authorization|cookie|token|secret|password|api[-_]?key|session|email|phone)/i;

let sentryInitialized = false;

function parseBooleanEnv(name: string, fallback: boolean): boolean {
  const rawValue = process.env[name];
  if (typeof rawValue !== 'string') return fallback;
  const normalized = rawValue.trim().toLowerCase();
  if (!normalized) return fallback;
  return normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no';
}

function parseNumberEnv(name: string, fallback: number): number {
  const rawValue = process.env[name];
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

function clampSampleRate(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function sanitizeSentryPayload(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[Truncated]';

  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeSentryPayload(entry, depth + 1));
  }

  if (value && typeof value === 'object') {
    const inputRecord = value as Record<string, unknown>;
    const outputRecord: Record<string, unknown> = {};
    for (const [key, nestedValue] of Object.entries(inputRecord)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        outputRecord[key] = '[Redacted]';
      } else {
        outputRecord[key] = sanitizeSentryPayload(nestedValue, depth + 1);
      }
    }
    return outputRecord;
  }

  return value;
}

const beforeSend = (event: any) => {
  try {
    return sanitizeSentryPayload(event) as any;
  } catch {
    return event;
  }
};

const beforeBreadcrumb = (breadcrumb: any) => {
  try {
    return sanitizeSentryPayload(breadcrumb) as any;
  } catch {
    return breadcrumb;
  }
};

const toError = (error: unknown): Error => {
  if (error instanceof Error) return error;
  if (typeof error === 'string') return new Error(error);
  try {
    return new Error(JSON.stringify(error));
  } catch {
    return new Error(String(error));
  }
};

export const initFunctionsSentry = (): void => {
  if (sentryInitialized) return;

  const dsn = (
    process.env.FUNCTIONS_SENTRY_DSN ||
    process.env.SENTRY_DSN ||
    DEFAULT_FUNCTIONS_SENTRY_DSN
  ).trim();

  if (!dsn) {
    logger.info('Functions Sentry disabled: no DSN configured');
    sentryInitialized = true;
    return;
  }

  try {
    Sentry.init({
      dsn,
      environment: (
        process.env.FUNCTIONS_SENTRY_ENVIRONMENT ||
        process.env.SENTRY_ENVIRONMENT ||
        process.env.GCLOUD_PROJECT ||
        'production'
      ).trim(),
      release: (
        process.env.FUNCTIONS_SENTRY_RELEASE ||
        process.env.SENTRY_RELEASE ||
        process.env.K_REVISION ||
        'adealo-functions@local'
      ).trim(),
      sendDefaultPii: parseBooleanEnv('FUNCTIONS_SENTRY_SEND_DEFAULT_PII', false),
      tracesSampleRate: clampSampleRate(parseNumberEnv('FUNCTIONS_SENTRY_TRACES_SAMPLE_RATE', 0.2)),
      profilesSampleRate: clampSampleRate(parseNumberEnv('FUNCTIONS_SENTRY_PROFILES_SAMPLE_RATE', 0.05)),
      maxBreadcrumbs: Math.max(0, Math.floor(parseNumberEnv('FUNCTIONS_SENTRY_MAX_BREADCRUMBS', 100))),
      beforeSend,
      beforeBreadcrumb,
    });

    Sentry.setTag('service', 'adealo-functions');
    Sentry.setTag('component', 'firebase-functions');
    Sentry.setContext('runtime', {
      gcloudProject: process.env.GCLOUD_PROJECT || null,
      kService: process.env.K_SERVICE || null,
      kRevision: process.env.K_REVISION || null,
    });

    process.on('uncaughtExceptionMonitor', (error) => {
      Sentry.captureException(error);
    });

    process.on('unhandledRejection', (reason) => {
      Sentry.captureException(toError(reason));
    });

    logger.info('Functions Sentry initialized');
  } catch (error) {
    logger.error('Functions Sentry initialization failed', toError(error));
  }

  sentryInitialized = true;
};

export const captureFunctionsException = (
  error: unknown,
  context?: Record<string, unknown>
): void => {
  initFunctionsSentry();

  const normalizedError = toError(error);
  if (context && typeof context === 'object') {
    Sentry.withScope((scope) => {
      for (const [key, value] of Object.entries(context)) {
        scope.setExtra(key, sanitizeSentryPayload(value));
      }
      Sentry.captureException(normalizedError);
    });
    return;
  }
  Sentry.captureException(normalizedError);
};
