/**
 * Importação de contrato anexado (Word, PDF ou texto) para o modelo do sistema.
 *
 * Depois que o arquivo vira texto na marcação dos modelos (`# `, `## `, `| a | b |`, `**negrito**`),
 * `substituirCamposContrato` troca sozinho os campos que reconhece pelas variáveis `{{...}}`:
 *  - marcadores escritos no documento: `[NOME DO LOCATÁRIO]`, `{CPF}`, `<<CHASSI>>`, `«VALOR»`, `{{ data }}`;
 *  - lacunas com rótulo antes: `Nome: ________`, `portador do CPF nº ......`, `| Chassi |  |`;
 *  - os dados fixos da empresa escritos por extenso (razão social e CNPJ).
 * O que não reconhece vira `[[CAMPO n: texto]]` para a equipe escolher a variável na revisão.
 */

export interface VariavelContrato {
  chave: string;
  rotulo: string;
  grupo: 'Cliente' | 'Moto' | 'Plano e locação' | 'Empresa' | 'Datas';
  /** Rótulos como aparecem nos contratos, já normalizados (minúsculas, sem acento, sem pontuação). */
  sinonimos: string[];
  /** Valor já sai formatado em reais ("R$ 1.234,00"). */
  dinheiro?: boolean;
  /** Variável que só faz sentido no modelo padrão (texto pronto), fora da troca automática. */
  semSinonimo?: boolean;
}

