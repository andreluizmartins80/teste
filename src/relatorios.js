// Relatórios de gestão: funções puras (sem tela), testáveis com `npm test`.
//
// Cada relatório devolve a mesma estrutura, usada pela tela, pelo Excel e pelo PDF:
//   { id, titulo, nota, kpis: [{ rotulo, valor, tipo }], grafico?, tabelas: [
//       { titulo, colunas: [{ titulo, chave, tipo }], linhas: [{...}], total?: {...} } ] }
// tipo: 'texto' | 'data' | 'moeda' | 'unit' (valor unitário) | 'qtd' | 'int' | 'pct'

import { resumoPregao } from './calculos.js';

// Entrega com data depois de hoje = agendada (a vencer), ainda não realizada.
// Entrega sem data conta como realizada.
export const ehAgendada = (dataEntrega, hoje) => Boolean(dataEntrega && hoje && dataEntrega > hoje);

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const somar = (lista, chave) => r2(lista.reduce((s, x) => s + (Number(x[chave]) || 0), 0));
const comparar = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR');
const divisao = (a, b) => (b ? a / b : NaN);

// "2026-05-15" + n dias (sem fuso horário)
const DIA = 86400000;
const emDias = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DIA;
export const diasEntre = (de, ate) => (de && ate ? Math.round(emDias(ate) - emDias(de)) : null);
export function somarAnos(iso, anos) {
  if (!iso) return null;
  const a = +iso.slice(0, 4) + anos;
  const md = iso.slice(5, 10) === '02-29' ? '02-28' : iso.slice(5, 10);
  return `${a}-${md}`;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const nomeMes = (aaaamm) => `${MESES[+aaaamm.slice(5, 7) - 1]}/${aaaamm.slice(0, 4)}`;

// ---------------------------------------------------------------------
// Base: todos os pregões já calculados e "achatados" em linhas
// ---------------------------------------------------------------------
// hoje = "aaaa-mm-dd": separa as entregas realizadas das agendadas
export function montarBase(db, hoje) {
  const base = { hoje, pregoes: [], itens: [], linhas: [], entregas: [] };
  for (const p of db.pregoes) {
    const empenhos = db.empenhos.filter((e) => e.pregao_id === p.id);
    const empenhoItens = db.empenhoItens.filter((ei) => ei.pregao_id === p.id);
    const ids = new Set(empenhoItens.map((ei) => ei.id));
    const r = resumoPregao({
      itens: db.itens.filter((i) => i.pregao_id === p.id),
      empenhos,
      empenhoItens,
      entregas: db.entregas.filter((e) => ids.has(e.empenho_item_id)),
    });
    const pregao = { ...p, resumo: r, valorRealizado: 0, valorAgendado: 0 };
    base.pregoes.push(pregao);
    for (const i of r.itens) base.itens.push({ ...i, pregao });
    for (const e of r.empenhos) {
      for (const l of e.linhas) {
        const realizadas = l.entregas.filter((x) => !ehAgendada(x.data, hoje));
        const agendadas = l.entregas.filter((x) => ehAgendada(x.data, hoje));
        const realizado = r3(realizadas.reduce((s, x) => s + Number(x.quantidade), 0));
        const agendado = r3(agendadas.reduce((s, x) => s + Number(x.quantidade), 0));
        const aEntregar = r3(l.quantidade - realizado);
        const linha = {
          ...l, empenho: e, pregao, realizadas, realizado, agendado, aEntregar,
          valorRealizado: r2(realizado * l.valorUnitario), valorAgendado: r2(agendado * l.valorUnitario),
          valorAEntregar: r2(aEntregar * l.valorUnitario),
        };
        base.linhas.push(linha);
        pregao.valorRealizado = r2(pregao.valorRealizado + linha.valorRealizado);
        pregao.valorAgendado = r2(pregao.valorAgendado + linha.valorAgendado);
        for (const ent of l.entregas) {
          base.entregas.push({ ...ent, linha: l, empenho: e, pregao, agendada: ehAgendada(ent.data, hoje) });
        }
      }
    }
    pregao.valorAEntregar = r2(r.valorEmpenhado - pregao.valorRealizado);
  }
  return base;
}

// Filtros: { empresa, orgao, pregaoId, de, ate } (de/ate = "aaaa-mm-dd" ou vazio)
const doPregao = (p, f) => (!f.empresa || p.empresa === f.empresa)
  && (!f.orgao || p.orgao === f.orgao)
  && (!f.pregaoId || p.id === f.pregaoId);
// Sem data: entra quando não há período escolhido
const noPeriodo = (iso, f) => (!f.de && !f.ate) || (iso && (!f.de || iso >= f.de) && (!f.ate || iso <= f.ate));

export function descreverFiltros(f, base) {
  const partes = [];
  if (f.empresa) partes.push(`Empresa: ${f.empresa}`);
  if (f.orgao) partes.push(`Órgão: ${f.orgao}`);
  if (f.pregaoId) {
    const p = base.pregoes.find((x) => x.id === f.pregaoId);
    if (p) partes.push(`Pregão: ${p.numero}`);
  }
  const d = (iso) => iso.split('-').reverse().join('/');
  if (f.de && f.ate) partes.push(`Período: ${d(f.de)} a ${d(f.ate)}`);
  else if (f.de) partes.push(`Período: a partir de ${d(f.de)}`);
  else if (f.ate) partes.push(`Período: até ${d(f.ate)}`);
  return partes.length ? partes.join(' · ') : 'Sem filtros (todos os dados)';
}

// ---------------------------------------------------------------------
// 1. Resumo geral
// ---------------------------------------------------------------------
function resumoGeral(base, f) {
  const pregoes = base.pregoes.filter((p) => doPregao(p, f) && noPeriodo(p.data, f));
  const valorArp = somar(pregoes.map((p) => p.resumo), 'valorArp');
  const empenhado = somar(pregoes.map((p) => p.resumo), 'valorEmpenhado');
  const entregue = somar(pregoes, 'valorRealizado');
  const agendado = somar(pregoes, 'valorAgendado');
  const aEntregar = somar(pregoes, 'valorAEntregar');
  const saldoArp = somar(pregoes.map((p) => p.resumo), 'valorSaldoArp');
  const empenhos = pregoes.reduce((s, p) => s + p.resumo.empenhos.length, 0);
  return {
    id: 'resumo',
    titulo: 'Resumo geral',
    nota: 'O período considera a data do pregão. Entregue = entregas com data até hoje; agendado = entregas com data futura. '
      + 'A entregar = empenhado menos o já entregue. Execução = quanto da ARP já foi empenhado.',
    kpis: [
      { rotulo: 'Pregões', valor: pregoes.length, tipo: 'int' },
      { rotulo: 'Empenhos', valor: empenhos, tipo: 'int' },
      { rotulo: 'Valor das ARPs', valor: valorArp, tipo: 'moeda' },
      { rotulo: 'Empenhado', valor: empenhado, tipo: 'moeda' },
      { rotulo: 'Entregue', valor: entregue, tipo: 'moeda' },
      { rotulo: 'Agendado (entregas a vencer)', valor: agendado, tipo: 'moeda' },
      { rotulo: 'A entregar (saldo dos empenhos)', valor: aEntregar, tipo: 'moeda' },
      { rotulo: 'Saldo das ARPs (a empenhar)', valor: saldoArp, tipo: 'moeda' },
      { rotulo: 'Execução da ARP', valor: divisao(empenhado, valorArp), tipo: 'pct' },
    ],
    tabelas: [{
      titulo: 'Pregões',
      colunas: [
        { titulo: 'Pregão', chave: 'numero' }, { titulo: 'Data', chave: 'data', tipo: 'data' },
        { titulo: 'Empresa', chave: 'empresa' }, { titulo: 'Órgão', chave: 'orgao' },
        { titulo: 'Valor da ARP', chave: 'valorArp', tipo: 'moeda' },
        { titulo: 'Empenhado', chave: 'empenhado', tipo: 'moeda' },
        { titulo: 'Entregue', chave: 'entregue', tipo: 'moeda' },
        { titulo: 'Agendado', chave: 'agendado', tipo: 'moeda' },
        { titulo: 'A entregar', chave: 'aEntregar', tipo: 'moeda' },
        { titulo: 'Saldo da ARP', chave: 'saldoArp', tipo: 'moeda' },
        { titulo: 'Execução', chave: 'execucao', tipo: 'pct' },
      ],
      linhas: pregoes
        .map((p) => ({
          numero: p.numero, data: p.data, empresa: p.empresa, orgao: p.orgao,
          valorArp: p.resumo.valorArp, empenhado: p.resumo.valorEmpenhado,
          entregue: p.valorRealizado, agendado: p.valorAgendado, aEntregar: p.valorAEntregar,
          saldoArp: p.resumo.valorSaldoArp,
          execucao: divisao(p.resumo.valorEmpenhado, p.resumo.valorArp),
        }))
        .sort((a, b) => comparar(b.data, a.data) || comparar(a.empresa, b.empresa)),
      total: {
        numero: 'Total', valorArp, empenhado, entregue, agendado, aEntregar, saldoArp,
        execucao: divisao(empenhado, valorArp),
      },
    }],
  };
}

// ---------------------------------------------------------------------
// 2. Saldo da ARP por item
// ---------------------------------------------------------------------
function saldoArpPorItem(base, f) {
  const itens = base.itens
    .filter((i) => doPregao(i.pregao, f) && noPeriodo(i.pregao.data, f))
    .sort((a, b) => comparar(a.pregao.empresa, b.pregao.empresa) || comparar(a.pregao.orgao, b.pregao.orgao)
      || comparar(a.pregao.numero, b.pregao.numero) || comparar(a.descricao, b.descricao));
  const linhas = itens.map((i) => ({
    empresa: i.pregao.empresa, orgao: i.pregao.orgao, pregao: i.pregao.numero, item: i.descricao,
    qtdArp: i.qtdArp, valorUnitario: i.valorUnitario, valorArp: i.valorTotal,
    empenhado: i.empenhado, consumo: divisao(i.empenhado, i.qtdArp),
    saldo: i.saldoArp, valorSaldo: i.valorSaldoArp,
  }));
  return {
    id: 'saldo-arp',
    titulo: 'Saldo da ARP por item',
    nota: 'Quanto de cada item da ARP ainda pode ser empenhado. O período considera a data do pregão.',
    kpis: [
      { rotulo: 'Itens', valor: linhas.length, tipo: 'int' },
      { rotulo: 'Itens esgotados', valor: linhas.filter((l) => l.saldo <= 0).length, tipo: 'int' },
      { rotulo: 'Itens com mais de 80% empenhado', valor: linhas.filter((l) => l.consumo >= 0.8 && l.saldo > 0).length, tipo: 'int' },
      { rotulo: 'Saldo a empenhar', valor: somar(linhas, 'valorSaldo'), tipo: 'moeda' },
    ],
    tabelas: [{
      titulo: 'Itens',
      colunas: [
        { titulo: 'Empresa', chave: 'empresa' }, { titulo: 'Órgão', chave: 'orgao' },
        { titulo: 'Pregão', chave: 'pregao' }, { titulo: 'Item', chave: 'item' },
        { titulo: 'Qtd ARP', chave: 'qtdArp', tipo: 'qtd' },
        { titulo: 'Valor unitário', chave: 'valorUnitario', tipo: 'unit' },
        { titulo: 'Valor da ARP', chave: 'valorArp', tipo: 'moeda' },
        { titulo: 'Empenhado', chave: 'empenhado', tipo: 'qtd' },
        { titulo: '% empenhado', chave: 'consumo', tipo: 'pct' },
        { titulo: 'Saldo (qtd)', chave: 'saldo', tipo: 'qtd' },
        { titulo: 'Saldo (R$)', chave: 'valorSaldo', tipo: 'moeda' },
      ],
      linhas,
      total: { empresa: 'Total', valorArp: somar(linhas, 'valorArp'), valorSaldo: somar(linhas, 'valorSaldo') },
    }],
  };
}

// ---------------------------------------------------------------------
// 3. Empenhos com saldo a entregar
// ---------------------------------------------------------------------
function empenhosAEntregar(base, f, hoje) {
  const linhas = base.linhas
    .filter((l) => l.aEntregar > 0 && doPregao(l.pregao, f) && noPeriodo(l.empenho.data, f))
    .map((l) => {
      const ultima = l.realizadas.reduce((m, e) => (e.data && e.data > (m ?? '') ? e.data : m), null);
      const proxima = l.entregas.filter((e) => ehAgendada(e.data, hoje))
        .reduce((m, e) => (m == null || e.data < m ? e.data : m), null);
      return {
        empresa: l.pregao.empresa, orgao: l.pregao.orgao, pregao: l.pregao.numero,
        empenho: l.empenho.numero, data: l.empenho.data, dias: diasEntre(l.empenho.data, hoje),
        item: l.item?.descricao ?? '(item excluído)', quantidade: l.quantidade, entregue: l.realizado,
        agendado: l.agendado, saldo: l.aEntregar, pctSaldo: l.quantidade ? l.aEntregar / l.quantidade : NaN,
        valorSaldo: l.valorAEntregar, semAgenda: r3(l.aEntregar - l.agendado),
        ultimaEntrega: ultima, proximaEntrega: proxima, diasSemEntrega: diasEntre(ultima ?? l.empenho.data, hoje),
      };
    })
    .sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1) || comparar(a.empresa, b.empresa));
  const empenhos = new Set(linhas.map((l) => `${l.empresa}|${l.orgao}|${l.pregao}|${l.empenho}`));
  return {
    id: 'a-entregar',
    titulo: 'Empenhos com saldo a entregar',
    nota: 'Itens de empenho que ainda têm quantidade a entregar, do empenho mais antigo para o mais novo. '
      + 'O período considera a data do empenho. Entregue = entregas com data até hoje; agendado = entregas com data futura; '
      + '"Sem agenda" = saldo que ainda não tem entrega marcada. "Dias parado" conta desde a última entrega realizada '
      + '(ou desde o empenho, se nunca houve entrega).',
    kpis: [
      { rotulo: 'Empenhos em aberto', valor: empenhos.size, tipo: 'int' },
      { rotulo: 'Valor a entregar', valor: somar(linhas, 'valorSaldo'), tipo: 'moeda' },
      { rotulo: 'Sem nenhuma entrega', valor: linhas.filter((l) => !l.entregue).length, tipo: 'int', sufixo: 'item(ns)' },
      { rotulo: 'Saldo sem entrega agendada', valor: linhas.filter((l) => l.semAgenda > 0).length, tipo: 'int', sufixo: 'item(ns)' },
      { rotulo: 'Parados há mais de 30 dias', valor: linhas.filter((l) => l.diasSemEntrega > 30).length, tipo: 'int', sufixo: 'item(ns)' },
    ],
    tabelas: [{
      titulo: 'Saldo a entregar',
      colunas: [
        { titulo: 'Empresa', chave: 'empresa' }, { titulo: 'Órgão', chave: 'orgao' },
        { titulo: 'Pregão', chave: 'pregao' }, { titulo: 'Empenho', chave: 'empenho' },
        { titulo: 'Data', chave: 'data', tipo: 'data' }, { titulo: 'Item', chave: 'item' },
        { titulo: 'Qtd empenho', chave: 'quantidade', tipo: 'qtd' },
        { titulo: 'Entregue', chave: 'entregue', tipo: 'qtd' },
        { titulo: 'Saldo', chave: 'saldo', tipo: 'qtd' }, { titulo: 'Saldo (R$)', chave: 'valorSaldo', tipo: 'moeda' },
        { titulo: 'Agendado', chave: 'agendado', tipo: 'qtd' },
        { titulo: 'Sem agenda', chave: 'semAgenda', tipo: 'qtd' },
        { titulo: 'Próxima entrega', chave: 'proximaEntrega', tipo: 'data' },
        { titulo: 'Última entrega', chave: 'ultimaEntrega', tipo: 'data' },
        { titulo: 'Dias parado', chave: 'diasSemEntrega', tipo: 'int' },
      ],
      linhas,
      total: { empresa: 'Total', valorSaldo: somar(linhas, 'valorSaldo') },
    }],
  };
}

