/* eslint-disable no-console */
const { execSync } = require('child_process');

const steps = [
  'node scripts/lifecycle-contract-selftest.cjs',
  'node scripts/lifecycle-transition-selftest.cjs',
  'node scripts/lifecycle-write-enforcement.cjs',
];

if (process.env.RUN_EMULATOR_LIFECYCLE_TESTS === '1') {
  steps.push('node scripts/lifecycle-emulator-integration.cjs');
}

for (const step of steps) {
  console.log(`\n> ${step}`);
  execSync(step, { stdio: 'inherit' });
}

console.log('\nlifecycle release gate passed');