export const VARIAVEIS_CONTRATO: VariavelContrato[] = [
  { chave: 'cliente.nome', rotulo: 'Nome do cliente', grupo: 'Cliente', sinonimos: ['nome', 'nome completo', 'nome do locatario', 'nome da locataria', 'nome do cliente', 'locatario', 'locataria', 'cliente', 'contratante', 'nome do contratante', 'nome completo do locatario', 'nome do locatario a'] },
  { chave: 'cliente.cpf', rotulo: 'CPF do cliente', grupo: 'Cliente', sinonimos: ['cpf', 'cpf mf', 'cpf do locatario', 'cpf da locataria', 'cpf do cliente', 'cpf do contratante', 'cpf do locatario a'] },
  { chave: 'cliente.nascimento', rotulo: 'Data de nascimento', grupo: 'Cliente', sinonimos: ['nascimento', 'data de nascimento', 'nascido em', 'nascida em', 'data nascimento'] },
  { chave: 'cliente.endereco', rotulo: 'Endereço do cliente', grupo: 'Cliente', sinonimos: ['endereco', 'endereco completo', 'endereco do locatario', 'endereco do cliente', 'residente', 'residente e domiciliado', 'residente e domiciliada', 'domiciliado', 'domiciliada', 'logradouro', 'rua'] },
  { chave: 'cliente.bairro', rotulo: 'Bairro', grupo: 'Cliente', sinonimos: ['bairro'] },
  { chave: 'cliente.cep', rotulo: 'CEP', grupo: 'Cliente', sinonimos: ['cep'] },
  { chave: 'cliente.cidade', rotulo: 'Cidade / UF do cliente', grupo: 'Cliente', sinonimos: ['cidade', 'municipio', 'cidade uf', 'cidade estado', 'cidade do locatario'] },
  { chave: 'cliente.email', rotulo: 'E-mail do cliente', grupo: 'Cliente', sinonimos: ['email', 'e mail', 'endereco eletronico', 'email do locatario', 'e mail do locatario'] },
  { chave: 'cliente.whatsapp', rotulo: 'WhatsApp / telefone', grupo: 'Cliente', sinonimos: ['whatsapp', 'telefone', 'celular', 'fone', 'tel', 'telefone celular', 'telefone do locatario', 'celular whatsapp'] },
  { chave: 'moto.nome', rotulo: 'Nome da moto', grupo: 'Moto', sinonimos: ['nome do veiculo', 'nome da moto', 'identificacao do veiculo', 'identificacao da moto'] },
  { chave: 'moto.chassi', rotulo: 'Chassi', grupo: 'Moto', sinonimos: ['chassi', 'numero do chassi', 'n do chassi', 'vin', 'chassi n'] },
  { chave: 'moto.numeroMotor', rotulo: 'Número do motor', grupo: 'Moto', sinonimos: ['motor', 'numero do motor', 'n do motor'] },
  { chave: 'moto.marca', rotulo: 'Marca', grupo: 'Moto', sinonimos: ['marca', 'fabricante', 'marca do veiculo'] },
  { chave: 'moto.modelo', rotulo: 'Modelo', grupo: 'Moto', sinonimos: ['modelo', 'modelo do veiculo'] },
  { chave: 'moto.cor', rotulo: 'Cor', grupo: 'Moto', sinonimos: ['cor', 'cor do veiculo'] },
  { chave: 'moto.ano', rotulo: 'Ano', grupo: 'Moto', sinonimos: ['ano', 'ano de fabricacao', 'ano fabricacao', 'ano modelo', 'ano do veiculo'] },
  { chave: 'plano.nome', rotulo: 'Nome do plano', grupo: 'Plano e locação', sinonimos: ['plano', 'nome do plano', 'plano contratado'] },
  { chave: 'plano.duracao', rotulo: 'Duração do plano ("7 dias", "4 horas")', grupo: 'Plano e locação', sinonimos: ['duracao', 'prazo', 'periodo', 'prazo de locacao', 'prazo da locacao', 'periodo de locacao', 'duracao do plano', 'duracao da locacao'] },
  { chave: 'locacao.numero', rotulo: 'Número do contrato', grupo: 'Plano e locação', sinonimos: ['numero do contrato', 'contrato n', 'contrato numero', 'numero da locacao', 'n do contrato'] },
  { chave: 'locacao.modalidade', rotulo: 'Modalidade', grupo: 'Plano e locação', sinonimos: ['modalidade', 'modalidade de locacao'] },
  { chave: 'locacao.valor', rotulo: 'Valor da locação', grupo: 'Plano e locação', dinheiro: true, sinonimos: ['valor', 'valor da locacao', 'valor do aluguel', 'aluguel', 'preco', 'valor total', 'mensalidade', 'valor mensal', 'valor semanal', 'valor diario', 'valor do plano'] },
  { chave: 'locacao.caucao', rotulo: 'Caução', grupo: 'Plano e locação', dinheiro: true, sinonimos: ['caucao', 'valor da caucao', 'deposito caucao', 'deposito de garantia', 'garantia', 'valor do deposito'] },
  { chave: 'locacao.dataInicio', rotulo: 'Data de início', grupo: 'Plano e locação', sinonimos: ['inicio', 'data de inicio', 'data inicial', 'data de retirada', 'retirada', 'inicio da locacao', 'data do inicio'] },
  { chave: 'locacao.dataFim', rotulo: 'Data de devolução', grupo: 'Plano e locação', sinonimos: ['termino', 'data de termino', 'data final', 'fim', 'data de devolucao', 'devolucao', 'fim da locacao', 'termino da locacao', 'data do termino'] },
  { chave: 'locacao.localRetirada', rotulo: 'Local de retirada', grupo: 'Plano e locação', sinonimos: ['local de retirada', 'ponto de retirada', 'local de entrega', 'endereco de retirada'] },
  { chave: 'locacao.observacoes', rotulo: 'Observações da locação', grupo: 'Plano e locação', sinonimos: ['observacoes', 'observacao', 'obs'] },
  { chave: 'contrato.valorReposicao', rotulo: 'Valor de reposição da moto', grupo: 'Plano e locação', dinheiro: true, sinonimos: ['valor de reposicao', 'valor do veiculo', 'valor de mercado', 'valor de reposicao do veiculo'] },
  { chave: 'empresa.razaoSocial', rotulo: 'Razão social da empresa', grupo: 'Empresa', sinonimos: ['razao social', 'locadora', 'nome da locadora', 'empresa', 'nome da empresa', 'contratada', 'razao social da locadora'] },
  { chave: 'empresa.cnpj', rotulo: 'CNPJ da empresa', grupo: 'Empresa', sinonimos: ['cnpj', 'cnpj mf', 'cnpj da locadora', 'cnpj da empresa'] },
  { chave: 'empresa.foro', rotulo: 'Foro (comarca)', grupo: 'Empresa', sinonimos: ['foro', 'comarca', 'foro da comarca'] },
  { chave: 'empresa.localData', rotulo: 'Cidade e data por extenso', grupo: 'Empresa', sinonimos: ['local e data', 'cidade e data', 'local data'] },
  { chave: 'empresa.contato', rotulo: 'Contato da central', grupo: 'Empresa', sinonimos: ['contato da locadora', 'canais de atendimento', 'central de atendimento'] },
  { chave: 'empresa.qualificacao', rotulo: 'Qualificação completa da empresa (texto pronto)', grupo: 'Empresa', sinonimos: [], semSinonimo: true },
  { chave: 'contrato.clausulaRoubo', rotulo: 'Frase do limite em caso de roubo (texto pronto)', grupo: 'Plano e locação', sinonimos: [], semSinonimo: true },
  { chave: 'contrato.tabelaPlanos', rotulo: 'Tabela de planos (texto pronto)', grupo: 'Plano e locação', sinonimos: [], semSinonimo: true },
  { chave: 'data.hoje', rotulo: 'Data de hoje', grupo: 'Datas', sinonimos: ['data', 'data do contrato', 'data de assinatura', 'data da assinatura'] },
  { chave: 'data.extenso', rotulo: 'Data por extenso', grupo: 'Datas', sinonimos: ['data por extenso'] },
];

