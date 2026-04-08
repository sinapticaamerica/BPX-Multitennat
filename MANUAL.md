# Manual Técnico — BPX Multi-Tenant

> Sistema PBX multi-tenant basado en Asterisk 20 + Kamailio + Node.js + React + WebRTC  
> Versión 1.0 · Abril 2026

---

## Tabla de contenidos

1. [Visión general](#1-visión-general)
2. [Arquitectura del sistema](#2-arquitectura-del-sistema)
3. [Requisitos previos](#3-requisitos-previos)
4. [Instalación y puesta en marcha](#4-instalación-y-puesta-en-marcha)
5. [Configuración de variables de entorno](#5-configuración-de-variables-de-entorno)
6. [Base de datos](#6-base-de-datos)
7. [Asterisk — Motor VoIP](#7-asterisk--motor-voip)
8. [Kamailio — Proxy SIP](#8-kamailio--proxy-sip)
9. [Backend API](#9-backend-api)
10. [Frontend React](#10-frontend-react)
11. [Softphone WebRTC](#11-softphone-webrtc)
12. [Aislamiento multi-tenant](#12-aislamiento-multi-tenant)
13. [Seguridad](#13-seguridad)
14. [Referencia de la API REST](#14-referencia-de-la-api-rest)
15. [WebSocket — Eventos en tiempo real](#15-websocket--eventos-en-tiempo-real)
16. [Despliegue en producción](#16-despliegue-en-producción)
17. [Guía de desarrollo](#17-guía-de-desarrollo)
18. [Solución de problemas](#18-solución-de-problemas)

---

## 1. Visión general

BPX Multi-Tenant es una plataforma de comunicaciones VoIP empresarial que permite gestionar múltiples organizaciones (tenants) completamente aisladas sobre una misma infraestructura compartida.

### Características principales

| Característica | Descripción |
|---|---|
| Multi-tenant | Extensiones idénticas en tenants distintos sin conflicto |
| Protocolo | SIP sobre UDP/TCP/TLS/WebSocket (PJSIP) |
| WebRTC | Softphone embebido en el navegador (JsSIP) |
| Auto-provisioning | Extensiones se crean en Asterisk al guardar en la BD |
| Tiempo real | Presencia, estado de llamadas y eventos vía WebSocket |
| CDR | Registro completo con export CSV/XLSX |
| Grabaciones | Almacenadas en disco, streaming HTTP Range desde el frontend |
| IVR | Menús configurables por dígito desde la interfaz web |
| Colas | Estrategias: ringall, round-robin, least-recent, random |

---

## 2. Arquitectura del sistema

```
                         Internet / Red corporativa
                                    │
                             ┌──────▼──────┐
                             │  KAMAILIO   │  :5080 UDP/TCP
                             │  SIP Proxy  │  :5081 TLS
                             │  172.20.0.30│
                             └──────┬──────┘
                                    │ rewrite + X-Tenant-ID header
                             ┌──────▼──────┐
                             │  ASTERISK   │  :5060 SIP
                             │  Motor VoIP │  :8088 ARI/WS
                             │  172.20.0.20│  :5038 AMI
                             └──────┬──────┘
                                    │ PJSIP Realtime (pg_config_pgsql)
               ┌────────────────────┼────────────────────┐
        ┌──────▼──────┐      ┌──────▼──────┐      ┌──────▼──────┐
        │ POSTGRESQL  │      │    REDIS     │      │   BACKEND   │
        │     :5432   │      │    :6379     │      │   Node.js   │
        │ 172.20.0.10 │      │ 172.20.0.11 │      │  :3000 HTTP │
        └─────────────┘      └─────────────┘      │  /ws WS     │
                                                   │ 172.20.0.50 │
                                                   └──────┬──────┘
                                                          │ REST + WS
                                                   ┌──────▼──────┐
                                                   │  FRONTEND   │
                                                   │  React+Vite │
                                                   │    :80      │
                                                   │ 172.20.0.60 │
                                                   └─────────────┘
```

### Red Docker

| Servicio | IP | Puertos expuestos |
|---|---|---|
| PostgreSQL | 172.20.0.10 | 5432 |
| Redis | 172.20.0.11 | 6379 |
| Asterisk | 172.20.0.20 | 5060/udp, 8088, 5038, 10000-10100/udp |
| Kamailio | 172.20.0.30 | 5080/udp, 5080/tcp |
| Backend | 172.20.0.50 | 3000 |
| Frontend | 172.20.0.60 | 80 |

---

## 3. Requisitos previos

### Servidor

| Componente | Mínimo | Recomendado |
|---|---|---|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 4 GB | 8 GB |
| Disco | 20 GB | 100 GB (grabaciones) |
| OS | Ubuntu 22.04 LTS | Ubuntu 24.04 LTS |
| Docker | 24.x | 26.x |
| Docker Compose | 2.x | 2.x |

### Puertos de firewall requeridos

```
# SIP (clientes externos)
UDP 5080    # Kamailio SIP
TCP 5080
TCP 5081    # Kamailio SIP TLS

# Web
TCP 80      # Frontend HTTP
TCP 443     # Frontend HTTPS (producción)
TCP 3000    # Backend API (opcional, puede ir detrás de nginx)

# RTP Media (audio)
UDP 10000-10100

# Interno (no exponer al exterior)
TCP 5432    # PostgreSQL
TCP 6379    # Redis
TCP 5060    # Asterisk SIP interno
TCP 8088    # Asterisk ARI
TCP 5038    # Asterisk AMI
```

### Herramientas de desarrollo

```bash
node    >= 20.x
npm     >= 10.x
git     >= 2.x
docker  >= 24.x
```

---

## 4. Instalación y puesta en marcha

### Clonar el repositorio

```bash
git clone https://github.com/sinapticaamerica/BPX-Multitennat.git
cd BPX-Multitennat
```

### Configurar variables de entorno

```bash
cp .env.example .env
nano .env   # Editar con valores reales
```

Ver sección [5. Configuración de variables de entorno](#5-configuración-de-variables-de-entorno).

### Levantar la infraestructura completa

```bash
# Producción (todos los servicios)
docker-compose up -d

# Con PgAdmin (desarrollo)
docker-compose --profile dev up -d

# Ver logs en tiempo real
docker-compose logs -f backend
docker-compose logs -f asterisk
```

### Verificar que todo está corriendo

```bash
docker-compose ps

# Salida esperada:
# pbx_postgres   running (healthy)
# pbx_redis      running (healthy)
# pbx_asterisk   running
# pbx_kamailio   running
# pbx_backend    running (healthy)
# pbx_frontend   running
```

### Acceso inicial

| Servicio | URL |
|---|---|
| Frontend | http://localhost |
| API REST | http://localhost:3000/api |
| Health check | http://localhost:3000/api/health |
| PgAdmin (dev) | http://localhost:5050 |

El superadmin inicial se crea con los datos de `.env` (`SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD`).

---

## 5. Configuración de variables de entorno

```env
# ─── PostgreSQL ──────────────────────────────────────────
POSTGRES_DB=pbxdb
POSTGRES_USER=pbxuser
POSTGRES_PASSWORD=password_seguro_min_20_chars

# ─── Redis ───────────────────────────────────────────────
REDIS_PASSWORD=password_redis_seguro

# ─── JWT ─────────────────────────────────────────────────
JWT_SECRET=cadena_aleatoria_minimo_32_caracteres
JWT_EXPIRES_IN=8h                  # Duración del token

# ─── Asterisk ────────────────────────────────────────────
ASTERISK_DOMAIN=pbx.local          # Realm SIP interno
ASTERISK_AMI_USER=amiuser
ASTERISK_AMI_PASS=password_ami
ASTERISK_ARI_USER=ariuser
ASTERISK_ARI_PASS=password_ari

# ─── Kamailio ────────────────────────────────────────────
KAMAILIO_DOMAIN=proxy.local        # Dominio público SIP

# ─── Backend ─────────────────────────────────────────────
NODE_ENV=production
CORS_ORIGIN=https://tu-dominio.com

# ─── Superadmin inicial ──────────────────────────────────
SUPERADMIN_EMAIL=admin@tudominio.com
SUPERADMIN_PASSWORD=password_superadmin
```

> **Seguridad**: Nunca subas el archivo `.env` al repositorio. Está en `.gitignore`.

---

## 6. Base de datos

### Migraciones

Las migraciones se ejecutan automáticamente al iniciar el contenedor de PostgreSQL (montadas en `/docker-entrypoint-initdb.d/`):

| Archivo | Contenido |
|---|---|
| `001_schema.sql` | Tablas principales: tenants, users, extensions, queues, ivr, cdr, etc. |
| `002_pjsip_tables.sql` | Tablas PJSIP Realtime: ps_endpoints, ps_auths, ps_aors, ps_contacts |
| `003_seed_test.sql` | Datos de prueba: 2 tenants con extensiones 100/101/102 |

### Esquema principal

```sql
tenants          -- Organizaciones (slug único = prefijo en Asterisk)
  └── users      -- Usuarios del tenant (roles: superadmin, admin_tenant, user)
  └── extensions -- Extensiones SIP (auto-provisionadas en ps_*)
  └── queues     -- Colas de llamadas
      └── queue_members
  └── ivr_menus  -- Menús IVR
      └── ivr_nodes
  └── sip_domains    -- Dominios SIP → tenant mapping (para Kamailio)
  └── sip_credentials -- Hashes HA1 para auth digest (para Kamailio)
  └── cdr_records    -- CDR de llamadas
  └── recordings     -- Metadatos de grabaciones
  └── phonebook      -- Agenda de contactos
  └── audit_logs     -- Registro de acciones

-- PJSIP Realtime (Asterisk los lee directamente)
ps_endpoints
ps_auths
ps_aors
ps_contacts
voicemail_users
```

### Trigger automático HA1

```sql
-- Se ejecuta en INSERT/UPDATE de sip_credentials
-- Calcula automáticamente: MD5(username:domain:password)
CREATE TRIGGER trg_update_ha1
  BEFORE INSERT OR UPDATE ON sip_credentials
  FOR EACH ROW EXECUTE FUNCTION update_ha1();
```

### Conexión manual

```bash
docker exec -it pbx_postgres psql -U pbxuser -d pbxdb

# Ver extensiones con su endpoint Asterisk
SELECT * FROM v_tenant_extensions;

# Ver aislamiento (extensiones con el mismo número en distintos tenants)
SELECT * FROM v_extension_isolation;
```

---

## 7. Asterisk — Motor VoIP

### Archivos de configuración

| Archivo | Propósito |
|---|---|
| `pjsip.conf` | Solo transportes (UDP/TCP/TLS/WS) — endpoints en PostgreSQL |
| `sorcery.conf` | Mapeo PJSIP → PostgreSQL (Realtime) |
| `extconfig.conf` | Tablas de Realtime para res_config_pgsql |
| `extensions.ael` | Dialplan en AEL: contextos por tenant, macros |
| `ari.conf` | Usuario ARI para control programático |
| `manager.conf` | Usuario AMI para eventos en tiempo real |
| `queues.conf` | Configuración de log de colas |
| `voicemail.conf` | Configuración global de voicemail |
| `http.conf` | Servidor HTTP interno (ARI + WS) |

### PJSIP Realtime — cómo funciona

Los endpoints **no se definen en archivos** sino en PostgreSQL. Al crear una extensión desde la API:

```
POST /api/extensions
       │
       ▼
provisioning.js
       │
       ├── INSERT INTO ps_endpoints  (empresa_a_101)
       ├── INSERT INTO ps_auths      (empresa_a_101)
       ├── INSERT INTO ps_aors       (empresa_a_101)
       ├── INSERT INTO sip_credentials (para Kamailio)
       └── INSERT INTO voicemail_users
```

Asterisk lee estos registros **en tiempo real** sin necesidad de recargar.

### Dialplan AEL — aislamiento por tenant

```
context from-kamailio {
    _X. => {
        Set(TENANT_ID=${PJSIP_HEADER(X-Tenant-ID)});
        Goto(tenant_${TENANT_ID},${EXTEN},1);
    }
}

// Cada tenant tiene su propio contexto idéntico
context tenant_empresa_a {
    _1XX => { Macro(call-internal,empresa_a,${EXTEN}); }
}

context tenant_empresa_b {
    _1XX => { Macro(call-internal,empresa_b,${EXTEN}); }
}
```

### Acceso a la consola de Asterisk

```bash
docker exec -it pbx_asterisk asterisk -r

# Comandos útiles
pbx*CLI> pjsip show endpoints
pbx*CLI> pjsip show registrations
pbx*CLI> core show channels
pbx*CLI> queue show
pbx*CLI> module reload res_pjsip.so
```

---

## 8. Kamailio — Proxy SIP

### Rol en la arquitectura

Kamailio actúa como **proxy SIP multi-tenant** entre los clientes SIP (softphones) y Asterisk:

```
Softphone → Kamailio :5080 → Asterisk :5060
```

### Flujo de una llamada entrante

```
1. REGISTER empresa_a_101@empresa-a.proxy.local
2. Kamailio consulta sip_domains → tenant = empresa_a
3. Verifica auth contra sip_credentials (HA1 digest)
4. Reescribe AOR: 101@empresa-a.proxy.local → empresa_a_101@pbx.local
5. Relay a Asterisk con header X-Tenant-ID: empresa_a
6. Asterisk lee X-Tenant-ID → enruta a context tenant_empresa_a
```

### Módulos clave

| Módulo | Función |
|---|---|
| `db_postgres` | Conexión a PostgreSQL para auth y dominios |
| `htable` | Cache de tenant lookups en memoria |
| `pike` | Rate limiting (30 req/2s por IP) |
| `auth_db` | Autenticación digest contra tabla sip_credentials |
| `dispatcher` | Failover si hay múltiples instancias de Asterisk |
| `nathelper` | Manejo de clientes detrás de NAT |

### Depuración

```bash
docker exec -it pbx_kamailio kamctl ul show    # Ver registros activos
docker exec -it pbx_kamailio kamctl stats      # Estadísticas
docker logs pbx_kamailio -f                    # Logs en tiempo real
```

---

## 9. Backend API

### Stack

- **Runtime**: Node.js 20
- **Framework**: Express 4
- **Auth**: JWT (jsonwebtoken) + Redis blacklist
- **ORM**: PostgreSQL directo (pg pool)
- **Validación**: express-validator
- **Logs**: Winston

### Estructura de directorios

```
backend/src/
├── index.js              -- Arranque: DB → Redis → HTTP → WS → AMI → ARI
├── app.js                -- Express: middlewares, rutas, error handler
├── config/
│   ├── database.js       -- Pool PostgreSQL, helpers query() y transaction()
│   └── redis.js          -- Cliente Redis, presencia, blacklist JWT
├── middleware/
│   ├── auth.js           -- JWT verify, requireRole, signToken
│   ├── tenant-scope.js   -- Aislamiento por tenant (CRÍTICO DE SEGURIDAD)
│   └── audit.js          -- Log de auditoría en rutas críticas
├── routes/
│   ├── auth.js           -- Login, logout, me, change-password
│   ├── tenants.js        -- CRUD tenants (superadmin)
│   ├── extensions.js     -- CRUD + auto-provisioning
│   ├── queues.js         -- CRUD colas + miembros
│   ├── ivr.js            -- CRUD menús IVR + nodos
│   ├── cdr.js            -- Consulta CDR + export CSV/XLSX
│   ├── recordings.js     -- Lista + stream HTTP Range + delete
│   ├── users.js          -- CRUD usuarios del tenant
│   └── dashboard.js      -- Stats, presencia, charts
├── services/
│   ├── asterisk-ami.js   -- AMI: eventos presencia/llamadas → WS broadcast
│   ├── asterisk-ari.js   -- ARI: originate, bridge, hold, transfer, record
│   ├── provisioning.js   -- PJSIP Realtime: insert ps_* al crear extensión
│   └── websocket.js      -- WS server: auth JWT, broadcast por tenant
└── utils/
    ├── response.js       -- Helpers: ok, paginated, notFound, serverError...
    ├── logger.js         -- Winston console + file
    └── generate-sip-password.js -- Passwords SIP, HA1, PIN voicemail
```

### Middleware de seguridad — tenant-scope

Este middleware es la pieza más crítica del sistema. Garantiza que cada request solo accede a datos de su propio tenant:

```javascript
// Superadmin puede operar sobre cualquier tenant via header
// X-Tenant-ID o parámetro :tenantId

// Admin/User: solo puede acceder a su propio tenant (del JWT)
// Si intenta acceder a otro tenant → 403 Forbidden

// Uso en rutas:
router.use(requireAuth, tenantScope)

// Filtro automático en queries:
const filter = tenantFilter(req)
await query(`SELECT * FROM extensions WHERE ${filter.where}`, filter.params)
// Genera: WHERE tenant_id = $1  con el valor del JWT
```

### Logs

```bash
docker logs pbx_backend -f

# Logs en archivos dentro del contenedor:
# /app/logs/combined.log
# /app/logs/error.log
```

---

## 10. Frontend React

### Stack

| Librería | Versión | Uso |
|---|---|---|
| React | 18.3 | UI |
| TypeScript | 5.6 | Tipado estático |
| Vite | 5.4 | Build tool |
| Tailwind CSS | 3.4 | Estilos utility-first |
| React Router | 6.26 | Enrutamiento SPA |
| Zustand | 5.0 | Estado global (auth, softphone) |
| React Query | 3.39 | Cache y sincronización de datos del servidor |
| Axios | 1.7 | HTTP client con interceptor 401→redirect |
| React Hook Form | 7.53 | Formularios |
| Zod | 3.23 | Validación de esquemas |
| Recharts | 2.12 | Gráficas (AreaChart, BarChart) |
| JsSIP | 3.10 | Stack SIP WebRTC |
| Lucide React | 0.447 | Iconos |

### Estructura de directorios

```
frontend/src/
├── App.tsx                     -- Router con guards RequireAuth y RequireSuper
├── main.tsx                    -- Punto de entrada, QueryClient, Toaster
├── index.css                   -- Tailwind + clases @layer components
├── stores/
│   ├── auth.ts                 -- JWT, user, login(), logout() (persiste en localStorage)
│   └── softphone.ts            -- Estado SIP: status, calls, muted, minimized
├── lib/
│   ├── api.ts                  -- Axios con interceptor de errores globales
│   ├── ws.ts                   -- WebSocket client con auto-reconexión
│   └── sip.ts                  -- Wrapper JsSIP: register, call, hold, DTMF...
├── components/
│   ├── layout/
│   │   ├── Layout.tsx          -- Sidebar + Topbar + <Outlet> + <Softphone>
│   │   ├── Sidebar.tsx         -- Nav, widget softphone, user info
│   │   └── Topbar.tsx          -- Título, banner llamada activa, WS status
│   ├── softphone/
│   │   ├── Softphone.tsx       -- Panel flotante: dialpad, controles, multi-llamada
│   │   └── SoftphoneSetup.tsx  -- Modal config SIP: extensión, password, WS URL
│   └── ui/
│       ├── Table.tsx           -- Tabla genérica con columnas configurables
│       ├── Modal.tsx           -- Modal accesible con Escape y backdrop
│       ├── Pagination.tsx      -- Paginación con rango de páginas
│       └── StatusBadge.tsx     -- Badge coloreado por estado
└── pages/
    ├── LoginPage.tsx           -- Login con validación Zod
    ├── DashboardPage.tsx       -- KPIs + AreaChart + BarChart + presencia live
    ├── ExtensionsPage.tsx      -- CRUD + credenciales SIP al crear
    ├── QueuesPage.tsx          -- CRUD + detalle de agentes
    ├── IvrPage.tsx             -- CRUD + keypad de opciones por dígito
    ├── CdrPage.tsx             -- Filtros avanzados + export CSV/XLSX
    ├── RecordingsPage.tsx      -- Reproductor con HTTP Range streaming
    ├── UsersPage.tsx           -- CRUD usuarios del tenant
    └── TenantsPage.tsx         -- CRUD tenants (superadmin)
```

### Desarrollo local

```bash
cd frontend
npm install
npm run dev
# → http://localhost:5173
# Proxy automático: /api → :3000, /ws → :3000/ws, /ws-sip → :8088/ws
```

### Build para producción

```bash
npm run build
# Genera: frontend/dist/
```

---

## 11. Softphone WebRTC

### Arquitectura

```
Browser (JsSIP)
    │  WebSocket  wss://host/ws-sip
    ▼
Nginx (proxy_pass)
    │
    ▼
Asterisk :8088 /ws   (transport-ws en pjsip.conf)
    │
    ▼
PJSIP endpoint empresa_a_101 (leído de PostgreSQL)
```

### Flujo de registro

```
1. Usuario abre SoftphoneSetup → ingresa extensión + contraseña SIP
2. JsSIP envía REGISTER sip:empresa_a_101@pbx.local via WSS
3. Asterisk verifica contra ps_auths (password_hash en PostgreSQL)
4. Si OK → estado "registered" → indicador verde en Sidebar
```

### Flujo de llamada saliente

```
1. Usuario marca extensión en dialpad → call("102", "pbx.local")
2. JsSIP envía INVITE sip:empresa_a_101_102@pbx.local   ← prefijo de tenant
3. Asterisk recibe en context tenant_empresa_a
4. Macro call-internal busca empresa_a_102 en ps_endpoints
5. Suena el destino
6. RTP fluye directamente Browser ↔ Asterisk (no pasa por Kamailio)
```

### Flujo de llamada entrante

```
1. Softphone externo llama a empresa_a_101@empresa-a.proxy.local
2. Kamailio autentica, reescribe, relay a Asterisk con X-Tenant-ID
3. Asterisk busca empresa_a_101 → WebRTC transport
4. JsSIP recibe INVITE → evento callIncoming en store Zustand
5. Banner verde aparece en Topbar
6. Usuario hace clic → answer() → sesión establecida
7. Notificación del navegador si la pestaña no está en foco
```

### Configuración del cliente

| Campo | Ejemplo | Descripción |
|---|---|---|
| Extensión | `101` | Número de extensión |
| Contraseña SIP | `xK9#mP2...` | Generada al crear extensión |
| WebSocket URL | `wss://pbx.dominio.com/ws-sip` | URL pública del proxy WS |
| Realm | `pbx.local` | Dominio SIP interno |

---

## 12. Aislamiento multi-tenant

### Identificación del tenant

Cada tenant se identifica de tres formas complementarias:

| Mecanismo | Dónde | Ejemplo |
|---|---|---|
| Dominio SIP | Kamailio | `empresa-a.proxy.local` |
| Prefijo de endpoint | Asterisk | `empresa_a_101` |
| Contexto AEL | Asterisk | `tenant_empresa_a` |
| `tenant_id` en JWT | Backend API | UUID |
| `tenant_id` en BD | PostgreSQL | UUID en cada tabla |

### Por qué no hay colisión de extensiones

```
Tenant A: extension 101  →  Asterisk endpoint: empresa_a_101  →  context: tenant_empresa_a
Tenant B: extension 101  →  Asterisk endpoint: empresa_b_101  →  context: tenant_empresa_b

Jamás se cruzan porque:
- Kamailio usa el dominio SIP para identificar el tenant antes de llegar a Asterisk
- Asterisk usa el prefijo en el nombre del endpoint (empresa_a_101 vs empresa_b_101)
- El dialplan usa contextos separados por tenant
- El backend filtra todas las queries con WHERE tenant_id = $x
```

### Prueba de aislamiento

```bash
# Ver la vista de aislamiento en PostgreSQL
docker exec -it pbx_postgres psql -U pbxuser -d pbxdb -c "
SELECT tenant_slug, number, ast_endpoint, ast_context
FROM v_extension_isolation
ORDER BY number, tenant_slug;"

# Resultado esperado:
# tenant_slug | number | ast_endpoint    | ast_context
# empresa_a   | 101    | empresa_a_101   | tenant_empresa_a
# empresa_b   | 101    | empresa_b_101   | tenant_empresa_b
# empresa_a   | 102    | empresa_a_102   | tenant_empresa_a
# empresa_b   | 102    | empresa_b_102   | tenant_empresa_b
```

---

## 13. Seguridad

### Autenticación y autorización

- **JWT** con `jti` único por sesión → logout efectivo via blacklist en Redis
- **Roles**: `superadmin` > `admin_tenant` > `user`
- **Tenant scope middleware** en todas las rutas: previene acceso cross-tenant
- **Rate limiting**: 500 req/15min global, 20 req/15min en `/api/auth`
- **Helmet**: headers HTTP de seguridad (CSP, HSTS, etc.)
- **bcrypt** con salt factor 12 para passwords de usuarios

### Contraseñas SIP

```javascript
// Generada automáticamente al provisionar una extensión
// 24 caracteres alfanuméricos + especiales
// El usuario NUNCA la establece manualmente
generateSipPassword() // → "xK9#mP2!qR7@nL4$vB8&"

// HA1 para autenticación SIP digest
// MD5(username:realm:password)
generateHA1("empresa_a_101", "pbx.local", password) // → "hash md5"
```

### Rotación de credenciales

```bash
# Rotar contraseña SIP de una extensión:
POST /api/extensions/:id/rotate-password

# Respuesta: { sipPassword: "nueva_contraseña" }
# Actualiza ps_auths + sip_credentials automáticamente
```

### Checklist de seguridad para producción

- [ ] Cambiar TODOS los valores `CHANGE_ME_*` en `.env`
- [ ] `JWT_SECRET` de mínimo 32 caracteres aleatorios
- [ ] Usar TLS en Kamailio (puerto 5081) para tráfico SIP externo
- [ ] Usar WSS (WebSocket Secure) para el softphone
- [ ] Restringir puertos AMI (5038) y ARI (8088) al localhost o red interna
- [ ] Configurar fail2ban para el puerto SIP de Kamailio
- [ ] Habilitar TLS en PostgreSQL si está en servidor separado
- [ ] Rotar contraseñas SIP periódicamente

---

## 14. Referencia de la API REST

### Autenticación

Todas las rutas (excepto `/api/health` y `/api/auth/login`) requieren header:

```
Authorization: Bearer <JWT>
```

### Endpoints

#### Auth

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/api/auth/login` | — | Login, devuelve JWT |
| POST | `/api/auth/logout` | Autenticado | Invalida token (blacklist Redis) |
| GET | `/api/auth/me` | Autenticado | Perfil del usuario actual |
| POST | `/api/auth/change-password` | Autenticado | Cambiar contraseña |

#### Tenants (solo superadmin)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/tenants` | Lista con paginación y búsqueda |
| GET | `/api/tenants/:id` | Detalle + dominios SIP |
| POST | `/api/tenants` | Crear tenant + admin inicial |
| PATCH | `/api/tenants/:id` | Actualizar nombre, plan, estado |
| DELETE | `/api/tenants/:id` | Soft delete (desactivar) |

**Crear tenant — body:**
```json
{
  "name": "Empresa ABC",
  "slug": "empresa_abc",
  "sipDomain": "empresa-abc.proxy.local",
  "maxExtensions": 50,
  "plan": "pro",
  "adminEmail": "admin@empresa-abc.com",
  "adminPassword": "password123",
  "adminName": "Ana García"
}
```

#### Extensiones

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/api/extensions` | Todos | Lista con paginación |
| GET | `/api/extensions/:id` | Todos | Detalle (sin sip_password) |
| POST | `/api/extensions` | Admin+ | Crear + auto-provisionar en Asterisk |
| PATCH | `/api/extensions/:id` | Admin+ | Actualizar nombre, estado |
| DELETE | `/api/extensions/:id` | Admin+ | Eliminar + desprovisionar |
| POST | `/api/extensions/:id/rotate-password` | Admin+ | Rotar contraseña SIP |
| GET | `/api/extensions/:id/status` | Todos | Estado de presencia (Redis) |

#### Colas

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/queues` | Lista de colas |
| GET | `/api/queues/:id` | Detalle con miembros |
| POST | `/api/queues` | Crear cola |
| PATCH | `/api/queues/:id` | Actualizar estrategia/timeout |
| DELETE | `/api/queues/:id` | Eliminar |
| POST | `/api/queues/:id/members` | Agregar agente |
| DELETE | `/api/queues/:id/members/:memberId` | Quitar agente |

#### IVR

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/ivr` | Lista de menús |
| GET | `/api/ivr/:id` | Detalle con nodos (opciones) |
| POST | `/api/ivr` | Crear menú |
| PATCH | `/api/ivr/:id` | Actualizar |
| DELETE | `/api/ivr/:id` | Eliminar |
| POST | `/api/ivr/:id/nodes` | Agregar opción por dígito |

#### CDR

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/cdr` | Registros con filtros: src, dst, disposition, direction, from, to |
| GET | `/api/cdr/stats` | Stats 30 días + hourly/daily charts |
| GET | `/api/cdr/export?format=csv` | Export CSV |
| GET | `/api/cdr/export?format=xlsx` | Export Excel |

#### Grabaciones

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/recordings` | Lista con paginación |
| GET | `/api/recordings/:id/stream` | Streaming HTTP Range (para reproductores) |
| GET | `/api/recordings/:id/download` | Descarga completa |
| DELETE | `/api/recordings/:id` | Eliminar registro + archivo |

#### Dashboard

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/dashboard` | KPIs + presencia + charts semanales |
| GET | `/api/dashboard/live` | Canales activos (desde AMI) |
| GET | `/api/dashboard/ws-stats` | Conexiones WebSocket activas |

### Códigos de respuesta

| Código | Significado |
|---|---|
| 200 | OK |
| 403 | No autenticado / sin permisos / cross-tenant |
| 404 | Recurso no encontrado |
| 409 | Conflicto (duplicado) |
| 422 | Error de validación |
| 500 | Error interno del servidor |

### Paginación

Todas las rutas de lista devuelven:
```json
{
  "success": true,
  "data": [...],
  "pagination": {
    "total": 150,
    "page": 2,
    "limit": 20,
    "pages": 8
  }
}
```

---

## 15. WebSocket — Eventos en tiempo real

### Conexión

```javascript
const ws = new WebSocket(`wss://host/ws?token=${jwtToken}`)
```

El token JWT se valida al conectar. Conexión rechazada si es inválido.

### Eventos del servidor → cliente

| Evento | Payload | Descripción |
|---|---|---|
| `connected` | `{ userId, tenantSlug }` | Confirmación de conexión |
| `pong` | `{ ts }` | Respuesta a ping |
| `call.new` | `{ channel, callerIdNum, exten, uniqueId }` | Canal nuevo |
| `call.hangup` | `{ channel, uniqueId }` | Llamada colgada |
| `call.bridge` | `{ channel1, channel2 }` | Dos canales conectados |
| `presence.update` | `{ tenantSlug, extension, status }` | Estado de extensión |
| `queue.agent_called` | `{ queue, agent, channel }` | Agente llamado |
| `queue.agent_connect` | `{ queue, agent, holdTime }` | Agente contestó |
| `queue.agent_complete` | `{ queue, agent, talkTime }` | Llamada completada |
| `queue.member_status` | `{ queue, member, status, paused }` | Estado de miembro |
| `voicemail.waiting` | `{ mailbox, newMessages }` | Mensajes de voz nuevos |

### Alcance del broadcast

- **Superadmin**: recibe todos los eventos de todos los tenants
- **Admin/User**: solo recibe eventos de su propio tenant

### Ejemplo de cliente JavaScript

```javascript
const ws = new WebSocket(`wss://host/ws?token=${token}`)

ws.onmessage = ({ data }) => {
  const { event, data: payload } = JSON.parse(data)

  switch(event) {
    case 'presence.update':
      updateExtensionStatus(payload.extension, payload.status)
      break
    case 'call.new':
      showIncomingCallNotification(payload)
      break
  }
}

// Keep-alive
setInterval(() => ws.send(JSON.stringify({ type: 'ping' })), 30000)
```

---

## 16. Despliegue en producción

### Con Docker Compose (recomendado)

```bash
# 1. Clonar y configurar
git clone https://github.com/sinapticaamerica/BPX-Multitennat.git
cd BPX-Multitennat
cp .env.example .env
# Editar .env con valores reales

# 2. Levantar
docker-compose up -d

# 3. Verificar
docker-compose ps
curl http://localhost:3000/api/health
```

### Con dominio y HTTPS (nginx externo)

```nginx
# /etc/nginx/sites-available/pbx
server {
    listen 443 ssl;
    server_name pbx.tudominio.com;

    ssl_certificate     /etc/letsencrypt/live/pbx.tudominio.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/pbx.tudominio.com/privkey.pem;

    # Frontend
    location / {
        proxy_pass http://localhost:80;
    }

    # API
    location /api/ {
        proxy_pass http://localhost:3000/api/;
    }

    # WebSocket app
    location /ws {
        proxy_pass http://localhost:3000/ws;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    # WebSocket SIP (Asterisk)
    location /ws-sip {
        proxy_pass http://localhost:8088/ws;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
    }
}
```

### Actualizar a nueva versión

```bash
git pull origin master
docker-compose up -d --build backend frontend
docker-compose ps
```

### Backup de la base de datos

```bash
# Backup
docker exec pbx_postgres pg_dump -U pbxuser pbxdb > backup_$(date +%Y%m%d).sql

# Restore
docker exec -i pbx_postgres psql -U pbxuser pbxdb < backup_20260408.sql
```

---

## 17. Guía de desarrollo

### Requisitos

```bash
node --version  # >= 20
npm --version   # >= 10
docker --version
```

### Levantar solo infraestructura (BD + Redis)

```bash
docker-compose up -d postgres redis
```

### Backend en modo desarrollo

```bash
cd backend
npm install
npm run dev   # nodemon con hot reload
# → http://localhost:3000
```

### Frontend en modo desarrollo

```bash
cd frontend
npm install
npm run dev
# → http://localhost:5173
# Proxy automático a :3000 y Asterisk :8088
```

### Agregar una nueva ruta al backend

```javascript
// backend/src/routes/nueva-ruta.js
'use strict'
const express = require('express')
const { requireAuth } = require('../middleware/auth')
const { tenantScope } = require('../middleware/tenant-scope')
const R = require('../utils/response')

const router = express.Router()
router.use(requireAuth, tenantScope)  // Siempre incluir estos dos

router.get('/', async (req, res) => {
  // req.tenantId está disponible gracias a tenantScope
  R.ok(res, { tenantId: req.tenantId })
})

module.exports = router

// En app.js:
app.use('/api/nueva-ruta', require('./routes/nueva-ruta'))
```

### Agregar una nueva página al frontend

```typescript
// frontend/src/pages/NuevaPagina.tsx
import { useQuery } from 'react-query'
import api from '@/lib/api'

export default function NuevaPagina() {
  const { data } = useQuery('nueva-key', () =>
    api.get('/nueva-ruta').then(r => r.data.data)
  )
  return <div>{JSON.stringify(data)}</div>
}

// En App.tsx agregar:
<Route path="nueva-ruta" element={<NuevaPagina />} />

// En Sidebar.tsx agregar al array navItems:
{ to: '/nueva-ruta', label: 'Nueva', icon: SomeIcon }
```

### Variables de entorno en el frontend

```bash
# frontend/.env.local (no va al repo)
VITE_SIP_REALM=pbx.local
VITE_API_URL=https://pbx.tudominio.com
```

Acceso en código: `import.meta.env.VITE_SIP_REALM`

### Convenciones de código

- **Backend**: CommonJS (`require`), async/await, sin ORM
- **Frontend**: ESModules, TypeScript estricto, componentes funcionales
- **Nombres de endpoints Asterisk**: siempre `{tenant_slug}_{numero}`
- **Contextos AEL**: siempre `tenant_{tenant_slug}`
- **Queries con tenant**: siempre usar `tenantFilter(req)` para el WHERE

---

## 18. Solución de problemas

### El softphone dice "Error" al registrar

```bash
# 1. Verificar que el endpoint existe en PostgreSQL
docker exec -it pbx_postgres psql -U pbxuser -d pbxdb -c \
  "SELECT id, auth, context FROM ps_endpoints WHERE id LIKE '%_101';"

# 2. Verificar que Asterisk lo cargó
docker exec -it pbx_asterisk asterisk -r -x "pjsip show endpoint empresa_a_101"

# 3. Verificar logs de Asterisk
docker logs pbx_asterisk 2>&1 | grep -i "empresa_a_101"

# 4. Verificar conectividad WebSocket
# En el navegador: DevTools → Network → WS → ver handshake en /ws-sip
```

### Llamadas no llegan al destino correcto

```bash
# Verificar que Kamailio está reescribiendo correctamente
docker logs pbx_kamailio 2>&1 | grep "REWRITE"

# Verificar el header X-Tenant-ID en Asterisk
docker exec -it pbx_asterisk asterisk -r -x "pjsip set logger on"
# Hacer una llamada y ver los headers SIP en los logs
```

### Error "Tenant inactivo o no encontrado" en el API

```bash
# El tenant existe pero está inactivo
docker exec -it pbx_postgres psql -U pbxuser -d pbxdb -c \
  "SELECT id, name, slug, active FROM tenants;"

# Activar:
docker exec -it pbx_postgres psql -U pbxuser -d pbxdb -c \
  "UPDATE tenants SET active = true WHERE slug = 'empresa_a';"
```

### Base de datos no inicia

```bash
docker logs pbx_postgres

# Problema común: permisos en el volumen
docker-compose down -v   # ⚠️ Elimina datos
docker-compose up -d postgres
```

### El frontend no puede conectar con la API

```bash
# Verificar que el backend está corriendo
curl http://localhost:3000/api/health

# Verificar CORS
# En backend/.env: CORS_ORIGIN=http://localhost:5173

# Ver logs del backend
docker logs pbx_backend -f
```

### Puerto SIP ocupado

```bash
# Verificar qué proceso usa el puerto 5060
ss -tlnup | grep 5060
lsof -i :5060

# Si hay otro servicio SIP corriendo (ej. un softphone en el servidor):
systemctl stop freepbx  # o el servicio en cuestión
```

### Reset completo (⚠️ borra todos los datos)

```bash
docker-compose down -v
docker-compose up -d
```

---

## Licencia

MIT © 2026 Sinaptica — sinapticaamerica

---

*Manual generado para BPX-Multitennat v1.0 · Última actualización: Abril 2026*
