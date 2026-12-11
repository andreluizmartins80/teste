import { supabase, configurado, veioDeRecuperacao, erroNoLink } from './supabase.js';
import {
  validarCliente, formatarDocumento, formatarTelefone, formatarCep, somenteDigitos,
} from './validacao.js';

const $ = (sel) => document.querySelector(sel);
const telas = {
  config: $('#tela-config'), login: $('#tela-login'), recuperar: $('#tela-recuperar'),
  novaSenha: $('#tela-nova-senha'), app: $('#tela-app'),
};
const CAMPOS = ['nome', 'email', 'telefone', 'documento', 'cep', 'logradouro', 'numero',
  'complemento', 'bairro', 'cidade', 'uf', 'observacoes'];

let clientes = [];
let editandoId = null;

function mostrar(nome) {
  for (const [k, el] of Object.entries(telas)) el.hidden = k !== nome;
}

function traduzirErro(erro) {
  const m = erro?.message ?? String(erro);
  if (erro?.code === '23505') return 'Já existe um cliente com este CPF/CNPJ.';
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
  if (!sessao) { clientes = []; return mostrar('login'); }
  if (modoRecuperacao) {
    $('#nova-senha-email').textContent = sessao.user.email;
    mostrar('novaSenha');
    $('#form-nova-senha').elements.senha.focus();
    return;
  }
  $('#usuario-email').textContent = sessao.user.email;
  mostrar('app');
  await carregarClientes();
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
  await carregarClientes();
  alert('Senha alterada! Você já está dentro do app.');
});

// ---------------- Lista ----------------
async function carregarClientes() {
  $('#lista-msg').textContent = 'Carregando…';
  const { data, error } = await supabase.from('clientes').select('*').order('nome');
  if (error) {
    $('#lista-msg').textContent = 'Erro ao carregar: ' + traduzirErro(error);
    return;
  }
  clientes = data;
  $('#lista-msg').textContent = '';
  renderizar();
}

function td(texto) {
  const c = document.createElement('td');
  c.textContent = texto ?? '';
  return c;
}

function renderizar() {
  const termo = $('#busca').value.trim().toLowerCase();
  const termoDig = somenteDigitos(termo);
  const filtrados = clientes.filter((c) => !termo
    || [c.nome, c.email, c.cidade].some((v) => v?.toLowerCase().includes(termo))
    || (termoDig && [c.documento, c.telefone].some((v) => v?.includes(termoDig))));

  const corpo = $('#lista');
  corpo.replaceChildren();
  for (const c of filtrados) {
    const tr = document.createElement('tr');
    tr.append(
      td(c.nome), td(c.email), td(formatarTelefone(c.telefone)),
      td(formatarDocumento(c.documento)),
      td([c.cidade, c.uf].filter(Boolean).join('/')),
    );
    const acoes = document.createElement('td');
    acoes.className = 'acoes-linha';
    const editar = document.createElement('button');
    editar.textContent = 'Editar';
    editar.addEventListener('click', () => abrirFormulario(c));
    const excluir = document.createElement('button');
    excluir.textContent = 'Excluir';
    excluir.className = 'perigo';
    excluir.addEventListener('click', () => excluirCliente(c));
    acoes.append(editar, excluir);
    tr.append(acoes);
    corpo.append(tr);
  }
  $('#contagem').textContent = clientes.length === 0
    ? 'Nenhum cliente cadastrado ainda.'
    : `${filtrados.length} de ${clientes.length} cliente(s)`;
}

$('#busca').addEventListener('input', renderizar);

async function excluirCliente(c) {
  if (!confirm(`Excluir o cliente "${c.nome}"? Esta ação não pode ser desfeita.`)) return;
  const { error } = await supabase.from('clientes').delete().eq('id', c.id);
  if (error) return alert('Erro ao excluir: ' + traduzirErro(error));
  clientes = clientes.filter((x) => x.id !== c.id);
  renderizar();
}

// ---------------- Formulário ----------------
const dialogo = $('#dialogo');
const formCliente = $('#form-cliente');

function abrirFormulario(cliente = null) {
  editandoId = cliente?.id ?? null;
  $('#form-titulo').textContent = cliente ? 'Editar cliente' : 'Novo cliente';
  formCliente.reset();
  limparErros();
  if (cliente) {
    for (const k of CAMPOS) formCliente.elements[k].value = cliente[k] ?? '';
    formCliente.elements.documento.value = formatarDocumento(cliente.documento);
    formCliente.elements.telefone.value = formatarTelefone(cliente.telefone);
    formCliente.elements.cep.value = formatarCep(cliente.cep);
  }
  dialogo.showModal();
  formCliente.elements.nome.focus();
}

function limparErros() {
  $('#form-msg').textContent = '';
  for (const el of formCliente.querySelectorAll('.erro')) el.classList.remove('erro');
}

formCliente.addEventListener('input', (e) => e.target.classList.remove('erro'));

$('#btn-novo').addEventListener('click', () => abrirFormulario());
$('#btn-cancelar').addEventListener('click', () => dialogo.close());

formCliente.addEventListener('submit', async (e) => {
  e.preventDefault();
  limparErros();
  const entrada = Object.fromEntries(CAMPOS.map((k) => [k, formCliente.elements[k].value]));
  const { erros, dados } = validarCliente(entrada);
  if (Object.keys(erros).length) {
    for (const k of Object.keys(erros)) formCliente.elements[k].classList.add('erro');
    $('#form-msg').textContent = Object.values(erros).join(' ');
    return;
  }
  $('#form-msg').textContent = 'Salvando…';
  const consulta = editandoId
    ? supabase.from('clientes').update(dados).eq('id', editandoId)
    : supabase.from('clientes').insert(dados);
  const { error } = await consulta.select().single();
  if (error) {
    $('#form-msg').textContent = 'Erro ao salvar: ' + traduzirErro(error);
    return;
  }
  dialogo.close();
  await carregarClientes();
});

// Preenche o endereço pelo CEP (ViaCEP, serviço público e gratuito)
formCliente.elements.cep.addEventListener('blur', async (e) => {
  const cep = somenteDigitos(e.target.value);
  if (cep.length !== 8) return;
  e.target.value = formatarCep(cep);
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    const end = await r.json();
    if (end.erro) return;
    const el = formCliente.elements;
    if (!el.logradouro.value) el.logradouro.value = end.logradouro ?? '';
    if (!el.bairro.value) el.bairro.value = end.bairro ?? '';
    if (!el.cidade.value) el.cidade.value = end.localidade ?? '';
    if (!el.uf.value) el.uf.value = end.uf ?? '';
    if (!el.numero.value) el.numero.focus();
  } catch { /* sem internet ou CEP não encontrado: o usuário preenche à mão */ }
});

formCliente.elements.documento.addEventListener('blur', (e) => {
  e.target.value = formatarDocumento(e.target.value);
});
formCliente.elements.telefone.addEventListener('blur', (e) => {
  e.target.value = formatarTelefone(somenteDigitos(e.target.value)) || e.target.value;
});

iniciar();
