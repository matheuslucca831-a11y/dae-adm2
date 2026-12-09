-- =====================================================================
-- 028_produtividade.sql — rodar depois do 027
-- Produtividade (metas) dos profissionais, por competência e por UNIDADE:
-- quem atende em mais de uma unidade tem uma produtividade em cada uma.
-- Só o ADM-Central vê e lança. Tudo fica no histórico.
-- =====================================================================
create table if not exists public.produtividades (
  id               uuid primary key default gen_random_uuid(),
  funcionario_id   uuid not null references public.funcionarios(id) on delete restrict,
  funcionario_nome text not null default '',
  unidade_id       uuid references public.unidades(id) on delete restrict,
  unidade_nome     text,
  competencia      date not null check (extract(day from competencia) = 1),   -- 1º dia do mês
  categoria        text not null default 'Meta',
  categoria_outro  text,
  carga_horaria    text,
  vinculo          text,
  data_registro    date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  data_cumprimento date,
  observacao       text,
  criado_por       uuid default auth.uid(),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint produtividade_outro_ck check (categoria <> 'Outros' or nullif(trim(coalesce(categoria_outro, '')), '') is not null)
);
create index if not exists produtividades_competencia on public.produtividades (competencia, funcionario_nome);
create index if not exists produtividades_funcionario on public.produtividades (funcionario_id, competencia);

-- nome do profissional e da unidade gravados junto (para relatório), e vínculo padrão do cadastro
create or replace function public.tg_produtividade() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.criado_por := old.criado_por; new.criado_em := old.criado_em;
  end if;
  if tg_op = 'INSERT' or new.funcionario_id is distinct from old.funcionario_id then
    select nome, coalesce(new.vinculo, vinculo) into new.funcionario_nome, new.vinculo
      from funcionarios where id = new.funcionario_id;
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

drop trigger if exists produtividades_dados on public.produtividades;
create trigger produtividades_dados before insert or update on public.produtividades
  for each row execute function public.tg_produtividade();
drop trigger if exists produtividades_historico on public.produtividades;
create trigger produtividades_historico after insert or update or delete on public.produtividades
  for each row execute function public.tg_historico();

alter table public.produtividades enable row level security;
drop policy if exists produtividades_central on public.produtividades;
create policy produtividades_central on public.produtividades for all to authenticated
  using ((select is_central())) with check ((select is_central()));
revoke all on public.produtividades from anon;
grant select, insert, update, delete on public.produtividades to authenticated;

-- excluir funcionário duplicado (026): a produtividade também passa para o cadastro certo
create or replace function public.excluir_funcionario(p_funcionario uuid, p_destino uuid default null)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  f record; d record; v_para text;
  n_ped int; n_com int; n_rel int; n_sug int; n_prod int;
begin
  if not is_central() then raise exception 'Apenas o ADM-Central exclui funcionários'; end if;

  select id, nome, situacao into f from funcionarios where id = p_funcionario;
  if not found then raise exception 'Funcionário não encontrado'; end if;
  if f.situacao <> 'Inativo' then
    raise exception 'Inative o cadastro de % antes de excluir permanentemente', f.nome;
  end if;

  select count(*) into n_ped from lancamentos where funcionario_id = f.id;
  select count(*) into n_com from comunicados_1doc where funcionario_id = f.id;
  select count(*) into n_rel from relacao_itens where funcionario_id = f.id;
  select count(*) into n_sug from sugestoes_cadastro where funcionario_id = f.id;
  select count(*) into n_prod from produtividades where funcionario_id = f.id;

  if n_ped + n_com + n_rel + n_sug + n_prod > 0 then
    if p_destino is null then
      raise exception '% tem % pedido(s)/avaliação(ões) e % produtividade(s). Escolha para qual cadastro eles vão antes de excluir.', f.nome, n_ped, n_prod;
    end if;
    if p_destino = f.id then raise exception 'Escolha outro funcionário para receber os pedidos'; end if;
    select id, nome into d from funcionarios where id = p_destino;
    if not found then raise exception 'Funcionário de destino não encontrado'; end if;
    v_para := d.nome;

    update lancamentos set funcionario_id = d.id where funcionario_id = f.id;
    update comunicados_1doc set funcionario_id = d.id where funcionario_id = f.id;
    delete from relacao_itens r where r.funcionario_id = f.id
       and exists (select 1 from relacao_itens x where x.relacao_id = r.relacao_id and x.funcionario_id = d.id);
    update relacao_itens set funcionario_id = d.id where funcionario_id = f.id;
    update sugestoes_cadastro set funcionario_id = d.id where funcionario_id = f.id;
    update produtividades set funcionario_id = d.id where funcionario_id = f.id;
  end if;

  delete from funcionarios where id = f.id;

  return jsonb_build_object('excluido', f.nome, 'pedidos_movidos', n_ped, 'produtividades_movidas', n_prod, 'para', v_para);
end $$;
revoke execute on function public.excluir_funcionario(uuid, uuid) from public, anon;
grant execute on function public.excluir_funcionario(uuid, uuid) to authenticated;
