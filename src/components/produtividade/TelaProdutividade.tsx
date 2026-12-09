'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus, Printer } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { competenciaAtual, mensagemErro, nomeCompetencia } from '@/lib/formato';
import { CAMPOS_PRODUTIVIDADE, type Produtividade } from '@/lib/produtividade';
import { Aviso, Botao, SeletorMes } from '@/components/ui';
import FormProdutividade, { type OpcaoProfissional } from './FormProdutividade';
import QuemFalta from './QuemFalta';
import MatrizAnual from './MatrizAnual';
import Contagem from './Contagem';

type Aba = 'matriz' | 'faltam' | 'contagem';

export default function TelaProdutividade() {
  const supabase = useMemo(() => createClient(), []);
  const [competencia, setCompetencia] = useState(competenciaAtual());
  const [lista, setLista] = useState<Produtividade[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [form, setForm] = useState<{ aberto: boolean; item: Produtividade | null; pre?: OpcaoProfissional; unidades?: string[] }>({ aberto: false, item: null });
  const [aba, setAba] = useState<Aba>('matriz');
  // profissional aberto na contagem
  const [contagemDe, setContagemDe] = useState<string>('');

  // entradas do mês (para "Quem falta" e a contagem)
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

  function abrirContagem(funcionarioId: string, comp: string) {
    setCompetencia(comp.slice(0, 8) + '01');
    setContagemDe(funcionarioId);
    setForm({ aberto: false, item: null });
    setAba('contagem');
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Produtividade</h1>
      <p className="mt-1 text-tinta-suave print:hidden">
        Registre a entrada quando a produtividade chegar e depois faça a contagem dos atendimentos. Quem atende em mais de uma unidade tem uma entrada para cada unidade.
      </p>
      <div role="tablist" aria-label="Produtividade" className="mt-4 inline-flex rounded-md border border-linha bg-white p-1 print:hidden">
        {([['matriz', 'Matriz do ano'], ['faltam', 'Quem falta'], ['contagem', 'Contagem']] as const).map(([v, r]) => (
          <button key={v} role="tab" type="button" aria-selected={aba === v} onClick={() => setAba(v)}
            className={`rounded px-3 py-1.5 text-sm font-semibold ${aba === v ? 'bg-acento text-white' : 'text-tinta-suave hover:text-tinta'}`}>
            {r}
          </button>
        ))}
      </div>
      {aba !== 'matriz' && <p className="mt-1 hidden text-sm print:block">Competência: {nomeCompetencia(competencia)}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
        {aba !== 'matriz' && <SeletorMes valor={competencia} onChange={setCompetencia} />}
        <Botao onClick={() => setForm({ aberto: true, item: null })}>
          <Plus className="size-4" aria-hidden /> Registrar produtividade
        </Botao>
        <Botao variante="secundario" onClick={() => window.print()}>
          <Printer className="size-4" aria-hidden /> Imprimir
        </Botao>
      </div>
      {erro && <div className="mt-4"><Aviso>{erro}</Aviso></div>}

      {aba === 'matriz' && <MatrizAnual versao={versao} onAbrir={(p) => setForm({ aberto: true, item: p })} />}
      {aba === 'faltam' && lista && (
        <QuemFalta competencia={competencia} entradas={lista}
          onRegistrar={(f, unidades) => setForm({ aberto: true, item: null, pre: f, unidades })} />
      )}
      {aba === 'contagem' && lista && (
        <Contagem competencia={competencia} entradas={lista} funcionarioId={contagemDe} onEscolher={setContagemDe}
          onMudou={() => setVersao((v) => v + 1)} />
      )}

      {form.aberto && (
        <FormProdutividade
          competencia={competencia}
          item={form.item}
          preFuncionario={form.pre}
          preUnidades={form.unidades}
          onContagem={abrirContagem}
          onFechar={() => setForm({ aberto: false, item: null })}
          onSalvo={() => { setForm({ aberto: false, item: null }); setVersao((v) => v + 1); }}
        />
      )}
    </div>
  );
}
