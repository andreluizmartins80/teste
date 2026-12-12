import { supabase, configurado, veioDeRecuperacao, erroNoLink } from './supabase.js';
import {
  moeda, valorUnitario, qtd, pct, data as fmtData, lerNumero, paraCampo, resumoPregao,
} from './calculos.js';
import { iniciarRelatorios, renderizarRelatorios } from './relatoriosTela.js';

const $ = (sel) => document.querySelector(sel);
const telas = {
  config: $('#tela-config'), login: $('#tela-login'), recuperar: $('#tela-recuperar'),
  novaSenha: $('#tela-nova-senha'), app: $('#tela-app'),
};

// Tudo do usuário fica em memória (volume pequeno); totais e saldos são calculados na hora.
const db = { pregoes: [], itens: [], empenhos: [], empenhoItens: [], entregas: [] };
let pregaoAberto = null; // id do pregão aberto na tela de detalhe
let secao = 'pregoes'; // 'pregoes' ou 'relatorios'

function mostrar(nome) {
  for (const [k, el] of Object.entries(telas)) el.hidden = k !== nome;
}

function traduzirErro(erro) {
  const m = erro?.message ?? String(erro);
  if (erro?.code === '23505') {
    if (/empenhos_pregao_id_numero/.test(m)) return 'Já existe um empenho com este número neste pregão.';
    if (/pregoes_user_id_empresa_orgao_numero/.test(m)) return 'Já existe este pregão para esta empresa e este órgão.';
    return 'Registro repetido.';
  }
  if (/vigencia_arp/.test(m) && /column|schema cache/i.test(m)) {
    return 'Para guardar a vigência da ARP, rode antes o arquivo supabase/vigencia-arp.sql no SQL Editor do Supabase.';
  }
  if (erro?.code === '23503') return 'Este item já tem empenhos. Exclua ou altere os empenhos dele antes.';
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail (veja sua caixa de entrada) antes de entrar.';
  if (/User already registered/i.test(m)) return 'Este e-mail já tem conta. Use "Entrar".';
  if (/Signups not allowed/i.test(m)) return 'Criação de contas está desativada neste projeto.';
  if (/rate limit|security purposes|only request this after/i.test(m)) return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
  if (/should be different from the old password/i.test(m)) return 'A nova senha precisa ser diferente da antiga.';
  if (/Password should be at least/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/Auth session missing|session.*expired|JWT expired/i.test(m)) return 'O link expirou. Volte e peça um novo em "Esqueci minha senha".';
  return m;
}

// ---------------- Autenticação ----------------
// Endereço do app (local ou publicado), para onde os links dos e-mails voltam
const enderecoDoApp = () => window.location.origin + window.location.pathname;

// true quando a pessoa chegou pelo link de "Esqueci minha senha"
let modoRecuperacao = veioDeRecuperacao;

async function iniciar() {
  if (!configurado) return mostrar('config');
  supabase.auth.onAuthStateChange((evento, sessao) => {
    if (evento === 'PASSWORD_RECOVERY') {
      modoRecuperacao = true;
      usuarioAtual = undefined; // força mostrar a tela de nova senha
    }
    // fora do callback, como recomenda o Supabase, para não travar o cliente
    setTimeout(() => aoMudarSessao(sessao), 0);
  });
  const { data } = await supabase.auth.getSession();
  await aoMudarSessao(data.session);
  if (!data.session && erroNoLink) {
    $('#login-msg').textContent = 'Esse link expirou ou já foi usado. Clique em "Esqueci minha senha" para receber outro.';
  }
}

let usuarioAtual; // undefined até a primeira verificação de sessão
async function aoMudarSessao(sessao) {
  const id = sessao?.user?.id ?? null;
  if (id === usuarioAtual) return;
  usuarioAtual = id;
  if (!sessao) { limparDados(); return mostrar('login'); }
  if (modoRecuperacao) {
    $('#nova-senha-email').textContent = sessao.user.email;
    mostrar('novaSenha');
    $('#form-nova-senha').elements.senha.focus();
    return;
  }
  $('#usuario-email').textContent = sessao.user.email;
  mostrar('app');
  await carregarTudo();
}

$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  $('#login-msg').textContent = 'Entrando…';
  const { error } = await supabase.auth.signInWithPassword({ email: f.get('email'), password: f.get('senha') });
  $('#login-msg').textContent = error ? traduzirErro(error) : '';
});

