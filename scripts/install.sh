#!/bin/bash
# ============================================================
# PBX Multi-Tenant — Instalación nativa en Ubuntu 22.04 LTS
# Uso: sudo bash scripts/install.sh
# ============================================================
set -euo pipefail

# ── Colores ──────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BLUE='\033[0;34m'; NC='\033[0m'; BOLD='\033[1m'
ok()   { echo -e "${GREEN}[OK]${NC} $*"; }
info() { echo -e "${BLUE}[>>]${NC} $*"; }
warn() { echo -e "${YELLOW}[!!]${NC} $*"; }
die()  { echo -e "${RED}[ERR]${NC} $*"; exit 1; }

# ── Verificaciones previas ───────────────────────────────────
[[ $EUID -ne 0 ]] && die "Ejecutar como root: sudo bash scripts/install.sh"
[[ ! -f ".env" ]] && die "Crea el archivo .env primero (copia .env.example)"

# Detectar directorio raíz del proyecto
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

# Cargar variables del .env
set -a; source .env; set +a

# Valores por defecto
POSTGRES_DB="${POSTGRES_DB:-pbxdb}"
POSTGRES_USER="${POSTGRES_USER:-pbxuser}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-pbxpass_change_me}"
REDIS_PASSWORD="${REDIS_PASSWORD:-redispass_change_me}"
ASTERISK_ARI_USER="${ASTERISK_ARI_USER:-ariuser}"
ASTERISK_ARI_PASS="${ASTERISK_ARI_PASS:-aripass_change_me}"
ASTERISK_AMI_USER="${ASTERISK_AMI_USER:-amiuser}"
ASTERISK_AMI_PASS="${ASTERISK_AMI_PASS:-amipass_change_me}"
ASTERISK_DOMAIN="${ASTERISK_DOMAIN:-pbx.local}"
KAMAILIO_DOMAIN="${KAMAILIO_DOMAIN:-proxy.local}"
JWT_SECRET="${JWT_SECRET:-change_me_in_production_32chars}"
JWT_EXPIRES_IN="${JWT_EXPIRES_IN:-8h}"
PUBLIC_IP="${PUBLIC_IP:-$(hostname -I | awk '{print $1}')}"
NODE_ENV="${NODE_ENV:-production}"

echo ""
echo -e "${BOLD}============================================================${NC}"
echo -e "${BOLD}   PBX Multi-Tenant — Instalador nativo Ubuntu 22.04       ${NC}"
echo -e "${BOLD}============================================================${NC}"
echo -e "  IP pública detectada: ${YELLOW}${PUBLIC_IP}${NC}"
echo -e "  Dominio PBX:          ${YELLOW}${ASTERISK_DOMAIN}${NC}"
echo -e "  Dominio Kamailio:     ${YELLOW}${KAMAILIO_DOMAIN}${NC}"
echo ""

# ============================================================
# PASO 1 — Dependencias del sistema
# ============================================================
info "Paso 1/8 — Actualizando sistema e instalando dependencias base..."

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq \
  curl wget git build-essential autoconf libtool pkg-config \
  libssl-dev libncurses5-dev libjansson-dev libsrtp2-dev \
  libxml2-dev libsqlite3-dev uuid-dev libpq-dev \
  libspeex-dev libspeexdsp-dev \
  libiksemel-dev libedit-dev libical-dev \
  libxslt1-dev liburiparser-dev \
  sngrep tcpdump net-tools netcat-openbsd \
  nginx certbot python3-certbot-nginx \
  gettext-base jq bc \
  python3 python3-pip

ok "Dependencias base instaladas"

# ============================================================
# PASO 2 — PostgreSQL 16
# ============================================================
info "Paso 2/8 — Instalando PostgreSQL 16..."

if ! command -v psql &>/dev/null || [[ $(psql --version | grep -oP '\d+' | head -1) -lt 16 ]]; then
  curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | \
    gpg --dearmor -o /usr/share/keyrings/postgresql.gpg
  echo "deb [signed-by=/usr/share/keyrings/postgresql.gpg] \
    https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
    > /etc/apt/sources.list.d/pgdg.list
  apt-get update -qq
  apt-get install -y -qq postgresql-16 postgresql-client-16
fi

systemctl enable --now postgresql
sleep 2

# Crear base de datos y usuario
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='${POSTGRES_USER}'" \
  | grep -q 1 || sudo -u postgres psql -c \
  "CREATE USER ${POSTGRES_USER} WITH PASSWORD '${POSTGRES_PASSWORD}';"

sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='${POSTGRES_DB}'" \
  | grep -q 1 || sudo -u postgres psql -c \
  "CREATE DATABASE ${POSTGRES_DB} OWNER ${POSTGRES_USER};"

sudo -u postgres psql -c \
  "GRANT ALL PRIVILEGES ON DATABASE ${POSTGRES_DB} TO ${POSTGRES_USER};"

# Ejecutar migraciones
info "  Aplicando migraciones SQL..."
for f in "$PROJECT_DIR/backend/db/migrations/"*.sql; do
  info "  → $(basename $f)"
  PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U "$POSTGRES_USER" \
    -d "$POSTGRES_DB" -f "$f" -q
done

ok "PostgreSQL 16 configurado — BD: ${POSTGRES_DB}"

# ============================================================
# PASO 3 — Redis 7
# ============================================================
info "Paso 3/8 — Instalando Redis 7..."

if ! command -v redis-server &>/dev/null; then
  curl -fsSL https://packages.redis.io/gpg | \
    gpg --dearmor -o /usr/share/keyrings/redis-archive-keyring.gpg
  echo "deb [signed-by=/usr/share/keyrings/redis-archive-keyring.gpg] \
    https://packages.redis.io/deb $(lsb_release -cs) main" \
    > /etc/apt/sources.list.d/redis.list
  apt-get update -qq
  apt-get install -y -qq redis-server
fi

# Configurar Redis con contraseña y límite de memoria
cat > /etc/redis/redis.conf <<EOF
bind 127.0.0.1
port 6379
requirepass ${REDIS_PASSWORD}
maxmemory 256mb
maxmemory-policy allkeys-lru
save 900 1
save 300 10
save 60 10000
loglevel notice
logfile /var/log/redis/redis-server.log
EOF

systemctl enable --now redis-server
sleep 1
redis-cli -a "$REDIS_PASSWORD" ping | grep -q PONG && ok "Redis 7 configurado" || warn "Redis no responde"

# ============================================================
# PASO 4 — Asterisk 20 LTS
# ============================================================
info "Paso 4/8 — Instalando Asterisk 20 LTS (compilación desde fuente)..."
info "  (esto puede tardar 10-15 minutos)"

ASTERISK_VERSION="20-current"
ASTERISK_SRC="/usr/src/asterisk"

if ! command -v asterisk &>/dev/null; then
  # Instalar dependencias de compilación
  apt-get install -y -qq \
    libasound2-dev libgmime-3.0-dev libcorosync-common-dev \
    libcpg-dev libcfg-dev libpopt-dev libgnutls28-dev

  mkdir -p "$ASTERISK_SRC"
  cd "$ASTERISK_SRC"

  info "  Descargando Asterisk 20..."
  wget -q "https://downloads.asterisk.org/pub/telephony/asterisk/asterisk-${ASTERISK_VERSION}.tar.gz" \
    -O asterisk.tar.gz
  tar xzf asterisk.tar.gz --strip-components=1

  info "  Instalando prerequisitos..."
  contrib/scripts/install_prereq install 2>/dev/null | tail -3

  info "  Configurando..."
  ./configure --with-pjproject-bundled --with-jansson-bundled \
    --with-postgres --without-pri --without-dahdi \
    --prefix=/usr --sysconfdir=/etc --localstatedir=/var \
    --with-ssl=ssl --with-srtp 2>&1 | tail -3

  info "  Compilando módulos (make menuselect automático)..."
  make menuselect.makeopts
  menuselect/menuselect \
    --enable res_config_pgsql \
    --enable res_pjsip \
    --enable chan_pjsip \
    --enable app_voicemail \
    --enable app_queue \
    --enable app_record \
    --enable res_ari \
    --enable res_ari_channels \
    --enable res_ari_bridges \
    --enable res_ari_playbacks \
    --enable res_ari_recordings \
    --enable res_ari_sounds \
    --enable res_agi \
    menuselect.makeopts

  info "  Compilando Asterisk (make -j$(nproc))..."
  make -j"$(nproc)" 2>&1 | tail -5

  info "  Instalando..."
  make install 2>&1 | tail -3
  make samples 2>&1 | tail -1
  make config 2>&1 | tail -1
  ldconfig

  cd "$PROJECT_DIR"
fi

# Crear usuario asterisk si no existe
id -u asterisk &>/dev/null || useradd -r -d /var/lib/asterisk -s /sbin/nologin asterisk

# Permisos de directorios
mkdir -p /var/spool/asterisk/{monitor,voicemail,outgoing} \
         /var/lib/asterisk/sounds/custom \
         /var/log/asterisk \
         /var/run/asterisk

