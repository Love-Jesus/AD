export const createLogger = (verbose = false) => {
  const log = (...args) => console.log(...args);
  const info = (...args) => console.log(...args);
  const warn = (...args) => console.warn(...args);
  const error = (...args) => console.error(...args);
  const debug = (...args) => { if (verbose) console.log('[debug]', ...args); };
  return { log, info, warn, error, debug };
};
