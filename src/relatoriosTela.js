// Tela de relatórios: filtros, tabelas, gráfico e exportação (Excel e PDF).
import { moeda, valorUnitario, qtd, pct, data as fmtData } from './calculos.js';
import { RELATORIOS, montarBase, gerarRelatorio, descreverFiltros } from './relatorios.js';

const $ = (sel) => document.querySelector(sel);
const comparar = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR');
const hojeIso = () => new Date().toLocaleDateString('sv-SE'); // aaaa-mm-dd, data local

let obterDb = () => null;
let relatorioAtual = 'resumo';
let ultimo = null; // { rel, filtrosTexto } do que está na tela

export function formatar(valor, tipo) {
  if (valor == null || valor === '') return '';
  switch (tipo) {
    case 'moeda': return moeda(valor);
    case 'unit': return valorUnitario(valor);
    case 'qtd': return qtd(valor);
    case 'int': return Number.isFinite(valor) ? qtd(valor) : '';
    case 'pct': return pct(valor);
    case 'data': return /^\d{4}-\d{2}-\d{2}/.test(valor) ? fmtData(valor) : String(valor);
    default: return String(valor);
  }
}
const ehNumero = (tipo) => ['moeda', 'unit', 'qtd', 'int', 'pct'].includes(tipo);

function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else e[k] = v;
  }
  e.append(...filhos.filter((f) => f != null));
  return e;
}

function filtros() {
  const f = $('#form-filtros').elements;
  return {
    empresa: f.empresa.value, orgao: f.orgao.value, pregaoId: f.pregao.value,
    de: f.de.value, ate: f.ate.value,
  };
}

// Listas de opções: cada filtro só mostra o que combina com os outros
function preencherOpcoes(base) {
  const f = $('#form-filtros').elements;
  const atual = filtros();
  const opcoes = (select, valores, rotuloTodos, rotulo = (v) => v) => {
    const anterior = select.value;
    select.replaceChildren(el('option', { value: '', textContent: rotuloTodos }),
      ...valores.map((v) => el('option', { value: v.valor ?? v, textContent: rotulo(v) })));
    select.value = [...select.options].some((o) => o.value === anterior) ? anterior : '';
  };
  const ps = base.pregoes;
  opcoes(f.empresa, [...new Set(ps.filter((p) => !atual.orgao || p.orgao === atual.orgao).map((p) => p.empresa))].sort(comparar), 'Todas');
  opcoes(f.orgao, [...new Set(ps.filter((p) => !atual.empresa || p.empresa === atual.empresa).map((p) => p.orgao))].sort(comparar), 'Todos');
  opcoes(f.pregao, ps
    .filter((p) => (!atual.empresa || p.empresa === atual.empresa) && (!atual.orgao || p.orgao === atual.orgao))
    .sort((a, b) => comparar(a.numero, b.numero))
    .map((p) => ({ valor: p.id, texto: `${p.numero} · ${p.orgao}` })), 'Todos', (v) => v.texto);
}

export function iniciarRelatorios(fn) {
  obterDb = fn;
  $('#rel-abas').replaceChildren(...RELATORIOS.map((r) => el('button', {
    type: 'button', textContent: r.nome, className: 'aba', value: r.id,
  })));
  $('#rel-abas').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    relatorioAtual = b.value;
    renderizarRelatorios();
  });
  $('#form-filtros').addEventListener('change', renderizarRelatorios);
  $('#form-filtros').addEventListener('reset', () => setTimeout(renderizarRelatorios, 0));
  $('#btn-excel').addEventListener('click', () => exportar('excel'));
  $('#btn-pdf').addEventListener('click', () => exportar('pdf'));
}

