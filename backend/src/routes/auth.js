'use strict';
const express  = require('express');
const bcrypt   = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const { query }      = require('../config/database');
const { blacklistToken } = require('../config/redis');
const { signToken, requireAuth } = require('../middleware/auth');
const { auditLog }   = require('../middleware/audit');
const R              = require('../utils/response');

const router = express.Router();

// ─── POST /api/auth/login ─────────────────────────────────────────────────────
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const { email, password } = req.body;

  try {
    const { rows } = await query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.active,
              u.tenant_id, t.slug as tenant_slug
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.email = $1`,
      [email]
    );

    if (!rows.length) return R.forbidden(res, 'Credenciales inválidas');

    const user = rows[0];
    if (!user.active) return R.forbidden(res, 'Cuenta desactivada');

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return R.forbidden(res, 'Credenciales inválidas');

    const { token, jti } = signToken(user);

    // Actualizar last_login
    await query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);

    await auditLog(req, 'LOGIN', 'users', user.id, { email });

    R.ok(res, {
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        tenantId: user.tenant_id,
        tenantSlug: user.tenant_slug
      }
    });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/auth/logout ────────────────────────────────────────────────────
router.post('/logout', requireAuth, async (req, res) => {
  try {
    if (req.user.jti) {
      const exp = req.user.exp - Math.floor(Date.now() / 1000);
      await blacklistToken(req.user.jti, Math.max(exp, 1));
    }
    await auditLog(req, 'LOGOUT', 'users', req.user.sub);
    R.ok(res, { message: 'Sesión cerrada' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── GET /api/auth/me ─────────────────────────────────────────────────────────
router.get('/me', requireAuth, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT u.id, u.email, u.role, u.first_name, u.last_name,
              u.tenant_id, t.slug as tenant_slug, t.name as tenant_name
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.id = $1`,
      [req.user.sub]
    );
    if (!rows.length) return R.notFound(res, 'Usuario no encontrado');
    R.ok(res, rows[0]);
  } catch (err) {
    R.serverError(res, err.message);
  }
});

// ─── POST /api/auth/change-password ──────────────────────────────────────────
router.post('/change-password', requireAuth, [
  body('currentPassword').notEmpty(),
  body('newPassword').isLength({ min: 8 })
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return R.validationError(res, errors.array());

  const { currentPassword, newPassword } = req.body;

  try {
    const { rows } = await query(
      'SELECT password_hash FROM users WHERE id = $1',
      [req.user.sub]
    );
    if (!rows.length) return R.notFound(res);

    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) return R.forbidden(res, 'Contraseña actual incorrecta');

    const hash = await bcrypt.hash(newPassword, 12);
    await query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.sub, hash]);

    await auditLog(req, 'PASSWORD_CHANGE', 'users', req.user.sub);
    R.ok(res, { message: 'Contraseña actualizada' });
  } catch (err) {
    R.serverError(res, err.message);
  }
});

module.exports = router;
