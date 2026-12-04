#!/usr/bin/env bash
# Preparação da VPS (Ubuntu 22.04/24.04 ou Debian 12), rodada uma vez como root.
# Instala Docker, libera firewall (22/80/443), cria o .env.prod com segredos fortes.
set -euo pipefail
cd "$(dirname "$0")/.."

# Swap de 4 GB em VPS com menos de 4 GB de RAM (o build do Next.js pode estourar a memória).
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$mem_mb" -lt 3800 ] && ! swapon --show | grep -q .; then
  echo "→ RAM de ${mem_mb} MB: criando swap de 4 GB"
  fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096
  chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "→ Instalando Docker..."
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null

if command -v ufw >/dev/null 2>&1; then
  echo "→ Firewall: liberando SSH, HTTP e HTTPS"
  ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null
  ufw --force enable >/dev/null
fi

if [ ! -f .env.prod ]; then
  cp deploy/env.prod.example .env.prod
  gen() { openssl rand -hex "$1"; }
  sed -i "s#^POSTGRES_PASSWORD=.*#POSTGRES_PASSWORD=$(gen 24)#" .env.prod
  sed -i "s#^JWT_SECRET=.*#JWT_SECRET=$(gen 32)#" .env.prod
  sed -i "s#^TRACKER_WEBHOOK_SECRET=.*#TRACKER_WEBHOOK_SECRET=$(gen 24)#" .env.prod
  sed -i "s#^DOCUMENT_ENCRYPTION_KEY=.*#DOCUMENT_ENCRYPTION_KEY=$(openssl rand -base64 32)#" .env.prod
  sed -i "s#^METRICS_TOKEN=.*#METRICS_TOKEN=$(gen 24)#" .env.prod
  chmod 600 .env.prod
  echo "→ .env.prod criado com segredos novos."
fi

echo
echo "Agora edite o .env.prod (nano .env.prod): domínios, ACME_EMAIL e TRACCAR_TOKEN."
echo "Depois: ./deploy/mobloc.sh up  e  ./deploy/mobloc.sh admin"
