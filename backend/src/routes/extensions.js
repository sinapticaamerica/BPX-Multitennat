'use strict';
const express = require('express');
const { body, param, query: qv, validationResult } = require('express-validator');
const { query, transaction } = require('../config/database');
const { requireAuth, adminOrSuper } = require('../middleware/auth');
const { tenantScope, tenantFilter } = require('../middleware/tenant-scope');
const { auditLog } = require('../middleware/audit');
const { provisionExtension, deprovisionExtension, rotatePassword } = require('../services/provisioning');
const R = require('../utils/response');

const router = express.Router();

router.use(requireAuth, tenantScope);

// ─── GET /api/extensions ──────────────────────────────────────────────────────
router.get('/', [
  qv('page').optional().isInt({ min: 1 }).toInt(),
  qv('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  qv('search').optional().trim()
], async (req, res) => {
  const page   = req.query.page  || 1;
  const limit  = req.query.limit || 20;
  const offset = (page - 1) * limit;
  const search = req.query.search;

  try {
    const filter = tenantFilter(req);
    const params = [...filter.params];
    let where    = filter.where;

    if (search) {
      params.push(`%${search}%`);
      where += ` AND (e.number ILIKE $${params.length} OR e.caller_id_name ILIKE $${params.length})`;
    }

    params.push(limit, offset);
    const { rows } = await query(
      `SELECT e.id, e.number, e.caller_id_name, e.ast_endpoint, e.context,
              e.active, e.provisioned_at, e.created_at,
              e.vm_password IS NOT NULL as has_voicemail,
              t.slug as tenant_slug
       FROM extensions e
       JOIN tenants t ON t.id = e.tenant_id
       WHERE ${where}
       ORDER BY e.number
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const { rows: countRows } = await query(
      `SELECT COUNT(*) FROM extensions e WHERE ${where}`,
      params.slice(0, params.length - 2)
    );

    R.paginated(res, rows, parseInt(countRows[0].count), page, limit);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/extensions/:id ──────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT e.*, t.slug as tenant_slug
       FROM extensions e
       JOIN tenants t ON t.id = e.tenant_id
       WHERE e.id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);
    // No exponer sip_password en GET
    const { sip_password, ...safe } = rows[0];
    R.ok(res, safe);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/extensions ─────────────────────────────────────────────────────
router.post('/', adminOrSuper, [
  body('number').trim().notEmpty().matches(/^\d{2,6}$/),
  body('callerIdName').trim().notEmpty().isLength({ max: 80 }),
  body('context').optional().trim()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const { number, callerIdName, context } = req.body;

  if (!req.tenantId) return R.forbidden(res, 'Tenant requerido');

  try {
    // Verificar que no exista el número en este tenant
    const { rows: exists } = await query(
      'SELECT id FROM extensions WHERE tenant_id = $1 AND number = $2',
      [req.tenantId, number]
    );
    if (exists.length) return R.conflict(res, `La extensión ${number} ya existe`);

    // Verificar límite del plan
    const { rows: countRows } = await query(
      `SELECT t.max_extensions, COUNT(e.id) as current
       FROM tenants t
       LEFT JOIN extensions e ON e.tenant_id = t.id AND e.active = true
       WHERE t.id = $1
       GROUP BY t.max_extensions`,
      [req.tenantId]
    );
    if (countRows.length && parseInt(countRows[0].current) >= countRows[0].max_extensions) {
      return R.conflict(res, 'Límite de extensiones alcanzado');
    }

    // Obtener slug del tenant
    const { rows: tRows } = await query(
      'SELECT slug FROM tenants WHERE id = $1', [req.tenantId]
    );
    const tenantSlug = req.tenantSlug || tRows[0]?.slug;

    // Crear en DB
    const { rows } = await query(
      `INSERT INTO extensions (tenant_id, number, caller_id_name, context, active)
       VALUES ($1, $2, $3, $4, true)
       RETURNING *`,
      [req.tenantId, number, callerIdName, context || `tenant_${tenantSlug}`]
    );
    const ext = rows[0];

    // Provisionar en Asterisk (PJSIP Realtime)
    const { sipPassword, vmPassword } = await provisionExtension({
      ...ext,
      tenant_slug: tenantSlug
    });

    await auditLog(req, 'EXTENSION_CREATED', 'extensions', ext.id, { number });

    R.ok(res, {
      ...ext,
      tenantSlug,
      sipPassword,   // Solo se muestra al crear
      vmPassword
    });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── PATCH /api/extensions/:id ────────────────────────────────────────────────
router.patch('/:id', adminOrSuper, [
  body('callerIdName').optional().trim().notEmpty(),
  body('active').optional().isBoolean().toBoolean()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const { callerIdName, active } = req.body;
  const updates = [];
  const params  = [];

  if (callerIdName !== undefined) { params.push(callerIdName); updates.push(`caller_id_name = $${params.length}`); }
  if (active !== undefined)       { params.push(active);       updates.push(`active = $${params.length}`); }

  if (!updates.length) return R.validationError(res, [{ msg: 'Nada que actualizar' }]);

  try {
    const filter = tenantFilter(req);
    params.push(req.params.id, ...filter.params);

    const { rows } = await query(
      `UPDATE extensions SET ${updates.join(', ')}, updated_at = NOW()
       WHERE id = $${params.length - filter.params.length} AND ${filter.where}
       RETURNING *`,
      params
    );
    if (!rows.length) return R.notFound(res);

    await auditLog(req, 'EXTENSION_UPDATED', 'extensions', req.params.id, req.body);
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── DELETE /api/extensions/:id ───────────────────────────────────────────────
router.delete('/:id', adminOrSuper, async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT e.ast_endpoint, e.tenant_id FROM extensions e
       WHERE e.id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);

    const { ast_endpoint, tenant_id } = rows[0];

    await deprovisionExtension(ast_endpoint, tenant_id);
    await query('DELETE FROM extensions WHERE id = $1', [req.params.id]);

    await auditLog(req, 'EXTENSION_DELETED', 'extensions', req.params.id, { ast_endpoint });
    R.ok(res, { message: 'Extensión eliminada' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/extensions/:id/rotate-password ────────────────────────────────
router.post('/:id/rotate-password', adminOrSuper, async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT ast_endpoint, tenant_id FROM extensions
       WHERE id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);

    const newPassword = await rotatePassword(rows[0].ast_endpoint, rows[0].tenant_id);
    await auditLog(req, 'PASSWORD_ROTATED', 'extensions', req.params.id);

    R.ok(res, { sipPassword: newPassword });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/extensions/:id/status ─────────────────────────────────────────
router.get('/:id/status', async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT e.number, e.ast_endpoint, t.slug as tenant_slug
       FROM extensions e
       JOIN tenants t ON t.id = e.tenant_id
       WHERE e.id = $1 AND ${filter.where}`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);

    const { getTenantPresence } = require('../config/redis');
    const presence = await getTenantPresence(rows[0].tenant_slug);
    const status   = presence[rows[0].number] || 'offline';

    R.ok(res, { number: rows[0].number, status });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
