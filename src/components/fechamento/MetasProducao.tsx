'use client';

import { useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { mensagemErro, somarDias } from '@/lib/formato';
import { BLOCOS, MESES, ORDEM_BLOCOS, colunasDo, metaVigente, rotuloColuna, type Meta } from '@/lib/producao';
import { Aviso, Botao, TabelaWrap } from '@/components/ui';
import type { Cadastros } from './dados';

type Edicao = { indiv: string; grupo: string; vd: string; texto: string };

/**
 * Metas por unidade × indicador, com vigência: mudar a meta a partir de um mês
 * não altera os meses anteriores (cada mês usa a meta que valia nele).
 */
export default function MetasProducao({ cad, ano, mes, onSalvo }: { cad: Cadastros; ano: number; mes: number; onSalvo: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [unidadeId, setUnidadeId] = useState<number>(() => [...cad.unidades].sort((a, b) => ORDEM_BLOCOS.indexOf(a.bloco_relatorio) - ORDEM_BLOCOS.indexOf(b.bloco_relatorio) || a.ordem_relatorio - b.ordem_relatorio)[0]?.id ?? 0);
  const [inicio, setInicio] = useState(`${ano}-${String(mes).padStart(2, '0')}`);
  const [edicao, setEdicao] = useState<Record<number, Edicao>>({});
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const unidade = cad.unidades.find((u) => u.id === unidadeId);
  const modelo = cad.modelos.find((m) => m.id === unidade?.modelo_id);
  const cols = modelo ? colunasDo(modelo) : [];
  const unidadesOrdem = [...cad.unidades].sort((a, b) =>
    ORDEM_BLOCOS.indexOf(a.bloco_relatorio) - ORDEM_BLOCOS.indexOf(b.bloco_relatorio) || a.ordem_relatorio - b.ordem_relatorio);
  const desde = `${inicio}-01`;
  const indicadores = cad.indicadores.filter((i) => unidade && i.modelo_id === unidade.modelo_id && !i.extra_sem_meta
    && (i.unidade_producao_id === null || i.unidade_producao_id === unidade.id)).sort((a, b) => a.ordem - b.ordem);

  const atual = (indId: number) => metaVigente(cad.metas, unidadeId, indId, desde);
  const valorDe = (m: Meta | null): Edicao => ({
    indiv: m?.meta_indiv?.toString().replace('.', ',') ?? '', grupo: m?.meta_grupo?.toString().replace('.', ',') ?? '',
    vd: m?.meta_vd?.toString().replace('.', ',') ?? '', texto: m?.meta_texto ?? '',
  });
  const mudou = (indId: number) => {
    const e = edicao[indId];
    if (!e) return false;
    const v = valorDe(atual(indId));
    return e.indiv !== v.indiv || e.grupo !== v.grupo || e.vd !== v.vd || e.texto !== v.texto;
  };
  const alterados = indicadores.filter((i) => mudou(i.id));
  const num = (t: string) => (t.trim() === '' ? null : Number(t.replace(',', '.')));

  async function salvar() {
    setSalvando(true);
    setErro(null);
    for (const i of alterados) {
      const e = edicao[i.id];
      const m = atual(i.id);
      const nova = { meta_indiv: num(e.indiv), meta_grupo: num(e.grupo), meta_vd: num(e.vd), meta_texto: e.texto.trim() || null };
      if ([nova.meta_indiv, nova.meta_grupo, nova.meta_vd].some((x) => x !== null && (!Number.isFinite(x) || x < 0))) {
        setSalvando(false);
        return setErro(`${i.nome}: meta inválida.`);
      }
      let r;
      if (m && m.vigencia_inicio === desde) {
        r = await supabase.from('producao_metas').update(nova).eq('id', m.id);
      } else {
        if (m) {
          const fecha = await supabase.from('producao_metas').update({ vigencia_fim: somarDias(desde, -1) }).eq('id', m.id);
          if (fecha.error) { r = fecha; break; }
        }
        const temAlgo = nova.meta_indiv !== null || nova.meta_grupo !== null || nova.meta_vd !== null || nova.meta_texto;
        r = temAlgo
          ? await supabase.from('producao_metas').insert({ ...nova, unidade_producao_id: unidadeId, indicador_id: i.id, vigencia_inicio: desde })
          : { error: null };
      }
      if (r.error) {
        setSalvando(false);
        return setErro(mensagemErro(r.error));
      }
    }
    setSalvando(false);
    setOk(`${alterados.length} meta${alterados.length === 1 ? '' : 's'} salva${alterados.length === 1 ? '' : 's'}, valendo a partir de ${MESES[Number(inicio.slice(5)) - 1].toLowerCase()} de ${inicio.slice(0, 4)}.`);
    setEdicao({});
    onSalvo();
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-slate-gray">Unidade</span>
          <select value={unidadeId} onChange={(e) => { setUnidadeId(Number(e.target.value)); setEdicao({}); setOk(null); }}
            className="rounded-md border border-linha bg-white px-3 py-2 text-sm">
            {ORDEM_BLOCOS.filter((b) => unidadesOrdem.some((u) => u.bloco_relatorio === b)).map((b) => (
              <optgroup key={b} label={BLOCOS[b] ?? b}>
                {unidadesOrdem.filter((u) => u.bloco_relatorio === b).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-slate-gray">Valendo a partir de</span>
          <input type="month" value={inicio} onChange={(e) => { setInicio(e.target.value); setEdicao({}); setOk(null); }}
            className="rounded-md border border-linha bg-white px-3 py-2 text-sm" />
        </label>
        <p className="pb-2 text-xs text-tinta-suave">Os meses anteriores continuam com a meta antiga. Meta em texto (ex.: “2 OU 4”) aparece no lugar das colunas sem número.</p>
      </div>
      {modelo && !modelo.tem_meta && (
        <p className="mt-3 rounded-lg border border-linha bg-white p-3 text-sm">{unidade?.nome} não tem meta: a ficha registra só o realizado de cada mês.</p>
      )}
      {erro && <div className="mt-3"><Aviso>{erro}</Aviso></div>}
      {ok && <div className="mt-3"><Aviso tom="info">{ok}</Aviso></div>}
      {modelo?.tem_meta && <>
      <div className="mt-3">
        <TabelaWrap>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-papel text-xs text-slate-gray">
                <th className="border border-linha px-3 py-2 text-left">Indicador</th>
                {cols.map((c) => <th key={c} className="border border-linha px-2 py-2">{cols.length === 1 ? 'Meta' : `Meta ${rotuloColuna(c, false)}`}</th>)}
                <th className="border border-linha px-2 py-2">Meta em texto (alternativa)</th>
                <th className="border border-linha px-2 py-2">Vale desde</th>
              </tr>
            </thead>
            <tbody>
              {indicadores.map((i) => {
                const m = atual(i.id);
                const e = edicao[i.id] ?? valorDe(m);
                const set = (k: keyof Edicao, v: string) => setEdicao((x) => ({ ...x, [i.id]: { ...e, [k]: v } }));
                return (
                  <tr key={i.id} className={mudou(i.id) ? 'bg-[#fffaf0]' : ''}>
                    <td className="border border-linha px-3 py-1.5">{i.nome}</td>
                    {cols.map((c) => (
                      <td key={c} className="border border-linha p-0">
                        <input value={e[c]} onChange={(ev) => set(c, ev.target.value.replace(/[^\d,]/g, ''))} aria-label={`Meta ${c} de ${i.nome}`} placeholder="—"
                          className="h-8 w-full bg-transparent text-center outline-none focus:bg-acento-claro" />
                      </td>
                    ))}
                    <td className="border border-linha p-0"><input value={e.texto} onChange={(ev) => set('texto', ev.target.value)} aria-label={`Meta em texto de ${i.nome}`} placeholder="" className="h-8 w-full bg-transparent px-2 outline-none focus:bg-acento-claro" /></td>
                    <td className="border border-linha px-2 text-center text-xs text-tinta-suave">{m ? `${m.vigencia_inicio.slice(5, 7)}/${m.vigencia_inicio.slice(0, 4)}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaWrap>
      </div>
      <div className="mt-3 flex gap-2">
        <Botao disabled={!alterados.length} carregando={salvando} onClick={salvar}>
          Salvar {alterados.length ? `${alterados.length} alteraç${alterados.length === 1 ? 'ão' : 'ões'}` : 'metas'}
        </Botao>
        {alterados.length > 0 && <Botao variante="discreto" onClick={() => setEdicao({})}>Desfazer</Botao>}
      </div>
      </>}
    </div>
  );
}

