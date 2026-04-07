-- ============================================================
-- 002_pjsip_tables.sql — Tablas PJSIP Realtime para Asterisk
-- Asterisk lee ps_endpoints, ps_auths, ps_aors desde aquí
-- en lugar de archivos .conf
-- Documentación: https://wiki.asterisk.org/wiki/x/s5IA
-- ============================================================

BEGIN;

-- ── ps_endpoints ─────────────────────────────────────────
CREATE TABLE ps_endpoints (
    id                          VARCHAR(40)  NOT NULL UNIQUE,
    transport                   VARCHAR(40),
    aors                        VARCHAR(200),
    auth                        VARCHAR(200),
    context                     VARCHAR(40),
    disallow                    VARCHAR(200) DEFAULT 'all',
    allow                       VARCHAR(200),
    direct_media                VARCHAR(3)   DEFAULT 'no',
    connected_line_method        VARCHAR(40)  DEFAULT 'request',
    direct_media_method          VARCHAR(6)   DEFAULT 'invite',
    direct_media_glare_mitigation VARCHAR(8) DEFAULT 'none',
    disable_direct_media_on_nat  VARCHAR(3)  DEFAULT 'no',
    dtmf_mode                   VARCHAR(20)  DEFAULT 'rfc4733',
    external_media_address       VARCHAR(40),
    force_rport                 VARCHAR(3)   DEFAULT 'yes',
    ice_support                 VARCHAR(3)   DEFAULT 'no',
    identify_by                 VARCHAR(80)  DEFAULT 'username,ip',
    mailboxes                   VARCHAR(40),
    moh_suggest                 VARCHAR(40)  DEFAULT 'default',
    outbound_auth               VARCHAR(40),
    outbound_proxy              VARCHAR(40),
    rewrite_contact             VARCHAR(3)   DEFAULT 'yes',
    rtp_ipv6                    VARCHAR(3)   DEFAULT 'no',
    rtp_symmetric               VARCHAR(3)   DEFAULT 'yes',
    send_diversion              VARCHAR(3)   DEFAULT 'yes',
    send_pai                    VARCHAR(3)   DEFAULT 'yes',
    send_rpid                   VARCHAR(3)   DEFAULT 'no',
    timers_min_se               INT          DEFAULT 90,
    timers                      VARCHAR(8)   DEFAULT 'standard',
    timers_sess_expires         INT          DEFAULT 1800,
    callerid                    VARCHAR(40),
    callerid_privacy            VARCHAR(40)  DEFAULT 'allowed_not_screened',
    callerid_tag                VARCHAR(40),
    100rel                      VARCHAR(16)  DEFAULT 'yes',
    aggregate_mwi               VARCHAR(3)   DEFAULT 'yes',
    trust_id_inbound            VARCHAR(3)   DEFAULT 'yes',
    trust_id_outbound           VARCHAR(3)   DEFAULT 'yes',
    use_ptime                   VARCHAR(3)   DEFAULT 'no',
    use_avpf                    VARCHAR(3)   DEFAULT 'no',
    media_encryption            VARCHAR(12)  DEFAULT 'no',
    media_encryption_optimistic VARCHAR(3)   DEFAULT 'no',
    inband_progress             VARCHAR(3)   DEFAULT 'no',
    call_group                  VARCHAR(40),
    pickup_group                VARCHAR(40),
    named_call_group            VARCHAR(40),
    named_pickup_group          VARCHAR(40),
    device_state_busy_at        INT          DEFAULT 1,
    t38_udptl                   VARCHAR(3)   DEFAULT 'no',
    t38_udptl_ec                VARCHAR(16)  DEFAULT 'none',
    t38_udptl_maxdatagram        INT         DEFAULT 0,
    t38_udptl_nat               VARCHAR(3)   DEFAULT 'no',
    t38_udptl_ipv6              VARCHAR(3)   DEFAULT 'no',
    tone_zone                   VARCHAR(14),
    language                    VARCHAR(14)  DEFAULT 'es',
    one_touch_recording         VARCHAR(3)   DEFAULT 'no',
    record_on_feature           VARCHAR(20)  DEFAULT 'automixmon',
    record_off_feature          VARCHAR(20)  DEFAULT 'automixmon',
    rtp_engine                  VARCHAR(20)  DEFAULT 'asterisk',
    allow_transfer              VARCHAR(3)   DEFAULT 'yes',
    allow_subscribe             VARCHAR(3)   DEFAULT 'yes',
    sdp_owner                   VARCHAR(40)  DEFAULT '-',
    sdp_session                 VARCHAR(40)  DEFAULT 'Asterisk',
    tos_audio                   VARCHAR(10)  DEFAULT 'ef',
    tos_video                   VARCHAR(10)  DEFAULT 'af41',
    cos_audio                   INT          DEFAULT 5,
    cos_video                   INT          DEFAULT 4,
    sub_min_expiry              INT          DEFAULT 60,
    from_domain                 VARCHAR(40),
    from_user                   VARCHAR(40),
    mwi_from_user               VARCHAR(40),
    dtls_verify                 VARCHAR(40)  DEFAULT 'no',
    dtls_rekey                  VARCHAR(10)  DEFAULT '0',
    dtls_cert_file              VARCHAR(200),
    dtls_private_key            VARCHAR(200),
    dtls_cipher                 VARCHAR(200),
    dtls_ca_file                VARCHAR(200),
    dtls_ca_path                VARCHAR(200),
    dtls_setup                  VARCHAR(10)  DEFAULT 'actpass',
    srtp_tag_32                 VARCHAR(3)   DEFAULT 'no',
    message_context             VARCHAR(40),
    accountcode                 VARCHAR(80),
    -- WebRTC específico
    webrtc                      VARCHAR(3)   DEFAULT 'no',
    -- Campos del tenant (extensión de Asterisk)
    set_var                     TEXT,
    -- FK a nuestra tabla extensions
    pbx_extension_id            UUID,
    pbx_tenant_id               UUID
);