// ---------------------------------------------------------------------
// 4. Entregas por mês
// ---------------------------------------------------------------------
function entregasPorMes(base, f) {
  const entregas = base.entregas
    .filter((e) => !e.agendada && doPregao(e.pregao, f) && noPeriodo(e.data, f))
    .sort((a, b) => comparar(a.data, b.data));
  const porMes = new Map();
  for (const e of entregas) {
    const mes = e.data ? e.data.slice(0, 7) : 'sem data';
    const m = porMes.get(mes) ?? { mes, entregas: 0, valor: 0, empenhos: new Set() };
    m.entregas += 1;
    m.valor = r2(m.valor + e.valor);
    m.empenhos.add(e.empenho.id);
    porMes.set(mes, m);
  }
  let acumulado = 0;
  const meses = [...porMes.values()]
    .sort((a, b) => (a.mes === 'sem data') - (b.mes === 'sem data') || comparar(a.mes, b.mes))
    .map((m) => {
      acumulado = r2(acumulado + m.valor);
      return {
        mes: m.mes === 'sem data' ? 'Sem data' : nomeMes(m.mes),
        entregas: m.entregas, empenhos: m.empenhos.size, valor: m.valor, acumulado,
      };
    });
  const total = somar(entregas, 'valor');
  const comData = meses.filter((m) => m.mes !== 'Sem data');
  return {
    id: 'entregas-mes',
    titulo: 'Entregas por mês',
    nota: 'Valor entregue em cada mês (quantidade × valor unitário do item), só entregas com data até hoje; '
      + 'as de data futura estão em "Entregas a vencer". O período considera a data da entrega.',
    kpis: [
      { rotulo: 'Entregas', valor: entregas.length, tipo: 'int' },
      { rotulo: 'Valor entregue', valor: total, tipo: 'moeda' },
      { rotulo: 'Média nos meses com entrega', valor: comData.length ? r2(somar(comData, 'valor') / comData.length) : 0, tipo: 'moeda' },
    ],
    grafico: { titulo: 'Valor entregue por mês', rotulo: 'mes', valor: 'valor', pontos: mesesContinuos(porMes) },
    tabelas: [
      {
        titulo: 'Por mês',
        colunas: [
          { titulo: 'Mês', chave: 'mes' }, { titulo: 'Entregas', chave: 'entregas', tipo: 'int' },
          { titulo: 'Empenhos atendidos', chave: 'empenhos', tipo: 'int' },
          { titulo: 'Valor entregue', chave: 'valor', tipo: 'moeda' },
          { titulo: 'Acumulado', chave: 'acumulado', tipo: 'moeda' },
        ],
        linhas: meses,
        total: { mes: 'Total', entregas: entregas.length, valor: total },
      },
      {
        titulo: 'Entregas',
        colunas: [
          { titulo: 'Data', chave: 'data', tipo: 'data' }, { titulo: 'Empresa', chave: 'empresa' },
          { titulo: 'Órgão', chave: 'orgao' }, { titulo: 'Pregão', chave: 'pregao' },
          { titulo: 'Empenho', chave: 'empenho' }, { titulo: 'Item', chave: 'item' },
          { titulo: 'Quantidade', chave: 'quantidade', tipo: 'qtd' },
          { titulo: 'Valor unitário', chave: 'valorUnitario', tipo: 'unit' },
          { titulo: 'Valor', chave: 'valor', tipo: 'moeda' },
        ],
        linhas: entregas.map((e) => ({
          data: e.data, empresa: e.pregao.empresa, orgao: e.pregao.orgao, pregao: e.pregao.numero,
          empenho: e.empenho.numero, item: e.linha.item?.descricao ?? '(item excluído)',
          quantidade: Number(e.quantidade), valorUnitario: e.linha.valorUnitario, valor: e.valor,
        })),
        total: { data: 'Total', valor: total },
      },
    ],
  };
}

