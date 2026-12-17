#!/usr/bin/env bash
# Atalhos de operação da produção. Rode da raiz do repositório na VPS.
#   ./deploy/mobloc.sh up            build, migrations e sobe tudo
#   ./deploy/mobloc.sh update        git pull + up
#   ./deploy/mobloc.sh admin         cria a empresa e o administrador (1ª vez)
#   ./deploy/mobloc.sh status|logs [serviço]|restart [serviço]|down
#   ./deploy/mobloc.sh backup        dump do banco + arquivos em ./backups
#   ./deploy/mobloc.sh limpar-testes backup + apaga locações canceladas e dados de teste (pede confirmação)
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.prod ] || { echo "Falta o .env.prod (rode ./deploy/install.sh)"; exit 1; }
dc() { docker compose --env-file .env.prod -f docker-compose.prod.yml "$@"; }

# WhatsApp (Evolution API): gera a chave na 1ª vez e cria o banco `evolution` no mesmo Postgres.
preparar_whatsapp() {
  if ! grep -qE '^EVOLUTION_API_KEY=.+' .env.prod; then
    printf '\nEVOLUTION_API_KEY=%s\n' "$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> .env.prod
    echo "Gerada a EVOLUTION_API_KEY no .env.prod (WhatsApp)."
  fi
  dc up -d postgres
  until dc exec -T postgres pg_isready -U mobloc -d mobloc >/dev/null 2>&1; do sleep 2; done
  dc exec -T postgres psql -U mobloc -d mobloc -tAc "select 1 from pg_database where datname='evolution'" | grep -q 1 \
    || dc exec -T postgres createdb -U mobloc evolution
}

case "${1:-}" in
  up)      dc build && preparar_whatsapp && dc up -d && dc ps ;;
  update)  git pull --ff-only && dc build && preparar_whatsapp && dc up -d && dc ps ;;
  status)  dc ps ;;
  logs)    dc logs -f --tail=200 "${@:2}" ;;
  restart) dc up -d --force-recreate "${@:2}" ;;  # recria: `restart` não relê o .env.prod
  down)    dc down ;;
  admin)
    while :; do
      read -rp "CNPJ da empresa: " CNPJ; CNPJ="${CNPJ//[^0-9]/}"
      [ "${#CNPJ}" -eq 14 ] && break; echo "  CNPJ precisa ter 14 dígitos."
    done
    read -rp "Nome do administrador: " NOME
    read -rp "E-mail do administrador: " EMAIL
    while :; do
      read -rsp "Senha (mín. 12 caracteres): " SENHA; echo
      if [ "${#SENHA}" -lt 12 ]; then echo "  Senha curta: use pelo menos 12 caracteres."; continue; fi
      read -rsp "Repita a senha: " SENHA2; echo
      [ "$SENHA" = "$SENHA2" ] && break; echo "  As senhas não conferem."
    done
    dc run --rm -e BOOTSTRAP_TENANT_CNPJ="$CNPJ" -e BOOTSTRAP_ADMIN_NOME="$NOME" \
      -e BOOTSTRAP_ADMIN_EMAIL="$EMAIL" -e BOOTSTRAP_ADMIN_SENHA="$SENHA" \
      -e BOOTSTRAP_TENANT_SLUG="$(grep -E '^TENANT_SLUG=' .env.prod | cut -d= -f2-)" \
      api node dist/bootstrap.js ;;
  backup)
    mkdir -p backups; ts=$(date +%Y%m%d-%H%M%S)
    dc exec -T postgres pg_dump -U mobloc -d mobloc -Fc > "backups/db-$ts.dump"
    dc run --rm --no-deps -u 0 -v "$PWD/backups:/backups" --entrypoint sh api -c "tar czf /backups/arquivos-$ts.tgz -C /data storage"
    find backups -type f -mtime +14 -delete
    echo "Backup em backups/ (db-$ts.dump, arquivos-$ts.tgz)" ;;
  limpar-testes)
    "$0" backup
    echo; echo "Prévia (nada foi apagado ainda):"
    dc exec -T postgres psql -q -U mobloc -d mobloc -v apagar=0 < scripts/limpar-testes.sql
    echo; read -rp "Digite APAGAR para remover os dados acima (outra coisa cancela): " OK
    [ "$OK" = "APAGAR" ] || { echo "Cancelado. Nada foi apagado."; exit 0; }
    dc exec -T postgres psql -q -U mobloc -d mobloc -v apagar=1 < scripts/limpar-testes.sql >/dev/null
    echo "Limpeza concluída. O backup de antes está em backups/." ;;
  *) sed -n '2,9p' "$0"; exit 1 ;;
esac
