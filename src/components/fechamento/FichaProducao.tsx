'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, LockOpen } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataBR, mensagemErro } from '@/lib/formato';
import {
  MESES, MOTIVOS_SEM_PRODUCAO, STATUS_ENVIO, alertas, calcularFicha, colunasDo, formatarNumero, formatarPercentual, pactuadoTexto,
  primeiroDia, rotuloColuna, type Col,
  type Absenteismo, type Competencia, type Envio, type FichaCalculada, type LinhaCalculada, type MotivoSemProducao,
  type UnidadeProducao, type Valor,
} from '@/lib/producao';
import { Aviso, Botao, TabelaWrap } from '@/components/ui';
import { CAMPOS_ENVIO, type Cadastros } from './dados';
import IconeStatus from './IconeStatus';


/**
 * Ficha de produção de uma unidade num mês. Cada número salva ao sair do campo.
 * Vazio ≠ zero: zero é "tinha profissional e não houve atendimento"; sem profissional,
 * marque "sem produção" com o motivo (sai como VIDE JUSTIFICATIVA no Word).
 */
export default function FichaProducao({ cad, unidade, comp, envio: envioInicial, onVoltar, onMudou }: {
  cad: Cadastros;
  unidade: UnidadeProducao;
  comp: Competencia;
  envio: Envio | null;
  onVoltar: () => void;
  onMudou: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const modelo = cad.modelos.find((m) => m.id === unidade.modelo_id)!;
  const cols: Col[] = colunasDo(modelo);
  const sozinha = cols.length === 1;
  const temMeta = modelo.tem_meta;
  const dec = modelo.decimal;
  const ehCaps = modelo.codigo === 'CAPS';
  // grupos de colunas: Pactuado, Realizado, %, Mês anterior (sem meta: só Realizado e Mês anterior)
  const grupos = temMeta ? ['Pactuado', 'Realizado', '%', 'Mês anterior'] : ['Realizado', 'Mês anterior'];
  const competencia = primeiroDia(comp.ano, comp.mes);
  const anterior = comp.mes === 1 ? primeiroDia(comp.ano - 1, 12) : primeiroDia(comp.ano, comp.mes - 1);

  const [envio, setEnvio] = useState<Envio | null>(envioInicial);
  const [valores, setValores] = useState<Valor[]>([]);
  const [abs, setAbs] = useState<Absenteismo[]>([]);
  const [valoresAnt, setValoresAnt] = useState<Valor[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [conferir, setConferir] = useState(false);
  const [analise, setAnalise] = useState(envioInicial?.analise_critica ?? '');

  const indicadores = cad.indicadores.filter((i) => i.modelo_id === unidade.modelo_id);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCarregando(true);
      if (envio) {
        const [v, a] = await Promise.all([
          supabase.from('producao_valores').select('*').eq('envio_id', envio.id),
          supabase.from('producao_absenteismo').select('*').eq('envio_id', envio.id),
        ]);
        if (!vivo) return;
        if (v.error || a.error) setErro(mensagemErro((v.error ?? a.error)!));
        setValores(((v.data as Valor[]) ?? []).map(numeros));
        setAbs((a.data as Absenteismo[]) ?? []);
      }
      // mês anterior (só leitura, para comparar)
      const [ay, am] = anterior.split('-').map(Number);
      const { data: ca } = await supabase.from('producao_competencias').select('id').eq('ano', ay).eq('mes', am).maybeSingle();
      if (ca) {
        const { data: ea } = await supabase.from('producao_envios').select('id').eq('competencia_id', ca.id).eq('unidade_producao_id', unidade.id).maybeSingle();
        if (ea) {
          const { data: va } = await supabase.from('producao_valores').select('*').eq('envio_id', ea.id);
          if (vivo) setValoresAnt(((va as Valor[]) ?? []).map(numeros));
        }
      }
      if (vivo) setCarregando(false);
    })();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, envio?.id, unidade.id, anterior]);

  const ficha = useMemo(() => calcularFicha({ modelo, unidadeId: unidade.id, competencia, indicadores, metas: cad.metas, valores }),
    [modelo, unidade.id, competencia, indicadores, cad.metas, valores]);
  const fichaAnt = useMemo(() => calcularFicha({ modelo, unidadeId: unidade.id, competencia: anterior, indicadores, metas: cad.metas, valores: valoresAnt }),
    [modelo, unidade.id, anterior, indicadores, cad.metas, valoresAnt]);
  const avisos = useMemo(() => alertas(ficha, valoresAnt.length ? fichaAnt : null), [ficha, fichaAnt, valoresAnt.length]);

  const editavel = !comp.fechada && !!envio && envio.status !== 'aprovado';

  async function comecar() {
    const { data, error } = await supabase.from('producao_envios')
      .insert({ unidade_producao_id: unidade.id, competencia_id: comp.id }).select(CAMPOS_ENVIO).single();
    if (error) return setErro(mensagemErro(error));
    setEnvio(data as Envio);
    onMudou();
  }

  async function atualizarEnvio(dados: Partial<Envio>) {
    if (!envio) return;
    const { data, error } = await supabase.from('producao_envios').update(dados).eq('id', envio.id).select(CAMPOS_ENVIO).single();
    if (error) return setErro(mensagemErro(error));
    setErro(null);
    setEnvio(data as Envio);
    onMudou();
  }

  async function salvarValor(indicadorId: number, mudanca: Partial<Valor>) {
    if (!envio) return;
    const atual = valores.find((v) => v.indicador_id === indicadorId)
      ?? { envio_id: envio.id, indicador_id: indicadorId, real_indiv: null, real_grupo: null, real_vd: null, sem_producao_motivo: null, sem_producao_texto: null, observacao: null };
    const novo: Valor = { ...atual, ...mudanca };
    if (novo.sem_producao_motivo === 'outros' && !novo.sem_producao_texto?.trim()) {
      // espera o texto do "Outros" antes de gravar
      setValores((vs) => [...vs.filter((v) => v.indicador_id !== indicadorId), novo]);
      return;
    }
    setSalvando(`${indicadorId}`);
    const vazio = novo.real_indiv === null && novo.real_grupo === null && novo.real_vd === null && !novo.sem_producao_motivo;
    const { error } = vazio
      ? await supabase.from('producao_valores').delete().eq('envio_id', envio.id).eq('indicador_id', indicadorId)
      : await supabase.from('producao_valores').upsert(novo, { onConflict: 'envio_id,indicador_id' });
    setSalvando(null);
    if (error) return setErro(mensagemErro(error));
    setErro(null);
    setValores((vs) => [...vs.filter((v) => v.indicador_id !== indicadorId), ...(vazio ? [] : [novo])]);
  }

  async function salvarFalta(indicadorId: number, col: 'faltas_indiv' | 'faltas_grupo', n: number | null) {
    if (!envio) return;
    const atual = abs.find((a) => a.indicador_id === indicadorId) ?? { envio_id: envio.id, indicador_id: indicadorId, faltas_indiv: null, faltas_grupo: null };
    const novo = { ...atual, [col]: n };
    const vazio = novo.faltas_indiv === null && novo.faltas_grupo === null;
    const { error } = vazio
      ? await supabase.from('producao_absenteismo').delete().eq('envio_id', envio.id).eq('indicador_id', indicadorId)
      : await supabase.from('producao_absenteismo').upsert(novo, { onConflict: 'envio_id,indicador_id' });
    if (error) return setErro(mensagemErro(error));
    setAbs((as) => [...as.filter((a) => a.indicador_id !== indicadorId), ...(vazio ? [] : [novo])]);
  }

  const status = envio ? STATUS_ENVIO[envio.status] : STATUS_ENVIO.sem;
  const podeConferir = ficha.pendentes.length === 0 && !!analise.trim();

  return (
    <div className="mt-4">
      <button type="button" onClick={onVoltar} className="inline-flex items-center gap-1 text-sm font-semibold text-acento hover:underline print:hidden">
        <ArrowLeft className="size-4" aria-hidden /> Voltar ao painel do mês
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold">{unidade.nome}</h2>
        <span className="text-tinta-suave">{MESES[comp.mes - 1]} de {comp.ano}</span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${status.cor}`}>
          <IconeStatus status={envio?.status ?? 'sem'} /> {status.rotulo}
        </span>
        {comp.fechada && <span className="rounded-full bg-[#f1f2f4] px-2.5 py-1 text-xs font-semibold text-[#5b6472]">Mês fechado</span>}
      </div>
      {erro && <div className="mt-3"><Aviso>{erro}</Aviso></div>}

      {!envio && !comp.fechada && (
        <div className="mt-4 rounded-lg border border-linha bg-white p-4">
          <p className="text-sm">Ainda não há lançamento desta unidade em {MESES[comp.mes - 1].toLowerCase()}.</p>
          <Botao className="mt-3" onClick={comecar}>Começar o lançamento</Botao>
        </div>
      )}

      {envio && (
        <>
          <div className="mt-3 flex flex-wrap items-end gap-4 print:hidden">
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold text-slate-gray">Planilha da unidade recebida em</span>
              <input type="date" defaultValue={envio.recebido_em ?? ''} disabled={comp.fechada || envio.status === 'aprovado'}
                onChange={(e) => atualizarEnvio({ recebido_em: e.target.value || null })}
                className="rounded-md border border-linha bg-white px-3 py-2 text-sm disabled:opacity-60" />
            </label>
            <span className="pb-2 text-sm text-tinta-suave">
              Prazo: {dataBR(comp.prazo)}
              {envio.em_atraso && <span className="ml-2 inline-flex items-center gap-1 font-semibold text-[#b42318]"><AlertTriangle className="size-4" aria-hidden /> Recebida com atraso</span>}
            </span>
          </div>

          {ficha.linhas.length === 0 && ficha.extras.length === 0 && (
            <p className="mt-3 rounded-lg border border-linha bg-white p-3 text-sm">Esta unidade entra no relatório só com a análise crítica.</p>
          )}
          {ficha.linhas.length > 0 && <>
          <p className="mt-3 text-xs text-tinta-suave print:hidden">
            {dec ? 'Aceita número com vírgula (ex.: 12,5). ' : ''}{!temMeta ? 'Esta ficha não tem meta: só o realizado do mês. ' : ''}Digite o realizado e saia do campo para salvar. Vazio é diferente de zero: se não houve profissional, escolha o motivo em “Sem produção”.
          </p>
          <div className="mt-2">
            <TabelaWrap>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-papel text-xs text-slate-gray">
                    <th rowSpan={sozinha ? 1 : 2} className="border border-linha px-3 py-2 text-left">Indicador</th>
                    {grupos.map((g) => (
                      <th key={g} colSpan={cols.length} className={`border border-linha px-2 py-1.5 ${g === 'Mês anterior' ? 'text-tinta-suave' : ''}`}>{g}</th>
                    ))}
                    <th rowSpan={sozinha ? 1 : 2} className="border border-linha px-2 py-1.5">Sem produção</th>
                  </tr>
                  {!sozinha && (
                    <tr className="bg-papel text-[11px] text-slate-gray">
                      {grupos.map((g) => cols.map((c) => <th key={`${g}${c}`} className="border border-linha px-2 py-1">{rotuloColuna(c, false)}</th>))}
                    </tr>
                  )}
                </thead>
                <tbody>
                  {carregando && <tr><td colSpan={2 + cols.length * grupos.length} className="px-3 py-3 text-tinta-suave">Carregando…</td></tr>}
                  {!carregando && ficha.linhas.map((l, i) => (
                    <LinhaFicha key={l.indicador.id} l={l} cols={cols} temMeta={temMeta} decimal={dec}
                      secao={l.indicador.secao && l.indicador.secao !== ficha.linhas[i - 1]?.indicador.secao ? l.indicador.secao : null}
                      larguraSecao={2 + cols.length * grupos.length}
                      editavel={editavel} salvando={salvando === `${l.indicador.id}`}
                      anterior={fichaAnt.linhas.find((x) => x.indicador.id === l.indicador.id) ?? null}
                      valor={valores.find((v) => v.indicador_id === l.indicador.id) ?? null}
                      onSalvar={(m) => salvarValor(l.indicador.id, m)} />
                  ))}
                </tbody>
                {!carregando && temMeta && ficha.linhas.length > 0 && (
                  <tfoot className="font-bold">
                    <tr className="bg-[#eef3fb]">
                      <td className="border border-linha px-3 py-2">Total</td>
                      {cols.map((c) => <td key={`p${c}`} className="border border-linha px-2 text-center">{formatarNumero(ficha.total.pactuado[c], dec)}</td>)}
                      {cols.map((c) => <td key={`r${c}`} className="border border-linha px-2 text-center">{formatarNumero(ficha.total.realizado[c], dec)}</td>)}
                      {cols.map((c) => <td key={`x${c}`} className="border border-linha px-2 text-center">{formatarPercentual(ficha.total.percentual[c])}</td>)}
                      {cols.map((c) => <td key={`a${c}`} className="border border-linha px-2 text-center font-normal text-tinta-suave">{formatarNumero(fichaAnt.total.realizado[c], dec)}</td>)}
                      <td className="border border-linha" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </TabelaWrap>
          </div>
          </>}

          {ficha.extras.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-bold">Extras (sem meta)</h3>
              <div className="mt-1 flex flex-wrap gap-3">
                {ficha.extras.map((l) => (
                  <label key={l.indicador.id} className="w-56 text-sm">
                    <span className="mb-1 block text-xs font-semibold text-slate-gray">
                      {l.indicador.nome}
                      <span className="ml-1 font-normal text-tinta-suave">(mês anterior: {formatarNumero(fichaAnt.extras.find((x) => x.indicador.id === l.indicador.id)?.realizado.indiv) || '—'})</span>
                    </span>
                    <span className="block rounded-md border border-linha bg-white">
                      <CampoNumero valor={l.realizado.indiv} disabled={!editavel} rotulo={l.indicador.nome}
                        onSalvar={(n) => salvarValor(l.indicador.id, { real_indiv: n })} largura="w-full" decimal={dec} />
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {ehCaps && ficha.linhas.length > 0 && <details className="mt-4 rounded-lg border border-linha bg-white p-3">
            <summary className="cursor-pointer text-sm font-bold">Absenteísmo (faltas por indicador)</summary>
            <table className="mt-2 border-collapse text-sm">
              <thead>
                <tr className="bg-papel text-xs text-slate-gray">
                  <th className="border border-linha px-3 py-1.5 text-left">Indicador</th>
                  {cols.filter((c) => c !== 'vd').map((c) => <th key={c} className="border border-linha px-2 py-1.5">Faltas {rotuloColuna(c, false)}</th>)}
                </tr>
              </thead>
              <tbody>
                {ficha.linhas.map((l) => {
                  const a = abs.find((x) => x.indicador_id === l.indicador.id);
                  return (
                    <tr key={l.indicador.id}>
                      <td className="border border-linha px-3 py-1">{l.indicador.nome}</td>
                      {cols.filter((c) => c !== 'vd').map((c) => (
                        <td key={c} className="border border-linha p-0">
                          <CampoNumero valor={c === 'indiv' ? a?.faltas_indiv ?? null : a?.faltas_grupo ?? null} disabled={!editavel}
                            rotulo={`Faltas ${c} em ${l.indicador.nome}`}
                            onSalvar={(n) => salvarFalta(l.indicador.id, c === 'indiv' ? 'faltas_indiv' : 'faltas_grupo', n)} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </details>}

          <label className="mt-4 block">
            <span className="mb-1 block text-sm font-bold">Análise crítica <span className="font-normal text-tinta-suave">(obrigatória para conferir)</span></span>
            <textarea value={analise} onChange={(e) => setAnalise(e.target.value)} disabled={!editavel} rows={5}
              onBlur={() => analise !== (envio.analise_critica ?? '') && atualizarEnvio({ analise_critica: analise })}
              className="w-full rounded-md border border-linha bg-white px-3 py-2 text-sm disabled:opacity-70" />
            <span className="text-xs text-tinta-suave">{analise.length.toLocaleString('pt-BR')} caracteres</span>
          </label>

          <div className="mt-4 print:hidden">
            {editavel && !conferir && (
              <Botao onClick={() => setConferir(true)}><CheckCircle2 className="size-4" aria-hidden /> Marcar como conferida</Botao>
            )}
            {editavel && conferir && (
              <Conferencia ficha={ficha} avisos={avisos} semAnalise={!analise.trim()} pode={podeConferir}
                onCancelar={() => setConferir(false)}
                onConfirmar={async () => {
                  if (analise !== (envio.analise_critica ?? '')) await atualizarEnvio({ analise_critica: analise });
                  await atualizarEnvio({ status: 'aprovado' });
                  setConferir(false);
                }} />
            )}
            {!comp.fechada && envio.status === 'aprovado' && (
              <Botao variante="secundario" onClick={() => atualizarEnvio({ status: 'rascunho' })}>
                <LockOpen className="size-4" aria-hidden /> Reabrir a ficha para corrigir
              </Botao>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const numeros = (v: Valor): Valor => ({
  ...v,
  real_indiv: v.real_indiv === null ? null : Number(v.real_indiv),
  real_grupo: v.real_grupo === null ? null : Number(v.real_grupo),
  real_vd: v.real_vd === null ? null : Number(v.real_vd),
});

function CampoNumero({ valor, onSalvar, disabled, rotulo, largura = 'w-20', decimal = false }: {
  valor: number | null; onSalvar: (n: number | null) => void; disabled?: boolean; rotulo: string; largura?: string; decimal?: boolean;
}) {
  return (
    <input key={valor ?? 'vazio'} defaultValue={valor === null ? '' : decimal ? String(valor).replace('.', ',') : valor}
      inputMode={decimal ? 'decimal' : 'numeric'} disabled={disabled} aria-label={rotulo}
      onChange={(e) => {
        e.target.value = decimal ? e.target.value.replace(/[^\d,]/g, '').replace(/(,.*?),/g, '$1') : e.target.value.replace(/\D/g, '');
      }}
      onBlur={(e) => {
        const t = e.target.value.trim().replace(',', '.');
        const n = t === '' || t === '.' ? null : Number(t);
        if (n !== valor && (n === null || Number.isFinite(n))) onSalvar(n);
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className={`${largura} h-8 bg-transparent px-2 text-center font-semibold outline-none focus:bg-acento-claro disabled:text-tinta`} />
  );
}

function LinhaFicha({ l, cols, temMeta, decimal, secao, larguraSecao, editavel, salvando, anterior, valor, onSalvar }: {
  l: LinhaCalculada; cols: Col[]; temMeta: boolean; decimal: boolean; secao: string | null; larguraSecao: number;
  editavel: boolean; salvando: boolean;
  anterior: LinhaCalculada | null; valor: Valor | null; onSalvar: (m: Partial<Valor>) => void;
}) {
  const motivo = valor?.sem_producao_motivo ?? '';
  const campo = (c: Col): Partial<Valor> => (c === 'indiv' ? { real_indiv: null } : c === 'grupo' ? { real_grupo: null } : { real_vd: null });
  return (
    <>
    {secao && (
      <tr><td colSpan={larguraSecao} className="border border-linha bg-papel px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-gray">{secao}</td></tr>
    )}
    <tr className={l.vazia ? 'bg-[#fffaf0]' : ''}>
      <td className="border border-linha px-3 py-1.5">
        {l.indicador.nome}
        {salvando && <span className="ml-2 text-[11px] text-tinta-suave">salvando…</span>}
      </td>
      {temMeta && cols.map((c) => (
        <td key={c} className={`border border-linha px-2 text-center ${l.pactuado[c] === null && l.metaTexto ? 'text-xs' : 'text-tinta-suave'}`}>{pactuadoTexto(l, c, decimal)}</td>
      ))}
      {l.semProducao ? (
        <td colSpan={cols.length * (temMeta ? 2 : 1)} className="border border-linha px-2 text-center text-xs font-semibold text-[#8a5a00]">VIDE JUSTIFICATIVA</td>
      ) : (
        <>
          {cols.map((c) => (
            <td key={c} className="border border-linha bg-white p-0">
              <CampoNumero valor={l.realizado[c]} disabled={!editavel} rotulo={`${l.indicador.nome}, realizado ${c}`} decimal={decimal}
                largura="w-full min-w-16" onSalvar={(n) => onSalvar({ ...campo(c), [`real_${c}`]: n })} />
            </td>
          ))}
          {temMeta && cols.map((c) => <td key={`p${c}`} className="border border-linha px-2 text-center">{formatarPercentual(l.percentual[c])}</td>)}
        </>
      )}
      {cols.map((c) => <td key={`a${c}`} className="border border-linha px-2 text-center text-tinta-suave">{anterior?.semProducao ? 'just.' : formatarNumero(anterior?.realizado[c], decimal)}</td>)}
      <td className="border border-linha px-1 py-1">
        <select value={motivo} disabled={!editavel} aria-label={`Sem produção em ${l.indicador.nome}`}
          onChange={(e) => onSalvar({ sem_producao_motivo: (e.target.value || null) as MotivoSemProducao | null, sem_producao_texto: e.target.value === 'outros' ? valor?.sem_producao_texto ?? '' : null })}
          className="w-full rounded border border-linha bg-white px-1.5 py-1 text-xs">
          <option value="">Teve produção</option>
          {MOTIVOS_SEM_PRODUCAO.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
        </select>
        {motivo === 'outros' && (
          <input defaultValue={valor?.sem_producao_texto ?? ''} disabled={!editavel} placeholder="Escreva o motivo" aria-label="Motivo (Outros)"
            onBlur={(e) => e.target.value.trim() !== (valor?.sem_producao_texto ?? '') && onSalvar({ sem_producao_motivo: 'outros', sem_producao_texto: e.target.value.trim() })}
            className="mt-1 w-full rounded border border-linha bg-white px-1.5 py-1 text-xs" />
        )}
      </td>
    </tr>
    </>
  );
}

function Conferencia({ ficha, avisos, semAnalise, pode, onCancelar, onConfirmar }: {
  ficha: FichaCalculada; avisos: string[]; semAnalise: boolean; pode: boolean; onCancelar: () => void; onConfirmar: () => void;
}) {
  return (
    <div className="rounded-lg border border-linha bg-white p-4">
      <p className="font-semibold">Conferir a ficha</p>
      {ficha.pendentes.length > 0 && (
        <div className="mt-2 text-sm text-[#b42318]">
          <p className="font-semibold">Linhas sem número e sem “sem produção” ({ficha.pendentes.length}):</p>
          <p>{ficha.pendentes.join(', ')}</p>
        </div>
      )}
      {semAnalise && <p className="mt-2 text-sm font-semibold text-[#b42318]">Falta a análise crítica.</p>}
      {avisos.length > 0 && (
        <div className="mt-2 text-sm">
          <p className="font-semibold text-[#8a5a00]">Confere? (não impede, só para pegar erro de digitação)</p>
          <ul className="ml-5 list-disc">{avisos.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}
      {pode && !avisos.length && <p className="mt-2 text-sm">Tudo preenchido.</p>}
      <div className="mt-3 flex gap-2">
        <Botao disabled={!pode} onClick={onConfirmar}>{avisos.length ? 'Conferi, marcar como conferida' : 'Marcar como conferida'}</Botao>
        <Botao variante="discreto" onClick={onCancelar}>Voltar</Botao>
      </div>
    </div>
  );
}

