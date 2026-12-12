-- =====================================================================
-- Vigência da ARP (dez/2026)
-- Acrescenta ao pregão o campo "Vigência da ARP até", usado no relatório
-- "Vigência das ARPs". Não apaga nem altera nenhum dado.
--
-- Como rodar: Supabase > SQL Editor > New query > cole TODO este texto > Run.
-- Pode rodar mais de uma vez sem problema.
-- =====================================================================

alter table public.pregoes add column if not exists vigencia_arp date;

-- Atualiza o cache do Supabase para o app enxergar a coluna nova na hora
notify pgrst, 'reload schema';
