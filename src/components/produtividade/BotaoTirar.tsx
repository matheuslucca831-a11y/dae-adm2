'use client';

import { Undo2, UserMinus } from 'lucide-react';

/**
 * Tirar da produtividade quem não entrega: um ícone discreto logo depois do nome,
 * que aparece ao passar o mouse. Para quem já foi tirado, um botão "Voltar".
 * O pai precisa ter a classe `group`.
 */
export default function BotaoTirar({ tirado, disabled, onClick }: { tirado: boolean; disabled?: boolean; onClick: () => void }) {
  if (tirado) {
    return (
      <button type="button" disabled={disabled} onClick={onClick}
        className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-linha bg-white px-2 py-0.5 text-[11px] font-semibold text-acento hover:border-acento/50 disabled:opacity-50 print:hidden">
        <Undo2 className="size-3" aria-hidden /> Voltar para a lista
      </button>
    );
  }
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      title="Não entrega produtividade: tirar da lista" aria-label="Tirar da produtividade (não entrega)"
      className="ml-1 inline-flex -translate-y-px rounded p-0.5 align-middle text-tinta-suave opacity-0 transition-opacity hover:bg-[#fde8e8] hover:text-[#c94a4a] focus:opacity-100 group-hover:opacity-100 disabled:opacity-50 print:hidden">
      <UserMinus className="size-3.5" aria-hidden />
    </button>
  );
}