-- ── ps_auths ──────────────────────────────────────────────
CREATE TABLE ps_auths (
    id              VARCHAR(40)  NOT NULL UNIQUE,
    auth_type       VARCHAR(8)   DEFAULT 'userpass',
    nonce_lifetime  INT          DEFAULT 32,
    md5_cred        VARCHAR(40),
    password        VARCHAR(80),
    realm           VARCHAR(40),
    username        VARCHAR(40)
);

-- ── ps_aors ───────────────────────────────────────────────
CREATE TABLE ps_aors (
    id                  VARCHAR(40) NOT NULL UNIQUE,
    contact             VARCHAR(255),
    default_expiration  INT         DEFAULT 120,
    mailboxes           VARCHAR(80),
    max_contacts        INT         DEFAULT 5,
    minimum_expiration  INT         DEFAULT 60,
    remove_existing     VARCHAR(3)  DEFAULT 'yes',
    qualify_frequency   INT         DEFAULT 60,
    qualify_timeout     FLOAT       DEFAULT 3.0,
    authenticate_qualify VARCHAR(3) DEFAULT 'no',
    support_path        VARCHAR(3)  DEFAULT 'no'
);

-- ── ps_contacts ───────────────────────────────────────────
CREATE TABLE ps_contacts (
    id                  VARCHAR(255) NOT NULL UNIQUE,
    uri                 VARCHAR(255),
    expiration_time     VARCHAR(40),
    qualify_frequency   INT          DEFAULT 60,
    outbound_proxy      VARCHAR(255),
    path                TEXT,
    user_agent          VARCHAR(255),
    qualify_timeout     FLOAT        DEFAULT 3.0,
    reg_server          VARCHAR(20),
    authenticate_qualify VARCHAR(3)  DEFAULT 'no',
    via_addr            VARCHAR(40),
    via_port            INT          DEFAULT 0,
    call_id             VARCHAR(255),
    endpoint            VARCHAR(40),
    prune_on_boot       VARCHAR(3)   DEFAULT 'no'
);

-- ── ps_domain_aliases ─────────────────────────────────────
CREATE TABLE ps_domain_aliases (
    id          VARCHAR(40) NOT NULL UNIQUE,
    domain      VARCHAR(80)
);

-- ── ps_endpoint_id_ips ────────────────────────────────────
CREATE TABLE ps_endpoint_id_ips (
    id          VARCHAR(40)  NOT NULL UNIQUE,
    endpoint    VARCHAR(40),
    srv_lookups VARCHAR(3)   DEFAULT 'yes',
    match       VARCHAR(80),
    match_header VARCHAR(255),
    method      VARCHAR(32)  DEFAULT 'ip'
);

