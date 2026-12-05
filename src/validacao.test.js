import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpfValido, cnpjValido, validarCliente, formatarDocumento, formatarTelefone } from './validacao.js';

test('CPF', () => {
  assert.equal(cpfValido('529.982.247-25'), true);
  assert.equal(cpfValido('529.982.247-24'), false);
  assert.equal(cpfValido('111.111.111-11'), false);
});

test('CNPJ', () => {
  assert.equal(cnpjValido('11.222.333/0001-81'), true);
  assert.equal(cnpjValido('11.222.333/0001-80'), false);
});

test('validarCliente limpa e valida', () => {
  const { erros, dados } = validarCliente({
    nome: '  Maria  ', email: 'Maria@Ex.com', documento: '529.982.247-25',
    telefone: '(11) 98765-4321', cep: '01001-000', uf: 'sp', observacoes: '',
  });
  assert.deepEqual(erros, {});
  assert.equal(dados.nome, 'Maria');
  assert.equal(dados.email, 'maria@ex.com');
  assert.equal(dados.documento, '52998224725');
  assert.equal(dados.telefone, '11987654321');
  assert.equal(dados.uf, 'SP');
  assert.equal(dados.observacoes, null);
});

test('validarCliente aponta erros', () => {
  const { erros } = validarCliente({ nome: 'A', email: 'x@', documento: '123', telefone: '99', cep: '1', uf: '1' });
  assert.deepEqual(Object.keys(erros).sort(), ['cep', 'documento', 'email', 'nome', 'telefone', 'uf']);
});

test('formatação', () => {
  assert.equal(formatarDocumento('11222333000181'), '11.222.333/0001-81');
  assert.equal(formatarTelefone('11987654321'), '(11) 98765-4321');
});