$('#btn-criar-conta').addEventListener('click', async () => {
  const form = $('#form-login');
  if (!form.reportValidity()) return;
  const f = new FormData(form);
  $('#login-msg').textContent = 'Criando conta…';
  const { data, error } = await supabase.auth.signUp({
    email: f.get('email'),
    password: f.get('senha'),
    // O link de confirmação volta para o endereço onde o app está aberto (local ou publicado)
    options: { emailRedirectTo: enderecoDoApp() },
  });
  if (error) $('#login-msg').textContent = traduzirErro(error);
  else if (!data.session) $('#login-msg').textContent = 'Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre.';
  else $('#login-msg').textContent = '';
});

$('#btn-sair').addEventListener('click', () => supabase.auth.signOut());

// ---------------- Esqueci minha senha ----------------
$('#link-esqueci').addEventListener('click', () => {
  const email = $('#form-login').elements.email.value;
  const form = $('#form-recuperar');
  form.reset();
  form.elements.email.value = email;
  $('#recuperar-msg').textContent = '';
  $('#recuperar-msg').classList.remove('ok');
  mostrar('recuperar');
  form.elements.email.focus();
});

$('#btn-voltar-login').addEventListener('click', () => mostrar('login'));

$('#form-recuperar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#recuperar-msg');
  const botao = e.target.querySelector('button[type=submit]');
  const email = new FormData(e.target).get('email');
  msg.classList.remove('ok');
  msg.textContent = 'Enviando…';
  botao.disabled = true;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: enderecoDoApp() });
  botao.disabled = false;
  if (error) { msg.textContent = traduzirErro(error); return; }
  msg.classList.add('ok');
  msg.textContent = `Pronto! Se existir uma conta com ${email}, chegará um e-mail com o link para criar a nova senha. Veja também a caixa de spam.`;
});

$('#form-nova-senha').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const msg = $('#nova-senha-msg');
  msg.classList.remove('ok');
  if (f.get('senha') !== f.get('confirmacao')) { msg.textContent = 'As duas senhas não são iguais.'; return; }
  msg.textContent = 'Salvando…';
  const { data, error } = await supabase.auth.updateUser({ password: f.get('senha') });
  if (error) { msg.textContent = traduzirErro(error); return; }
  msg.textContent = '';
  e.target.reset();
  modoRecuperacao = false;
  $('#usuario-email').textContent = data.user.email;
  mostrar('app');
  $('#lista-msg').textContent = '';
  await carregarTudo();
  alert('Senha alterada! Você já está dentro do app.');
});

// ---------------- Dados ----------------
function limparDados() {
  for (const k of Object.keys(db)) db[k] = [];
  pregaoAberto = null;
  secao = 'pregoes';
}

async function carregarTudo() {
  $('#lista-msg').textContent = 'Carregando…';
  const tabelas = [
    ['pregoes', 'pregoes'], ['itens', 'itens'], ['empenhos', 'empenhos'],
    ['empenhoItens', 'empenho_itens'], ['entregas', 'entregas'],
  ];
  const respostas = await Promise.all(
    tabelas.map(([, t]) => supabase.from(t).select('*').order('created_at')),
  );
  const erro = respostas.find((r) => r.error)?.error;
  if (erro) {
    $('#lista-msg').textContent = 'Erro ao carregar: ' + traduzirErro(erro);
    return;
  }
  tabelas.forEach(([k], i) => { db[k] = respostas[i].data; });
  $('#lista-msg').textContent = '';
  if (pregaoAberto && !db.pregoes.some((p) => p.id === pregaoAberto)) pregaoAberto = null;
  renderizar();
}

// Entrega com data futura = agendada (ainda não realizada)
const hoje = () => new Date().toLocaleDateString('sv-SE'); // aaaa-mm-dd, data local
const agendada = (ent) => Boolean(ent.data && ent.data > hoje());
const valorAgendado = (r) => r.empenhos.reduce((s, e) => s + e.linhas.reduce(
  (t, l) => t + l.entregas.filter(agendada).reduce((u, x) => u + x.valor, 0), 0), 0);

