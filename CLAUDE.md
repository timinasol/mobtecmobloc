# CLAUDE.md — Mobloc

Guia de referência para quem (humano ou IA) trabalha neste repositório. Leia antes de alterar código.
Integrações externas e o que falta preencher: [`INTEGRACOES.md`](./INTEGRACOES.md).

## 1. Produto

SaaS **multi-tenant** de locação de **motos elétricas sem placa** da Mobloc.

- O veículo é identificado pelo **chassi (VIN, 17 caracteres)**; **número do motor** e **IMEI do rastreador** são identificadores secundários.
- Toda a frota é rastreada por um **Traccar** próprio. Nós **consumimos** o rastreamento (telemetria, comandos de bloqueio, webhooks).
- Partes: **API** (`apps/api`) e **Painel de Gestão + site institucional + webapp do locatário** (`apps/admin`; o locatário usa `/app`, PWA instalável — não há app de loja).

Identidade visual (`packages/ui`): `brand-navy #2A3A59`, `brand-blue #2D65A2` (primária), `brand-yellow #FCCA18` (energia/bateria), `brand-deep #0A2463` (fundos de destaque), `brand-sky #19A7FF`, `brand-green #1BE23B` (selo "100% elétrico"), `bg #F7F7F7` — Manual de Identidade v4. Fonte Poppins.

## 2. Arquitetura do monorepo

```
mobloc/
├─ apps/
│  ├─ api/        Fastify 5 + Prisma 6 + PostgreSQL/PostGIS + BullMQ + Socket.IO
│  └─ admin/      Next.js 15 (App Router) + Tailwind + TanStack Query + Leaflet — painel (/painel), site (/) e webapp do locatário (/app)
├─ packages/
│  ├─ shared/     enums, schemas Zod, regras puras (VIN, máquina de estados, vencimento, trava de bloqueio,
│  │              régua de cobrança, CPF, vistoria, template de contrato)
│  ├─ ui/         tokens de design + logos
│  └─ config/     tsconfig base + ESLint
├─ docker-compose.yml        dev: postgis 16-3.4, redis 7 (minio opcional, --profile s3)
├─ docker-compose.prod.yml   produção: migrate, api, worker, admin, postgres, redis
├─ .github/workflows/ci.yml  lint, typecheck, migrations com PostGIS real, testes, builds
└─ scripts/backup-postgres.sh
```

### Camadas da API (`apps/api/src`)

```
modules/<modulo>/routes.ts      schema Zod (entrada/saída) + Swagger + guard de perfil (requireRole)
                 service.ts     regras de negócio (sem Fastify)
                 repository.ts  Prisma / $queryRaw (PostGIS) — módulos CRUD simples usam o db escopado direto na rota
integrations/                   Ports & Adapters
  tracker/       TrackerService  → TraccarTrackerService | MockTrackerService     (TRACKER_PROVIDER)
  payment/       PaymentGateway  → PagarmeGateway | MockPaymentGateway            (PAYMENT_PROVIDER)
  storage/       StorageService  → S3StorageService | LocalStorage (disco) | Memory (STORAGE_PROVIDER)
  notification/  NotificationService (Web Push do navegador, e-mail, WhatsApp)  (NOTIFICATION_PROVIDER)
  signature/     SignatureProvider → ClicksignProvider | Mock | null (interno)   (SIGNATURE_PROVIDER)
jobs/            TarefasAgendadas (funções idempotentes) + scheduler BullMQ; worker.ts = processo dedicado
plugins/         context, auth (JWT + `requirePermission`), error-handler, swagger, realtime (Socket.IO), metrics (Prometheus)
lib/             erros, prisma (escopo de tenant), events (EventBus), crypto (SHA-256, AES-GCM), paginação
```

Módulos: `auth`, `me` (app), `usuarios`, `clientes` (KYC), `planos`, `motos`, `locacoes`, `pagamentos`, `contratos`,
`reservas`, `vistorias`, `uploads`, `maquininha`, `whatsapp`, `geofences` (+ `MonitorService`), `alertas`, `rastreamento` (+ `BloqueioService`),
`manutencoes`, `sinistros`, `pontos`, `suporte` (chamados + chat), `dashboard`, `relatorios`, `admin` (config, auditoria, tenants), `permissoes`, `integracoes`,
`webhooks` (Traccar), `public` (site), `health`.

