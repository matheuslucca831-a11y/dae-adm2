-- =====================================================================
-- 035_producao_fechamento.sql — rodar depois do 034
-- Fechamento mensal da Atenção Especializada (produção das unidades).
-- Fase 1: modelo CAPS; por enquanto só o ADM-Central lança (a partir
-- das planilhas que as unidades mandam). As tabelas já preveem o vínculo
-- usuário ↔ unidade de produção para, depois, a própria unidade lançar.
-- =====================================================================

-- ---------- cadastros ----------
create table if not exists public.producao_modelos (
  id        smallserial primary key,
  codigo    text unique not null,
  nome      text not null,
  tem_indiv boolean not null default true,
  tem_grupo boolean not null default false,
  tem_vd    boolean not null default false,
  decimal   boolean not null default false,
  tem_meta  boolean not null default true,
  regra_total_pactuado text not null default 'todas_linhas'
    check (regra_total_pactuado in ('todas_linhas', 'linhas_com_producao'))
);

create table if not exists public.producao_unidades (
  id              serial primary key,
  nome            text not null unique,
  sigla           text,
  modelo_id       smallint not null references public.producao_modelos(id),
  unidade_id      uuid references public.unidades(id) on delete set null,
  bloco_relatorio text not null,
  ordem_relatorio smallint not null default 0,
  ativo           boolean not null default true
);

-- para a fase em que a unidade lança: quem lança por qual unidade de produção
create table if not exists public.producao_usuario_unidades (
  perfil_id           uuid not null references public.perfis(id) on delete cascade,
  unidade_producao_id int  not null references public.producao_unidades(id) on delete cascade,
  primary key (perfil_id, unidade_producao_id)
);

create table if not exists public.producao_indicadores (
  id                  serial primary key,
  modelo_id           smallint not null references public.producao_modelos(id),
  unidade_producao_id int references public.producao_unidades(id),
  nome                text not null,
  secao               text,
  ordem               smallint not null,
  agregacao_qd        text not null default 'soma' check (agregacao_qd in ('soma', 'media')),
  unidade_medida      text,
  extra_sem_meta      boolean not null default false,
  vigencia_inicio     date not null default '2026-01-01',
  vigencia_fim        date
);

create table if not exists public.producao_metas (
  id                  serial primary key,
  unidade_producao_id int not null references public.producao_unidades(id) on delete cascade,
  indicador_id        int not null references public.producao_indicadores(id) on delete cascade,
  meta_indiv          numeric,
  meta_grupo          numeric,
  meta_vd             numeric,
  meta_texto          text,
  vigencia_inicio     date not null,
  vigencia_fim        date,
  unique (unidade_producao_id, indicador_id, vigencia_inicio)
);

-- ---------- mês e fichas ----------
create table if not exists public.producao_competencias (
  id                serial primary key,
  ano               smallint not null,
  mes               smallint not null check (mes between 1 and 12),
  prazo             date not null,
  fechada           boolean not null default false,
  fechada_em        timestamptz,
  fechada_por       uuid,
  reabertura_motivo text,
  unique (ano, mes)
);

create table if not exists public.producao_envios (
  id                  bigserial primary key,
  unidade_producao_id int not null references public.producao_unidades(id),
  competencia_id      int not null references public.producao_competencias(id),
  status              text not null default 'rascunho'
                      check (status in ('rascunho', 'enviado', 'devolvido', 'aprovado')),
  origem              text not null default 'sistema' check (origem in ('sistema', 'importacao')),
  analise_critica     text,
  recebido_em         date,      -- dia em que a planilha da unidade chegou na DAE
  em_atraso           boolean not null default false,
  enviado_em          timestamptz,
  enviado_por         uuid,
  devolucao_motivo    text,
  aprovado_em         timestamptz,
  aprovado_por        uuid,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  unique (unidade_producao_id, competencia_id)
);

create table if not exists public.producao_valores (
  envio_id            bigint not null references public.producao_envios(id) on delete cascade,
  indicador_id        int not null references public.producao_indicadores(id),
  real_indiv          numeric check (real_indiv >= 0),
  real_grupo          numeric check (real_grupo >= 0),
  real_vd             numeric check (real_vd >= 0),
  sem_producao_motivo text check (sem_producao_motivo in ('afastado', 'ferias', 'sem_profissional', 'licenca', 'outros')),
  sem_producao_texto  text,
  observacao          text,
  primary key (envio_id, indicador_id),
  constraint producao_valores_outros_ck check (sem_producao_motivo is distinct from 'outros' or nullif(trim(coalesce(sem_producao_texto, '')), '') is not null)
);

create table if not exists public.producao_absenteismo (
  envio_id     bigint not null references public.producao_envios(id) on delete cascade,
  indicador_id int not null references public.producao_indicadores(id),
  faltas_indiv int check (faltas_indiv >= 0),
  faltas_grupo int check (faltas_grupo >= 0),
  primary key (envio_id, indicador_id)
);

