# Publicação do app Mobloc — Google Play e App Store

O app já está pronto para lojas no código. Esta página lista o que **só você** pode fazer (contas, pagamentos, formulários) e o texto pronto para colar.

## 1. Contas (uma vez)

| Loja | Onde | Custo | Observação |
|---|---|---|---|
| Google Play Console | play.google.com/console | US$ 25 (única) | Conta **Empresa** (CNPJ) evita a exigência de 12 testadores por 14 dias das contas pessoais novas. |
| Apple Developer Program | developer.apple.com/programs | US$ 99/ano | Como empresa exige número **D-U-N-S** (gratuito, demora alguns dias). |
| Expo (EAS) | expo.dev | grátis | Já configurado: projeto da equipe `timinasols-team`. |

## 2. Antes de enviar

- [ ] Preencher razão social, CNPJ e e-mail de privacidade em `apps/admin/src/components/site/dados.ts` (`EMPRESA`) e publicar o site. As páginas já estão no ar após o deploy:
  - Privacidade: https://mobtec.com.br/privacidade
  - Termos: https://mobtec.com.br/termos
  - Exclusão de conta: https://mobtec.com.br/excluir-conta
  - Recomendado: revisão por advogado (texto base, não é parecer jurídico).
- [ ] Ter **pelo menos um plano** cadastrado no painel (o revisor da loja precisa ver conteúdo).
- [ ] Criar no painel um **cliente de demonstração** com KYC aprovado para o revisor (e-mail + senha) — a Apple recusa app com login sem conta de teste.
- [ ] Pagamentos: com `PAYMENT_PROVIDER=mock` nada é cobrado de verdade. Para lançar ao público, configurar o Pagar.me antes.

## 3. Gerar e enviar os builds (no seu PC, em `apps/mobile`)

```bash
npx eas-cli@latest build -p android --profile production
```

```bash
npx eas-cli@latest build -p ios --profile production
```

O build de iOS pede login na conta Apple e cria certificados sozinho (responda **Yes**).

Envio:

```bash
npx eas-cli@latest submit -p android --profile production
```

```bash
npx eas-cli@latest submit -p ios --profile production
```

- **Android:** o primeiro envio do app precisa ser **manual** na Play Console (suba o `.aab` baixado do EAS). Depois disso, crie uma *conta de serviço* do Google Cloud com acesso à Play Console e salve a chave como `apps/mobile/google-play-service-account.json` (já está no `.gitignore`: **nunca** suba esse arquivo).
- **iOS:** crie o app no App Store Connect (bundle `br.com.mobloc.app`) e troque `ascAppId` e `appleTeamId` em `eas.json`.

## 4. Textos da ficha (pt-BR)

**Nome:** Mobloc — Aluguel de motos elétricas
**Subtítulo (iOS, 30):** Moto elétrica para trabalhar
**Descrição curta (Play, 80):** Alugue sua moto elétrica, pague pelo app e faça mais entregas.

**Descrição completa:**

> Alugue sua moto elétrica Mobloc e conquiste sua liberdade para trabalhar.
>
> • Escolha o plano: diário, semanal, quinzenal ou mensal, com preço e caução claros.
> • Cadastro rápido com verificação por selfie.
> • Pague por PIX, boleto ou cartão direto no app.
> • Assine o contrato no celular.
> • Acompanhe sua locação, vencimentos e a bateria da moto.
> • Renove sem sair de casa.
> • Fale com o suporte pelo chat e abra chamados com fotos.
>
> Mobloc: motos elétricas sem placa, econômicas e rastreadas, em Araguari/MG.

**Categoria:** Viagens e local (Play) / Navegação ou Viagem (iOS) — alternativa: Negócios.
**Classificação:** maiores de 18 (o serviço exige maioridade).
**Palavras-chave (iOS, 100):** moto elétrica,aluguel de moto,locação,entregador,delivery,scooter,mobilidade,Araguari

## 5. Formulários de privacidade

### Google Play — Segurança dos dados

| Dado | Coletado | Compartilhado | Finalidade |
|---|---|---|---|
| Nome, e-mail, telefone, endereço | Sim | Sim (pagamento, assinatura) | Funcionalidade do app, gerenciamento da conta |
| CPF / identificadores pessoais | Sim | Sim (pagamento, assinatura) | Funcionalidade, prevenção de fraude |
| Fotos (selfie, vistoria, chamados) | Sim | Não | Prevenção de fraude, funcionalidade |
| Localização aproximada e precisa | Sim | Não | Funcionalidade (suporte, assinatura) |
| Informações financeiras (histórico de pagamento) | Sim | Sim (processador de pagamento) | Funcionalidade |
| IDs do dispositivo (token de push) | Sim | Não | Notificações |

- Dados criptografados em trânsito: **Sim**. O usuário pode pedir exclusão: **Sim** (link: https://mobtec.com.br/excluir-conta).
- **Permissões sensíveis:** localização só em primeiro plano (não declarar segundo plano). O app **não** usa microfone (bloqueado no manifesto).

### Apple — Privacidade do app (rótulos)

Coletado e **vinculado à identidade**, sem rastreamento entre apps: Informações de contato, Identificadores (ID do usuário), Informações financeiras (histórico de pagamento), Localização (precisa), Fotos, Conteúdo do usuário (mensagens de suporte), Diagnóstico: não.
"Rastreamento" (ATT): **Não** — o app não faz publicidade nem compartilha dados com data brokers.

## 6. Notas para o revisor (App Store / Play)

> O Mobloc é o app do locatário de motos elétricas da Mobloc em Araguari/MG. Conta de teste: [e-mail] / [senha] (cadastro já aprovado). A selfie de verificação usa a câmera frontal e detecção de rosto no aparelho. O pagamento está em ambiente de testes. O bloqueio das motos é feito pela empresa, nunca pelo app.

## 7. O que já foi feito no código

- Ícone sem transparência (exigência da Apple); ícone 512×512 e imagem de destaque 1024×500 da Play em `apps/mobile/store/`.
- `usesNonExemptEncryption: false` (dispensa a pergunta de criptografia a cada envio da Apple).
- Microfone removido das permissões Android.
- Exclusão de conta e exportação de dados dentro do app (Perfil), links para privacidade e termos.
- `production` com `autoIncrement` (versionCode/buildNumber automáticos) apontando para `https://apimobloc.mobtec.com.br`.

## 8. Ainda falta (você)

- Capturas de tela: no mínimo 2 (Play) e iPhone 6,9" (1320×2868) para a Apple. Tire no celular com o APK de teste, com dados reais de planos.
- Push em produção: no iOS, o EAS cria a chave APNs no primeiro build; no Android, enviar a chave FCM v1 com `npx eas-cli@latest credentials`.
