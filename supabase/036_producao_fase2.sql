-- =====================================================================
-- 036_producao_fase2.sql — rodar depois do 035
-- Fase 2 do fechamento: todas as unidades da Atenção Especializada e os
-- especialistas da AB (uma "unidade de produção" por categoria), com os
-- indicadores e as metas do Anexo A da especificação (base: novembro/2026).
-- Meta em texto ("2 ou 2 VD", "2 OU 4") fica só nas colunas sem número.
-- =====================================================================

insert into producao_modelos (codigo, nome, tem_indiv, tem_grupo, tem_vd, decimal, tem_meta) values
  ('CENTRO_SAUDE', 'Centros de Saúde', true, false, false, false, true),
  ('REABILITACAO', 'Reabilitação', true, false, false, false, true),
  ('SO_ANALISE', 'Só análise crítica', true, false, false, false, false),
  ('CIAMA', 'CIAMA', true, false, false, false, true),
  ('BLH', 'Banco de Leite Humano', true, false, false, true, true),
  ('CEMIN', 'CEMIN', true, false, false, false, true),
  ('SERIE_PMEC', 'Melhor em Casa (série)', true, false, false, true, false),
  ('SERIE_GESTACIONAL', 'Centro Gestacional (série)', true, false, false, false, false),
  ('AB_SERVICO_SOCIAL', 'Assistente social na AB', true, true, true, false, true),
  ('AB_NUTRICAO', 'Nutricionista na AB', true, true, true, false, true),
  ('AB_PSICOLOGIA', 'Psicólogo na AB', true, true, true, false, true),
  ('AB_FONO', 'Fonoaudiólogo na AB', true, true, false, false, true)
on conflict (codigo) do update set nome = excluded.nome, tem_indiv = excluded.tem_indiv, tem_grupo = excluded.tem_grupo, tem_vd = excluded.tem_vd, decimal = excluded.decimal, tem_meta = excluded.tem_meta;

insert into producao_unidades (nome, sigla, modelo_id, unidade_id, bloco_relatorio, ordem_relatorio)
select x.nome, x.sigla, (select id from producao_modelos where codigo = x.modelo), (select id from unidades u where upper(u.nome) = upper(x.sist) limit 1), x.bloco, x.ordem
  from (values
    ('C. Esp. Costa Norte', 'CECN', 'CENTRO_SAUDE', 'CECN', 'CENTROS_SAUDE', 1),
    ('Centro de Saúde II', 'CS II', 'CENTRO_SAUDE', 'CENTRO DE SAÚDE II', 'CENTROS_SAUDE', 2),
    ('C. S. Topolândia', 'CS Topolândia', 'CENTRO_SAUDE', 'CS TOPOLÂNDIA', 'CENTROS_SAUDE', 3),
    ('C. S. Boiçucanga', 'CS Boiçucanga', 'CENTRO_SAUDE', 'CS BOIÇUCANGA', 'CENTROS_SAUDE', 4),
    ('CER III Topolândia', 'CER III', 'REABILITACAO', 'REABILITAÇÃO TOPOLÂNDIA', 'REABILITACAO', 1),
    ('CR Boiçucanga', 'CR Boiçucanga', 'REABILITACAO', 'REABILITAÇÃO CS', 'REABILITACAO', 2),
    ('Reforça', 'Reforça', 'SO_ANALISE', 'REFORÇA', 'REABILITACAO', 3),
    ('CIAMA Topolândia', 'CIAMA Topo', 'CIAMA', 'CIAMA TOPOLÂNDIA', 'CIAMA_BLH', 1),
    ('CIAMA Costa Sul', 'CIAMA CS', 'CIAMA', 'CIAMA COSTA SUL', 'CIAMA_BLH', 2),
    ('Banco de Leite Humano', 'BLH', 'BLH', null, 'CIAMA_BLH', 3),
    ('CEMIN', 'CEMIN', 'CEMIN', 'CEMIN', 'CEMIN', 1),
    ('Melhor em Casa (PMEC)', 'PMEC', 'SERIE_PMEC', 'PMEC', 'PMEC', 1),
    ('Centro Gestacional', 'Gestacional', 'SERIE_GESTACIONAL', 'CENTRO GESTACIONAL', 'GESTACIONAL', 1),
    ('Assistente social na AB', 'Serviço Social AB', 'AB_SERVICO_SOCIAL', null, 'AB', 1),
    ('Nutricionista na AB', 'Nutrição AB', 'AB_NUTRICAO', null, 'AB', 2),
    ('Psicólogo na AB', 'Psicologia AB', 'AB_PSICOLOGIA', null, 'AB', 3),
    ('Fonoaudiólogo na AB', 'Fono AB', 'AB_FONO', null, 'AB', 4)
  ) x(nome, sigla, modelo, sist, bloco, ordem)
