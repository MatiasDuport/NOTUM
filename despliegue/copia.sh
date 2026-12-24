#!/bin/sh
# Copia de la base, cifrada antes de salir del servidor: solo la abre la llave privada, que no está aquí.
set -eu
archivo="/tmp/notum-$(date -u +%Y-%m-%dT%H%M%SZ).dump.age"
trap 'rm -f "$archivo" /tmp/notum.dump' EXIT
pg_dump --format=custom --dbname="$DATABASE_URL_DUENO" --file=/tmp/notum.dump
age --recipient "$COPIAS_LLAVE_PUBLICA" --output "$archivo" /tmp/notum.dump
export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER="${S3_PROVEEDOR:-Cloudflare}" \
  RCLONE_CONFIG_R2_ENDPOINT="$S3_URL" RCLONE_CONFIG_R2_ACCESS_KEY_ID="$S3_CLAVE" \
  RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$S3_SECRETO" RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
rclone copyto "$archivo" "r2:$S3_BUCKET_COPIAS/base/$(basename "$archivo")"
if [ -n "${AVISO_COPIA:-}" ]; then curl -fsS --max-time 10 --retry 3 -o /dev/null "$AVISO_COPIA"; fi
echo "Copia guardada: $(basename "$archivo")"
