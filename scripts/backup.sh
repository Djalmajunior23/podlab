#!/usr/bin/env bash
set -euo pipefail
umask 077

if [ "$#" -ne 1 ]; then
  echo "Uso: bash scripts/backup.sh DIRETORIO_DE_BACKUPS" >&2
  exit 2
fi
mkdir -p -- "$1"
destination=$(cd -- "$1" && pwd -P)
cd -- "$(dirname -- "$0")/.."

# Evita que duas execuções concorrentes interrompam ou reiniciem o serviço.
exec 9>"$destination/.podlab-backup.lock"
flock -n 9
archive=$(mktemp "$destination/.podlab.XXXXXXXX")
restart=false
cleanup() {
  status=$?
  trap - EXIT
  rm -f -- "$archive"
  if "$restart"; then docker compose start podlab || status=1; fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ -n "$(docker compose ps --status running -q podlab)" ]; then
  restart=true
  docker compose stop podlab
fi
docker compose run --rm --no-deps -T podlab tar -C /app/data -czf - . > "$archive"
if "$restart"; then
  docker compose start podlab
  restart=false
fi

# Extrai a cópia em um espaço temporário e verifica o banco e os arquivos antes de publicar o backup.
docker compose run --rm --no-deps -T podlab sh -ec '
  folder=$(mktemp -d)
  trap "rm -rf \"$folder\"" EXIT
  tar -xzf - -C "$folder"
  node backend/verify-backup.mjs "$folder"
' < "$archive"
result="$destination/podlab-$(date -u +%Y%m%dT%H%M%SZ)-${archive##*.}.tar.gz"
mv -- "$archive" "$result"
printf '%s\n' "$result"
