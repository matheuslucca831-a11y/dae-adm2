-- =====================================================================
-- 030_produtividade_atendimentos.sql — rodar depois do 029
-- Produtividade: primeiro registra a entrada (chegou), depois os atendimentos.
-- =====================================================================
alter table public.produtividades
  add column if not exists atendimentos integer;
alter table public.produtividades drop constraint if exists produtividade_atendimentos_ck;
alter table public.produtividades add constraint produtividade_atendimentos_ck check (atendimentos is null or atendimentos >= 0);