on conflict (nome) do nothing;

-- indicadores e metas (formato compacto: @MODELO|unidades... e depois nome|seção|agregação|medida|meta por unidade;
-- a meta é um número (individual) ou "indiv~grupo~vd~texto", ou um texto como "2 ou 2 VD")
do $do$
declare
  dados text := $d$
@CENTRO_SAUDE|C. Esp. Costa Norte|Centro de Saúde II|C. S. Topolândia|C. S. Boiçucanga
Alergologia|||||||
Amb. Hanseníase (MH)|||||||
Amb. Pequenas Cirurgias|||||||
Anestesiologia|||||30||20
Cardiologia||||40|100|50|70
Coleta de Papanicolaou (Médico)|||||||
Coleta de Papanicolaou (Enfermeiro)|||||||
Colposcopia|||||80||
Consulta de Enfermagem|||||||80
Consulta de Enfermagem Saúde Mental|||||||
Dermatologia||||30|50|50|30
Eletrocardiograma||||130|220||230
Endocrinologia||||120|||50
Fonoaudiologia - Atendimentos||||120|120|120|120
Fonoaudiologia - Grupos|||||||
Ginecologia||||50|70|120|90
Infectologia|||||20||
Inserção/Retirada de DIU (Enfermeiro)|||||||
Neurologia Adultos|||||80||40
Neurologia Infantil|||||||
Nutrição Atendimentos Adultos||||160|160|160|160
Nutrição Atendimentos Infantil|||||||
Nutrição - Grupos|||||||
Nutrição - Visitas Domiciliares|||||||
Ortopedia||||140|60||260
Otorrinolaringologia||||40|90||20
Pediatria||||120|60|50|80
Pré-Natal de Alto Risco (Ginecologia)|||||||
Procedimento Enfermagem||||680|800|280|880
Psicologia - Vitimas de Violências|||||||
Psicologia Ambulatorial||||100|100|100|100
Psiquiatria Adulto|||||400||230
Psiquiatria Infantil|||||50||
Reumatologia|||||85||
Serviço Social - Atendimentos||||100|100|100|100
Serviço Social - Grupos||||2 ou 2 VD|2 ou 2 VD|2 ou 2 VD|2 ou 2 VD
Serviço Social - Visitas Domiciliares||||2 ou 2 Grupos|2 ou 2 Grupos|2 ou 2 Grupos|2 ou 2 Grupos
@REABILITACAO|CER III Topolândia|CR Boiçucanga
Assistente Social||||100|100
Clínico Geral||||100|20
Enfermeiro||||150|150
Fisioterapia Neurológica||||450|
Fisioterapia Ortopédica||||450|450
Fonoaudiólogo Atendimentos||||120|120
Fonoaudiólogo Exames||||400|
Neurologista||||20|
Neurologista Pediátrico||||20|20
Nutricionista||||160|160
Otorrinolaringologista||||50|
Pediatra||||20|50
Procedimentos de Enfermagem||||350|1000
Psicólogo||||200|100
Passe Livre||||0|0
Terapeuta Ocupacional||||300|200
@CIAMA|CIAMA Topolândia|CIAMA Costa Sul
Atividades Coletivas||||0|0
Enfermeiro||||150|150
Fonoaudiologia||||120|120
Nutrição||||160|160
Odontopediatra||||30|30
Pediatria||||250|300
Planejamento Familiar (Medico)||||0|0
Pré-Natal de Alto Risco||||0|0
Procedimentos de Enfermagem||||400|370
Psicologia||||100|100
Serviço Social||||100|100
Terapia Ocupacional||||40|20
Teste da orelhinha||||0|0
Ultrassonografia||||0|60
Visita Domiciliar||||30|15
@BLH|Banco de Leite Humano
Coleta Ilhabela (Litros)|||litros|4.9
Coleta São Sebastião (Litros)|||litros|12.9
Distribuidos Caraguatatuba (Litros)|||litros|6.85
Distribuidos Ilhabela (Litros)|||litros|1
Distribuidos para São Sebastião (Litros)|||litros|8.15
Distribuidos por São Sebastião (Litros)|||litros|
Doadoras||||20
Microbiologias||||47
Receptores||||18
Teste de qualidade - Acidez||||141.75
Teste de qualidade - Crematócito||||141.75
@CEMIN|CEMIN
Casos novos||||0
Enfermeiro||||80
Farmacia||||150
Ginecologia/colposcopia||||5
Infectologia||||200
Nutrição||||160
Procedimentos de Enfermagem||||200
Psicologia||||100
Serviço Social||||100
Visita Domiciliar||||4
@SERIE_PMEC|
Enfermeiro - Atedimentos|||
Fisioterapeuta - Atedimentos|||
Médico - Atedimentos|||
Procedimentos de Enfermagem|||
Teleatendimento|||
Visitas Domiciliares Realizadas|||
Pacientes ativos|||
Admissões|||
KM Percorrido|||km
Capacidade utilizada (%)||media|%
Avaliação/Elegibilidade|||
Alta Clinicas|||
Encaminhamentos APS|||
Encaminhamentos Especialidades|||
Encaminhamentos Urg. Emerg.|||
Reinternações após avaliação|||
Reuniões de equipe|||
Cuidados Paliativos|||
Óbitos|||
@SERIE_GESTACIONAL|
Acolhimento|||
Acupuntura|||
Auriculoterapia|||
Alto risco|||
Aromaterapia|||
Arteterapia|||
Curso de Casais|||
Dança|||
Drenagem Linfática|||
Enfermagem obstétrica - acolhimento, aula e plano de Parto|||
Fisioterapia|||
Florais|||
Hidroterapia|||
Massoterapia|||
MTC - Medicina tradicional chinesa - acupuntura, auriculoterapia e ventosa|||
Naturopatia|||
Pilates|||
PNL para pais|||
Psicoembriologia|||
Quiropraxia|||
Reflexologia|||
Reiki|||
Shantala|||
TCI - TERAPIA COMUNITÁRIA INTEGRATIVA doulas, roda de luto pré natal; roda de planejamento, roda de conversa, curso de casais, eventos|||
Tai Chi|||
Yoga|||
Musicoterapia|||
Escalda-pés|||
@AB_SERVICO_SOCIAL|Assistente social na AB
Reserva Indígena + Montão de trigo|COSTA SUL|||100~2~4
Boraceia|COSTA SUL|||100~2~4
Barra Una|COSTA SUL|||100~2~4
Juquehy I e II|COSTA SUL|||100~2~4
Barra Sahy|COSTA SUL|||100~2~4
Camburi II|COSTA SUL|||100~2~4
Camburi I|COSTA SUL|||100~2~4
Boiçucanga I e II|COSTA SUL|||100~2~4
Paúba|COSTA SUL|||100~2~4
Maresias I, II e III|COSTA SUL|||100~2~4
Enseada|COSTA NORTE|||100~2~4
Jaraguá|COSTA NORTE|||100~2~4
Canto Mar|COSTA NORTE|||100~2~4
Morro do Abrigo|COSTA NORTE|||100~2~4
@AB_NUTRICAO|Nutricionista na AB
Região Sul||||160~~~2 OU 4
Centro||||160~~~2 OU 4
Região Norte||||160~~~2 OU 4
@AB_PSICOLOGIA|Psicólogo na AB
Barra do Sahy|COSTA SUL|||100~2
Barra do Una e Boracéia|COSTA SUL|||100~2
Juquehy II|COSTA SUL|||100~2
Juquehy I|COSTA SUL|||100~2
Camburi (I e II)|COSTA SUL|||100~2
Boiçucanga (I e II)|COSTA SUL|||100~2
Maresias I, II, III e Paúba|COSTA SUL|||100~2
Barequeçaba|CENTRO|||100~2
Itatinga (I e II)|CENTRO|||100~2
Varadouro e Olaria|CENTRO|||100~2
Centro|CENTRO|||100~2
Pontal da Cruz|CENTRO|||100~2
Morro do Abrigo|CENTRO|||100~2
Enseada (I e II)|COSTA NORTE|||100~2
Jaraguá|COSTA NORTE|||100~2
Canto do Mar|COSTA NORTE|||100~2
@AB_FONO|Fonoaudiólogo na AB
Juquehy (I e II)||||120~2
Maresias (I, II e III)||||120~2
Boiçucanga (I e II)||||120~2
Morro do Abrigo||||120~2
$d$;
  linha text; partes text[]; modelo text; unids text[]; ordem int := 0; v_mod smallint; v_ind int; v_un int;
  cel text; m text[]; k int;
  re_num text := '^[0-9]+([.,][0-9]+)?$';
  fi numeric; fg numeric; fv numeric; ft text;
