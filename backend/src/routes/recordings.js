'use strict';
const express = require('express');
const path    = require('path');
const fs      = require('fs');
const { query: qv, validationResult } = require('express-validator');
const { query } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { tenantScope, tenantFilter } = require('../middleware/tenant-scope');
const R = require('../utils/response');

const RECORDINGS_DIR = process.env.RECORDINGS_DIR || '/var/spool/asterisk/monitor';

const router = express.Router();
router.use(requireAuth, tenantScope);

// ─── GET /api/recordings ──────────────────────────────────────────────────────
router.get('/', [
  qv('page').optional().isInt({ min: 1 }).toInt(),
  qv('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  qv('from').optional().isISO8601(),
  qv('to').optional().isISO8601()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const page   = req.query.page  || 1;
  const limit  = req.query.limit || 20;
  const offset = (page - 1) * limit;

  try {
    const filter = tenantFilter(req);
    const params = [...filter.params];
    const clauses = [filter.where];

    if (req.query.from) { params.push(req.query.from); clauses.push(`r.created_at >= $${params.length}`); }
    if (req.query.to)   { params.push(req.query.to);   clauses.push(`r.created_at <= $${params.length}`); }

    const where = clauses.join(' AND ');
    params.push(limit, offset);

    const { rows } = await query(
      `SELECT r.id, r.filename, r.duration, r.size_bytes, r.created_at,
              c.src, c.dst, c.calldate, c.uniqueid
       FROM recordings r
       LEFT JOIN cdr_records c ON c.ast_uniqueid = r.cdr_uniqueid
       WHERE ${where}
       ORDER BY r.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const { rows: countRows } = await query(
      `SELECT COUNT(*) FROM recordings r WHERE ${where}`,
      params.slice(0, params.length - 2)
    );

    R.paginated(res, rows, parseInt(countRows[0].count), page, limit);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/recordings/:id/download ─────────────────────────────────────────
router.get('/:id/download', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT r.filename FROM recordings r
       WHERE r.id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);

    const filename = rows[0].filename;
    // Sanitizar path: solo nombre de archivo, sin traversal
    const safeName = path.basename(filename);
    const filePath = path.join(RECORDINGS_DIR, safeName);

    if (!fs.existsSync(filePath)) {
      return R.notFound(res, 'Archivo de grabación no encontrado');
    }

    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Type', 'audio/wav');
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/recordings/:id/stream ──────────────────────────────────────────
// Streaming parcial para reproductores de audio (HTTP Range)
router.get('/:id/stream', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT r.filename, r.size_bytes FROM recordings r
       WHERE r.id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);

    const safeName = path.basename(rows[0].filename);
    const filePath = path.join(RECORDINGS_DIR, safeName);

    if (!fs.existsSync(filePath)) {
      return R.notFound(res, 'Archivo no encontrado');
    }

    const stat  = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;

    if (range) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(startStr, 10);
      const end   = endStr ? parseInt(endStr, 10) : total - 1;
      const chunkSize = end - start + 1;

      res.writeHead(206, {
        'Content-Range':  `bytes ${start}-${end}/${total}`,
        'Accept-Ranges':  'bytes',
        'Content-Length': chunkSize,
        'Content-Type':   'audio/wav'
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': total,
        'Content-Type':   'audio/wav',
        'Accept-Ranges':  'bytes'
      });
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── DELETE /api/recordings/:id ───────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `DELETE FROM recordings WHERE id = $1 AND ${filter.where} RETURNING filename`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);

    // Eliminar archivo físico si existe
    const safeName = path.basename(rows[0].filename);
    const filePath = path.join(RECORDINGS_DIR, safeName);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    R.ok(res, { message: 'Grabación eliminada' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
