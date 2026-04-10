#!/bin/bash
# ============================================================
# configure.sh — Escribe todos los archivos de configuración
# con los valores del .env. Ejecutar después de editar .env.
# Uso: sudo bash scripts/configure.sh
# ============================================================
set -euo pipefail

[[ $EUID -ne 0 ]] && echo "Requiere root: sudo bash scripts/configure.sh" && exit 1
[[ ! -f ".env" ]] && echo "Crea .env primero (copia .env.example)" && exit 1

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

# Cargar variables
set -a; source .env; set +a

# Defaults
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
API_PORT="${API_PORT:-3000}"
SUPERADMIN_EMAIL="${SUPERADMIN_EMAIL:-superadmin@pbx.local}"
SUPERADMIN_PASSWORD="${SUPERADMIN_PASSWORD:-SuperAdmin123!}"
CORS_ORIGIN="${CORS_ORIGIN:-*}"
RECORDINGS_DIR="${RECORDINGS_DIR:-/var/spool/asterisk/monitor}"

echo "[configure] IP pública: ${PUBLIC_IP}"
echo "[configure] Dominio Asterisk: ${ASTERISK_DOMAIN}"
echo "[configure] Dominio Kamailio: ${KAMAILIO_DOMAIN}"

# ── 1. Asterisk: res_pgsql.conf ───────────────────────────────
cat > /etc/asterisk/res_pgsql.conf <<EOF
; res_config_pgsql — generado por configure.sh
[general]
dbhost=127.0.0.1
dbport=5432
dbname=${POSTGRES_DB}
dbuser=${POSTGRES_USER}
dbpass=${POSTGRES_PASSWORD}
dbcharset=utf8
requirements=warn
EOF

# ── 2. Asterisk: ari.conf ─────────────────────────────────────
cat > /etc/asterisk/ari.conf <<EOF
; ARI — generado por configure.sh
[general]
enabled=yes
pretty=no
allowed_origins=*

[${ASTERISK_ARI_USER}]
type=user
read_only=no
password=${ASTERISK_ARI_PASS}
password_format=plain
EOF

# ── 3. Asterisk: manager.conf ────────────────────────────────
cat > /etc/asterisk/manager.conf <<EOF
; AMI — generado por configure.sh
[general]
enabled=yes
port=5038
bindaddr=127.0.0.1
allowmultiplelogin=yes
displayconnects=no
timestampevents=yes

[${ASTERISK_AMI_USER}]
secret=${ASTERISK_AMI_PASS}
deny=0.0.0.0/0.0.0.0
permit=127.0.0.1/255.255.255.255
read=all
write=all
eventfilter=!Event: RTCPSent
eventfilter=!Event: RTCPReceived
EOF

# ── 4. Asterisk: pjsip.conf ──────────────────────────────────
cat > /etc/asterisk/pjsip.conf <<EOF
; pjsip.conf — generado por configure.sh
; Solo transportes; endpoints/auths/aors vienen de PostgreSQL via sorcery

[transport-udp]
type=transport
protocol=udp
bind=0.0.0.0:5060
external_media_address=${PUBLIC_IP}
external_signaling_address=${PUBLIC_IP}
allow_reload=yes

[transport-tcp]
type=transport
protocol=tcp
bind=0.0.0.0:5060

[transport-ws]
type=transport
protocol=ws
bind=0.0.0.0:8088

[transport-wss]
type=transport
protocol=wss
bind=0.0.0.0:8089

[global]
type=global
max_forwards=70
user_agent=SinaptixPBX/1.0
default_realm=${ASTERISK_DOMAIN}
keep_alive_interval=60
EOF

# ── 5. Copiar configs estáticos de Asterisk ───────────────────
for conf in sorcery.conf extconfig.conf http.conf modules.conf \
            queues.conf voicemail.conf logger.conf musiconhold.conf \
            extensions.ael; do
  [[ -f "$PROJECT_DIR/asterisk/conf/$conf" ]] && \
    cp "$PROJECT_DIR/asterisk/conf/$conf" /etc/asterisk/
done

# ── 6. Kamailio: kamailio.cfg ─────────────────────────────────
# Sustituir los defines de Docker por valores nativos
DB_URL="postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:5432/${POSTGRES_DB}"
REDIS_URL="redis://:${REDIS_PASSWORD}@127.0.0.1:6379/0"

sed \
  -e "s|#!define ASTERISK_IP.*|#!define ASTERISK_IP    \"127.0.0.1\"|" \
  -e "s|#!define ASTERISK_PORT.*|#!define ASTERISK_PORT  5060|" \
  -e "s|#!define PBX_DOMAIN.*|#!define PBX_DOMAIN    \"${KAMAILIO_DOMAIN}\"|" \
  -e "s|#!define DB_URL.*|#!define DB_URL \"${DB_URL}\"|" \
  -e "s|#!define REDIS_URL.*|#!define REDIS_URL \"${REDIS_URL}\"|" \
  "$PROJECT_DIR/kamailio/kamailio.cfg" \
  > /etc/kamailio/kamailio.cfg

# ── 7. Backend: .env ─────────────────────────────────────────
cat > "$PROJECT_DIR/backend/.env" <<EOF
NODE_ENV=${NODE_ENV}
PORT=${API_PORT}

# Database
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=${POSTGRES_DB}
DB_USER=${POSTGRES_USER}
DB_PASSWORD=${POSTGRES_PASSWORD}

# Redis
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=${REDIS_PASSWORD}

# JWT
JWT_SECRET=${JWT_SECRET}
JWT_EXPIRES_IN=${JWT_EXPIRES_IN}

# Asterisk AMI
AMI_HOST=127.0.0.1
AMI_PORT=5038
AMI_USER=${ASTERISK_AMI_USER}
AMI_SECRET=${ASTERISK_AMI_PASS}

# Asterisk ARI
ARI_URL=http://127.0.0.1:8088
ARI_USER=${ASTERISK_ARI_USER}
ARI_SECRET=${ASTERISK_ARI_PASS}

# SIP
SIP_REALM=${ASTERISK_DOMAIN}

# Grabaciones
RECORDINGS_DIR=${RECORDINGS_DIR}

# CORS
CORS_ORIGIN=${CORS_ORIGIN}

# Superadmin
SUPERADMIN_EMAIL=${SUPERADMIN_EMAIL}
SUPERADMIN_PASSWORD=${SUPERADMIN_PASSWORD}
EOF

# ── 8. Permisos ───────────────────────────────────────────────
chown -R asterisk:asterisk /etc/asterisk/
chown -R kamailio:kamailio /etc/kamailio/ 2>/dev/null || true
chmod 640 "$PROJECT_DIR/backend/.env"

echo "[configure] Listo. Reinicia los servicios:"
echo "  sudo systemctl restart asterisk kamailio pbx-backend"
