-- =====================================================================
-- 034_produtividade_contagem.sql — rodar depois do 033
-- Contagem dia a dia (igual à planilha): em cada produtividade
-- (profissional + unidade + mês), atendidos e faltas por dia.
-- Os totais vão sozinhos para produtividades.atendimentos e .faltas.
-- =====================================================================
alter table public.produtividades
  add column if not exists faltas integer;

create table if not exists public.produtividade_dias (
  produtividade_id uuid not null references public.produtividades(id) on delete cascade,
  dia        smallint not null check (dia between 1 and 31),
  atendidos  integer not null default 0 check (atendidos >= 0),
  faltas     integer not null default 0 check (faltas >= 0),
  atualizado_em timestamptz not null default now(),
  primary key (produtividade_id, dia)
);

alter table public.produtividade_dias enable row level security;
drop policy if exists produtividade_dias_central on public.produtividade_dias;
create policy produtividade_dias_central on public.produtividade_dias for all to authenticated
  using ((select is_central())) with check ((select is_central()));
revoke all on public.produtividade_dias from anon;
grant select, insert, update, delete on public.produtividade_dias to authenticated;

-- soma do mês na produtividade (atendimentos e faltas)
create or replace function public.tg_produtividade_dias_total() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id uuid := coalesce(new.produtividade_id, old.produtividade_id);
begin
  update produtividades p
     set atendimentos = s.at, faltas = s.fa
    from (select coalesce(sum(atendidos), 0)::int at, coalesce(sum(faltas), 0)::int fa,
                 count(*) n
            from produtividade_dias where produtividade_id = v_id) s
   where p.id = v_id;
  return null;
end $$;
revoke execute on function public.tg_produtividade_dias_total() from public, anon, authenticated;

drop trigger if exists produtividade_dias_total on public.produtividade_dias;
create trigger produtividade_dias_total after insert or update or delete on public.produtividade_dias
  for each row execute function public.tg_produtividade_dias_total();

alter table public.produtividades drop constraint if exists produtividade_faltas_ck;
alter table public.produtividades add constraint produtividade_faltas_ck check (faltas is null or faltas >= 0);