function resumoDe(pregaoId) {
  const empenhos = db.empenhos.filter((e) => e.pregao_id === pregaoId);
  const empenhoItens = db.empenhoItens.filter((ei) => ei.pregao_id === pregaoId);
  const ids = new Set(empenhoItens.map((ei) => ei.id));
  return resumoPregao({
    itens: db.itens.filter((i) => i.pregao_id === pregaoId),
    empenhos,
    empenhoItens,
    entregas: db.entregas.filter((e) => ids.has(e.empenho_item_id)),
  });
}

// ---------------- Ajudantes de tela ----------------
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'onclick') e.addEventListener('click', v);
    else if (k === 'class') e.className = v;
    else e[k] = v;
  }
  e.append(...filhos.filter((f) => f != null));
  return e;
}
const td = (texto, classe) => el('td', { textContent: texto ?? '', class: classe ?? '' });
const num = (texto) => td(texto, 'num');
const botao = (texto, onclick, classe = '') => el('button', { type: 'button', textContent: texto, onclick, class: classe });
const comparar = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR');

// Classe de cor do saldo: zerado, negativo (passou do limite) ou normal
const corSaldo = (v) => (v < 0 ? 'num negativo' : v === 0 ? 'num zerado' : 'num');

function renderizar() {
  const relatorios = secao === 'relatorios';
  $('#aba-pregoes').setAttribute('aria-pressed', String(!relatorios));
  $('#aba-relatorios').setAttribute('aria-pressed', String(relatorios));
  $('#vista-relatorios').hidden = !relatorios;
  if (relatorios) {
    $('#vista-lista').hidden = true;
    $('#vista-pregao').hidden = true;
    renderizarRelatorios();
    return;
  }
  const p = db.pregoes.find((x) => x.id === pregaoAberto);
  $('#vista-lista').hidden = Boolean(p);
  $('#vista-pregao').hidden = !p;
  if (p) renderizarPregao(p);
  else renderizarLista();
}

// ---------------- Abas: Pregões | Relatórios ----------------
iniciarRelatorios(() => db);
function irPara(nome) {
  secao = nome;
  renderizar();
  window.scrollTo(0, 0);
}
$('#aba-pregoes').addEventListener('click', () => { pregaoAberto = null; irPara('pregoes'); });
$('#aba-relatorios').addEventListener('click', () => irPara('relatorios'));

// ---------------- Lista de pregões ----------------
function renderizarLista() {
  const termo = $('#busca').value.trim().toLowerCase();
  const filtrados = db.pregoes
    .filter((p) => !termo || [p.empresa, p.orgao, p.cidade, p.uf, p.numero]
      .some((v) => v?.toLowerCase().includes(termo)))
    .sort((a, b) => comparar(b.data, a.data) || comparar(a.empresa, b.empresa));

  const corpo = $('#lista');
  corpo.replaceChildren();
  for (const p of filtrados) {
    const r = resumoDe(p.id);
    const tr = el('tr', { class: 'clicavel', title: 'Abrir pregão', onclick: () => abrirPregao(p.id) },
      td(p.numero), td(fmtData(p.data)), td(p.empresa), td(p.orgao),
      td([p.cidade, p.uf].filter(Boolean).join('/')),
      num(moeda(r.valorArp)), num(moeda(r.valorEmpenhado)), num(moeda(r.valorEntregue - valorAgendado(r))));
    corpo.append(tr);
  }
  $('#contagem').textContent = db.pregoes.length === 0
    ? 'Nenhum pregão cadastrado ainda. Clique em "+ Novo pregão".'
    : `${filtrados.length} de ${db.pregoes.length} pregão(ões)`;
}

$('#busca').addEventListener('input', renderizarLista);

function abrirPregao(id) {
  pregaoAberto = id;
  renderizar();
  window.scrollTo(0, 0);
}
$('#btn-voltar').addEventListener('click', () => abrirPregao(null));

