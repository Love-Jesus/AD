/**
 * Centralized logging utility for the application
 * Provides environment-aware logging levels
 */

interface Logger {
  debug: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

const isDevelopment = import.meta.env.DEV;

const createLogger = (): Logger => {
  return {
    debug: (...args: unknown[]) => {
      if (isDevelopment) {
        console.debug('[DEBUG]', ...args);
      }
    },
    info: (...args: unknown[]) => {
      console.info('[INFO]', ...args);
    },
    warn: (...args: unknown[]) => {
      console.warn('[WARN]', ...args);
    },
    error: (...args: unknown[]) => {
      console.error('[ERROR]', ...args);
    }
  };
};

export const logger = createLogger();

// Legacy console wrapper for gradual migration
export const consoleLogger = {
  log: (...args: unknown[]) => logger.debug(...args),
  info: (...args: unknown[]) => logger.info(...args),
  warn: (...args: unknown[]) => logger.warn(...args),
  error: (...args: unknown[]) => logger.error(...args),
  debug: (...args: unknown[]) => logger.debug(...args)
};
