/* eslint-disable no-console */
const dns = require('node:dns').promises;

const args = process.argv.slice(2);

const readOption = (flag, fallback = undefined) => {
  const inline = args.find((arg) => arg.startsWith(`${flag}=`));
  if (inline) return inline.slice(flag.length + 1);
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  return fallback;
};

const normalizeDomain = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/^\@/, '')
    .replace(/\.$/, '');

const normalizeSelector = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\._domainkey.*/, '')
    .replace(/[^a-z0-9_-]/g, '');

const flattenTxt = (records) => records.map((parts) => parts.join('').trim()).filter(Boolean);

const safeResolveTxt = async (host) => {
  try {
    const rows = await dns.resolveTxt(host);
    return flattenTxt(rows);
  } catch (error) {
    if (['ENODATA', 'ENOTFOUND', 'SERVFAIL'].includes(error?.code)) return [];
    throw error;
  }
};

const safeResolveCname = async (host) => {
  try {
    return await dns.resolveCname(host);
  } catch (error) {
    if (['ENODATA', 'ENOTFOUND', 'SERVFAIL'].includes(error?.code)) return [];
    throw error;
  }
};

async function main() {
  const domain = normalizeDomain(readOption('--domain', process.env.EMAIL_DOMAIN));
  if (!domain) {
    console.error('Missing domain. Use --domain=adealo.com (or EMAIL_DOMAIN env var).');
    process.exit(1);
  }

  const selector = normalizeSelector(readOption('--selector', process.env.DKIM_SELECTOR || 'resend')) || 'resend';

  const spfHost = domain;
  const dmarcHost = `_dmarc.${domain}`;
  const dkimHost = `${selector}._domainkey.${domain}`;

  const [spfRecords, dmarcRecords, dkimTxt, dkimCname] = await Promise.all([
    safeResolveTxt(spfHost),
    safeResolveTxt(dmarcHost),
    safeResolveTxt(dkimHost),
    safeResolveCname(dkimHost)
  ]);

  const hasSpf = spfRecords.some((entry) => entry.toLowerCase().includes('v=spf1'));
  const hasDmarc = dmarcRecords.some((entry) => entry.toLowerCase().includes('v=dmarc1'));
  const hasDkim =
    dkimTxt.some((entry) => /v=dkim1|k=rsa|k=ed25519|p=/i.test(entry)) || (dkimCname && dkimCname.length > 0);

  console.log(`Domain: ${domain}`);
  console.log(`DKIM selector: ${selector}`);
  console.log(`SPF (${spfHost}): ${hasSpf ? 'OK' : 'MISSING'}`);
  console.log(`DMARC (${dmarcHost}): ${hasDmarc ? 'OK' : 'MISSING'}`);
  console.log(`DKIM (${dkimHost}): ${hasDkim ? 'OK' : 'MISSING'}`);
  console.log('');
  console.log('Resolved records:');
  console.log(`- SPF TXT: ${spfRecords.length ? spfRecords.join(' | ') : '(none)'}`);
  console.log(`- DMARC TXT: ${dmarcRecords.length ? dmarcRecords.join(' | ') : '(none)'}`);
  console.log(`- DKIM TXT: ${dkimTxt.length ? dkimTxt.join(' | ') : '(none)'}`);
  console.log(`- DKIM CNAME: ${dkimCname.length ? dkimCname.join(' | ') : '(none)'}`);

  if (!hasSpf || !hasDmarc || !hasDkim) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('DNS verification failed:', error?.message || error);
  process.exit(1);
});
