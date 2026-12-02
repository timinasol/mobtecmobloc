import { describe, expect, it } from 'vitest';
import { apenasDigitos, mascaraCpfOuCnpj, isDataBrValida, mascaraCartao, mascaraCep, mascaraCnpj, mascaraCpf, mascaraData, mascaraLogin, mascaraMoeda, mascaraTelefone, mascaraUf, mascaraValidadeCartao, mascaraVin } from '../src';

describe('máscaras de digitação', () => {
  it('data: insere as barras a partir só de dígitos', () => {
    expect(mascaraData('1')).toBe('1');
    expect(mascaraData('140')).toBe('14/0');
    expect(mascaraData('14081997')).toBe('14/08/1997');
    expect(mascaraData('14/08/1997')).toBe('14/08/1997');
    expect(mascaraData('140819971')).toBe('14/08/1997');
  });
  it('CPF: corrige pontuação errada', () => {
    expect(mascaraCpf('110.906.976.60')).toBe('110.906.976-60');
    expect(mascaraCpf('1109')).toBe('110.9');
  });
  it('telefone: celular e fixo', () => {
    expect(mascaraTelefone('34984412653')).toBe('(34) 98441-2653');
    expect(mascaraTelefone('3432101234')).toBe('(34) 3210-1234');
    expect(mascaraTelefone('')).toBe('');
  });
  it('CEP', () => {
    expect(mascaraCep('38400000')).toBe('38400-000');
  });
  it('data válida no calendário', () => {
    expect(isDataBrValida('14/08/1997')).toBe(true);
    expect(isDataBrValida('31/02/2000')).toBe(false);
    expect(isDataBrValida('14081997')).toBe(false);
  });
});

describe('máscaras adicionais', () => {
  it('CNPJ', () => expect(mascaraCnpj('40131901000137')).toBe('40.131.901/0001-37'));
  it('cartão e validade', () => {
    expect(mascaraCartao('4111111111111111')).toBe('4111 1111 1111 1111');
    expect(mascaraValidadeCartao('0828')).toBe('08/28');
  });
  it('moeda', () => {
    expect(mascaraMoeda('24900')).toBe('249,00');
    expect(mascaraMoeda('249,00')).toBe('249,00');
    expect(mascaraMoeda('123456')).toBe('1.234,56');
    expect(mascaraMoeda('5')).toBe('0,05');
    expect(mascaraMoeda('')).toBe('');
  });
  it('VIN, UF, dígitos e login', () => {
    expect(mascaraVin('9bwzzz377vt004251-x')).toBe('9BWZZZ377VT004251');
    expect(mascaraVin('ioq1')).toBe('1');
    expect(mascaraUf('mg1')).toBe('MG');
    expect(apenasDigitos('12a34', 3)).toBe('123');
    expect(mascaraLogin('11090697660')).toBe('110.906.976-60');
    expect(mascaraLogin('ti@empresa.com')).toBe('ti@empresa.com');
  });
});

describe('CPF ou CNPJ', () => {
  it('troca de formato pelo número de dígitos', () => {
    expect(mascaraCpfOuCnpj('11090697660')).toBe('110.906.976-60');
    expect(mascaraCpfOuCnpj('401319010001')).toBe('40.131.901/0001');
    expect(mascaraCpfOuCnpj('40131901000137')).toBe('40.131.901/0001-37');
  });
});
