'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { competenciaAtual, fimDoMes, mensagemErro, nomeCompetencia, normalizar, somarDias } from '@/lib/formato';
import { buscarTudo } from '@/lib/buscarTudo';
import type { Categoria } from '@/lib/lancamentos';
import { useCargos } from '@/components/CampoCargo';
import CampoBusca, { Selecao } from '@/components/CampoBusca';
import { Aviso, SeletorMes, campoCls } from '@/components/ui';
import { FolhaRelatorio } from './FolhaRelatorio';

type Linha = {
  id: string; categoria: Categoria; tipo: string; funcionario_id: string; funcionario_nome: string;
  unidade_id: string | null; unidade_nome: string | null; data_inicio: string; data_retorno: string | null;
  qtd_dias: number | null; diretora: string; funcionario: { cargo: string | null } | null;
};

/** Código que aparece no quadradinho do dia */
type Codigo = 'FÉR' | 'LIC' | 'FO' | 'AFA';
function codigoDe(l: Pick<Linha, 'categoria' | 'tipo'>): Codigo {
  if (l.categoria === 'ferias_lp') return l.tipo === 'Licença-Prêmio' ? 'LIC' : 'FÉR';
  if (l.categoria === 'folgas_abonos') return 'FO';
  return 'AFA'; // atestado, declaração e demais ausências do ponto
}
// quando duas ausências caem no mesmo dia, mostra a mais "forte"
const PESO: Record<Codigo, number> = { AFA: 4, LIC: 3, 'FÉR': 2, FO: 1 };
const COR: Record<Codigo, string> = {
  FO: 'bg-[#fde9d9] text-[#b45309]',
  'FÉR': 'bg-[#dbe8f7] text-[#1e3a5f]',
  LIC: 'bg-[#e6e0f3] text-[#5b3f8c]',
  AFA: 'bg-[#f8d7da] text-[#b42318]',
};
const LEGENDA: [Codigo, string][] = [['FO', 'Folga / abono'], ['FÉR', 'Férias'], ['LIC', 'Licença-Prêmio'], ['AFA', 'Atestado / afastamento']];

/** Último dia ausente: o retorno é o dia em que volta; sem retorno, usa a quantidade de dias */
function ultimoDia(l: Linha) {
  if (l.data_retorno && l.data_retorno > l.data_inicio) return somarDias(l.data_retorno, -1);
  if (l.qtd_dias && l.qtd_dias > 1) return somarDias(l.data_inicio, l.qtd_dias - 1);
  return l.data_inicio;
}

type Pessoa = { chave: string; nome: string; cargo: string; unidade: string; dias: Map<number, Codigo> };
type Func = { id: string; nome: string; cargo: string | null; lotacoes: { situacao: string; unidade_id: string; unidade: { nome: string } | null }[] };

/**
 * Painel mensal de férias e folgas: uma linha por profissional, um quadradinho por dia.
 * Filtra por um ou mais cargos (ex.: auxiliar e técnico de enfermagem juntos).
 */
