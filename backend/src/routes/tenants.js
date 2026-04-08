'use strict';
const express = require('express');
const bcrypt  = require('bcryptjs');
const { body, param, query: qv, validationResult } = require('express-validator');
const { query, transaction } = require('../config/database');
const { requireAuth, superAdminOnly } = require('../middleware/auth');
const { auditLog } = require('../middleware/audit');
const R = require('../utils/response');

const router = express.Router();

// Todas las rutas requieren superadmin
router.use(requireAuth, superAdminOnly);

// ─── GET /api/tenants ─────────────────────────────────────────────────────────
router.get('/', [
  qv('page').optional().isInt({ min: 1 }).toInt(),
  qv('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  qv('search').optional().trim()
], async (req, res) => {
  const page  = req.query.page  || 1;
  const limit = req.query.limit || 20;
  const offset = (page - 1) * limit;
  const search = req.query.search;

  try {
    const whereClauses = ['1=1'];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      whereClauses.push(`(t.name ILIKE $${params.length} OR t.slug ILIKE $${params.length})`);
    }

    const where = whereClauses.join(' AND ');
    params.push(limit, offset);

    const { rows } = await query(
      `SELECT t.id, t.name, t.slug, t.active, t.max_extensions, t.plan,
              t.created_at,
              COUNT(DISTINCT e.id) as extension_count,
              COUNT(DISTINCT u.id) as user_count
       FROM tenants t
       LEFT JOIN extensions e ON e.tenant_id = t.id AND e.active = true
       LEFT JOIN users u ON u.tenant_id = t.id AND u.active = true
       WHERE ${where}
       GROUP BY t.id
       ORDER BY t.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const { rows: countRows } = await query(
      `SELECT COUNT(*) FROM tenants t WHERE ${where}`,
      params.slice(0, params.length - 2)
    );

    R.paginated(res, rows, parseInt(countRows[0].count), page, limit);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/tenants/:id ─────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT t.*,
              COUNT(DISTINCT e.id) as extension_count,
              COUNT(DISTINCT u.id) as user_count,
              array_agg(DISTINCT sd.domain) FILTER (WHERE sd.domain IS NOT NULL) as sip_domains
       FROM tenants t
       LEFT JOIN extensions e ON e.tenant_id = t.id
       LEFT JOIN users u ON u.tenant_id = t.id
       LEFT JOIN sip_domains sd ON sd.tenant_id = t.id
       WHERE t.id = $1
       GROUP BY t.id`,
      [req.params.id]
    );
    if (!rows.length) return R.notFound(res, 'Tenant no encontrado');
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/tenants ────────────────────────────────────────────────────────
router.post('/', [
  body('name').trim().notEmpty().isLength({ max: 120 }),
  body('slug').trim().notEmpty().matches(/^[a-z0-9_]+$/).isLength({ max: 40 }),
  body('sipDomain').trim().notEmpty(),
  body('maxExtensions').optional().isInt({ min: 1 }).toInt(),
  body('plan').optional().isIn(['basic', 'pro', 'enterprise']),
  body('adminEmail').isEmail().normalizeEmail(),
  body('adminPassword').isLength({ min: 8 }),
  body('adminName').trim().notEmpty()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const {
    name, slug, sipDomain, maxExtensions = 50,
    plan = 'basic', adminEmail, adminPassword, adminName
  } = req.body;

  try {
    // Verificar slug único
    const { rows: exists } = await query('SELECT id FROM tenants WHERE slug = $1', [slug]);
    if (exists.length) return R.conflict(res, 'El slug ya existe');

    const { rows: domainExists } = await query('SELECT id FROM sip_domains WHERE domain = $1', [sipDomain]);
    if (domainExists.length) return R.conflict(res, 'El dominio SIP ya está registrado');

    const passwordHash = await bcrypt.hash(adminPassword, 12);

    let tenantId;
    await transaction(async (client) => {
      // Crear tenant
      const { rows: t } = await client.query(
        `INSERT INTO tenants (name, slug, max_extensions, plan, active)
         VALUES ($1, $2, $3, $4, true)
         RETURNING id`,
        [name, slug, maxExtensions, plan]
      );
      tenantId = t[0].id;

      // Registrar dominio SIP
      await client.query(
        `INSERT INTO sip_domains (tenant_id, domain, active)
         VALUES ($1, $2, true)`,
        [tenantId, sipDomain]
      );

      // Crear usuario admin
      const nameParts = adminName.split(' ');
      await client.query(
        `INSERT INTO users (tenant_id, email, password_hash, role, first_name, last_name, active)
         VALUES ($1, $2, $3, 'admin_tenant', $4, $5, true)`,
        [tenantId, adminEmail, passwordHash, nameParts[0], nameParts.slice(1).join(' ') || '']
      );
    });

    await auditLog(req, 'TENANT_CREATED', 'tenants', tenantId, { name, slug });

    const { rows: created } = await query('SELECT * FROM tenants WHERE id = $1', [tenantId]);
    R.ok(res, created[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── PATCH /api/tenants/:id ───────────────────────────────────────────────────
router.patch('/:id', [
  body('name').optional().trim().notEmpty().isLength({ max: 120 }),
  body('maxExtensions').optional().isInt({ min: 1 }).toInt(),
  body('plan').optional().isIn(['basic', 'pro', 'enterprise']),
  body('active').optional().isBoolean().toBoolean()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const { name, maxExtensions, plan, active } = req.body;
  const updates = [];
  const params  = [];

  if (name !== undefined)           { params.push(name);           updates.push(`name = $${params.length}`); }
  if (maxExtensions !== undefined)  { params.push(maxExtensions);  updates.push(`max_extensions = $${params.length}`); }
  if (plan !== undefined)           { params.push(plan);           updates.push(`plan = $${params.length}`); }
  if (active !== undefined)         { params.push(active);         updates.push(`active = $${params.length}`); }

  if (!updates.length) return R.validationError(res, [{ msg: 'Nada que actualizar' }]);

  try {
    params.push(req.params.id);
    const { rows } = await query(
      `UPDATE tenants SET ${updates.join(', ')}, updated_at = NOW()
       WHERE id = $${params.length} RETURNING *`,
      params
    );
    if (!rows.length) return R.notFound(res);

    await auditLog(req, 'TENANT_UPDATED', 'tenants', req.params.id, req.body);
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── DELETE /api/tenants/:id ──────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    // Soft delete
    const { rows } = await query(
      'UPDATE tenants SET active = false, updated_at = NOW() WHERE id = $1 RETURNING id',
      [req.params.id]
    );
    if (!rows.length) return R.notFound(res);

    await auditLog(req, 'TENANT_DELETED', 'tenants', req.params.id);
    R.ok(res, { message: 'Tenant desactivado' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
