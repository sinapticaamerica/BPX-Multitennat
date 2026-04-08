'use strict';
const express      = require('express');
const cors         = require('cors');
const helmet       = require('helmet');
const morgan       = require('morgan');
const rateLimit    = require('express-rate-limit');
const logger       = require('./utils/logger');

// Rutas
const authRoutes       = require('./routes/auth');
const tenantRoutes     = require('./routes/tenants');
const extensionRoutes  = require('./routes/extensions');
const queueRoutes      = require('./routes/queues');
const ivrRoutes        = require('./routes/ivr');
const cdrRoutes        = require('./routes/cdr');
const recordingRoutes  = require('./routes/recordings');
const dashboardRoutes  = require('./routes/dashboard');
const userRoutes       = require('./routes/users');

const app = express();

// ── Seguridad básica ──────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-ID']
}));

// ── Rate limiting global ──────────────────────────────────
app.use(rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas peticiones, intenta más tarde' }
}));

// Rate limiting más estricto para auth
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Demasiados intentos de login' }
});

// ── Parsers ───────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ── Logging HTTP ──────────────────────────────────────────
app.use(morgan('combined', {
  stream: { write: (msg) => logger.http(msg.trim()) }
}));

// ── Health check ──────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'pbx-backend',
    version: '2.0.0',
    timestamp: new Date().toISOString()
  });
});

// ── Rutas de la API ───────────────────────────────────────
app.use('/api/auth',        authLimiter, authRoutes);
app.use('/api/tenants',     tenantRoutes);
app.use('/api/extensions',  extensionRoutes);
app.use('/api/queues',      queueRoutes);
app.use('/api/ivr',         ivrRoutes);
app.use('/api/cdr',         cdrRoutes);
app.use('/api/recordings',  recordingRoutes);
app.use('/api/dashboard',   dashboardRoutes);
app.use('/api/users',       userRoutes);

// ── 404 ───────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// ── Error handler global ──────────────────────────────────
app.use((err, req, res, next) => {
  logger.error('Error no manejado:', { err: err.message, stack: err.stack });

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido en el cuerpo' });
  }

  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production'
      ? 'Error interno del servidor'
      : err.message
  });
});

module.exports = app;
