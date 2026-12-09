'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { hojeISO, mensagemErro, normalizar } from '@/lib/formato';
import { buscarTudo } from '@/lib/buscarTudo';
import { CAMPOS_PRODUTIVIDADE, CATEGORIAS_PRODUTIVIDADE, participa, type Produtividade } from '@/lib/produtividade';
import IncluirProfissional from './IncluirProfissional';
import { useRouter } from 'next/navigation';
import { IdCard, Undo2, UserMinus } from 'lucide-react';
import MenuAcoes from '@/components/MenuAcoes';
import { Paginacao, usePaginacao } from '@/components/Paginacao';
import { Aviso, TabelaWrap, campoCls } from '@/components/ui';
import type { OpcaoProfissional } from './FormProdutividade';

type Func = Omit<OpcaoProfissional, 'lotacoes'> & {
  sem_produtividade: boolean;
  com_produtividade: boolean;
  lotacoes: { situacao: string; unidade_id: string; carga_horaria: number | null; unidade: { nome: string } | null }[];
};
/** Uma linha da matriz: um profissional numa unidade */
type Linha = { chave: string; unidade_id: string | null; unidade: string; carga: string };
type Grupo = { funcionario_id: string; nome: string; cargo: string; vinculo: string | null; linhas: Linha[]; tirado: boolean };

const MESES = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

/**
 * Matriz do ano: uma linha por profissional e unidade (quem atende em duas unidades tem duas linhas),
 * uma coluna por mês. Clicar num mês vazio registra a entrada com a data de hoje; clicar num mês
 * preenchido abre para editar (atendimentos, data, observação) ou excluir.
 */
