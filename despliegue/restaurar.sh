#!/bin/sh
# Reemplaza la base por una copia ya descifrada, que llega por la entrada: la llave privada no pasa por el servidor.
#   age --decrypt --identity llave.txt copia.dump.age | ssh notum sh /srv/notum/restaurar.sh
set -eu
cd "$(dirname "$0")"
dc() { docker compose ${COMPOSE_EXTRA:--f compose.prod.yaml} "$@"; }
trap 'rm -f copia.dump' EXIT
umask 077
cat > copia.dump
[ "$(head -c 5 copia.dump)" = PGDMP ] || { echo "Lo que llegó no es una copia descifrada." >&2; exit 1; }

dc up -d --wait postgres
dc stop app copias
sql() { dc exec -T postgres psql -v ON_ERROR_STOP=1 -U notum_dueno -d postgres -qc "$1"; }
# Primero se restaura al lado: si la copia está dañada, la base actual sigue intacta.
sql "drop database if exists restaurada"
sql "create database restaurada"
dc exec -T postgres pg_restore --exit-on-error --no-acl -U notum_dueno -d restaurada < copia.dump
sql "drop database if exists anterior"
sql "alter database notum rename to anterior"
sql "alter database restaurada rename to notum"
dc run --rm -T migrar < /dev/null
# Vuelve a borrar lo que se eliminó después de la copia y lo que ya venció, antes de abrir.
dc run --rm -T app node src/api/eliminar.ts < /dev/null
dc up -d --wait
sql "drop database anterior"
echo "Restaurada y en servicio."