// ---------------------------------------------------------------------
// 4b. Entregas a vencer (agendadas para depois de hoje)
// ---------------------------------------------------------------------
function entregasAVencer(base, f, hoje) {
  const entregas = base.entregas
    .filter((e) => e.agendada && doPregao(e.pregao, f) && noPeriodo(e.data, f))
    .sort((a, b) => comparar(a.data, b.data) || comparar(a.pregao.empresa, b.pregao.empresa));
  const linhas = entregas.map((e) => ({
    data: e.data, dias: diasEntre(hoje, e.data), empresa: e.pregao.empresa, orgao: e.pregao.orgao,
    pregao: e.pregao.numero, empenho: e.empenho.numero, item: e.linha.item?.descricao ?? '(item excluído)',
    quantidade: Number(e.quantidade), valorUnitario: e.linha.valorUnitario, valor: e.valor,
  }));
  const ate = (dias) => linhas.filter((l) => l.dias <= dias);
  const porMes = new Map();
  for (const l of linhas) {
    const mes = l.data.slice(0, 7);
    const m = porMes.get(mes) ?? { mes: nomeMes(mes), entregas: 0, valor: 0 };
    m.entregas += 1;
    m.valor = r2(m.valor + l.valor);
    porMes.set(mes, m);
  }
  const total = somar(linhas, 'valor');
  return {
    id: 'a-vencer',
    titulo: 'Entregas a vencer',
    nota: 'Entregas já lançadas com data depois de hoje, ou seja, agendadas e ainda não realizadas, da mais próxima '
      + 'para a mais distante. Quando a data chegar, elas passam a contar como entregues. O período considera a data da entrega.',
    kpis: [
      { rotulo: 'Entregas agendadas', valor: linhas.length, tipo: 'int' },
      { rotulo: 'Valor agendado', valor: total, tipo: 'moeda' },
      { rotulo: 'Nos próximos 7 dias', valor: somar(ate(7), 'valor'), tipo: 'moeda', sufixo: `(${ate(7).length})` },
      { rotulo: 'Nos próximos 30 dias', valor: somar(ate(30), 'valor'), tipo: 'moeda', sufixo: `(${ate(30).length})` },
    ],
    tabelas: [
      {
        titulo: 'Entregas agendadas',
        colunas: [
          { titulo: 'Data prevista', chave: 'data', tipo: 'data' }, { titulo: 'Faltam (dias)', chave: 'dias', tipo: 'int' },
          { titulo: 'Empresa', chave: 'empresa' }, { titulo: 'Órgão', chave: 'orgao' },
          { titulo: 'Pregão', chave: 'pregao' }, { titulo: 'Empenho', chave: 'empenho' },
          { titulo: 'Item', chave: 'item' }, { titulo: 'Quantidade', chave: 'quantidade', tipo: 'qtd' },
          { titulo: 'Valor unitário', chave: 'valorUnitario', tipo: 'unit' },
          { titulo: 'Valor', chave: 'valor', tipo: 'moeda' },
        ],
        linhas,
        total: { data: 'Total', valor: total },
      },
      {
        titulo: 'Por mês',
        colunas: [
          { titulo: 'Mês', chave: 'mes' }, { titulo: 'Entregas', chave: 'entregas', tipo: 'int' },
          { titulo: 'Valor agendado', chave: 'valor', tipo: 'moeda' },
        ],
        linhas: [...porMes.values()],
        total: { mes: 'Total', entregas: linhas.length, valor: total },
      },
    ],
  };
}

