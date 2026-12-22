import { CheckCircle2, Circle, CornerUpLeft, PencilLine, Send } from 'lucide-react';
import type { StatusEnvio } from '@/lib/producao';

/** Status sempre com ícone + texto (nunca só cor) */
export default function IconeStatus({ status }: { status: StatusEnvio | 'sem' }) {
  const I = { sem: Circle, rascunho: PencilLine, enviado: Send, devolvido: CornerUpLeft, aprovado: CheckCircle2 }[status];
  return <I className="size-3.5" aria-hidden />;
}
