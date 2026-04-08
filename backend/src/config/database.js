'use strict';
const { Pool } = require('pg');
const logger   = require('../utils/logger');

let pool;

function getPool() {
  if (!pool) throw new Error('Base de datos no inicializada');
  return pool;
}

async function initDB() {
  pool = new Pool({
    host:     process.env.POSTGRES_HOST     || 'localhost',
    port:     parseInt(process.env.POSTGRES_PORT || '5432'),
    database: process.env.POSTGRES_DB       || 'pbxdb',
    user:     process.env.POSTGRES_USER     || 'pbxuser',
    password: process.env.POSTGRES_PASSWORD,
    max:      20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  // Verificar conexión
  const client = await pool.connect();
  await client.query('SELECT 1');
  client.release();

  pool.on('error', (err) => {
    logger.error('[DB] Error inesperado en pool:', err);
  });

  return pool;
}

/**
 * Ejecutar query con parámetros
 * @param {string} text  - SQL con $1, $2, ...
 * @param {Array}  params
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
  const start = Date.now();
  try {
    const res = await getPool().query(text, params);
    const ms  = Date.now() - start;
    if (ms > 1000) logger.warn(`[DB] Query lento (${ms}ms): ${text.substring(0, 80)}`);
    return res;
  } catch (err) {
    logger.error('[DB] Query error:', { text: text.substring(0, 120), err: err.message });
    throw err;
  }
}

/**
 * Transacción explícita
 * @param {Function} fn - async (client) => { ... }
 */
async function transaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { initDB, getPool, query, transaction };
