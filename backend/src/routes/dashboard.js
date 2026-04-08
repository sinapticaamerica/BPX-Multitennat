'use strict';
const express = require('express');
const { query } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { tenantScope, tenantFilter } = require('../middleware/tenant-scope');
const { getTenantPresence } = require('../config/redis');
const R = require('../utils/response');

const router = express.Router();
router.use(requireAuth, tenantScope);

// ─── GET /api/dashboard ───────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const filter = tenantFilter(req);

    // Paralelo: stats generales
    const [extRows, callRows, queueRows, presenceData] = await Promise.all([
      // Extensiones activas
      query(
        `SELECT COUNT(*) as total,
                COUNT(*) FILTER (WHERE active = true) as active
         FROM extensions WHERE ${filter.where}`,
        filter.params
      ),
      // Llamadas hoy
      query(
        `SELECT
           COUNT(*) as total_today,
           COUNT(*) FILTER (WHERE disposition = 'ANSWERED') as answered_today,
           COUNT(*) FILTER (WHERE direction = 'inbound') as inbound_today,
           COUNT(*) FILTER (WHERE direction = 'outbound') as outbound_today,
           COALESCE(SUM(billsec), 0) as total_seconds_today
         FROM cdr_records
         WHERE calldate >= CURRENT_DATE AND ${filter.where}`,
        filter.params
      ),
      // Colas
      query(
        `SELECT q.id, q.name, q.strategy,
                COUNT(DISTINCT qm.id) FILTER (WHERE qm.active) as members
         FROM queues q
         LEFT JOIN queue_members qm ON qm.queue_id = q.id
         WHERE q.${filter.where}
         GROUP BY q.id`,
        filter.params
      ),
      // Presencia (Redis)
      req.tenantSlug ? getTenantPresence(req.tenantSlug) : Promise.resolve({})
    ]);

    // Contar presencia
    const presenceSummary = Object.values(presenceData).reduce((acc, s) => {
      acc[s] = (acc[s] || 0) + 1;
      return acc;
    }, { online: 0, offline: 0, busy: 0 });

    // Llamadas últimos 7 días (chart)
    const { rows: weeklyRows } = await query(
      `SELECT DATE_TRUNC('day', calldate) as day,
              COUNT(*) as total,
              COUNT(*) FILTER (WHERE disposition = 'ANSWERED') as answered
       FROM cdr_records
       WHERE calldate >= NOW() - INTERVAL '7 days' AND ${filter.where}
       GROUP BY 1 ORDER BY 1`,
      filter.params
    );

    // Top extensiones por llamadas hoy
    const { rows: topExt } = await query(
      `SELECT src as extension, COUNT(*) as calls, SUM(billsec) as seconds
       FROM cdr_records
       WHERE calldate >= CURRENT_DATE AND ${filter.where}
       GROUP BY src ORDER BY calls DESC LIMIT 10`,
      filter.params
    );

    R.ok(res, {
      extensions: {
        total: parseInt(extRows.rows[0].total),
        active: parseInt(extRows.rows[0].active)
      },
      calls: {
        today: parseInt(callRows.rows[0].total_today),
        answered: parseInt(callRows.rows[0].answered_today),
        inbound: parseInt(callRows.rows[0].inbound_today),
        outbound: parseInt(callRows.rows[0].outbound_today),
        totalSeconds: parseInt(callRows.rows[0].total_seconds_today),
        answerRate: callRows.rows[0].total_today > 0
          ? Math.round(callRows.rows[0].answered_today / callRows.rows[0].total_today * 100)
          : 0
      },
      queues: queueRows.rows,
      presence: presenceSummary,
      charts: {
        weekly: weeklyRows,
        topExtensions: topExt
      }
    });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/dashboard/live ──────────────────────────────────────────────────
// Canales activos en tiempo real (desde AMI)
router.get('/live', async (req, res) => {
  try {
    const { getActiveChannels } = require('../services/asterisk-ami');
    const channels = await getActiveChannels();
    R.ok(res, { channels });
  } catch (err) {
    // AMI puede no estar disponible
    R.ok(res, { channels: [], error: err.message });
  }
});

// ─── GET /api/dashboard/ws-stats ─────────────────────────────────────────────
router.get('/ws-stats', async (req, res) => {
  try {
    const { getStats } = require('../services/websocket');
    R.ok(res, getStats());
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