// ---------------- Detalhe do pregão ----------------
function renderizarPregao(p) {
  const r = resumoDe(p.id);
  $('#pregao-titulo').textContent = `Pregão ${p.numero}`;
  const dados = [
    ['Empresa', p.empresa], ['Órgão', p.orgao], ['Cidade', p.cidade], ['Estado', p.uf],
    ['Pregão', p.numero], ['Data do pregão', fmtData(p.data)],
    ['Vigência da ARP até', fmtData(p.vigencia_arp)],
  ];
  $('#pregao-dados').replaceChildren(...dados.flatMap(([k, v]) => [
    el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v || '–' })),
  ]));
  const totais = [
    ['Valor total da ARP', r.valorArp], ['Empenhado', r.valorEmpenhado],
    ['Entregue', r.valorEntregue - valorAgendado(r)], ['Saldo da ARP', r.valorSaldoArp],
  ];
  if (valorAgendado(r)) totais.splice(3, 0, ['Agendado (entregas a vencer)', valorAgendado(r)]);
  $('#pregao-totais').replaceChildren(...totais.map(([k, v]) => el('div', {},
    el('span', { textContent: k }), el('strong', { textContent: moeda(v) }))));

  // Itens da ARP
  const corpo = $('#itens');
  corpo.replaceChildren();
  for (const i of r.itens) {
    corpo.append(el('tr', {},
      td(i.descricao), num(qtd(i.qtdArp)), num(valorUnitario(i.valorUnitario)), num(moeda(i.valorTotal)),
      num(qtd(i.empenhado)),
      td(`${qtd(i.saldoArp)} (${pct(i.pctSaldoArp)})`, corSaldo(i.saldoArp)),
      td(moeda(i.valorSaldoArp), corSaldo(i.saldoArp)),
      el('td', { class: 'acoes-linha' },
        botao('Editar', () => abrirItem(i)),
        botao('Excluir', () => excluirItem(i), 'perigo'))));
  }
  if (!r.itens.length) {
    corpo.append(el('tr', {}, el('td', { colSpan: 8, class: 'sutil', textContent: 'Nenhum item ainda. Clique em "+ Novo item".' })));
  }
  $('#itens-total').replaceChildren(el('tr', {},
    el('th', { colSpan: 3, textContent: 'Valor total da ARP' }), num(moeda(r.valorArp)),
    td(''), td(''), num(moeda(r.valorSaldoArp)), td('')));

  // Empenhos
  const caixa = $('#empenhos');
  caixa.replaceChildren();
  if (!r.empenhos.length) {
    caixa.append(el('p', { class: 'sutil', textContent: r.itens.length
      ? 'Nenhum empenho ainda. Clique em "+ Novo empenho".'
      : 'Cadastre os itens da ARP antes de lançar empenhos.' }));
  }
  for (const e of r.empenhos) caixa.append(cartaoEmpenho(e));
}

function cartaoEmpenho(e) {
  const agendadoEmp = e.linhas.reduce((s, l) => s + l.entregas.filter(agendada).reduce((t, x) => t + x.valor, 0), 0);
  const cartao = el('article', { class: 'cartao empenho' },
    el('div', { class: 'cabecalho' },
      el('div', {},
        el('h3', { textContent: `Empenho ${e.numero}` }),
        el('p', { class: 'sutil', textContent: [
          e.data ? `Data: ${fmtData(e.data)}` : null,
          `Valor total: ${moeda(e.valor)}`,
          `Entregue: ${moeda(e.valorEntregue - agendadoEmp)}`,
          agendadoEmp ? `Agendado: ${moeda(agendadoEmp)}` : null,
          `${agendadoEmp ? 'Saldo sem agenda' : 'Saldo'}: ${moeda(e.valorSaldo)}`,
        ].filter(Boolean).join(' · ') })),
      el('div', { class: 'acoes' },
        botao('Editar', () => abrirEmpenho(e)),
        botao('Excluir', () => excluirEmpenho(e), 'perigo'))));

  for (const l of e.linhas) {
    const corpo = el('tbody');
    for (const ent of l.entregas) {
      corpo.append(el('tr', {},
        td(String(ent.ordem)),
        el('td', {}, fmtData(ent.data), agendada(ent) ? el('span', { class: 'etiqueta', textContent: 'agendada' }) : null),
        num(qtd(ent.quantidade)),
        num(valorUnitario(l.valorUnitario)), num(moeda(ent.valor)),
        el('td', { class: 'acoes-linha' },
          botao('Editar', () => abrirEntrega(l, ent)),
          botao('Excluir', () => excluirEntrega(ent), 'perigo'))));
    }
    if (!l.entregas.length) {
      corpo.append(el('tr', {}, el('td', { colSpan: 6, class: 'sutil', textContent: 'Nenhuma entrega ainda.' })));
    }
    cartao.append(el('section', { class: 'linha-empenho' },
      el('div', { class: 'cabecalho' },
        el('div', {},
          el('h4', { textContent: l.item?.descricao ?? '(item excluído)' }),
          el('p', { class: 'sutil', textContent:
            `Quantidade do empenho: ${qtd(l.quantidade)} · Valor: ${moeda(l.valor)}` })),
        botao('+ Entrega', () => abrirEntrega(l))),
      el('div', { class: 'tabela-wrap' }, el('table', {},
        el('thead', {}, el('tr', {},
          el('th', { textContent: 'Entrega' }), el('th', { textContent: 'Data' }),
          el('th', { class: 'num', textContent: 'Quantidade' }), el('th', { class: 'num', textContent: 'Valor unitário' }),
          el('th', { class: 'num', textContent: 'Valor total' }), el('th'))),
        corpo,
        el('tfoot', {}, el('tr', {},
          el('th', { colSpan: 2, textContent: 'Saldo do empenho' }),
          td(`${qtd(l.saldo)} (${pct(l.pctSaldo)})`, corSaldo(l.saldo)), td(''),
          td(moeda(l.valorSaldo), corSaldo(l.saldo)), td('')))))));
  }
  return cartao;
}

