# Integrações — guia de preenchimento

Todas as integrações externas estão **prontas e testadas com simuladores** (mock). Para ligar as reais,
preencha o `.env` da API (`apps/api/.env`) e confirme os pontos marcados no código com `TODO(...)`.
Nada no código precisa mudar se a sua instância seguir a API pública documentada.

> 🔐 Nunca coloque chaves no código nem no Git. Use o `.env` (dev) e o cofre de segredos do servidor (produção).

## 0. Pelo painel — Configurações → Integrações (ADMIN)

O ADMIN de cada empresa pode cadastrar as credenciais no painel, sem mexer no servidor. Os segredos ficam
cifrados (AES-256-GCM com `DOCUMENT_ENCRYPTION_KEY`) na tabela `integracoes` e nunca voltam para o navegador
(só "salvo, termina em 1234"). Toda alteração vai para a auditoria (`INTEGRACAO_SALVA` / `INTEGRACAO_REMOVIDA`), sem os segredos.

| Integração | No painel | Teste de conexão (só leitura) |
|---|---|---|
| Traccar | ✅ passa a valer para a empresa no lugar do `.env` | `GET /api/devices?uniqueId=` |
| Pagar.me | ✅ idem (cobranças, cartões, webhook com o Basic Auth da empresa, chave pública do webapp) | `GET /charges/{id}` inexistente → 404 = chave aceita |
| Clicksign | ✅ idem (ambiente produção/sandbox, canal do link, prazo) | `GET /envelopes?page[size]=1` com o token |
| WhatsApp / E-mail (SMTP) | ✅ idem para as notificações da empresa | e-mail: login SMTP (`verify`) |
| Omie | 🔑 só credenciais por enquanto | `ListarEmpresas` em `https://app.omie.com.br/api/v1/geral/empresas/` |
| Stone, Banco (boleto/PIX), ERP Genesis | 🔑 só credenciais por enquanto (`TODO(integracao)`) | — |

Sem configuração ativa no painel, vale o `.env` do servidor. Mudanças valem em até 30 s (cache por empresa).
Trocar a `DOCUMENT_ENCRYPTION_KEY` invalida os segredos salvos: será preciso cadastrá-los de novo.

---

## 1. Rastreamento — Traccar

**Arquivos:** `apps/api/src/integrations/tracker/traccar.tracker.service.ts` e `traccar.payload.ts`.

### Nossa instância (confirmado em 01/12/2026)
- Endereço: `https://emui.monitoramentominasol.com.br` — **Traccar 6.3** (`GET /api/server`, rota pública).
- Cadastro público desativado (`registration: false`) → o usuário da integração é criado por um administrador.
- `speedUnit: kmh` é só preferência de exibição da interface; pela API a velocidade continua em **nós** (o parser converte).
- Ainda falta confirmar com usuário autenticado: atributos reais das posições (ignição/bateria), tipos de comando aceitos pelos rastreadores e o formato do encaminhamento.

### Gerar o token no Traccar (no navegador)
1. Entre no Traccar com um usuário **administrador** (ou um usuário dedicado à integração, com acesso a todos os dispositivos).
2. Clique no ícone de usuário (canto superior direito) → **Conta** / **Configurações da conta**.
3. Na seção **Token**, clique em **Gerar** (ícone de atualizar), defina a validade se o campo existir e **salve**.
4. Copie o token e coloque em `TRACCAR_TOKEN` no `.env` da API (nunca no código nem no chat).
   > Dica: crie um usuário `mobloc-api` só para a integração; assim você revoga o token sem afetar ninguém.

### Passo a passo
1. No `.env` da API:
   ```env
   TRACKER_PROVIDER=traccar
   TRACCAR_BASE_URL=https://emui.monitoramentominasol.com.br
   TRACCAR_TOKEN=            # token de usuário do Traccar (Configurações → Usuário → Token)
   # ou, se preferir Basic:
   TRACCAR_USER=
   TRACCAR_PASSWORD=
   TRACKER_WEBHOOK_SECRET=   # gere com: openssl rand -hex 24
   BLOCK_MAX_SPEED_KMH=5
   ```