// Para o gráfico: todos os meses entre o primeiro e o último, inclusive os sem entrega (valor 0)
function mesesContinuos(porMes) {
  const chaves = [...porMes.keys()].filter((k) => k !== 'sem data').sort();
  if (!chaves.length) return [];
  const pontos = [];
  let [a, m] = chaves[0].split('-').map(Number);
  const fim = chaves.at(-1);
  for (let i = 0; i < 120; i++) {
    const k = `${a}-${String(m).padStart(2, '0')}`;
    pontos.push({ mes: nomeMes(k), valor: porMes.get(k)?.valor ?? 0 });
    if (k >= fim) break;
    m += 1;
    if (m > 12) { m = 1; a += 1; }
  }
  return pontos;
}

// ---------------------------------------------------------------------
// 5. Valores por empresa e por órgão
// ---------------------------------------------------------------------
function agrupar(pregoes, chave) {
  const grupos = new Map();
  for (const p of pregoes) {
    const g = grupos.get(p[chave]) ?? { nome: p[chave], pregoes: 0, valorArp: 0, empenhado: 0, entregue: 0, agendado: 0, aEntregar: 0, saldoArp: 0 };
    g.pregoes += 1;
    g.valorArp = r2(g.valorArp + p.resumo.valorArp);
    g.empenhado = r2(g.empenhado + p.resumo.valorEmpenhado);
    g.entregue = r2(g.entregue + p.valorRealizado);
    g.agendado = r2(g.agendado + p.valorAgendado);
    g.aEntregar = r2(g.aEntregar + p.valorAEntregar);
    g.saldoArp = r2(g.saldoArp + p.resumo.valorSaldoArp);
    grupos.set(p[chave], g);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, execucao: divisao(g.empenhado, g.valorArp) }))
    .sort((a, b) => b.valorArp - a.valorArp || comparar(a.nome, b.nome));
}