export default function RelPainelAusencias({ unidades }: { unidades: { id: string; nome: string }[] }) {
  const supabase = useMemo(() => createClient(), []);
  const todosCargos = useCargos();
  const [competencia, setCompetencia] = useState(competenciaAtual());
  const [cargos, setCargos] = useState<string[]>([]);
  const [fUnidade, setFUnidade] = useState('');
  const [soAssinados, setSoAssinados] = useState(false);
  // para remanejamento: mostra também quem do cargo não tem nenhuma ausência no mês
  const [comTodos, setComTodos] = useState(false);
  const [funcs, setFuncs] = useState<Func[] | null>(null);
  const [lista, setLista] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const inicio = competencia;
  const fim = fimDoMes(competencia);
  const nDias = Number(fim.slice(8, 10));
  const [ano, mes] = competencia.split('-').map(Number);
  const fimDeSemana = (d: number) => [0, 6].includes(new Date(ano, mes - 1, d).getDay());

  useEffect(() => {
    let vivo = true;
    setLista(null);
    buscarTudo((de, ate) => {
      let q = supabase.from('lancamentos')
        .select('id, categoria, tipo, funcionario_id, funcionario_nome, unidade_id, unidade_nome, data_inicio, data_retorno, qtd_dias, diretora, funcionario:funcionarios(cargo)')
        .in('categoria', ['ferias_lp', 'folgas_abonos', 'ponto_ausencias'])
        .neq('diretora', 'Não autorizado')
        .neq('tipo', 'Ocorrência de ponto') // ocorrência é falta de registro, não ausência
        .not('data_inicio', 'is', null)
        .lte('data_inicio', fim)
        // ainda ausente no começo do mês (pelo retorno), ou sem retorno e começando até 60 dias antes
        .or(`data_retorno.gt.${inicio},and(data_retorno.is.null,data_inicio.gte.${somarDias(inicio, -60)})`);
      if (fUnidade) q = q.eq('unidade_id', fUnidade);
      if (soAssinados) q = q.in('diretora', ['Autorizado', 'Dispensado']);
      return q.order('data_inicio').order('id').range(de, ate);
    }).then(({ data, error }) => {
      if (!vivo) return;
      setLista((data as unknown as Linha[]) ?? []);
      setErro(error ? mensagemErro(error) : null);
    });
    return () => {
      vivo = false;
    };
  }, [supabase, inicio, fim, fUnidade, soAssinados]);

  useEffect(() => {
    if (!comTodos) return;
    let vivo = true;
    buscarTudo((de, ate) => {
      // todos os ativos (o filtro de cargo é feito na tela, sem diferença de acento/maiúscula)
      return supabase.from('funcionarios').select('id, nome, cargo, lotacoes(situacao, unidade_id, unidade:unidades(nome))')
        .eq('situacao', 'Ativo').order('nome').order('id').range(de, ate);
    }).then(({ data, error }) => {
      if (!vivo) return;
      setFuncs((data as unknown as Func[]) ?? []);
      if (error) setErro(mensagemErro(error));
    });
    return () => {
      vivo = false;
    };
  }, [supabase, comTodos]);

  const painel = useMemo(() => {
    const escolhidos = new Set(cargos.map((c) => normalizar(c)));
    const pessoas = new Map<string, Pessoa>();
    const pedidos = { FO: new Set<string>(), 'FÉR': new Set<string>(), LIC: new Set<string>(), AFA: new Set<string>() };
    for (const l of lista ?? []) {
      const cargo = l.funcionario?.cargo?.trim().toUpperCase() || 'SEM CARGO';
      if (escolhidos.size && !escolhidos.has(normalizar(cargo))) continue;
      const ult = ultimoDia(l);
      if (ult < inicio || l.data_inicio > fim) continue;
      const cod = codigoDe(l);
      pedidos[cod].add(l.id);
      const unidade = l.unidade_nome ?? 'Sem unidade';
      const chave = `${l.funcionario_id}|${unidade}`;
      if (!pessoas.has(chave)) pessoas.set(chave, { chave, nome: l.funcionario_nome, cargo, unidade, dias: new Map() });
      const p = pessoas.get(chave)!;
      const d1 = l.data_inicio < inicio ? 1 : Number(l.data_inicio.slice(8, 10));
      const d2 = ult > fim ? nDias : Number(ult.slice(8, 10));
      for (let d = d1; d <= d2; d++) {
        const ja = p.dias.get(d);
        if (!ja || PESO[cod] > PESO[ja]) p.dias.set(d, cod);
      }
    }
    // quem não tem ausência no mês entra com a linha vazia, uma por unidade onde está lotado
    if (comTodos) {
      const comAusencia = new Set([...pessoas.values()].map((p) => p.chave.split('|')[0]));
      for (const f of funcs ?? []) {
        if (comAusencia.has(f.id)) continue;
        const cargo = f.cargo?.trim().toUpperCase() || 'SEM CARGO';
        if (escolhidos.size && !escolhidos.has(normalizar(cargo))) continue;
        const lot = f.lotacoes.filter((x) => x.situacao === 'Ativa' && (!fUnidade || x.unidade_id === fUnidade));
        if (fUnidade && lot.length === 0) continue;
        const nomes = lot.length ? lot.map((x) => x.unidade?.nome ?? 'Sem unidade') : ['Sem lotação'];
        for (const unidade of new Set(nomes)) {
          const chave = `${f.id}|${unidade}`;
          pessoas.set(chave, { chave, nome: f.nome, cargo, unidade, dias: new Map() });
        }
      }
    }
    const linhas = [...pessoas.values()].sort((a, b) =>
      a.cargo.localeCompare(b.cargo, 'pt-BR') || a.unidade.localeCompare(b.unidade, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));

    // totais por dia e unidades com 2+ pessoas fora no mesmo dia
    const folgasDia = Array<number>(nDias + 1).fill(0);
    const totalDia = Array<number>(nDias + 1).fill(0);
    const porUnidadeDia = new Map<string, number>();
    for (const p of linhas) {
      for (const [d, c] of p.dias) {
        totalDia[d]++;
        if (c === 'FO') folgasDia[d]++;
        const k = `${p.unidade}|${d}`;
        porUnidadeDia.set(k, (porUnidadeDia.get(k) ?? 0) + 1);
      }
    }
    const conflito = (unidade: string, d: number) => (porUnidadeDia.get(`${unidade}|${d}`) ?? 0) > 1;
    const conflitos = [...porUnidadeDia.values()].filter((n) => n > 1).length;
    const diasDuasFolgas = folgasDia.filter((n) => n >= 2).length;
    const semAusencia = linhas.filter((p) => p.dias.size === 0).length;
    return { linhas, folgasDia, totalDia, conflito, conflitos, diasDuasFolgas, pedidos, semAusencia };
  }, [lista, cargos, inicio, fim, nDias, comTodos, funcs, fUnidade]);

  const filtros = [
    nomeCompetencia(competencia),
    cargos.length ? `cargos: ${cargos.join(', ')}` : 'todos os cargos',
    fUnidade ? unidades.find((u) => u.id === fUnidade)?.nome : 'todas as unidades',
    soAssinados ? 'só pedidos assinados' : 'inclui pedidos aguardando assinatura',
  ].join(' · ');

  const dias = Array.from({ length: nDias }, (_, i) => i + 1);
  const cartao = (rotulo: string, valor: number, cor: string) => (
    <div className="min-w-32 overflow-hidden rounded-md border border-black/20 text-center">
      <div className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white ${cor}`}>{rotulo}</div>
      <div className="py-1 text-lg font-bold">{valor}</div>
    </div>
  );

  return (
    <>
      {/* o painel é largo: imprime deitado */}
      <style>{'@media print { @page { size: A4 landscape; margin: 8mm; } .painel-cores { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }'}</style>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <SeletorMes valor={competencia} onChange={setCompetencia} />
        <Selecao value={fUnidade} onChange={(e) => setFUnidade(e.target.value)} aria-label="Unidade" className={campoCls}>
          <option value="">Todas as unidades</option>
          {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </Selecao>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={soAssinados} onChange={(e) => setSoAssinados(e.target.checked)} className="size-4 accent-[var(--acento)]" />
          Só assinados
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={comTodos} onChange={(e) => { setFuncs(null); setComTodos(e.target.checked); }} className="size-4 accent-[var(--acento)]" />
          Mostrar também quem não tem ausência (para remanejamento)
        </label>
      </div>

      <div className="mt-3 rounded-lg border border-linha bg-white p-3 print:hidden">
        <span className="mb-1.5 block text-xs font-semibold text-slate-gray">Cargos (pode escolher mais de um; sem nenhum, mostra todos)</span>
        <div className="flex flex-wrap items-center gap-2">
          {cargos.map((c) => (
            <span key={c} className="inline-flex items-center gap-1 rounded-full bg-acento-claro py-1 pl-3 pr-1 text-sm font-medium text-acento-escuro">
              {c}
              <button type="button" aria-label={`Tirar ${c}`} onClick={() => setCargos((cs) => cs.filter((x) => x !== c))}
                className="rounded-full p-0.5 hover:bg-white/70">
                <X className="size-3.5" />
              </button>
            </span>
          ))}
          <div className="min-w-64 flex-1">
            <CampoBusca valor="" ariaLabel="Acrescentar cargo" placeholder={cargos.length ? 'Acrescentar outro cargo' : 'Digite o cargo (ex.: técnico de enfermagem)'}
              opcoes={todosCargos.filter((c) => !cargos.includes(c)).map((c) => ({ valor: c, rotulo: c }))}
              onEscolher={(v) => v && setCargos((cs) => [...cs, v])} />
          </div>
          {cargos.length > 0 && (
            <button type="button" onClick={() => setCargos([])} className="text-sm text-tinta-suave underline hover:text-tinta">Limpar cargos</button>
          )}
        </div>
      </div>
      {erro && <div className="mt-3"><Aviso>{erro}</Aviso></div>}

      <FolhaRelatorio titulo={`Painel mensal de férias e folgas – ${nomeCompetencia(competencia)}`} filtros={`${filtros}. ${comTodos ? 'Mostra todos os ativos dos cargos escolhidos, com e sem ausência.' : 'Mostra só quem tem ausência no mês.'}`} carregando={!lista || (comTodos && !funcs)}>
        <div className="painel-cores flex flex-wrap items-stretch gap-3">
          {cartao('Folgas no mês', painel.pedidos.FO.size, 'bg-[#e07b24]')}
          {cartao('Férias no mês', painel.pedidos['FÉR'].size, 'bg-[#3d6fb6]')}
          {cartao('Dias com 2+ folgas', painel.diasDuasFolgas, 'bg-[#b42318]')}
          {cartao('Conflitos na unidade', painel.conflitos, 'bg-[#7a5ba6]')}
          {comTodos && cartao('Sem ausência no mês', painel.semAusencia, 'bg-[#2f7d4f]')}
          <div className="flex-1 rounded-md border border-black/20 px-3 py-1.5 text-[11px] leading-snug">
            <span className="font-semibold">Legenda: </span>
            {LEGENDA.map(([c, t]) => <span key={c} className="mr-3 whitespace-nowrap"><b>{c}</b> = {t}</span>)}
            <span className="block text-black/60">
              Contorno vermelho: duas ou mais pessoas da mesma unidade fora no mesmo dia. Nos totais, vermelho = 3 ou mais ausências no dia; laranja = 2 ou mais folgas.
            </span>
          </div>
        </div>

        {painel.linhas.length === 0 ? (
          <p className="mt-4 text-sm">Ninguém {cargos.length ? 'desses cargos ' : ''}com férias, folga ou afastamento em {nomeCompetencia(competencia)}.</p>
        ) : (
          <div className="painel-cores mt-4 overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse text-[10.5px] print:text-[7.5px]">
              <thead>
                <tr className="bg-[#1e3a5f] text-white">
                  <th className="sticky left-0 z-10 min-w-40 border border-white/30 bg-[#1e3a5f] px-2 py-1.5 text-left print:static print:min-w-0 print:px-1">Profissional</th>
                  <th className="min-w-32 border border-white/30 px-2 py-1.5 text-left print:min-w-0 print:px-1">Unidade</th>
                  {dias.map((d) => (
                    <th key={d} className={`w-7 min-w-7 border border-white/30 px-0 py-1.5 text-center print:w-auto print:min-w-0 ${fimDeSemana(d) ? 'bg-[#7f8c99]' : ''}`}>
                      {String(d).padStart(2, '0')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {painel.linhas.map((p, i) => {
                  const novoCargo = cargos.length !== 1 && (i === 0 || painel.linhas[i - 1].cargo !== p.cargo);
                  return (
                    <Fragment key={p.chave}>
                      {novoCargo && (
                        <tr>
                          <td colSpan={nDias + 2} className="border border-black/20 bg-black/5 px-2 py-1 text-[10px] font-bold uppercase tracking-wide">{p.cargo}</td>
                        </tr>
                      )}
                      <tr className="break-inside-avoid">
                        <td className="sticky left-0 z-10 border border-black/20 bg-white px-2 py-1 font-medium print:static print:px-1">{p.nome}</td>
                        <td className="border border-black/20 px-2 py-1 print:px-1">{p.unidade}</td>
                        {dias.map((d) => {
                          const c = p.dias.get(d);
                          const choque = c && painel.conflito(p.unidade, d);
                          return (
                            <td key={d} title={choque ? 'Mais de uma pessoa da unidade fora neste dia' : undefined}
                              className={`border border-black/20 p-0 text-center font-bold ${c ? COR[c] : fimDeSemana(d) ? 'bg-black/[0.03]' : ''} ${choque ? 'outline outline-2 -outline-offset-2 outline-[#b42318]' : ''}`}>
                              {c ?? ''}
                            </td>
                          );
                        })}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <td colSpan={2} className="border border-black/20 bg-[#1e3a5f] px-2 py-1 text-white">Folgas no dia</td>
                  {dias.map((d) => (
                    <td key={d} className={`border border-black/20 text-center ${painel.folgasDia[d] >= 2 ? 'bg-[#fde9d9] text-[#b45309]' : ''}`}>{painel.folgasDia[d]}</td>
                  ))}
                </tr>
                {comTodos && (
                  <tr className="font-bold">
                    <td colSpan={2} className="border border-black/20 bg-[#2f7d4f] px-2 py-1 text-white">Disponíveis no dia</td>
                    {dias.map((d) => (
                      <td key={d} className="border border-black/20 bg-[#e6f4ea] text-center text-[#046645]">{painel.linhas.length - painel.totalDia[d]}</td>
                    ))}
                  </tr>
                )}
                <tr className="font-bold">
                  <td colSpan={2} className="border border-black/20 bg-[#1e3a5f] px-2 py-1 text-white">Total de ausências</td>
                  {dias.map((d) => (
                    <td key={d} className={`border border-black/20 text-center ${painel.totalDia[d] >= 3 ? 'bg-[#f8d7da] text-[#b42318]' : ''}`}>{painel.totalDia[d]}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </FolhaRelatorio>
    </>
  );
}
