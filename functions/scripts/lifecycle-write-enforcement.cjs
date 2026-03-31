/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');

const functionsRoot = path.resolve(__dirname, '..');
const adealoRoot = path.resolve(functionsRoot, '..');
const repoRoot = path.resolve(adealoRoot, '..');
const assistantRoot = path.resolve(repoRoot, '..', 'adealo-assistant');

const lifecycleStatusLiteral = /\bstatus\s*:\s*['"](open|waiting_on_customer|waiting_on_team|resolved|agent_requested|agent_connected|assigned|assigned_pending|in_queue|ended|closed)['"]/;
const canonicalLifecycleField = /\b(ownerType|ownerId|handoverState|humanFollowUpRequired)\s*:/;
const legacyLifecycleStatusLiteral = /\bstatus\s*:\s*['"](agent_requested|agent_connected|assigned|assigned_pending|in_queue|ended|closed)['"]/;

const extractJsTsMutationObjects = (text) => {
  const objects = [];
  const methodCall = /\.(?:update|set|patch)\s*\(\s*\{([\s\S]{0,3000}?)\}\s*\)/g;
  const functionCall = /(?:^|[^\.\w])(?:update|set|patch)\s*\(\s*[^,]+,\s*\{([\s\S]{0,3000}?)\}\s*\)/g;

  for (const match of text.matchAll(methodCall)) {
    const index = match.index || 0;
    objects.push({
      objectText: match[1] || '',
      index,
      contextText: text.slice(Math.max(0, index - 240), Math.min(text.length, index + 240)),
    });
  }
  for (const match of text.matchAll(functionCall)) {
    const index = match.index || 0;
    objects.push({
      objectText: match[1] || '',
      index,
      contextText: text.slice(Math.max(0, index - 240), Math.min(text.length, index + 240)),
    });
  }

  return objects;
};

const extractPythonMutationObjects = (text) => {
  const objects = [];
  const methodCall = /\.(?:update|set|patch)\s*\(\s*\{([\s\S]{0,3000}?)\}\s*\)/g;
  for (const match of text.matchAll(methodCall)) {
    const index = match.index || 0;
    objects.push({
      objectText: match[1] || '',
      index,
      contextText: text.slice(Math.max(0, index - 240), Math.min(text.length, index + 240)),
    });
  }
  return objects;
};

const summarizeSnippet = (text, index) => {
  const start = Math.max(0, index - 80);
  const end = Math.min(text.length, index + 200);
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
};

const validateFiles = (params) => {
  const { label, files, detect, extractor } = params;
  const violations = [];

  for (const file of files) {
    if (!fs.existsSync(file)) {
      violations.push({
        label,
        file,
        snippet: 'File missing (cannot validate strict writer rule).',
      });
      continue;
    }

    const text = fs.readFileSync(file, 'utf8');
    const objects = extractor(text);
    for (const payload of objects) {
      if (detect(payload)) {
        violations.push({
          label,
          file,
          snippet: summarizeSnippet(text, payload.index),
        });
      }
    }
  }

  return violations;
};

const allViolations = [];

allViolations.push(
  ...validateFiles({
    label: 'Functions non-authoritative modules must not directly write canonical lifecycle fields',
    files: [
      path.join(functionsRoot, 'src', 'queue-manager.ts'),
      path.join(functionsRoot, 'src', 'agent-notification.ts'),
      path.join(functionsRoot, 'src', 'adealo-assistant.ts'),
      path.join(functionsRoot, 'src', 'rules-engine.ts'),
    ],
    extractor: extractJsTsMutationObjects,
    detect: ({ objectText, contextText }) =>
      canonicalLifecycleField.test(objectText) ||
      (lifecycleStatusLiteral.test(objectText) && /widget_sessions/.test(contextText)),
  })
);

allViolations.push(
  ...validateFiles({
    label: 'Widget/dashboard/assistant must not directly write legacy lifecycle statuses',
    files: [
      path.join(repoRoot, 'chat-widget', 'src', 'modules', 'chat.js'),
      path.join(repoRoot, 'chat-widget', 'src', 'lib', 'firebase.js'),
      path.join(adealoRoot, 'src', 'services', 'agentHandover.ts'),
      path.join(assistantRoot, 'main.py'),
    ],
    extractor: (text) => [
      ...extractJsTsMutationObjects(text),
      ...extractPythonMutationObjects(text),
    ],
    detect: ({ objectText }) => legacyLifecycleStatusLiteral.test(objectText),
  })
);

allViolations.push(
  ...validateFiles({
    label: 'Widget/dashboard/assistant must not directly write canonical lifecycle fields outside transition requests',
    files: [
      path.join(repoRoot, 'chat-widget', 'src', 'modules', 'chat.js'),
      path.join(adealoRoot, 'src', 'services', 'agentHandover.ts'),
      path.join(assistantRoot, 'main.py'),
    ],
    extractor: (text) => [
      ...extractJsTsMutationObjects(text),
      ...extractPythonMutationObjects(text),
    ],
    detect: ({ objectText }) =>
      canonicalLifecycleField.test(objectText) || lifecycleStatusLiteral.test(objectText),
  })
);

if (allViolations.length > 0) {
  console.error('lifecycle-write-enforcement failed');
  for (const violation of allViolations) {
    console.error(`\n[${violation.label}]`);
    console.error(`file: ${violation.file}`);
    console.error(`snippet: ${violation.snippet}`);
  }
  process.exit(1);
}

console.log('lifecycle-write-enforcement passed');
