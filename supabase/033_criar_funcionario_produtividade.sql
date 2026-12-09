-- =====================================================================
-- 033_criar_funcionario_produtividade.sql — rodar depois do 032
-- Cadastro novo já grava se entrega produtividade (marcado/desmarcado na hora).
-- =====================================================================
create or replace function public.criar_funcionario(p_funcionario jsonb, p_lotacoes jsonb default '[]'::jsonb)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid; l jsonb; h jsonb; v_lot uuid;
begin
  if not is_central() then raise exception 'Apenas o ADM-Central cadastra funcionários'; end if;

  begin
    insert into funcionarios (nome, matricula, cpf, cns, rg, sexo, data_nascimento, cargo, cbo, conselho,
                              numero_conselho, conselho_uf, vinculo, forma_contratacao, carga_horaria_semanal,
                              obs, exige_1doc, destino_1doc, vinculo_2, forma_contratacao_2, matricula_2,
                              sem_produtividade, com_produtividade)
    select trim(x.nome), x.matricula, nullif(regexp_replace(coalesce(x.cpf, ''), '\D', '', 'g'), ''),
           nullif(regexp_replace(coalesce(x.cns, ''), '\D', '', 'g'), ''), x.rg, x.sexo, x.data_nascimento,
           x.cargo, x.cbo, x.conselho, x.numero_conselho, x.conselho_uf, x.vinculo, x.forma_contratacao,
           x.carga_horaria_semanal, x.obs, coalesce(x.exige_1doc, false), x.destino_1doc,
           x.vinculo_2, x.forma_contratacao_2, x.matricula_2,
           coalesce(x.sem_produtividade, false), coalesce(x.com_produtividade, false)
      from jsonb_populate_record(null::funcionarios, p_funcionario) x
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Já existe um funcionário cadastrado com este CPF';
  end;

  for l in select * from jsonb_array_elements(coalesce(p_lotacoes, '[]'::jsonb)) loop
    insert into lotacoes (funcionario_id, unidade_id, carga_horaria, data_inicio, obs)
    values (v_id, (l->>'unidade_id')::uuid, nullif(l->>'carga_horaria', '')::int,
            coalesce(nullif(l->>'data_inicio', '')::date, current_date), nullif(l->>'obs', ''))
    returning id into v_lot;

    for h in select * from jsonb_array_elements(coalesce(l->'horarios', '[]'::jsonb)) loop
      insert into horarios (lotacao_id, dia_semana, frequencia, entrada, saida, data_referencia, obs)
      values (v_lot, nullif(h->>'dia_semana', ''), coalesce(nullif(h->>'frequencia', ''), 'Semanal'),
              nullif(h->>'entrada', '')::time, nullif(h->>'saida', '')::time,
              nullif(h->>'data_referencia', '')::date, nullif(h->>'obs', ''));
    end loop;
  end loop;

  return v_id;
end $$;
