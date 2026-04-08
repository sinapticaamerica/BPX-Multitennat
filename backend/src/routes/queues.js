'use strict';
const express = require('express');
const { body, validationResult } = require('express-validator');
const { query, transaction } = require('../config/database');
const { requireAuth, adminOrSuper } = require('../middleware/auth');
const { tenantScope, tenantFilter } = require('../middleware/tenant-scope');
const { auditLog } = require('../middleware/audit');
const R = require('../utils/response');

const router = express.Router();
router.use(requireAuth, tenantScope);

// ─── GET /api/queues ──────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT q.*,
              COUNT(DISTINCT qm.id) as member_count
       FROM queues q
       LEFT JOIN queue_members qm ON qm.queue_id = q.id AND qm.active = true
       WHERE q.${filter.where}
       GROUP BY q.id
       ORDER BY q.name`,
      filter.params
    );
    R.ok(res, rows);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/queues/:id ──────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT q.*,
              json_agg(json_build_object(
                'id', qm.id,
                'extension_id', qm.extension_id,
                'number', e.number,
                'name', e.caller_id_name,
                'penalty', qm.penalty
              )) FILTER (WHERE qm.id IS NOT NULL) as members
       FROM queues q
       LEFT JOIN queue_members qm ON qm.queue_id = q.id AND qm.active = true
       LEFT JOIN extensions e ON e.id = qm.extension_id
       WHERE q.id = $1 AND q.${filter.where}
       GROUP BY q.id`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/queues ─────────────────────────────────────────────────────────
router.post('/', adminOrSuper, [
  body('name').trim().notEmpty().matches(/^[a-z0-9_-]+$/i).isLength({ max: 80 }),
  body('strategy').optional().isIn(['ringall','leastrecent','fewestcalls','random','rrmemory','linear','wrandom']),
  body('timeout').optional().isInt({ min: 5, max: 300 }).toInt(),
  body('wrapuptime').optional().isInt({ min: 0, max: 120 }).toInt(),
  body('maxlen').optional().isInt({ min: 0 }).toInt(),
  body('musiconhold').optional().trim(),
  body('announce').optional().trim(),
  body('members').optional().isArray()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  if (!req.tenantId) return R.forbidden(res, 'Tenant requerido');

  const {
    name, strategy = 'ringall', timeout = 20,
    wrapuptime = 0, maxlen = 0, musiconhold = 'default',
    announce = '', members = []
  } = req.body;

  try {
    const { rows: exists } = await query(
      'SELECT id FROM queues WHERE tenant_id = $1 AND name = $2',
      [req.tenantId, name]
    );
    if (exists.length) return R.conflict(res, 'Ya existe una cola con ese nombre');

    let queueId;
    await transaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO queues (tenant_id, name, strategy, timeout, wrapuptime, maxlen, musiconhold, announce, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true) RETURNING id`,
        [req.tenantId, name, strategy, timeout, wrapuptime, maxlen, musiconhold, announce]
      );
      queueId = rows[0].id;

      for (const m of members) {
        await client.query(
          `INSERT INTO queue_members (queue_id, extension_id, penalty, active)
           VALUES ($1, $2, $3, true)`,
          [queueId, m.extensionId, m.penalty || 0]
        );
      }
    });

    await auditLog(req, 'QUEUE_CREATED', 'queues', queueId, { name });
    const { rows: created } = await query(
      'SELECT * FROM queues WHERE id = $1', [queueId]
    );
    R.ok(res, created[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── PATCH /api/queues/:id ────────────────────────────────────────────────────
router.patch('/:id', adminOrSuper, [
  body('strategy').optional().isIn(['ringall','leastrecent','fewestcalls','random','rrmemory','linear','wrandom']),
  body('timeout').optional().isInt({ min: 5, max: 300 }).toInt(),
  body('wrapuptime').optional().isInt({ min: 0, max: 120 }).toInt(),
  body('active').optional().isBoolean().toBoolean()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const allowed = ['strategy','timeout','wrapuptime','maxlen','musiconhold','announce','active'];
  const updates = [];
  const params  = [];

  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      params.push(req.body[key]);
      updates.push(`${key} = $${params.length}`);
    }
  }
  if (!updates.length) return R.validationError(res, [{ msg: 'Nada que actualizar' }]);

  try {
    const filter = tenantFilter(req);
    params.push(req.params.id, ...filter.params);
    const { rows } = await query(
      `UPDATE queues SET ${updates.join(', ')}, updated_at = NOW()
       WHERE id = $${params.length - filter.params.length} AND ${filter.where}
       RETURNING *`,
      params
    );
    if (!rows.length) return R.notFound(res);
    await auditLog(req, 'QUEUE_UPDATED', 'queues', req.params.id, req.body);
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── DELETE /api/queues/:id ───────────────────────────────────────────────────
router.delete('/:id', adminOrSuper, async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `DELETE FROM queues WHERE id = $1 AND ${filter.where} RETURNING id`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);
    await auditLog(req, 'QUEUE_DELETED', 'queues', req.params.id);
    R.ok(res, { message: 'Cola eliminada' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/queues/:id/members ─────────────────────────────────────────────
router.post('/:id/members', adminOrSuper, [
  body('extensionId').isUUID(),
  body('penalty').optional().isInt({ min: 0, max: 10 }).toInt()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const { extensionId, penalty = 0 } = req.body;

  try {
    const filter = tenantFilter(req);
    // Verificar que la cola pertenece al tenant
    const { rows: q } = await query(
      `SELECT id FROM queues WHERE id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!q.length) return R.notFound(res, 'Cola no encontrada');

    // Verificar que la extensión pertenece al tenant
    const { rows: e } = await query(
      `SELECT id FROM extensions WHERE id = $1 AND ${filter.where}`,
      [extensionId, ...filter.params]
    );
    if (!e.length) return R.notFound(res, 'Extensión no encontrada');

    await query(
      `INSERT INTO queue_members (queue_id, extension_id, penalty, active)
       VALUES ($1, $2, $3, true)
       ON CONFLICT (queue_id, extension_id) DO UPDATE SET active = true, penalty = $3`,
      [req.params.id, extensionId, penalty]
    );

    R.ok(res, { message: 'Agente agregado a la cola' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── DELETE /api/queues/:id/members/:memberId ─────────────────────────────────
router.delete('/:id/members/:memberId', adminOrSuper, async (req, res) => {
  try {
    const { rows } = await query(
      'UPDATE queue_members SET active = false WHERE id = $1 AND queue_id = $2 RETURNING id',
      [req.params.memberId, req.params.id]
    );
    if (!rows.length) return R.notFound(res);
    R.ok(res, { message: 'Agente removido de la cola' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
