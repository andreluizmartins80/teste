import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarBase, gerarRelatorio, diasEntre, somarAnos, situacaoVigencia } from './relatorios.js';

const ts = '2026-01-01T00:00:00Z';
const db = {
  pregoes: [
    { id: 'p1', empresa: 'Alfa', orgao: 'Toledo', numero: '129/2025', data: '2025-12-10', created_at: ts },
    { id: 'p2', empresa: 'Beta', orgao: 'Cascavel', numero: '10/2026', data: '2026-03-01', vigencia_arp: '2027-03-01', created_at: ts },
  ],
  itens: [
    { id: 'coxa', pregao_id: 'p1', descricao: 'Coxa', qtd_arp: 11700, valor_unitario: 12.92, created_at: ts },
    { id: 'ling', pregao_id: 'p1', descricao: 'Linguiça', qtd_arp: 6525, valor_unitario: 10.98, created_at: ts },
    { id: 'arroz', pregao_id: 'p2', descricao: 'Arroz', qtd_arp: 1000, valor_unitario: 5, created_at: ts },
  ],
  empenhos: [
    { id: 'e1', pregao_id: 'p1', numero: '4763/2026', data: '2026-02-17', created_at: ts },
    { id: 'e2', pregao_id: 'p2', numero: '1/2026', data: '2026-04-01', created_at: ts },
  ],
  empenhoItens: [
    { id: 'ei1', pregao_id: 'p1', empenho_id: 'e1', item_id: 'coxa', quantidade: 2000, created_at: ts },
    { id: 'ei2', pregao_id: 'p1', empenho_id: 'e1', item_id: 'ling', quantidade: 1000, created_at: ts },
    { id: 'ei3', pregao_id: 'p2', empenho_id: 'e2', item_id: 'arroz', quantidade: 1000, created_at: ts },
  ],
  entregas: [
    { id: 'n1', empenho_item_id: 'ei1', data: '2026-03-05', quantidade: 500, created_at: ts },
    { id: 'n2', empenho_item_id: 'ei1', data: '2026-04-10', quantidade: 500, created_at: ts },
    { id: 'n3', empenho_item_id: 'ei3', data: '2026-04-20', quantidade: 1000, created_at: ts },
  ],
};
const base = montarBase(db);
const hoje = '2026-12-12';
const semFiltro = {};

test('datas', () => {
  assert.equal(diasEntre('2026-12-01', '2026-12-12'), 11);
  assert.equal(diasEntre('2026-12-12', '2026-11-12'), -30);
  assert.equal(somarAnos('2024-02-29', 1), '2025-02-28');
  assert.equal(situacaoVigencia(-1), 'Vencida');
  assert.equal(situacaoVigencia(20), 'Vence em até 30 dias');
  assert.equal(situacaoVigencia(null), 'Sem data');
});

test('resumo geral soma todos os pregões', () => {
  const r = gerarRelatorio('resumo', base, semFiltro, hoje);
  const k = Object.fromEntries(r.kpis.map((x) => [x.rotulo, x.valor]));
  assert.equal(k['Pregões'], 2);
  assert.equal(k['Valor das ARPs'], 151164 + 71644.5 + 5000);
  assert.equal(k['Empenhado'], 25840 + 10980 + 5000);
  assert.equal(k['Entregue'], 12920 + 5000);
  assert.equal(k['A entregar (saldo dos empenhos)'], 12920 + 10980);
});

test('filtro por empresa e por período (data do pregão)', () => {
  const r = gerarRelatorio('resumo', base, { empresa: 'Beta' }, hoje);
  assert.equal(r.tabelas[0].linhas.length, 1);
  const r2 = gerarRelatorio('resumo', base, { de: '2026-01-01' }, hoje);
  assert.deepEqual(r2.tabelas[0].linhas.map((l) => l.numero), ['10/2026']);
});

test('saldo da ARP por item', () => {
  const r = gerarRelatorio('saldo-arp', base, semFiltro, hoje);
  const arroz = r.tabelas[0].linhas.find((l) => l.item === 'Arroz');
  assert.equal(arroz.saldo, 0);
  assert.equal(arroz.consumo, 1);
  const coxa = r.tabelas[0].linhas.find((l) => l.item === 'Coxa');
  assert.equal(coxa.saldo, 9700);
  assert.equal(coxa.valorSaldo, 125324);
});

test('empenhos a entregar mostram só o que tem saldo', () => {
  const r = gerarRelatorio('a-entregar', base, semFiltro, hoje);
  const linhas = r.tabelas[0].linhas;
  assert.deepEqual(linhas.map((l) => l.item).sort(), ['Coxa', 'Linguiça']);
  const ling = linhas.find((l) => l.item === 'Linguiça');
  assert.equal(ling.ultimaEntrega, null);
  assert.equal(ling.diasSemEntrega, diasEntre('2026-02-17', hoje));
  assert.equal(r.kpis[0].valor, 1); // um empenho em aberto
});

test('entregas por mês', () => {
  const r = gerarRelatorio('entregas-mes', base, semFiltro, hoje);
  const meses = r.tabelas[0].linhas;
  assert.deepEqual(meses.map((m) => m.mes), ['mar/2026', 'abr/2026']);
  assert.equal(meses[1].valor, 6460 + 5000);
  assert.equal(meses[1].acumulado, 17920);
  const so = gerarRelatorio('entregas-mes', base, { de: '2026-04-15' }, hoje);
  assert.equal(so.tabelas[1].linhas.length, 1);
});

test('por empresa e órgão', () => {
  const r = gerarRelatorio('empresa-orgao', base, semFiltro, hoje);
  assert.deepEqual(r.tabelas[0].linhas.map((l) => l.nome), ['Alfa', 'Beta']);
  assert.equal(r.tabelas[0].total.pregoes, 2);
});

test('vigência: informada ou estimada', () => {
  const r = gerarRelatorio('vigencia', base, semFiltro, hoje);
  const [primeira, segunda] = r.tabelas[0].linhas;
  assert.equal(primeira.pregao, '129/2025');
  assert.equal(primeira.vigencia, '2026-12-10');
  assert.equal(primeira.situacao, 'Vencida');
  assert.match(primeira.origem, /Estimada/);
  assert.equal(segunda.origem, 'Informada');
  assert.equal(segunda.situacao, 'Vence em até 90 dias'); // 79 dias
});

test('gráfico de entregas inclui meses sem entrega', () => {
  const r = gerarRelatorio('entregas-mes', base, semFiltro, hoje);
  assert.deepEqual(r.grafico.pontos.map((p) => [p.mes, p.valor]), [['mar/2026', 6460], ['abr/2026', 11460]]);
});
