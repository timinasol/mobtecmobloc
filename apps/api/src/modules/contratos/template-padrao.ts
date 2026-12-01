/**
 * Template padrão de contrato (usado quando o tenant ainda não cadastrou o seu).
 * ⚠️ Texto-modelo: revise com o jurídico da Mobloc antes de usar em produção.
 */
export const TEMPLATE_CONTRATO_PADRAO = `CONTRATO DE LOCAÇÃO DE MOTOCICLETA ELÉTRICA

LOCADORA: {{empresa.nome}}, inscrita no CNPJ sob o nº {{empresa.cnpj}}.
LOCATÁRIO(A): {{cliente.nome}}, CPF {{cliente.cpf}}, residente em {{cliente.endereco}}.

1. OBJETO
1.1. Locação da motocicleta elétrica, sem emplacamento, identificada pelo CHASSI (VIN) {{moto.chassi}}, número do motor {{moto.numeroMotor}}, marca {{moto.marca}}, modelo {{moto.modelo}}, cor {{moto.cor}}, ano {{moto.ano}}.
1.2. O veículo é monitorado por rastreador próprio da LOCADORA, o que o(a) LOCATÁRIO(A) declara conhecer e autorizar.

2. PRAZO E PLANO
2.1. Plano {{plano.nome}}, com duração de {{plano.duracaoDias}} dia(s), de {{locacao.dataInicio}} a {{locacao.dataFim}}.
2.2. A renovação depende de pagamento antecipado e assinatura de aditivo.

3. VALORES
3.1. Valor da locação: {{locacao.valor}}. Caução: {{locacao.caucao}}, devolvida ao término, descontadas avarias, multas e débitos.
3.2. O atraso no pagamento sujeita o(a) LOCATÁRIO(A) à suspensão do uso, inclusive por BLOQUEIO REMOTO do veículo após o período de tolerância, realizado somente com o veículo parado, por segurança.

4. OBRIGAÇÕES DO(A) LOCATÁRIO(A)
4.1. Utilizar o veículo dentro da área de circulação permitida (cercas virtuais) informada pela LOCADORA.
4.2. Zelar pelo veículo, bateria, carregador, chave e acessórios, devolvendo-os nas condições da vistoria de entrega.
4.3. Comunicar imediatamente pelo aplicativo qualquer pane, acidente, roubo ou furto.

5. VISTORIAS
5.1. Entrega e devolução são precedidas de vistoria vinculada ao chassi, com fotos e checklist, que integram este contrato.

6. DADOS PESSOAIS (LGPD)
6.1. Os dados pessoais e de localização do veículo são tratados para execução deste contrato, segurança do patrimônio e cumprimento de obrigações legais.

7. FORO
7.1. Fica eleito o foro da comarca de Uberlândia/MG.

Documento gerado eletronicamente em {{data.hoje}}. Assinatura eletrônica com evidências (hash SHA-256, IP, data/hora, dispositivo e geolocalização).`;

export const TEMPLATE_ADITIVO_PADRAO = `ADITIVO DE RENOVAÇÃO DE LOCAÇÃO

LOCADORA: {{empresa.nome}} (CNPJ {{empresa.cnpj}}).
LOCATÁRIO(A): {{cliente.nome}}, CPF {{cliente.cpf}}.

As partes renovam a locação da motocicleta elétrica de CHASSI {{moto.chassi}} ({{moto.marca}} {{moto.modelo}}, cor {{moto.cor}}), no plano {{plano.nome}}, pelo período de {{locacao.dataInicio}} a {{locacao.dataFim}}, pelo valor de {{locacao.valor}}.

Permanecem válidas todas as demais cláusulas do contrato original, inclusive as de pagamento, bloqueio remoto por inadimplência, cercas virtuais e vistorias.

Documento gerado eletronicamente em {{data.hoje}}.`;
