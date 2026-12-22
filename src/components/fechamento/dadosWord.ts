import type { SupabaseClient } from '@supabase/supabase-js';
import { mensagemErro } from '@/lib/formato';
import {
  ORDEM_BLOCOS, calcularFicha, mesesDoQuadrimestre, primeiroDia, type Envio, type Valor,
} from '@/lib/producao';
import type { DadosWord, UnidadeWord } from '@/lib/wordPresidencia';
import type { Cadastros } from './dados';

const numeros = (v: Valor): Valor => ({
  ...v,
  real_indiv: v.real_indiv === null ? null : Number(v.real_indiv),
  real_grupo: v.real_grupo === null ? null : Number(v.real_grupo),
  real_vd: v.real_vd === null ? null : Number(v.real_vd),
});

/** Junta tudo o que o Word precisa: fichas calculadas do mês e, nas séries, os meses do quadrimestre */
export async function montarDadosWord(supabase: SupabaseClient, cad: Cadastros, ano: number, mes: number, envios: Envio[]): Promise<DadosWord> {
  const comp = primeiroDia(ano, mes);
  const serieIds = cad.unidades.filter((u) => cad.modelos.find((m) => m.id === u.modelo_id)?.codigo.startsWith('SERIE')).map((u) => u.id);

  // envios dos outros meses do quadrimestre (só para as séries)
  const meses = mesesDoQuadrimestre(mes);
  const { data: comps } = await supabase.from('producao_competencias').select('id, mes').eq('ano', ano).in('mes', meses);
  const compIdMes = new Map(((comps as { id: number; mes: number }[]) ?? []).map((c) => [c.id, c.mes]));
  let enviosSerie: Envio[] = [];
  if (serieIds.length && compIdMes.size) {
    const { data } = await supabase.from('producao_envios').select('id, unidade_producao_id, competencia_id, status')
      .in('competencia_id', [...compIdMes.keys()]).in('unidade_producao_id', serieIds);
    enviosSerie = (data as Envio[]) ?? [];
  }
  const ids = [...new Set([...envios.map((e) => e.id), ...enviosSerie.map((e) => e.id)])];
  let valores: Valor[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('producao_valores').select('*').in('envio_id', ids.slice(i, i + 100));
    if (error) throw new Error(mensagemErro(error));
    valores = valores.concat(((data as Valor[]) ?? []).map(numeros));
  }

  const parcial: string[] = [];
  const blocos: Record<string, UnidadeWord[]> = {};
  for (const u of [...cad.unidades].sort((a, b) =>
    ORDEM_BLOCOS.indexOf(a.bloco_relatorio) - ORDEM_BLOCOS.indexOf(b.bloco_relatorio) || a.ordem_relatorio - b.ordem_relatorio)) {
    const modelo = cad.modelos.find((m) => m.id === u.modelo_id)!;
    const indicadores = cad.indicadores.filter((i) => i.modelo_id === u.modelo_id);
    const e = envios.find((x) => x.unidade_producao_id === u.id) ?? null;
    if (!e) parcial.push(`${u.nome} sem lançamento`);
    else if (e.status !== 'aprovado') parcial.push(`${u.nome} não conferido`);
    const ficha = calcularFicha({ modelo, unidadeId: u.id, competencia: comp, indicadores, metas: cad.metas,
      valores: e ? valores.filter((v) => v.envio_id === e.id) : [] });
    const item: UnidadeWord = { nome: u.nome, modelo, ficha, analise: e?.analise_critica ?? null };
    if (modelo.codigo.startsWith('SERIE')) {
      item.serie = {
        meses,
        porMes: meses.map((m) => {
          if (m > mes) return null; // meses futuros ficam vazios
          const ev = m === mes ? e : enviosSerie.find((x) => x.unidade_producao_id === u.id && compIdMes.get(x.competencia_id) === m);
          if (!ev) return null;
          return calcularFicha({ modelo, unidadeId: u.id, competencia: primeiroDia(ano, m), indicadores, metas: cad.metas,
            valores: valores.filter((v) => v.envio_id === ev.id) });
        }),
      };
    }
    (blocos[u.bloco_relatorio] ??= []).push(item);
  }
  return { ano, mes, blocos, parcial };
}
