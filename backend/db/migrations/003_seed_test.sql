-- ============================================================
-- 003_seed_test.sql — Datos de prueba para verificar
-- el aislamiento multi-tenant en FASE 1
--
-- VERIFICACIÓN:
--   empresa_a: extensiones 100, 101, 102
--   empresa_b: extensiones 100, 101, 102 (MISMOS NÚMEROS)
--   → Deben registrarse y llamarse SIN cruzarse entre sí
-- ============================================================

BEGIN;

-- ============================================================
-- TENANT 1: Empresa A
-- ============================================================
INSERT INTO tenants (id, slug, name, plan, max_extensions, active)
VALUES (
    '11111111-1111-1111-1111-111111111111',
    'empresa_a',
    'Empresa Alpha S.A.',
    'pro',
    20,
    true
);

-- Dominio SIP de Empresa A
INSERT INTO sip_domains (tenant_id, domain, is_primary, active)
VALUES (
    '11111111-1111-1111-1111-111111111111',
    'empresa-a.proxy.local',
    true,
    true
);

-- Superadmin del sistema
INSERT INTO users (id, tenant_id, email, password_hash, full_name, role)
VALUES (
    'aaaaaaaa-0000-0000-0000-000000000000',
    NULL,
    'superadmin@pbx.local',
    -- password: 'SuperAdmin123!' (bcrypt, hash de ejemplo)
    '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TsSIlRsM3FRPByK7sN3EFWIv9y5.',
    'Super Administrador',
    'superadmin'
);

-- Admin de Empresa A
INSERT INTO users (id, tenant_id, email, password_hash, full_name, role)
VALUES (
    'aaaaaaaa-1111-1111-1111-111111111111',
    '11111111-1111-1111-1111-111111111111',
    'admin@empresa-alpha.com',
    '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TsSIlRsM3FRPByK7sN3EFWIv9y5.',
    'Admin Empresa Alpha',
    'admin_tenant'
);

-- Extensiones de Empresa A
INSERT INTO extensions (id, tenant_id, number, ast_endpoint, display_name, type,
                        sip_password, ast_context, codecs, voicemail_enabled, vm_email)
VALUES
-- Ext 100 - Recepción
('aaaa1100-1111-1111-1111-111111111111',
 '11111111-1111-1111-1111-111111111111',
 '100', 'empresa_a_100', 'Recepción A', 'sip',
 'sip_pass_a100_xK9mN2pQ', 'tenant_empresa_a',
 '{ulaw,alaw,opus,g722}', true, 'recepcion@empresa-alpha.com'),

-- Ext 101 - Juan Pérez
('aaaa1101-1111-1111-1111-111111111111',
 '11111111-1111-1111-1111-111111111111',
 '101', 'empresa_a_101', 'Juan Pérez', 'sip',
 'sip_pass_a101_rL5vB8wE', 'tenant_empresa_a',
 '{ulaw,alaw,opus,g722}', true, 'juan@empresa-alpha.com'),

-- Ext 102 - María López
('aaaa1102-1111-1111-1111-111111111111',
 '11111111-1111-1111-1111-111111111111',
 '102', 'empresa_a_102', 'María López', 'sip',
 'sip_pass_a102_tH3nD6yR', 'tenant_empresa_a',
 '{ulaw,alaw,opus,g722}', true, 'maria@empresa-alpha.com');

-- ── PJSIP Realtime para Empresa A ────────────────────────

-- ps_auths (credenciales para autenticación SIP)
INSERT INTO ps_auths (id, auth_type, username, password, realm) VALUES
('empresa_a_100', 'userpass', 'empresa_a_100', 'sip_pass_a100_xK9mN2pQ', 'proxy.local'),
('empresa_a_101', 'userpass', 'empresa_a_101', 'sip_pass_a101_rL5vB8wE', 'proxy.local'),
('empresa_a_102', 'userpass', 'empresa_a_102', 'sip_pass_a102_tH3nD6yR', 'proxy.local');

