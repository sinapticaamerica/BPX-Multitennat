'use strict';
const WebSocket = require('ws');
const jwt       = require('jsonwebtoken');
const logger    = require('../utils/logger');

const SECRET = process.env.JWT_SECRET || 'change_me_in_production';

let wss = null;
// Map: tenantId → Set<WebSocket>
const tenantClients = new Map();
// Map: WebSocket → { userId, tenantId, tenantSlug, role }
const clientMeta = new WeakMap();

/**
 * Inicializa el servidor WebSocket
 * @param {http.Server} httpServer
 */
function initWebSocket(httpServer) {
  wss = new WebSocket.Server({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws, req) => {
    // Autenticar via query param: /ws?token=<JWT>
    const url   = new URL(req.url, 'http://localhost');
    const token = url.searchParams.get('token');

    if (!token) {
      ws.close(4001, 'Token requerido');
      return;
    }

    let payload;
    try {
      payload = jwt.verify(token, SECRET);
    } catch {
      ws.close(4002, 'Token inválido');
      return;
    }

    const meta = {
      userId:     payload.sub,
      tenantId:   payload.tenantId,
      tenantSlug: payload.tenantSlug,
      role:       payload.role
    };
    clientMeta.set(ws, meta);

    // Registrar en el mapa de tenants (superadmin ve todo → null key)
    const key = meta.role === 'superadmin' ? '__super__' : meta.tenantId;
    if (!tenantClients.has(key)) tenantClients.set(key, new Set());
    tenantClients.get(key).add(ws);

    logger.debug(`[WS] Cliente conectado: ${meta.userId} (tenant: ${meta.tenantSlug || 'super'})`);

    ws.on('message', (msg) => handleMessage(ws, msg, meta));
    ws.on('close', () => cleanup(ws, key));
    ws.on('error', (err) => logger.warn('[WS] Error en socket:', err.message));

    // Enviar ACK de conexión
    send(ws, 'connected', { userId: meta.userId, tenantSlug: meta.tenantSlug });
  });

  logger.info('[WS] Servidor WebSocket listo en /ws');
  return wss;
}

/**
 * Maneja mensajes del cliente (ping/keep-alive, suscripciones)
 */
function handleMessage(ws, rawMsg, meta) {
  try {
    const msg = JSON.parse(rawMsg);
    if (msg.type === 'ping') {
      send(ws, 'pong', { ts: Date.now() });
    }
  } catch { /* ignorar mensajes malformados */ }
}

/**
 * Broadcast a todos los clientes de un tenant (o global si tenantSlug=null)
 * @param {string} event
 * @param {object} data
 * @param {string|null} tenantSlug  - null = broadcast global (solo superadmins)
 */
function broadcast(event, data, tenantSlug = null) {
  if (!wss) return;

  const payload = JSON.stringify({ event, data, ts: Date.now() });

  if (tenantSlug) {
    // Buscar tenantId por slug
    for (const [key, clients] of tenantClients.entries()) {
      if (key === '__super__') {
        // Superadmins reciben todo
        clients.forEach(ws => sendRaw(ws, payload));
        continue;
      }
      // Verificar si el primer cliente de este set tiene el tenantSlug correcto
      const first = [...clients][0];
      if (first) {
        const meta = clientMeta.get(first);
        if (meta?.tenantSlug === tenantSlug) {
          clients.forEach(ws => sendRaw(ws, payload));
        }
      }
    }
  } else {
    // Broadcast global → solo superadmins
    const supers = tenantClients.get('__super__');
    if (supers) supers.forEach(ws => sendRaw(ws, payload));
  }
}

/**
 * Enviar evento solo a un tenant específico por tenantId
 */
function broadcastToTenant(tenantId, event, data) {
  if (!wss) return;
  const payload = JSON.stringify({ event, data, ts: Date.now() });

  const clients = tenantClients.get(tenantId);
  if (clients) clients.forEach(ws => sendRaw(ws, payload));

  // Superadmins también reciben
  const supers = tenantClients.get('__super__');
  if (supers) supers.forEach(ws => sendRaw(ws, payload));
}

function send(ws, event, data) {
  sendRaw(ws, JSON.stringify({ event, data, ts: Date.now() }));
}

function sendRaw(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    try { ws.send(payload); } catch { /* ignorar */ }
  }
}

function cleanup(ws, tenantKey) {
  const clients = tenantClients.get(tenantKey);
  if (clients) {
    clients.delete(ws);
    if (clients.size === 0) tenantClients.delete(tenantKey);
  }
  logger.debug('[WS] Cliente desconectado');
}

/**
 * Stats de conexiones activas
 */
function getStats() {
  let total = 0;
  const byTenant = {};
  for (const [key, clients] of tenantClients.entries()) {
    total += clients.size;
    byTenant[key] = clients.size;
  }
  return { total, byTenant };
}

module.exports = { initWebSocket, broadcast, broadcastToTenant, getStats };