// ---------------- Formulários (comum) ----------------
function prepararDialogo(dlg) {
  dlg.querySelector('.cancelar').addEventListener('click', () => dlg.close());
  dlg.querySelector('form').addEventListener('input', (e) => e.target.classList.remove('erro'));
}
for (const d of document.querySelectorAll('dialog')) prepararDialogo(d);

function msgDe(form, texto) { form.querySelector('.msg').textContent = texto; }

function limparErros(form) {
  msgDe(form, '');
  for (const x of form.querySelectorAll('.erro')) x.classList.remove('erro');
}

function mostrarErros(form, erros) {
  for (const k of Object.keys(erros)) form.elements[k]?.classList.add('erro');
  msgDe(form, Object.values(erros).join(' '));
}

const texto = (v) => { const t = String(v ?? '').trim(); return t === '' ? null : t; };

async function salvar(form, tabela, id, dados) {
  msgDe(form, 'Salvando…');
  const consulta = id
    ? supabase.from(tabela).update(dados).eq('id', id)
    : supabase.from(tabela).insert(dados);
  const { data, error } = await consulta.select().single();
  if (error) { msgDe(form, 'Erro ao salvar: ' + traduzirErro(error)); return null; }
  return data;
}

async function excluir(tabela, id, pergunta) {
  if (!confirm(pergunta)) return false;
  const { error } = await supabase.from(tabela).delete().eq('id', id);
  if (error) { alert('Erro ao excluir: ' + traduzirErro(error)); return false; }
  await carregarTudo();
  return true;
}

// ---------------- Pregão ----------------
const dlgPregao = $('#dlg-pregao');
const formPregao = $('#form-pregao');
let editandoPregao = null;

function preencherSugestoes(id, valores) {
  const unicos = [...new Set(valores.filter(Boolean))].sort(comparar);
  $(id).replaceChildren(...unicos.map((v) => el('option', { value: v })));
}

function abrirFormPregao(p = null) {
  editandoPregao = p?.id ?? null;
  $('#pregao-form-titulo').textContent = p ? 'Editar pregão' : 'Novo pregão';
  formPregao.reset();
  limparErros(formPregao);
  preencherSugestoes('#lista-empresas', db.pregoes.map((x) => x.empresa));
  preencherSugestoes('#lista-orgaos', db.pregoes.map((x) => x.orgao));
  if (p) for (const k of ['empresa', 'orgao', 'cidade', 'uf', 'numero', 'data', 'vigencia_arp']) formPregao.elements[k].value = p[k] ?? '';
  dlgPregao.showModal();
  formPregao.elements.empresa.focus();
}

$('#btn-novo-pregao').addEventListener('click', () => abrirFormPregao());
$('#btn-editar-pregao').addEventListener('click', () => abrirFormPregao(db.pregoes.find((p) => p.id === pregaoAberto)));