2. No `traccar.xml` do servidor Traccar (encaminhamento de posições e eventos):
   ```xml
   <entry key='forward.enable'>true</entry>
   <entry key='forward.json'>true</entry>          <!-- Traccar 6.x: forward.type = json -->
   <entry key='forward.type'>json</entry>
   <entry key='forward.url'>https://API_MOBLOC/api/v1/webhooks/tracker?token=SEU_TRACKER_WEBHOOK_SECRET</entry>
   <entry key='event.forward.url'>https://API_MOBLOC/api/v1/webhooks/tracker?token=SEU_TRACKER_WEBHOOK_SECRET</entry>
   ```
   (Se a sua versão permitir headers, prefira `x-tracker-secret` no lugar do `?token=`.)
3. Cadastre as motos no painel com o **IMEI** do rastreador. A API resolve o `deviceId` automaticamente.

### Pontos a confirmar (`TODO(tracker)`)
| Onde | O que confirmar |
|---|---|
| `authHeader()` | ✅ Traccar 6.3 aceita token de usuário via `Authorization: Bearer` (padrão) ou Basic |
| `findDevice()` | `GET /api/devices?uniqueId={imei}` |
| `getVehicleTelemetry()` | `GET /api/positions?deviceId={id}` devolve a última posição |
| `sendBlockCommand()` | `POST /api/commands/send` com `engineStop`/`engineResume` — ou comando `custom` do protocolo do seu rastreador |
| `sendBlockCommand()` | Resposta 202 (comando enfileirado, rastreador offline): tratar como `AGENDADO`? |
| `traccar.payload.ts` (cabeçalho) | Formato do JSON de `forward.json` / `event.forward.url` na sua versão |
| `extrairBateria()` | Atributo da bateria de tração: `batteryLevel` (%), `battery` ou `power` (V). Curvas em `packages/shared/src/telemetria.ts` |

### Teste rápido
```bash
curl -X POST "http://localhost:3333/api/v1/webhooks/tracker?token=SEU_SEGREDO" -H 'content-type: application/json' \
  -d '{"device":{"id":1,"uniqueId":"IMEI","status":"online"},"position":{"deviceId":1,"fixTime":"2026-12-01T12:00:00Z","latitude":-18.92,"longitude":-48.28,"speed":0,"attributes":{"ignition":false,"batteryLevel":80}}}'
```
Depois, no painel → Frota → moto → **Telemetria ao vivo** e **Bloquear** (com a moto parada).

---

## 2. Maquininha no balcão — Cielo Smart (Order Manager)

**Arquivos:** `apps/api/src/integrations/maquininha/cielo.client.ts`, `apps/api/src/modules/maquininha/` (service, rotas, webhook), `packages/shared/src/maquininha.ts`, painel `apps/admin/src/components/maquininha.tsx` (dentro do **Receber**).
Documentação: https://docs.cielo.com.br/cielo-smart (integração remota / Order Manager).

### Como funciona
1. No **Receber** (Financeiro ou locação), em uma forma **Cartão** ou **PIX**, a equipe toca **Cobrar na maquininha** (escolhe a maquininha se houver mais de uma, ou deixa o cliente escolher a forma).
2. A API cria o pedido `POST /orders` já `ENTERED` (com `payment_code`/`installments` e, se escolhido, `terminal_number`). O pedido aparece no app **Pedidos** da maquininha.
3. Na maquininha: **Pedidos → pedido → Pagar valor total**. O painel consulta a cada 3 s; a notificação da Cielo (`POST /api/v1/webhooks/cielo`) e a rotina `maquininha:sincronizar` (1 min) fazem a mesma consulta. A API **nunca confia no corpo da notificação**: sempre lê o pedido com as credenciais (`GET /orders/{id}`).
4. Pago o valor todo na maquininha → **baixa automática** (formas, bandeira, parcelas e NSU vindos da Cielo; libera a moto bloqueada por atraso). Pagamento dividido (ex.: parte em dinheiro) → a parte da maquininha fica preenchida e travada no Receber e a equipe confirma.
5. **Tirar da maquininha** exclui o pedido (`DELETE /orders/{id}`). Pedido parado há mais de 1 hora expira. Pago não se cancela pelo sistema: o estorno é na própria maquininha.

