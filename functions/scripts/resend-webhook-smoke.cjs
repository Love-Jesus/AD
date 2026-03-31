/* eslint-disable no-console */
const https = require('node:https');
const http = require('node:http');

const args = process.argv.slice(2);

const readOption = (flag, fallback = undefined) => {
  const inline = args.find((arg) => arg.startsWith(`${flag}=`));
  if (inline) return inline.slice(flag.length + 1);
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  return fallback;
};

const endpoint =
  readOption('--url', process.env.RESEND_WEBHOOK_URL) ||
  'https://us-central1-adealo-ce238.cloudfunctions.net/resendWebhookHttp';

const doPost = (url, payload, headers = {}) =>
  new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const body = JSON.stringify(payload);
    const isHttps = parsed.protocol === 'https:';
    const client = isHttps ? https : http;

    const req = client.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search || ''}`,
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          ...headers
        }
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk.toString('utf8');
        });
        res.on('end', () => {
          resolve({ status: res.statusCode || 0, body: data });
        });
      }
    );

    req.on('error', reject);
    req.write(body);
    req.end();
  });

async function main() {
  console.log(`Webhook endpoint: ${endpoint}`);

  const payload = {
    type: 'email.bounced',
    data: {
      to: ['smoke-test@example.com'],
      email_id: 'email_smoke_test',
      subject: 'Smoke test'
    }
  };

  const missingSignatureRes = await doPost(endpoint, payload);
  console.log(`No signature headers -> status ${missingSignatureRes.status}`);
  if (missingSignatureRes.status !== 400) {
    console.error('Expected status 400 for missing signature headers.');
    process.exit(1);
  }

  const invalidSignatureRes = await doPost(endpoint, payload, {
    'svix-id': 'msg_123',
    'svix-timestamp': String(Math.floor(Date.now() / 1000)),
    'svix-signature': 'v1,fake_signature'
  });
  console.log(`Invalid signature headers -> status ${invalidSignatureRes.status}`);
  if (invalidSignatureRes.status !== 401) {
    console.error('Expected status 401 for invalid webhook signature.');
    process.exit(1);
  }

  console.log('Webhook smoke checks passed (endpoint reachable + signature validation active).');
}

main().catch((error) => {
  console.error('Webhook smoke check failed:', error?.message || error);
  process.exit(1);
});
