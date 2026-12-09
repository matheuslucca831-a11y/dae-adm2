-- =====================================================================
-- 029_livro_protocolo.sql — rodar depois do 028
-- Envio ao RH pelo livro (caderno) de protocolo, sem gerar Aviso:
-- para um ou dois documentos, a DAE anota no livro e entrega no RH.
-- Guarda a página e/ou o dia do livro e se foi na frente ou no verso.
-- =====================================================================
alter table public.lancamentos
  add column if not exists livro_pagina text,
  add column if not exists livro_data   date,
  add column if not exists livro_lado   text;
alter table public.lancamentos drop constraint if exists lancamentos_livro_lado_ck;
alter table public.lancamentos add constraint lancamentos_livro_lado_ck check (livro_lado is null or livro_lado in ('Frente', 'Verso'));

-- Roda por último ("zzzz"), depois das regras de envio: só vale para pedido enviado ao RH
create or replace function public.tg_lancamento_livro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.livro_pagina := nullif(trim(new.livro_pagina), '');
  if new.situacao_rh not in ('Enviado ao RH', 'Concluído') then
    -- desfez o envio (ou ainda não foi): sai do livro
    new.livro_pagina := null; new.livro_data := null; new.livro_lado := null;
    return new;
  end if;
  if new.livro_pagina is null and new.livro_data is null then
    new.livro_lado := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.livro_pagina is null and old.livro_data is null
     and exists (select 1 from aviso_rh_itens where lancamento_id = new.id) then
    raise exception 'Este pedido já está num Aviso RH; não precisa do livro de protocolo';
  end if;
  -- data do envio = dia anotado no livro
  if new.livro_data is not null and (tg_op = 'INSERT' or old.situacao_rh is distinct from new.situacao_rh or old.livro_data is distinct from new.livro_data) then
    new.enviado_rh_em := (new.livro_data + time '12:00') at time zone 'America/Sao_Paulo';
  end if;
  return new;
end $$;
revoke execute on function public.tg_lancamento_livro() from public, anon, authenticated;

drop trigger if exists lancamentos_zzzz_livro on public.lancamentos;
create trigger lancamentos_zzzz_livro before insert or update on public.lancamentos
  for each row execute function public.tg_lancamento_livro();
