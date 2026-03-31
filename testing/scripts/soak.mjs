import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);

const readOption = (flag, fallback) => {
  const inline = args.find((arg) => arg.startsWith(`${flag}=`));
  if (inline) {
    const value = inline.slice(flag.length + 1);
    return value || fallback;
  }
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  return fallback;
};

const hours = Number(readOption('--hours', '48'));
const intervalMinutes = Number(readOption('--interval-minutes', '30'));
const maxFailRate = Number(readOption('--max-fail-rate', '0.05'));
const maxRuns = Number(readOption('--max-runs', String(Math.max(1, Math.ceil((hours * 60) / intervalMinutes)))));
const onlyModules = readOption('--only', 'goLiveFlow,billingFlows');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const runOnce = (reportPath) =>
  new Promise((resolve) => {
    const runArgs = ['run.mjs', '--staging', `--only=${onlyModules}`, '--verbose', `--report=${reportPath}`];
    const child = spawn('node', runArgs, {
      cwd: process.cwd(),
      stdio: 'inherit',
      env: process.env
    });

    child.on('close', (code) => resolve(code ?? 1));
  });

const parseSummary = (reportPath) => {
  if (!fs.existsSync(reportPath)) {
    return { pass: 0, fail: 1, skip: 0 };
  }
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  return report.summary || { pass: 0, fail: 1, skip: 0 };
};

const reportsDir = path.resolve(process.cwd(), 'reports', 'soak');
fs.mkdirSync(reportsDir, { recursive: true });

const startedAt = new Date();
const results = [];

for (let i = 1; i <= maxRuns; i += 1) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const reportPath = path.join(reportsDir, `run-${String(i).padStart(3, '0')}-${stamp}.json`);

  console.log(`\n[Soak] Run ${i}/${maxRuns}`);
  const code = await runOnce(reportPath);
  const summary = parseSummary(reportPath);

  results.push({
    run: i,
    reportPath,
    exitCode: code,
    pass: Number(summary.pass || 0),
    fail: Number(summary.fail || 0),
    skip: Number(summary.skip || 0)
  });

  if (i < maxRuns) {
    await sleep(intervalMinutes * 60 * 1000);
  }
}

const failedRuns = results.filter((run) => run.exitCode !== 0 || run.fail > 0).length;
const failRate = results.length > 0 ? failedRuns / results.length : 1;

const summary = {
  startedAt: startedAt.toISOString(),
  finishedAt: new Date().toISOString(),
  config: {
    hours,
    intervalMinutes,
    onlyModules,
    maxRuns,
    maxFailRate
  },
  totals: {
    runs: results.length,
    failedRuns,
    failRate
  },
  results
};

const summaryPath = path.join(reportsDir, 'summary.json');
fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));

console.log(`\n[Soak] Summary written to ${summaryPath}`);
console.log(`[Soak] Failed runs: ${failedRuns}/${results.length} (${(failRate * 100).toFixed(2)}%)`);

if (failRate > maxFailRate) {
  console.error(`[Soak] Fail rate threshold exceeded: ${(failRate * 100).toFixed(2)}% > ${(maxFailRate * 100).toFixed(2)}%`);
  process.exit(1);
}

console.log('[Soak] Threshold passed.');
