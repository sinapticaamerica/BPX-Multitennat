'use strict';
const ari    = require('node-ari-client');
const logger = require('../utils/logger');

let client = null;

/**
 * Inicializa cliente ARI (Asterisk REST Interface)
 * Usado para control programático de llamadas
 */
async function initARI() {
  const url    = process.env.ARI_URL    || 'http://127.0.0.1:8088';
  const user   = process.env.ARI_USER   || 'ari_user';
  const secret = process.env.ARI_SECRET || 'ari_secret';

  return new Promise((resolve, reject) => {
    ari.connect(url, user, secret, (err, c) => {
      if (err) {
        logger.error('[ARI] Error al conectar:', err.message);
        return reject(err);
      }
      client = c;
      logger.info('[ARI] Conectado a Asterisk ARI');

      // Suscribir a todos los eventos
      client.on('StasisStart', onStasisStart);
      client.on('StasisEnd',   onStasisEnd);
      client.on('ChannelStateChange', onChannelStateChange);

      resolve(client);
    });
  });
}

// ─── Event handlers ───────────────────────────────────────────────────────────

function onStasisStart(evt, channel) {
  logger.debug('[ARI] StasisStart:', channel.id, channel.name);
}

function onStasisEnd(evt, channel) {
  logger.debug('[ARI] StasisEnd:', channel.id);
}

function onChannelStateChange(evt, channel) {
  logger.debug('[ARI] ChannelState:', channel.id, channel.state);
}

// ─── Call control API ─────────────────────────────────────────────────────────

/**
 * Originar llamada outbound via ARI
 * @param {string} endpoint  - PJSIP/empresa_a_101
 * @param {string} extension - número destino
 * @param {string} context
 */
async function originateARI({ endpoint, extension, context, callerId }) {
  if (!client) throw new Error('ARI no inicializado');

  const channel = client.Channel();
  await channel.originate({
    endpoint,
    extension,
    context,
    priority: 1,
    callerId: callerId || extension,
    timeout: 30
  });
  return channel;
}

/**
 * Reproducir audio en un canal
 */
async function playback(channelId, mediaUri) {
  if (!client) throw new Error('ARI no inicializado');
  const channel = client.Channel({ id: channelId });
  return channel.play({ media: mediaUri });
}

/**
 * Crear bridge (conferencia de 2+)
 */
async function createBridge(type = 'mixing') {
  if (!client) throw new Error('ARI no inicializado');
  const bridge = client.Bridge();
  await bridge.create({ type });
  return bridge;
}

/**
 * Agregar canal a bridge
 */
async function addToBridge(bridgeId, channelId) {
  if (!client) throw new Error('ARI no inicializado');
  const bridge = client.Bridge({ id: bridgeId });
  await bridge.addChannel({ channel: channelId });
}

/**
 * Colgar canal
 */
async function hangup(channelId, reason = 'normal') {
  if (!client) throw new Error('ARI no inicializado');
  const channel = client.Channel({ id: channelId });
  await channel.hangup({ reason });
}

/**
 * Poner canal en hold
 */
async function hold(channelId) {
  if (!client) throw new Error('ARI no inicializado');
  const channel = client.Channel({ id: channelId });
  await channel.hold();
}

/**
 * Quitar hold
 */
async function unhold(channelId) {
  if (!client) throw new Error('ARI no inicializado');
  const channel = client.Channel({ id: channelId });
  await channel.unhold();
}

/**
 * Transferir canal
 */
async function redirect(channelId, endpoint) {
  if (!client) throw new Error('ARI no inicializado');
  const channel = client.Channel({ id: channelId });
  await channel.redirect({ endpoint });
}

/**
 * Grabar canal
 */
async function record(channelId, { name, format = 'wav', maxDuration = 3600 }) {
  if (!client) throw new Error('ARI no inicializado');
  const channel = client.Channel({ id: channelId });
  return channel.record({
    name,
    format,
    maxDurationSeconds: maxDuration,
    ifExists: 'overwrite',
    beep: false
  });
}

/**
 * Obtener lista de canales activos
 */
async function listChannels() {
  if (!client) throw new Error('ARI no inicializado');
  return client.channels.list();
}

/**
 * Obtener info de un canal
 */
async function getChannel(channelId) {
  if (!client) throw new Error('ARI no inicializado');
  return client.channels.get({ channelId });
}

function getClient() { return client; }

module.exports = {
  initARI,
  originateARI,
  playback,
  createBridge,
  addToBridge,
  hangup,
  hold,
  unhold,
  redirect,
  record,
  listChannels,
  getChannel,
  getClient
};