Regras: **rotas finas**, **regras nos services**, regras puras reutilizáveis em `packages/shared`.
Serviços emitem eventos no `EventBus` (`moto.telemetria`, `alerta.criado`, `chat.mensagem`, `pagamento.confirmado`...);
o plugin `realtime` repassa ao painel/app e o `metrics` conta.

### Multi-tenant
- Toda tabela de negócio tem `tenantId`; o tenant vem do **JWT**.
- `requestContext(req).db = forTenant(prisma, tenantId)`: extensão do Prisma que **injeta `tenantId` em todo where** e **rejeita create em outro tenant**.
- Exceções com cliente raiz: login/cadastro (tenant pelo `tenantSlug`), webhooks (Traccar pelo IMEI; Pagar.me pelo id da cobrança), jobs (iteram tenants), rota pública.
- Unicidade: chassi e motor por tenant; IMEI global; e-mail/CPF por tenant.

## 3. Regras de negócio

1. **Identidade do veículo** — VIN 17 caracteres sem I/O/Q (também `CHECK` no banco). Só loca com **rastreador vinculado e online** nas últimas `rastreadorOnlineHoras`.
   O cadastro espelha o formulário "Necessário" do Traccar: **Nome\*, Identificador\*** (`imeiRastreador` = `uniqueId` do device: IMEI, serial ou outro ID), **CPF/CNPJ do pagador\*** (só dígitos, com dígito verificador), Nº Nota e **Chassi\***; motor, marca, modelo, cor, ano etc. ficam em "Extra" (opcionais).