export default function MatrizAnual({ versao, onAbrir }: { versao: number; onAbrir: (p: Produtividade) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [ano, setAno] = useState(() => Number(hojeISO().slice(0, 4)));
  const [entradas, setEntradas] = useState<Produtividade[] | null>(null);
  const [funcs, setFuncs] = useState<Func[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [verTirados, setVerTirados] = useState(false);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [carga, setCarga] = useState('');
  const [salvando, setSalvando] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setEntradas(null);
    buscarTudo((de, ate) => supabase.from('produtividades').select(CAMPOS_PRODUTIVIDADE)
      .gte('competencia', `${ano}-01-01`).lte('competencia', `${ano}-12-01`)
      .order('competencia').order('id').range(de, ate))
      .then(({ data, error }) => {
        if (!vivo) return;
        setEntradas((data as unknown as Produtividade[]) ?? []);
        if (error) setErro(mensagemErro(error));
      });
    return () => {
      vivo = false;
    };
  }, [supabase, ano, versao]);

  useEffect(() => {
    let vivo = true;
    buscarTudo((de, ate) => supabase.from('funcionarios')
      .select('id, nome, matricula, cargo, vinculo, vinculo_2, carga_horaria_semanal, sem_produtividade, com_produtividade, lotacoes(situacao, unidade_id, carga_horaria, unidade:unidades(nome))')
      .eq('situacao', 'Ativo').order('nome').order('id').range(de, ate))
      .then(({ data, error }) => {
        if (!vivo) return;
        setFuncs((data as unknown as Func[]) ?? []);
        if (error) setErro(mensagemErro(error));
      });
    return () => {
      vivo = false;
    };
  }, [supabase]);

  // entrada de cada linha em cada mês
  const porCelula = useMemo(() => {
    const m = new Map<string, Produtividade[]>();
    for (const p of entradas ?? []) {
      if (categoria && p.categoria !== categoria) continue;
      const k = `${p.funcionario_id}|${p.unidade_id ?? ''}|${p.competencia.slice(5, 7)}`;
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return m;
  }, [entradas, categoria]);

  const grupos = useMemo(() => {
    const doCadastro = new Map((funcs ?? []).map((f) => [f.id, f]));
    // quem aparece: médicos e incluídos (ou, marcando a opção, só quem foi tirado)
    const aparece = (f: Func) => (verTirados ? f.sem_produtividade : participa(f));
    const g = new Map<string, Grupo>();
    const linha = (gr: Grupo, unidade_id: string | null, unidade: string, cargaH: string) => {
      const chave = `${gr.funcionario_id}|${unidade_id ?? ''}`;
      if (!gr.linhas.some((l) => l.chave === chave)) gr.linhas.push({ chave, unidade_id, unidade, carga: cargaH });
    };
    for (const f of funcs ?? []) {
      if (!aparece(f)) continue;
      const gr: Grupo = { funcionario_id: f.id, nome: f.nome, cargo: f.cargo ?? '', vinculo: f.vinculo, linhas: [], tirado: f.sem_produtividade };
      const lot = f.lotacoes.filter((x) => x.situacao === 'Ativa');
      for (const x of lot) linha(gr, x.unidade_id, x.unidade?.nome ?? 'Sem unidade', x.carga_horaria ? `${x.carga_horaria}h` : '');
      if (!lot.length) linha(gr, null, 'Sem lotação', f.carga_horaria_semanal ? `${f.carga_horaria_semanal}h` : '');
      g.set(f.id, gr);
    }
    // entradas de unidades fora da lotação atual (ou de quem saiu) também aparecem
    for (const p of entradas ?? []) {
      const f = doCadastro.get(p.funcionario_id);
      // quem foi tirado some; quem saiu (inativo) aparece pelo que já foi entregue
      if (f ? !aparece(f) : verTirados) continue;
      let gr = g.get(p.funcionario_id);
      if (!gr) {
        gr = { funcionario_id: p.funcionario_id, nome: p.funcionario_nome, cargo: p.funcionario?.cargo ?? '', vinculo: p.vinculo, linhas: [], tirado: false };
        g.set(p.funcionario_id, gr);
      }
      linha(gr, p.unidade_id, p.unidade_nome ?? 'Sem unidade', p.carga_horaria ?? '');
    }
    const t = normalizar(busca.trim());
    return [...g.values()]
      .map((gr) => ({ ...gr, linhas: gr.linhas.filter((l) => !carga || l.carga === carga).sort((a, b) => a.unidade.localeCompare(b.unidade, 'pt-BR')) }))
      .filter((gr) => gr.linhas.length > 0)
      .filter((gr) => !t || normalizar(`${gr.nome} ${gr.cargo} ${gr.linhas.map((l) => l.unidade).join(' ')}`).includes(t))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [funcs, entradas, busca, carga, verTirados]);

  const fora = useMemo(() => (funcs ?? []).filter((f) => !participa(f)), [funcs]);
  const tirados = (funcs ?? []).filter((f) => f.sem_produtividade).length;

  async function marcar(id: string, dados: Partial<Pick<Func, 'sem_produtividade' | 'com_produtividade'>>) {
    const { error } = await supabase.from('funcionarios').update(dados).eq('id', id);
    if (error) return setErro(mensagemErro(error));
    setFuncs((fs) => fs?.map((x) => (x.id === id ? { ...x, ...dados } : x)) ?? fs);
  }

  const cargas = useMemo(() => [...new Set(grupos.flatMap((g) => g.linhas.map((l) => l.carga)).filter(Boolean))]
    .sort((a, b) => parseInt(a) - parseInt(b)), [grupos]);
  const pag = usePaginacao(grupos, 30, `${ano}|${busca}|${categoria}|${carga}|${verTirados}`);
  const totalLinhas = grupos.reduce((n, g) => n + g.linhas.length, 0);
  const cumpridas = grupos.reduce((n, g) => n + g.linhas.reduce((k, l) => k + MESES.filter((m) => porCelula.has(`${l.chave}|${m}`)).length, 0), 0);

  async function registrar(gr: Grupo, l: Linha, mes: string) {
    const chave = `${l.chave}|${mes}`;
    if (salvando) return;
    setSalvando(chave);
    const { data, error } = await supabase.from('produtividades').insert({
      funcionario_id: gr.funcionario_id,
      unidade_id: l.unidade_id,
      competencia: `${ano}-${mes}-01`,
      data_registro: hojeISO(),
      categoria: 'Meta',
      carga_horaria: l.carga || null,
      vinculo: gr.vinculo,
    }).select(CAMPOS_PRODUTIVIDADE).single();
    setSalvando(null);
    if (error) return setErro(mensagemErro(error));
    setErro(null);
    setEntradas((es) => [...(es ?? []), data as unknown as Produtividade]);
  }

  const carregando = !entradas || !funcs;
  const router = useRouter();
  const doCadastroIds = new Set((funcs ?? []).map((f) => f.id));
  // quantos meses já deveriam ter chegado (ano atual: até o mês passado)
  const hoje = hojeISO();
  const esperado = ano < Number(hoje.slice(0, 4)) ? 12 : ano > Number(hoje.slice(0, 4)) ? 0 : Number(hoje.slice(5, 7)) - 1;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="inline-flex items-center rounded-full border border-linha bg-white">
          <button type="button" aria-label="Ano anterior" onClick={() => setAno((a) => a - 1)} className="rounded-full p-2.5 hover:bg-papel">
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-14 text-center text-sm font-bold">{ano}</span>
          <button type="button" aria-label="Próximo ano" onClick={() => setAno((a) => a + 1)} className="rounded-full p-2.5 hover:bg-papel">
            <ChevronRight className="size-4" />
          </button>
        </div>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar profissional, cargo ou unidade"
          aria-label="Buscar na matriz" className={`${campoCls} min-w-56 flex-1`} />
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria" className={campoCls}>
          <option value="">Todas as categorias</option>
          {CATEGORIAS_PRODUTIVIDADE.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={carga} onChange={(e) => setCarga(e.target.value)} aria-label="Carga horária" className={campoCls}>
          <option value="">Todas as cargas horárias</option>
          {cargas.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="mt-3">
        <p className="text-xs text-tinta-suave">Na lista: todos os médicos (entram sozinhos) e quem foi incluído. Quem não entrega produtividade pode ser tirado.</p>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 print:hidden">
        <IncluirProfissional fora={fora} onIncluir={(id) => marcar(id, { com_produtividade: true, sem_produtividade: false })} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={verTirados} onChange={(e) => setVerTirados(e.target.checked)} className="size-4 accent-[var(--acento)]" />
          Ver quem foi tirado ({tirados})
        </label>
      </div>

      {erro && <div className="mt-3"><Aviso>{erro}</Aviso></div>}
      {!carregando && (
        <p className="mt-3 text-sm text-tinta-suave">
          {grupos.length} profissiona{grupos.length === 1 ? 'l' : 'is'} ({totalLinhas} linha{totalLinhas === 1 ? '' : 's'}: quem atende em mais de uma unidade tem uma linha por unidade)
          {' · '}{cumpridas} entrada{cumpridas === 1 ? '' : 's'} em {ano}. Clique num mês vazio para registrar com a data de hoje; num preenchido para editar.
        </p>
      )}

      <div className="mt-3">
        <TabelaWrap>
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 border-b border-linha bg-papel px-3 py-2.5 text-left text-xs font-semibold text-slate-gray">Profissional / cargo</th>
                <th className="border-b border-linha bg-papel px-3 py-2.5 text-left text-xs font-semibold text-slate-gray">Unidade</th>
                {MESES.map((m) => (
                  <th key={m} className="border-b border-linha bg-papel px-1 py-2.5 text-center text-xs font-semibold text-acento">{m}/{String(ano).slice(2)}</th>
                ))}
                <th className="border-b border-linha bg-papel px-2 py-2.5 text-center text-xs font-semibold text-slate-gray">Total</th>
                <th className="border-b border-linha bg-papel px-1 print:hidden"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {carregando && <tr><td colSpan={16} className="px-3 py-4 text-tinta-suave">Carregando…</td></tr>}
              {!carregando && grupos.length === 0 && (
                <tr><td colSpan={16} className="px-3 py-4 text-tinta-suave">Ninguém com esses filtros.</td></tr>
              )}
              {!carregando && pag.visiveis.map((gr) => (
                <Fragment key={gr.funcionario_id}>
                  {gr.linhas.map((l, i) => {
                    const n = MESES.filter((m) => porCelula.has(`${l.chave}|${m}`)).length;
                    const ultima = i === gr.linhas.length - 1;
                    const borda = ultima ? 'border-b border-linha' : 'border-b border-dashed border-linha/70';
                    return (
                      <tr key={l.chave} className="hover:bg-papel/40">
                        {i === 0 && (
                          <td rowSpan={gr.linhas.length} className="sticky left-0 z-10 border-b border-linha bg-white px-3 py-2 align-top">
                            <span className="block text-[13px] font-semibold leading-tight">{gr.nome}</span>
                            <span className="mt-0.5 block text-[11px] text-tinta-suave">{[gr.cargo, gr.vinculo].filter(Boolean).join(' · ')}</span>
                            {gr.linhas.length > 1 && (
                              <span className="mt-1 inline-block rounded-full bg-acento-claro px-2 py-0.5 text-[10px] font-semibold text-acento">{gr.linhas.length} unidades</span>
                            )}
                          </td>
                        )}
                        <td className={`${borda} px-3 py-2 text-[12px]`}>
                          {l.unidade}
                          {l.carga && <span className="ml-1.5 rounded bg-acento-claro px-1.5 py-0.5 text-[10px] font-semibold text-acento">{l.carga}</span>}
                        </td>
                        {MESES.map((m) => {
                          const ps = porCelula.get(`${l.chave}|${m}`);
                          const p = ps?.[0];
                          const ocupado = salvando === `${l.chave}|${m}`;
                          return (
                            <td key={m} className={`${borda} px-1 py-1.5 text-center`}>
                              {p ? (
                                <button type="button" onClick={() => onAbrir(p)}
                                  title={`Recebida em ${p.data_registro.split('-').reverse().join('/')}${p.atendimentos !== null ? ` · ${p.atendimentos} atendimentos` : ''} (clique para editar)`}
                                  className="flex h-11 w-full min-w-14 flex-col items-center justify-center rounded-md border border-[#9fd8b4] bg-[#e6f4ea] text-[#046645] hover:ring-2 hover:ring-[#046645]/25">
                                  <Check className="size-3.5" aria-hidden />
                                  <span className="text-[10px] font-semibold leading-tight">{p.data_registro.slice(8, 10)}/{p.data_registro.slice(5, 7)}</span>
                                  {p.atendimentos !== null && <span className="text-[9px] leading-tight opacity-80">{p.atendimentos} at.</span>}
                                  {ps.length > 1 && <span className="sr-only">e mais {ps.length - 1}</span>}
                                </button>
                              ) : (
                                <button type="button" onClick={() => registrar(gr, l, m)} disabled={!!salvando || categoria === 'Outros'}
                                  aria-label={`Registrar ${gr.nome}, ${l.unidade}, ${m}/${ano}`}
                                  className="flex h-11 w-full min-w-14 items-center justify-center rounded-md border border-dashed border-linha text-tinta-suave/60 hover:border-acento hover:bg-acento-claro/50 hover:text-acento disabled:opacity-50 print:border-0">
                                  {ocupado ? <span className="text-[10px]">…</span> : <Plus className="size-3.5 print:hidden" aria-hidden />}
                                </button>
                              )}
                            </td>
                          );
                        })}
                        <td className={`${borda} px-2 py-1.5 text-center`}>
                          <span title={n >= esperado ? 'Em dia' : `Esperado até agora: ${esperado}`} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${n >= esperado ? 'bg-[#e6f4ea] text-[#046645]' : 'bg-[#fde8e8] text-[#c94a4a]'}`}>{n}/12</span>
                        </td>
                        {i === 0 && (
                          <td rowSpan={gr.linhas.length} className="border-b border-linha px-1 align-middle print:hidden">
                            {doCadastroIds.has(gr.funcionario_id) && (
                              <MenuAcoes rotulo={`Mais ações de ${gr.nome}`} itens={[
                                gr.tirado
                                  ? { rotulo: 'Voltar para a produtividade', icone: Undo2, onClick: () => marcar(gr.funcionario_id, { sem_produtividade: false }) }
                                  : { rotulo: 'Tirar da produtividade', icone: UserMinus, perigo: true, onClick: () => marcar(gr.funcionario_id, { sem_produtividade: true }) },
                                { rotulo: 'Abrir cadastro', icone: IdCard, onClick: () => router.push(`/funcionarios/perfil?id=${gr.funcionario_id}`) },
                              ]} />
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </TabelaWrap>
        <Paginacao p={pag} rotulo="profissionais" />
      </div>
    </div>
  );
}
