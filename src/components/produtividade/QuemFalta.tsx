'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataBR, mensagemErro, nomeCompetencia, normalizar } from '@/lib/formato';
import { buscarTudo } from '@/lib/buscarTudo';
import { participa, type Produtividade } from '@/lib/produtividade';
import IncluirProfissional from './IncluirProfissional';
import { useRouter } from 'next/navigation';
import { IdCard, Undo2, UserMinus } from 'lucide-react';
import MenuAcoes from '@/components/MenuAcoes';
import { Aviso, TabelaWrap, campoCls, tdCls, thCls } from '@/components/ui';
import type { OpcaoProfissional } from './FormProdutividade';

type Func = Omit<OpcaoProfissional, 'lotacoes'> & {
  sem_produtividade: boolean;
  com_produtividade: boolean;
  lotacoes: (OpcaoProfissional['lotacoes'][number] & { unidade: { nome: string } | null })[];
};
type Entrega = { unidade_id: string; unidade: string; recebida: Produtividade | null };

/**
 * Quem falta entregar a produtividade do mês: cada profissional com as unidades onde está lotado,
 * marcando a que já chegou e a que falta (para cobrar). Clicar numa que falta já abre a entrada.
 */
export default function QuemFalta({ competencia, entradas, onRegistrar }: {
  competencia: string;
  entradas: Produtividade[];
  onRegistrar: (f: OpcaoProfissional, unidades: string[]) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [funcs, setFuncs] = useState<Func[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [soPendentes, setSoPendentes] = useState(true);
  const [busca, setBusca] = useState('');
  const [unidade, setUnidade] = useState('');

  // começa com os médicos (dá para trocar)
  const [verTirados, setVerTirados] = useState(false);
  const [, setTirando] = useState<string | null>(null);
  const router = useRouter();

  // "não tem produtividade": sai desta lista e da matriz (fica guardado no cadastro)
  async function marcar(id: string, dados: Partial<Pick<Func, 'sem_produtividade' | 'com_produtividade'>>) {
    setTirando(id);
    const { error } = await supabase.from('funcionarios').update(dados).eq('id', id);
    setTirando(null);
    if (error) return setErro(mensagemErro(error));
    setFuncs((fs) => fs?.map((x) => (x.id === id ? { ...x, ...dados } : x)) ?? fs);
  }
  const marcarSem = (f: Func, valor: boolean) => marcar(f.id, { sem_produtividade: valor });

  useEffect(() => {
    let vivo = true;
    buscarTudo((de, ate) => supabase.from('funcionarios')
      .select('id, nome, matricula, cargo, vinculo, vinculo_2, carga_horaria_semanal, sem_produtividade, com_produtividade, lotacoes(situacao, unidade_id, carga_horaria, unidade:unidades(nome))')
      .eq('situacao', 'Ativo').order('nome').order('id').range(de, ate))
      .then(({ data, error }) => {
        if (!vivo) return;
        setFuncs((data as unknown as Func[]) ?? []);
        setErro(error ? mensagemErro(error) : null);
      });
    return () => {
      vivo = false;
    };
  }, [supabase]);

  // todas as linhas (antes do filtro de unidade): base para os botões de unidade
  const todas = useMemo(() => {
    const t = normalizar(busca.trim());
    const porFunc = new Map<string, Produtividade[]>();
    for (const p of entradas) porFunc.set(p.funcionario_id, [...(porFunc.get(p.funcionario_id) ?? []), p]);
    return (funcs ?? [])
      .filter((f) => (verTirados ? f.sem_produtividade : participa(f)))
      .filter((f) => !t || normalizar(`${f.nome} ${f.matricula ?? ''}`).includes(t))
      .map((f) => {
        const recebidas = porFunc.get(f.id) ?? [];
        const lot = f.lotacoes.filter((x) => x.situacao === 'Ativa');
        const entregas: Entrega[] = lot.map((x) => ({
          unidade_id: x.unidade_id, unidade: x.unidade?.nome ?? 'Sem unidade',
          recebida: recebidas.find((p) => p.unidade_id === x.unidade_id) ?? null,
        }));
        // chegou de uma unidade onde ele não está lotado: mostra também
        for (const p of recebidas) {
          if (!entregas.some((e) => e.unidade_id === p.unidade_id)) {
            entregas.push({ unidade_id: p.unidade_id ?? '', unidade: p.unidade_nome ?? 'Sem unidade', recebida: p });
          }
        }
        return { f, entregas };
      });
  }, [funcs, entradas, busca, verTirados]);

  // unidades que ainda têm entrega faltando (para cobrar a unidade)
  const unidadesPendentes = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of todas) for (const e of x.entregas) if (!e.recebida) m.set(e.unidade, (m.get(e.unidade) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  }, [todas]);

  const linhas = useMemo(() => todas
    .map((x) => {
      // filtrando uma unidade, só o quadradinho dela aparece
      const entregas = unidade ? x.entregas.filter((e) => e.unidade === unidade) : x.entregas;
      return { ...x, entregas, faltam: entregas.filter((e) => !e.recebida) };
    })
    .filter((x) => x.entregas.length > 0 || (!soPendentes && !unidade))
    .filter((x) => !soPendentes || x.faltam.length > 0), [todas, unidade, soPendentes]);
  const tirados = (funcs ?? []).filter((f) => f.sem_produtividade).length;
  const fora = useMemo(() => (funcs ?? []).filter((f) => !participa(f)), [funcs]);

  const total = linhas.reduce((n, x) => n + x.entregas.length, 0);
  const faltando = linhas.reduce((n, x) => n + x.faltam.length, 0);

  return (
    <div className="mt-4">
      <p className="text-xs text-tinta-suave print:hidden">Na lista: todos os médicos (entram sozinhos) e quem foi incluído. Quem não entrega produtividade pode ser tirado.</p>
      <div className="mt-2 flex flex-wrap items-center gap-3 print:hidden">
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar profissional" aria-label="Buscar profissional"
          className={`${campoCls} min-w-56 flex-1`} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={soPendentes} onChange={(e) => setSoPendentes(e.target.checked)} className="size-4 accent-[var(--acento)]" />
          Só quem tem unidade faltando
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={verTirados} onChange={(e) => setVerTirados(e.target.checked)} className="size-4 accent-[var(--acento)]" />
          Ver quem foi tirado ({tirados})
        </label>
        <IncluirProfissional fora={fora} onIncluir={(id) => marcar(id, { com_produtividade: true, sem_produtividade: false })} />
      </div>
      {erro && <div className="mt-3"><Aviso>{erro}</Aviso></div>}
      {unidadesPendentes.length > 0 && (
        <div className="mt-3 print:hidden">
          <span className="mb-1.5 block text-xs font-semibold text-slate-gray">Unidades com entrega faltando (clique para ver quem falta em cada uma)</span>
          <div className="flex flex-wrap gap-1.5">
            {unidade && (
              <button type="button" onClick={() => setUnidade('')} className="rounded-full bg-acento px-3 py-1 text-xs font-semibold text-white">
                Todas as unidades
              </button>
            )}
            {unidadesPendentes.map(([u, n]) => (
              <button key={u} type="button" onClick={() => setUnidade(unidade === u ? '' : u)} aria-pressed={unidade === u}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${unidade === u ? 'border-[#c94a4a] bg-[#c94a4a] text-white' : 'border-[#e2a3a3] bg-[#fdf2f2] text-[#c94a4a] hover:border-[#c94a4a]'}`}>
                {u} · {n}
              </button>
            ))}
          </div>
        </div>
      )}
      {funcs && (
        <p className="mt-3 text-sm text-tinta-suave">
          {nomeCompetencia(competencia)}{unidade ? ` · ${unidade}` : ''}: {soPendentes
            ? `${linhas.length} profissiona${linhas.length === 1 ? 'l' : 'is'} com ${faltando} entrega${faltando === 1 ? '' : 's'} faltando.`
            : `${total - faltando} de ${total} entregas recebidas.`}
          {' '}Clique numa unidade em vermelho para registrar a entrada.
        </p>
      )}

      <div className="mt-3">
        <TabelaWrap>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className={thCls}>Profissional</th>
                <th className={thCls}>Unidades (verde: chegou · vermelho: falta, clique para registrar)</th>
                <th className={`${thCls} print:hidden`}><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {!funcs && <tr><td colSpan={3} className={`${tdCls} text-tinta-suave`}>Carregando…</td></tr>}
              {funcs && linhas.length === 0 && (
                <tr><td colSpan={3} className={`${tdCls} text-tinta-suave`}>
                  {soPendentes ? 'Ninguém com entrega faltando neste mês.' : 'Ninguém com esses filtros.'}
                </td></tr>
              )}
              {linhas.map(({ f, entregas, faltam }) => (
                <tr key={f.id} className="align-top hover:bg-papel/50">
                  <td className={tdCls}>
                    <span className="font-medium">{f.nome}</span>
                    <span className="block text-xs text-tinta-suave">{[f.cargo, f.vinculo].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className={tdCls}>
                    {entregas.length === 0 && <span className="text-xs text-tinta-suave">Sem lotação ativa</span>}
                    {/* um quadradinho por unidade, todos do mesmo tamanho (fica alinhado) */}
                    <div className="flex flex-wrap gap-2">
                      {entregas.map((e) => e.recebida ? (
                        <div key={e.unidade_id} title={`Recebida em ${dataBR(e.recebida.data_registro)}`}
                          className="flex h-16 w-40 flex-col justify-between rounded-md border border-[#9fd8b4] bg-[#e6f4ea] px-2.5 py-1.5 text-[#046645]">
                          <span className="line-clamp-2 text-[11px] font-semibold leading-tight">{e.unidade}</span>
                          <span className="flex items-center gap-1 text-[11px]">
                            <Check className="size-3.5" aria-hidden /> {dataBR(e.recebida.data_registro).slice(0, 5)}
                            {e.recebida.atendimentos !== null && <span className="opacity-80">· {e.recebida.atendimentos} at.</span>}
                          </span>
                        </div>
                      ) : (
                        <button key={e.unidade_id} type="button" onClick={() => onRegistrar(f, [e.unidade_id])}
                          title="Registrar a entrada desta unidade"
                          className="flex h-16 w-40 flex-col justify-between rounded-md border border-dashed border-[#e2a3a3] bg-[#fdf2f2] px-2.5 py-1.5 text-left text-[#c94a4a] hover:border-[#c94a4a] hover:bg-[#fde8e8]">
                          <span className="line-clamp-2 text-[11px] font-semibold leading-tight">{e.unidade}</span>
                          <span className="flex items-center gap-1 text-[11px] font-semibold">
                            <X className="size-3.5" aria-hidden /> Falta <Plus className="ml-auto size-3.5 print:hidden" aria-hidden />
                          </span>
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className={`${tdCls} whitespace-nowrap text-right print:hidden`}>
                    <div className="flex items-center justify-end gap-2">
                    {faltam.length > 1 && (
                      <button type="button" onClick={() => onRegistrar(f, faltam.map((x) => x.unidade_id))}
                        className="text-xs font-semibold text-acento hover:underline">
                        Registrar as {faltam.length} que faltam
                      </button>
                    )}
                    <MenuAcoes rotulo={`Mais ações de ${f.nome}`} itens={[
                      f.sem_produtividade
                        ? { rotulo: 'Voltar para a produtividade', icone: Undo2, onClick: () => marcarSem(f, false) }
                        : { rotulo: 'Tirar da produtividade', icone: UserMinus, perigo: true, onClick: () => marcarSem(f, true) },
                      { rotulo: 'Abrir cadastro', icone: IdCard, onClick: () => router.push(`/funcionarios/perfil?id=${f.id}`) },
                    ]} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaWrap>
      </div>
    </div>
  );
}
