'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { useCargos } from '@/components/CampoCargo';
import CampoBusca from '@/components/CampoBusca';

/** Escolha de vários cargos: cada um vira uma etiqueta com × para tirar */
export default function SeletorCargos({ valor, onChange, rotulo, atalhos = [] }: {
  valor: string[];
  onChange: (cargos: string[]) => void;
  rotulo?: string;
  /** Botões que acrescentam de uma vez os cargos que começam com o texto (ex.: "MÉDIC") */
  atalhos?: { rotulo: string; prefixo: string }[];
}) {
  const todos = useCargos();
  const [verTodos, setVerTodos] = useState(false);
  // muitos cargos escolhidos: mostra só os primeiros, para não ocupar a tela
  const LIMITE = 6;
  const mostrados = verTodos ? valor : valor.slice(0, LIMITE);
  return (
    <div className="rounded-lg border border-linha bg-white p-3 print:hidden">
      <span className="mb-1.5 block text-xs font-semibold text-slate-gray">{rotulo ?? 'Cargos (pode escolher mais de um; sem nenhum, mostra todos)'}</span>
      <div className="flex flex-wrap items-center gap-2">
        {mostrados.map((c) => (
          <span key={c} className="inline-flex items-center gap-1 rounded-full bg-acento-claro py-1 pl-3 pr-1 text-sm font-medium text-acento-escuro">
            {c}
            <button type="button" aria-label={`Tirar ${c}`} onClick={() => onChange(valor.filter((x) => x !== c))} className="rounded-full p-0.5 hover:bg-white/70">
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        {valor.length > LIMITE && (
          <button type="button" onClick={() => setVerTodos((v) => !v)} className="rounded-full bg-papel px-3 py-1 text-sm font-semibold text-acento hover:underline">
            {verTodos ? 'mostrar menos' : `e mais ${valor.length - LIMITE}`}
          </button>
        )}
        <div className="min-w-64 flex-1">
          <CampoBusca valor="" ariaLabel="Acrescentar cargo" placeholder={valor.length ? 'Acrescentar outro cargo' : 'Digite o cargo'}
            opcoes={todos.filter((c) => !valor.includes(c)).map((c) => ({ valor: c, rotulo: c }))}
            onEscolher={(v) => v && onChange([...valor, v])} />
        </div>
        {atalhos.map((a) => (
          <button key={a.rotulo} type="button" className="rounded-full border border-linha px-3 py-1 text-sm hover:border-acento/50"
            onClick={() => onChange([...new Set([...valor, ...todos.filter((c) => c.toUpperCase().startsWith(a.prefixo))])])}>
            + {a.rotulo}
          </button>
        ))}
        {valor.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="text-sm text-tinta-suave underline hover:text-tinta">Limpar</button>
        )}
      </div>
    </div>
  );
}
