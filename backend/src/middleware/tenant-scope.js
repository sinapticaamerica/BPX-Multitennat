'use strict';
const { query } = require('../config/database');
const R = require('../utils/response');

/**
 * MIDDLEWARE CRÍTICO DE SEGURIDAD:
 * Garantiza que cada request solo acceda a datos de su propio tenant.
 *
 * - Superadmin: puede especificar cualquier tenant via header X-Tenant-ID
 *   o parámetro :tenantId en la ruta
 * - Admin/User: solo puede acceder a su propio tenant (del JWT)
 *
 * Setea req.tenantId y req.tenantSlug en todos los casos.
 */
async function tenantScope(req, res, next) {
  if (!req.user) return R.forbidden(res, 'No autenticado');

  const { role, tenantId: jwtTenantId } = req.user;

  // Superadmin puede operar sobre cualquier tenant
  if (role === 'superadmin') {
    const targetId =
      req.params.tenantId ||
      req.headers['x-tenant-id'] ||
      req.body?.tenantId ||
      req.query?.tenantId;

    if (targetId) {
      const { rows } = await query(
        'SELECT id, slug FROM tenants WHERE id = $1 AND active = true',
        [targetId]
      );
      if (!rows.length) return R.notFound(res, 'Tenant no encontrado');
      req.tenantId   = rows[0].id;
      req.tenantSlug = rows[0].slug;
    }
    // Superadmin sin tenant específico = acceso global
    return next();
  }

  // Admin/User: usar el tenantId del JWT
  if (!jwtTenantId) {
    return R.forbidden(res, 'Usuario sin tenant asignado');
  }

  // Verificar que no está intentando acceder a otro tenant
  const routeTenantId = req.params.tenantId;
  if (routeTenantId && routeTenantId !== jwtTenantId) {
    return R.forbidden(res, 'Acceso denegado a este tenant');
  }

  // Cargar datos del tenant
  const { rows } = await query(
    'SELECT id, slug FROM tenants WHERE id = $1 AND active = true',
    [jwtTenantId]
  );
  if (!rows.length) return R.forbidden(res, 'Tenant inactivo o no encontrado');

  req.tenantId   = rows[0].id;
  req.tenantSlug = rows[0].slug;
  next();
}

/**
 * Helper: añade filtro de tenant_id automáticamente a queries.
 * Uso: const filter = tenantFilter(req); query('SELECT * FROM t WHERE ' + filter.where, filter.params)
 */
function tenantFilter(req, existingParams = []) {
  if (!req.tenantId) return { where: '1=1', params: existingParams };
  const idx = existingParams.length + 1;
  return {
    where: `tenant_id = $${idx}`,
    params: [...existingParams, req.tenantId]
  };
}

module.exports = { tenantScope, tenantFilter };
