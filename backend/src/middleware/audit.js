'use strict';
const { query } = require('../config/database');
const logger    = require('../utils/logger');

/**
 * Registra una acción en el log de auditoría.
 * Llamar explícitamente en rutas críticas (no como middleware global).
 */
async function auditLog(req, action, resource, resourceId, details = {}) {
  try {
    await query(
      `INSERT INTO audit_logs (tenant_id, user_id, action, resource, resource_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        req.tenantId   || null,
        req.user?.sub  || null,
        action,
        resource,
        resourceId     || null,
        JSON.stringify(details),
        req.ip
      ]
    );
  } catch (err) {
    // No fallar por error de auditoría
    logger.warn('[Audit] Error al registrar:', err.message);
  }
}

module.exports = { auditLog };
