'use strict';
const { createClient } = require('redis');
const logger = require('../utils/logger');

let client;

async function initRedis() {
  client = createClient({
    url: `redis://:${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST || 'localhost'}:${process.env.REDIS_PORT || 6379}`,
    socket: { reconnectStrategy: (retries) => Math.min(retries * 100, 3000) }
  });

  client.on('error',       (err) => logger.error('[Redis] Error:', err.message));
  client.on('reconnecting',()    => logger.warn('[Redis] Reconectando...'));
  client.on('ready',       ()    => logger.info('[Redis] Listo'));

  await client.connect();
  return client;
}

function getRedis() {
  if (!client) throw new Error('Redis no inicializado');
  return client;
}

// ── Helpers de presencia de extensiones ──────────────────

/** Guardar estado de extensión en Redis (TTL 120s) */
async function setExtensionStatus(tenantId, extension, status) {
  const key = `presence:${tenantId}:${extension}`;
  await getRedis().setEx(key, 120, status);
}

/** Obtener estado de extensión */
async function getExtensionStatus(tenantId, extension) {
  return getRedis().get(`presence:${tenantId}:${extension}`) || 'offline';
}

/** Obtener todos los estados de un tenant */
async function getTenantPresence(tenantId) {
  const keys = await getRedis().keys(`presence:${tenantId}:*`);
  if (!keys.length) return {};
  const values = await getRedis().mGet(keys);
  const result = {};
  keys.forEach((k, i) => {
    const ext = k.split(':')[2];
    result[ext] = values[i] || 'offline';
  });
  return result;
}

/** Invalidar caché de configuración de un tenant */
async function invalidateTenantCache(tenantId) {
  const keys = await getRedis().keys(`cache:tenant:${tenantId}:*`);
  if (keys.length) await getRedis().del(keys);
}

/** Guardar/obtener sesión JWT revocada (blacklist) */
async function blacklistToken(jti, expiresIn) {
  await getRedis().setEx(`blacklist:${jti}`, expiresIn, '1');
}

async function isTokenBlacklisted(jti) {
  return !!(await getRedis().get(`blacklist:${jti}`));
}

module.exports = {
  initRedis, getRedis,
  setExtensionStatus, getExtensionStatus, getTenantPresence,
  invalidateTenantCache, blacklistToken, isTokenBlacklisted
};
