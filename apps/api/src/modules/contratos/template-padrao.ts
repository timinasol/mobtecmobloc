/**
 * Template padrão de contrato (usado quando o tenant ainda não cadastrou o seu).
 * ⚠️ Texto-modelo: revise com o jurídico da Mobloc antes de usar em produção.
 */
/** Modelo anterior (até dez/2026). Empresas que ainda usam este texto sem alteração recebem o modelo novo automaticamente. */
export const TEMPLATE_CONTRATO_PADRAO_ANTERIOR = `CONTRATO DE LOCAÇÃO DE MOTOCICLETA ELÉTRICA

LOCADORA: {{empresa.nome}}, inscrita no CNPJ sob o nº {{empresa.cnpj}}.
LOCATÁRIO(A): {{cliente.nome}}, CPF {{cliente.cpf}}, residente em {{cliente.endereco}}.

1. OBJETO
1.1. Locação da motocicleta elétrica, sem emplacamento, identificada pelo CHASSI (VIN) {{moto.chassi}}, número do motor {{moto.numeroMotor}}, marca {{moto.marca}}, modelo {{moto.modelo}}, cor {{moto.cor}}, ano {{moto.ano}}.
1.2. O veículo é monitorado por rastreador próprio da LOCADORA, o que o(a) LOCATÁRIO(A) declara conhecer e autorizar.

2. PRAZO E PLANO
2.1. Plano {{plano.nome}}, com duração de {{plano.duracao}}, de {{locacao.dataInicio}} a {{locacao.dataFim}}.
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

/**
 * Contrato padrão: minuta "Contrato de Locação EMUI" revisada pelo jurídico (Rogério Abdias, dez/2026).
 * Marcação: "# " título, "## " cláusula, "**negrito**", linhas "| campo | valor |" viram tabela, "---" = nova página.
 * {{?variavel}} = opcional (some se vazia). Dados da locadora vêm de Configurações → Contrato.
 */
export const TEMPLATE_CONTRATO_PADRAO = `# CONTRATO DE LOCAÇÃO DE EQUIPAMENTO DE MOBILIDADE ELÉTRICA

## PREÂMBULO

**I – LOCADORA**

{{empresa.qualificacao}}

**II – LOCATÁRIO(A) – PESSOA FÍSICA**

| Nome | {{cliente.nome}} |
| CPF | {{cliente.cpf}} |
| Data de nascimento | {{cliente.nascimento}} |
| Nacionalidade | Brasileira |
| Endereço | {{cliente.endereco}} |
| Bairro | {{cliente.bairro}} |
| CEP | {{cliente.cep}} |
| Cidade / Estado | {{cliente.cidade}} |
| E-mail | {{cliente.email}} |
| WhatsApp | {{cliente.whatsapp}} |

## CLÁUSULA PRIMEIRA – DO OBJETO

1.1. O presente contrato tem por objeto a locação temporária de 01 (um) **EQUIPAMENTO DE MOBILIDADE URBANA INDIVIDUAL – "EMUI"**, enquadrado como equipamento de mobilidade individual autopropelido nos termos da Resolução CONTRAN nº 996/2023, conforme especificações e declaração do fabricante, com demais detalhes referentes ao equipamento, bem como outros produtos/serviços relacionados a este contrato especificados abaixo.

1.2. **IDENTIFICAÇÃO DO EQUIPAMENTO OBJETO DA LOCAÇÃO**

| Produto | Equipamento de mobilidade urbana individual |
| Marca / Tipo | {{moto.marca}} / Elétrico |
| Modelo / Ano | {{moto.modelo}} / {{moto.ano}} |
| Cor | {{moto.cor}} |
| Chassi | {{moto.chassi}} |

1.3. O equipamento será disponibilizado para utilização individual, observadas suas características técnicas, capacidade de utilização, orientações do fabricante e normas legais aplicáveis.

1.4. Para a condução do equipamento objeto deste contrato, não será exigida Carteira Nacional de Habilitação (CNH) ou Autorização para Conduzir Ciclomotor (ACC), conforme o enquadramento legal aplicável ao modelo disponibilizado, permanecendo o(a) **LOCATÁRIO(A)** obrigado(a) a observar as demais regras de circulação e segurança.

1.5. Para todos os fins deste contrato, inclusive nas hipóteses de perda, furto, roubo ou não devolução, o valor de reposição do equipamento será aquele indicado no Anexo I.

## CLÁUSULA SEGUNDA – DO PRAZO E DA MODALIDADE DE LOCAÇÃO