create table if not exists public.producao_eventos (
  id             bigserial primary key,
  envio_id       bigint references public.producao_envios(id) on delete cascade,
  competencia_id int references public.producao_competencias(id) on delete cascade,
  user_id        uuid,
  usuario_nome   text,
  acao           text not null,
  de_status      text,
  para_status    text,
  motivo         text,
  criado_em      timestamptz not null default now()
);
create index if not exists producao_eventos_envio on public.producao_eventos (envio_id, criado_em);

-- ---------- regras ----------
create or replace function public.producao_log(p_envio bigint, p_comp int, p_acao text, p_de text, p_para text, p_motivo text)
returns void language sql security definer set search_path = public as $$
  insert into producao_eventos (envio_id, competencia_id, user_id, usuario_nome, acao, de_status, para_status, motivo)
  values (p_envio, p_comp, auth.uid(), (select nome from perfis where id = auth.uid()), p_acao, p_de, p_para, p_motivo);
$$;
revoke execute on function public.producao_log(bigint, int, text, text, text, text) from public, anon, authenticated;

-- ficha: competência fechada trava; atraso pelo prazo; quem/quando de cada status; log
create or replace function public.tg_producao_envio() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select * into c from producao_competencias where id = new.competencia_id;
  if c.fechada and auth.uid() is not null then
    raise exception 'A competência %/% está fechada. Reabra o mês para alterar.', lpad(c.mes::text, 2, '0'), c.ano;
  end if;
  if tg_op = 'UPDATE' then
    new.criado_em := old.criado_em;
    if old.status = 'aprovado' and new.status = 'aprovado' and auth.uid() is not null then
      raise exception 'Ficha conferida: reabra a ficha antes de alterar';
    end if;
  end if;
  new.em_atraso := coalesce(new.recebido_em > c.prazo, false);
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'aprovado' then
      new.aprovado_em := now(); new.aprovado_por := auth.uid();
    elsif new.status = 'enviado' then
      new.enviado_em := now(); new.enviado_por := auth.uid();
    elsif new.status = 'devolvido' and nullif(trim(coalesce(new.devolucao_motivo, '')), '') is null then
      raise exception 'Escreva o motivo da devolução';
    end if;
    if new.status <> 'aprovado' then new.aprovado_em := null; new.aprovado_por := null; end if;
  end if;
  new.analise_critica := nullif(trim(new.analise_critica), '');
  new.atualizado_em := now();
  return new;
end $$;
revoke execute on function public.tg_producao_envio() from public, anon, authenticated;

create or replace function public.tg_producao_envio_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform producao_log(new.id, new.competencia_id, 'criar', null, new.status, null);
  elsif new.status is distinct from old.status then
    perform producao_log(new.id, new.competencia_id,
      case new.status when 'aprovado' then 'aprovar' when 'enviado' then 'enviar' when 'devolvido' then 'devolver'
                      else case when old.status = 'aprovado' then 'reabrir_ficha' else 'voltar_rascunho' end end,
      old.status, new.status, case when new.status = 'devolvido' then new.devolucao_motivo end);
  end if;
  return null;
end $$;
revoke execute on function public.tg_producao_envio_log() from public, anon, authenticated;

drop trigger if exists producao_envios_regras on public.producao_envios;
create trigger producao_envios_regras before insert or update on public.producao_envios
  for each row execute function public.tg_producao_envio();
drop trigger if exists producao_envios_log on public.producao_envios;
create trigger producao_envios_log after insert or update on public.producao_envios
  for each row execute function public.tg_producao_envio_log();

-- valores e absenteísmo: só com a ficha aberta (não conferida) e o mês aberto
create or replace function public.tg_producao_valor() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_envio bigint := coalesce(new.envio_id, old.envio_id); e record;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select en.status, c.fechada into e
    from producao_envios en join producao_competencias c on c.id = en.competencia_id where en.id = v_envio;
  if e.fechada then raise exception 'A competência está fechada. Reabra o mês para alterar.'; end if;
  if e.status = 'aprovado' then raise exception 'Ficha conferida: reabra a ficha antes de alterar'; end if;
  if tg_op <> 'DELETE' and tg_table_name = 'producao_valores' then
    if new.sem_producao_motivo is not null then
      new.real_indiv := null; new.real_grupo := null; new.real_vd := null;
    else
      new.sem_producao_texto := null;
    end if;
    new.sem_producao_texto := nullif(trim(new.sem_producao_texto), '');
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.tg_producao_valor() from public, anon, authenticated;

drop trigger if exists producao_valores_regras on public.producao_valores;
create trigger producao_valores_regras before insert or update or delete on public.producao_valores
  for each row execute function public.tg_producao_valor();
drop trigger if exists producao_absenteismo_regras on public.producao_absenteismo;
create trigger producao_absenteismo_regras before insert or update or delete on public.producao_absenteismo
  for each row execute function public.tg_producao_valor();

