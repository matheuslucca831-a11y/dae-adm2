'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fimDoMes, mensagemErro, nomeCompetencia } from '@/lib/formato';
import type { Produtividade } from '@/lib/produtividade';
import CampoBusca from '@/components/CampoBusca';
import { Aviso, TabelaWrap } from '@/components/ui';

type Dia = { produtividade_id: string; dia: number; atendidos: number; faltas: number };
type Tipo = 'a' | 'f';

/**
 * Contagem dia a dia, igual à planilha: para cada unidade do profissional no mês,
 * uma linha de atendidos e uma de faltas; embaixo o compilado e o total de agendados.
 * Cada número é salvo ao sair do campo.
 */
export default function Contagem({ competencia, entradas, funcionarioId, onEscolher, onMudou }: {
  competencia: string;
  entradas: Produtividade[];
  funcionarioId: string;
  onEscolher: (id: string) => void;
  /** Avisa a tela (ao sair) que os totais mudaram */
  onMudou: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [dias, setDias] = useState<Map<string, Dia>>(new Map());
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const mudou = useRef(false);

  // ao sair da contagem, a tela recarrega os totais
  useEffect(() => () => {
    if (mudou.current) onMudou();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nDias = Number(fimDoMes(competencia).slice(8, 10));
  const [ano, mes] = competencia.split('-').map(Number);
  const fimDeSemana = (d: number) => [0, 6].includes(new Date(ano, mes - 1, d).getDay());
  const listaDias = Array.from({ length: nDias }, (_, i) => i + 1);

  // profissionais com entrada no mês
  const profissionais = useMemo(() => {
    const m = new Map<string, { id: string; nome: string; n: number; contados: number }>();
    for (const p of entradas) {
      const x = m.get(p.funcionario_id) ?? { id: p.funcionario_id, nome: p.funcionario_nome, n: 0, contados: 0 };
      x.n++;
      if (p.atendimentos !== null) x.contados++;
      m.set(p.funcionario_id, x);
    }
    return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [entradas]);

  const doProfissional = useMemo(() => entradas.filter((p) => p.funcionario_id === funcionarioId)
    .sort((a, b) => (a.unidade_nome ?? '').localeCompare(b.unidade_nome ?? '', 'pt-BR')), [entradas, funcionarioId]);
  const ids = doProfissional.map((p) => p.id).join(',');

  useEffect(() => {
    if (!ids) {
      setDias(new Map());
      return;
    }
    let vivo = true;
    setCarregando(true);
    supabase.from('produtividade_dias').select('produtividade_id, dia, atendidos, faltas').in('produtividade_id', ids.split(','))
      .then(({ data, error }) => {
        if (!vivo) return;
        setCarregando(false);
        if (error) return setErro(mensagemErro(error));
        setDias(new Map(((data as Dia[]) ?? []).map((d) => [`${d.produtividade_id}|${d.dia}`, d])));
      });
    return () => {
      vivo = false;
    };
  }, [supabase, ids]);

  const valor = (pid: string, dia: number, t: Tipo) => {
    const d = dias.get(`${pid}|${dia}`);
    return d ? (t === 'a' ? d.atendidos : d.faltas) : 0;
  };

  async function salvar(pid: string, dia: number, t: Tipo, texto: string) {
    const n = texto.trim() === '' ? 0 : Number(texto);
    if (!Number.isInteger(n) || n < 0) return;
    const atual = dias.get(`${pid}|${dia}`) ?? { produtividade_id: pid, dia, atendidos: 0, faltas: 0 };
    if ((t === 'a' ? atual.atendidos : atual.faltas) === n) return;
    const novo: Dia = { ...atual, [t === 'a' ? 'atendidos' : 'faltas']: n };
    const chave = `${pid}|${dia}`;
    setSalvando(`${chave}|${t}`);
    const { error } = novo.atendidos === 0 && novo.faltas === 0
      ? await supabase.from('produtividade_dias').delete().eq('produtividade_id', pid).eq('dia', dia)
      : await supabase.from('produtividade_dias').upsert(novo, { onConflict: 'produtividade_id,dia' });
    setSalvando(null);
    if (error) return setErro(mensagemErro(error));
    setErro(null);
    mudou.current = true;
    setDias((m) => {
      const c = new Map(m);
      if (novo.atendidos === 0 && novo.faltas === 0) c.delete(chave);
      else c.set(chave, novo);
      return c;
    });
  }

  const soma = (pid: string | null, t: Tipo, dia?: number) => {
    const ps = pid ? [pid] : doProfissional.map((p) => p.id);
    const ds = dia ? [dia] : listaDias;
    return ps.reduce((n, id) => n + ds.reduce((k, d) => k + valor(id, d, t), 0), 0);
  };

  const escolhido = profissionais.find((p) => p.id === funcionarioId);
  const celula = 'border border-linha px-0 py-0 text-center';
  const rotuloCls = 'border border-linha bg-papel px-2 py-1 text-left text-[11px] font-semibold whitespace-nowrap';

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <div className="w-full max-w-md">
          <CampoBusca valor={funcionarioId} ariaLabel="Profissional da contagem" placeholder="Escolha o profissional (só quem tem entrada no mês)"
            opcoes={profissionais.map((p) => ({ valor: p.id, rotulo: p.nome, detalhe: `${p.n} unidade${p.n === 1 ? '' : 's'} · ${p.contados ? `${p.contados} com contagem` : 'sem contagem'}` }))}
            onEscolher={onEscolher} />
        </div>
        {profissionais.length === 0 && <span className="text-sm text-tinta-suave">Nenhuma entrada em {nomeCompetencia(competencia)} ainda.</span>}
      </div>
      {erro && <div className="mt-3"><Aviso>{erro}</Aviso></div>}

      {escolhido && (
        <>
          <h2 className="mt-4 text-lg font-bold">{escolhido.nome} <span className="text-sm font-normal text-tinta-suave">· {nomeCompetencia(competencia)}</span></h2>
          <p className="text-xs text-tinta-suave print:hidden">Digite os números de cada dia; salva ao sair do campo (Tab passa para o próximo). Os totais vão sozinhos para a produtividade.</p>
          <div className="mt-2">
            <TabelaWrap>
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="bg-papel">
                    <th colSpan={2} className="border border-linha px-2 py-1.5 text-left text-xs">Unidade</th>
                    {listaDias.map((d) => (
                      <th key={d} className={`min-w-8 border border-linha px-0 py-1.5 text-center text-[11px] ${fimDeSemana(d) ? 'bg-black/[0.06] text-tinta-suave' : ''}`}>{d}</th>
                    ))}
                    <th className="border border-linha px-2 py-1.5 text-center text-xs">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {carregando && <tr><td colSpan={nDias + 3} className="px-3 py-3 text-tinta-suave">Carregando…</td></tr>}
                  {!carregando && doProfissional.map((p) => (
                    <Fragment key={p.id}>
                      {(['a', 'f'] as Tipo[]).map((t, i) => (
                        <tr key={t}>
                          {i === 0 && <td rowSpan={2} className={`${rotuloCls} bg-white`}>{p.unidade_nome ?? 'Sem unidade'}</td>}
                          <td className={`${rotuloCls} ${t === 'f' ? 'text-[#c94a4a]' : 'text-[#046645]'}`}>{t === 'a' ? 'Atendido' : 'Falta'}</td>
                          {listaDias.map((d) => {
                            const v = valor(p.id, d, t);
                            return (
                              <td key={d} className={`${celula} ${fimDeSemana(d) ? 'bg-black/[0.03]' : ''}`}>
                                <input key={`${p.id}-${d}-${t}-${v}`} defaultValue={v || ''} inputMode="numeric"
                                  aria-label={`${t === 'a' ? 'Atendidos' : 'Faltas'} em ${p.unidade_nome ?? ''}, dia ${d}`}
                                  disabled={salvando === `${p.id}|${d}|${t}`}
                                  onChange={(e) => { e.target.value = e.target.value.replace(/\D/g, ''); }}
                                  onBlur={(e) => salvar(p.id, d, t, e.target.value)}
                                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                                  className="h-7 w-full min-w-8 bg-transparent text-center font-semibold outline-none focus:bg-acento-claro" />
                              </td>
                            );
                          })}
                          <td className={`${celula} px-2 font-bold`}>{soma(p.id, t)}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
                {!carregando && doProfissional.length > 0 && (
                  <tfoot className="font-bold">
                    {(['a', 'f'] as Tipo[]).map((t, i) => (
                      <tr key={t} className="bg-[#eef3fb]">
                        {i === 0 && <td rowSpan={2} className={`${rotuloCls} bg-[#eef3fb]`}>Compilado</td>}
                        <td className={`${rotuloCls} bg-[#eef3fb]`}>{t === 'a' ? 'Atendido' : 'Falta'}</td>
                        {listaDias.map((d) => <td key={d} className={`${celula} h-7`}>{soma(null, t, d)}</td>)}
                        <td className={`${celula} px-2`}>{soma(null, t)}</td>
                      </tr>
                    ))}
                    <tr className="bg-[#1e3a5f] text-white">
                      <td colSpan={2} className="border border-linha px-2 py-1 text-left text-[11px]">Total agendados</td>
                      {listaDias.map((d) => <td key={d} className={`${celula} h-7`}>{soma(null, 'a', d) + soma(null, 'f', d)}</td>)}
                      <td className={`${celula} px-2`}>{soma(null, 'a') + soma(null, 'f')}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </TabelaWrap>
          </div>
        </>
      )}
      {!escolhido && profissionais.length > 0 && (
        <p className="mt-4 text-sm text-tinta-suave">Escolha um profissional para fazer a contagem. Também dá para abrir pela matriz: clique num mês preenchido e em “Contagem dia a dia”.</p>
      )}
    </div>
  );
}