2. **Status da moto** — transições só pela tabela `TRANSICOES_MOTO` (`MANUTENCAO → LOCADA` proibido; manutenção concluída volta a `DISPONIVEL`).
3. **Planos** — **convênio** (`Plano.convenioId`, ex.: Palace Hotel): o plano só aparece no app para quem tem `AcessoConvenio` válido (código de hóspede de uso único até o check-out, `POST /me/convenios/codigo`, ou liberação da equipe na ficha do cliente, permissão `clientes.convenio`); `filtroPlanosDoCliente` em `modules/convenios/service.ts`. Caução em lote: `PUT /planos/caucao` (valor + planos que exigem). `visivelCliente=false` = plano só da equipe (balcão, parcerias como hotel): some da Área do cliente, o cliente não reserva nem renova para ele (renovar no mesmo plano pode). Diário, semanal, quinzenal, mensal, personalizado (em dias ou **em horas**: `duracaoHoras` vale mais que `duracaoDias`; use sempre `calcularFimPlano`/`rotuloDuracaoPlano` de shared, nunca `duracaoDias` direto); valor, caução, franquia. Centavos (Int). Alterações auditadas. Contrato: `{{plano.duracao}}` ("4 horas", "7 dias").
4. **Fluxo de locação** — cadastro (pelo app ou pela equipe no painel: `POST /clientes`, permissão `clientes.cadastrar`, consentimento LGPD presencial, cliente cria a senha pelo link de primeiro acesso de 7 dias em `/redefinir-senha`; selfie tirada no balcão — webcam ou arquivo — fica como `conferenciaPresencialSchema`; no cadastro do painel a verificação de identidade é obrigatória e um `DOCUMENTOS_IDENTIDADE` (selfie, CNH, RG frente) aprova o KYC na hora) → **KYC aprovado** (só selfie com **prova de vida** no webapp — MediaPipe Face Landmarker no celular, `lib/cliente/rosto.ts`, versão `web-1`; desafios sorteados piscar/sorrir/virar o rosto, `shared/prova-vida.ts`; criptografada; a equipe aprova no painel; lista restritiva bloqueia) → abertura (transação + lock otimista; moto `RESERVADA`; 1º pagamento = valor + caução; **contrato gerado**) → pagamento → **assinatura no webapp** (`PENDENTE_VISTORIA`) → **vistoria de entrega** (exige pagamento inicial pago; moto `LOCADA`; locação `ATIVA` — ou, com `checkinQrCode` ligado e moto com QR, `AGUARDANDO_CHECKIN` com a moto bloqueada) → **liberação por QR Code** (`modules/checkin`; o QR colado na moto é o link `${APP_URL}/app/checkin/<token>`, etiquetas antigas `mobloc://checkin/<token>` seguem valendo). Quem lê o QR é `liberacaoMoto`: **`EQUIPE` (padrão)** — só usuário com a permissão `vistorias.liberar_moto` (Operação e Vistoriador por padrão) libera, lendo o QR no passo final de `/painel/vistorias/nova` ou pelo botão da locação → `POST /locacoes/:id/liberar-qr` (confere que o QR é desta moto e que **contrato assinado**, pagamento e vistoria estão em dia; o cliente é recusado com `LIBERACAO_PELA_EQUIPE` e o app só mostra que a equipe libera); `CLIENTE` — o próprio cliente lê no webapp, com a distância do celular até a moto (`raioCheckinMetros`). Desbloqueia e só então a locação vira `ATIVA` com o tempo contando da liberação; sem QR, `POST /locacoes/:id/checkin-manual` (`motos.bloquear`); QR gerado/trocado na página da moto) → renovações (aditivo + fatura; início no fim da anterior) → **vistoria de devolução** (avarias, acerto de caução, `ENCERRADA`, moto `DISPONIVEL` ou `MANUTENCAO`). Também: cancelamento (antes de iniciar), troca de moto, **edição** (`PATCH /locacoes/:id`, `locacoes.editar`: datas, valor, caução e observações; valor/caução ajustam a cobrança em aberto, nunca uma já paga ou enviada; vencida com devolução nova no futuro volta a `ATIVA`) e **exclusão** (`DELETE /locacoes/:id`, `locacoes.excluir`, só ADMIN por padrão: soft delete, recusada com a moto na rua ou com renovações, não iniciada é cancelada antes, pagamentos recebidos ficam no financeiro). **Exclusão de cliente** (`DELETE /clientes/:id`, `clientes.excluir`, só ADMIN por padrão): anonimização LGPD (mesma do `DELETE /me`), recusada com locação em andamento, reserva ativa ou cobrança em aberto; o financeiro fica sem os dados pessoais. **Excluir vários de uma vez** (locações, reservas, clientes, vistorias): caixas de seleção na lista (`Tabela` com `selecao`, `ExcluirSelecionados` em `components/excluir-lote.tsx`) → `POST /<modulo>/excluir-lote` `{ ids (até 100), motivo }` → `{ excluidos, recusados: [{ id, code, mensagem }] }` (`lib/lote.ts`: cada item com as regras da exclusão individual; recusados ficam marcados). Reserva (`reservas.excluir`, soft delete): aguardando pagamento é cancelada antes, paga valendo é recusada (`RESERVA_PAGA`). Vistoria (`vistorias.excluir`, soft delete): só de locação encerrada, cancelada ou excluída (`VISTORIA_EM_USO`). Por padrão só o ADMIN exclui. A equipe define nova senha do cliente (`POST /clientes/:id/senha`, `clientes.trocar_senha`); o cliente troca a própria em Perfil → Trocar senha.
5. **Reserva** — pelo app (`peloApp`): prazo único de retirada `reservaAppMinutos` (padrão 30) com contagem regressiva no app, alerta `LOCACAO_APP` no painel, aviso 10 min antes, troca de moto (`POST /me/reservas/:id/trocar-moto`, prazo não muda) e **arrependimento** com devolução de 100% antes da retirada (`POST /me/reservas/:id/cancelar`, `POST /me/locacoes/:id/arrependimento` até a vistoria de entrega; depois só pela central). O cliente vê a moto só como **"Veículo <cor> - Mobloc"** (`rotuloMotoCliente`/`motoParaCliente`: nunca chassi, modelo ou nome interno; o contrato mantém o chassi no Anexo I por exigência legal). Pelo painel: moto `RESERVADA` por 30 min aguardando pagamento; paga → `CONFIRMADA` por `reservaHoras`; expira por job (moto liberada; pagamento vira crédito/estorno, financeiro notificado); conversão em locação reaproveita o pagamento.
6. **⚠️ Bloqueio por inadimplência** (`jobs/tarefas.ts` + `etapaCobranca` em shared)
   - Lembretes (padrão D-2 e D0) → no vencimento `ATRASADO` + notificação (push/WhatsApp/e-mail) → após `toleranciaHoras` **bloqueio automático** (`origem SISTEMA`).
   - **Trava de segurança única** em `BloqueioService`: só bloqueia com ignição desligada ou velocidade < `BLOCK_MAX_SPEED_KMH`; sem telemetria não bloqueia. Em movimento → `AGENDADO` + alerta `BLOQUEIO_PENDENTE`; o job `bloqueios:reprocessar` (2 min) tenta de novo por até 72 h.
   - Pagamento confirmado (webhook Pagar.me, cartão aprovado ou baixa manual) → cancela bloqueios agendados, resolve alertas e **desbloqueia automaticamente** — apenas se o último bloqueio foi do sistema por inadimplência (bloqueio manual não é desfeito).
   - Todo comando gera `ComandoRastreador` e `AuditLog`.
   - **Vencimento**: aviso ao cliente `avisoTerminoMinutos` (padrão 20) antes do fim; vencida e passada a `toleranciaVencimentoMinutos`, bloqueio automático (`bloqueioAoVencer`, mesma trava — nunca em movimento). Renovação paga ou devolução desbloqueia (só bloqueio do sistema por vencimento).
   - **Renovação só vale paga**: aditivo assinado sem pagamento fica `PENDENTE_PAGAMENTO`; vira `ATIVA` quando o pagamento é confirmado.
   - **Devolução inteligente**: `GET /rastreamento/devolucoes` (painel Devoluções) estima distância/ETA até o ponto de retirada e avisa quem não chega a tempo; chegada no raio `raioDevolucaoMetros` gera alerta `DEVOLUCAO_NO_PONTO`.