-- ps_aors (Address of Record — dónde está registrado el endpoint)
INSERT INTO ps_aors (id, max_contacts, qualify_frequency, remove_existing) VALUES
('empresa_a_100', 5, 60, 'yes'),
('empresa_a_101', 5, 60, 'yes'),
('empresa_a_102', 5, 60, 'yes');

-- ps_endpoints (configuración completa del endpoint SIP)
INSERT INTO ps_endpoints (
    id, transport, aors, auth, context,
    disallow, allow, direct_media, force_rport, rewrite_contact,
    rtp_symmetric, send_pai, callerid, language, dtmf_mode,
    moh_suggest, mailboxes, one_touch_recording, record_on_feature,
    trust_id_inbound, trust_id_outbound,
    pbx_extension_id, pbx_tenant_id
) VALUES
-- Ext 100 empresa_a
('empresa_a_100', 'transport-udp', 'empresa_a_100', 'empresa_a_100',
 'tenant_empresa_a', 'all', 'ulaw,alaw,opus,g722',
 'no', 'yes', 'yes', 'yes', 'yes',
 '"Recepción A" <100>', 'es', 'rfc4733',
 'moh_empresa_a', 'empresa_a_100@empresa_a',
 'yes', 'automixmon', 'yes', 'yes',
 'aaaa1100-1111-1111-1111-111111111111',
 '11111111-1111-1111-1111-111111111111'),

-- Ext 101 empresa_a
('empresa_a_101', 'transport-udp', 'empresa_a_101', 'empresa_a_101',
 'tenant_empresa_a', 'all', 'ulaw,alaw,opus,g722',
 'no', 'yes', 'yes', 'yes', 'yes',
 '"Juan Pérez" <101>', 'es', 'rfc4733',
 'moh_empresa_a', 'empresa_a_101@empresa_a',
 'yes', 'automixmon', 'yes', 'yes',
 'aaaa1101-1111-1111-1111-111111111111',
 '11111111-1111-1111-1111-111111111111'),

-- Ext 102 empresa_a
('empresa_a_102', 'transport-udp', 'empresa_a_102', 'empresa_a_102',
 'tenant_empresa_a', 'all', 'ulaw,alaw,opus,g722',
 'no', 'yes', 'yes', 'yes', 'yes',
 '"María López" <102>', 'es', 'rfc4733',
 'moh_empresa_a', 'empresa_a_102@empresa_a',
 'yes', 'automixmon', 'yes', 'yes',
 'aaaa1102-1111-1111-1111-111111111111',
 '11111111-1111-1111-1111-111111111111');

-- Credenciales SIP para Kamailio (empresa_a)
INSERT INTO sip_credentials (extension_id, tenant_id, username, domain, password)
VALUES
('aaaa1100-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111',
 '100', 'empresa-a.proxy.local', 'sip_pass_a100_xK9mN2pQ'),
('aaaa1101-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111',
 '101', 'empresa-a.proxy.local', 'sip_pass_a101_rL5vB8wE'),
('aaaa1102-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111',
 '102', 'empresa-a.proxy.local', 'sip_pass_a102_tH3nD6yR');

-- Voicemail para empresa_a
INSERT INTO voicemail_users (context, mailbox, password, fullname, email, language)
VALUES
('empresa_a', 'empresa_a_100', '1234', 'Recepción A', 'recepcion@empresa-alpha.com', 'es'),
('empresa_a', 'empresa_a_101', '5678', 'Juan Pérez',  'juan@empresa-alpha.com',       'es'),
('empresa_a', 'empresa_a_102', '9012', 'María López', 'maria@empresa-alpha.com',      'es');


-- ============================================================
-- TENANT 2: Empresa B
-- MISMOS NÚMEROS de extensión (100, 101, 102) → SIN colisión
-- ============================================================
INSERT INTO tenants (id, slug, name, plan, max_extensions, active)
VALUES (
    '22222222-2222-2222-2222-222222222222',
    'empresa_b',
    'Empresa Beta Ltda.',
    'basic',
    10,
    true
);