-- ── ps_registrations (troncales salientes) ────────────────
CREATE TABLE ps_registrations (
    id                          VARCHAR(40)  NOT NULL UNIQUE,
    auth_rejection_permanent    VARCHAR(3)   DEFAULT 'yes',
    client_uri                  VARCHAR(255),
    contact_user                VARCHAR(40),
    expiration                  INT          DEFAULT 3600,
    max_retries                 INT          DEFAULT 10,
    outbound_auth               VARCHAR(40),
    outbound_proxy              VARCHAR(40),
    retry_interval              INT          DEFAULT 60,
    forbidden_retry_interval    INT          DEFAULT 600,
    server_uri                  VARCHAR(255),
    transport                   VARCHAR(40),
    support_path                VARCHAR(3)   DEFAULT 'no',
    line                        VARCHAR(3)   DEFAULT 'no',
    endpoint                    VARCHAR(40)
);

-- ── Tabla voicemail para realtime ─────────────────────────
CREATE TABLE voicemail_users (
    id              SERIAL       PRIMARY KEY,
    customer_id     VARCHAR(11)  DEFAULT '0' NOT NULL,
    context         VARCHAR(50)  DEFAULT 'default' NOT NULL,
    mailbox         VARCHAR(11)  DEFAULT '0' NOT NULL,
    password        VARCHAR(5)   DEFAULT '0' NOT NULL,
    fullname        VARCHAR(150) DEFAULT '' NOT NULL,
    alias           VARCHAR(10)  DEFAULT '' NOT NULL,
    email           VARCHAR(150) DEFAULT '' NOT NULL,
    pager           VARCHAR(10)  DEFAULT '' NOT NULL,
    attach          VARCHAR(4)   DEFAULT 'yes',
    attachfmt       VARCHAR(10)  DEFAULT 'wav49',
    serveremail     VARCHAR(150) DEFAULT '' NOT NULL,
    language        VARCHAR(5)   DEFAULT '',
    tz              VARCHAR(10)  DEFAULT 'central',
    deletevoicemail VARCHAR(4)   DEFAULT 'no',
    saycid          VARCHAR(4)   DEFAULT 'no',
    sendvoicemail   VARCHAR(4)   DEFAULT 'no',
    review          VARCHAR(4)   DEFAULT 'no',
    tempgreetwarn   VARCHAR(4)   DEFAULT 'no',
    operator        VARCHAR(4)   DEFAULT 'no',
    envelope        VARCHAR(4)   DEFAULT 'no',
    sayduration     VARCHAR(4)   DEFAULT 'no',
    saydurationm    INT          DEFAULT 1,
    forcename       VARCHAR(4)   DEFAULT 'no',
    forcegreeting   VARCHAR(4)   DEFAULT 'no',
    callback        VARCHAR(10)  DEFAULT '',
    dialout         VARCHAR(10)  DEFAULT '',
    exitcontext     VARCHAR(50)  DEFAULT '',
    maxmsg          INT          DEFAULT 9999,
    volgain         FLOAT        DEFAULT 0.0,
    imapuser        VARCHAR(50)  DEFAULT '',
    imappassword    VARCHAR(50)  DEFAULT '',
    imapserver      VARCHAR(50)  DEFAULT '',
    imapport        VARCHAR(8)   DEFAULT '',
    imapflags       VARCHAR(30)  DEFAULT '',
    stamp           TIMESTAMPTZ
);

CREATE INDEX idx_vm_mailbox  ON voicemail_users(mailbox);
CREATE INDEX idx_vm_context  ON voicemail_users(context);

-- ── Índices para performance ──────────────────────────────
CREATE INDEX idx_ps_endpoints_id  ON ps_endpoints(id);
CREATE INDEX idx_ps_auths_id      ON ps_auths(id);
CREATE INDEX idx_ps_aors_id       ON ps_aors(id);
CREATE INDEX idx_ps_contacts_ep   ON ps_contacts(endpoint);
CREATE INDEX idx_ps_registrations ON ps_registrations(id);

COMMIT;