7. **⚠️ Vistoria por chassi** — `validarVistoria` exige chassi conferido = cadastrado, fotos obrigatórias (frente, traseira, laterais, painel, **chassi gravado**, enviadas por `POST /uploads`), checklist padrão completo, hodômetro, bateria e assinatura do cliente. Devolução compara com a entrega (`compararVistorias`), registra **avarias**, abate da caução e cobra o excedente (pagamento `AVARIA`). No painel, `/painel/vistorias/nova` é um passo a passo para celular (locação → chassi → fotos guiadas → checklist → bateria/km → avarias → assinatura com o dedo).
8. **⚠️ Cercas virtuais** — polígonos PostGIS (`geography(Polygon)` + GIST). A cada posição, `MonitorService` usa `ST_Covers` e o estado anterior (`moto_geofence_estado`) para detectar **ENTRADA/SAÍDA** → `EventoGeofence`, alerta, push ao locatário e, com ação `BLOQUEIO`, **bloqueio progressivo** via `BloqueioService` (respeita a trava; agenda se em movimento).
9. **Bateria e movimento** — bateria < `bateriaMinima` → alerta + push (deduplicado); moto em movimento sem locação ou bloqueada → alerta de violação; rastreador sem comunicação → `RASTREADOR_OFFLINE` (job).
10. **Contrato** — template versionado por tenant (`{{variaveis}}`, `{{?opcional}}`; validado ao publicar), padrão = minuta EMUI revisada com Anexo I (`template-padrao.ts`; dados da locadora em Configurações → Contratos; modelo antigo intocado é atualizado sozinho). Marcação: `# ` título, `## ` cláusula, `| campo | valor |` tabela, `---` nova página, `**negrito**` — o PDF (pdfkit, timbrado com a marca e a assinatura de segurança) e o webapp leem a mesma marcação. SHA-256 no storage. **Anexar contrato** (Configurações → Contratos): Word (.docx), PDF com texto ou .txt → `POST /contratos/templates/importar` (`modules/contratos/importar.ts`: mammoth/unpdf) converte para a marcação e `substituirCamposContrato` (`shared/contrato-importar.ts`, catálogo `VARIAVEIS_CONTRATO` com sinônimos) troca marcadores (`[NOME]`, `{CPF}`, `<<CHASSI>>`), lacunas com rótulo (`CPF nº ____`, `| Chassi |  |`) e razão social/CNPJ da empresa pelas variáveis; o que não reconhece vira `[[CAMPO n: ...]]` e a equipe escolhe a variável ou mantém o texto antes de publicar (não publica sozinho). Assinatura sempre obrigatória antes da vistoria de entrega (também nas reservas do app); o painel imprime o PDF na página da locação. Assinatura por **Clicksign** (`SIGNATURE_PROVIDER=clicksign`, porta `SignatureProvider`): **dentro do app** (`autenticacao: navegador` → `embedded_signature` + widget oficial, `GET /me/contratos/:id/assinatura-embutida`) ou envelope com token por e-mail/WhatsApp/SMS, webhook HMAC → PDF assinado salvo e locação avançada; recusa/expiração cancela e avisa a equipe; cancelar a locação cancela o envelope. Alternativa `interno` (dev): assinatura no webapp com leitura completa, desenho/selfie, IP/dispositivo/geolocalização e PDF final com página de evidências.
11. **Auditoria** — ações sensíveis via `registrarAuditoria()` na mesma transação; consulta em `/admin/auditoria`.
12. **LGPD** — consentimento no cadastro, documentos criptografados (AES-256-GCM) com acesso auditado, `GET /me/lgpd/exportar`, `DELETE /me` (anonimização, mantendo registros financeiros obrigatórios).
13. **Pagamentos** — sem boleto (enum `BOLETO` só legado). No app: **PIX na chave da empresa** (`pixChave`, BR Code com o valor exato, `GET /me/pagamentos/:id/pix`; o cliente avisa "Já paguei" com comprovante → alerta `PAGAMENTO_INFORMADO` → Financeiro "PIX para conferir" confirma com um clique) e **cartão de crédito/débito pelo Link de Pagamento Cielo** (`modules/pagamentos/cartao-online.ts`, integração `cielo_link`, baixa automática por consulta autenticada). Pagar.me (`POST /pagamentos/:id/cobrar`) segue como alternativa quando configurado. Balcão: `POST /pagamentos/:id/baixa-manual` com `partes` (dinheiro com troco, PIX, cartão da maquininha crédito/débito, parcelas, bandeira, NSU — `shared/recebimento.ts`), várias formas = `MULTIPLO`, tabela `pagamento_partes`; soma diferente do devido só com observação. Conferência antes de confirmar no painel (`ReceberDialog`). **Maquininha Cielo Smart** (`modules/maquininha`, Order Manager): o Receber manda a parte cartão/PIX para a maquininha (`POST /maquininha/cobrancas`), o cliente paga no app Pedidos do terminal; webhook `/webhooks/cielo` só dispara a consulta autenticada; pago o valor todo → baixa automática (`tentarBaixaAutomatica`), dividido → a equipe confirma no Receber; pedido parado 1 h expira.
14. **Acesso e log da equipe** — login com `manterConectado` (sessão `JWT_LEMBRAR_EXPIRES_IN`, padrão 30 d; usuário desativado perde a sessão longa em até 1 min). `atividades_usuario` registra login, senha errada, logout (`POST /auth/sair`) e telas abertas (`POST /auth/tela`, enviado pelo layout do painel); `GET /admin/atividades` junta com o `AuditLog` (Configurações → Atividade).
15. **Moto por nome e cor** — equipe e cliente acham a moto pelo `nome` e pela `cor` (ícone na cor: `MotoIcone`/`MotoNome`/`SeletorMoto` no painel, `MotoIcone` também no webapp; `hexDaCor` em shared); chassi é identificação, não o jeito de procurar.
16. **Avisos da equipe com som** — toda movimentação vira `Alerta` por `avisarEquipe` (`modules/alertas/equipe.ts`, com `link` para a tela e `autorId` de quem fez): `CLIENTE_NOVO`, `KYC_PENDENTE`, `RESERVA_NOVA`, `LOCACAO_APP`, `LOCACAO_NOVA`, `CONTRATO_ASSINADO`, `PAGAMENTO_INFORMADO`, `PAGAMENTO_RECEBIDO`, `MOTO_LIBERADA`, além dos da frota. Eventos do `worker` (jobs) chegam ao Socket.IO da API pela ponte Redis `mobloc:eventos` (`lib/events-redis.ts`; a API assina quando `JOBS_IN_PROCESS=false`). No painel, `useAvisosEquipe` + `Sino` (`components/layout/avisos.tsx`): som pelo Web Audio (`lib/som.ts`, liberado no primeiro clique, botão de silenciar), toast com "Abrir", aviso do sistema com a aba em segundo plano, contador no título da aba; quem fez a ação não ouve o próprio aviso. `POST /alertas/vistos` marca como vistos os ids enviados ou, com `todos: true` (botão "Marcar todos como vistos" no sino e em Alertas), todos os abertos; abrir um aviso pelo sino também o marca.
17. **Atendimento** — chamados com SLA por categoria (acidente/roubo = urgente → alerta crítico), chat em tempo real, respostas rápidas.
18. **Permissões por perfil** — catálogo em `shared/permissoes.ts` (padrões = regras originais); a empresa edita a matriz em Configurações → Permissões (`Tenant.permissoes`, auditado, cache de 30 s). Rotas da equipe usam `app.requirePermission('modulo.acao')`; `requireRole` só para o app do cliente e o que não é configurável. ADMIN/SUPER_ADMIN têm tudo e só o ADMIN edita a matriz. Permissão nova: adicione ao catálogo com o padrão certo, use na rota e no painel (`tem(...)`). Catálogo **por tela**: em cada `grupo` (tela do menu) uma permissão `tipo: 'tela'` (abre a tela/menu) e as `tipo: 'acao'` (botões); no painel, marcar ação marca a tela. Permissão nova que sai de outra leva `herda` + entra em `LEGADO`/`_conhecidas` (`gravarMatrizPermissoes`) para ninguém perder acesso em matriz já salva.
19. **Integrações por empresa** — Configurações → Integrações (só ADMIN): catálogo em `shared/integracoes.ts`, segredos cifrados na tabela `integracoes`. `app.integracoes` (`IntegracoesRuntime`) entrega o adaptador da empresa (`tracker(t)`, `pagamento(t)`, `assinatura(t)`, `transports(t)`) com fallback no `.env`; use-o em vez de `app.tracker`/`app.payment`/`app.signature` em código novo. `maquininha(t)` entrega a Cielo Smart (sem fallback no `.env`). Pagar.me fica `oculto` no catálogo até ser configurado. Omie, Stone, banco e Genesis só guardam credenciais (`TODO(integracao)`). WhatsApp pela **Evolution API** (serviço `whatsapp` do compose, só rede interna): o ADMIN conecta o número por QR Code em Integrações → WhatsApp. O estado vem do `connectionState` (conexão viva) — o `connectionStatus` do banco da Evolution fica velho. Mensagens em tempo real: ao conferir/conectar, a API configura o webhook da instância (`WHATSAPP_WEBHOOK_BASE_URL`, no deploy `http://api:3333`, cabeçalho `x-mobloc-whatsapp` assinado com HMAC do `JWT_SECRET`) → `POST /webhooks/whatsapp/:tenantId` → tabela `mensagens_whatsapp` (sem duplicar por `waId`, cliente achado por DDD + 8 dígitos) → evento `whatsapp:mensagem` no Socket.IO; a equipe lê e responde em Atendimento → WhatsApp (`/whatsapp/*`, permissão `suporte.atender`).

