'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, FileDown, Lock, LockOpen } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { competenciaAtual, dataBR, deslocarCompetencia, mensagemErro } from '@/lib/formato';
import {
  MESES, STATUS_ENVIO, calcularFicha, primeiroDia, type Envio, type UnidadeProducao, type Valor,
} from '@/lib/producao';
import { Aviso, Botao, SeletorMes, TabelaWrap, tdCls, thCls } from '@/components/ui';
import { useCadastros, useCompetencia } from './dados';
import FichaProducao from './FichaProducao';
import MetasProducao from './MetasProducao';
import IconeStatus from './IconeStatus';

/** Fechamento mensal da Atenção Especializada (fase 1: CAPS; por enquanto a DAE lança) */
export default function TelaFechamento() {
  const supabase = useMemo(() => createClient(), []);
  // padrão: mês anterior ao atual (é o que se fecha)
  const [competencia, setCompetencia] = useState(() => deslocarCompetencia(competenciaAtual(), -1));
  const [ano, mes] = competencia.split('-').map(Number);
  const [versaoCad, setVersaoCad] = useState(0);
  const { dados: cad, erro: erroCad } = useCadastros(versaoCad);
  const { comp, envios, erro: erroComp, recarregar } = useCompetencia(ano, mes);
  const [aba, setAba] = useState<'painel' | 'metas'>('painel');
  const [aberta, setAberta] = useState<UnidadeProducao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [acao, setAcao] = useState<'fechar' | 'reabrir' | 'word' | null>(null);
  const [motivo, setMotivo] = useState('');
  const [gerando, setGerando] = useState(false);

  const envioDe = (u: UnidadeProducao) => envios?.find((e) => e.unidade_producao_id === u.id) ?? null;
  const unidades = cad?.unidades ?? [];
  const contagem = useMemo(() => {
    const c = { aprovado: 0, rascunho: 0, sem: 0, enviado: 0, devolvido: 0 };
    for (const u of unidades) c[envioDe(u)?.status ?? 'sem']++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unidades, envios]);
  const naoConferidas = unidades.filter((u) => envioDe(u)?.status !== 'aprovado');
  const atrasada = (e: Envio | null) => !!e?.recebido_em && !!comp && e.recebido_em > comp.prazo;

  async function mudarCompetencia(dadosComp: Record<string, unknown>) {
    if (!comp) return;
    const { error } = await supabase.from('producao_competencias').update(dadosComp).eq('id', comp.id);
    if (error) return setErro(mensagemErro(error));
    setErro(null);
    setAcao(null);
    setMotivo('');
    recarregar();
  }

  async function gerarWord() {
    if (!cad || !comp || !envios) return;
    setGerando(true);
    try {
      const caps = unidades.filter((u) => u.bloco_relatorio === 'CAPS');
      const ids = caps.map((u) => envioDe(u)?.id).filter((x): x is number => !!x);
      const { data, error } = ids.length
        ? await supabase.from('producao_valores').select('*').in('envio_id', ids)
        : { data: [], error: null };
      if (error) throw new Error(mensagemErro(error));
      const valores = ((data as Valor[]) ?? []).map((v) => ({ ...v, real_indiv: v.real_indiv === null ? null : Number(v.real_indiv), real_grupo: v.real_grupo === null ? null : Number(v.real_grupo) }));
      const comp1 = primeiroDia(ano, mes);
      const parcial: string[] = [];
      const fichas = caps.map((u) => {
        const e = envioDe(u);
        const modelo = cad.modelos.find((m) => m.id === u.modelo_id)!;
        const ficha = calcularFicha({
          modelo, unidadeId: u.id, competencia: comp1,
          indicadores: cad.indicadores.filter((i) => i.modelo_id === u.modelo_id), metas: cad.metas,
          valores: e ? valores.filter((v) => v.envio_id === e.id) : [],
        });
        if (!e) parcial.push(`${u.nome} sem lançamento`);
        else if (e.status !== 'aprovado') parcial.push(`${u.nome} não conferido`);
        return { unidade: u.nome, ficha, analise: e?.analise_critica ?? null, conferida: e?.status === 'aprovado' };
      });
      const { gerarWordPresidencia } = await import('@/lib/wordPresidencia');
      const { blob, nome } = await gerarWordPresidencia({ ano, mes, caps: fichas, parcial });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nome;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setAcao(null);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar o Word');
    } finally {
      setGerando(false);
    }
  }

  const erroGeral = erro ?? erroCad ?? erroComp;

  return (
    <div>
      <h1 className="text-2xl font-bold">Fechamento da Atenção Especializada</h1>
      <p className="mt-1 text-tinta-suave print:hidden">
        Produção mensal das unidades especializadas. Por enquanto a DAE lança a partir das planilhas; o sistema calcula os % e os totais e gera o Word da Presidência.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
        <SeletorMes valor={competencia} onChange={(c) => { setCompetencia(c); setAberta(null); setAcao(null); }} />
        <div role="tablist" aria-label="Fechamento" className="inline-flex rounded-md border border-linha bg-white p-1">
          {([['painel', 'Painel do mês'], ['metas', 'Metas']] as const).map(([v, r]) => (
            <button key={v} role="tab" type="button" aria-selected={aba === v} onClick={() => { setAba(v); setAberta(null); }}
              className={`rounded px-3 py-1.5 text-sm font-semibold ${aba === v ? 'bg-acento text-white' : 'text-tinta-suave hover:text-tinta'}`}>
              {r}
            </button>
          ))}
        </div>
      </div>
      {erroGeral && <div className="mt-3"><Aviso>{erroGeral}</Aviso></div>}

      {aba === 'metas' && cad && <MetasProducao cad={cad} ano={ano} mes={mes} onSalvo={() => setVersaoCad((v) => v + 1)} />}

      {aba === 'painel' && aberta && cad && comp && (
        <FichaProducao key={`${aberta.id}-${comp.id}`} cad={cad} unidade={aberta} comp={comp} envio={envioDe(aberta)}
          onVoltar={() => setAberta(null)} onMudou={recarregar} />
      )}

      {aba === 'painel' && !aberta && (
        <>
          {comp && envios && cad && (
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span><b>{contagem.aprovado}</b> de {unidades.length} conferidas</span>
              <span><b>{contagem.rascunho}</b> em lançamento</span>
              <span><b>{contagem.sem}</b> sem lançamento</span>
              <span className="text-tinta-suave">
                Prazo das unidades: {dataBR(comp.prazo)}
                {!comp.fechada && (
                  <input type="date" aria-label="Mudar o prazo" defaultValue={comp.prazo}
                    onChange={(e) => e.target.value && mudarCompetencia({ prazo: e.target.value })}
                    className="ml-2 rounded border border-linha bg-white px-2 py-1 text-xs" />
                )}
              </span>
              {comp.fechada && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f1f2f4] px-2.5 py-1 text-xs font-semibold text-[#5b6472]">
                  <Lock className="size-3.5" aria-hidden /> Mês fechado em {dataBR(comp.fechada_em)}
                </span>
              )}
            </div>
          )}

          <div className="mt-3">
            <TabelaWrap>
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className={thCls}>Unidade</th>
                    <th className={thCls}>Situação</th>
                    <th className={thCls}>Planilha recebida em</th>
                    <th className={thCls}>Última alteração</th>
                    <th className={thCls}><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {(!cad || !envios) && <tr><td colSpan={5} className={`${tdCls} text-tinta-suave`}>Carregando…</td></tr>}
                  {cad && envios && unidades.length === 0 && (
                    <tr><td colSpan={5} className={`${tdCls} text-tinta-suave`}>Nenhuma unidade de produção cadastrada.</td></tr>
                  )}
                  {cad && envios && unidades.map((u) => {
                    const e = envioDe(u);
                    const s = STATUS_ENVIO[e?.status ?? 'sem'];
                    return (
                      <tr key={u.id} className="hover:bg-papel/50">
                        <td className={tdCls}><span className="font-medium">{u.nome}</span><span className="block text-xs text-tinta-suave">{u.bloco_relatorio}</span></td>
                        <td className={tdCls}>
                          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${s.cor}`}>
                            <IconeStatus status={e?.status ?? 'sem'} /> {s.rotulo}
                          </span>
                        </td>
                        <td className={tdCls}>
                          {e?.recebido_em ? dataBR(e.recebido_em) : <span className="text-tinta-suave">—</span>}
                          {atrasada(e) && <span className="ml-2 inline-flex items-center gap-1 text-xs font-semibold text-[#b42318]"><AlertTriangle className="size-3.5" aria-hidden /> com atraso</span>}
                        </td>
                        <td className={`${tdCls} text-tinta-suave`}>{e ? dataBR(e.atualizado_em) : '—'}</td>
                        <td className={`${tdCls} text-right`}>
                          <Botao variante={e ? 'secundario' : 'primario'} className="px-3 py-1.5 text-xs" onClick={() => setAberta(u)}>
                            {!e ? (comp?.fechada ? 'Ver' : 'Lançar') : e.status === 'aprovado' || comp?.fechada ? 'Ver ficha' : 'Continuar'}
                          </Botao>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaWrap>
          </div>

          {comp && envios && cad && (
            <div className="mt-4 flex flex-wrap gap-2 print:hidden">
              <Botao onClick={() => setAcao(acao === 'word' ? null : 'word')}>
                <FileDown className="size-4" aria-hidden /> Word da Presidência ({String(mes).padStart(2, '0')} - {MESES[mes - 1]})
              </Botao>
              {!comp.fechada && <Botao variante="secundario" onClick={() => setAcao(acao === 'fechar' ? null : 'fechar')}><Lock className="size-4" aria-hidden /> Fechar o mês</Botao>}
              {comp.fechada && <Botao variante="secundario" onClick={() => setAcao(acao === 'reabrir' ? null : 'reabrir')}><LockOpen className="size-4" aria-hidden /> Reabrir o mês</Botao>}
            </div>
          )}

          {acao === 'word' && comp && (
            <div className="mt-3 rounded-lg border border-linha bg-white p-4 text-sm">
              <p className="font-semibold">Word da Presidência — {MESES[mes - 1]} de {ano} (por enquanto, só o bloco CAPS)</p>
              {naoConferidas.length > 0
                ? <p className="mt-1 text-[#8a5a00]">Pendências: {naoConferidas.map((u) => `${u.nome} (${STATUS_ENVIO[envioDe(u)?.status ?? 'sem'].rotulo.toLowerCase()})`).join(', ')}. O Word sai marcado como <b>parcial</b>.</p>
                : <p className="mt-1">Todas as unidades conferidas.</p>}
              <div className="mt-3 flex gap-2">
                <Botao carregando={gerando} onClick={gerarWord}>Gerar e baixar</Botao>
                <Botao variante="discreto" onClick={() => setAcao(null)}>Cancelar</Botao>
              </div>
            </div>
          )}
          {acao === 'fechar' && comp && (
            <div className="mt-3 rounded-lg border border-linha bg-white p-4 text-sm">
              <p className="font-semibold">Fechar {MESES[mes - 1].toLowerCase()} de {ano}?</p>
              <p className="mt-1">Fechar trava todas as fichas do mês. Só o ADM-Central reabre, com motivo, e fica no registro.</p>
              {naoConferidas.length > 0 && <p className="mt-1 text-[#b42318]">Ainda não conferidas: {naoConferidas.map((u) => u.nome).join(', ')}.</p>}
              <div className="mt-3 flex gap-2">
                <Botao onClick={() => mudarCompetencia({ fechada: true })}>{naoConferidas.length ? 'Fechar mesmo assim' : 'Fechar o mês'}</Botao>
                <Botao variante="discreto" onClick={() => setAcao(null)}>Cancelar</Botao>
              </div>
            </div>
          )}
          {acao === 'reabrir' && comp && (
            <div className="mt-3 rounded-lg border border-linha bg-white p-4 text-sm">
              <p className="font-semibold">Reabrir {MESES[mes - 1].toLowerCase()} de {ano}</p>
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (obrigatório)"
                className="mt-2 w-full max-w-lg rounded-md border border-linha bg-white px-3 py-2" />
              <div className="mt-3 flex gap-2">
                <Botao disabled={!motivo.trim()} onClick={() => mudarCompetencia({ fechada: false, reabertura_motivo: motivo.trim() })}>Reabrir</Botao>
                <Botao variante="discreto" onClick={() => setAcao(null)}>Cancelar</Botao>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
