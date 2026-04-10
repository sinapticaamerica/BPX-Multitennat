# PBX Multi-Tenant — Guía del Proyecto

## Descripción
Sistema de central telefónica multi-tenant basado en **Asterisk 20 + Kamailio + Node.js + React**,
con panel web similar a 3CX. Cada tenant (empresa cliente) tiene su propio contexto SIP,
extensiones y panel de administración — completamente aislados entre sí.

## Arquitectura

```
Softphone (101@empresa-a.proxy.local:5080)
    │
    ▼
Kamailio (SIP Proxy) ←─── PostgreSQL (sip_domains, sip_credentials)
    │  • Identifica tenant por dominio SIP
    │  • Autentica via Digest (HA1 en BD)
    │  • Agrega X-Tenant-ID: empresa_a
    │  • Reescribe 101 → empresa_a_101
    │
    ▼
Asterisk 20 (PJSIP + AEL)
    │  • Lee endpoints desde PostgreSQL (realtime)
    │  • Contexto: tenant_empresa_a (aislado)
    │  • AEL: extensiones, colas, IVR, voicemail
    │
    ├── ARI ──► Backend Node.js (Fase 2)
    └── AMI ──► Backend Node.js (Fase 2)
                    │
                    ├── API REST ──► Frontend React (Fase 3)
                    └── WebSocket ──► Dashboard en tiempo real
```

## Principio clave de aislamiento

| Tenant | Ext usuario ve | Endpoint en Asterisk | Contexto |
|--------|---------------|---------------------|----------|
| empresa_a | 101 | empresa_a_101 | tenant_empresa_a |
| empresa_b | 101 | empresa_b_101 | tenant_empresa_b |

→ **Mismos números, CERO colisión.**

## Stack tecnológico

| Capa | Tecnología |
|------|-----------|
| SIP Proxy | Kamailio 5.7 |
| Motor VoIP | Asterisk 20 LTS + PJSIP |
| Dialplan | AEL (Asterisk Extension Language) |
| Control de llamadas | ARI (Asterisk REST Interface) |
| Gestión/eventos | AMI (Asterisk Manager Interface) |
| Base de datos | PostgreSQL 16 |
| Caché/sesiones | Redis 7 |
| Backend API | Node.js + Express (Fase 2) |
| Frontend | React + TypeScript + Tailwind (Fase 3) |
| Softphone WebRTC | SIP.js o JsSIP (Fase 4) |

## Estructura de archivos

```
/asterisk/conf/
  pjsip.conf            — Solo transportes UDP/TCP/TLS/WS (template)
  sorcery.conf          — Mapeo PJSIP → PostgreSQL (realtime)
  extconfig.conf        — Realtime para colas y voicemail
  res_pgsql.conf        — Conector PostgreSQL (template)
  ari.conf              — Credenciales ARI (template)
  http.conf             — Servidor HTTP para ARI
  manager.conf          — AMI (template)
  modules.conf          — Módulos cargados (chan_sip deshabilitado)
  extensions.ael        — Dialplan AEL multi-tenant
  queues.conf           — Config base de colas
  voicemail.conf        — Config base de voicemail
  logger.conf           — Logging
  musiconhold.conf      — Música en espera por tenant

/kamailio/
  kamailio.cfg          — SIP proxy multi-tenant completo (template)

/backend/
  db/migrations/
    001_schema.sql      — Tablas principales (tenants, extensions, CDR...)
    002_pjsip_tables.sql — Tablas PJSIP realtime (ps_endpoints, ps_auths...)
    003_seed_test.sql   — 2 tenants de prueba con ext 100/101/102 c/u

/scripts/
  install.sh            — Instalador completo en Ubuntu 22.04 (nativo)
  configure.sh          — Escribe configs desde .env (re-ejecutable)
  verify-multitenancy.sh — Tests de aislamiento

/systemd/
  asterisk.service      — Unit file para Asterisk
  kamailio.service      — Unit file para Kamailio
  pbx-backend.service   — Unit file para Backend Node.js

/nginx/
  pbx.conf              — Frontend React + proxy API

.env.example            — Variables de entorno (copiar a .env)
```

## Despliegue en VPS (Ubuntu 22.04)

```bash
# 1. Clonar el repo en el servidor
git clone https://github.com/sinapticaamerica/BPX-Multitennat /opt/pbx
cd /opt/pbx

# 2. Crear y editar el .env
cp .env.example .env
nano .env   # ← editar contraseñas, IP, dominios

# 3. Instalar todo (tarda ~15 min la primera vez por Asterisk)
sudo bash scripts/install.sh

# 4. Re-aplicar configs sin reinstalar (después de cambiar .env)
sudo bash scripts/configure.sh
sudo systemctl restart asterisk kamailio pbx-backend
```

## Fases de desarrollo

- [x] **FASE 1** — Infraestructura base (actual)
- [ ] **FASE 2** — Backend API (Node.js + Express + JWT)
- [ ] **FASE 3** — Frontend (React + TypeScript + Tailwind)
- [ ] **FASE 4** — Softphone WebRTC + CDR gráficos + grabaciones

## Comandos rápidos

```bash
# Verificar aislamiento multi-tenant
bash scripts/verify-multitenancy.sh

# Ver logs en tiempo real
journalctl -u asterisk -f
journalctl -u kamailio -f
journalctl -u pbx-backend -f

# Estado de servicios
systemctl status asterisk kamailio pbx-backend nginx postgresql redis-server

# Consola Asterisk
asterisk -r

# Comandos CLI útiles en Asterisk
pjsip show endpoints
pjsip show endpoint empresa_a_101
pjsip show aors
core show channels
queue show empresa_a_ventas

# PostgreSQL
psql -h 127.0.0.1 -U pbxuser -d pbxdb
SELECT * FROM v_tenant_extensions;
SELECT * FROM v_extension_isolation;

# Redis
redis-cli -a $REDIS_PASSWORD ping
```

## Credenciales de prueba (seed)

### Tenant: empresa_a (empresa-a.proxy.local)
| Ext | Usuario | Contraseña SIP | Voicemail |
|-----|---------|---------------|-----------|
| 100 | 100 | sip_pass_a100_xK9mN2pQ | 1234 |
| 101 | 101 | sip_pass_a101_rL5vB8wE | 5678 |
| 102 | 102 | sip_pass_a102_tH3nD6yR | 9012 |

### Tenant: empresa_b (empresa-b.proxy.local)
| Ext | Usuario | Contraseña SIP | Voicemail |
|-----|---------|---------------|-----------|
| 100 | 100 | sip_pass_b100_mW7kP4jN | 2345 |
| 101 | 101 | sip_pass_b101_cF2xQ9hT | 6789 |
| 102 | 102 | sip_pass_b102_gY6dR1sL | 0123 |

**Panel Web (Fase 2+)**
- Superadmin: superadmin@pbx.local / SuperAdmin123!
- Admin empresa_a: admin@empresa-alpha.com / SuperAdmin123!
- Admin empresa_b: admin@empresa-beta.com / SuperAdmin123!
