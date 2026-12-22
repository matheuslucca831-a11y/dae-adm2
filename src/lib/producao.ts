/**
 * Fechamento da Atenção Especializada: tipos e o cálculo ÚNICO da ficha.
 * A tela, o Word e (depois) o Excel usam só `calcularFicha`, para sempre baterem.
 * Nada de fórmula digitada: % e totais saem daqui (evita os erros da planilha antiga).
 */

export type Modelo = {
  id: number; codigo: string; nome: string;
  tem_indiv: boolean; tem_grupo: boolean; tem_vd: boolean; decimal: boolean; tem_meta: boolean;
  regra_total_pactuado: 'todas_linhas' | 'linhas_com_producao';
};
export type UnidadeProducao = {
  id: number; nome: string; sigla: string | null; modelo_id: number; unidade_id: string | null;
  bloco_relatorio: string; ordem_relatorio: number; ativo: boolean;
};
export type Indicador = {
  id: number; modelo_id: number; unidade_producao_id: number | null; nome: string; secao: string | null;
  ordem: number; agregacao_qd: 'soma' | 'media'; unidade_medida: string | null; extra_sem_meta: boolean;
  vigencia_inicio: string; vigencia_fim: string | null;
};
export type Meta = {
  id: number; unidade_producao_id: number; indicador_id: number;
  meta_indiv: number | null; meta_grupo: number | null; meta_vd: number | null; meta_texto: string | null;
  vigencia_inicio: string; vigencia_fim: string | null;
};
export type Competencia = {
  id: number; ano: number; mes: number; prazo: string; fechada: boolean;
  fechada_em: string | null; reabertura_motivo: string | null;
};
export type StatusEnvio = 'rascunho' | 'enviado' | 'devolvido' | 'aprovado';
export type Envio = {
  id: number; unidade_producao_id: number; competencia_id: number; status: StatusEnvio;
  origem: 'sistema' | 'importacao'; analise_critica: string | null; recebido_em: string | null;
  em_atraso: boolean; devolucao_motivo: string | null; aprovado_em: string | null; atualizado_em: string;
};
export type MotivoSemProducao = 'afastado' | 'ferias' | 'sem_profissional' | 'licenca' | 'outros';
export type Valor = {
  envio_id: number; indicador_id: number;
  real_indiv: number | null; real_grupo: number | null; real_vd: number | null;
  sem_producao_motivo: MotivoSemProducao | null; sem_producao_texto: string | null; observacao: string | null;
};
export type Absenteismo = { envio_id: number; indicador_id: number; faltas_indiv: number | null; faltas_grupo: number | null };

export const MOTIVOS_SEM_PRODUCAO: { valor: MotivoSemProducao; rotulo: string }[] = [
  { valor: 'afastado', rotulo: 'Profissional afastado(a)' },
  { valor: 'ferias', rotulo: 'Férias' },
  { valor: 'sem_profissional', rotulo: 'Sem profissional lotado' },
  { valor: 'licenca', rotulo: 'Licença' },
  { valor: 'outros', rotulo: 'Outros' },
];
export const rotuloMotivo = (v: Pick<Valor, 'sem_producao_motivo' | 'sem_producao_texto'>) =>
  v.sem_producao_motivo === 'outros'
    ? v.sem_producao_texto ?? 'Outros'
    : MOTIVOS_SEM_PRODUCAO.find((m) => m.valor === v.sem_producao_motivo)?.rotulo ?? '';

export type Col = 'indiv' | 'grupo' | 'vd';
/** Colunas de realizado do modelo */
export const colunasDo = (m: Pick<Modelo, 'tem_indiv' | 'tem_grupo' | 'tem_vd'>): Col[] =>
  ([m.tem_indiv && 'indiv', m.tem_grupo && 'grupo', m.tem_vd && 'vd'].filter(Boolean) as Col[]);
export const rotuloColuna = (c: Col, sozinha: boolean) => (sozinha ? 'Valor' : c === 'indiv' ? 'Indiv.' : c === 'grupo' ? 'Grupo' : 'VD');
/** Pactuado de uma coluna para mostrar: número, a meta em texto, ou "—" */
export function pactuadoTexto(l: { pactuado: Colunas; metaTexto: string | null }, c: Col, decimal = false) {
  const v = l.pactuado[c];
  if (v !== null) return formatarNumero(v, decimal);
  return l.metaTexto ?? '—';
}

/** Nomes dos blocos do relatório */
export const BLOCOS: Record<string, string> = {
  CAPS: 'CAPS', CENTROS_SAUDE: 'Centros de Saúde', REABILITACAO: 'Reabilitação', CIAMA_BLH: 'CIAMA e Banco de Leite',
  CEMIN: 'CEMIN', PMEC: 'Melhor em Casa', GESTACIONAL: 'Centro Gestacional', AB: 'Especialistas na Atenção Básica',
};
export const ORDEM_BLOCOS = ['CAPS', 'CENTROS_SAUDE', 'REABILITACAO', 'CIAMA_BLH', 'CEMIN', 'PMEC', 'GESTACIONAL', 'AB'];