O webapp **não** expõe bloqueio nem rastreamento em tempo real (só status e bateria).

### Webapp do locatário (`apps/admin/src/app/app`)
- Rotas: `(publico)` (entrar, cadastro, recuperar) e `(conta)` (minha moto, motos, pagamentos, suporte, perfil, contrato, renovar, check-in, verificação, vistorias, notificações), menu de abas embaixo, largura de celular.
- Sessão própria (`lib/cliente/api.ts`, chave `mobloc.cliente.token`), separada da sessão da equipe; 401 → `/app/entrar?voltar=`. Login de equipe no `/app` é recusado e cliente no `/login` é mandado para `/app/entrar`.
- Recursos do navegador no lugar dos nativos: câmera (`getUserMedia` + `BarcodeDetector`/jsQR para o QR; `<input capture>` para fotos), geolocalização, assinatura em canvas, PIX por `qrcode.react` + área de transferência.
- PWA: `public/app.webmanifest` (escopo `/app`) e `public/sw-app.js` (notificações e clique). Web Push: `GET /me/push/config` (chave VAPID), `POST/DELETE /me/push/inscricoes` (tabela `inscricoes_push`); chaves VAPID derivadas do `JWT_SECRET` (ou `WEB_PUSH_*`). No iPhone, push só com o webapp na tela de início — WhatsApp e e-mail seguem como reforço.
- MediaPipe: o modelo fica em `public/mediapipe/face_landmarker.task`; os `.wasm` são copiados de `node_modules` no `dev`/`build` (`scripts/copiar-mediapipe.mjs`, fora do git).