formPregao.addEventListener('submit', async (e) => {
  e.preventDefault();
  limparErros(formPregao);
  const f = formPregao.elements;
  const dados = {
    empresa: texto(f.empresa.value), orgao: texto(f.orgao.value), cidade: texto(f.cidade.value),
    uf: texto(f.uf.value)?.toUpperCase() ?? null, numero: texto(f.numero.value), data: f.data.value || null,
  };
  // A coluna da vigência é nova: só é enviada se já existir no banco ou se foi preenchida
  const temColunaVigencia = db.pregoes.some((p) => 'vigencia_arp' in p);
  if (temColunaVigencia || f.vigencia_arp.value) dados.vigencia_arp = f.vigencia_arp.value || null;
  const erros = {};
  if (!dados.empresa) erros.empresa = 'Informe a empresa.';
  if (!dados.orgao) erros.orgao = 'Informe o órgão.';
  if (!dados.numero) erros.numero = 'Informe o nº do pregão.';
  if (dados.uf && !/^[A-Z]{2}$/.test(dados.uf)) erros.uf = 'UF deve ter 2 letras.';
  if (dados.vigencia_arp && dados.data && dados.vigencia_arp < dados.data) erros.vigencia_arp = 'A vigência não pode ser antes da data do pregão.';
  if (Object.keys(erros).length) return mostrarErros(formPregao, erros);
  const salvo = await salvar(formPregao, 'pregoes', editandoPregao, dados);
  if (!salvo) return;
  dlgPregao.close();
  pregaoAberto = salvo.id;
  secao = 'pregoes';
  await carregarTudo();
});

$('#btn-excluir-pregao').addEventListener('click', async () => {
  const p = db.pregoes.find((x) => x.id === pregaoAberto);
  const r = resumoDe(p.id);
  const qtdEntregas = r.empenhos.reduce((s, e) => s + e.linhas.reduce((t, l) => t + l.entregas.length, 0), 0);
  await excluir('pregoes', p.id,
    `Excluir o pregão ${p.numero} (${p.empresa})?\n\nIsso apaga também ${r.itens.length} item(ns), `
    + `${r.empenhos.length} empenho(s) e ${qtdEntregas} entrega(s). Esta ação não pode ser desfeita.`);
});

// ---------------- Item da ARP ----------------
const dlgItem = $('#dlg-item');
const formItem = $('#form-item');
let editandoItem = null;

function atualizarTotalItem() {
  const q = lerNumero(formItem.elements.qtd_arp.value);
  const v = lerNumero(formItem.elements.valor_unitario.value);
  $('#item-total').textContent = Number.isFinite(q) && Number.isFinite(v) && q !== null && v !== null ? moeda(q * v) : '–';
}
formItem.addEventListener('input', atualizarTotalItem);

function abrirItem(i = null) {
  editandoItem = i?.id ?? null;
  $('#item-form-titulo').textContent = i ? 'Editar item' : 'Novo item';
  formItem.reset();
  limparErros(formItem);
  if (i) {
    formItem.elements.descricao.value = i.descricao;
    formItem.elements.qtd_arp.value = paraCampo(i.qtd_arp);
    formItem.elements.valor_unitario.value = paraCampo(i.valor_unitario);
  }
  atualizarTotalItem();
  dlgItem.showModal();
  formItem.elements.descricao.focus();
}
$('#btn-novo-item').addEventListener('click', () => abrirItem());

formItem.addEventListener('submit', async (e) => {
  e.preventDefault();
  limparErros(formItem);
  const f = formItem.elements;
  const dados = {
    descricao: texto(f.descricao.value),
    qtd_arp: lerNumero(f.qtd_arp.value),
    valor_unitario: lerNumero(f.valor_unitario.value),
  };
  const erros = {};
  if (!dados.descricao) erros.descricao = 'Informe o item.';
  if (!(dados.qtd_arp > 0)) erros.qtd_arp = 'Qtd ARP deve ser um número maior que zero.';
  if (!(dados.valor_unitario >= 0)) erros.valor_unitario = 'Valor unitário inválido.';
  if (editandoItem && dados.qtd_arp > 0) {
    const empenhado = resumoDe(pregaoAberto).itens.find((i) => i.id === editandoItem).empenhado;
    if (dados.qtd_arp < empenhado) erros.qtd_arp = `Qtd ARP não pode ser menor que o já empenhado (${qtd(empenhado)}).`;
  }
  if (Object.keys(erros).length) return mostrarErros(formItem, erros);
  if (!editandoItem) dados.pregao_id = pregaoAberto;
  if (!await salvar(formItem, 'itens', editandoItem, dados)) return;
  dlgItem.close();
  await carregarTudo();
});

function excluirItem(i) {
  if (i.empenhado > 0) {
    alert(`O item "${i.descricao}" já tem empenhos. Exclua ou altere os empenhos dele antes.`);
    return;
  }
  excluir('itens', i.id, `Excluir o item "${i.descricao}"?`);
}

