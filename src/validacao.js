// Funções de validação e formatação (sem dependências, testáveis com `npm test`).

export const somenteDigitos = (v) => String(v ?? '').replace(/\D/g, '');

export function cpfValido(valor) {
  const cpf = somenteDigitos(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const tamanho of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(cpf[i]) * (tamanho + 1 - i);
    const digito = ((soma * 10) % 11) % 10;
    if (digito !== Number(cpf[tamanho])) return false;
  }
  return true;
}

export function cnpjValido(valor) {
  const cnpj = somenteDigitos(valor);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (base) => {
    const pesos = base.length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((acc, p, i) => acc + Number(base[i]) * p, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return calc(cnpj.slice(0, 12)) === Number(cnpj[12])
    && calc(cnpj.slice(0, 13)) === Number(cnpj[13]);
}

export function documentoValido(valor) {
  const d = somenteDigitos(valor);
  if (d.length === 0) return true; // campo opcional
  return d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false;
}

export function emailValido(valor) {
  const v = String(valor ?? '').trim();
  return v === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
}

export function formatarDocumento(valor) {
  const d = somenteDigitos(valor);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return d;
}

export function formatarTelefone(valor) {
  const d = somenteDigitos(valor);
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  return valor ?? '';
}

export function formatarCep(valor) {
  const d = somenteDigitos(valor);
  return d.length === 8 ? d.replace(/(\d{5})(\d{3})/, '$1-$2') : d;
}

// Valida os dados do formulário. Devolve { erros: {campo: mensagem}, dados: {...limpos} }.
export function validarCliente(entrada) {
  const erros = {};
  const dados = {};
  for (const [k, v] of Object.entries(entrada)) {
    const t = String(v ?? '').trim();
    dados[k] = t === '' ? null : t;
  }

  if (!dados.nome || dados.nome.length < 2) erros.nome = 'Informe o nome (mínimo 2 letras).';
  if (!emailValido(dados.email)) erros.email = 'E-mail inválido.';
  if (dados.email) dados.email = dados.email.toLowerCase();

  if (dados.documento) {
    if (!documentoValido(dados.documento)) erros.documento = 'CPF ou CNPJ inválido.';
    dados.documento = somenteDigitos(dados.documento);
  }
  if (dados.telefone) {
    const d = somenteDigitos(dados.telefone);
    if (d.length < 10 || d.length > 11) erros.telefone = 'Telefone deve ter DDD + número.';
    dados.telefone = d;
  }
  if (dados.cep) {
    const d = somenteDigitos(dados.cep);
    if (d.length !== 8) erros.cep = 'CEP deve ter 8 dígitos.';
    dados.cep = d;
  }
  if (dados.uf) {
    dados.uf = dados.uf.toUpperCase();
    if (!/^[A-Z]{2}$/.test(dados.uf)) erros.uf = 'UF deve ter 2 letras.';
  }
  return { erros, dados };
}