2.1. A locação será realizada na modalidade expressamente selecionada neste instrumento, podendo corresponder a: a) Por hora; b) Diária; c) Semanal; d) Quinzenal; ou e) Mensal.

2.2. A modalidade, o período contratado, a data e o horário de início e término, bem como o valor correspondente, serão registrados no **Anexo I**, que integra este contrato para todos os efeitos.

2.3. A prorrogação do período contratado dependerá de solicitação do(a) **LOCATÁRIO(A)** e confirmação da **LOCADORA**, mediante registro dos novos valores e prazos.

2.4. A permanência com o equipamento após o encerramento do período contratado, sem autorização da **LOCADORA**, não implicará renovação automática, podendo gerar cobrança pelo período excedente, conforme os valores previamente informados ao(à) **LOCATÁRIO(A)**.

## CLÁUSULA TERCEIRA – DO PREÇO E DAS CONDIÇÕES DE PAGAMENTO

3.1. Pela locação, o(a) **LOCATÁRIO(A)** pagará o valor indicado no **Anexo I**, de acordo com a modalidade e o período selecionados.

3.2. Os pagamentos poderão ser realizados exclusivamente por PIX, cartão de crédito ou cartão de débito, não sendo permitido o parcelamento dos valores da locação.

3.3. A forma e o momento do pagamento serão informados ao(à) **LOCATÁRIO(A)** no momento da contratação, ficando a liberação do equipamento condicionada à confirmação do pagamento.

3.4. Na modalidade por hora, poderão ser aplicados os seguintes valores de referência: a) Primeira hora: R$ 20,00; b) Pacote de 2 (duas) horas: R$ 35,00; c) Hora adicional: R$ 15,00.

3.5. Nas modalidades diária, semanal, quinzenal e mensal, os valores aplicáveis serão aqueles constantes da tabela comercial vigente da **LOCADORA**. O(A) **LOCATÁRIO(A)** declara que teve acesso à referida tabela antes de concluir a contratação, que pôde consultar previamente os valores e as condições nela estabelecidos e que, após tomar pleno conhecimento de seu conteúdo, manifesta sua expressa concordância com os preços aplicáveis à modalidade escolhida, reconhecendo-os como claros e previamente informados.

3.6. Eventuais cobranças adicionais deverão possuir previsão contratual ou comercial previamente informada e aceita pelo(a) **LOCATÁRIO(A)**.

3.7. O(A) **LOCATÁRIO(A)** autoriza expressamente a **LOCADORA** a cobrar, no cartão de crédito cadastrado no aplicativo, os valores devidos em razão deste contrato, tais como períodos excedentes, reparos de danos ao equipamento, acessórios não devolvidos, multas e encargos de trânsito, busca do equipamento fora do local de entrega e o valor de reposição do equipamento, mediante prévia comunicação acompanhada do respectivo demonstrativo.

## CLÁUSULA QUARTA – DA CAUÇÃO E DA PRÉ-AUTORIZAÇÃO

4.1. Para a modalidade mensal, poderá ser exigida caução no valor de R$ 600,00 (seiscentos reais), destinada a garantir obrigações decorrentes da locação, incluindo débitos pendentes e danos ao equipamento pelos quais o(a) **LOCATÁRIO(A)** seja responsável.

4.2. Na modalidade por hora, poderá ser exigida pré-autorização no cartão de crédito, em valor aproximado de R$ 300,00 (trezentos reais), como garantia da contratação, não constituindo cobrança definitiva.

4.3. Eventuais descontos deverão corresponder a obrigações efetivamente apuradas e justificadas.

4.4. Encerrada a locação e realizada a vistoria do equipamento, eventual valor de caução deverá ser restituído ao(à) **LOCATÁRIO(A)**, descontados apenas os valores devidamente demonstrados, em até 10 (dez) dias úteis.

4.5. A liberação da pré-autorização ficará sujeita aos procedimentos e prazos da instituição financeira e da operadora do cartão.

## CLÁUSULA QUINTA – DA ENTREGA E VISTORIA DO EQUIPAMENTO

5.1. A retirada do equipamento ficará condicionada à realização de vistoria inicial, obrigatoriamente pela **LOCADORA**.

5.2. A vistoria deverá conter registros fotográficos do equipamento, identificação, acessórios e eventuais avarias existentes, permitindo ao(à) **LOCATÁRIO(A)** visualizar as condições do bem antes de sua retirada.

5.3. O relatório fotográfico gerado pelo aplicativo integrará este contrato como **Anexo II**, devendo ser submetido à conferência e assinatura eletrônica do(a) **LOCATÁRIO(A)** antes da liberação do equipamento.

