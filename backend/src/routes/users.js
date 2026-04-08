'use strict';
const express = require('express');
const bcrypt  = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const { query } = require('../config/database');
const { requireAuth, adminOrSuper } = require('../middleware/auth');
const { tenantScope, tenantFilter } = require('../middleware/tenant-scope');
const { auditLog } = require('../middleware/audit');
const R = require('../utils/response');

const router = express.Router();
router.use(requireAuth, tenantScope);

// ─── GET /api/users ───────────────────────────────────────────────────────────
router.get('/', adminOrSuper, async (req, res) => {
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.role,
              u.active, u.last_login, u.created_at,
              t.name as tenant_name
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE ${filter.where}
       ORDER BY u.created_at DESC`,
      filter.params
    );
    R.ok(res, rows);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/users ──────────────────────────────────────────────────────────
router.post('/', adminOrSuper, [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }),
  body('firstName').trim().notEmpty(),
  body('lastName').trim().optional(),
  body('role').optional().isIn(['admin_tenant', 'user'])
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const { email, password, firstName, lastName = '', role = 'user' } = req.body;

  // admin_tenant solo puede crear users de su propio tenant
  if (req.user.role === 'admin_tenant' && role === 'admin_tenant' && req.user.role !== 'superadmin') {
    return R.forbidden(res, 'No puede crear admins de tenant');
  }

  if (!req.tenantId) return R.forbidden(res, 'Tenant requerido');

  try {
    const { rows: exists } = await query(
      'SELECT id FROM users WHERE email = $1', [email]
    );
    if (exists.length) return R.conflict(res, 'El email ya está registrado');

    const hash = await bcrypt.hash(password, 12);
    const { rows } = await query(
      `INSERT INTO users (tenant_id, email, password_hash, role, first_name, last_name, active)
       VALUES ($1,$2,$3,$4,$5,$6,true) RETURNING id, email, role, first_name, last_name, created_at`,
      [req.tenantId, email, hash, role, firstName, lastName]
    );

    await auditLog(req, 'USER_CREATED', 'users', rows[0].id, { email, role });
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── PATCH /api/users/:id ─────────────────────────────────────────────────────
router.patch('/:id', adminOrSuper, [
  body('firstName').optional().trim().notEmpty(),
  body('lastName').optional().trim(),
  body('active').optional().isBoolean().toBoolean(),
  body('role').optional().isIn(['admin_tenant', 'user'])
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const fieldMap = { firstName: 'first_name', lastName: 'last_name', active: 'active', role: 'role' };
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
      `UPDATE users SET ${updates.join(', ')}, updated_at = NOW()
       WHERE id = $${params.length - filter.params.length} AND ${filter.where}
       RETURNING id, email, role, first_name, last_name, active`,
      params
    );
    if (!rows.length) return R.notFound(res);

    await auditLog(req, 'USER_UPDATED', 'users', req.params.id, req.body);
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── DELETE /api/users/:id ────────────────────────────────────────────────────
router.delete('/:id', adminOrSuper, async (req, res) => {
  // No permitir auto-eliminación
  if (req.params.id === req.user.sub) {
    return R.forbidden(res, 'No puedes eliminar tu propio usuario');
  }
  try {
    const filter = tenantFilter(req);
    const { rows } = await query(
      `UPDATE users SET active = false WHERE id = $1 AND ${filter.where} RETURNING id`,
      [req.params.id, ...filter.params]
    );
    if (!rows.length) return R.notFound(res);
    await auditLog(req, 'USER_DELETED', 'users', req.params.id);
    R.ok(res, { message: 'Usuario desactivado' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