begin
  foreach linha in array string_to_array(dados, E'\n') loop
    continue when trim(linha) = '';
    partes := string_to_array(linha, '|');
    if left(linha, 1) = '@' then
      modelo := substr(partes[1], 2);
      unids := coalesce(partes[2:array_length(partes, 1)], '{}');
      select id into v_mod from producao_modelos where codigo = modelo;
      ordem := 0;
      continue;
    end if;
    ordem := ordem + 1;
    select id into v_ind from producao_indicadores where modelo_id = v_mod and nome = partes[1];
    if v_ind is null then
      insert into producao_indicadores (modelo_id, nome, secao, ordem, agregacao_qd, unidade_medida)
      values (v_mod, partes[1], nullif(partes[2], ''), ordem, coalesce(nullif(partes[3], ''), 'soma'), nullif(partes[4], ''))
      returning id into v_ind;
    end if;
    for k in 1 .. coalesce(array_length(unids, 1), 0) loop
      cel := coalesce(partes[4 + k], '');
      continue when cel = '';
      select id into v_un from producao_unidades where nome = unids[k];
      fi := null; fg := null; fv := null; ft := null;
      if position('~' in cel) > 0 then
        m := string_to_array(cel, '~');
        fi := nullif(m[1], '')::numeric; fg := nullif(coalesce(m[2], ''), '')::numeric;
        fv := nullif(coalesce(m[3], ''), '')::numeric; ft := nullif(coalesce(m[4], ''), '');
      elsif cel ~ re_num then
        fi := replace(cel, ',', '.')::numeric;
      else
        ft := cel;
      end if;
      insert into producao_metas (unidade_producao_id, indicador_id, meta_indiv, meta_grupo, meta_vd, meta_texto, vigencia_inicio)
      values (v_un, v_ind, fi, fg, fv, ft, date '2026-01-01')
      on conflict (unidade_producao_id, indicador_id, vigencia_inicio) do nothing;
    end loop;
  end loop;
end $do$;
