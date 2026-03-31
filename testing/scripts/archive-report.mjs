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

const sourcePath = path.resolve(process.cwd(), readOption('--report') || 'certifier-report.json');
if (!fs.existsSync(sourcePath)) {
  console.error(`Source report not found: ${sourcePath}`);
  process.exit(1);
}

const now = new Date();
const stamp =
  [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0')
  ].join('') +
  '-' +
  [
    String(now.getUTCHours()).padStart(2, '0'),
    String(now.getUTCMinutes()).padStart(2, '0'),
    String(now.getUTCSeconds()).padStart(2, '0')
  ].join('');

const outputDir = path.resolve(process.cwd(), 'reports');
fs.mkdirSync(outputDir, { recursive: true });

const archivedPath = path.join(outputDir, `certifier-report-${stamp}.json`);
const latestPath = path.join(outputDir, 'latest.json');

fs.copyFileSync(sourcePath, archivedPath);
fs.copyFileSync(sourcePath, latestPath);

console.log(`Archived report: ${archivedPath}`);
console.log(`Updated latest report: ${latestPath}`);