5.4. O equipamento não será liberado caso apresente defeito ou condição que comprometa sua utilização segura.

5.5. Os danos, avarias ou faltas de acessórios que não estiverem registrados no relatório de vistoria inicial presumem-se ocorridos durante o período da locação, salvo prova em contrário ou desgaste natural decorrente do uso regular.

## CLÁUSULA SEXTA – DAS OBRIGAÇÕES DO(A) LOCATÁRIO(A)

6.1. **Constituem obrigações do(a) LOCATÁRIO(A): utilizar o equipamento exclusivamente para sua finalidade, observando as orientações de utilização e segurança; zelar pela conservação e integridade do equipamento durante todo o período da locação; não emprestar, ceder, sublocar ou permitir sua utilização por terceiros sem autorização da LOCADORA; não realizar modificações, adaptações, desmontagens ou reparos sem autorização expressa da LOCADORA; respeitar as normas de trânsito, os limites de circulação e velocidade e demais disposições legais aplicáveis; comunicar imediatamente à LOCADORA qualquer defeito, acidente, dano, furto, roubo ou outra ocorrência envolvendo o equipamento; devolver o equipamento no prazo, horário e local estabelecidos na contratação, juntamente com todos os acessórios recebidos; utilizar capacete e os demais equipamentos de proteção e segurança exigidos pela legislação e pelas orientações de utilização; não transportar passageiro nem carga acima dos limites do fabricante; não conduzir sob efeito de álcool ou de substâncias psicoativas; e não utilizar o equipamento em competições, manobras ou locais em que sua circulação não seja permitida.**

6.2. O(A) **LOCATÁRIO(A)** declara ter 18 (dezoito) anos completos ou mais e obriga-se a conduzir pessoalmente o equipamento.

## CLÁUSULA SÉTIMA – DAS OBRIGAÇÕES DA LOCADORA

7.1. Constituem obrigações da **LOCADORA**: entregar o equipamento em condições adequadas de funcionamento e segurança; disponibilizar as orientações necessárias à sua utilização; realizar as manutenções necessárias em decorrência do desgaste natural ou de defeitos não ocasionados pelo uso inadequado; disponibilizar canal de atendimento para comunicação de falhas, acidentes e demais ocorrências; e receber o equipamento ao término da locação, realizando a respectiva vistoria de devolução.

## CLÁUSULA OITAVA – DOS DANOS, ACIDENTES, FURTOS E ROUBOS

8.1. O(A) **LOCATÁRIO(A)** responderá pelos danos causados ao equipamento durante o período da locação, inclusive os decorrentes de mau uso, negligência, imprudência, imperícia ou descumprimento das obrigações assumidas neste contrato, observado o disposto no item 8.2.

8.2. Não serão considerados danos indenizáveis aqueles decorrentes do desgaste natural pelo uso regular ou de defeitos técnicos não ocasionados pelo(a) **LOCATÁRIO(A)**.

8.3. Em caso de acidente, o(a) **LOCATÁRIO(A)** deverá comunicar imediatamente a **LOCADORA**, adotando as providências necessárias à segurança das pessoas envolvidas e, quando aplicável, acionando as autoridades competentes, ficando sob sua responsabilidade civil qualquer dano a terceiro pessoal ou material.

8.4. Em caso de furto ou roubo, o(a) **LOCATÁRIO(A)** deverá comunicar imediatamente a **LOCADORA** e apresentar o respectivo boletim de ocorrência.

8.5. Em caso de furto, o(a) **LOCATÁRIO(A)** responderá pelo valor de reposição do equipamento indicado no Anexo I, salvo se demonstrar que adotou as cautelas devidas, mantendo o equipamento travado e em local adequado.{{?contrato.clausulaRoubo}}

8.6. Eventuais valores de reparação deverão ser demonstrados mediante relatório de vistoria, registros fotográficos e orçamento, nota fiscal ou documento idôneo que comprove o prejuízo.

8.7. O(A) **LOCATÁRIO(A)** é o único responsável, civil e administrativamente, pelos danos causados a terceiros e pelas infrações e penalidades decorrentes da utilização do equipamento durante a locação, assegurado à **LOCADORA** o direito de regresso quanto a qualquer valor que venha a ser compelida a pagar.

## CLÁUSULA NONA – DO RASTREAMENTO E MONITORAMENTO

9.1. O(A) **LOCATÁRIO(A)** declara estar ciente de que o equipamento possui sistema de rastreamento e monitoramento por GPS, cuja finalidade será permitir a localização, segurança, proteção patrimonial e recuperação do bem, ficando a **LOCADORA** com o direito de buscar o bem caso seja desligado o sistema por eventual falha do sistema ou até mesmo pelo(a) **LOCATÁRIO(A)** ter obstruído o mesmo.