-- Dominio SIP de Empresa B (DIFERENTE al de empresa A)
INSERT INTO sip_domains (tenant_id, domain, is_primary, active)
VALUES (
    '22222222-2222-2222-2222-222222222222',
    'empresa-b.proxy.local',
    true,
    true
);

-- Admin de Empresa B
INSERT INTO users (id, tenant_id, email, password_hash, full_name, role)
VALUES (
    'bbbbbbbb-2222-2222-2222-222222222222',
    '22222222-2222-2222-2222-222222222222',
    'admin@empresa-beta.com',
    '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TsSIlRsM3FRPByK7sN3EFWIv9y5.',
    'Admin Empresa Beta',
    'admin_tenant'
);

-- Extensiones de Empresa B (MISMOS NÚMEROS que Empresa A)
INSERT INTO extensions (id, tenant_id, number, ast_endpoint, display_name, type,
                        sip_password, ast_context, codecs, voicemail_enabled, vm_email)
VALUES
-- Ext 100 - MISMO NÚMERO que empresa_a pero diferente tenant
('bbbb1100-2222-2222-2222-222222222222',
 '22222222-2222-2222-2222-222222222222',
 '100', 'empresa_b_100', 'Recepción B', 'sip',
 'sip_pass_b100_mW7kP4jN', 'tenant_empresa_b',
 '{ulaw,alaw,opus,g722}', true, 'recepcion@empresa-beta.com'),

-- Ext 101 - MISMO NÚMERO que empresa_a
('bbbb1101-2222-2222-2222-222222222222',
 '22222222-2222-2222-2222-222222222222',
 '101', 'empresa_b_101', 'Ana García', 'sip',
 'sip_pass_b101_cF2xQ9hT', 'tenant_empresa_b',
 '{ulaw,alaw,opus,g722}', true, 'ana@empresa-beta.com'),

-- Ext 102
('bbbb1102-2222-2222-2222-222222222222',
 '22222222-2222-2222-2222-222222222222',
 '102', 'empresa_b_102', 'Carlos Ruiz', 'sip',
 'sip_pass_b102_gY6dR1sL', 'tenant_empresa_b',
 '{ulaw,alaw,opus,g722}', true, 'carlos@empresa-beta.com');

-- ps_auths para empresa_b
INSERT INTO ps_auths (id, auth_type, username, password, realm) VALUES
('empresa_b_100', 'userpass', 'empresa_b_100', 'sip_pass_b100_mW7kP4jN', 'proxy.local'),
('empresa_b_101', 'userpass', 'empresa_b_101', 'sip_pass_b101_cF2xQ9hT', 'proxy.local'),
('empresa_b_102', 'userpass', 'empresa_b_102', 'sip_pass_b102_gY6dR1sL', 'proxy.local');

-- ps_aors para empresa_b
INSERT INTO ps_aors (id, max_contacts, qualify_frequency, remove_existing) VALUES
('empresa_b_100', 5, 60, 'yes'),
('empresa_b_101', 5, 60, 'yes'),
('empresa_b_102', 5, 60, 'yes');

-- ps_endpoints para empresa_b
INSERT INTO ps_endpoints (
    id, transport, aors, auth, context,
    disallow, allow, direct_media, force_rport, rewrite_contact,
    rtp_symmetric, send_pai, callerid, language, dtmf_mode,
    moh_suggest, mailboxes, one_touch_recording, record_on_feature,
    trust_id_inbound, trust_id_outbound,
    pbx_extension_id, pbx_tenant_id
) VALUES
('empresa_b_100', 'transport-udp', 'empresa_b_100', 'empresa_b_100',
 'tenant_empresa_b', 'all', 'ulaw,alaw,opus,g722',
 'no', 'yes', 'yes', 'yes', 'yes',
 '"Recepción B" <100>', 'es', 'rfc4733',
 'moh_empresa_b', 'empresa_b_100@empresa_b',
 'yes', 'automixmon', 'yes', 'yes',
 'bbbb1100-2222-2222-2222-222222222222',
 '22222222-2222-2222-2222-222222222222'),

