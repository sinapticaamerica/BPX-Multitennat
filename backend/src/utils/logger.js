'use strict';
const { createLogger, format, transports } = require('winston');

const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.errors({ stack: true }),
    format.json()
  ),
  defaultMeta: { service: 'pbx-backend' },
  transports: [
    new transports.Console({
      format: format.combine(
        format.colorize(),
        format.printf(({ timestamp, level, message, ...meta }) => {
          const extra = Object.keys(meta).length && meta.service !== 'pbx-backend'
            ? ' ' + JSON.stringify(meta)
            : '';
          return `${timestamp} ${level}: ${message}${extra}`;
        })
      )
    }),
    new transports.File({
      filename: process.env.LOG_DIR ? `${process.env.LOG_DIR}/error.log` : '/tmp/pbx-error.log',
      level: 'error'
    }),
    new transports.File({
      filename: process.env.LOG_DIR ? `${process.env.LOG_DIR}/combined.log` : '/tmp/pbx.log'
    })
  ]
});

module.exports = logger;