### Passo a passo
1. **Portal de Desenvolvedores Cielo** → *Minhas credenciais*: crie o **Client-ID** e o **Access Token**.
2. **Merchant ID de produção**: peça por e-mail a **integracaosmart@cielo.com.br** com o número do estabelecimento (**EC**, 16 dígitos), a razão social, o e-mail usado no portal e a **URL de notificação**: `https://apimobloc.mobtec.com.br/api/v1/webhooks/cielo` (HTTPS, TLS 1.2 — o painel mostra essa URL no formulário).
3. Número lógico de cada maquininha (ex.: `1234567-8`): na própria maquininha (menu de informações/ajuda) ou com a Cielo. Envio para uma maquininha específica só nos modelos **L400, L300 V4 e N950U** com Order Service ≥ 2.3.1; nos outros, deixe em branco e o pedido vai para todas as da loja.
4. Painel → **Configurações → Integrações → Maquininha Cielo Smart**: Client-ID, Access Token, Merchant ID, ambiente (**Sandbox** para testar), maquininhas (`Balcão=1234567-8; Loja 2=7654321-0`) e quem paga o parcelamento (loja ou administradora). **Testar conexão** → **Ativar** → **Salvar**.
5. No sandbox não existe maquininha física: o Receber mostra **Simular pagamento (teste)**.
6. PIX na maquininha: habilite no site da Cielo (minhaconta2.cielo.com.br → **Meu cadastro → Autorizações → Pix → Iniciar habilitação → Habilitação simplificada**), se ainda não tiver.
7. O **EC da maquininha precisa ser o mesmo do Merchant ID** cadastrado no painel; senão o pedido não aparece no app Pedidos.
8. Modelo **L300 V3 (LIO)**: depois de pagar, a equipe ainda toca **Pago** no próprio app Pedidos da maquininha. Nos demais modelos não há passo extra.

### Testar numa maquininha física (antes da produção)
As credenciais de **Sandbox** não chegam a uma maquininha de verdade. Para testar com o aparelho em mãos:
1. Peça à Cielo (**integracaosmart@cielo.com.br**) as **credenciais de teste** e as informações de ativação (**CNPJ fictício** e **número lógico**).
2. A maquininha de teste mostra *"Cuidado: Modo de desenvolvimento. Transação de pagamento proibida"* (se não mostrar, avise a Cielo). Precisa de **50% de bateria** e internet estável. Transações nesse modo não entram na agenda financeira do EC.
3. Ativação: ligar → **Vamos lá** → Wi-Fi ou chip → **⋮ → Acessar funções técnicas → Prosseguir** → função **69 → Executar função** → **Senha ambiente** (Dev Console Cielo, ícone da chave) → ambiente **Certificação** → **Cancelar** → digitar o **CNPJ fictício** → **Continuar → Sim**.
4. No painel, cadastre as credenciais de teste. A documentação não diz se elas usam o endereço de Sandbox ou de Produção: confirme com a Cielo ao recebê-las (`TODO(cielo)`).
Referência: https://docs.cielo.com.br/cielo-smart/docs/ativando-uma-cielo-smart

### Notificações da Cielo
A Cielo reenvia a cada 15 min por 7 h quando o nosso endereço falha e, se 80% dos pedidos do EC falharem em 24 h, bloqueia as notificações do EC (desbloqueio pelo suporte da Cielo). Por isso `POST /api/v1/webhooks/cielo` sempre responde 200. Mesmo bloqueadas, a rotina `maquininha:sincronizar` e a consulta do painel continuam dando a baixa.

### Pontos a confirmar (`TODO(cielo)`)
| Onde | O que confirmar |
|---|---|
| `lerPedidoCielo()` | Nomes reais de `primary_product_name` (CREDITO/DEBITO/PIX) e `number_of_quotas` nas transações de produção |
| Webhook | A Cielo não documenta assinatura: a URL só dispara a consulta autenticada |
| Credenciais de teste em maquininha física | Qual endereço (Sandbox ou Produção) elas usam |

## 2a. Pagamento no app do cliente — PIX na chave + cartão pela Cielo (Link de Pagamento)