function porEmpresaEOrgao(base, f) {
  const pregoes = base.pregoes.filter((p) => doPregao(p, f) && noPeriodo(p.data, f));
  const colunas = (nome) => [
    { titulo: nome, chave: 'nome' }, { titulo: 'Pregões', chave: 'pregoes', tipo: 'int' },
    { titulo: 'Valor das ARPs', chave: 'valorArp', tipo: 'moeda' },
    { titulo: 'Empenhado', chave: 'empenhado', tipo: 'moeda' },
    { titulo: 'Entregue', chave: 'entregue', tipo: 'moeda' },
    { titulo: 'Agendado', chave: 'agendado', tipo: 'moeda' },
    { titulo: 'A entregar', chave: 'aEntregar', tipo: 'moeda' },
    { titulo: 'Saldo da ARP', chave: 'saldoArp', tipo: 'moeda' },
    { titulo: 'Execução', chave: 'execucao', tipo: 'pct' },
  ];
  const total = (linhas) => {
    const t = { nome: 'Total' };
    for (const k of ['valorArp', 'empenhado', 'entregue', 'agendado', 'aEntregar', 'saldoArp']) t[k] = somar(linhas, k);
    t.pregoes = linhas.reduce((s, l) => s + l.pregoes, 0);
    t.execucao = divisao(t.empenhado, t.valorArp);
    return t;
  };
  const empresas = agrupar(pregoes, 'empresa');
  const orgaos = agrupar(pregoes, 'orgao');
  return {
    id: 'empresa-orgao',
    titulo: 'Valores por empresa e órgão',
    nota: 'Totais somados por empresa e por órgão, do maior valor de ARP para o menor. O período considera a data do pregão.',
    kpis: [
      { rotulo: 'Empresas', valor: empresas.length, tipo: 'int' },
      { rotulo: 'Órgãos', valor: orgaos.length, tipo: 'int' },
      { rotulo: 'Valor das ARPs', valor: total(empresas).valorArp, tipo: 'moeda' },
    ],
    tabelas: [
      { titulo: 'Por empresa', colunas: colunas('Empresa'), linhas: empresas, total: total(empresas) },
      { titulo: 'Por órgão', colunas: colunas('Órgão'), linhas: orgaos, total: total(orgaos) },
    ],
  };
}

