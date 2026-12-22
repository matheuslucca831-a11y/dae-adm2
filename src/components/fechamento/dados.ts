'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { mensagemErro } from '@/lib/formato';
import {
  prazoPadrao, type Competencia, type Envio, type Indicador, type Meta, type Modelo, type UnidadeProducao,
} from '@/lib/producao';

export const CAMPOS_ENVIO = 'id, unidade_producao_id, competencia_id, status, origem, analise_critica, recebido_em, em_atraso, devolucao_motivo, aprovado_em, atualizado_em';

export type Cadastros = {
  modelos: Modelo[];
  unidades: UnidadeProducao[];
  indicadores: Indicador[];
  metas: Meta[];
};

/** Modelos, unidades de produção, indicadores e metas (mudam pouco) */
export function useCadastros(versao = 0) {
  const supabase = useMemo(() => createClient(), []);
  const [dados, setDados] = useState<Cadastros | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    Promise.all([
      supabase.from('producao_modelos').select('*').order('id'),
      supabase.from('producao_unidades').select('*').eq('ativo', true).order('ordem_relatorio'),
      supabase.from('producao_indicadores').select('*').order('ordem'),
      supabase.from('producao_metas').select('*'),
    ]).then(([mo, un, ind, me]) => {
      if (!vivo) return;
      const e = mo.error ?? un.error ?? ind.error ?? me.error;
      if (e) return setErro(mensagemErro(e));
      setDados({
        modelos: (mo.data as Modelo[]) ?? [],
        unidades: (un.data as UnidadeProducao[]) ?? [],
        indicadores: (ind.data as Indicador[]) ?? [],
        metas: ((me.data as Meta[]) ?? []).map((m) => ({
          ...m,
          meta_indiv: m.meta_indiv === null ? null : Number(m.meta_indiv),
          meta_grupo: m.meta_grupo === null ? null : Number(m.meta_grupo),
          meta_vd: m.meta_vd === null ? null : Number(m.meta_vd),
        })),
      });
    });
    return () => {
      vivo = false;
    };
  }, [supabase, versao]);
  return { dados, erro };
}

/** A competência do mês (cria na primeira vez, com prazo no dia 5 do mês seguinte) e as fichas dela */
export function useCompetencia(ano: number, mes: number) {
  const supabase = useMemo(() => createClient(), []);
  const [comp, setComp] = useState<Competencia | null>(null);
  const [envios, setEnvios] = useState<Envio[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    let vivo = true;
    setEnvios(null);
    (async () => {
      let { data: c, error } = await supabase.from('producao_competencias').select('*').eq('ano', ano).eq('mes', mes).maybeSingle();
      if (!c && !error) {
        const ins = await supabase.from('producao_competencias').insert({ ano, mes, prazo: prazoPadrao(ano, mes) }).select('*').single();
        c = ins.data;
        error = ins.error;
        if (error && /duplicate|unique/i.test(error.message)) {
          const again = await supabase.from('producao_competencias').select('*').eq('ano', ano).eq('mes', mes).single();
          c = again.data;
          error = again.error;
        }
      }
      if (!vivo) return;
      if (error || !c) {
        setErro(error ? mensagemErro(error) : 'Não foi possível abrir o mês');
        setEnvios([]);
        return;
      }
      setComp(c as Competencia);
      const { data: es, error: e2 } = await supabase.from('producao_envios').select(CAMPOS_ENVIO).eq('competencia_id', c.id);
      if (!vivo) return;
      if (e2) setErro(mensagemErro(e2));
      else setErro(null);
      setEnvios((es as Envio[]) ?? []);
    })();
    return () => {
      vivo = false;
    };
  }, [supabase, ano, mes, versao]);

  return { comp, envios, erro, recarregar };
}