### PIX na chave da empresa
- Painel → **Configurações → Parâmetros → PIX no app do cliente**: chave (padrão `40.131.901/0001-37`), nome do recebedor (até 25 letras; em branco usa a razão social do contrato) e cidade (até 15; em branco usa a cidade do contrato).
- O app gera o **BR Code** (QR Code e copia e cola) com o **valor exato** da fatura e o id da fatura como identificador (`shared/pix.ts`, padrão EMV do Banco Central, CRC16).
- O banco **não avisa** a Mobloc: o cliente toca em **Já paguei** (com comprovante opcional, pasta `comprovantes`) → alerta `PAGAMENTO_INFORMADO` para Financeiro/Admin → **Financeiro → PIX para conferir → Conferir PIX** → a equipe confere no extrato e confirma com um clique (baixa PIX pelo valor exato, auditada, com quem confirmou).
- Para confirmação automática do PIX seria preciso a API PIX do banco (cobrança dinâmica + webhook) — `TODO(pix)` quando a empresa contratar.

### Cartão de crédito e débito — Link de Pagamento Cielo
- Referência: https://docs.cielo.com.br/link/reference/lista-de-recursos (token `POST /api/public/v2/token`, link `POST /api/public/v1/products/`, situação `GET /api/public/v1/products/{id}/payments`, exclusão `DELETE /api/public/v1/products/{id}`).
- Site Cielo → **Configurações → Dados cadastrais → Credenciais**: copie **ClientId** e **ClientSecret** do Link de Pagamento.
- Painel → **Configurações → Integrações → Cielo — Link de Pagamento**: ClientId, ClientSecret, parcelas máximas no crédito e cartões aceitos (crédito e débito, só crédito ou só débito). **Testar conexão** (só gera o token) → **Ativar** → **Salvar**.
- Site Cielo → configurações da loja → **URL de mudança de status**: `https://apimobloc.mobtec.com.br/api/v1/webhooks/cielo-link/<id da empresa>`. A notificação só dispara a consulta autenticada; a rotina `cartoes:sincronizar` (1 min) e o app (a cada 5 s enquanto o cliente paga) fazem a mesma consulta.
- O cliente paga na página segura da Cielo (débito com autenticação do banco); aprovado (`Paid`) → **baixa automática** como cartão. Link vale 2 h; um link por fatura (outro só depois de cancelar o anterior).
- `TODO(cielo)`: confirmar em produção os textos de `payment.status` e o formato da notificação de mudança de status (a API não depende do corpo).

## 2b. Pagamentos online no webapp — Pagar.me (API Core v5)

> No painel o cartão Pagar.me fica escondido enquanto não estiver configurado (o balcão usa a Cielo). O código segue pronto para PIX/cartão online no webapp.

**Arquivos:** `apps/api/src/integrations/payment/pagarme.gateway.ts` (servidor) e `apps/admin/src/lib/cliente/pagarme.ts` (tokenização no navegador do cliente).

### Passo a passo
1. Dashboard Pagar.me → **Configurações → Chaves**: copie a **chave secreta** (`sk_test_...` em sandbox) e a **pública** (`pk_test_...`).
2. No `.env` da API:
   ```env
   PAYMENT_PROVIDER=pagarme
   PAGARME_BASE_URL=https://api.pagar.me/core/v5
   PAGARME_SECRET_KEY=sk_test_...
   PAGARME_PUBLIC_KEY=pk_test_...
   PAGARME_WEBHOOK_USER=mobloc
   PAGARME_WEBHOOK_PASSWORD=   # gere uma senha forte
   ```
3. Dashboard → **Configurações → Webhooks** → novo webhook:
   - URL: `https://API_MOBLOC/api/v1/webhooks/pagamentos`
   - Autenticação: usuário/senha = `PAGARME_WEBHOOK_USER` / `PAGARME_WEBHOOK_PASSWORD`
   - Eventos: `charge.paid`, `charge.payment_failed`, `charge.refunded`, `order.paid`, `order.payment_failed`
4. Se exigido pela sua conta, libere o domínio do painel (onde fica o webapp `/app`) para tokenização com a chave pública.

