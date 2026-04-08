'use strict';
require('dotenv').config({ path: '../.env' });

const http      = require('http');
const app       = require('./app');
const { initDB }        = require('./config/database');
const { initRedis }     = require('./config/redis');
const { initARI }       = require('./services/asterisk-ari');
const { initAMI }       = require('./services/asterisk-ami');
const { initWebSocket } = require('./services/websocket');
const logger    = require('./utils/logger');

const PORT = process.env.API_PORT || 3000;

async function main() {
  try {
    logger.info('=== PBX Multi-Tenant Backend iniciando ===');

    // 1. Conectar a PostgreSQL
    await initDB();
    logger.info('[DB] PostgreSQL conectado');

    // 2. Conectar a Redis
    await initRedis();
    logger.info('[Redis] Conectado');

    // 3. Crear servidor HTTP
    const server = http.createServer(app);

    // 4. Iniciar WebSocket (sobre el mismo servidor HTTP)
    initWebSocket(server);
    logger.info('[WS] WebSocket server iniciado');

    // 5. Conectar AMI de Asterisk (eventos en tiempo real)
    await initAMI();
    logger.info('[AMI] Conectado a Asterisk Manager Interface');

    // 6. Conectar ARI de Asterisk (control de llamadas)
    initARI().catch(err =>
      logger.warn('[ARI] No disponible aún, reintentando...', { err: err.message })
    );

    // 7. Levantar el servidor
    server.listen(PORT, () => {
      logger.info(`[API] Escuchando en http://0.0.0.0:${PORT}`);
      logger.info('[API] Documentación: GET /api/health');
    });

    // Manejo elegante de cierre
    const shutdown = (signal) => {
      logger.info(`[${signal}] Cerrando servidor...`);
      server.close(() => process.exit(0));
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT',  () => shutdown('SIGINT'));

  } catch (err) {
    logger.error('Error fatal al iniciar:', err);
    process.exit(1);
  }
}

main();
