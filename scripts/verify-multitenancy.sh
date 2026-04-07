#!/bin/bash
# ============================================================
# verify-multitenancy.sh
# Verifica que el aislamiento multi-tenant funciona correctamente
#
# PRUEBA CLAVE:
#   empresa_a ext 101 y empresa_b ext 101 son DIFERENTES endpoints
#   Llamarse entre ellos dentro del mismo tenant → funciona
#   Llamarse entre tenants distintos → imposible (contextos separados)
# ============================================================

CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m'

log()   { echo -e "${CYAN}[VERIFY]${NC} $1"; }
pass()  { echo -e "${GREEN}[PASS]${NC}   $1"; }
fail()  { echo -e "${RED}[FAIL]${NC}   $1"; }
info()  { echo -e "${YELLOW}[INFO]${NC}   $1"; }
title() { echo -e "\n${BOLD}${CYAN}═══ $1 ═══${NC}"; }

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ARI_USER="${ASTERISK_ARI_USER:-ariuser}"
ARI_PASS="${ASTERISK_ARI_PASS:-aripass_change_me}"
ARI_BASE="http://localhost:8088/ari"

title "TEST 1: Verificación de base de datos"

log "Consultando extensiones registradas en PostgreSQL..."

RESULT=$(docker compose exec -T postgres psql -U pbxuser -d pbxdb -t -c \
  "SELECT * FROM v_tenant_extensions;" 2>/dev/null)

if [ -n "$RESULT" ]; then
    pass "Vista v_tenant_extensions accesible"
    echo "$RESULT"
else
    fail "No se pudo consultar la BD"
fi

echo ""
log "Verificando aislamiento — mismo número en múltiples tenants:"

ISOLATION=$(docker compose exec -T postgres psql -U pbxuser -d pbxdb -t -c \
  "SELECT \"Número\", \"Num Tenants con este número\", \"Endpoints en Asterisk\"
   FROM v_extension_isolation
   WHERE \"Num Tenants con este número\" > 1;" 2>/dev/null)

if [ -n "$ISOLATION" ]; then
    pass "Números duplicados entre tenants confirmados (esperado):"
    echo "$ISOLATION"
    info "→ CORRECTO: El mismo número existe en múltiples tenants"
    info "→ Están aislados por el nombre del endpoint: empresa_a_101 vs empresa_b_101"
else
    info "No hay números duplicados entre tenants (o los datos de prueba no están cargados)"
fi

title "TEST 2: Verificación de endpoints en Asterisk"

log "Consultando endpoints via ARI..."

ENDPOINTS=$(curl -s -u "${ARI_USER}:${ARI_PASS}" \
  "${ARI_BASE}/endpoints" 2>/dev/null)

if echo "$ENDPOINTS" | grep -q "empresa_a_101"; then
    pass "Endpoint empresa_a_101 registrado en Asterisk"
else
    fail "Endpoint empresa_a_101 NO encontrado en Asterisk"
    info "Verifica que Asterisk cargó correctamente el realtime PJSIP"
fi

if echo "$ENDPOINTS" | grep -q "empresa_b_101"; then
    pass "Endpoint empresa_b_101 registrado en Asterisk"
else
    fail "Endpoint empresa_b_101 NO encontrado en Asterisk"
fi

# Verificar que 101 sin prefijo NO existe (crítico para el aislamiento)
if echo "$ENDPOINTS" | python3 -c "
import sys,json
eps = json.load(sys.stdin)
bare = [e for e in eps if e.get('resource','') == '101']
if bare:
    print('FOUND_BARE')
" 2>/dev/null | grep -q "FOUND_BARE"; then
    fail "CRÍTICO: endpoint '101' sin prefijo de tenant existe — riesgo de colisión"
else
    pass "No existe endpoint '101' sin prefijo — aislamiento correcto"
fi

title "TEST 3: Verificación de contextos en Asterisk"

log "Consultando contextos AEL via CLI de Asterisk..."

CONTEXTS=$(docker compose exec -T asterisk asterisk -rx "dialplan show" 2>/dev/null | grep "^\[ " || true)

for ctx in "tenant_empresa_a" "tenant_empresa_b" "from-kamailio"; do
    if docker compose exec -T asterisk asterisk -rx "dialplan show ${ctx}" 2>/dev/null | grep -q "${ctx}"; then
        pass "Contexto '${ctx}' cargado en Asterisk"
    else
        fail "Contexto '${ctx}' NO encontrado"
        info "Verifica que extensions.ael está correctamente cargado"
    fi
done

title "TEST 4: Verificación de Kamailio"

log "Verificando que Kamailio está activo..."
if docker compose exec -T kamailio kamctl fifo which 2>/dev/null | grep -q "kamailio"; then
    pass "Kamailio activo y respondiendo"
else
    info "Verificando via proceso..."
    if docker compose exec -T kamailio pgrep kamailio > /dev/null 2>&1; then
        pass "Proceso Kamailio activo"
    else
        fail "Kamailio no está activo"
    fi
fi

log "Verificando tabla de dominios SIP en Kamailio..."
DOMAINS=$(docker compose exec -T postgres psql -U pbxuser -d pbxdb -t -c \
  "SELECT domain, tenant_id FROM sip_domains WHERE active=true;" 2>/dev/null)

if [ -n "$DOMAINS" ]; then
    pass "Dominios SIP configurados:"
    echo "$DOMAINS"
else
    fail "No hay dominios SIP configurados"
fi

title "TEST 5: Configuración de softphone para pruebas manuales"

info "Para probar el registro y las llamadas entre tenants,"
info "configura dos softphones SIP con estos datos:"
echo ""
echo -e "${BOLD}SOFTPHONE 1 — empresa_a ext 101:${NC}"
echo "  Servidor SIP:  localhost (o IP del servidor)"
echo "  Puerto:        5080"
echo "  Usuario:       101"
echo "  Dominio:       empresa-a.proxy.local"
echo "  Contraseña:    sip_pass_a101_rL5vB8wE"
echo "  Contexto Ast:  tenant_empresa_a"
echo ""
echo -e "${BOLD}SOFTPHONE 2 — empresa_b ext 101 (MISMO NÚMERO):${NC}"
echo "  Servidor SIP:  localhost"
echo "  Puerto:        5080"
echo "  Usuario:       101"
echo "  Dominio:       empresa-b.proxy.local"
echo "  Contraseña:    sip_pass_b101_cF2xQ9hT"
echo "  Contexto Ast:  tenant_empresa_b"
echo ""
echo -e "${BOLD}VERIFICACIÓN ESPERADA:${NC}"
echo "  ✓ Ambos softphones se registran con usuario '101'"
echo "  ✓ En Asterisk aparecen como: empresa_a_101 y empresa_b_101"
echo "  ✓ empresa_a 101 llama a empresa_a 102 → funciona"
echo "  ✓ empresa_a 101 llama a empresa_b 101 → imposible (contextos diferentes)"
echo ""

title "RESUMEN"

log "Ejecutar logs de Asterisk para ver el registro en tiempo real:"
echo "  docker compose logs -f asterisk"
echo ""
log "Consola interactiva de Asterisk:"
echo "  docker compose exec asterisk asterisk -r"
echo "  asterisk*CLI> pjsip show endpoints"
echo "  asterisk*CLI> pjsip show aors"
echo ""
log "Ver estado de las extensiones:"
echo "  asterisk*CLI> pjsip show endpoint empresa_a_101"
echo "  asterisk*CLI> pjsip show endpoint empresa_b_101"
