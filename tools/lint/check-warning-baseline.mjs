import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const BASELINE_PATH = path.resolve(ROOT, "tools/lint/eslint-warning-baseline.json");
const UPDATE_MODE = process.argv.includes("--update");

function runEslintJson() {
  try {
    return execFileSync("npx", ["eslint", ".", "-f", "json"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 50 * 1024 * 1024,
    });
  } catch (error) {
    const stdout = error?.stdout?.toString?.() || "";
    const status = Number(error?.status || 0);
    if (status === 1 && stdout.trim()) {
      return stdout;
    }
    const stderr = error?.stderr?.toString?.() || "";
    throw new Error(`Failed to run ESLint.\n${stderr || error?.message || String(error)}`);
  }
}

function toRelativeFile(filePath) {
  return path.relative(ROOT, filePath).split(path.sep).join("/");
}

function buildWarningFingerprintMap(results) {
  const warnings = new Map();
  let errorCount = 0;

  for (const fileResult of results) {
    const file = toRelativeFile(fileResult.filePath || "");
    for (const message of fileResult.messages || []) {
      if (message.severity === 2) {
        errorCount += 1;
        continue;
      }
      if (message.severity !== 1) continue;
      const ruleId = message.ruleId || "unknown-rule";
      const text = (message.message || "").replace(/\s+/g, " ").trim();
      const fingerprint = `${ruleId}|||${file}|||${text}`;
      warnings.set(fingerprint, (warnings.get(fingerprint) || 0) + 1);
    }
  }

  return { warnings, errorCount };
}

function loadBaseline() {
  if (!existsSync(BASELINE_PATH)) {
    return { version: 1, generatedAt: null, warnings: {} };
  }
  return JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
}

function saveBaseline(warnings) {
  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    warnings: Object.fromEntries([...warnings.entries()].sort(([a], [b]) => a.localeCompare(b))),
  };
  mkdirSync(path.dirname(BASELINE_PATH), { recursive: true });
  writeFileSync(BASELINE_PATH, JSON.stringify(payload, null, 2) + "\n", "utf8");
}

function main() {
  const raw = runEslintJson();
  const parsed = JSON.parse(raw || "[]");
  const { warnings, errorCount } = buildWarningFingerprintMap(parsed);

  if (errorCount > 0) {
    console.error(`[lint:ci] ESLint reported ${errorCount} error(s). Fix errors before baseline checks.`);
    process.exit(1);
  }

  if (UPDATE_MODE) {
    saveBaseline(warnings);
    console.log(`[lint:ci] Baseline updated: ${warnings.size} warning fingerprints.`);
    return;
  }

  const baseline = loadBaseline();
  const baselineWarnings = new Map(Object.entries(baseline.warnings || {}));

  const regressions = [];
  for (const [fingerprint, count] of warnings.entries()) {
    const allowed = Number(baselineWarnings.get(fingerprint) || 0);
    if (count > allowed) {
      regressions.push({ fingerprint, extra: count - allowed });
    }
  }

  if (regressions.length > 0) {
    console.error(`[lint:ci] New warning regressions detected (${regressions.length}).`);
    for (const item of regressions.slice(0, 50)) {
      const [ruleId, file, message] = item.fingerprint.split("|||");
      console.error(`+${item.extra} ${ruleId} ${file} :: ${message}`);
    }
    if (regressions.length > 50) {
      console.error(`...and ${regressions.length - 50} more.`);
    }
    console.error("[lint:ci] If intentional, run: npm run lint:baseline:update");
    process.exit(1);
  }

  const totalWarnings = [...warnings.values()].reduce((sum, n) => sum + n, 0);
  const baselineTotal = [...baselineWarnings.values()].reduce((sum, n) => sum + Number(n || 0), 0);
  console.log(`[lint:ci] OK. warnings=${totalWarnings} baseline=${baselineTotal} regressions=0`);
}

main();
