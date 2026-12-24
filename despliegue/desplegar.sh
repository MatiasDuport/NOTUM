#!/bin/sh
# En el servidor: pone en servicio una versión cuyas imágenes ya están cargadas. Volver atrás es darle la anterior.
set -eu
cd "$(dirname "$0")"
nueva="$1"
dc() { VERSION="$nueva" docker compose ${COMPOSE_EXTRA:--f compose.prod.yaml} "$@"; }
# Antes de tocar las tablas, una copia.
if [ -n "$(dc ps -q copias)" ]; then dc exec -T -u postgres copias copia; fi
dc run --rm -T migrar < /dev/null
dc up -d --wait
# Caddy no nota por sí solo que cambió su archivo.
dc restart caddy
# La versión en servicio queda anotada para los reinicios y las restauraciones.
grep -v '^VERSION=' .env > .env.nuevo || true
echo "VERSION=$nueva" >> .env.nuevo
chmod 600 .env.nuevo
mv .env.nuevo .env
docker image prune -af --filter "until=720h" > /dev/null
echo "En servicio: $nueva"