/** Status mostrado para a DAE (enquanto só ela lança) */
export const STATUS_ENVIO: Record<StatusEnvio | 'sem', { rotulo: string; cor: string }> = {
  sem: { rotulo: 'Sem lançamento', cor: 'bg-[#f1f2f4] text-[#5b6472]' },
  rascunho: { rotulo: 'Em lançamento', cor: 'bg-[#fff4d6] text-[#8a5a00]' },
  enviado: { rotulo: 'Enviado', cor: 'bg-[#e4ecfb] text-[#1d4ea8]' },
  devolvido: { rotulo: 'Devolvido', cor: 'bg-[#fde8e8] text-[#b42318]' },
  aprovado: { rotulo: 'Conferido', cor: 'bg-[#e3f1f6] text-[#0b6e8a]' },
};

// ---------------------------------------------------------------------------
// datas / quadrimestre
// ---------------------------------------------------------------------------
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const primeiroDia = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, '0')}-01`;
/** 1º QD = jan–abr · 2º = mai–ago · 3º = set–dez (sempre calculado, nunca digitado) */
export const quadrimestre = (mes: number) => Math.ceil(mes / 4) as 1 | 2 | 3;
export const rotuloQuadrimestre = (ano: number, mes: number) => `${quadrimestre(mes)}º QUADRIMESTRE ${ano}`;
export const mesesDoQuadrimestre = (mes: number) => {
  const q = quadrimestre(mes);
  return [1, 2, 3, 4].map((i) => (q - 1) * 4 + i);
};
/** Prazo padrão: dia 5 do mês seguinte */
export function prazoPadrao(ano: number, mes: number) {
  const a = mes === 12 ? ano + 1 : ano;
  const m = mes === 12 ? 1 : mes + 1;
  return `${a}-${String(m).padStart(2, '0')}-05`;
}

// ---------------------------------------------------------------------------
// metas vigentes
// ---------------------------------------------------------------------------
export const vigente = (inicio: string, fim: string | null, dia: string) => inicio <= dia && (!fim || fim >= dia);

/** A meta que vale na competência (a de início mais recente) */
export function metaVigente(metas: Meta[], unidadeId: number, indicadorId: number, competencia: string): Meta | null {
  return metas
    .filter((m) => m.unidade_producao_id === unidadeId && m.indicador_id === indicadorId && vigente(m.vigencia_inicio, m.vigencia_fim, competencia))
    .sort((a, b) => b.vigencia_inicio.localeCompare(a.vigencia_inicio))[0] ?? null;
}

// ---------------------------------------------------------------------------
// % (regra 4.3)
// ---------------------------------------------------------------------------
/** realizado ÷ pactuado; null quando não dá para calcular (mostrar "—") */
export function percentual(realizado: number | null | undefined, meta: number | null | undefined): number | null {
  if (realizado === null || realizado === undefined || !Number.isFinite(realizado)) return null;
  if (meta === null || meta === undefined || !Number.isFinite(meta) || meta <= 0) return null;
  const p = (realizado / meta) * 100;
  return Number.isFinite(p) ? p : null;
}
/** "98%"; abaixo de 10%, uma casa ("7,5%"); sem cálculo, "—" */
export function formatarPercentual(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return '—';
  if (p < 10) return `${p.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  return `${Math.round(p).toLocaleString('pt-BR')}%`;
}
export function formatarNumero(n: number | null | undefined, decimal = false): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  return n.toLocaleString('pt-BR', decimal ? { maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
}

// ---------------------------------------------------------------------------
// ficha calculada
// ---------------------------------------------------------------------------
export type Colunas = { indiv: number | null; grupo: number | null; vd: number | null };
export type LinhaCalculada = {
  indicador: Indicador;
  meta: Meta | null;
  pactuado: Colunas;
  metaTexto: string | null;
  realizado: Colunas;
  percentual: Colunas;
  semProducao: boolean;
  motivo: string | null;
  vazia: boolean;
  extra: boolean;
};
export type FichaCalculada = {
  linhas: LinhaCalculada[];
  extras: LinhaCalculada[];
  total: { pactuado: Colunas; realizado: Colunas; percentual: Colunas };
  /** linhas ativas sem número e sem "sem produção" */
  pendentes: string[];
  notas: string[];
};

const somaOuNull = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};