## 4. Padrões de código
- TypeScript `strict`; **sem `any`**; `import type`. Imports `@/` em API, painel e app.
- **Domínio em português**, técnico em inglês.
- Toda rota com schema Zod de entrada/saída e documentada no Swagger (`/docs`, ~100 rotas).
- Erros: classes de `lib/errors.ts` com `code` estável → `{ error: { code, message, details } }` (400/401/403/404/409/422/502).
- Prisma: `cuid()`, timestamps, soft delete, centavos, UTC, enums MAIÚSCULOS, tabelas snake_case. PostGIS só via `$queryRaw` (repositories de webhooks/geofences e seed).
- Enums do Prisma e de `shared/enums.ts` **idênticos**.
- Integrações externas: **nunca invente endpoints** — marque `TODO(tracker)` / `TODO(pagarme)` / `TODO(notificacao)`.
- Testes (Vitest): `packages/shared/test` (regras), `apps/api/test/unit`, `apps/api/test/integration` (rotas + banco real, mocks de Traccar/Pagar.me/storage/push). Jobs são testados chamando `TarefasAgendadas` direto.

## 5. Como rodar

```bash
cp apps/api/.env.example apps/api/.env
cp apps/admin/.env.example apps/admin/.env.local
docker compose up -d
pnpm i
pnpm db:migrate && pnpm db:seed
pnpm dev            # API :3333 (Swagger /docs) — JOBS_IN_PROCESS=true roda os jobs junto
pnpm dev:admin      # painel + site + webapp (/app) :3000
pnpm test && pnpm lint && pnpm typecheck
```