### O que já funciona
- Cliente criado no gateway na primeira cobrança (`cus_...` salvo no perfil).
- **PIX** (QR + copia-e-cola, expiração configurável), **boleto** (linha digitável/PDF), **cartão** (token gerado no navegador do cliente, nunca passa pela API; cartões salvos `card_...`).
- **Webhook idempotente** (pelo `id` do evento) → pagamento confirmado → locação/reserva atualizadas → **desbloqueio automático** se a moto estava bloqueada por inadimplência.
- Estorno/cancelamento (`DELETE /charges/{id}`), baixa manual, conciliação (`POST /pagamentos/conciliar`), exportação CSV para ERP.

### Pontos a confirmar (`TODO(pagarme)`)
| Onde | O que confirmar |
|---|---|
| `request()` | Suporte a header `Idempotency-Key` (o `code` do pedido = id do pagamento também identifica) |
| `upsertCliente()` | `PUT /customers/{id}` para atualização |
| `criarCobranca()` (boleto) | Tipo do boleto (DM/BDP), multa e juros desejados |
| `salvarCartao()` | `POST /customers/{id}/cards` com `{ token }` |
| `validarWebhook()` | Basic Auth (padrão) ou assinatura, se a sua conta oferecer |
| `apps/admin/src/lib/cliente/pagarme.ts` | `POST /core/v5/tokens?appId={PUBLIC_KEY}` |

### Teste em sandbox
Use os cartões de teste da Pagar.me; para PIX em sandbox, simule o pagamento pelo Dashboard e veja a fatura mudar para **Pago** no painel (Financeiro) e no webapp.

---

## 3. Assinatura eletrônica — Clicksign (API v3, envelopes)

**Arquivos:** `apps/api/src/integrations/signature/clicksign.provider.ts`, `apps/api/src/modules/contratos/service.ts` e `webhook.ts`.

### Como funciona
1. Ao abrir uma locação (ou renovação), a API gera o PDF do contrato/aditivo e cria na Clicksign: **envelope → documento (PDF base64, com `metadata.contratoId`) → signatário (nome, e-mail, CPF, celular, nascimento) → requisitos** (`agree`/`sign` + `provide_evidence` com token por e-mail, WhatsApp ou SMS) → **ativa** (`running`) → **notifica** o cliente.
2. O cliente assina pelo link da Clicksign (o webapp mostra a orientação e o botão **Reenviar link**; o painel também reenvia).
3. O webhook `POST /api/v1/webhooks/assinaturas` (validado por **HMAC-SHA256**) recebe os eventos:
   - `sign` → assinatura registrada · `auto_close`/`close`/`document_closed` → a API **baixa o PDF assinado** (com a trilha de evidências da Clicksign), guarda no storage com SHA-256, marca o contrato **ASSINADO** e avança a locação (contrato → `PENDENTE_VISTORIA`; aditivo → `ATIVA`), notificando o cliente;
   - `refusal`/`cancel`/`deadline` → contrato cancelado (motivo salvo) e equipe avisada para reenviar.
4. Cancelar a locação cancela o envelope na Clicksign.

### Assinatura dentro do app (recomendado)
- Em **Integrações → Clicksign → Como o cliente assina**, escolha **Dentro do app Mobloc**. O signatário é criado com `communicate_events.signature_request = none` e o requisito `provide_evidence` com `auth: embedded_signature`; a Clicksign não manda link.
- No app, a tela do contrato carrega o widget oficial (`https://cdn-public-library.clicksign.com/embedded/embedded.min-2.1.0.js`, `new Clicksign(<signer id>)`, `endpoint` = `https://app.clicksign.com` ou `https://sandbox.clicksign.com`, `origin` = endereço do painel). O cliente lê e assina ali; o webhook de sempre marca o contrato ASSINADO.
- Sem essa opção, segue valendo o link por WhatsApp, e-mail ou SMS.

