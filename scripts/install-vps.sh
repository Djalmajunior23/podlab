#!/usr/bin/env bash
set -euo pipefail

fail() { printf '%s\n' "$1" >&2; exit 1; }

if (( $# != 2 )); then
  fail "Uso: bash scripts/install-vps.sh podcasts.seudominio.com professor@seudominio.com"
fi

domain=${1,,}
admin_email=${2,,}
label='[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'
if (( ${#domain} > 253 )) || [[ ! $domain =~ ^($label\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$ ]]; then
  fail "Informe um domínio público, sem https://, porta ou caminho."
fi
if (( ${#admin_email} > 254 )) || [[ ! $admin_email =~ ^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$ ]]; then
  fail "Informe um e-mail válido para o administrador."
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
privileged=()
if (( EUID != 0 )); then privileged=(sudo); fi

if ! docker compose version >/dev/null 2>&1; then
  # Usa os pacotes assinados da distribuição quando o Docker ainda não existe.
  source /etc/os-release
  [[ ${ID:-} == ubuntu && ( ${VERSION_ID:-} == 24.04 || ${VERSION_ID:-} == 26.04 ) ]] ||
    fail "Instale Docker com Compose v2 nesta distribuição e execute novamente."
  "${privileged[@]}" apt-get update
  "${privileged[@]}" apt-get install -y docker.io docker-compose-v2
  "${privileged[@]}" systemctl enable --now docker
fi

docker_cmd=(docker)
if ! docker info >/dev/null 2>&1; then
  docker_cmd=("${privileged[@]}" docker)
  "${docker_cmd[@]}" info >/dev/null || fail "O Docker está indisponível. Verifique se o serviço está ativo."
fi
compose=("${docker_cmd[@]}" compose -f docker-compose.yml -f deploy/vps.compose.yml)

if ! command -v curl >/dev/null; then
  fail "Instale curl para verificar o site após a inicialização."
fi

if [[ ! -e .env && ! -L .env ]]; then
  password=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
  (
    umask 077
    set -o noclobber
    printf 'ADMIN_EMAIL=%s\nADMIN_PASSWORD=%s\n' "$admin_email" "$password" > .env
  )
  printf 'Credenciais iniciais gravadas em %s/.env (arquivo privado).\n' "$PWD"
else
  printf '%s\n' "Usando o .env existente. A conta e a senha existentes serão preservadas."
fi

config=$(mktemp deploy/.Caddyfile.XXXXXXXX)
trap 'rm -f -- "$config"' EXIT
cat > "$config" <<EOF_CADDY
$domain {
    encode zstd gzip
    reverse_proxy podlab:3000
}
EOF_CADDY

# Preserva um arquivo existente, inclusive em uma nova execução com outro domínio.
if [[ -L deploy/Caddyfile.local ]] ||
  { [[ -e deploy/Caddyfile.local ]] && ! cmp -s "$config" deploy/Caddyfile.local; }; then
  fail "deploy/Caddyfile.local já existe com outra configuração. Revise o arquivo antes de mudar de domínio."
fi
if [[ ! -e deploy/Caddyfile.local ]]; then
  chmod 644 "$config"
  mv -- "$config" deploy/Caddyfile.local
fi

"${compose[@]}" config --quiet
"${compose[@]}" up -d --build --wait --wait-timeout 180

printf 'Verificando https://%s/api/config…\n' "$domain"
if ! curl --fail --silent --show-error --connect-timeout 5 --max-time 10 \
  --retry 5 --retry-delay 3 --retry-all-errors --resolve "$domain:443:127.0.0.1" \
  "https://$domain/api/config" >/dev/null; then
  printf '%s\n' "O PodLab foi iniciado. O HTTPS ainda precisa ser validado." >&2
  printf '%s\n' "Confirme o DNS público e as portas TCP 80 e 443. Consulte os logs do Caddy:" >&2
  printf '%s\n' "docker compose -f docker-compose.yml -f deploy/vps.compose.yml logs --tail=50 caddy" >&2
  exit 1
fi
printf 'PodLab disponível em https://%s\nPainel administrativo: https://%s/admin\n' "$domain" "$domain"
