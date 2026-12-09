'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataBR, mensagemErro, nomeCompetencia, normalizar } from '@/lib/formato';
import { buscarTudo } from '@/lib/buscarTudo';
import type { Produtividade } from '@/lib/produtividade';
import SeletorCargos from '@/components/SeletorCargos';
import { useCargos } from '@/components/CampoCargo';
import { Aviso, TabelaWrap, campoCls, tdCls, thCls } from '@/components/ui';
import type { OpcaoProfissional } from './FormProdutividade';

type Func = Omit<OpcaoProfissional, 'lotacoes'> & {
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
  const todosCargos = useCargos();
  const [cargos, setCargos] = useState<string[] | null>(null);
  const [funcs, setFuncs] = useState<Func[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [soPendentes, setSoPendentes] = useState(true);
  const [busca, setBusca] = useState('');

  // começa com os médicos (dá para trocar)
  const escolhidos = cargos ?? todosCargos.filter((c) => c.toUpperCase().startsWith('MÉDIC'));

  useEffect(() => {
    let vivo = true;
    buscarTudo((de, ate) => supabase.from('funcionarios')
      .select('id, nome, matricula, cargo, vinculo, vinculo_2, carga_horaria_semanal, lotacoes(situacao, unidade_id, carga_horaria, unidade:unidades(nome))')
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

  const linhas = useMemo(() => {
    const cs = new Set(escolhidos.map((c) => normalizar(c)));
    const t = normalizar(busca.trim());
    const porFunc = new Map<string, Produtividade[]>();
    for (const p of entradas) porFunc.set(p.funcionario_id, [...(porFunc.get(p.funcionario_id) ?? []), p]);
    return (funcs ?? [])
      .filter((f) => !cs.size || cs.has(normalizar(f.cargo)))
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
        const faltam = entregas.filter((e) => !e.recebida);
        return { f, entregas, faltam };
      })
      .filter((x) => x.entregas.length > 0 || !soPendentes)
      .filter((x) => !soPendentes || x.faltam.length > 0);
  }, [funcs, entradas, escolhidos, busca, soPendentes]);

  const total = linhas.reduce((n, x) => n + x.entregas.length, 0);
  const faltando = linhas.reduce((n, x) => n + x.faltam.length, 0);

  return (
    <div className="mt-4">
      <SeletorCargos valor={escolhidos} onChange={setCargos} rotulo="Cargos que entregam produtividade (começa com os médicos)"
        atalhos={[{ rotulo: 'Médicos', prefixo: 'MÉDIC' }]} />
      <div className="mt-3 flex flex-wrap items-center gap-3 print:hidden">
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar profissional" aria-label="Buscar profissional"
          className={`${campoCls} min-w-56 flex-1`} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={soPendentes} onChange={(e) => setSoPendentes(e.target.checked)} className="size-4 accent-[var(--acento)]" />
          Só quem tem unidade faltando
        </label>
      </div>
      {erro && <div className="mt-3"><Aviso>{erro}</Aviso></div>}
      {funcs && (
        <p className="mt-3 text-sm text-tinta-suave">
          {nomeCompetencia(competencia)}: {soPendentes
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
                    {faltam.length > 1 && (
                      <button type="button" onClick={() => onRegistrar(f, faltam.map((x) => x.unidade_id))}
                        className="text-xs font-semibold text-acento hover:underline">
                        Registrar as {faltam.length} que faltam
                      </button>
                    )}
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
