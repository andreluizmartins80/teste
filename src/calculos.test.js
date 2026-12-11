import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerNumero, resumoPregao, data, moeda } from './calculos.js';

test('lerNumero aceita o padrão brasileiro', () => {
  assert.equal(lerNumero('12,92'), 12.92);
  assert.equal(lerNumero('1.234,56'), 1234.56);
  assert.equal(lerNumero('11700'), 11700);
  assert.equal(lerNumero('1.500'), 1500);
  assert.equal(lerNumero('12.92'), 12.92);
  assert.equal(lerNumero('R$ 10,98'), 10.98);
  assert.equal(lerNumero(''), null);
  assert.ok(Number.isNaN(lerNumero('abc')));
});

test('data em dd/mm/aaaa', () => {
  assert.equal(data('2026-05-15'), '15/05/2026');
  assert.equal(data(null), '');
});

// Mesmos números da planilha de exemplo (Toledo)
test('resumo do pregão confere com a planilha', () => {
  const itens = [
    { id: 'coxa', qtd_arp: 11700, valor_unitario: 12.92 },
    { id: 'ling', qtd_arp: 6525, valor_unitario: 10.98 },
  ];
  const empenhos = [
    { id: 'e1', numero: '6532/2026', data: '2026-05-15' },
    { id: 'e2', numero: '4763/2026', data: '2026-02-17' },
  ];
  const empenhoItens = [
    { id: 'e1c', empenho_id: 'e1', item_id: 'coxa', quantidade: 8300 },
    { id: 'e2l', empenho_id: 'e2', item_id: 'ling', quantidade: 3200 },
  ];
  const t = '2026-01-01T00:00:00Z';
  const entregas = [
    { id: 'a', empenho_item_id: 'e1c', data: '2026-07-14', quantidade: 2000, created_at: t },
    { id: 'b', empenho_item_id: 'e1c', data: '2026-06-15', quantidade: 5700, created_at: t },
    ...['2026-03-24', '2026-04-02', '2026-04-24', '2026-05-25', '2026-06-19'].map((d, i) => (
      { id: `l${i}`, empenho_item_id: 'e2l', data: d, quantidade: i === 0 ? 405 : 555, created_at: t })),
  ];
  const r = resumoPregao({ itens, empenhos, empenhoItens, entregas });

  assert.equal(r.valorArp, 11700 * 12.92 + 6525 * 10.98);
  assert.deepEqual(r.empenhos.map((e) => e.numero), ['4763/2026', '6532/2026']); // por data

  const coxa = r.empenhos[1].linhas[0];
  assert.equal(coxa.valor, 107236);
  assert.equal(coxa.saldo, 600);
  assert.deepEqual(coxa.entregas.map((e) => [e.ordem, e.data]), [[1, '2026-06-15'], [2, '2026-07-14']]);

  const ling = r.empenhos[0].linhas[0];
  assert.equal(ling.saldo, 3200 - 405 - 4 * 555);
  assert.equal(ling.pctSaldo, 575 / 3200);

  assert.equal(r.itens[0].saldoArp, 11700 - 8300);
  assert.equal(r.itens[1].saldoArp, 6525 - 3200);
  assert.match(moeda(r.itens[0].valorSaldoArp), /43\.928,00/);
});