9.2. A **LOCADORA** poderá utilizar os recursos de bloqueio remoto do equipamento nas hipóteses de encerramento da locação sem devolução, utilização irregular ou outras situações justificadas de proteção patrimonial, observadas as condições de segurança e a legislação aplicável.

9.3. O tratamento dos dados de localização observará as disposições da Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018) e o aviso de privacidade disponibilizado ao(à) **LOCATÁRIO(A)**.

## CLÁUSULA DÉCIMA – DA DEVOLUÇÃO DO EQUIPAMENTO

10.1. O equipamento deverá ser devolvido no local, data e horário estabelecidos no **Anexo I**, acompanhado dos acessórios originalmente entregues.

10.2. A devolução ficará condicionada à realização de vistoria final, obrigatoriamente pela **LOCADORA**, mediante registro fotográfico das condições do equipamento.

10.3. O relatório fotográfico da devolução integrará o **Anexo II** deste contrato, como complemento da vistoria inicial, devendo ser disponibilizado ao(à) **LOCATÁRIO(A)** para conferência e assinatura eletrônica.

10.4. Eventuais danos ou divergências identificados na vistoria final deverão ser registrados, acompanhados das respectivas fotografias e observações.

10.5. A devolução será considerada concluída após o recebimento físico do equipamento e o registro de encerramento da locação pela **LOCADORA**.

10.6. Será concedida tolerância de 10 (dez) minutos para a devolução em caso de locação por hora ou dia. Ultrapassada a tolerância, será cobrado o período excedente conforme a tabela vigente.

10.7. Em caso de locação por diárias, o atraso de até 01 hora será cobrado a fração, após primeira hora será cobrado nova diária.

10.8. Decorridas 24 (vinte e quatro) horas do término do período contratado sem a devolução do equipamento e sem justificativa aceita pela **LOCADORA**, o(a) **LOCATÁRIO(A)** será notificado(a) pelo aplicativo, por e-mail ou por WhatsApp. Não havendo a devolução em até 24 (vinte e quatro) horas após a notificação, a **LOCADORA** poderá bloquear e recolher o equipamento, comunicar o fato às autoridades policiais e cobrar os períodos excedentes até a efetiva devolução, além do valor de reposição do equipamento, caso não seja recuperado, sem prejuízo das medidas judiciais cabíveis.

## CLÁUSULA DÉCIMA PRIMEIRA – DO CANCELAMENTO E DA RESCISÃO

11.1. O presente contrato poderá ser encerrado pelo término do prazo contratado, por acordo entre as partes ou nas demais hipóteses previstas na legislação aplicável.

11.2. O(A) **LOCATÁRIO(A)** poderá solicitar o cancelamento da locação pelos canais de atendimento disponibilizados pela **LOCADORA**, observadas as condições comerciais previamente informadas.

11.3. A **LOCADORA** poderá suspender ou encerrar a locação em caso de descumprimento contratual relevante, utilização irregular do equipamento, inadimplemento ou situação que represente risco à segurança ou à integridade do bem.

## CLÁUSULA DÉCIMA SEGUNDA – DA PROTEÇÃO DE DADOS PESSOAIS

12.1. Os dados pessoais do(a) **LOCATÁRIO(A)** serão tratados para fins de cadastro, contratação, execução da locação, processamento de pagamentos, atendimento, segurança do equipamento e exercício regular de direitos, observadas as disposições da Lei nº 13.709/2018 (LGPD).

12.2. O(A) **LOCATÁRIO(A)** declara estar ciente de que seus dados cadastrais, registros de contratação, fotografias da vistoria e informações de localização, quando aplicável, poderão ser tratados para as finalidades relacionadas à operação, conforme o aviso de privacidade disponibilizado pela **LOCADORA**.

## CLÁUSULA DÉCIMA TERCEIRA – DAS DISPOSIÇÕES GERAIS

13.1. O presente contrato, juntamente com o **Anexo I – Ordem de Locação** e o **Anexo II – Relatório de Vistoria Fotográfica**, constitui o conjunto documental da contratação.

13.2. Qualquer alteração nas condições comerciais ou operacionais da locação deverá ser formalizada por meio eletrônico e aceita pelas partes.

13.3. A eventual nulidade de qualquer disposição deste contrato não prejudicará as demais cláusulas, permanecendo assegurados os direitos previstos na legislação aplicável.

13.4. As partes reconhecem a validade das assinaturas eletrônicas apostas neste contrato e em seus anexos, desde que permitam a identificação dos signatários e a preservação da integridade dos documentos.

