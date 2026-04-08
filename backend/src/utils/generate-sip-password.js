'use strict';
const crypto = require('crypto');

/**
 * Genera una contraseña SIP aleatoria segura.
 * El usuario NUNCA establece esta contraseña manualmente.
 * Se genera en el backend y se envía al softphone via aprovisionamiento.
 * @returns {string} 24 caracteres alfanuméricos + especiales
 */
function generateSipPassword() {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
  const bytes = crypto.randomBytes(24);
  return Array.from(bytes).map(b => chars[b % chars.length]).join('');
}

/**
 * Genera el hash HA1 para autenticación SIP digest
 * HA1 = MD5(username:realm:password)
 */
function generateHA1(username, realm, password) {
  return crypto
    .createHash('md5')
    .update(`${username}:${realm}:${password}`)
    .digest('hex');
}

/**
 * Genera password de voicemail (PIN numérico de 4-6 dígitos)
 */
function generateVmPassword(digits = 4) {
  const max = Math.pow(10, digits);
  const min = Math.pow(10, digits - 1);
  return String(Math.floor(Math.random() * (max - min)) + min);
}

module.exports = { generateSipPassword, generateHA1, generateVmPassword };
