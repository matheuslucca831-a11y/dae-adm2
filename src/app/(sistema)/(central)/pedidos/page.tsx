'use client';

import { useSearchParams } from 'next/navigation';
import { usePerfil } from '@/lib/contextoPerfil';
import TelaLancamentos from '@/components/lancamentos/TelaLancamentos';
import type { Categoria } from '@/lib/lancamentos';

// folga primeiro (é o pedido mais comum); o cartão de ponto entra pelo "Ponto / Ausências", só com esse tipo
const CATEGORIAS_PEDIDOS: Categoria[] = ['folgas_abonos', 'ferias_lp', 'he_bh', 'requisicoes', 'ponto_ausencias'];

export default function PedidosPage() {
  const { perfil } = usePerfil();
  const searchParams = useSearchParams();
  const categoria = searchParams.get('categoria');
  const inicial = CATEGORIAS_PEDIDOS.includes(categoria as Categoria) ? (categoria as Categoria) : 'todas';

  return (
    <TelaLancamentos
      key={inicial}
      categorias={CATEGORIAS_PEDIDOS}
      inicial={inicial}
      titulo="Pedidos"
      descricao="Folgas / Abonos, Férias / LP, HE / BH, Requisições gerais e Cartão de ponto: registro, assinatura da Diretoria, envio ao RH e arquivamento."
      perfil={perfil}
      soCartao
    />
  );
}
