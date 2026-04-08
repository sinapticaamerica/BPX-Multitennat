'use strict';
const AsteriskManager = require('asterisk-manager');
const logger = require('../utils/logger');
const { setExtensionStatus } = require('../config/redis');

let ami = null;
let wsService = null; // Se inyecta después para evitar circular dep

/**
 * Inicializa conexión AMI con reconexión automática
 */
function initAMI() {
  ami = new AsteriskManager(
    process.env.AMI_PORT || 5038,
    process.env.AMI_HOST || '127.0.0.1',
    process.env.AMI_USER || 'admin',
    process.env.AMI_SECRET || 'secret',
    true // keepConnected
  );

  ami.keepConnected();

  ami.on('connect', () => {
    logger.info('[AMI] Conectado a Asterisk');
  });

  ami.on('error', (err) => {
    logger.error('[AMI] Error:', err.message);
  });

  ami.on('close', () => {
    logger.warn('[AMI] Conexión cerrada, reconectando...');
  });

  // ─── Eventos de registro SIP ─────────────────────────────────────────────
  ami.on('PeerStatus', (evt) => {
    handlePeerStatus(evt);
  });

  // PJSIP endpoint state
  ami.on('EndpointDetail', (evt) => {
    handleEndpointDetail(evt);
  });

  // ─── Eventos de llamadas ──────────────────────────────────────────────────
  ami.on('Newchannel', (evt) => {
    broadcast('call.new', parseCallEvent(evt));
  });

  ami.on('Hangup', (evt) => {
    broadcast('call.hangup', parseCallEvent(evt));
  });

  ami.on('Bridge', (evt) => {
    broadcast('call.bridge', {
      channel1: evt.channel1,
      channel2: evt.channel2,
      bridgeType: evt.bridgetype
    });
  });

  ami.on('AgentCalled', (evt) => {
    broadcast('queue.agent_called', {
      queue: evt.queue,
      agent: evt.agentname,
      channel: evt.channel
    });
  });

  ami.on('AgentConnect', (evt) => {
    broadcast('queue.agent_connect', {
      queue: evt.queue,
      agent: evt.agentname,
      channel: evt.channel,
      holdTime: evt.holdtime
    });
  });

  ami.on('AgentComplete', (evt) => {
    broadcast('queue.agent_complete', {
      queue: evt.queue,
      agent: evt.agentname,
      talkTime: evt.talktime,
      holdTime: evt.holdtime
    });
  });

  ami.on('QueueMemberStatus', (evt) => {
    broadcast('queue.member_status', {
      queue: evt.queue,
      member: evt.membername,
      status: evt.status,
      paused: evt.paused === '1'
    });
  });

  // ─── Voicemail ────────────────────────────────────────────────────────────
  ami.on('MessageWaiting', (evt) => {
    broadcast('voicemail.waiting', {
      mailbox: evt.mailbox,
      waiting: evt.waiting === 'yes',
      newMessages: parseInt(evt.new) || 0
    });
  });

  return ami;
}

/**
 * Maneja cambio de estado de peer PJSIP
 * endpoint name = {tenant_slug}_{extension}
 */
async function handlePeerStatus(evt) {
  // evt.peer = PJSIP/empresa_a_101
  const endpoint = evt.peer?.replace('PJSIP/', '') || evt.endpoint;
  if (!endpoint) return;

  const [tenantSlug, extNumber] = splitEndpointName(endpoint);
  if (!tenantSlug) return;

  const status = evt.peerstatus === 'Registered' ? 'online' : 'offline';

  try {
    await setExtensionStatus(tenantSlug, extNumber, status);
    broadcast('presence.update', {
      tenantSlug,
      extension: extNumber,
      status
    }, tenantSlug);
  } catch (err) {
    logger.warn('[AMI] Error updating presence:', err.message);
  }
}

async function handleEndpointDetail(evt) {
  const endpoint = evt.objectname;
  if (!endpoint) return;
  const [tenantSlug, extNumber] = splitEndpointName(endpoint);
  if (!tenantSlug) return;

  const status = evt.devicestate?.includes('NOT_INUSE') ? 'online'
    : evt.devicestate?.includes('UNAVAILABLE') ? 'offline'
    : 'busy';

  try {
    await setExtensionStatus(tenantSlug, extNumber, status);
  } catch (_) { /* silent */ }
}

/**
 * Originar una llamada via AMI
 */
function originateCall({ tenantSlug, fromExt, toExt, context }) {
  return new Promise((resolve, reject) => {
    if (!ami) return reject(new Error('AMI no inicializado'));

    const channel = `PJSIP/${tenantSlug}_${fromExt}`;
    const exten   = `${tenantSlug}_${toExt}`;

    ami.action({
      action: 'Originate',
      channel,
      exten,
      context: context || `tenant_${tenantSlug}`,
      priority: 1,
      callerid: fromExt,
      timeout: 30000,
      async: true
    }, (err, res) => {
      if (err) return reject(err);
      resolve(res);
    });
  });
}

/**
 * Obtener estado de todos los endpoints de un tenant
 */
function getEndpointList(tenantSlug) {
  return new Promise((resolve, reject) => {
    if (!ami) return reject(new Error('AMI no inicializado'));

    const results = [];
    const prefix = tenantSlug ? `${tenantSlug}_` : '';

    ami.action({ action: 'PJSIPShowEndpoints' }, (err) => {
      if (err) return reject(err);
    });

    const handler = (evt) => {
      if (evt.event === 'EndpointDetail' && evt.objectname?.startsWith(prefix)) {
        results.push({
          endpoint: evt.objectname,
          state: evt.devicestate,
          activeChannels: parseInt(evt.activechannels) || 0
        });
      }
      if (evt.event === 'EndpointDetailComplete') {
        ami.removeListener('EndpointDetail', handler);
        ami.removeListener('EndpointDetailComplete', handler);
        resolve(results);
      }
    };

    ami.on('EndpointDetail', handler);
    ami.on('EndpointDetailComplete', handler);

    setTimeout(() => {
      ami.removeListener('EndpointDetail', handler);
      ami.removeListener('EndpointDetailComplete', handler);
      resolve(results);
    }, 5000);
  });
}

/**
 * Obtener canales activos
 */
function getActiveChannels() {
  return new Promise((resolve, reject) => {
    if (!ami) return reject(new Error('AMI no inicializado'));
    ami.action({ action: 'CoreShowChannels' }, (err, res) => {
      if (err) return reject(err);
      resolve(res);
    });
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function splitEndpointName(endpoint) {
  // empresa_a_101 → ['empresa_a', '101']
  const lastUnderscore = endpoint.lastIndexOf('_');
  if (lastUnderscore === -1) return [null, endpoint];
  return [
    endpoint.substring(0, lastUnderscore),
    endpoint.substring(lastUnderscore + 1)
  ];
}

function parseCallEvent(evt) {
  return {
    channel: evt.channel,
    callerIdNum: evt.calleridnum,
    callerIdName: evt.calleridname,
    connectedLineNum: evt.connectedlinenum,
    context: evt.context,
    exten: evt.exten,
    state: evt.channelstate,
    uniqueId: evt.uniqueid
  };
}

function broadcast(event, data, tenantSlug = null) {
  if (wsService) {
    wsService.broadcast(event, data, tenantSlug);
  }
}

function setWsService(ws) {
  wsService = ws;
}

function getAMI() {
  return ami;
}

module.exports = { initAMI, originateCall, getEndpointList, getActiveChannels, setWsService, getAMI };