export function calcularFicha({ modelo, unidadeId, competencia, indicadores, metas, valores }: {
  modelo: Pick<Modelo, 'tem_indiv' | 'tem_grupo' | 'tem_vd' | 'regra_total_pactuado'>;
  unidadeId: number;
  /** 'AAAA-MM-01' */
  competencia: string;
  indicadores: Indicador[];
  metas: Meta[];
  valores: Valor[];
}): FichaCalculada {
  const ativos = indicadores
    .filter((i) => (i.unidade_producao_id === null || i.unidade_producao_id === unidadeId) && vigente(i.vigencia_inicio, i.vigencia_fim, competencia))
    .sort((a, b) => a.ordem - b.ordem);

  const calc = (i: Indicador): LinhaCalculada => {
    const meta = i.extra_sem_meta ? null : metaVigente(metas, unidadeId, i.id, competencia);
    const v = valores.find((x) => x.indicador_id === i.id) ?? null;
    const sem = !!v?.sem_producao_motivo;
    const realizado: Colunas = {
      indiv: sem ? null : v?.real_indiv ?? null,
      grupo: sem ? null : v?.real_grupo ?? null,
      vd: sem ? null : v?.real_vd ?? null,
    };
    // meta em texto ("2 ou 2 VD", "2 OU 4") vale para as colunas que não têm número
    const temTexto = !!meta?.meta_texto?.trim();
    const pactuado: Colunas = {
      indiv: meta?.meta_indiv ?? null,
      grupo: meta?.meta_grupo ?? null,
      vd: meta?.meta_vd ?? null,
    };
    const vazia = !sem && [modelo.tem_indiv && realizado.indiv, modelo.tem_grupo && realizado.grupo, modelo.tem_vd && realizado.vd]
      .every((x) => x === null || x === false || x === undefined);
    return {
      indicador: i, meta, pactuado, metaTexto: temTexto ? meta!.meta_texto!.trim() : null, realizado,
      percentual: {
        indiv: percentual(realizado.indiv, pactuado.indiv),
        grupo: percentual(realizado.grupo, pactuado.grupo),
        vd: percentual(realizado.vd, pactuado.vd),
      },
      semProducao: sem,
      motivo: v && sem ? rotuloMotivo(v) : null,
      vazia,
      extra: i.extra_sem_meta,
    };
  };

  const todas = ativos.map(calc);
  const linhas = todas.filter((l) => !l.extra);
  const extras = todas.filter((l) => l.extra);

  // totais: SEMPRE somando todas as linhas (nada de intervalo fixo); "sem produção" fica fora
  const contam = linhas.filter((l) => !l.semProducao);
  const paraPactuado = modelo.regra_total_pactuado === 'linhas_com_producao' ? contam.filter((l) => !l.vazia) : contam;
  const col = (k: keyof Colunas) => ({
    pactuado: somaOuNull(paraPactuado.map((l) => l.pactuado[k])),
    realizado: somaOuNull(contam.map((l) => l.realizado[k])),
  });
  const ti = col('indiv'); const tg = col('grupo'); const tv = col('vd');

  return {
    linhas,
    extras,
    total: {
      pactuado: { indiv: ti.pactuado, grupo: tg.pactuado, vd: tv.pactuado },
      realizado: { indiv: ti.realizado, grupo: tg.realizado, vd: tv.realizado },
      percentual: {
        indiv: percentual(ti.realizado, ti.pactuado),
        grupo: percentual(tg.realizado, tg.pactuado),
        vd: percentual(tv.realizado, tv.pactuado),
      },
    },
    pendentes: linhas.filter((l) => l.vazia).map((l) => l.indicador.nome),
    notas: linhas.filter((l) => l.semProducao).map((l) => `${l.indicador.nome}: ${l.motivo}`),
  };
}

/**
 * Total do quadrimestre de um indicador: soma (ou média) de cada coluna SEPARADA —
 * o total de grupo nunca recebe o individual (erro da aba QUADRIMESTRAL antiga).
 */
export function totalQuadrimestre(meses: Colunas[], agregacao: 'soma' | 'media'): Colunas {
  const agg = (k: keyof Colunas) => {
    const v = meses.map((m) => m[k]).filter((x): x is number => x !== null && Number.isFinite(x));
    if (!v.length) return null;
    const s = v.reduce((a, b) => a + b, 0);
    return agregacao === 'media' ? s / v.length : s;
  };
  return { indiv: agg('indiv'), grupo: agg('grupo'), vd: agg('vd') };
}

/** Alertas que não bloqueiam (provável erro de digitação) */
export function alertas(f: FichaCalculada, anterior?: FichaCalculada | null): string[] {
  const out: string[] = [];
  for (const l of f.linhas) {
    for (const k of ['indiv', 'grupo', 'vd'] as const) {
      const p = l.percentual[k];
      const nome = `${l.indicador.nome}${k === 'grupo' ? ' (grupo)' : k === 'vd' ? ' (VD)' : ''}`;
      if (p !== null && p > 300) out.push(`${nome} está em ${formatarPercentual(p)} da meta`);
      if (p !== null && p < 30 && (l.realizado[k] ?? 0) > 0) out.push(`${nome} está em ${formatarPercentual(p)} da meta`);
      const ant = anterior?.linhas.find((x) => x.indicador.id === l.indicador.id)?.realizado[k];
      const atual = l.realizado[k];
      if (ant && atual !== null && ant > 0 && Math.abs(atual - ant) / ant > 0.5) {
        out.push(`${nome}: ${formatarNumero(atual)} contra ${formatarNumero(ant)} no mês anterior`);
      }
    }
  }
  return out;
}
