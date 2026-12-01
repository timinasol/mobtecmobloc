# apps/mobile — App do Cliente Mobloc (Android/iOS)

React Native + **Expo SDK 54** + Expo Router. Usado **somente pelo locatário**.

## Rodar

```bash
cp .env.example .env          # EXPO_PUBLIC_API_URL = IP da sua máquina no celular físico
pnpm --filter @mobloc/mobile dev   # abre o Expo; leia o QR com o Expo Go ou dev client
```

Login de teste (seed): `cliente@mobloc.com.br` / `mobloc123`.

## Telas

| Tela | O que faz |
|---|---|
| Login / Cadastro / Recuperar | CPF ou e-mail + senha, cadastro em 3 etapas com ViaCEP e aceite LGPD, biometria (Face ID/digital) |
| Documentos (KYC) | Selfie + CNH/RG pela câmera, enviados criptografados; envio para análise |
| Minha moto | Modelo, cor, chassi parcial, **bateria** (amarelo), plano, **barra de vida útil** (verde → amarelo → vermelho), renovar, status (ativa/vencendo/bloqueada), faturas e contrato pendente |
| Motos | Estoque com filtro, detalhe, escolha do plano e **reserva** (confirmada após pagamento) |
| Pagamentos | Faturas abertas/pagas, **PIX (QR + copia-e-cola)** com confirmação em tempo real, **cartão** tokenizado direto na Pagar.me (cartões salvos), **boleto** |
| Renovar | Escolha do plano; gera aditivo + fatura |
| Contrato | Leitura obrigatória até o fim, aceite, **assinatura desenhada** + selfie opcional, geolocalização, PDF |
| Suporte | Chamados (pneu, bateria, pane, acidente, roubo/furto) com fotos e **localização automática**; WhatsApp e ligação |
| Chat | Tempo real com a central (Socket.IO) |
| Vistorias, Notificações, Cartões, Perfil | Fotos/checklist, histórico de push, LGPD (exportar/excluir conta) |

O app **não** expõe bloqueio nem rastreamento em tempo real (apenas status e bateria).

## Publicação nas lojas (EAS)

```bash
npm i -g eas-cli && eas login
eas init                      # preenche extra.eas.projectId (necessário para push)
eas build --profile production --platform all
eas submit --profile production --platform all
```

Pendências marcadas no código: `TODO(push)` (projectId), `TODO(pagarme)` (endpoint de tokenização) e IDs da App Store em `eas.json`.
> Antes de publicar, atualize para o SDK Expo mais recente exigido pelas lojas: `npx expo install expo@latest --fix`.