export function renderizarRelatorios() {
  const db = obterDb();
  if (!db) return;
  const base = montarBase(db, hojeIso());
  preencherOpcoes(base);
  const f = filtros();
  const rel = gerarRelatorio(relatorioAtual, base, f, hojeIso());
  ultimo = { rel, filtrosTexto: descreverFiltros(f, base) };

  for (const b of $('#rel-abas').children) b.setAttribute('aria-pressed', String(b.value === rel.id));

  const caixa = $('#rel-conteudo');
  caixa.replaceChildren(
    el('div', { class: 'cabecalho' },
      el('div', {},
        el('h2', { textContent: rel.titulo }),
        el('p', { class: 'sutil', textContent: rel.nota }),
        el('p', { class: 'sutil filtros-ativos', textContent: ultimo.filtrosTexto }))),
    el('div', { class: 'totais kpis' }, ...rel.kpis.map((k) => el('div', {},
      el('span', { textContent: k.rotulo }),
      el('strong', { textContent: formatar(k.valor, k.tipo) + (k.sufixo ? ` ${k.sufixo}` : '') })))),
  );
  if (rel.grafico) caixa.append(grafico(rel.grafico));
  for (const t of rel.tabelas) caixa.append(tabela(t));
}

function tabela(t) {
  const cab = el('tr', {}, ...t.colunas.map((c) => el('th', { textContent: c.titulo, class: ehNumero(c.tipo) ? 'num' : '' })));
  const corpo = el('tbody');
  for (const linha of t.linhas) {
    corpo.append(el('tr', {}, ...t.colunas.map((c) => {
      const v = linha[c.chave];
      let classe = ehNumero(c.tipo) ? 'num' : '';
      if (/saldo/i.test(c.chave) && typeof v === 'number') classe += v < 0 ? ' negativo' : v === 0 ? ' zerado' : '';
      if (c.chave === 'situacao') classe += ` situacao s-${String(v).split(' ')[0].toLowerCase()}`;
      return el('td', { textContent: formatar(v, c.tipo), class: classe.trim() });
    })));
  }
  if (!t.linhas.length) {
    corpo.append(el('tr', {}, el('td', { colSpan: t.colunas.length, class: 'sutil', textContent: 'Nada encontrado com estes filtros.' })));
  }
  const partes = [el('thead', {}, cab), corpo];
  if (t.total && t.linhas.length) {
    partes.push(el('tfoot', {}, el('tr', {}, ...t.colunas.map((c) => el('td', {
      textContent: formatar(t.total[c.chave], c.tipo), class: ehNumero(c.tipo) ? 'num' : '',
    })))));
  }
  return el('section', { class: 'rel-tabela' },
    t.titulo ? el('h3', { textContent: `${t.titulo} (${t.linhas.length})` }) : null,
    el('div', { class: 'tabela-wrap' }, el('table', {}, ...partes)));
}

// Gráfico de barras (uma série): valor por mês. A tabela abaixo traz os mesmos números.
function grafico(g) {
  const caixa = el('section', { class: 'rel-grafico cartao' }, el('h3', { textContent: g.titulo }));
  if (!g.pontos.length) {
    caixa.append(el('p', { class: 'sutil', textContent: 'Nenhuma entrega com data neste filtro.' }));
    return caixa;
  }
  const max = Math.max(...g.pontos.map((p) => p[g.valor]), 0) || 1;
  const ALTURA = 170; // px da barra mais alta
  const barras = el('div', { class: 'barras', role: 'img', ariaLabel: g.titulo });
  for (const p of g.pontos) {
    const v = p[g.valor];
    const barra = el('div', { class: 'barra-col', title: `${p[g.rotulo]}: ${moeda(v)}` },
      el('div', { class: 'barra-area' },
        el('span', { class: 'barra-valor', textContent: v ? moedaCurta(v) : '' }),
        el('div', { class: 'barra' })),
      el('span', { class: 'barra-rotulo', textContent: p[g.rotulo] }));
    barra.querySelector('.barra').style.height = `${v > 0 ? Math.max((v / max) * ALTURA, 2) : 0}px`;
    barras.append(barra);
  }
  caixa.append(barras);
  return caixa;
}
const fmtCurto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const moedaCurta = (v) => `R$ ${fmtCurto.format(v)}`;

