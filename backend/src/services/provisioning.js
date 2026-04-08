'use strict';
const { query, transaction } = require('../config/database');
const { generateSipPassword, generateHA1 } = require('../utils/generate-sip-password');
const logger = require('../utils/logger');

const SIP_REALM = process.env.SIP_REALM || 'pbx.local';

/**
 * Provisiona una extensión nueva:
 * 1. Genera contraseña SIP aleatoria
 * 2. Inserta en ps_endpoints, ps_auths, ps_aors (PJSIP Realtime)
 * 3. Inserta en sip_credentials (Kamailio auth)
 * 4. Actualiza tabla extensions con ast_endpoint
 *
 * @param {object} ext  - { id, tenant_id, tenant_slug, number, caller_id_name, context }
 */
async function provisionExtension(ext) {
  const { id, tenant_id, tenant_slug, number, caller_id_name, context } = ext;

  const sipPassword  = generateSipPassword();
  const astEndpoint  = `${tenant_slug}_${number}`;
  const ha1          = generateHA1(astEndpoint, SIP_REALM, sipPassword);
  const vmPassword   = String(Math.floor(1000 + Math.random() * 9000));

  await transaction(async (client) => {
    // 1. ps_endpoints
    await client.query(
      `INSERT INTO ps_endpoints (
         id, transport, aors, auth, context, disallow, allow,
         direct_media, force_rport, rewrite_contact,
         callerid, mailboxes, send_rpid, send_pai,
         rtp_symmetric, ice_support, use_avpf,
         dtmf_mode, tone_zone, language, 100rel
       ) VALUES (
         $1,'transport-udp',$1,$1,$2,'all','ulaw,alaw,g722,g729',
         'no','yes','yes',
         $3,$4,'yes','yes',
         'yes','no','no',
         'rfc4733','us','es','no'
       )
       ON CONFLICT (id) DO UPDATE SET
         context  = EXCLUDED.context,
         callerid = EXCLUDED.callerid,
         mailboxes = EXCLUDED.mailboxes`,
      [astEndpoint, context || `tenant_${tenant_slug}`, `${caller_id_name || number} <${number}>`, `${number}@${astEndpoint}`]
    );

    // 2. ps_auths
    await client.query(
      `INSERT INTO ps_auths (id, auth_type, username, password, realm, md5_cred)
       VALUES ($1, 'userpass', $1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET
         password  = EXCLUDED.password,
         md5_cred  = EXCLUDED.md5_cred`,
      [astEndpoint, sipPassword, SIP_REALM, ha1]
    );

    // 3. ps_aors
    await client.query(
      `INSERT INTO ps_aors (id, max_contacts, qualify_frequency, remove_existing)
       VALUES ($1, 3, 30, 'yes')
       ON CONFLICT (id) DO UPDATE SET max_contacts = EXCLUDED.max_contacts`,
      [astEndpoint]
    );

    // 4. sip_credentials (Kamailio)
    await client.query(
      `INSERT INTO sip_credentials (tenant_id, username, domain, ha1, ha1b)
       VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT (username, domain) DO UPDATE SET
         ha1  = EXCLUDED.ha1,
         ha1b = EXCLUDED.ha1b`,
      [tenant_id, astEndpoint, SIP_REALM, ha1]
    );

    // 5. voicemail_users
    await client.query(
      `INSERT INTO voicemail_users (context, mailbox, password, fullname, email)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (context, mailbox) DO NOTHING`,
      [
        `tenant_${tenant_slug}`,
        number,
        vmPassword,
        caller_id_name || `Ext ${number}`,
        ''
      ]
    );

    // 6. Actualizar extensions con ast_endpoint y sip_password
    await client.query(
      `UPDATE extensions
       SET ast_endpoint = $2,
           sip_password = $3,
           vm_password  = $4,
           provisioned_at = NOW()
       WHERE id = $1`,
      [id, astEndpoint, sipPassword, vmPassword]
    );
  });

  logger.info(`[Provisioning] Extensión provisionada: ${astEndpoint}`);
  return { astEndpoint, sipPassword, vmPassword, ha1 };
}

/**
 * Desprovisiona una extensión: elimina de todas las tablas PJSIP/Kamailio
 */
async function deprovisionExtension(astEndpoint, tenantId) {
  await transaction(async (client) => {
    await client.query('DELETE FROM ps_endpoints WHERE id = $1', [astEndpoint]);
    await client.query('DELETE FROM ps_auths    WHERE id = $1', [astEndpoint]);
    await client.query('DELETE FROM ps_aors     WHERE id = $1', [astEndpoint]);
    await client.query(
      'DELETE FROM sip_credentials WHERE username = $1 AND tenant_id = $2',
      [astEndpoint, tenantId]
    );
  });

  logger.info(`[Provisioning] Extensión desprovisionada: ${astEndpoint}`);
}

/**
 * Actualiza la contraseña SIP de una extensión
 */
async function rotatePassword(astEndpoint, tenantId) {
  const newPassword = generateSipPassword();
  const ha1         = generateHA1(astEndpoint, SIP_REALM, newPassword);

  await transaction(async (client) => {
    await client.query(
      'UPDATE ps_auths SET password = $2, md5_cred = $3 WHERE id = $1',
      [astEndpoint, newPassword, ha1]
    );
    await client.query(
      `UPDATE sip_credentials SET ha1 = $3, ha1b = $3
       WHERE username = $1 AND tenant_id = $2`,
      [astEndpoint, tenantId, ha1]
    );
    await client.query(
      'UPDATE extensions SET sip_password = $2 WHERE ast_endpoint = $1',
      [astEndpoint, newPassword]
    );
  });

  logger.info(`[Provisioning] Contraseña rotada: ${astEndpoint}`);
  return newPassword;
}

/**
 * Re-provisiona todas las extensiones de un tenant (útil en migraciones)
 */
async function reprovisionTenant(tenantSlug) {
  const { rows } = await query(
    `SELECT e.*, t.slug as tenant_slug
     FROM extensions e
     JOIN tenants t ON t.id = e.tenant_id
     WHERE t.slug = $1 AND e.active = true`,
    [tenantSlug]
  );

  let ok = 0, errors = 0;
  for (const ext of rows) {
    try {
      await provisionExtension(ext);
      ok++;
    } catch (err) {
      errors++;
      logger.error(`[Provisioning] Error re-provisionando ${ext.number}:`, err.message);
    }
  }

  return { total: rows.length, ok, errors };
}

module.exports = { provisionExtension, deprovisionExtension, rotatePassword, reprovisionTenant };
