'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataBR, hojeISO, mensagemErro, nomeCompetencia, normalizar } from '@/lib/formato';
import { CAMPOS_PRODUTIVIDADE, CATEGORIAS_PRODUTIVIDADE, rotuloCategoria, type Produtividade } from '@/lib/produtividade';
import CampoBusca, { Selecao } from '@/components/CampoBusca';
import { Aviso, Botao, Campo, campoCls, inputCls } from '@/components/ui';

export type OpcaoProfissional = {
  id: string; nome: string; matricula: string | null; cargo: string | null;
  vinculo: string | null; vinculo_2: string | null; carga_horaria_semanal: number | null;
  lotacoes: { situacao: string; unidade_id: string; carga_horaria: number | null }[];
};
type Opcao = OpcaoProfissional;
type Unidade = { id: string; nome: string };
/** Uma linha por unidade onde o profissional atende */
type Linha = { chave: number; unidade_id: string; carga_horaria: string; data_cumprimento: string; observacao: string; atendimentos: string };

let seq = 0;
const novaLinha = (unidade_id = '', carga = ''): Linha =>
  ({ chave: ++seq, unidade_id, carga_horaria: carga, data_cumprimento: '', observacao: '', atendimentos: '' });

/**
 * Registrar produtividade. Quem atende em mais de uma unidade ganha uma linha por unidade
 * (já vêm as lotações ativas do cadastro), e cada linha vira uma produtividade.
 */
