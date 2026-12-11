import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Guardado antes de criar o cliente, porque o Supabase limpa o endereço ao ler o link.
// Link de "Esqueci minha senha": ...#access_token=...&type=recovery
// Link expirado ou já usado: ...#error=access_denied&error_code=otp_expired&...
const retorno = new URLSearchParams(window.location.hash.slice(1));
export const veioDeRecuperacao = retorno.get('type') === 'recovery';
export const erroNoLink = retorno.get('error_code') || retorno.get('error') || null;

export const configurado = Boolean(url && chave && !url.includes('SEU-PROJETO'));

export const supabase = configurado ? createClient(url, chave) : null;