// ---------------- Exportação ----------------
function nomeArquivo(rel, ext) {
  const slug = rel.titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `${slug}-${hojeIso()}.${ext}`;
}

async function exportar(formato) {
  if (!ultimo) return;
  const botao = formato === 'excel' ? $('#btn-excel') : $('#btn-pdf');
  const texto = botao.textContent;
  botao.disabled = true;
  botao.textContent = 'Gerando…';
  try {
    if (formato === 'excel') await exportarExcel(ultimo);
    else await exportarPdf(ultimo);
  } catch (erro) {
    console.error(erro);
    alert('Não foi possível gerar o arquivo: ' + (erro?.message ?? erro));
  } finally {
    botao.disabled = false;
    botao.textContent = texto;
  }
}

const FORMATOS_EXCEL = {
  moeda: '"R$" #,##0.00', unit: '"R$" #,##0.00##', pct: '0.0%', int: '#,##0', data: 'dd/mm/yyyy',
};
function celulaExcel(v, tipo, extra = {}) {
  if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return null;
  if (tipo === 'data' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    const [a, m, d] = v.split('-').map(Number);
    return { value: new Date(Date.UTC(a, m - 1, d)), type: Date, format: FORMATOS_EXCEL.data, ...extra };
  }
  if (ehNumero(tipo) && typeof v === 'number') {
    const format = tipo === 'qtd' ? (Number.isInteger(v) ? '#,##0' : '#,##0.000') : FORMATOS_EXCEL[tipo];
    return { value: Number(v), type: Number, format, ...extra };
  }
  return { value: String(v), type: String, ...extra };
}

async function exportarExcel({ rel, filtrosTexto }) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const negrito = { fontWeight: 'bold' };
  const folhas = rel.tabelas.map((t, i) => {
    const linhas = [
      [{ value: rel.titulo, fontWeight: 'bold', fontSize: 14 }],
      [{ value: filtrosTexto }],
      [{ value: `Gerado em ${new Date().toLocaleString('pt-BR')}` }],
      [],
    ];
    if (i === 0) {
      for (const k of rel.kpis) linhas.push([{ value: k.rotulo, ...negrito }, celulaExcel(k.valor, k.tipo)]);
      linhas.push([]);
    }
    const inicioTabela = linhas.length;
    linhas.push(t.colunas.map((c) => ({
      value: c.titulo, ...negrito, backgroundColor: '#E4E4E7', align: ehNumero(c.tipo) ? 'right' : 'left',
    })));
    for (const l of t.linhas) linhas.push(t.colunas.map((c) => celulaExcel(l[c.chave], c.tipo)));
    if (t.total && t.linhas.length) {
      linhas.push(t.colunas.map((c) => celulaExcel(t.total[c.chave], c.tipo, { ...negrito, topBorderStyle: 'thin' })));
    }
    const larguras = t.colunas.map((c) => {
      const maior = Math.max(c.titulo.length, ...t.linhas.slice(0, 300).map((l) => formatar(l[c.chave], c.tipo).length));
      return { width: Math.min(Math.max(maior + 2, 10), 50) };
    });
    // a primeira coluna também guarda os rótulos dos indicadores
    if (i === 0) larguras[0].width = Math.max(larguras[0].width, ...rel.kpis.map((k) => k.rotulo.length + 2));
    return {
      data: linhas,
      sheet: (t.titulo || rel.titulo).slice(0, 31),
      columns: larguras,
      stickyRowsCount: inicioTabela + 1,
      orientation: 'landscape',
    };
  });
  await writeExcelFile(folhas).toFile(nomeArquivo(rel, 'xlsx'));
}