// ---------------------------------------------------------------------
// 6. Vigência das ARPs
// ---------------------------------------------------------------------
export function situacaoVigencia(dias) {
  if (dias == null) return 'Sem data';
  if (dias < 0) return 'Vencida';
  if (dias <= 30) return 'Vence em até 30 dias';
  if (dias <= 90) return 'Vence em até 90 dias';
  return 'Vigente';
}

function vigencia(base, f, hoje) {
  const pregoes = base.pregoes.filter((p) => doPregao(p, f));
  const linhas = pregoes.map((p) => {
    const informada = Boolean(p.vigencia_arp);
    const ate = p.vigencia_arp || somarAnos(p.data, 1);
    const dias = diasEntre(hoje, ate);
    return {
      empresa: p.empresa, orgao: p.orgao, pregao: p.numero, data: p.data, vigencia: ate,
      origem: informada ? 'Informada' : (ate ? 'Estimada (pregão + 1 ano)' : '–'),
      dias, situacao: situacaoVigencia(dias), saldoArp: p.resumo.valorSaldoArp,
      execucao: divisao(p.resumo.valorEmpenhado, p.resumo.valorArp),
    };
  })
    .filter((l) => noPeriodo(l.vigencia, f))
    .sort((a, b) => (a.dias ?? Infinity) - (b.dias ?? Infinity) || comparar(a.empresa, b.empresa));
  const emRisco = linhas.filter((l) => l.dias != null && l.dias >= 0 && l.dias <= 90);
  return {
    id: 'vigencia',
    titulo: 'Vigência das ARPs',
    nota: 'ARPs que vencem primeiro aparecem no topo. Quando a vigência não foi informada no pregão, '
      + 'o app estima 1 ano a partir da data do pregão. O período considera a data de vencimento.',
    kpis: [
      { rotulo: 'Vencidas', valor: linhas.filter((l) => l.dias != null && l.dias < 0).length, tipo: 'int' },
      { rotulo: 'Vencem em até 90 dias', valor: emRisco.length, tipo: 'int' },
      { rotulo: 'Saldo a empenhar nelas', valor: somar(emRisco, 'saldoArp'), tipo: 'moeda' },
    ],
    tabelas: [{
      titulo: 'ARPs',
      colunas: [
        { titulo: 'Empresa', chave: 'empresa' }, { titulo: 'Órgão', chave: 'orgao' },
        { titulo: 'Pregão', chave: 'pregao' }, { titulo: 'Data do pregão', chave: 'data', tipo: 'data' },
        { titulo: 'Vigência até', chave: 'vigencia', tipo: 'data' }, { titulo: 'Origem', chave: 'origem' },
        { titulo: 'Dias restantes', chave: 'dias', tipo: 'int' }, { titulo: 'Situação', chave: 'situacao' },
        { titulo: 'Saldo da ARP', chave: 'saldoArp', tipo: 'moeda' },
        { titulo: 'Execução', chave: 'execucao', tipo: 'pct' },
      ],
      linhas,
      total: { empresa: 'Total', saldoArp: somar(linhas, 'saldoArp') },
    }],
  };
}

// ---------------------------------------------------------------------
export const RELATORIOS = [
  { id: 'resumo', nome: 'Resumo geral', gerar: resumoGeral },
  { id: 'saldo-arp', nome: 'Saldo da ARP por item', gerar: saldoArpPorItem },
  { id: 'a-entregar', nome: 'Empenhos a entregar', gerar: empenhosAEntregar },
  { id: 'entregas-mes', nome: 'Entregas por mês', gerar: entregasPorMes },
  { id: 'a-vencer', nome: 'Entregas a vencer', gerar: entregasAVencer },
  { id: 'empresa-orgao', nome: 'Por empresa e órgão', gerar: porEmpresaEOrgao },
  { id: 'vigencia', nome: 'Vigência das ARPs', gerar: vigencia },
];

// hoje = "aaaa-mm-dd" (data local)
export function gerarRelatorio(id, base, filtros, hoje) {
  const rel = RELATORIOS.find((x) => x.id === id) ?? RELATORIOS[0];
  return rel.gerar(base, filtros, hoje);
}
