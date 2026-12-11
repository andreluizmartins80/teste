// Funções puras de números, datas e saldos (sem dependências, testáveis com `npm test`).

const fmtMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtQtd = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const fmtUnit = new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4,
});
const fmtPct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

export const moeda = (v) => fmtMoeda.format(Number(v) || 0);
export const valorUnitario = (v) => fmtUnit.format(Number(v) || 0);
export const qtd = (v) => fmtQtd.format(Number(v) || 0);
export const pct = (v) => (Number.isFinite(v) ? fmtPct.format(v) : '–');

// "2026-05-15" -> "15/05/2026"
export function data(iso) {
  if (!iso) return '';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

// Lê um número digitado no padrão brasileiro: "12,92", "1.234,56", "11700", "1.500".
// Devolve NaN se não for um número válido; null se estiver vazio.
export function lerNumero(texto) {
  let t = String(texto ?? '').trim().replace(/\s|R\$/g, '');
  if (t === '') return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

// Número -> texto para preencher um campo do formulário ("12,92")
export const paraCampo = (v) => (v == null ? '' : String(v).replace('.', ','));

// Arredonda para evitar 0.1 + 0.2 = 0.30000000000000004
const r = (v, casas = 3) => Math.round(v * 10 ** casas) / 10 ** casas;
const soma = (lista, f) => r(lista.reduce((s, x) => s + Number(f(x)), 0));

// Monta os totais e saldos de um pregão a partir das linhas do banco.
// Entrada: { itens, empenhos, empenhoItens, entregas } (só deste pregão)
export function resumoPregao({ itens, empenhos, empenhoItens, entregas }) {
  const porItem = new Map(itens.map((i) => [i.id, i]));

  const linhasEmpenho = empenhoItens.map((ei) => {
    const item = porItem.get(ei.item_id);
    const vu = Number(item?.valor_unitario ?? 0);
    const ents = entregas
      .filter((e) => e.empenho_item_id === ei.id)
      .sort((a, b) => (a.data ?? '').localeCompare(b.data ?? '') || a.created_at.localeCompare(b.created_at))
      .map((e, i) => ({ ...e, ordem: i + 1, valor: r(Number(e.quantidade) * vu, 2) }));
    const quantidade = Number(ei.quantidade);
    const entregue = soma(ents, (e) => e.quantidade);
    const saldo = r(quantidade - entregue);
    return {
      ...ei, item, valorUnitario: vu, quantidade,
      valor: r(quantidade * vu, 2),
      entregas: ents, entregue, valorEntregue: r(entregue * vu, 2),
      saldo, valorSaldo: r(saldo * vu, 2), pctSaldo: quantidade ? saldo / quantidade : NaN,
    };
  });

  const itensCalc = itens.map((i) => {
    const vu = Number(i.valor_unitario);
    const qtdArp = Number(i.qtd_arp);
    const empenhado = soma(linhasEmpenho.filter((l) => l.item_id === i.id), (l) => l.quantidade);
    const saldoArp = r(qtdArp - empenhado);
    return {
      ...i, qtdArp, valorUnitario: vu, valorTotal: r(qtdArp * vu, 2),
      empenhado, saldoArp, valorSaldoArp: r(saldoArp * vu, 2),
      pctSaldoArp: qtdArp ? saldoArp / qtdArp : NaN,
    };
  });

  const empenhosCalc = empenhos.map((e) => {
    const linhas = linhasEmpenho.filter((l) => l.empenho_id === e.id);
    return {
      ...e, linhas,
      valor: soma(linhas, (l) => l.valor),
      valorEntregue: soma(linhas, (l) => l.valorEntregue),
      valorSaldo: soma(linhas, (l) => l.valorSaldo),
    };
  }).sort((a, b) => (a.data ?? '').localeCompare(b.data ?? '') || a.numero.localeCompare(b.numero));

  return {
    itens: itensCalc,
    empenhos: empenhosCalc,
    valorArp: soma(itensCalc, (i) => i.valorTotal),
    valorEmpenhado: soma(empenhosCalc, (e) => e.valor),
    valorEntregue: soma(empenhosCalc, (e) => e.valorEntregue),
    valorSaldoArp: soma(itensCalc, (i) => i.valorSaldoArp),
  };
}