Seed: `admin@` / `financeiro@` / `operacao@` / `atendimento@` / `vistoriador@` / `super@` / `cliente@mobloc.com.br`, senha `mobloc123`. Empresa (app): `mobloc`.

## 6. Variáveis de ambiente (API)
Ver `apps/api/.env.example` (validadas em `src/config/env.ts`; em produção exige CORS restrito, JWT forte, chave de criptografia e Basic Auth do webhook Pagar.me).
Grupos: servidor, banco/Redis, JWT, rastreamento (`TRACKER_*`, `TRACCAR_*`, `BLOCK_MAX_SPEED_KMH`), pagamentos (`PAYMENT_PROVIDER`, `PAGARME_*`),
armazenamento (`STORAGE_PROVIDER`, `S3_*`, `DOCUMENT_ENCRYPTION_KEY`), notificações (`NOTIFICATION_PROVIDER`, `WEB_PUSH_*` opcional, `SMTP_URL`, `WHATSAPP_*`),
jobs/webapp (`JOBS_IN_PROCESS`, `APP_URL` = endereço do painel, onde fica o `/app`, `METRICS_TOKEN`, `DOCS_ENABLED`).
Por tenant (`/admin/configuracoes`): tolerância, bloqueio automático, lembretes, reserva, bateria mínima, rastreador online, SLA, validade do PIX.

