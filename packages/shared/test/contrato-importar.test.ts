import { describe, expect, it } from 'vitest';
import { juntarLinhasDePdf, marcarTitulos, renderizarTemplate, resolverPendente, substituirCamposContrato, variavelDoRotulo } from '../src';

describe('variavelDoRotulo', () => {
  it('reconhece marcadores e rótulos comuns de contrato', () => {
    expect(variavelDoRotulo('NOME DO LOCATÁRIO')).toBe('cliente.nome');
    expect(variavelDoRotulo('CPF/MF')).toBe('cliente.cpf');
    expect(variavelDoRotulo('Nº do Chassi')).toBe('moto.chassi');
    expect(variavelDoRotulo('valor da caução em reais')).toBe('locacao.caucao');
    expect(variavelDoRotulo('portador do CPF nº', 'rotulo')).toBe('cliente.cpf');
    expect(variavelDoRotulo('residente e domiciliado na', 'rotulo')).toBe('cliente.endereco');
    expect(variavelDoRotulo('Data de nascimento:', 'rotulo')).toBe('cliente.nascimento');
    expect(variavelDoRotulo('RG', 'rotulo')).toBeNull();
    expect(variavelDoRotulo('o presente instrumento', 'rotulo')).toBeNull();
  });
});

describe('substituirCamposContrato', () => {
  it('troca marcadores, lacunas, tabelas e dados da empresa; o resto fica pendente', () => {
    const texto = [
      '# CONTRATO DE LOCAÇÃO',
      'LOCADORA: Moto Elétrica Ltda, CNPJ 40.131.901/0001-37.',
      'LOCATÁRIO: [NOME DO LOCATÁRIO], portador do CPF nº ____________, RG nº __________,',
      'residente e domiciliado na ______________________________.',
      '| Chassi |  |',
      '| Cor | ________ |',
      '| Modelo | {{moto.modelo}} |',
      'Valor da locação: R$ ________ por semana. Caução de R$ <<CAUCAO>>.',
      'Início em {Data de início} e devolução em «DATA DE DEVOLUÇÃO». Assinado em {{data.hoje}}.',
      'Ver item [3] e o anexo [Anexo de fotos].',
    ].join('\n');
    const r = substituirCamposContrato(texto, { razaoSocial: 'Moto Elétrica Ltda', cnpj: '40.131.901/0001-37' });
    expect(r.conteudo).toContain('LOCADORA: {{empresa.razaoSocial}}, CNPJ {{empresa.cnpj}}.');
    expect(r.conteudo).toContain('LOCATÁRIO: {{cliente.nome}}, portador do CPF nº {{cliente.cpf}}, RG nº [[CAMPO 1: RG nº]],');
    expect(r.conteudo).toContain('residente e domiciliado na {{cliente.endereco}}.');
    expect(r.conteudo).toContain('| Chassi | {{moto.chassi}} |');
    expect(r.conteudo).toContain('| Cor | {{moto.cor}} |');
    expect(r.conteudo).toContain('| Modelo | {{moto.modelo}} |');
    // Valores em dinheiro já saem com "R$": o prefixo do documento cai.
    expect(r.conteudo).toContain('Valor da locação: {{locacao.valor}} por semana. Caução de {{locacao.caucao}}.');
    expect(r.conteudo).toContain('Início em {{locacao.dataInicio}} e devolução em {{locacao.dataFim}}. Assinado em {{data.hoje}}.');
    // Colchetes de texto comum não viram campo.
    expect(r.conteudo).toContain('Ver item [3] e o anexo [Anexo de fotos].');
    expect(r.pendentes).toHaveLength(1);
    expect(r.trocas.find((t) => t.variavel === 'empresa.cnpj')?.vezes).toBe(1);

    // A equipe resolve o pendente: escolhe uma variável ou mantém o texto.
    const mantido = resolverPendente(r.conteudo, r.pendentes[0]!, null);
    expect(mantido).toContain('RG nº __________,');
    const final = resolverPendente(r.conteudo, r.pendentes[0]!, 'cliente.cpf');
    expect(final).not.toContain('[[CAMPO');
  });

  it('o resultado renderiza com os dados da locação', () => {
    const r = substituirCamposContrato('Nome: ____\nCPF: ____\nValor: R$ ____');
    const vars = { cliente: { nome: 'Ana', cpf: '111.222.333-44' }, locacao: { valor: 'R$ 350,00' } };
    expect(renderizarTemplate(r.conteudo, vars)).toBe('Nome: Ana\nCPF: 111.222.333-44\nValor: R$ 350,00');
  });
});

describe('texto vindo de PDF', () => {
  it('junta linhas quebradas e marca título e cláusulas', () => {
    const linhas = juntarLinhasDePdf('CONTRATO DE LOCAÇÃO DE VEÍCULO\nCLÁUSULA PRIMEIRA – DO OBJETO\nO presente contrato tem por\nobjeto a locação.\n1.1 A moto é entregue\nem perfeito estado.');
    expect(linhas).toEqual(['CONTRATO DE LOCAÇÃO DE VEÍCULO', 'CLÁUSULA PRIMEIRA – DO OBJETO', 'O presente contrato tem por objeto a locação.', '1.1 A moto é entregue em perfeito estado.']);
    expect(marcarTitulos(linhas)).toBe('# CONTRATO DE LOCAÇÃO DE VEÍCULO\n\n## CLÁUSULA PRIMEIRA – DO OBJETO\n\nO presente contrato tem por objeto a locação.\n\n1.1 A moto é entregue em perfeito estado.');
  });
});

describe('marcarTitulos', () => {
  it('mantém as linhas de tabela juntas', () => {
    expect(marcarTitulos(['Dados:', '| Nome | x |', '| CPF | y |', 'Fim.'])).toBe('Dados:\n\n| Nome | x |\n| CPF | y |\n\nFim.');
  });
});
