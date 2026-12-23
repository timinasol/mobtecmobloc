# Publicação — VPS, site, painel e app

Tudo roda numa VPS com Docker: **Caddy** (HTTPS automático) → **site + painel** (Next.js) e **API** (Fastify) + **worker**,
com **PostGIS** e **Redis**. Arquivos (fotos de vistoria, contratos) ficam no disco da VPS (`STORAGE_PROVIDER=local`).

```
Internet ─▶ Caddy :443 ─┬─ SITE_DOMAIN    → admin:3000 (site institucional)
                        ├─ PAINEL_DOMAIN  → admin:3000/painel (plataforma de gestão)
                        └─ API_DOMAIN     → api:3333 (REST, Socket.IO, webhooks)
                 worker (jobs BullMQ) · postgres (PostGIS) · redis · volume storage
```

## 1. Requisitos
- VPS Ubuntu 22.04/24.04 ou Debian 12, **2 vCPU / 4 GB RAM / 40 GB** (mínimo; o build do Next.js usa memória).
- Domínio com acesso ao DNS. Crie registros **A** apontando para o IP da VPS:
  `SITE_DOMAIN` (ex.: `mobtec.com.br`), `PAINEL_DOMAIN` (ex.: `painelmobloc.mobtec.com.br`), `API_DOMAIN` (ex.: `apimobloc.mobtec.com.br`).
  Crie também `www.SITE_DOMAIN` (ex.: `www.mobtec.com.br`): o Caddy redireciona para o domínio principal.
  Suba o Caddy só depois que todos resolverem: tentativas com DNS inexistente fazem o Let's Encrypt recusar e o Caddy esperar cada vez mais para tentar de novo (`./deploy/mobloc.sh restart caddy` força nova tentativa).
- Portas 80 e 443 livres (sem Apache/Nginx rodando na VPS).

## 2. Instalação (uma vez, como root na VPS)
```bash
git clone https://github.com/timinasol/mobtecmobloc.git /opt/mobloc
cd /opt/mobloc
./deploy/install.sh          # Docker, firewall e .env.prod com segredos gerados
nano .env.prod               # domínios, ACME_EMAIL, TRACCAR_TOKEN
./deploy/mobloc.sh up        # build + migrations + sobe tudo (o 1º build leva alguns minutos)
./deploy/mobloc.sh admin     # cria a empresa e o seu usuário administrador
```
> Repositório privado: use um token do GitHub (fine-grained, só leitura neste repo) no clone, ou uma deploy key SSH.

Conferir:
- `https://API_DOMAIN/health` → `"status":"ok"`
- `https://SITE_DOMAIN` → site; `https://PAINEL_DOMAIN` → login do painel.

## 3. Operação
| Comando | O que faz |
|---|---|
| `./deploy/mobloc.sh update` | `git pull` + rebuild + migrations + reinício |
| `./deploy/mobloc.sh status` | estado dos serviços |
| `./deploy/mobloc.sh logs api` | logs (api, worker, admin, caddy, postgres) |
| `./deploy/mobloc.sh backup` | dump do banco + arquivos em `./backups` (retém 14 dias) |

Backup diário (cron do root): `30 3 * * * cd /opt/mobloc && ./deploy/mobloc.sh backup >> /var/log/mobloc-backup.log 2>&1`.
Copie a pasta `backups/` para fora da VPS (outro servidor/S3) — backup só na própria VPS não protege contra perda do disco.

## 4. Webhook do Traccar
No `traccar.xml` do servidor Traccar (ver `INTEGRACOES.md` §1), use
`https://API_DOMAIN/api/v1/webhooks/tracker?token=<TRACKER_WEBHOOK_SECRET do .env.prod>` e reinicie o Traccar.

## 5. Webapp do locatário (`/app`)
Não há app de loja: o locatário usa o webapp em `https://PAINEL_DOMAIN/app`, que sobe junto com o painel (serviço `admin`).
- **Instalar no celular:** Android/Chrome oferece “Instalar”; no iPhone é Safari → Compartilhar → “Adicionar à Tela de Início”.
- **Notificações do navegador (Web Push):** funcionam sozinhas; as chaves VAPID saem do `JWT_SECRET`. Para fixá-las mesmo trocando o
  `JWT_SECRET`, preencha `WEB_PUSH_PUBLIC_KEY`/`WEB_PUSH_PRIVATE_KEY` no `.env.prod` (`npx web-push generate-vapid-keys`). No iPhone,
  só chegam com o webapp instalado na tela de início (iOS 16.4+); WhatsApp e e-mail continuam como reforço.
- **QR do check-in:** a etiqueta leva `https://PAINEL_DOMAIN/app/checkin/<token>` (precisa de `APP_URL` certo no `.env.prod`); a câmera
  comum do celular abre o link. Etiquetas antigas (`mobloc://`) seguem valendo pelo leitor do webapp.
