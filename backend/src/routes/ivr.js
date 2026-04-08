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

// ─── GET /api/ivr ─────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT m.id, m.name, m.description, m.entry_extension, m.active, m.created_at,
              COUNT(n.id) as node_count
       FROM ivr_menus m
       LEFT JOIN ivr_nodes n ON n.menu_id = m.id
       WHERE m.${filter.where}
       GROUP BY m.id ORDER BY m.name`,
      filter.params
    );
    R.ok(res, rows);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/ivr/:id ─────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows: menus } = await query(
      `SELECT * FROM ivr_menus WHERE id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!menus.length) return R.notFound(res);

    const { rows: nodes } = await query(
      `SELECT * FROM ivr_nodes WHERE menu_id = $1 ORDER BY digit`,
      [req.params.id]
    );

    R.ok(res, { ...menus[0], nodes });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/ivr ────────────────────────────────────────────────────────────
router.post('/', adminOrSuper, [
  body('name').trim().notEmpty().isLength({ max: 80 }),
  body('description').optional().trim(),
  body('entryExtension').trim().notEmpty().matches(/^\d{2,6}$/),
  body('welcomeAudio').optional().trim(),
  body('timeout').optional().isInt({ min: 1, max: 30 }).toInt(),
  body('maxRetries').optional().isInt({ min: 1, max: 5 }).toInt(),
  body('nodes').optional().isArray()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  if (!req.tenantId) return R.forbidden(res, 'Tenant requerido');

  const {
    name, description = '', entryExtension,
    welcomeAudio = '', timeout = 5, maxRetries = 3,
    nodes = []
  } = req.body;

  try {
    let menuId;
    await transaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO ivr_menus
           (tenant_id, name, description, entry_extension, welcome_audio, timeout, max_retries, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true) RETURNING id`,
        [req.tenantId, name, description, entryExtension, welcomeAudio, timeout, maxRetries]
      );
      menuId = rows[0].id;

      for (const node of nodes) {
        await client.query(
          `INSERT INTO ivr_nodes (menu_id, digit, action, action_target, audio_file, description)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [menuId, node.digit, node.action, node.actionTarget || null,
           node.audioFile || null, node.description || null]
        );
      }
    });

    await auditLog(req, 'IVR_CREATED', 'ivr_menus', menuId, { name });
    const { rows } = await query('SELECT * FROM ivr_menus WHERE id = $1', [menuId]);
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── PATCH /api/ivr/:id ───────────────────────────────────────────────────────
router.patch('/:id', adminOrSuper, [
  body('name').optional().trim().notEmpty(),
  body('active').optional().isBoolean().toBoolean(),
  body('timeout').optional().isInt({ min: 1, max: 30 }).toInt()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const allowed = ['name','description','welcome_audio','timeout','max_retries','active'];
  const fieldMap = { name: 'name', description: 'description', welcomeAudio: 'welcome_audio',
                     timeout: 'timeout', maxRetries: 'max_retries', active: 'active' };
  const updates = [];
  const params  = [];

  for (const [jsKey, dbKey] of Object.entries(fieldMap)) {
    if (req.body[jsKey] !== undefined) {
      params.push(req.body[jsKey]);
      updates.push(`${dbKey} = $${params.length}`);
    }
  }
  if (!updates.length) return R.validationError(res, [{ msg: 'Nada que actualizar' }]);

  try {
    const filter = tenantFilter(req);
    params.push(req.params.id, ...filter.params);
    const { rows } = await query(
      `UPDATE ivr_menus SET ${updates.join(', ')}, updated_at = NOW()
       WHERE id = $${params.length - filter.params.length} AND ${filter.where}
       RETURNING *`,
      params
    );
    if (!rows.length) return R.notFound(res);
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── DELETE /api/ivr/:id ──────────────────────────────────────────────────────
router.delete('/:id', adminOrSuper, async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `DELETE FROM ivr_menus WHERE id = $1 AND ${filter.where} RETURNING id`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);
    await auditLog(req, 'IVR_DELETED', 'ivr_menus', req.params.id);
    R.ok(res, { message: 'IVR eliminado' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/ivr/:id/nodes ──────────────────────────────────────────────────
router.post('/:id/nodes', adminOrSuper, [
  body('digit').matches(/^[0-9*#]$/),
  body('action').isIn(['extension','queue','ivr','voicemail','hangup','playback','transfer']),
  body('actionTarget').optional().trim(),
  body('audioFile').optional().trim(),
  body('description').optional().trim()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const { digit, action, actionTarget, audioFile, description } = req.body;

  try {
    const filter = tenantFilter(req);
    const { rows: menu } = await query(
      `SELECT id FROM ivr_menus WHERE id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!menu.length) return R.notFound(res, 'Menú IVR no encontrado');

    const { rows } = await query(
      `INSERT INTO ivr_nodes (menu_id, digit, action, action_target, audio_file, description)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (menu_id, digit) DO UPDATE SET
         action = EXCLUDED.action, action_target = EXCLUDED.action_target,
         audio_file = EXCLUDED.audio_file
       RETURNING *`,
      [req.params.id, digit, action, actionTarget || null, audioFile || null, description || null]
    );
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
