'use strict';
const jwt    = require('jsonwebtoken');
const { isTokenBlacklisted } = require('../config/redis');
const { query }  = require('../config/database');
const R      = require('../utils/response');

const SECRET = process.env.JWT_SECRET || 'change_me_in_production';

/**
 * Genera un JWT con payload del usuario
 * @param {Object} user - { id, email, role, tenant_id }
 */
function signToken(user) {
  const jti = require('uuid').v4();
  return {
    token: jwt.sign(
      {
        sub:       user.id,
        email:     user.email,
        role:      user.role,
        tenantId:  user.tenant_id || null,
        tenantSlug:user.tenant_slug || null,
        jti
      },
      SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    ),
    jti
  };
}

/**
 * Middleware: verifica JWT en header Authorization: Bearer <token>
 * Setea req.user con el payload decodificado
 */
async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return R.forbidden(res, 'Token de autenticación requerido');
  }

  const token = header.split(' ')[1];
  try {
    const payload = jwt.verify(token, SECRET);

    // Verificar que el token no esté en la blacklist (logout)
    if (payload.jti && await isTokenBlacklisted(payload.jti)) {
      return R.forbidden(res, 'Token revocado');
    }

    req.user = payload;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return R.forbidden(res, 'Token expirado');
    }
    return R.forbidden(res, 'Token inválido');
  }
}

/**
 * Middleware: requiere rol específico
 * @param {...string} roles
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return R.forbidden(res, 'No autenticado');
    if (!roles.includes(req.user.role)) {
      return R.forbidden(res, `Requiere rol: ${roles.join(' o ')}`);
    }
    next();
  };
}

/** Solo superadmin */
const superAdminOnly = requireRole('superadmin');

/** Admin de tenant o superadmin */
const adminOrSuper = requireRole('superadmin', 'admin_tenant');

module.exports = { signToken, requireAuth, requireRole, superAdminOnly, adminOrSuper };
