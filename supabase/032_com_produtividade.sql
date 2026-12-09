-- =====================================================================
-- 032_com_produtividade.sql — rodar depois do 031
-- Quem entra na produtividade: os médicos (automático) e quem for incluído
-- (com_produtividade), menos quem foi tirado (sem_produtividade).
-- Registrar uma produtividade para alguém já o inclui.
-- =====================================================================
alter table public.funcionarios
  add column if not exists com_produtividade boolean not null default false;

create or replace function public.tg_produtividade() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.criado_por := old.criado_por; new.criado_em := old.criado_em;
  end if;
  if tg_op = 'INSERT' or new.funcionario_id is distinct from old.funcionario_id then
    select nome, coalesce(new.vinculo, vinculo) into new.funcionario_nome, new.vinculo
      from funcionarios where id = new.funcionario_id;
    -- quem recebe produtividade passa a fazer parte da lista
    update funcionarios set com_produtividade = true, sem_produtividade = false
     where id = new.funcionario_id and (not com_produtividade or sem_produtividade);
  end if;
  if tg_op = 'INSERT' or new.unidade_id is distinct from old.unidade_id then
    new.unidade_nome := (select nome from unidades where id = new.unidade_id);
  end if;
  if new.categoria <> 'Outros' then new.categoria_outro := null; end if;
  new.categoria_outro := nullif(trim(new.categoria_outro), '');
  new.observacao := nullif(trim(new.observacao), '');
  new.carga_horaria := nullif(trim(new.carga_horaria), '');
  new.atualizado_em := now();
  return new;
end $$;
revoke execute on function public.tg_produtividade() from public, anon, authenticated;