('empresa_b_101', 'transport-udp', 'empresa_b_101', 'empresa_b_101',
 'tenant_empresa_b', 'all', 'ulaw,alaw,opus,g722',
 'no', 'yes', 'yes', 'yes', 'yes',
 '"Ana García" <101>', 'es', 'rfc4733',
 'moh_empresa_b', 'empresa_b_101@empresa_b',
 'yes', 'automixmon', 'yes', 'yes',
 'bbbb1101-2222-2222-2222-222222222222',
 '22222222-2222-2222-2222-222222222222'),

('empresa_b_102', 'transport-udp', 'empresa_b_102', 'empresa_b_102',
 'tenant_empresa_b', 'all', 'ulaw,alaw,opus,g722',
 'no', 'yes', 'yes', 'yes', 'yes',
 '"Carlos Ruiz" <102>', 'es', 'rfc4733',
 'moh_empresa_b', 'empresa_b_102@empresa_b',
 'yes', 'automixmon', 'yes', 'yes',
 'bbbb1102-2222-2222-2222-222222222222',
 '22222222-2222-2222-2222-222222222222');

-- Credenciales SIP para Kamailio (empresa_b)
INSERT INTO sip_credentials (extension_id, tenant_id, username, domain, password)
VALUES
('bbbb1100-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222',
 '100', 'empresa-b.proxy.local', 'sip_pass_b100_mW7kP4jN'),
('bbbb1101-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222',
 '101', 'empresa-b.proxy.local', 'sip_pass_b101_cF2xQ9hT'),
('bbbb1102-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222',
 '102', 'empresa-b.proxy.local', 'sip_pass_b102_gY6dR1sL');

-- Voicemail para empresa_b
INSERT INTO voicemail_users (context, mailbox, password, fullname, email, language)
VALUES
('empresa_b', 'empresa_b_100', '2345', 'Recepción B', 'recepcion@empresa-beta.com', 'es'),
('empresa_b', 'empresa_b_101', '6789', 'Ana García',  'ana@empresa-beta.com',       'es'),
('empresa_b', 'empresa_b_102', '0123', 'Carlos Ruiz', 'carlos@empresa-beta.com',    'es');

-- ============================================================
-- DISPATCHER — Asterisk como destino de Kamailio
-- ============================================================
INSERT INTO dispatcher (setid, destination, flags, priority, description)
VALUES (1, 'sip:172.20.0.20:5060', 0, 0, 'Asterisk-Primary');

COMMIT;

-- ============================================================
-- VISTA: Estado de registro multi-tenant
-- Para verificar el aislamiento rápidamente
-- ============================================================
CREATE OR REPLACE VIEW v_tenant_extensions AS
SELECT
    t.slug          AS tenant_slug,
    t.name          AS tenant_name,
    e.number        AS extension_number,
    e.ast_endpoint  AS asterisk_endpoint,
    e.ast_context   AS asterisk_context,
    e.display_name,
    e.status,
    e.active
FROM extensions e
JOIN tenants t ON t.id = e.tenant_id
ORDER BY t.slug, e.number::INT;

-- Vista para verificar que los mismos números NO se cruzan
CREATE OR REPLACE VIEW v_extension_isolation AS
SELECT
    number AS "Número",
    COUNT(DISTINCT tenant_id) AS "Num Tenants con este número",
    STRING_AGG(ast_endpoint, ', ' ORDER BY ast_endpoint) AS "Endpoints en Asterisk",
    STRING_AGG(ast_context, ', ' ORDER BY ast_context) AS "Contextos"
FROM extensions
GROUP BY number
ORDER BY number::INT;
