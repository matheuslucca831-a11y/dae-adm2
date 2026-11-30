-- =====================================================================
-- 027_cartao_qualquer_vinculo.sql — rodar depois do 026
-- Cartão/Espelho de ponto pode ser lançado para qualquer vínculo
-- (médicos FSPSS e PJ também entregam). A Ocorrência de ponto continua
-- só para FSPSS. Nos Pedidos, o cartão aparece como "Cartão de ponto".
-- =====================================================================
create or replace function public.tg_lancamento_regras_ponto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.categoria <> 'ponto_ausencias' or auth.uid() is null then return new; end if;

  if new.tipo = 'Ocorrência de ponto' then
    if coalesce(new.vinculo, '') <> 'FSPSS' then
      raise exception 'Ocorrência de ponto é só para funcionários FSPSS. Os demais usam o Cartão de Ponto mensal';
    end if;
    if new.motivo_ocorrencia is null then raise exception 'Escolha a justificativa da ocorrência'; end if;
    if new.data_inicio is null then raise exception 'Informe a data da ocorrência'; end if;
    if new.motivo_ocorrencia = 'Anomalia no funcionamento do REP' and nullif(trim(coalesce(new.testemunha, '')), '') is null then
      raise exception 'Anomalia no REP exige o nome da testemunha';
    end if;
    if new.motivo_ocorrencia = 'Outros' and nullif(trim(coalesce(new.obs, '')), '') is null then
      raise exception 'Em "Outros", descreva a ocorrência';
    end if;
  else
    new.motivo_ocorrencia := null; new.testemunha := null;
    new.horario_entrada := null; new.horario_saida_almoco := null;
    new.horario_retorno_almoco := null; new.horario_saida := null;
  end if;

  if new.tipo = 'Cartão/Espelho de Ponto + Justificativa' then
    if coalesce(new.referencia, '') !~ '^(0[1-9]|1[0-2])/[0-9]{4}$' then
      raise exception 'Informe o mês de referência do cartão';
    end if;
    new.data_inicio := null; new.qtd_dias := null; new.data_retorno := null;
  end if;

  return new;
end $$;
revoke execute on function public.tg_lancamento_regras_ponto() from public, anon, authenticated;
