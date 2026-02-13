"use strict";
/**
 * Logger Utility
 * This utility provides a simple logging interface for the application.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = exports.LogLevel = void 0;
exports.setLogLevel = setLogLevel;
exports.getLogLevel = getLogLevel;
exports.createLogger = createLogger;
// Log levels
var LogLevel;
(function (LogLevel) {
    LogLevel[LogLevel["DEBUG"] = 0] = "DEBUG";
    LogLevel[LogLevel["INFO"] = 1] = "INFO";
    LogLevel[LogLevel["WARN"] = 2] = "WARN";
    LogLevel[LogLevel["ERROR"] = 3] = "ERROR";
})(LogLevel || (exports.LogLevel = LogLevel = {}));
// Current log level (can be changed at runtime)
let currentLogLevel = LogLevel.INFO;
// Set the log level
function setLogLevel(level) {
    currentLogLevel = level;
}
// Get the current log level
function getLogLevel() {
    return currentLogLevel;
}
/**
 * Create a logger for a specific module
 * @param module The module name
 * @returns A logger instance
 */
function createLogger(module) {
    return {
        debug(message, ...args) {
            if (currentLogLevel <= LogLevel.DEBUG) {
                console.debug(`[${module}] ${message}`, ...args);
            }
        },
        info(message, ...args) {
            if (currentLogLevel <= LogLevel.INFO) {
                console.info(`[${module}] ${message}`, ...args);
            }
        },
        warn(message, ...args) {
            if (currentLogLevel <= LogLevel.WARN) {
                console.warn(`[${module}] ${message}`, ...args);
            }
        },
        error(message, ...args) {
            if (currentLogLevel <= LogLevel.ERROR) {
                console.error(`[${module}] ${message}`, ...args);
            }
        }
    };
}
// Default logger
exports.logger = createLogger('Widget');
//# sourceMappingURL=logger.js.map