export default function FormProdutividade({
  competencia, item, preFuncionario, preUnidades, onContagem, onFechar, onSalvo,
}: {
  /** Abre a contagem dia a dia deste profissional no mês da entrada */
  onContagem?: (funcionarioId: string, competencia: string) => void;
  competencia: string;
  item: Produtividade | null;
  /** Vindo de "Quem falta": já abre com o profissional e só as unidades que faltam */
  preFuncionario?: OpcaoProfissional;
  preUnidades?: string[];
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [busca, setBusca] = useState(item?.funcionario_nome ?? '');
  const [opcoes, setOpcoes] = useState<Opcao[]>([]);
  const [listaAberta, setListaAberta] = useState(false);
  const [escolhido, setEscolhido] = useState<Opcao | null>(null);
  const [f, setF] = useState({
    funcionario_id: item?.funcionario_id ?? '',
    competencia: (item?.competencia ?? competencia).slice(0, 7),
    data_registro: item?.data_registro ?? hojeISO(),
    categoria: item?.categoria ?? 'Meta',
    categoria_outro: item?.categoria_outro ?? '',
    vinculo: item?.vinculo ?? '',
  });
  const [linhas, setLinhas] = useState<Linha[]>(() => item
    ? [{ chave: ++seq, unidade_id: item.unidade_id ?? '', carga_horaria: item.carga_horaria ?? '', data_cumprimento: item.data_cumprimento ?? '', observacao: item.observacao ?? '', atendimentos: item.atendimentos?.toString() ?? '' }]
    : [novaLinha()]);
  const [jaLancadas, setJaLancadas] = useState<Produtividade[]>([]);
  const [confirmarRepetida, setConfirmarRepetida] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    supabase.from('unidades').select('id, nome').eq('ativa', true).order('nome')
      .then(({ data }) => setUnidades((data as Unidade[]) ?? []));
  }, [supabase]);

  // Editando: carrega os vínculos do cadastro para a escolha do vínculo
  useEffect(() => {
    if (!item) return;
    supabase.from('funcionarios').select('id, nome, matricula, cargo, vinculo, vinculo_2, carga_horaria_semanal, lotacoes(situacao, unidade_id, carga_horaria)')
      .eq('id', item.funcionario_id).maybeSingle()
      .then(({ data }) => data && setEscolhido(data as Opcao));
  }, [supabase, item]);

  // Busca no banco enquanto digita
  useEffect(() => {
    const t = normalizar(busca.trim()).replace(/[,()%]/g, ' ').trim();
    if (item || escolhido || t.length < 2) {
      setOpcoes([]);
      return;
    }
    let vivo = true;
    const timer = setTimeout(async () => {
      const padrao = `%${t.replace(/[aeiouc]/g, '_')}%`;
      const { data } = await supabase.from('funcionarios')
        .select('id, nome, matricula, cargo, vinculo, vinculo_2, carga_horaria_semanal, lotacoes(situacao, unidade_id, carga_horaria)')
        .eq('situacao', 'Ativo').or(`nome.ilike.${padrao},matricula.ilike.${padrao},matricula_2.ilike.${padrao}`).order('nome').limit(60);
      if (!vivo) return;
      setOpcoes(((data as Opcao[]) ?? []).filter((o) => normalizar(`${o.nome} ${o.matricula ?? ''}`).includes(t)).slice(0, 8));
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [supabase, busca, item, escolhido]);

  // O que já foi registrado para este profissional nesta competência (avisa repetição)
  const chaveJa = f.funcionario_id && f.competencia ? `${f.funcionario_id}|${f.competencia}` : '';
  useEffect(() => {
    if (!chaveJa) return;
    let vivo = true;
    const [func, mes] = chaveJa.split('|');
    let q = supabase.from('produtividades').select(CAMPOS_PRODUTIVIDADE).eq('funcionario_id', func).eq('competencia', `${mes}-01`);
    if (item) q = q.neq('id', item.id);
    q.then(({ data }) => vivo && setJaLancadas((data as unknown as Produtividade[]) ?? []));
    return () => {
      vivo = false;
    };
  }, [supabase, chaveJa, item]);
  const ja = chaveJa ? jaLancadas : [];

  // Aberto a partir de "Quem falta"
  useEffect(() => {
    if (!preFuncionario || item) return;
    escolher(preFuncionario, preUnidades);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function escolher(o: Opcao, soUnidades?: string[]) {
    setEscolhido(o);
    setBusca(o.nome);
    setListaAberta(false);
    setF((x) => ({ ...x, funcionario_id: o.id, vinculo: o.vinculo ?? '' }));
    // uma linha por unidade onde está lotado (ativo)
    const lot = o.lotacoes.filter((x) => x.situacao === 'Ativa' && (!soUnidades || soUnidades.includes(x.unidade_id)));
    setLinhas(lot.length
      ? lot.map((x) => novaLinha(x.unidade_id, x.carga_horaria ? `${x.carga_horaria}h` : ''))
      : [novaLinha('', o.carga_horaria_semanal ? `${o.carga_horaria_semanal}h` : '')]);
    setConfirmarRepetida(false);
  }

  const mudarLinha = (chave: number, campo: keyof Omit<Linha, 'chave'>, v: string) =>
    setLinhas((ls) => ls.map((x) => (x.chave === chave ? { ...x, [campo]: v } : x)));

  const nomeUnidade = (id: string) => unidades.find((u) => u.id === id)?.nome ?? '';
  const categoriaFinal = f.categoria;
  // linhas que repetem unidade + categoria já registradas no mês
  const repetidas = linhas.filter((x) => ja.some((p) => (p.unidade_id ?? '') === x.unidade_id && p.categoria === categoriaFinal
    && (categoriaFinal !== 'Outros' || normalizar(p.categoria_outro) === normalizar(f.categoria_outro))));
  const vinculos = [escolhido?.vinculo, escolhido?.vinculo_2].filter((v): v is string => !!v);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!f.funcionario_id) return setErro('Escolha o profissional na lista.');
    if (!f.competencia) return setErro('Informe a competência (mês).');
    if (f.categoria === 'Outros' && !f.categoria_outro.trim()) return setErro('Em "Outros", escreva qual é.');
    if (linhas.length === 0) return setErro('Inclua ao menos uma unidade.');
    if (linhas.some((x) => !x.unidade_id)) return setErro('Escolha a unidade em todas as linhas (ou tire a linha vazia).');
    const unicas = new Set(linhas.map((x) => x.unidade_id));
    if (unicas.size < linhas.length) return setErro('A mesma unidade aparece duas vezes. Deixe uma linha por unidade.');
    if (linhas.some((x) => x.atendimentos.trim() !== '' && !/^\d+$/.test(x.atendimentos.trim()))) return setErro('Atendimentos: só números inteiros.');
    if (repetidas.length > 0 && !confirmarRepetida) {
      setConfirmarRepetida(true);
      return setErro(`Já tem ${f.categoria === 'Outros' ? 'esse registro' : 'meta'} de ${nomeCompetencia(`${f.competencia}-01`)} em ${repetidas.map((x) => nomeUnidade(x.unidade_id)).join(', ')}. Clique de novo para registrar mesmo assim.`);
    }
    setErro(null);
    setSalvando(true);
    const base = {
      funcionario_id: f.funcionario_id,
      competencia: `${f.competencia}-01`,
      data_registro: f.data_registro || hojeISO(),
      categoria: f.categoria,
      categoria_outro: f.categoria === 'Outros' ? f.categoria_outro.trim() : null,
      vinculo: f.vinculo || null,
    };
    const dados = linhas.map((x) => ({
      ...base,
      unidade_id: x.unidade_id,
      carga_horaria: x.carga_horaria.trim() || null,
      data_cumprimento: x.data_cumprimento || null,
      observacao: x.observacao.trim() || null,
      atendimentos: x.atendimentos.trim() === '' ? null : Number(x.atendimentos),
    }));
    const { error } = item
      ? await supabase.from('produtividades').update(dados[0]).eq('id', item.id)
      : await supabase.from('produtividades').insert(dados);
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    onSalvo();
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-tinta/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <form role="dialog" aria-modal="true" aria-labelledby="titulo-prod" onSubmit={salvar}
        className="w-full max-w-2xl rounded-lg bg-white shadow-xl">
        <header className="flex items-center justify-between border-b border-linha px-5 py-4">
          <h2 id="titulo-prod" className="text-lg font-bold">{item ? 'Editar produtividade' : 'Registrar produtividade'}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded p-1.5 text-tinta-suave hover:bg-papel">
            <X className="size-5" />
          </button>
        </header>

        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          <div className="relative sm:col-span-2">
            <Campo rotulo="Profissional *">
              <input
                value={busca}
                disabled={!!item}
                autoFocus={!item}
                onChange={(e) => { setBusca(e.target.value); setEscolhido(null); set('funcionario_id', ''); setListaAberta(true); }}
                onFocus={() => setListaAberta(true)}
                onBlur={() => setTimeout(() => setListaAberta(false), 150)}
                placeholder="Digite o nome ou a matrícula"
                autoComplete="off"
                className={inputCls}
              />
            </Campo>
            {listaAberta && !item && !escolhido && (
              <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-linha bg-white shadow-lg">
                {opcoes.length === 0 && (
                  <li className="px-3 py-2 text-sm text-tinta-suave">
                    {busca.trim().length < 2 ? 'Digite ao menos 2 letras do nome ou a matrícula.' : 'Ninguém encontrado no cadastro.'}
                  </li>
                )}
                {opcoes.map((o) => {
                  const n = o.lotacoes.filter((x) => x.situacao === 'Ativa').length;
                  return (
                    <li key={o.id}>
                      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(o)}
                        className="w-full px-3 py-2 text-left hover:bg-acento-claro">
                        <span className="block text-sm font-medium">{o.nome}</span>
                        <span className="block text-xs text-tinta-suave">
                          {[o.matricula && `Matrícula ${o.matricula}`, o.cargo, n > 1 && `${n} unidades`].filter(Boolean).join(', ')}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <Campo rotulo="Competência *">
            <input type="month" value={f.competencia} onChange={(e) => set('competencia', e.target.value)} className={inputCls} />
          </Campo>
          <Campo rotulo="Recebido em">
            <input type="date" value={f.data_registro} onChange={(e) => set('data_registro', e.target.value)} className={inputCls} />
          </Campo>

          <Campo rotulo="Categoria *">
            {/* poucas opções fixas: select comum */}
            <select value={f.categoria} onChange={(e) => { set('categoria', e.target.value); setConfirmarRepetida(false); }} className={inputCls}>
              {CATEGORIAS_PRODUTIVIDADE.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Campo>
          {vinculos.length > 1 ? (
            <Campo rotulo="Vínculo">
              <Selecao value={f.vinculo} onChange={(e) => set('vinculo', e.target.value)} className={inputCls}>
                {vinculos.map((v) => <option key={v}>{v}</option>)}
              </Selecao>
            </Campo>
          ) : (
            <Campo rotulo="Vínculo">
              <input value={f.vinculo} disabled placeholder="Vem do cadastro" className={inputCls} />
            </Campo>
          )}
          {f.categoria === 'Outros' && (
            <Campo rotulo="Qual? *" className="sm:col-span-2">
              <input value={f.categoria_outro} onChange={(e) => { set('categoria_outro', e.target.value); setConfirmarRepetida(false); }}
                placeholder="Escreva o que é" className={inputCls} />
            </Campo>
          )}

          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-xs font-semibold text-slate-gray">
              {item ? 'Unidade *' : 'Unidades *'}
              {!item && <span className="font-normal"> (uma produtividade por unidade: quem atende em mais de uma tem uma linha para cada)</span>}
            </legend>
            <div className="space-y-2">
              {linhas.map((x, i) => (
                <div key={x.chave} className="grid gap-2 rounded-md border border-linha bg-papel/60 p-2.5 sm:grid-cols-[1fr_5.5rem_9.5rem_6.5rem_auto]">
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-gray">Unidade</span>
                    <CampoBusca valor={x.unidade_id} ariaLabel={`Unidade ${i + 1}`}
                      opcoes={unidades.map((u) => ({ valor: u.id, rotulo: u.nome }))}
                      onEscolher={(v) => { mudarLinha(x.chave, 'unidade_id', v); setConfirmarRepetida(false); }}
                      placeholder="Digite a unidade" />
                  </div>
                  <label>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-gray">Carga</span>
                    <input value={x.carga_horaria} onChange={(e) => mudarLinha(x.chave, 'carga_horaria', e.target.value)}
                      aria-label={`Carga horária na unidade ${i + 1}`} placeholder="ex.: 20h" className={`${campoCls} w-full`} />
                  </label>
                  <label>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-gray">Meta cumprida em</span>
                    <input type="date" value={x.data_cumprimento} onChange={(e) => mudarLinha(x.chave, 'data_cumprimento', e.target.value)}
                      aria-label={`Meta cumprida em (unidade ${i + 1})`} className={`${campoCls} w-full`} />
                  </label>
                  <label>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-gray">Atendimentos</span>
                    <input inputMode="numeric" value={x.atendimentos} onChange={(e) => mudarLinha(x.chave, 'atendimentos', e.target.value.replace(/\D/g, ''))}
                      aria-label={`Atendimentos (unidade ${i + 1})`} placeholder="depois" className={`${campoCls} w-full`} />
                  </label>
                  {!item && linhas.length > 1 ? (
                    <button type="button" onClick={() => setLinhas((ls) => ls.filter((y) => y.chave !== x.chave))}
                      aria-label={`Tirar a linha ${i + 1}`} className="self-end justify-self-start rounded p-2.5 text-tinta-suave hover:bg-white hover:text-erro">
                      <Trash2 className="size-4" />
                    </button>
                  ) : <span className="hidden sm:block" />}
                  <input value={x.observacao} onChange={(e) => mudarLinha(x.chave, 'observacao', e.target.value)}
                    aria-label={`Observação (unidade ${i + 1})`} placeholder="Observação" className={`${campoCls} sm:col-span-5`} />
                </div>
              ))}
            </div>
            {!item && (
              <Botao variante="secundario" className="mt-2" onClick={() => setLinhas((ls) => [...ls, novaLinha()])}>
                <Plus className="size-4" aria-hidden /> Outra unidade
              </Botao>
            )}
          </fieldset>

          {ja.length > 0 && (
            <div className="rounded-md bg-[#edf3fc] px-3 py-2 text-sm text-[#004aad] sm:col-span-2">
              Já registrado em {nomeCompetencia(`${f.competencia}-01`)}:{' '}
              {ja.map((p) => `${p.unidade_nome ?? 'sem unidade'} (${rotuloCategoria(p)}${p.data_cumprimento ? `, cumprida ${dataBR(p.data_cumprimento)}` : ''})`).join('; ')}
            </div>
          )}
        </div>

        <footer className="border-t border-linha px-5 py-4">
          {erro && <div className="mb-3"><Aviso>{erro}</Aviso></div>}
          {/* botões à esquerda: o selo do Netlify fica no canto direito */}
          <div className="flex gap-2">
            <Botao type="submit" carregando={salvando}>
              {item ? 'Salvar alterações' : linhas.length > 1 ? `Registrar ${linhas.length} produtividades` : 'Registrar'}
            </Botao>
            <Botao variante="discreto" onClick={onFechar}>Cancelar</Botao>
            {item && onContagem && (
              <Botao variante="secundario" onClick={() => onContagem(item.funcionario_id, item.competencia)}>Contagem dia a dia</Botao>
            )}
            {item && (excluir ? (
              <Botao variante="perigo" className="ml-auto mr-16 sm:mr-24" carregando={salvando} onClick={async () => {
                setSalvando(true);
                const { error } = await supabase.from('produtividades').delete().eq('id', item.id);
                setSalvando(false);
                if (error) return setErro(mensagemErro(error));
                onSalvo();
              }}>Confirmar exclusão</Botao>
            ) : (
              <Botao variante="discreto" className="ml-auto mr-16 sm:mr-24" onClick={() => setExcluir(true)}>Excluir esta entrada</Botao>
            ))}
          </div>
        </footer>
      </form>
    </div>
  );
}
