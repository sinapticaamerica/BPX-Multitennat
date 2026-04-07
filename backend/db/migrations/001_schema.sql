-- ============================================================
-- 001_schema.sql — Esquema principal del PBX Multi-Tenant
-- Ejecutado automáticamente por PostgreSQL al iniciar el contenedor
-- ============================================================

BEGIN;

-- ── Extensión para UUIDs ─────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- TENANTS — Empresas cliente
-- ============================================================
CREATE TABLE tenants (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    -- Identificador interno usado en Asterisk (solo a-z, 0-9, _)
    slug          VARCHAR(40)  NOT NULL UNIQUE,
    name          VARCHAR(120) NOT NULL,
    -- Plan/licencia
    plan          VARCHAR(20)  NOT NULL DEFAULT 'basic'
                  CHECK (plan IN ('basic','pro','enterprise')),
    max_extensions INT         NOT NULL DEFAULT 10,
    max_queues     INT         NOT NULL DEFAULT 3,
    max_trunks     INT         NOT NULL DEFAULT 2,
    -- Estado
    active        BOOLEAN      NOT NULL DEFAULT true,
    -- Configuración JSON flexible
    settings      JSONB        NOT NULL DEFAULT '{}',
    -- Metadatos
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

COMMENT ON COLUMN tenants.slug IS 'Usado como prefijo en Asterisk: {slug}_{extension}';

-- ============================================================
-- DOMINIOS SIP — Cada tenant puede tener uno o más dominios
-- Kamailio usa esta tabla para mapear dominio → tenant
-- ============================================================
CREATE TABLE sip_domains (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    domain      VARCHAR(120) NOT NULL UNIQUE,
    -- true = dominio principal (usado en RURI rewrite)
    is_primary  BOOLEAN     NOT NULL DEFAULT false,
    active      BOOLEAN     NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sip_domains_tenant ON sip_domains(tenant_id);
CREATE INDEX idx_sip_domains_domain ON sip_domains(domain);

-- ============================================================
-- USUARIOS DEL PANEL WEB
-- Roles: superadmin, admin_tenant, user
-- ============================================================
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    -- NULL = superadmin (acceso global)
    tenant_id     UUID         REFERENCES tenants(id) ON DELETE CASCADE,
    email         VARCHAR(200) NOT NULL UNIQUE,
    password_hash VARCHAR(200) NOT NULL,
    full_name     VARCHAR(120) NOT NULL,
    role          VARCHAR(20)  NOT NULL DEFAULT 'user'
                  CHECK (role IN ('superadmin','admin_tenant','user')),
    -- Extensión asignada (NULL si es solo admin)
    extension_id  UUID,
    active        BOOLEAN      NOT NULL DEFAULT true,
    last_login    TIMESTAMPTZ,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_tenant ON users(tenant_id);
CREATE INDEX idx_users_email  ON users(email);

-- ============================================================
-- EXTENSIONES — Endpoints SIP por tenant
-- El nombre en Asterisk = {tenant_slug}_{number}
-- ============================================================
CREATE TABLE extensions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    -- Número que ve el usuario (ej: 101)
    number          VARCHAR(10) NOT NULL,
    -- Nombre en Asterisk (ej: empresa_a_101) — generado automáticamente
    ast_endpoint    VARCHAR(60) NOT NULL UNIQUE,
    -- Nombre visible
    display_name    VARCHAR(120),
    -- Tipo de extensión
    type            VARCHAR(20) NOT NULL DEFAULT 'sip'
                    CHECK (type IN ('sip','webrtc','virtual')),
    -- Contraseña SIP generada aleatoriamente (NUNCA ingresada por el usuario)
    sip_password    VARCHAR(64) NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'),
    -- Contexto de Asterisk para esta extensión
    ast_context     VARCHAR(80) NOT NULL,
    -- Codec permitidos
    codecs          TEXT[]      NOT NULL DEFAULT '{ulaw,alaw,opus,g722}',
    -- Configuración
    call_recording  BOOLEAN     NOT NULL DEFAULT false,
    voicemail_enabled BOOLEAN   NOT NULL DEFAULT true,
    vm_password     VARCHAR(10) NOT NULL DEFAULT LPAD(FLOOR(RANDOM()*9999)::TEXT, 4, '0'),
    vm_email        VARCHAR(200),
    -- Estado actual (actualizado por el backend via AMI/ARI)
    status          VARCHAR(20) NOT NULL DEFAULT 'offline'
                    CHECK (status IN ('online','offline','busy','ringing','dnd')),
    -- Metadatos
    active          BOOLEAN     NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Misma extensión puede existir en distintos tenants
    UNIQUE (tenant_id, number)
);

CREATE INDEX idx_extensions_tenant   ON extensions(tenant_id);
CREATE INDEX idx_extensions_ast      ON extensions(ast_endpoint);
CREATE INDEX idx_extensions_number   ON extensions(tenant_id, number);

-- ============================================================
-- CREDENCIALES SIP — Tabla que Kamailio consulta para auth
-- Una fila por extensión activa
-- ============================================================
CREATE TABLE sip_credentials (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    extension_id UUID        NOT NULL REFERENCES extensions(id) ON DELETE CASCADE,
    tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    -- Lo que el phone envía en Authorization
    username    VARCHAR(60) NOT NULL UNIQUE,
    domain      VARCHAR(120) NOT NULL,
    -- Contraseña en claro (solo para auth_db con calculate_ha1=yes)
    password    VARCHAR(64) NOT NULL,
    -- HA1 = MD5(username:domain:password) — Kamailio lo usa directamente
    ha1         VARCHAR(32),
    active      BOOLEAN     NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sip_creds_username ON sip_credentials(username);
CREATE INDEX idx_sip_creds_domain   ON sip_credentials(domain);

-- Función para calcular HA1 automáticamente
CREATE OR REPLACE FUNCTION update_ha1()
RETURNS TRIGGER AS $$
BEGIN
    NEW.ha1 = md5(NEW.username || ':' || NEW.domain || ':' || NEW.password);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sip_creds_ha1
BEFORE INSERT OR UPDATE OF username, domain, password
ON sip_credentials
FOR EACH ROW EXECUTE FUNCTION update_ha1();

-- ============================================================
-- TRONCALES SIP — Conexiones con el PSTN por tenant
-- ============================================================
CREATE TABLE sip_trunks (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID         REFERENCES tenants(id) ON DELETE CASCADE,
    -- NULL = troncal global compartida
    name            VARCHAR(80)  NOT NULL,
    -- Nombre en Asterisk = {tenant_slug}_{name} o solo name si global
    ast_endpoint    VARCHAR(100) NOT NULL UNIQUE,
    provider        VARCHAR(80),
    host            VARCHAR(120) NOT NULL,
    port            INT          NOT NULL DEFAULT 5060,
    username        VARCHAR(80),
    password        VARCHAR(80),
    -- DIDs asignados a esta troncal (para enrutamiento entrante)
    dids            TEXT[],
    -- Prefijo de marcación (ej: 9 para salir)
    outbound_prefix VARCHAR(5),
    -- Codecs y configuración
    codecs          TEXT[]       NOT NULL DEFAULT '{ulaw,alaw,g722}',
    max_channels    INT          NOT NULL DEFAULT 30,
    active          BOOLEAN      NOT NULL DEFAULT true,
    is_global       BOOLEAN      NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trunks_tenant ON sip_trunks(tenant_id);
CREATE INDEX idx_trunks_dids   ON sip_trunks USING GIN(dids);

-- ============================================================
-- COLAS DE LLAMADAS
-- ============================================================
CREATE TABLE queues (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(60) NOT NULL,
    -- Nombre en Asterisk = {tenant_slug}_{name}
    ast_name        VARCHAR(100) NOT NULL UNIQUE,
    display_name    VARCHAR(120),
    -- Estrategia de distribución
    strategy        VARCHAR(20) NOT NULL DEFAULT 'ringall'
                    CHECK (strategy IN ('ringall','leastrecent','fewestcalls',
                                        'random','rrmemory','linear','wrandom')),
    -- Timeouts
    timeout         INT         NOT NULL DEFAULT 30,
    wrapuptime      INT         NOT NULL DEFAULT 5,
    maxlen          INT         NOT NULL DEFAULT 0,  -- 0 = ilimitado
    -- Música en espera
    musicclass      VARCHAR(80) DEFAULT 'default',
    -- Anuncio de posición
    announce_position VARCHAR(10) DEFAULT 'no',
    announce_frequency INT DEFAULT 0,
    -- Grabación
    monitor_type    VARCHAR(20) DEFAULT 'MixMonitor',
    monitor_format  VARCHAR(10) DEFAULT 'wav',
    -- Metadatos
    active          BOOLEAN     NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (tenant_id, name)
);

-- ============================================================
-- MIEMBROS DE COLAS
-- ============================================================
CREATE TABLE queue_members (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    queue_id        UUID        NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
    extension_id    UUID        NOT NULL REFERENCES extensions(id) ON DELETE CASCADE,
    tenant_id       UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    -- Interfaz en Asterisk = PJSIP/{tenant_slug}_{number}
    interface       VARCHAR(100) NOT NULL,
    penalty         INT         NOT NULL DEFAULT 0,
    paused          BOOLEAN     NOT NULL DEFAULT false,
    -- Estadísticas
    calls_taken     INT         NOT NULL DEFAULT 0,
    last_call       TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (queue_id, extension_id)
);

CREATE INDEX idx_queue_members_queue ON queue_members(queue_id);
CREATE INDEX idx_queue_members_ext   ON queue_members(extension_id);

-- ============================================================
-- IVR MENUS — Menús interactivos de voz
-- ============================================================
CREATE TABLE ivr_menus (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(80)  NOT NULL,
    description     VARCHAR(255),
    -- Archivo de audio del saludo
    greeting_file   VARCHAR(200),
    greeting_tts    TEXT,
    -- Tiempo de espera para dígito (ms)
    timeout         INT          NOT NULL DEFAULT 5000,
    max_failures    INT          NOT NULL DEFAULT 3,
    -- Es el IVR principal del tenant?
    is_main         BOOLEAN      NOT NULL DEFAULT false,
    active          BOOLEAN      NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    UNIQUE (tenant_id, name)
);

-- ============================================================
-- IVR NODOS — Opciones del menú (drag & drop en frontend)
-- ============================================================
CREATE TABLE ivr_nodes (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ivr_id          UUID         NOT NULL REFERENCES ivr_menus(id) ON DELETE CASCADE,
    tenant_id       UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    -- Dígito o evento que activa este nodo
    digit           VARCHAR(5),   -- 1-9, *, #, timeout, invalid
    -- Tipo de acción
    action          VARCHAR(30)  NOT NULL
                    CHECK (action IN ('extension','queue','ivr','voicemail',
                                      'playback','hangup','external','schedule')),
    -- Destino según el tipo de acción
    destination     VARCHAR(100),
    -- Posición en el editor visual (para el frontend)
    pos_x           INT          DEFAULT 0,
    pos_y           INT          DEFAULT 0,
    -- Metadatos del nodo para el editor
    node_config     JSONB        NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ivr_nodes_ivr    ON ivr_nodes(ivr_id);
CREATE INDEX idx_ivr_nodes_tenant ON ivr_nodes(tenant_id);

-- ============================================================
-- HORARIOS DE ATENCIÓN
-- ============================================================
CREATE TABLE schedules (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(80)  NOT NULL,
    -- Timezone del tenant
    timezone        VARCHAR(60)  NOT NULL DEFAULT 'America/Mexico_City',
    -- Horas por día de la semana (0=Domingo, 6=Sábado)
    -- Formato: [{"day": 1, "open": "09:00", "close": "18:00"}, ...]
    weekly_hours    JSONB        NOT NULL DEFAULT '[]',
    -- Feriados específicos
    holidays        JSONB        NOT NULL DEFAULT '[]',
    -- Destino fuera de horario
    closed_action   VARCHAR(30)  DEFAULT 'voicemail',
    closed_dest     VARCHAR(100),
    active          BOOLEAN      NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    UNIQUE (tenant_id, name)
);

-- ============================================================
-- CDR — Call Detail Records (registro de llamadas)
-- ============================================================
CREATE TABLE cdr_records (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    -- Identificadores de Asterisk
    ast_uniqueid    VARCHAR(80)  NOT NULL UNIQUE,
    ast_linkedid    VARCHAR(80),
    -- Datos de la llamada
    call_direction  VARCHAR(10)  NOT NULL
                    CHECK (call_direction IN ('inbound','outbound','internal')),
    caller_id_num   VARCHAR(40),
    caller_id_name  VARCHAR(80),
    called_number   VARCHAR(40),
    -- Extensión destino (si es interna)
    extension_id    UUID         REFERENCES extensions(id) ON DELETE SET NULL,
    -- Cola (si aplica)
    queue_id        UUID         REFERENCES queues(id) ON DELETE SET NULL,
    -- Tiempos
    start_time      TIMESTAMPTZ  NOT NULL,
    answer_time     TIMESTAMPTZ,
    end_time        TIMESTAMPTZ,
    duration        INT          DEFAULT 0,  -- segundos totales
    billsec         INT          DEFAULT 0,  -- segundos facturables
    -- Resultado
    disposition     VARCHAR(20)  NOT NULL DEFAULT 'NO ANSWER'
                    CHECK (disposition IN ('ANSWERED','NO ANSWER','BUSY','FAILED','CONGESTION')),
    -- Grabación
    recording_file  VARCHAR(300),
    recording_size  BIGINT,
    -- Canal Asterisk
    channel         VARCHAR(100),
    dst_channel     VARCHAR(100),
    -- Metadatos extra
    extra           JSONB        DEFAULT '{}',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cdr_tenant       ON cdr_records(tenant_id);
CREATE INDEX idx_cdr_start        ON cdr_records(start_time DESC);
CREATE INDEX idx_cdr_caller       ON cdr_records(caller_id_num);
CREATE INDEX idx_cdr_called       ON cdr_records(called_number);
CREATE INDEX idx_cdr_tenant_start ON cdr_records(tenant_id, start_time DESC);
CREATE INDEX idx_cdr_uniqueid     ON cdr_records(ast_uniqueid);

-- ============================================================
-- GRABACIONES
-- ============================================================
CREATE TABLE recordings (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    cdr_id          UUID         REFERENCES cdr_records(id) ON DELETE SET NULL,
    extension_id    UUID         REFERENCES extensions(id) ON DELETE SET NULL,
    -- Ruta del archivo en el servidor
    file_path       VARCHAR(300) NOT NULL,
    -- Nombre para el usuario
    display_name    VARCHAR(200),
    file_size       BIGINT       NOT NULL DEFAULT 0,
    duration        INT          NOT NULL DEFAULT 0,
    format          VARCHAR(10)  NOT NULL DEFAULT 'wav',
    -- Acceso
    is_public       BOOLEAN      NOT NULL DEFAULT false,
    -- Reproducción en web (URL firmada generada por el backend)
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_recordings_tenant ON recordings(tenant_id);
CREATE INDEX idx_recordings_cdr    ON recordings(cdr_id);

-- ============================================================
-- DIRECTORIO TELEFÓNICO POR TENANT
-- ============================================================
CREATE TABLE phonebook (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name        VARCHAR(120) NOT NULL,
    phone       VARCHAR(30)  NOT NULL,
    email       VARCHAR(200),
    department  VARCHAR(80),
    notes       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_phonebook_tenant ON phonebook(tenant_id);
CREATE INDEX idx_phonebook_name   ON phonebook(tenant_id, name);

-- ============================================================
-- DISPATCHER — Tabla para Kamailio (destinos Asterisk)
-- ============================================================
CREATE TABLE dispatcher (
    id          SERIAL PRIMARY KEY,
    setid       INT          NOT NULL DEFAULT 1,
    destination VARCHAR(192) NOT NULL,
    flags       INT          NOT NULL DEFAULT 0,
    priority    INT          NOT NULL DEFAULT 0,
    attrs       VARCHAR(128) DEFAULT NULL,
    description VARCHAR(64)  DEFAULT 'Asterisk'
);

-- ============================================================
-- AUDIT LOG — Registro de cambios por tenant
-- ============================================================
CREATE TABLE audit_logs (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id   UUID         REFERENCES tenants(id) ON DELETE SET NULL,
    user_id     UUID         REFERENCES users(id) ON DELETE SET NULL,
    action      VARCHAR(50)  NOT NULL,
    resource    VARCHAR(50),
    resource_id UUID,
    details     JSONB        DEFAULT '{}',
    ip_address  INET,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_tenant ON audit_logs(tenant_id);
CREATE INDEX idx_audit_user   ON audit_logs(user_id);
CREATE INDEX idx_audit_time   ON audit_logs(created_at DESC);

-- ============================================================
-- TRIGGERS DE updated_at automático
-- ============================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_tenants_updated_at
    BEFORE UPDATE ON tenants
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_extensions_updated_at
    BEFORE UPDATE ON extensions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_queues_updated_at
    BEFORE UPDATE ON queues
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_ivr_updated_at
    BEFORE UPDATE ON ivr_menus
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_schedules_updated_at
    BEFORE UPDATE ON schedules
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