### Passo a passo (pelo painel — recomendado)
1. Clicksign → **Configurações → API**: gere o **access token** (comece pelo **sandbox**).
2. Clicksign → **Configurações → Webhooks** → novo: URL `https://apimobloc.mobtec.com.br/api/v1/webhooks/assinaturas` (o painel mostra essa URL no formulário), eventos `sign`, `auto_close`, `close`, `document_closed`, `refusal`, `cancel`, `deadline`. Copie o **segredo HMAC**.
3. Painel → **Configurações → Integrações → Clicksign**: token, segredo do webhook, ambiente e o canal do token (e-mail/WhatsApp/SMS). **Testar conexão** → **Ativar** → **Salvar**.
4. Faça uma locação de teste e assine pelo link recebido.

### Passo a passo (pelo `.env`, alternativa)
1. Clicksign → **Configurações → API**: gere o **access token** (comece pelo **sandbox**).
2. No `.env` da API:
   ```env
   SIGNATURE_PROVIDER=clicksign
   CLICKSIGN_BASE_URL=https://sandbox.clicksign.com/api/v3   # produção: https://app.clicksign.com/api/v3
   CLICKSIGN_ACCESS_TOKEN=          # enviado no header Authorization, sem "Bearer"
   CLICKSIGN_WEBHOOK_SECRET=        # segredo HMAC exibido ao criar o webhook
   CLICKSIGN_AUTH=email             # ou whatsapp / sms
   CLICKSIGN_PRAZO_DIAS=7
   ```
3. Clicksign → **Configurações → Webhooks** → novo: URL `https://API_MOBLOC/api/v1/webhooks/assinaturas`, eventos `sign`, `auto_close`, `close`, `document_closed`, `refusal`, `cancel`, `deadline`. Copie o **segredo** para `CLICKSIGN_WEBHOOK_SECRET`.
4. `SIGNATURE_PROVIDER=interno` volta para a assinatura dentro do webapp (útil em desenvolvimento).

### Conferido na documentação da API v3 (dez/2026)
| Onde | Como ficou |
|---|---|
| `enviarEnvelope()` | Envelope com `locale`, `auto_close`, `remind_interval` (1/2/3/7/14), `deadline_at` (RFC 3339) e `block_after_refusal`; documento em `content_base64` (`data:application/pdf;base64,…`) com `metadata` como **objeto** (`{ contratoId }`); signatário com nome de 2+ palavras, CPF formatado e celular com 10–11 dígitos **sem o 55** (sem celular válido o token vai por e-mail); requisitos `agree` (`sign`) e `provide_evidence`; ativa com `PATCH status=running` e notifica com `POST /envelopes/{id}/notifications` |
| `baixarAssinado()` | `GET /envelopes/{id}/documents/{id}` → `data.links.files.signed` (link vale 5 minutos; baixado na hora) |
| `cancelar()` | `PATCH /envelopes/{id}/documents/{id}` com `status=canceled`; envelope ainda em rascunho → `DELETE /envelopes/{id}` |
| `testarConexao()` | `GET /envelopes?page[size]=1` (o botão **Testar conexão** do painel) |
| `validarWebhook()` | `Content-Hmac: sha256=<hex>` (HMAC-SHA256 do corpo cru com o segredo do webhook) |
| `normalizarWebhookClicksign()` | `{ event: { name, data }, document: { key, status, metadata } }`; o contrato é achado por `document.key`, envelope ou `metadata.contratoId` |

IPs de origem do webhook (se houver firewall): produção `34.204.113.69`, sandbox `3.232.199.65`.

### Contrato padrão
O modelo padrão é a minuta "Contrato de Locação EMUI" revisada pelo jurídico (`apps/api/src/modules/contratos/template-padrao.ts`), com o **Anexo I – Ordem de Locação** preenchido pela locação e o PDF timbrado com a marca. Os dados da locadora (razão social, endereço, foro, contato, valor de reposição e limite em caso de roubo) ficam em **Configurações → Contratos → Dados da locadora no contrato**. Empresa que ainda usava o modelo antigo sem alterações passa para o novo automaticamente (nova versão, auditada); modelo editado pela empresa não é trocado.

---

## 4. Notificações

