#!/bin/bash
# ============================================================
# Asterisk Entrypoint — espera PostgreSQL y configura env vars
# ============================================================
set -e

POSTGRES_HOST="${POSTGRES_HOST:-postgres}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"

echo "[entrypoint] Esperando PostgreSQL en ${POSTGRES_HOST}:${POSTGRES_PORT}..."
until nc -z "${POSTGRES_HOST}" "${POSTGRES_PORT}"; do
  sleep 2
done
echo "[entrypoint] PostgreSQL disponible."

# Sustituir variables de entorno en archivos de configuración
# Los archivos .conf usan la sintaxis ${VAR_NAME}
for tpl in /etc/asterisk/*.conf; do
  envsubst < "$tpl" > "/tmp/$(basename $tpl)"
  cp "/tmp/$(basename $tpl)" "$tpl"
done

echo "[entrypoint] Configuración aplicada. Iniciando Asterisk..."
exec "$@"
