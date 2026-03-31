import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import dotenv from 'dotenv';

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

const getEnv = (key, fallback = undefined) => {
  const value = process.env[key];
  if (value === undefined || value === null || value === '') return fallback;
  return value;
};

const required = [
  'GOOGLE_APPLICATION_CREDENTIALS',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_API_KEY',
  'FIREBASE_AUTH_DOMAIN',
  'FIREBASE_DATABASE_URL',
  'FIREBASE_STORAGE_BUCKET',
  'FIREBASE_APP_ID',
  'BASE_URL',
  'AGENT_BASE_URL',
  'API_SECRET',
  'WIDGET_ORIGIN',
  'DISALLOWED_ORIGIN'
];

const missing = required.filter((key) => !getEnv(key));

const config = {
  googleCredentialsPath: getEnv('GOOGLE_APPLICATION_CREDENTIALS'),
  projectId: getEnv('FIREBASE_PROJECT_ID'),
  apiKey: getEnv('FIREBASE_API_KEY'),
  authDomain: getEnv('FIREBASE_AUTH_DOMAIN'),
  databaseURL: getEnv('FIREBASE_DATABASE_URL'),
  storageBucket: getEnv('FIREBASE_STORAGE_BUCKET'),
  appId: getEnv('FIREBASE_APP_ID'),
  baseUrl: getEnv('BASE_URL'),
  agentBaseUrl: getEnv('AGENT_BASE_URL'),
  apiSecret: getEnv('API_SECRET'),
  widgetOrigin: getEnv('WIDGET_ORIGIN'),
  disallowedOrigin: getEnv('DISALLOWED_ORIGIN'),
  widgetAllowedOrigins: getEnv('WIDGET_ALLOWED_ORIGINS') || '',
  reportPath: getEnv('REPORT_PATH', 'certifier-report.json'),
  allowDestructive: getEnv('ALLOW_DESTRUCTIVE', '') === '1',
  allowBilling: getEnv('ALLOW_BILLING', '') === '1',
  allowLiveBilling: getEnv('ALLOW_LIVE_BILLING', '') === '1',
  allowExpensiveRateTest: getEnv('ALLOW_EXPENSIVE_RATE_TEST', '') === '1',
  billingMode: getEnv('BILLING_MODE', ''),
  billingTestToken: getEnv('BILLING_TEST_TOKEN'),
  stripeTestPriceCore: getEnv('STRIPE_TEST_PRICE_CORE', getEnv('STRIPE_TEST_PRICE_TEAM_SUPPORT')),
  stripeTestPriceAutonomous: getEnv('STRIPE_TEST_PRICE_AUTONOMOUS', getEnv('STRIPE_TEST_PRICE_ASSIST_AUTOMATE')),
  stripeTestPaymentMethodId: getEnv('STRIPE_TEST_PAYMENT_METHOD_ID'),
  stripeTestPaymentMethodToken: getEnv('STRIPE_TEST_PAYMENT_METHOD_TOKEN'),
  stripeTestWebhookSecret: getEnv('STRIPE_TEST_WEBHOOK_SECRET')
};

export { config, missing };