## 7. Jobs (BullMQ — `jobs/scheduler.ts`)
| Tarefa | Frequência | Função |
|---|---|---|
| `cobranca:regua` | 15 min | lembretes, atraso, bloqueio automático |
| `bloqueios:reprocessar` | 2 min | reenvia bloqueios agendados (moto estava andando) |
| `locacoes:vencimentos` | 1 min | `segurancaLocacoes`: aviso `avisoTerminoMinutos` antes do fim, ATIVA → VENCIDA (origem com renovação ativa → ENCERRADA), bloqueio ao vencer (trava de segurança), desbloqueio ao renovar/devolver |
| `reservas:expirar` | 1 min | libera motos de reservas vencidas (pelo app: prazo `reservaAppMinutos`, aviso 10 min antes) |
| `rastreadores:offline` | 10 min | alerta de rastreador sem comunicação |
| `chamados:sla` | 15 min | avisa SLA estourado |
| `maquininha:sincronizar` | 1 min | consulta cobranças da maquininha esperando, refaz baixas automáticas, expira pedidos parados há 1 h |
| `cartoes:sincronizar` | 1 min | confere os links de pagamento Cielo (cartão no app) esperando, dá baixa nos aprovados e expira os vencidos |

## 8. Operação
- Produção: ver [`DEPLOY.md`](./DEPLOY.md) — `docker-compose.prod.yml` (Caddy HTTPS → `admin` + `api`; `migrate` → `api` + `worker`), `deploy/mobloc.sh`. API sem estado; escale horizontalmente (Socket.IO multi-instância exigirá o adapter Redis — ponto de extensão).
- Observabilidade: logs pino com `x-request-id`; `/health` (banco, Redis, storage); `/metrics` Prometheus (Bearer `METRICS_TOKEN`).
- Backup: `scripts/backup-postgres.sh` (pg_dump → S3 com retenção), agendar diariamente.
- CI: `.github/workflows/ci.yml` roda as migrations em **PostGIS real**, testes e builds (API e painel/webapp).

## 9. Commits
Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`), com escopo (`feat(api):`, `feat(admin):`, `feat(shared):`). Pequenos e atômicos.

## 10. Pontos de extensão pendentes
Detalhes e passo a passo em [`INTEGRACOES.md`](./INTEGRACOES.md).
- `TODO(tracker)` — confirmar endpoints/atributos da instância Traccar.
- `TODO(cielo)` — confirmar nomes dos produtos/parcelas nas transações de produção da Cielo Smart.
- `TODO(pagarme)` — confirmar idempotência, atualização de cliente, cartões (parcelas), webhook e tokenização no webapp.
- `TODO(notificacao)` — WhatsApp oficial (Meta Cloud API) se a empresa trocar a Evolution; e-mail e WhatsApp (Evolution) já funcionam pelo painel.
- `TODO(config)` — contatos da central por tenant.
- Melhorias futuras: adapter Redis do Socket.IO para múltiplas instâncias, Sentry/OpenTelemetry, modelo `ModeloMoto` para catálogo e curva de bateria por modelo.

## UI/UX skills

Taste, a11y, bans, voice, and icon library for this project live in `.ux-profile.md`.
Run `setup-ui-ux-skills` again only to change those defaults.
Before UI or microcopy work, read `.ux-profile.md`, then the matching domain skill (page-patterns, viewports, forms, surfaces, loaders, empty-states, copy, motion).
Before creating a new page, read `page-patterns` and name the pattern. Do not write page markup until the pattern is named.
Layouts must pass `viewports` at 375px and 1280px.
Before finishing UI, run `ux-audit`.
