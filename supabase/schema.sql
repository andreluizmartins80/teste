-- =====================================================================
-- Controle de empenhos e entregas: tabelas + regras de acesso (RLS)
-- Rode este arquivo inteiro no Supabase: SQL Editor > New query > Run.
--
-- Estrutura (igual à planilha):
--   pregoes        dados gerais (empresa, órgão, cidade, UF, nº e data do pregão)
--   itens          itens da ARP de cada pregão (descrição, qtd ARP, valor unitário)
--   empenhos       empenhos de cada pregão (nº e data)
--   empenho_itens  quanto de cada item entra no empenho (um empenho cobre vários itens)
--   entregas       entregas de cada item de um empenho (data e quantidade)
--
-- Valores totais e saldos NÃO são gravados: o app calcula na hora.
-- Cada usuário só vê e altera os próprios registros.
-- =====================================================================

-- ATENÇÃO: apaga a tabela antiga de clientes e todos os dados dela.
drop table if exists public.clientes cascade;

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

-- ---------------------------------------------------------------------
-- Pregões (dados gerais)
-- ---------------------------------------------------------------------
create table if not exists public.pregoes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  empresa     text not null check (char_length(trim(empresa)) between 1 and 200),
  orgao       text not null check (char_length(trim(orgao)) between 1 and 200),
  cidade      text,
  uf          char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  numero      text not null check (char_length(trim(numero)) between 1 and 50),  -- ex.: 129/2025
  data        date,
  vigencia_arp date,  -- fim da vigência da ARP (opcional; usado no relatório de vigência)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, empresa, orgao, numero)
);
-- para bancos criados antes desta coluna existir
alter table public.pregoes add column if not exists vigencia_arp date;
create index if not exists pregoes_user_idx on public.pregoes (user_id, data desc);

-- ---------------------------------------------------------------------
-- Itens da ARP
-- ---------------------------------------------------------------------
create table if not exists public.itens (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid(),
  pregao_id       uuid not null,
  descricao       text not null check (char_length(trim(descricao)) between 1 and 300),
  qtd_arp         numeric(14,3) not null check (qtd_arp > 0),
  valor_unitario  numeric(14,4) not null check (valor_unitario >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, pregao_id, user_id),
  foreign key (pregao_id, user_id) references public.pregoes (id, user_id) on delete cascade
);
create index if not exists itens_pregao_idx on public.itens (pregao_id);

-- ---------------------------------------------------------------------
-- Empenhos
-- ---------------------------------------------------------------------
create table if not exists public.empenhos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  pregao_id   uuid not null,
  numero      text not null check (char_length(trim(numero)) between 1 and 50),  -- ex.: 6532/2026
  data        date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, pregao_id, user_id),
  unique (pregao_id, numero),
  foreign key (pregao_id, user_id) references public.pregoes (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------
-- Itens de cada empenho (quantidade empenhada de cada item)
-- As chaves compostas garantem que o item e o empenho são do mesmo pregão.
-- Um item que já foi empenhado não pode ser excluído (exclua o empenho antes).
-- ---------------------------------------------------------------------
create table if not exists public.empenho_itens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  pregao_id   uuid not null,
  empenho_id  uuid not null,
  item_id     uuid not null,
  quantidade  numeric(14,3) not null check (quantidade > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id),
  unique (empenho_id, item_id),
  foreign key (empenho_id, pregao_id, user_id) references public.empenhos (id, pregao_id, user_id) on delete cascade,
  foreign key (item_id, pregao_id, user_id) references public.itens (id, pregao_id, user_id) on delete no action deferrable initially deferred
);
create index if not exists empenho_itens_item_idx on public.empenho_itens (item_id);

-- ---------------------------------------------------------------------
-- Entregas (de um item dentro de um empenho)
-- Valor unitário = o do item; valor total e saldo são calculados no app.
-- ---------------------------------------------------------------------
create table if not exists public.entregas (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid(),
  empenho_item_id  uuid not null,
  data             date,
  quantidade       numeric(14,3) not null check (quantidade > 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (empenho_item_id, user_id) references public.empenho_itens (id, user_id) on delete cascade
);
create index if not exists entregas_empenho_item_idx on public.entregas (empenho_item_id);

-- ---------------------------------------------------------------------
-- updated_at + segurança (RLS) nas cinco tabelas:
-- cada usuário logado só vê e altera os próprios registros.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['pregoes', 'itens', 'empenhos', 'empenho_itens', 'entregas'] loop
    execute format('drop trigger if exists %1$s_updated_at on public.%1$I', t);
    execute format('create trigger %1$s_updated_at before update on public.%1$I
                    for each row execute function public.set_updated_at()', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    execute format('drop policy if exists "%1$s_proprios" on public.%1$I', t);
    execute format('create policy "%1$s_proprios" on public.%1$I for all to authenticated
                    using ((select auth.uid()) = user_id)
                    with check ((select auth.uid()) = user_id)', t);
  end loop;
end;
$$;
