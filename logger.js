// Minimal logger: timestamped, levelled output to stdout/stderr.
// Set LOG_LEVEL=debug in the environment to see debug output (default: info).
// Set LOG_FILE=/path/to/bot.log to also append every line to that file.
const fs = require('fs');

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = LEVELS[(process.env.LOG_LEVEL || 'info').toLowerCase()] ?? LEVELS.info;
const logFile = process.env.LOG_FILE;
let fileErrorReported = false;

function format(value) {
    if (value instanceof Error) {
        return value.stack || value.message;
    }
    if (typeof value === 'object' && value !== null) {
        try {
            return JSON.stringify(value);
        } catch {
            return String(value);
        }
    }
    return String(value);
}

function log(level, args) {
    if (LEVELS[level] < threshold) {
        return;
    }
    const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${args.map(format).join(' ')}`;
    if (LEVELS[level] >= LEVELS.warn) {
        console.error(line);
    } else {
        console.log(line);
    }
    if (logFile) {
        try {
            // sync so the last lines before a crash still reach the file
            fs.appendFileSync(logFile, line + '\n');
        } catch (err) {
            if (!fileErrorReported) {
                fileErrorReported = true;
                console.error(`Unable to write to LOG_FILE ${logFile}: ${err.message}`);
            }
        }
    }
}

module.exports = {
    debug: (...args) => log('debug', args),
    info: (...args) => log('info', args),
    warn: (...args) => log('warn', args),
    error: (...args) => log('error', args)
};
