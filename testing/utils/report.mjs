import fs from 'node:fs';
import path from 'node:path';

export const createReport = (reportPath) => {
  const resolvedPath = path.resolve(process.cwd(), reportPath || 'certifier-report.json');
  const state = {
    startedAt: new Date().toISOString(),
    finishedAt: null,
    modules: [],
    summary: { pass: 0, fail: 0, skip: 0 }
  };

  const addModule = (moduleResult) => {
    state.modules.push(moduleResult);
    if (moduleResult.status === 'PASS') state.summary.pass += 1;
    if (moduleResult.status === 'FAIL') state.summary.fail += 1;
    if (moduleResult.status === 'SKIP') state.summary.skip += 1;
  };

  const finalize = () => {
    const dir = path.dirname(resolvedPath);
    fs.mkdirSync(dir, { recursive: true });
    state.finishedAt = new Date().toISOString();
    fs.writeFileSync(resolvedPath, JSON.stringify(state, null, 2));
  };

  return { state, addModule, finalize, path: resolvedPath };
};