const POR_CHAVE = new Map(VARIAVEIS_CONTRATO.map((v) => [v.chave, v]));

export function rotuloVariavelContrato(chave: string): string {
  return POR_CHAVE.get(chave)?.rotulo ?? chave;
}

/** Minúsculas, sem acento, só letras e números separados por um espaço. */
export function normalizarRotulo(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SINONIMOS: Array<{ frase: string; palavras: number; chave: string }> = VARIAVEIS_CONTRATO.flatMap((v) =>
  v.sinonimos.map((frase) => ({ frase, palavras: frase.split(' ').length, chave: v.chave })),
).sort((a, b) => b.palavras - a.palavras || b.frase.length - a.frase.length);

/** Palavras de ligação que ficam entre o rótulo e a lacuna ("portador do CPF nº ____"). */
const LIGACAO = new Set(['n', 'no', 'na', 'nos', 'nas', 'numero', 'num', 'sob', 'o', 'a', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'em', 'e', 'r', 'rs', 'sr', 'sra', 'inscrito', 'inscrita', 'portador', 'portadora', 'ao', 'aos', 'pelo', 'pela', 'com', 'ate', 'dia']);

function semLigacaoNoFim(palavras: string[]): string[] {
  const p = [...palavras];
  while (p.length && LIGACAO.has(p[p.length - 1]!)) p.pop();
  return p;
}

/**
 * Acha a variável de um rótulo. `modo`:
 *  - `marcador`: texto inteiro de um marcador ("NOME DO LOCATÁRIO") — igual, termina com ou contém um sinônimo;
 *  - `rotulo`: palavras antes de uma lacuna ("residente e domiciliado na") — o fim tem que ser um sinônimo.
 */
export function variavelDoRotulo(texto: string, modo: 'marcador' | 'rotulo' = 'marcador'): string | null {
  const norm = normalizarRotulo(texto);
  if (!norm) return null;
  const palavras = semLigacaoNoFim(norm.split(' ').slice(-8));
  if (!palavras.length) return null;
  const alvo = palavras.join(' ');
  const exato = SINONIMOS.find((s) => s.frase === (modo === 'marcador' ? norm : alvo));
  if (exato) return exato.chave;
  const fim = SINONIMOS.find((s) => (` ${alvo}`).endsWith(` ${s.frase}`));
  if (fim) return fim.chave;
  if (modo === 'marcador') {
    const contem = SINONIMOS.find((s) => s.frase.length >= 3 && (` ${norm} `).includes(` ${s.frase} `));
    if (contem) return contem.chave;
  }
  return null;
}

export interface TrocaContrato {
  /** Texto original trocado (marcador, rótulo da lacuna ou dado da empresa). */
  trecho: string;
  variavel: string;
  vezes: number;
}

export interface PendenteContrato {
  /** Marcador que ficou no texto: `[[CAMPO n: ...]]`. */
  marcador: string;
  /** Texto original no lugar do marcador (para "manter como estava"). */
  original: string;
  /** O que estava escrito / rótulo antes da lacuna, para a equipe saber o que é. */
  contexto: string;
}

export interface ResultadoImportacao {
  conteudo: string;
  trocas: TrocaContrato[];
  pendentes: PendenteContrato[];
}

const PREFIXO_MARCADOR = '[[CAMPO ';
export const MARCADOR_PENDENTE = /\[\[CAMPO \d+: [^\]\n]*\]\]/g;

function escaparRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Troca os campos reconhecidos de um contrato pelas variáveis do sistema.
 * `empresa` (opcional): razão social e CNPJ escritos por extenso no documento viram variável.
 */
export function substituirCamposContrato(texto: string, empresa?: { razaoSocial?: string; cnpj?: string }): ResultadoImportacao {
  const trocas = new Map<string, TrocaContrato>();
  const pendentes: PendenteContrato[] = [];
  const contar = (trecho: string, variavel: string) => {
    const k = `${variavel}|${trecho}`;
    const t = trocas.get(k);
    if (t) t.vezes += 1;
    else trocas.set(k, { trecho, variavel, vezes: 1 });
  };
  const pendente = (original: string, contexto: string) => {
    const curto = contexto.replace(/[\]\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) || 'campo';
    const marcador = `${PREFIXO_MARCADOR}${pendentes.length + 1}: ${curto}]]`;
    pendentes.push({ marcador, original, contexto: curto });
    return marcador;
  };
  const variavel = (chave: string) => `{{${chave}}}`;
  /** "R$ " antes de um valor que já sai como "R$ 1,00" fica de fora. */
  const tirarReais = (antes: string, chave: string) => (POR_CHAVE.get(chave)?.dinheiro ? antes.replace(/R\$\s*$/i, '') : antes);

  let out = texto.replace(/\r\n?/g, '\n');

  // 1. Marcadores escritos no documento. Variáveis do sistema já válidas ficam como estão.
  const marcadores = /(R\$\s*)?(\{\{\s*\??\s*([^{}\n]{1,60}?)\s*\}\}|\[(?!\[)([^[\]\n]{2,60})\](?!\])|\{([^{}\n]{2,60})\}|<<([^<>\n]{2,60})>>|«([^«»\n]{2,60})»)/g;
  out = out.replace(marcadores, (inteiro: string, reais: string | undefined, _m: string, chaves?: string, colchetes?: string, chave1?: string, duplos?: string, aspas?: string) => {
    if (chaves !== undefined && POR_CHAVE.has(chaves.trim())) return inteiro;
    const interno = (chaves ?? colchetes ?? chave1 ?? duplos ?? aspas ?? '').trim();
    // Colchete com texto comum (ex.: "[sic]", referências) só conta se parecer campo: maiúsculas ou rótulo conhecido.
    const achou = variavelDoRotulo(interno, 'marcador');
    if (colchetes !== undefined && !achou && interno !== interno.toUpperCase()) return inteiro;
    if (!achou) return `${reais ?? ''}${pendente(inteiro.slice((reais ?? '').length), interno)}`;
    contar(interno, achou);
    return `${reais && !POR_CHAVE.get(achou)?.dinheiro ? reais : ''}${variavel(achou)}`;
  });

  // 2. Lacunas (____ ou ..... ou ……) com o rótulo antes, na mesma linha.
  const LACUNA = /_{3,}|\.{5,}|…{2,}/g;
  out = out
    .split('\n')
    .map((linha) => {
      // Linha de tabela: | rótulo | (vazio ou lacuna) |
      const celulas = /^\|(.*)\|$/.exec(linha.trim());
      if (celulas) {
        const cs = celulas[1]!.split('|').map((c) => c.trim());
        let mudou = false;
        for (let i = 1; i < cs.length; i++) {
          const valor = cs[i]!;
          const vazio = valor === '' || /^(_{3,}|\.{5,}|…{2,})$/.test(valor) || /^R\$\s*(_{3,}|\.{5,})$/.test(valor);
          if (!vazio) continue;
          const rotulo = cs[i - 1]!;
          const achou = variavelDoRotulo(rotulo, 'rotulo') ?? variavelDoRotulo(rotulo, 'marcador');
          if (achou) {
            contar(rotulo, achou);
            cs[i] = variavel(achou);
          } else if (valor) cs[i] = pendente(valor, rotulo);
          mudou = true;
        }
        if (mudou) return `| ${cs.join(' | ')} |`;
      }
      let resultado = '';
      let ultimo = 0;
      for (const m of linha.matchAll(LACUNA)) {
        const ini = m.index;
        let antes = linha.slice(ultimo, ini);
        // Rótulo = texto desde o último separador forte (":" conta como parte do rótulo).
        const trechoRotulo = linha.slice(0, ini).split(/[;,()]|\.\s|—|–/).pop() ?? '';
        const achou = variavelDoRotulo(trechoRotulo, 'rotulo');
        if (achou) {
          contar(trechoRotulo.replace(/[:\s]+$/, '').trim() || m[0], achou);
          antes = tirarReais(antes, achou);
          resultado += `${antes}${variavel(achou)}`;
        } else {
          resultado += `${antes}${pendente(m[0], trechoRotulo.replace(/[:\s]+$/, '').trim().split(/\s+/).slice(-5).join(' '))}`;
        }
        ultimo = ini + m[0].length;
      }
      return resultado + linha.slice(ultimo);
    })
    .join('\n');

  // 3. Dados fixos da empresa escritos por extenso.
  const literais: Array<[string | undefined, string]> = [
    [empresa?.razaoSocial, 'empresa.razaoSocial'],
    [empresa?.cnpj, 'empresa.cnpj'],
    [empresa?.cnpj?.replace(/\D/g, ''), 'empresa.cnpj'],
  ];
  for (const [valor, chave] of literais) {
    if (!valor || valor.length < 4) continue;
    const re = new RegExp(`(?<![\\w{])${escaparRegex(valor)}(?![\\w}])`, 'gi');
    out = out.replace(re, (achado) => {
      contar(achado, chave);
      return variavel(chave);
    });
  }

  return { conteudo: out, trocas: [...trocas.values()], pendentes };
}