// ---------------- Empenho ----------------
const dlgEmpenho = $('#dlg-empenho');
const formEmpenho = $('#form-empenho');
let editandoEmpenho = null; // empenho calculado (com linhas) ou null

function atualizarTotalEmpenho() {
  let total = 0;
  for (const tr of $('#empenho-linhas').children) {
    const q = lerNumero(tr.querySelector('input').value);
    const v = Number.isFinite(q) && q > 0 ? q * Number(tr.dataset.vu) : 0;
    tr.querySelector('.valor').textContent = v ? moeda(v) : '–';
    total += v;
  }
  $('#empenho-total').textContent = moeda(total);
}
formEmpenho.addEventListener('input', atualizarTotalEmpenho);

function abrirEmpenho(e = null) {
  const r = resumoDe(pregaoAberto);
  if (!r.itens.length) { alert('Cadastre os itens da ARP antes de lançar empenhos.'); return; }
  editandoEmpenho = e;
  $('#empenho-form-titulo').textContent = e ? `Editar empenho ${e.numero}` : 'Novo empenho';
  formEmpenho.reset();
  limparErros(formEmpenho);
  if (e) { formEmpenho.elements.numero.value = e.numero; formEmpenho.elements.data.value = e.data ?? ''; }
  const corpo = $('#empenho-linhas');
  corpo.replaceChildren();
  for (const i of r.itens) {
    const linha = e?.linhas.find((l) => l.item_id === i.id);
    // saldo disponível para este empenho = saldo da ARP + o que este empenho já usa
    const disponivel = i.saldoArp + (linha?.quantidade ?? 0);
    const input = el('input', {
      name: `q_${i.id}`, inputMode: 'decimal', value: linha ? paraCampo(linha.quantidade) : '',
      placeholder: '0', class: 'curto',
    });
    corpo.append(el('tr', {},
      td(i.descricao), num(qtd(disponivel)), el('td', { class: 'num' }, input), td('–', 'num valor')));
    const tr = corpo.lastChild;
    tr.dataset.item = i.id;
    tr.dataset.vu = i.valorUnitario;
    tr.dataset.disponivel = disponivel;
    tr.dataset.descricao = i.descricao;
  }
  atualizarTotalEmpenho();
  dlgEmpenho.showModal();
  formEmpenho.elements.numero.focus();
}
$('#btn-novo-empenho').addEventListener('click', () => abrirEmpenho());

formEmpenho.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  limparErros(formEmpenho);
  const f = formEmpenho.elements;
  const dados = { numero: texto(f.numero.value), data: f.data.value || null };
  const erros = {};
  if (!dados.numero) erros.numero = 'Informe o nº do empenho.';

  const linhas = [];
  for (const tr of $('#empenho-linhas').children) {
    const input = tr.querySelector('input');
    const q = lerNumero(input.value);
    const atual = editandoEmpenho?.linhas.find((l) => l.item_id === tr.dataset.item);
    if (q === null || q === 0) { linhas.push({ itemId: tr.dataset.item, q: 0, atual }); continue; }
    if (!(q > 0)) { erros[input.name] = `Quantidade inválida em "${tr.dataset.descricao}".`; continue; }
    if (q > Number(tr.dataset.disponivel)) {
      erros[input.name] = `"${tr.dataset.descricao}": quantidade maior que o saldo da ARP (${qtd(Number(tr.dataset.disponivel))}).`;
      continue;
    }
    if (atual && q < atual.entregue) {
      erros[input.name] = `"${tr.dataset.descricao}": já foram entregues ${qtd(atual.entregue)}.`;
      continue;
    }
    linhas.push({ itemId: tr.dataset.item, q, atual });
  }
  if (!linhas.some((l) => l.q > 0) && !Object.keys(erros).length) {
    erros.numero = 'Preencha a quantidade de pelo menos um item.';
  }
  if (Object.keys(erros).length) return mostrarErros(formEmpenho, erros);

  const removidas = linhas.filter((l) => l.atual && l.q === 0);
  const perdeEntregas = removidas.filter((l) => l.atual.entregas.length);
  if (perdeEntregas.length && !confirm(
    `Você tirou deste empenho itens que já têm entregas (${perdeEntregas.map((l) => l.atual.item.descricao).join(', ')}). `
    + 'As entregas deles serão apagadas. Continuar?')) return;

  if (!editandoEmpenho) dados.pregao_id = pregaoAberto;
  const salvo = await salvar(formEmpenho, 'empenhos', editandoEmpenho?.id, dados);
  if (!salvo) return;

  const passos = [];
  for (const l of linhas) {
    if (l.atual && l.q === 0) passos.push(supabase.from('empenho_itens').delete().eq('id', l.atual.id));
    else if (l.atual && l.q !== l.atual.quantidade) passos.push(supabase.from('empenho_itens').update({ quantidade: l.q }).eq('id', l.atual.id));
    else if (!l.atual && l.q > 0) {
      passos.push(supabase.from('empenho_itens').insert({
        pregao_id: pregaoAberto, empenho_id: salvo.id, item_id: l.itemId, quantidade: l.q,
      }));
    }
  }
  const erro = (await Promise.all(passos)).find((r) => r.error)?.error;
  await carregarTudo();
  dlgEmpenho.close();
  if (erro) {
    // reabre o formulário com o que ficou salvo, para a pessoa corrigir
    abrirEmpenho(resumoDe(pregaoAberto).empenhos.find((x) => x.id === salvo.id));
    msgDe(formEmpenho, 'Erro ao salvar os itens: ' + traduzirErro(erro));
  }
});

