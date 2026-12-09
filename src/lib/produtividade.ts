import { normalizar } from '@/lib/formato';

/** Produtividade (metas): uma por profissional, competência e unidade */
export type Produtividade = {
  id: string;
  funcionario_id: string;
  funcionario_nome: string;
  unidade_id: string | null;
  unidade_nome: string | null;
  /** 'AAAA-MM-01' */
  competencia: string;
  categoria: string;
  categoria_outro: string | null;
  carga_horaria: string | null;
  vinculo: string | null;
  data_registro: string;
  data_cumprimento: string | null;
  observacao: string | null;
  /** Preenchido depois da entrada */
  atendimentos: number | null;
  /** Soma das faltas da contagem dia a dia */
  faltas: number | null;
  criado_em: string;
  funcionario?: { cargo: string | null } | null;
};

export const CAMPOS_PRODUTIVIDADE =
  'id, funcionario_id, funcionario_nome, unidade_id, unidade_nome, competencia, categoria, categoria_outro, carga_horaria, vinculo, data_registro, data_cumprimento, observacao, atendimentos, faltas, criado_em, funcionario:funcionarios(cargo)';

/** Opções fixas; "Outros" pede a descrição */
export const CATEGORIAS_PRODUTIVIDADE = ['Meta', 'Outros'] as const;

export const rotuloCategoria = (p: Pick<Produtividade, 'categoria' | 'categoria_outro'>) =>
  p.categoria === 'Outros' && p.categoria_outro ? `Outros: ${p.categoria_outro}` : p.categoria;

/** Marcas do cadastro que dizem quem entra na produtividade */
export type MarcasProdutividade = { cargo: string | null; sem_produtividade: boolean; com_produtividade: boolean };

/** Entra na produtividade: médicos (automático) e quem foi incluído, menos quem foi tirado */
export const participa = (f: MarcasProdutividade) =>
  !f.sem_produtividade && (f.com_produtividade || normalizar(f.cargo).startsWith('medic'));
