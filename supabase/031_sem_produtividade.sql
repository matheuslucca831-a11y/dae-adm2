-- =====================================================================
-- 031_sem_produtividade.sql — rodar depois do 030
-- Profissional que não entrega produtividade: sai da matriz e do "Quem falta".
-- =====================================================================
alter table public.funcionarios
  add column if not exists sem_produtividade boolean not null default false;