chown -R asterisk:asterisk \
  /var/spool/asterisk \
  /var/lib/asterisk \
  /var/log/asterisk \
  /var/run/asterisk \
  /etc/asterisk

ok "Asterisk $(asterisk -V 2>/dev/null | head -1 || echo '20') instalado"

# ============================================================
# PASO 5 — Kamailio 5.7
# ============================================================
info "Paso 5/8 — Instalando Kamailio 5.7..."

if ! command -v kamailio &>/dev/null; then
  curl -fsSL https://deb.kamailio.org/kamailiodebkey.gpg | \
    gpg --dearmor -o /usr/share/keyrings/kamailio.gpg
  echo "deb [signed-by=/usr/share/keyrings/kamailio.gpg] \
    https://deb.kamailio.org/kamailio57 $(lsb_release -cs) main" \
    > /etc/apt/sources.list.d/kamailio.list
  apt-get update -qq
  apt-get install -y -qq \
    kamailio \
    kamailio-postgres-modules \
    kamailio-extra-modules \
    kamailio-tls-modules \
    kamailio-redis-modules
fi

# Crear usuario kamailio si no existe
id -u kamailio &>/dev/null || useradd -r -d /etc/kamailio -s /sbin/nologin kamailio

ok "Kamailio $(kamailio -V 2>/dev/null | grep version | awk '{print $3}' || echo '5.7') instalado"

# ============================================================
# PASO 6 — Node.js 20 + Backend + Frontend
# ============================================================
info "Paso 6/8 — Instalando Node.js 20..."

if ! command -v node &>/dev/null || [[ $(node -e "process.stdout.write(process.version)" | grep -oP '\d+' | head -1) -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash - 2>/dev/null
  apt-get install -y -qq nodejs
fi

ok "Node.js $(node --version) instalado"

info "  Instalando dependencias del backend..."
cd "$PROJECT_DIR/backend"
npm install --production --silent

info "  Construyendo frontend..."
cd "$PROJECT_DIR/frontend"
npm install --silent
npm run build --silent

ok "Backend y frontend listos"
cd "$PROJECT_DIR"

# ============================================================
# PASO 7 — Escribir configuraciones
# ============================================================
info "Paso 7/8 — Aplicando configuraciones..."
bash "$PROJECT_DIR/scripts/configure.sh"
ok "Configuraciones aplicadas"

# ============================================================
# PASO 8 — Systemd services + Nginx
# ============================================================
info "Paso 8/8 — Instalando servicios systemd y Nginx..."

# Copiar unit files
cp "$PROJECT_DIR/systemd/asterisk.service"     /etc/systemd/system/
cp "$PROJECT_DIR/systemd/kamailio.service"     /etc/systemd/system/
cp "$PROJECT_DIR/systemd/pbx-backend.service"  /etc/systemd/system/

# Nginx — frontend + proxy API
cp "$PROJECT_DIR/nginx/pbx.conf" /etc/nginx/sites-available/pbx
ln -sf /etc/nginx/sites-available/pbx /etc/nginx/sites-enabled/pbx
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

systemctl daemon-reload

# Orden de inicio: postgres → redis → asterisk → kamailio → backend
systemctl enable --now postgresql
systemctl enable --now redis-server
sleep 2

systemctl enable asterisk
systemctl restart asterisk
sleep 5

systemctl enable kamailio
systemctl restart kamailio
sleep 3

systemctl enable pbx-backend
systemctl restart pbx-backend

# ── Resumen final ─────────────────────────────────────────────
echo ""
echo -e "${BOLD}${GREEN}============================================================${NC}"
echo -e "${BOLD}${GREEN}   Instalación completada exitosamente                     ${NC}"
echo -e "${BOLD}${GREEN}============================================================${NC}"
echo ""
echo -e "  ${BOLD}Panel web:${NC}      http://${PUBLIC_IP}"
echo -e "  ${BOLD}API backend:${NC}    http://${PUBLIC_IP}/api"
echo -e "  ${BOLD}ARI Asterisk:${NC}   http://127.0.0.1:8088/ari"
echo -e "  ${BOLD}SIP clientes:${NC}   ${PUBLIC_IP}:5080 (UDP/TCP)"
echo ""
echo -e "  ${BOLD}Superadmin:${NC}     ${SUPERADMIN_EMAIL:-superadmin@pbx.local}"
echo -e "  ${BOLD}Contraseña:${NC}     (la del .env)"
echo ""
echo -e "  ${BOLD}Logs:${NC}"
echo -e "    journalctl -u asterisk -f"
echo -e "    journalctl -u kamailio -f"
echo -e "    journalctl -u pbx-backend -f"
echo ""
