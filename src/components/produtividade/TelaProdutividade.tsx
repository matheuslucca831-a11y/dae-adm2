'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus, Printer } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { competenciaAtual, dataBR, mensagemErro, nomeCompetencia, normalizar } from '@/lib/formato';
import { CAMPOS_PRODUTIVIDADE, CATEGORIAS_PRODUTIVIDADE, rotuloCategoria, type Produtividade } from '@/lib/produtividade';
import { Selecao } from '@/components/CampoBusca';
import { Paginacao, foraDaPagina, usePaginacao } from '@/components/Paginacao';
import { Aviso, Botao, SeletorMes, TabelaWrap, campoCls, tdCls, thCls } from '@/components/ui';
import FormProdutividade, { type OpcaoProfissional } from './FormProdutividade';
import QuemFalta from './QuemFalta';
import MatrizAnual from './MatrizAnual';

export default function TelaProdutividade() {
  const supabase = useMemo(() => createClient(), []);
  const [competencia, setCompetencia] = useState(competenciaAtual());
  const [lista, setLista] = useState<Produtividade[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [form, setForm] = useState<{ aberto: boolean; item: Produtividade | null; pre?: OpcaoProfissional; unidades?: string[] }>({ aberto: false, item: null });
  const [aba, setAba] = useState<'matriz' | 'entradas' | 'faltam'>('matriz');
  const [salvandoAt, setSalvandoAt] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [unidade, setUnidade] = useState('');
  const [categoria, setCategoria] = useState('');

  useEffect(() => {
    let vivo = true;
    setLista(null);
    supabase.from('produtividades').select(CAMPOS_PRODUTIVIDADE).eq('competencia', competencia)
      .order('funcionario_nome').order('unidade_nome')
      .then(({ data, error }) => {
        if (!vivo) return;
        setLista((data as unknown as Produtividade[]) ?? []);
        setErro(error ? mensagemErro(error) : null);
      });
    return () => {
      vivo = false;
    };
  }, [supabase, competencia, versao]);

  // quantas unidades cada profissional tem no mês
  const porProfissional = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of lista ?? []) m.set(p.funcionario_id, (m.get(p.funcionario_id) ?? 0) + 1);
    return m;
  }, [lista]);
  const unidades = useMemo(() => [...new Set((lista ?? []).map((p) => p.unidade_nome ?? 'Sem unidade'))].sort(), [lista]);

  const filtrada = useMemo(() => {
    const t = normalizar(busca.trim());
    return (lista ?? []).filter((p) =>
      (!t || normalizar(`${p.funcionario_nome} ${p.funcionario?.cargo ?? ''}`).includes(t))
      && (!unidade || (p.unidade_nome ?? 'Sem unidade') === unidade)
      && (!categoria || p.categoria === categoria));
  }, [lista, busca, unidade, categoria]);
  const pag = usePaginacao(filtrada, 50, `${competencia}|${busca}|${unidade}|${categoria}`);

  const profissionais = porProfissional.size;
  const emMaisDeUma = [...porProfissional.values()].filter((n) => n > 1).length;
  const totalAtendimentos = (lista ?? []).reduce((n, p) => n + (p.atendimentos ?? 0), 0);
  const semAtendimentos = (lista ?? []).filter((p) => p.atendimentos === null).length;

  // atendimentos preenchidos depois, direto na tabela
  async function salvarAtendimentos(p: Produtividade, texto: string) {
    const valor = texto.trim() === '' ? null : Number(texto);
    if (valor === p.atendimentos || (valor !== null && !Number.isInteger(valor))) return;
    setSalvandoAt(p.id);
    const { error } = await supabase.from('produtividades').update({ atendimentos: valor }).eq('id', p.id);
    setSalvandoAt(null);
    if (error) return setErro(mensagemErro(error));
    setLista((ls) => ls?.map((x) => (x.id === p.id ? { ...x, atendimentos: valor } : x)) ?? ls);
  }

  async function excluir(p: Produtividade) {
    const { error } = await supabase.from('produtividades').delete().eq('id', p.id);
    setExcluindo(null);
    if (error) return setErro(mensagemErro(error));
    setVersao((v) => v + 1);
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Produtividade</h1>
      <p className="mt-1 text-tinta-suave print:hidden">
        Primeiro registre a entrada (a produtividade chegou), depois os atendimentos. Quem atende em mais de uma unidade tem uma entrada para cada unidade.
      </p>
      <div role="tablist" aria-label="Produtividade" className="mt-4 inline-flex rounded-md border border-linha bg-white p-1 print:hidden">
        {([['matriz', 'Matriz do ano'], ['entradas', 'Entradas do mês'], ['faltam', 'Quem falta']] as const).map(([v, r]) => (
          <button key={v} role="tab" type="button" aria-selected={aba === v} onClick={() => setAba(v)}
            className={`rounded px-3 py-1.5 text-sm font-semibold ${aba === v ? 'bg-acento text-white' : 'text-tinta-suave hover:text-tinta'}`}>
            {r}
          </button>
        ))}
      </div>
      {aba !== 'matriz' && <p className="mt-1 hidden text-sm print:block">Competência: {nomeCompetencia(competencia)}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
        {aba !== 'matriz' && <SeletorMes valor={competencia} onChange={setCompetencia} />}
        {aba === 'entradas' && <>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar profissional ou cargo"
          aria-label="Buscar profissional" className={`${campoCls} min-w-44 flex-1`} />
        <Selecao value={unidade} onChange={(e) => setUnidade(e.target.value)} aria-label="Unidade" className={campoCls}>
          <option value="">Todas as unidades</option>
          {unidades.map((u) => <option key={u}>{u}</option>)}
        </Selecao>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria" className={campoCls}>
          <option value="">Todas as categorias</option>
          {CATEGORIAS_PRODUTIVIDADE.map((c) => <option key={c}>{c}</option>)}
        </select>
        </>}
        <Botao onClick={() => setForm({ aberto: true, item: null })}>
          <Plus className="size-4" aria-hidden /> Registrar produtividade
        </Botao>
        <Botao variante="secundario" onClick={() => window.print()} disabled={aba === 'entradas' && !filtrada.length}>
          <Printer className="size-4" aria-hidden /> Imprimir
        </Botao>
      </div>

      {aba === 'matriz' && <MatrizAnual versao={versao} onAbrir={(p) => setForm({ aberto: true, item: p })} />}
      {aba === 'faltam' && lista && (
        <QuemFalta competencia={competencia} entradas={lista}
          onRegistrar={(f, unidades) => setForm({ aberto: true, item: null, pre: f, unidades })} />
      )}
      {aba === 'entradas' && <>
      {lista && lista.length > 0 && (
        <p className="mt-3 text-sm text-tinta-suave">
          {lista.length} produtividade{lista.length === 1 ? '' : 's'} de {profissionais} profissiona{profissionais === 1 ? 'l' : 'is'}
          {emMaisDeUma > 0 && <>; {emMaisDeUma} em mais de uma unidade</>}.
          {' '}Atendimentos: {totalAtendimentos.toLocaleString('pt-BR')}{semAtendimentos > 0 && <> ({semAtendimentos} sem atendimentos preenchidos)</>}.
        </p>
      )}
      {erro && <div className="mt-4"><Aviso>{erro}</Aviso></div>}

      <div className="mt-3">
        <TabelaWrap>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className={thCls}>Profissional</th>
                <th className={thCls}>Vínculo</th>
                <th className={thCls}>Unidade</th>
                <th className={thCls}>Carga</th>
                <th className={thCls}>Categoria</th>
                <th className={thCls}>Atendimentos</th>
                <th className={thCls}>Cumprida em</th>
                <th className={thCls}>Recebido em</th>
                <th className={thCls}>Observação</th>
                <th className={`${thCls} print:hidden`}><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {!lista && <tr><td colSpan={10} className={`${tdCls} text-tinta-suave`}>Carregando…</td></tr>}
              {lista && filtrada.length === 0 && (
                <tr><td colSpan={10} className={`${tdCls} text-tinta-suave`}>
                  {lista.length === 0 ? `Nenhuma produtividade registrada em ${nomeCompetencia(competencia)}.` : 'Nada com esses filtros.'}
                </td></tr>
              )}
              {filtrada.map((p, i) => {
                const n = porProfissional.get(p.funcionario_id) ?? 1;
                // mesmo profissional da linha de cima: não repete o nome (fica agrupado)
                const continua = i > 0 && filtrada[i - 1].funcionario_id === p.funcionario_id && i !== pag.inicio;
                return (
                  <tr key={p.id} className={`hover:bg-papel/50 ${foraDaPagina(pag, i)}`}>
                    <td className={tdCls}>
                      {continua ? <span className="sr-only">{p.funcionario_nome}</span> : (
                        <>
                          <span className="font-medium">{p.funcionario_nome}</span>
                          {n > 1 && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-acento-claro px-2 py-0.5 text-xs font-semibold text-acento">{n} unidades</span>}
                          {p.funcionario?.cargo && <span className="block text-xs text-tinta-suave">{p.funcionario.cargo}</span>}
                        </>
                      )}
                    </td>
                    <td className={`${tdCls} whitespace-nowrap`}>{p.vinculo}</td>
                    <td className={tdCls}>{p.unidade_nome ?? <span className="text-tinta-suave">Sem unidade</span>}</td>
                    <td className={`${tdCls} whitespace-nowrap`}>{p.carga_horaria}</td>
                    <td className={tdCls}>{rotuloCategoria(p)}</td>
                    <td className={tdCls}>
                      <input key={`${p.id}-${p.atendimentos ?? ''}`} defaultValue={p.atendimentos ?? ''} inputMode="numeric"
                        aria-label={`Atendimentos de ${p.funcionario_nome} em ${p.unidade_nome ?? 'sem unidade'}`}
                        placeholder="preencher" disabled={salvandoAt === p.id}
                        onChange={(e) => { e.target.value = e.target.value.replace(/\D/g, ''); }}
                        onBlur={(e) => salvarAtendimentos(p, e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                        className={`${campoCls} w-24 py-1.5 print:border-0 print:p-0`} />
                    </td>
                    <td className={`${tdCls} whitespace-nowrap`}>{dataBR(p.data_cumprimento)}</td>
                    <td className={`${tdCls} whitespace-nowrap`}>{dataBR(p.data_registro)}</td>
                    <td className={`${tdCls} max-w-64`}>{p.observacao}</td>
                    <td className={`${tdCls} whitespace-nowrap text-right print:hidden`}>
                      {excluindo === p.id ? (
                        <>
                          <Botao variante="perigo" className="px-2.5 py-1.5 text-xs" onClick={() => excluir(p)}>Confirmar exclusão</Botao>
                          <Botao variante="discreto" className="px-2.5 py-1.5 text-xs" onClick={() => setExcluindo(null)}>Cancelar</Botao>
                        </>
                      ) : (
                        <>
                          <Botao variante="discreto" className="px-2.5 py-1.5 text-xs" onClick={() => setForm({ aberto: true, item: p })}>Editar</Botao>
                          <Botao variante="discreto" className="px-2.5 py-1.5 text-xs" onClick={() => setExcluindo(p.id)}>Excluir</Botao>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaWrap>
        <Paginacao p={pag} rotulo="produtividades" />
      </div>
      </>}

      {form.aberto && (
        <FormProdutividade
          competencia={competencia}
          item={form.item}
          preFuncionario={form.pre}
          preUnidades={form.unidades}
          onFechar={() => setForm({ aberto: false, item: null })}
          onSalvo={() => { setForm({ aberto: false, item: null }); setVersao((v) => v + 1); }}
        />
      )}
    </div>
  );
}
