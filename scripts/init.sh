#!/bin/bash
# ============================================================
# init.sh — Inicialización del proyecto PBX Multi-Tenant
# Ejecutar una sola vez al instalar por primera vez
# ============================================================
set -e

CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

log()  { echo -e "${CYAN}[PBX]${NC} $1"; }
ok()   { echo -e "${GREEN}[OK]${NC}  $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
err()  { echo -e "${RED}[ERR]${NC}  $1"; exit 1; }

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

log "=== PBX Multi-Tenant — Inicialización ==="
echo ""

# ── Verificar dependencias ────────────────────────────────
log "Verificando dependencias..."
command -v docker      >/dev/null 2>&1 || err "Docker no instalado"
command -v docker-compose >/dev/null 2>&1 || \
  (docker compose version >/dev/null 2>&1 || err "docker compose no disponible")
ok "Docker disponible"

# ── Crear .env si no existe ───────────────────────────────
if [ ! -f ".env" ]; then
    log "Creando .env desde .env.example..."
    cp .env.example .env
    warn "IMPORTANTE: Edita .env con tus contraseñas antes de continuar"
    warn "  → Cambiar POSTGRES_PASSWORD, REDIS_PASSWORD, JWT_SECRET, etc."
    echo ""
    read -p "¿Continuar con los valores por defecto? (solo para desarrollo) [y/N]: " confirm
    if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
        log "Edita .env y vuelve a ejecutar init.sh"
        exit 0
    fi
fi
ok ".env listo"

# ── Crear directorios de datos ────────────────────────────
log "Creando directorios de datos..."
mkdir -p data/postgres
mkdir -p data/redis
mkdir -p data/asterisk/sounds/custom/moh/empresa_a
mkdir -p data/asterisk/sounds/custom/moh/empresa_b
mkdir -p data/asterisk/recordings/empresa_a
mkdir -p data/asterisk/recordings/empresa_b
mkdir -p data/asterisk/voicemail/empresa_a
mkdir -p data/asterisk/voicemail/empresa_b
mkdir -p logs
ok "Directorios creados"

# ── Build de imágenes ─────────────────────────────────────
log "Construyendo imágenes Docker (esto puede tardar ~10 min la primera vez)..."
docker compose build --no-cache asterisk kamailio
ok "Imágenes construidas"

# ── Levantar servicios de infraestructura primero ─────────
log "Iniciando PostgreSQL y Redis..."
docker compose up -d postgres redis
echo ""
log "Esperando que PostgreSQL esté listo..."
until docker compose exec postgres pg_isready -U pbxuser -d pbxdb 2>/dev/null; do
    echo -n "."
    sleep 2
done
echo ""
ok "PostgreSQL listo"

# ── Iniciar Asterisk y Kamailio ───────────────────────────
log "Iniciando Asterisk y Kamailio..."
docker compose up -d asterisk kamailio

log "Esperando que Asterisk cargue (20s)..."
sleep 20

# ── Verificación rápida ───────────────────────────────────
log "Verificando servicios..."
docker compose ps

echo ""
ok "=== Inicialización completada ==="
echo ""
echo -e "${CYAN}Servicios disponibles:${NC}"
echo "  PostgreSQL:   localhost:5432"
echo "  Redis:        localhost:6379"
echo "  Asterisk ARI: http://localhost:8088/ari/asterisk/info"
echo "  Asterisk AMI: localhost:5038"
echo "  Kamailio SIP: localhost:5080"
echo ""
echo -e "${CYAN}Próximos pasos:${NC}"
echo "  1. Ejecutar: bash scripts/verify-multitenancy.sh"
echo "  2. Configurar tu softphone con los datos del script"
echo "  3. Proceder con FASE 2 (Backend API)"
echo ""