-- mês: fechar registra quem; reabrir exige motivo; tudo no log
create or replace function public.tg_producao_competencia() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.fechada is distinct from old.fechada then
    if new.fechada then
      new.fechada_em := now(); new.fechada_por := auth.uid();
      perform producao_log(null, new.id, 'fechar', null, null, null);
    else
      if nullif(trim(coalesce(new.reabertura_motivo, '')), '') is null then
        raise exception 'Escreva o motivo para reabrir o mês';
      end if;
      new.fechada_em := null; new.fechada_por := null;
      perform producao_log(null, new.id, 'reabrir', null, null, new.reabertura_motivo);
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.tg_producao_competencia() from public, anon, authenticated;

drop trigger if exists producao_competencias_regras on public.producao_competencias;
create trigger producao_competencias_regras before update on public.producao_competencias
  for each row execute function public.tg_producao_competencia();

-- ---------- acesso: por enquanto só o ADM-Central ----------
do $$
declare t text;
begin
  foreach t in array array['producao_modelos','producao_unidades','producao_usuario_unidades','producao_indicadores',
                           'producao_metas','producao_competencias','producao_envios','producao_valores',
                           'producao_absenteismo','producao_eventos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_central', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select is_central())) with check ((select is_central()))', t || '_central', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------- carga inicial: CAPS (Anexo A.1) ----------
insert into producao_modelos (codigo, nome, tem_indiv, tem_grupo)
values ('CAPS', 'CAPS', true, true) on conflict (codigo) do nothing;

insert into producao_unidades (nome, sigla, modelo_id, unidade_id, bloco_relatorio, ordem_relatorio)
select x.nome, x.sigla, (select id from producao_modelos where codigo = 'CAPS'),
       (select id from unidades u where upper(u.nome) = x.nome limit 1), 'CAPS', x.ordem
  from (values ('CAPS I', 'CAPS I', 1), ('CAPS AD', 'CAPS AD', 2), ('CAPS IJ', 'CAPS IJ', 3)) x(nome, sigla, ordem)
on conflict (nome) do nothing;

insert into producao_indicadores (modelo_id, nome, secao, ordem, extra_sem_meta)
select (select id from producao_modelos where codigo = 'CAPS'), x.nome, x.secao, x.ordem, x.extra
  from (values
    ('Atendimentos de Enfermagem', null, 1, false),
    ('Casos Novos (novas procuras do serviço)', null, 2, false),
    ('Ceramista', null, 3, false),
    ('Educação Física', null, 4, false),
    ('Enfermeiro (a)', null, 5, false),
    ('Farmácia', null, 6, false),
    ('Matriciamento (por casos)', null, 7, false),
    ('Pacientes Ativos (pcts que retomaram tratamento)', null, 8, false),
    ('Psicologia', null, 9, false),
    ('Psiquiatria', null, 10, false),
    ('Psiquiatria Costa Sul', null, 11, false),
    ('Serviço Social', null, 12, false),
    ('Terapia Ocupacional', null, 13, false),
    ('Total de participantes das ativ.', null, 14, false),
    ('Visita Domiciliar', null, 15, false),
    ('Café da manhã', 'Extras', 16, true),
    ('Almoço', 'Extras', 17, true)
  ) x(nome, secao, ordem, extra)
 where not exists (select 1 from producao_indicadores i where i.modelo_id = (select id from producao_modelos where codigo = 'CAPS') and i.nome = x.nome);

insert into producao_metas (unidade_producao_id, indicador_id, meta_indiv, meta_grupo, vigencia_inicio)
select u.id, i.id, m.ind, m.gru, date '2026-01-01'
  from (values
    ('CAPS I',  'Atendimentos de Enfermagem', 200, null), ('CAPS AD', 'Atendimentos de Enfermagem', 200, null), ('CAPS IJ', 'Atendimentos de Enfermagem', 60, null),
    ('CAPS I',  'Educação Física', null, 4), ('CAPS AD', 'Educação Física', null, 4),
    ('CAPS I',  'Enfermeiro (a)', 60, 2), ('CAPS AD', 'Enfermeiro (a)', 60, 1), ('CAPS IJ', 'Enfermeiro (a)', 60, 2),
    ('CAPS I',  'Farmácia', 200, null), ('CAPS AD', 'Farmácia', 200, null), ('CAPS IJ', 'Farmácia', 100, null),
    ('CAPS I',  'Psicologia', 100, 2), ('CAPS AD', 'Psicologia', 100, 2), ('CAPS IJ', 'Psicologia', 100, 2),
    ('CAPS I',  'Psiquiatria', 200, null),
    ('CAPS I',  'Psiquiatria Costa Sul', 120, null),
    ('CAPS I',  'Serviço Social', 100, 2), ('CAPS AD', 'Serviço Social', 100, 2), ('CAPS IJ', 'Serviço Social', 100, 2),
    ('CAPS I',  'Terapia Ocupacional', 90, 4), ('CAPS AD', 'Terapia Ocupacional', 40, 1), ('CAPS IJ', 'Terapia Ocupacional', 40, 2)
  ) m(unidade, indicador, ind, gru)
  join producao_unidades u on u.nome = m.unidade
  join producao_indicadores i on i.nome = m.indicador and i.modelo_id = u.modelo_id
on conflict (unidade_producao_id, indicador_id, vigencia_inicio) do nothing;