| Canal | Status | Configuração |
|---|---|---|
| Notificação do navegador (Web Push) | ✅ pronto | `NOTIFICATION_PROVIDER=real`. Chaves VAPID derivadas do `JWT_SECRET` (ou `WEB_PUSH_PUBLIC_KEY`/`WEB_PUSH_PRIVATE_KEY`/`WEB_PUSH_SUBJECT`). O locatário liga em Perfil → Notificações; no iPhone só com o webapp na tela de início |
| E-mail | ✅ pronto (nodemailer) | `SMTP_URL` (`smtps://usuario:senha@servidor:465`) + `SMTP_FROM`, ou pelo painel |
| WhatsApp | ✅ Evolution API na VPS | Serviço `whatsapp` do compose (chave `EVOLUTION_API_KEY` gerada pelo `mobloc.sh`). Painel → Integrações → WhatsApp: provedor Evolution, servidor `http://whatsapp:8080`, **Conectar número** (QR Code) e **Enviar teste**. Provedor genérico: endpoint próprio que recebe `{ to, text }` com Bearer |

Sem `real`, as notificações ficam registradas no banco (histórico no webapp) e no log. E-mail e WhatsApp configurados no painel valem para a empresa mesmo com `log`.

**E-mail do domínio:** em Integrações → E-mail (SMTP), use `smtps://usuario%40dominio:senha@smtp.provedor:465` (o `@` do usuário vira `%40`; caracteres especiais da senha também precisam ser codificados) e o remetente `Mobloc <nao-responda@dominio>`. "Testar conexão" faz o login no servidor sem enviar e-mail.

**WhatsApp — mensagens em tempo real:** com o número conectado, a API manda a Evolution avisar cada mensagem (recebida, enviada pelo sistema ou digitada no celular da empresa) e cada queda de conexão para `http://api:3333/api/v1/webhooks/whatsapp/<empresa>` (variável `WHATSAPP_WEBHOOK_BASE_URL`, já no `docker-compose.prod.yml`). A equipe vê e responde em **Atendimento → WhatsApp**. Grupos, status e reações ficam de fora; fotos, áudios e documentos aparecem como rótulo ("📷 Foto: legenda") — o arquivo continua só no celular.

**"O painel diz conectado mas o celular não":** o painel lê a conexão viva da Evolution (`connectionState`) e mostra o número conectado; se ele não aparecer em *Dispositivos conectados* no celular, use **Desconectar número** e conecte de novo pelo QR Code.

**WhatsApp (Evolution):** a Evolution fica só na rede interna do Docker (sem porta pública) e guarda a sessão no banco `evolution` do mesmo Postgres. Use um número dedicado da empresa e evite disparos em massa: é uma conexão não oficial (WhatsApp Web) e números que abusam podem ser bloqueados.

---

## 5. Armazenamento (S3/MinIO)

Na VPS o padrão é `STORAGE_PROVIDER=local` (disco, volume `storage`, links assinados em `/api/v1/arquivos`). Para escalar, `STORAGE_PROVIDER=s3` + `S3_*` (AWS S3, Cloudflare R2, Wasabi etc.). Em dev o padrão é `STORAGE_PROVIDER=memory`: a imagem `minio/minio` deixou de ser baixável no Docker Hub, então o serviço `minio` do `docker compose` ficou opcional (`--profile s3`, com uma imagem a que você tenha acesso).
Gere `DOCUMENT_ENCRYPTION_KEY` com `openssl rand -base64 32` (obrigatório em produção — documentos do KYC são criptografados com AES-256-GCM).

---

## 6. Outros pontos
| Marcador | Onde | O quê |
|---|---|---|
| `TODO(config)` | `apps/api/src/modules/suporte/routes.ts` | WhatsApp/telefone da central (mover para configuração do tenant) |

## 7. Hotel parceiro — Palace Hotel (Bitz Softwares)
- O hotel usa o PMS da **Bitz Softwares** (bitzsoftwares.com.br). Não há API pública documentada; integração direta só com acesso liberado pela Bitz (comercial@bitzsoftwares.com.br · (46) 3025-2515) — `TODO(integracao)` em `modules/convenios/routes.ts`.
- Enquanto isso: **Planos → Convênios** cria o convênio (ex.: Palace Hotel) e gera **códigos de hóspede** imprimíveis (uso único, válidos até o check-out). O hóspede digita o código no app (Perfil ou Motos) e vê os planos exclusivos; a equipe também libera na ficha do cliente.