/** Troca um marcador pendente pela variável escolhida (ou volta o texto original com `null`). */
export function resolverPendente(conteudo: string, p: PendenteContrato, chave: string | null): string {
  return conteudo.split(p.marcador).join(chave ? `{{${chave}}}` : p.original);
}

/** Linhas finas de texto (PDF/Word) → marcação do modelo: títulos, cláusulas e parágrafos. */
export function marcarTitulos(linhas: string[]): string {
  let titulo = false;
  return linhas
    .map((l) => l.replace(/\s+$/, ''))
    .map((l) => {
      const t = l.trim();
      if (!t || /^(#|\||---)/.test(t)) return t;
      const limpo = t.replace(/\*\*/g, '');
      if (/^(CL[AÁ]USULA|CAP[IÍ]TULO|SE[CÇ][AÃ]O|ANEXO|PAR[AÁ]GRAFO [UÚ]NICO\s*$)/i.test(limpo) && limpo.length < 140) return `## ${limpo}`;
      const maiusculo = limpo.length >= 4 && limpo.length < 120 && limpo === limpo.toUpperCase() && /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3}/.test(limpo) && !/[_.]{3,}/.test(limpo);
      if (maiusculo && !titulo && /CONTRATO/.test(limpo)) {
        titulo = true;
        return `# ${limpo}`;
      }
      if (maiusculo) return `## ${limpo}`;
      return t;
    })
    .filter((l) => l !== '')
    // Parágrafos separados por linha em branco; linhas de uma mesma tabela ficam juntas.
    .reduce((acc, l, i, todas) => (i === 0 ? l : `${acc}${l.startsWith('|') && todas[i - 1]!.startsWith('|') ? '\n' : '\n\n'}${l}`), '');
}

/** Junta as linhas quebradas no meio da frase (texto vindo de PDF) em parágrafos. */
export function juntarLinhasDePdf(texto: string): string[] {
  const saida: string[] = [];
  for (const bruta of texto.replace(/\r\n?/g, '\n').split('\n')) {
    const l = bruta.replace(/\s+/g, ' ').trim();
    if (!l) {
      if (saida.length && saida[saida.length - 1] !== '') saida.push('');
      continue;
    }
    const anterior = saida[saida.length - 1];
    const comecaBloco = /^(CL[AÁ]USULA|CAP[IÍ]TULO|ANEXO|\d+(\.\d+)*[.)]?\s|[a-z]\)\s|[-•●]\s)/i.test(l) || (l === l.toUpperCase() && /[A-Z]{3}/.test(l));
    const anteriorFecha = !anterior || /[.:;!?]$/.test(anterior) || (anterior === anterior.toUpperCase() && /[A-Z]{3}/.test(anterior));
    if (anterior && anterior !== '' && !comecaBloco && !anteriorFecha) saida[saida.length - 1] = `${anterior} ${l}`;
    else saida.push(l);
  }
  return saida;
}
