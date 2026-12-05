import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configurado = Boolean(url && chave && !url.includes('SEU-PROJETO'));

export const supabase = configurado ? createClient(url, chave) : null;