13.5. As Partes convencionam, ainda, que este documento poderá ser assinado de forma manuscrita, por meio eletrônico, ou ambas as formas simultaneamente, ainda que por meio de plataforma de assinatura eletrônica não credenciada pela Infraestrutura de Chaves Públicas Brasileira (ICP-Brasil) e sem certificado de assinatura digital, nos termos do art. 10, § 2º, da Medida Provisória nº 2.200-2, de 24 de agosto de 2001.

13.6. A contratação será formalizada mediante aceite eletrônico no aplicativo da **LOCADORA**, precedido da validação da identidade do(a) **LOCATÁRIO(A)**, ficando registrados data, hora, endereço IP, geolocalização e demais dados que permitam comprovar a autoria e a integridade da contratação, sendo encaminhada cópia deste contrato e de seus anexos ao e-mail cadastrado.

## CLÁUSULA DÉCIMA QUARTA – DO FORO DE ELEIÇÃO

14.1. As partes, de comum acordo, elegem o foro {{empresa.foro}}, para dirimir qualquer lide oriunda do presente contrato, com renúncia expressa de qualquer outro por mais privilegiado que seja.

E, por estarem assim justas e contratadas, as partes firmam o presente contrato eletronicamente, por meio do aplicativo da LOCADORA.

{{empresa.localData}}

| LOCATÁRIO(A) | {{cliente.nome}} – CPF {{cliente.cpf}} |
| LOCADORA | {{empresa.razaoSocial}} – CNPJ {{empresa.cnpj}} |

---

# ANEXO I – ORDEM DE LOCAÇÃO

Este documento individualiza a contratação e integra o contrato principal para todos os fins. Em caso de divergência, prevalecerão as condições específicas desta Ordem de Locação quanto ao equipamento, modalidade, prazo, preço, caução, local e horários, permanecendo aplicáveis as demais cláusulas do contrato.

| Número da Ordem de Locação | {{locacao.numero}} |
| Locatário(a) / CPF | {{cliente.nome}} / {{cliente.cpf}} |
| Equipamento / modelo / identificação | {{moto.nome}} – {{moto.marca}} {{moto.modelo}}, cor {{moto.cor}}, chassi {{moto.chassi}} |
| Acessórios entregues | Conforme relatório de vistoria de entrega (Anexo II) |
| Valor de reposição do equipamento | {{contrato.valorReposicao}} |
| Modalidade | {{locacao.modalidade}} – plano {{plano.nome}} ({{plano.duracao}}) |
| Data/hora de início | {{locacao.dataInicio}} |
| Data/hora prevista para término | {{locacao.dataFim}} |
| Local de retirada | {{locacao.localRetirada}} |
| Local de devolução | {{locacao.localRetirada}} |
| Valor total | {{locacao.valor}} |
| Forma de pagamento | PIX, cartão de crédito ou cartão de débito, à vista, pelo aplicativo ou no balcão |
| Caução | {{locacao.caucao}} |
| Observações | {{locacao.observacoes}} |
| Contato de suporte | {{empresa.contato}} |

**Tabela comercial vigente**

{{contrato.tabelaPlanos}}

O(A) **LOCATÁRIO(A)** declara ter ciência e concordar com as condições específicas desta contratação, inclusive valores, prazo, modalidade e condições de devolução.

Assinatura eletrônica: as partes reconhecem como válida a assinatura eletrônica aposta neste instrumento e em seus anexos, inclusive por plataforma que permita identificar o signatário e preservar a integridade do documento. O **Anexo II – Relatório de Vistoria Fotográfica** é gerado pelo aplicativo na vistoria de entrega e na de devolução.`;

export const TEMPLATE_ADITIVO_PADRAO = `ADITIVO DE RENOVAÇÃO DE LOCAÇÃO

LOCADORA: {{empresa.nome}} (CNPJ {{empresa.cnpj}}).
LOCATÁRIO(A): {{cliente.nome}}, CPF {{cliente.cpf}}.

As partes renovam a locação da motocicleta elétrica de CHASSI {{moto.chassi}} ({{moto.marca}} {{moto.modelo}}, cor {{moto.cor}}), no plano {{plano.nome}}, pelo período de {{locacao.dataInicio}} a {{locacao.dataFim}}, pelo valor de {{locacao.valor}}.

Permanecem válidas todas as demais cláusulas do contrato original, inclusive as de pagamento, bloqueio remoto por inadimplência, cercas virtuais e vistorias.

Documento gerado eletronicamente em {{data.hoje}}.`;