async function exportarPdf({ rel, filtrosTexto }) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const limpar = (s) => String(s).replace(/ | /g, ' '); // espaços especiais do Intl
  const margem = 12;
  const largura = doc.internal.pageSize.getWidth() - margem * 2;

  doc.setFontSize(16);
  doc.text(rel.titulo, margem, 16);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(doc.splitTextToSize(`${filtrosTexto}  ·  Gerado em ${new Date().toLocaleString('pt-BR')}`, largura), margem, 22);
  let y = 28;

  // Largura mínima (mm) para os textos caberem numa linha só, como "R$ 65.259.943,50"
  const PADDING = 1.5;
  const larguraMinima = (textos, tamanho, negrito) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal');
    doc.setFontSize(tamanho);
    const maior = Math.max(0, ...textos.map((t) => doc.getTextWidth(String(t))));
    doc.setFont('helvetica', 'normal');
    return maior + PADDING * 2 + 0.5;
  };

  // Indicadores em uma tabela compacta
  const valoresKpi = rel.kpis.map((k) => limpar(formatar(k.valor, k.tipo) + (k.sufixo ? ` ${k.sufixo}` : '')));
  const colunasKpi = {};
  valoresKpi.forEach((v, i) => { colunasKpi[i] = { minCellWidth: larguraMinima([v], 10, true) }; });
  autoTable(doc, {
    startY: y,
    margin: { left: margem, right: margem },
    head: [rel.kpis.map((k) => limpar(k.rotulo))],
    body: [valoresKpi],
    theme: 'plain',
    styles: { fontSize: 7.5, cellPadding: PADDING },
    headStyles: { textColor: 110, fontStyle: 'normal' },
    bodyStyles: { fontSize: 10, fontStyle: 'bold' },
    columnStyles: colunasKpi,
  });
  y = doc.lastAutoTable.finalY + 6;

  for (const t of rel.tabelas) {
    if (t.titulo) {
      if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 16; }
      doc.setFontSize(11);
      doc.setTextColor(20);
      doc.text(`${t.titulo} (${t.linhas.length})`, margem, y);
      y += 3;
    }
    const TAMANHO = 7;
    const corpo = t.linhas.map((l) => t.colunas.map((c) => limpar(formatar(l[c.chave], c.tipo))));
    const rodape = t.total && t.linhas.length ? t.colunas.map((c) => limpar(formatar(t.total[c.chave], c.tipo))) : null;
    // Números, datas e códigos curtos (nº do pregão/empenho, mês) nunca quebram linha;
    // as colunas de texto (empresa, órgão, item...) se ajustam ao espaço que sobra.
    const curtas = new Set(['numero', 'pregao', 'empenho', 'mes', 'situacao']);
    const estilos = {};
    t.colunas.forEach((c, i) => {
      if (!ehNumero(c.tipo) && c.tipo !== 'data' && !curtas.has(c.chave)) return;
      estilos[i] = {
        halign: ehNumero(c.tipo) ? 'right' : 'left',
        minCellWidth: Math.max(
          larguraMinima(corpo.map((linha) => linha[i]), TAMANHO, false),
          larguraMinima(rodape ? [rodape[i]] : [], TAMANHO, true),
        ),
      };
    });
    autoTable(doc, {
      startY: y,
      margin: { left: margem, right: margem },
      head: [t.colunas.map((c) => c.titulo)],
      body: t.linhas.length
        ? corpo
        : [[{ content: 'Nada encontrado com estes filtros.', colSpan: t.colunas.length }]],
      foot: rodape ? [rodape] : undefined,
      showFoot: 'lastPage',
      theme: 'striped',
      styles: { fontSize: TAMANHO, cellPadding: PADDING, overflow: 'linebreak' },
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      footStyles: { fillColor: [244, 244, 245], textColor: 20, fontStyle: 'bold' },
      columnStyles: estilos,
      didParseCell: (d) => {
        if (d.section !== 'body' && ehNumero(t.colunas[d.column.index]?.tipo)) d.cell.styles.halign = 'right';
      },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // Rodapé com número da página
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Controle de Empenhos · página ${i} de ${paginas}`, margem, doc.internal.pageSize.getHeight() - 6);
  }
  doc.save(nomeArquivo(rel, 'pdf'));
}