function excluirEmpenho(e) {
  const n = e.linhas.reduce((s, l) => s + l.entregas.length, 0);
  excluir('empenhos', e.id, `Excluir o empenho ${e.numero}?`
    + (n ? `\n\nIsso apaga também ${n} entrega(s).` : '') + ' Esta ação não pode ser desfeita.');
}

// ---------------- Entrega ----------------
const dlgEntrega = $('#dlg-entrega');
const formEntrega = $('#form-entrega');
let entregaContexto = null; // { linha, entrega }

function atualizarTotalEntrega() {
  const q = lerNumero(formEntrega.elements.quantidade.value);
  $('#entrega-total').textContent = Number.isFinite(q) && q > 0
    ? moeda(q * entregaContexto.linha.valorUnitario) : '–';
}
formEntrega.addEventListener('input', atualizarTotalEntrega);

function abrirEntrega(linha, entrega = null) {
  entregaContexto = { linha, entrega };
  const disponivel = linha.saldo + Number(entrega?.quantidade ?? 0);
  $('#entrega-form-titulo').textContent = entrega ? `Editar entrega ${entrega.ordem}` : `Nova entrega (${linha.entregas.length + 1}ª)`;
  $('#entrega-contexto').textContent = `${linha.item?.descricao} · valor unitário ${valorUnitario(linha.valorUnitario)} · saldo disponível ${qtd(disponivel)}`;
  formEntrega.reset();
  limparErros(formEntrega);
  if (entrega) {
    formEntrega.elements.data.value = entrega.data ?? '';
    formEntrega.elements.quantidade.value = paraCampo(entrega.quantidade);
  } else {
    formEntrega.elements.data.value = new Date().toLocaleDateString('sv-SE'); // hoje, aaaa-mm-dd
  }
  atualizarTotalEntrega();
  dlgEntrega.showModal();
  formEntrega.elements.quantidade.focus();
}

formEntrega.addEventListener('submit', async (e) => {
  e.preventDefault();
  limparErros(formEntrega);
  const { linha, entrega } = entregaContexto;
  const disponivel = linha.saldo + Number(entrega?.quantidade ?? 0);
  const dados = { data: formEntrega.elements.data.value || null, quantidade: lerNumero(formEntrega.elements.quantidade.value) };
  if (!(dados.quantidade > 0)) return mostrarErros(formEntrega, { quantidade: 'Quantidade deve ser maior que zero.' });
  if (dados.quantidade > disponivel) {
    return mostrarErros(formEntrega, { quantidade: `Quantidade maior que o saldo do empenho (${qtd(disponivel)}).` });
  }
  if (!entrega) dados.empenho_item_id = linha.id;
  if (!await salvar(formEntrega, 'entregas', entrega?.id, dados)) return;
  dlgEntrega.close();
  await carregarTudo();
});

function excluirEntrega(ent) {
  excluir('entregas', ent.id, `Excluir a entrega ${ent.ordem} (${qtd(ent.quantidade)} em ${fmtData(ent.data) || 'sem data'})?`);
}

iniciar();
