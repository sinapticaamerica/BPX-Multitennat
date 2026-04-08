'use strict';
const express   = require('express');
const { query: qv, validationResult } = require('express-validator');
const { query }  = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { tenantScope, tenantFilter } = require('../middleware/tenant-scope');
const R = require('../utils/response');

const router = express.Router();
router.use(requireAuth, tenantScope);

// ─── GET /api/cdr ─────────────────────────────────────────────────────────────
router.get('/', [
  qv('page').optional().isInt({ min: 1 }).toInt(),
  qv('limit').optional().isInt({ min: 1, max: 500 }).toInt(),
  qv('from').optional().isISO8601(),
  qv('to').optional().isISO8601(),
  qv('src').optional().trim(),
  qv('dst').optional().trim(),
  qv('disposition').optional().isIn(['ANSWERED','NO ANSWER','BUSY','FAILED']),
  qv('direction').optional().isIn(['inbound','outbound','internal'])
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const page   = req.query.page  || 1;
  const limit  = req.query.limit || 50;
  const offset = (page - 1) * limit;

  try {
    const filter = tenantFilter(req);
    const params = [...filter.params];
    const clauses = [filter.where];

    if (req.query.from) {
      params.push(req.query.from);
      clauses.push(`calldate >= $${params.length}`);
    }
    if (req.query.to) {
      params.push(req.query.to);
      clauses.push(`calldate <= $${params.length}`);
    }
    if (req.query.src) {
      params.push(`%${req.query.src}%`);
      clauses.push(`src ILIKE $${params.length}`);
    }
    if (req.query.dst) {
      params.push(`%${req.query.dst}%`);
      clauses.push(`dst ILIKE $${params.length}`);
    }
    if (req.query.disposition) {
      params.push(req.query.disposition);
      clauses.push(`disposition = $${params.length}`);
    }
    if (req.query.direction) {
      params.push(req.query.direction);
      clauses.push(`direction = $${params.length}`);
    }

    const where = clauses.join(' AND ');
    params.push(limit, offset);

    const { rows } = await query(
      `SELECT id, calldate, src, dst, duration, billsec, disposition,
              direction, channel, dstchannel, uniqueid, recording_file
       FROM cdr_records
       WHERE ${where}
       ORDER BY calldate DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const { rows: countRows } = await query(
      `SELECT COUNT(*), SUM(billsec) as total_seconds,
              COUNT(*) FILTER (WHERE disposition = 'ANSWERED') as answered
       FROM cdr_records WHERE ${where}`,
      params.slice(0, params.length - 2)
    );

    R.ok(res, {
      records: rows,
      pagination: {
        total: parseInt(countRows[0].count),
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(parseInt(countRows[0].count) / limit)
      },
      stats: {
        totalSeconds: parseInt(countRows[0].total_seconds) || 0,
        answered: parseInt(countRows[0].answered) || 0
      }
    });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/cdr/stats ───────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const filter = tenantFilter(req);

    const { rows } = await query(
      `SELECT
         COUNT(*) as total_calls,
         COUNT(*) FILTER (WHERE disposition = 'ANSWERED') as answered,
         COUNT(*) FILTER (WHERE disposition = 'NO ANSWER') as no_answer,
         COUNT(*) FILTER (WHERE disposition = 'BUSY') as busy,
         COUNT(*) FILTER (WHERE direction = 'inbound') as inbound,
         COUNT(*) FILTER (WHERE direction = 'outbound') as outbound,
         COUNT(*) FILTER (WHERE direction = 'internal') as internal,
         ROUND(AVG(billsec) FILTER (WHERE disposition = 'ANSWERED'), 1) as avg_duration,
         SUM(billsec) as total_seconds,
         ROUND(
           COUNT(*) FILTER (WHERE disposition = 'ANSWERED')::numeric /
           NULLIF(COUNT(*), 0) * 100, 1
         ) as answer_rate
       FROM cdr_records
       WHERE calldate >= NOW() - INTERVAL '30 days' AND ${filter.where}`,
      filter.params
    );

    // Llamadas por hora (últimas 24h)
    const { rows: hourly } = await query(
      `SELECT DATE_TRUNC('hour', calldate) as hour, COUNT(*) as calls
       FROM cdr_records
       WHERE calldate >= NOW() - INTERVAL '24 hours' AND ${filter.where}
       GROUP BY 1 ORDER BY 1`,
      filter.params
    );

    // Llamadas por día (último mes)
    const { rows: daily } = await query(
      `SELECT DATE_TRUNC('day', calldate) as day, COUNT(*) as calls,
              SUM(billsec) as seconds
       FROM cdr_records
       WHERE calldate >= NOW() - INTERVAL '30 days' AND ${filter.where}
       GROUP BY 1 ORDER BY 1`,
      filter.params
    );

    R.ok(res, { summary: rows[0], hourly, daily });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/cdr/export ─────────────────────────────────────────────────────
router.get('/export', [
  qv('format').optional().isIn(['csv', 'xlsx']),
  qv('from').optional().isISO8601(),
  qv('to').optional().isISO8601()
], async (req, res) => {
  const format = req.query.format || 'csv';

  try {
    const filter = tenantFilter(req);
    const params = [...filter.params];
    const clauses = [filter.where];

    if (req.query.from) { params.push(req.query.from); clauses.push(`calldate >= $${params.length}`); }
    if (req.query.to)   { params.push(req.query.to);   clauses.push(`calldate <= $${params.length}`); }

    const { rows } = await query(
      `SELECT calldate, src, dst, duration, billsec, disposition, direction, uniqueid
       FROM cdr_records WHERE ${clauses.join(' AND ')}
       ORDER BY calldate DESC LIMIT 10000`,
      params
    );

    if (format === 'csv') {
      const header = 'Fecha,Origen,Destino,Duración,Seg. Facturables,Disposición,Dirección,UniqueID\n';
      const csvRows = rows.map(r =>
        `"${r.calldate}","${r.src}","${r.dst}",${r.duration},${r.billsec},"${r.disposition}","${r.direction}","${r.uniqueid}"`
      ).join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="cdr_${Date.now()}.csv"`);
      return res.send(header + csvRows);
    }

    if (format === 'xlsx') {
      const ExcelJS = require('exceljs');
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('CDR');

      ws.columns = [
        { header: 'Fecha',             key: 'calldate',    width: 22 },
        { header: 'Origen',            key: 'src',         width: 15 },
        { header: 'Destino',           key: 'dst',         width: 15 },
        { header: 'Duración (s)',      key: 'duration',    width: 14 },
        { header: 'Facturables (s)',   key: 'billsec',     width: 16 },
        { header: 'Disposición',       key: 'disposition', width: 15 },
        { header: 'Dirección',         key: 'direction',   width: 12 },
        { header: 'UniqueID',          key: 'uniqueid',    width: 30 }
      ];

      ws.addRows(rows);
      ws.getRow(1).font = { bold: true };

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="cdr_${Date.now()}.xlsx"`);
      await wb.xlsx.write(res);
      return res.end();
    }
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
