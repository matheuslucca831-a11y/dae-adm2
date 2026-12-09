'use client';

import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';

export type ItemMenu = { rotulo: string; icone: LucideIcon; onClick: () => void; perigo?: boolean };
/** Botão "⋯" com as ações menos usadas (fica por cima da tabela, sem ser cortado) */
export default function MenuAcoes({ itens, rotulo }: { itens: ItemMenu[]; rotulo: string }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pos) return;
    const fechar = (e: Event) => {
      if (e instanceof MouseEvent && (menu.current?.contains(e.target as Node) || botao.current?.contains(e.target as Node))) return;
      setPos(null);
    };
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setPos(null);
    document.addEventListener('mousedown', fechar);
    window.addEventListener('scroll', fechar, true);
    window.addEventListener('resize', fechar);
    document.addEventListener('keydown', tecla);
    menu.current?.querySelector('button')?.focus();
    return () => {
      document.removeEventListener('mousedown', fechar);
      window.removeEventListener('scroll', fechar, true);
      window.removeEventListener('resize', fechar);
      document.removeEventListener('keydown', tecla);
    };
  }, [pos]);

  function abrir() {
    if (pos) return setPos(null);
    const r = botao.current!.getBoundingClientRect();
    const largura = 224, altura = itens.length * 36 + 12;
    const top = r.bottom + altura + 8 > window.innerHeight ? r.top - altura - 4 : r.bottom + 4;
    setPos({ top, left: Math.max(8, r.right - largura) });
  }

  return (
    <>
      <button ref={botao} type="button" aria-label={rotulo} aria-haspopup="menu" aria-expanded={!!pos} onClick={abrir}
        className="rounded-md p-1.5 text-tinta-suave hover:bg-papel hover:text-tinta">
        <MoreHorizontal className="size-4" />
      </button>
      {pos && (
        <div ref={menu} role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left, width: 224 }}
          className="z-50 rounded-md border border-linha bg-white py-1.5 shadow-lg">
          {itens.map(({ rotulo: r, icone: Icone, onClick, perigo }) => (
            <button key={r} type="button" role="menuitem" onClick={() => { setPos(null); onClick(); }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-papel focus:bg-papel focus:outline-none ${perigo ? 'text-erro' : 'text-tinta'}`}>
              <Icone className="size-4 shrink-0" aria-hidden /> {r}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

