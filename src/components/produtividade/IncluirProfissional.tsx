'use client';

import CampoBusca from '@/components/CampoBusca';

/** Põe na produtividade alguém que não é médico (ex.: enfermeiro), ou devolve quem foi tirado */
export default function IncluirProfissional({ fora, onIncluir }: {
  fora: { id: string; nome: string; cargo: string | null }[];
  onIncluir: (id: string) => void;
}) {
  return (
    <div className="min-w-72 print:hidden">
      <CampoBusca valor="" ariaLabel="Incluir profissional na produtividade" placeholder="+ Incluir profissional (digite o nome)"
        opcoes={fora.map((f) => ({ valor: f.id, rotulo: f.nome, detalhe: f.cargo ?? undefined }))}
        onEscolher={(id) => id && onIncluir(id)} />
    </div>
  );
}
