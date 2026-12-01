#!/usr/bin/env bash
# Backup do PostgreSQL (com PostGIS) para S3/MinIO, com retenção.
# Uso: DATABASE_URL=... S3_BUCKET_BACKUP=mobloc-backups AWS_ENDPOINT_URL=https://s3... ./scripts/backup-postgres.sh
# Agende diariamente (cron do servidor, Kubernetes CronJob ou agendador do provedor).
set -euo pipefail

: "${DATABASE_URL:?defina DATABASE_URL}"
: "${S3_BUCKET_BACKUP:?defina S3_BUCKET_BACKUP}"
RETENCAO_DIAS="${RETENCAO_DIAS:-30}"
ARQ="mobloc-$(date -u +%Y%m%dT%H%M%SZ).dump"
URL_LIMPA="${DATABASE_URL%%\?*}"

echo "→ pg_dump (formato custom, comprimido)"
pg_dump --format=custom --no-owner --no-acl --compress=9 --file="/tmp/$ARQ" "$URL_LIMPA"

echo "→ enviando para s3://$S3_BUCKET_BACKUP/postgres/$ARQ"
aws s3 cp "/tmp/$ARQ" "s3://$S3_BUCKET_BACKUP/postgres/$ARQ" ${AWS_ENDPOINT_URL:+--endpoint-url "$AWS_ENDPOINT_URL"} --sse AES256
rm -f "/tmp/$ARQ"

echo "→ removendo backups com mais de $RETENCAO_DIAS dias"
LIMITE=$(date -u -d "-$RETENCAO_DIAS days" +%Y%m%d)
aws s3 ls "s3://$S3_BUCKET_BACKUP/postgres/" ${AWS_ENDPOINT_URL:+--endpoint-url "$AWS_ENDPOINT_URL"} | awk '{print $4}' | while read -r f; do
  d=$(echo "$f" | sed -E 's/mobloc-([0-9]{8}).*/\1/')
  if [[ "$d" =~ ^[0-9]{8}$ && "$d" < "$LIMITE" ]]; then
    aws s3 rm "s3://$S3_BUCKET_BACKUP/postgres/$f" ${AWS_ENDPOINT_URL:+--endpoint-url "$AWS_ENDPOINT_URL"}
  fi
done
echo "✓ backup concluído: $ARQ"
# Restauração: pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" mobloc-AAAAMMDD...dump
