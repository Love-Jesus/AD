import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);

const readOption = (flag) => {
  const inline = args.find((arg) => arg.startsWith(`${flag}=`));
  if (inline) return inline.slice(flag.length + 1);
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  return undefined;
};

const reportPath = path.resolve(process.cwd(), readOption('--report') || 'certifier-report.json');
const maxFail = Number(readOption('--max-fail') || 0);
const minPass = Number(readOption('--min-pass') || 1);

if (!fs.existsSync(reportPath)) {
  console.error(`Report not found: ${reportPath}`);
  process.exit(1);
}

const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
const summary = report.summary || { pass: 0, fail: 0, skip: 0 };
const modules = Array.isArray(report.modules) ? report.modules : [];

console.log(`Report: ${reportPath}`);
console.log(`Started: ${report.startedAt || 'unknown'}`);
console.log(`Finished: ${report.finishedAt || 'unknown'}`);
console.log(`Summary: PASS=${summary.pass || 0} FAIL=${summary.fail || 0} SKIP=${summary.skip || 0}`);

const failed = modules.filter((moduleResult) => moduleResult.status === 'FAIL');
if (failed.length > 0) {
  console.log('Failed modules:');
  for (const moduleResult of failed) {
    const check = Array.isArray(moduleResult.checks) ? moduleResult.checks.find((item) => item.ok === false) : null;
    const reason = check?.details || 'No details';
    console.log(`- ${moduleResult.name}: ${reason}`);
  }
}

if ((summary.fail || 0) > maxFail) {
  console.error(`Fail threshold exceeded: ${summary.fail || 0} > ${maxFail}`);
  process.exit(1);
}

if ((summary.pass || 0) < minPass) {
  console.error(`Pass threshold not met: ${summary.pass || 0} < ${minPass}`);
  process.exit(1);
}

console.log('Report thresholds passed.');
