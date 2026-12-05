-- =====================================================================
-- Cadastro de clientes: tabela + regras de acesso (RLS)
-- Rode este arquivo inteiro no Supabase: SQL Editor > New query > Run.
-- =====================================================================

create table if not exists public.clientes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome          text not null check (char_length(trim(nome)) between 2 and 200),
  email         text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefone      text,
  documento     text,               -- CPF ou CNPJ, só números
  cep           text,
  logradouro    text,
  numero        text,
  complemento   text,
  bairro        text,
  cidade        text,
  uf            char(2),
  observacoes   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Não deixa o mesmo usuário cadastrar duas vezes o mesmo CPF/CNPJ
create unique index if not exists clientes_user_documento_unico
  on public.clientes (user_id, documento)
  where documento is not null and documento <> '';

create index if not exists clientes_user_nome_idx on public.clientes (user_id, nome);

-- Atualiza "updated_at" automaticamente a cada edição
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists clientes_updated_at on public.clientes;
create trigger clientes_updated_at
  before update on public.clientes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Segurança (RLS): cada usuário logado só vê e altera os próprios clientes.
-- Quem não está logado não acessa nada.
-- ---------------------------------------------------------------------
alter table public.clientes enable row level security;

-- Libera a tabela para usuários logados pela API (o RLS abaixo restringe as linhas)
revoke all on public.clientes from anon;
grant select, insert, update, delete on public.clientes to authenticated;

drop policy if exists "clientes_select_proprios" on public.clientes;
create policy "clientes_select_proprios" on public.clientes
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "clientes_insert_proprios" on public.clientes;
create policy "clientes_insert_proprios" on public.clientes
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "clientes_update_proprios" on public.clientes;
create policy "clientes_update_proprios" on public.clientes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "clientes_delete_proprios" on public.clientes;
create policy "clientes_delete_proprios" on public.clientes
  for delete to authenticated
  using ((select auth.uid()) = user_id);
