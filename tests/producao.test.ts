// Testes do cálculo único do fechamento (rodar: npx tsx tests/producao.test.ts)
import assert from 'node:assert/strict';
import {
  calcularFicha, formatarPercentual, pactuadoTexto, percentual, rotuloQuadrimestre, totalQuadrimestre,
  type Indicador, type Meta, type Valor,
} from '../src/lib/producao';

const ind = (id: number, nome: string, extra = false): Indicador => ({
  id, modelo_id: 1, unidade_producao_id: null, nome, secao: extra ? 'Extras' : null, ordem: id,
  agregacao_qd: 'soma', unidade_medida: null, extra_sem_meta: extra, vigencia_inicio: '2026-01-01', vigencia_fim: null,
});
const meta = (un: number, ind: number, i: number | null, g: number | null = null, texto: string | null = null, ini = '2026-01-01', fim: string | null = null): Meta => ({
  id: un * 100 + ind, unidade_producao_id: un, indicador_id: ind, meta_indiv: i, meta_grupo: g, meta_vd: null, meta_texto: texto, vigencia_inicio: ini, vigencia_fim: fim,
});
const val = (ind: number, i: number | null, g: number | null = null, motivo: Valor['sem_producao_motivo'] = null): Valor => ({
  envio_id: 1, indicador_id: ind, real_indiv: i, real_grupo: g, real_vd: null, sem_producao_motivo: motivo, sem_producao_texto: null, observacao: null,
});
const modelo = { tem_indiv: true, tem_grupo: true, tem_vd: false, regra_total_pactuado: 'todas_linhas' as const };
let n = 0;
const teste = (nome: string, f: () => void) => { f(); n++; console.log('ok -', nome); };

teste('% e formatação (4.3)', () => {
  assert.equal(formatarPercentual(percentual(98, 100)), '98%');
  assert.equal(formatarPercentual(percentual(15, 200)), '7,5%');
  assert.equal(formatarPercentual(percentual(1200, 1000)), '120%');
});

teste('9.7: meta 0, vazia ou texto nunca dá #DIV/0!/NaN/Infinity', () => {
  for (const m of [0, null, undefined, NaN]) assert.equal(formatarPercentual(percentual(10, m as number)), '—');
  const f = calcularFicha({ modelo, unidadeId: 1, competencia: '2026-11-01', indicadores: [ind(1, 'Serviço Social - Grupos')], metas: [meta(1, 1, null, null, '2 ou 2 VD')], valores: [val(1, 3)] });
  assert.equal(f.linhas[0].metaTexto, '2 ou 2 VD');
  assert.equal(formatarPercentual(f.linhas[0].percentual.indiv), '—');
});

teste('9.1: o % de cada linha usa o realizado da PRÓPRIA unidade/linha', () => {
  const f = calcularFicha({ modelo, unidadeId: 1, competencia: '2026-11-01', indicadores: [ind(1, 'Assistente Social')], metas: [meta(1, 1, 100), meta(2, 1, 100)], valores: [val(1, 40)] });
  assert.equal(formatarPercentual(f.linhas[0].percentual.indiv), '40%');
});

teste('9.2: % é realizado ÷ pactuado (Psicologia CEMIN = 2%, não 5000%)', () => {
  assert.equal(formatarPercentual(percentual(2, 100)), '2,0%');
});

teste('9.3: total soma TODAS as linhas (Barra Una não fica de fora)', () => {
  const inds = [1, 2, 3, 4].map((i) => ind(i, `Local ${i}`));
  const f = calcularFicha({ modelo, unidadeId: 1, competencia: '2026-11-01', indicadores: inds, metas: inds.map((i) => meta(1, i.id, 100)), valores: [val(1, 100), val(2, 122), val(3, 202), val(4, 200)] });
  assert.equal(f.total.realizado.indiv, 624);
  assert.equal(f.total.pactuado.indiv, 400);
});

teste('9.4: total de grupo no quadrimestre soma só os grupos', () => {
  const t = totalQuadrimestre([{ indiv: 200, grupo: 1, vd: null }, { indiv: 220, grupo: 1, vd: null }, { indiv: 229, grupo: 1, vd: null }, { indiv: 0, grupo: 0, vd: null }], 'soma');
  assert.equal(t.grupo, 3);
  assert.equal(t.indiv, 649);
  assert.equal(totalQuadrimestre([{ indiv: 80, grupo: null, vd: null }, { indiv: 90, grupo: null, vd: null }], 'media').indiv, 85);
});

teste('9.6: rótulo do quadrimestre vem da competência', () => {
  assert.equal(rotuloQuadrimestre(2026, 4), '1º QUADRIMESTRE 2026');
  assert.equal(rotuloQuadrimestre(2026, 5), '2º QUADRIMESTRE 2026');
  assert.equal(rotuloQuadrimestre(2026, 11), '3º QUADRIMESTRE 2026');
});

teste('4.5: "sem produção" fica fora do total e vira nota; vazia ≠ zero', () => {
  const inds = [ind(1, 'Psicologia'), ind(2, 'Psiquiatria'), ind(3, 'Farmácia')];
  const f = calcularFicha({ modelo, unidadeId: 1, competencia: '2026-11-01', indicadores: inds, metas: inds.map((i) => meta(1, i.id, 100)),
    valores: [val(1, 0), { ...val(2, null), sem_producao_motivo: 'ferias' }] });
  assert.equal(f.total.realizado.indiv, 0);
  assert.equal(f.total.pactuado.indiv, 200);
  assert.deepEqual(f.pendentes, ['Farmácia']);
  assert.deepEqual(f.notas, ['Psiquiatria: Férias']);
});

teste('4.7: troca de meta não muda mês antigo (vigência)', () => {
  const metas = [meta(1, 1, 100, null, null, '2026-01-01', '2026-10-31'), { ...meta(1, 1, 150, null, null, '2026-11-01'), id: 999 }];
  const out = calcularFicha({ modelo, unidadeId: 1, competencia: '2026-10-01', indicadores: [ind(1, 'X')], metas, valores: [val(1, 100)] });
  const nov = calcularFicha({ modelo, unidadeId: 1, competencia: '2026-11-01', indicadores: [ind(1, 'X')], metas, valores: [val(1, 100)] });
  assert.equal(out.linhas[0].pactuado.indiv, 100);
  assert.equal(nov.linhas[0].pactuado.indiv, 150);
});

teste('extras (Café/Almoço) não entram no total', () => {
  const f = calcularFicha({ modelo, unidadeId: 1, competencia: '2026-11-01', indicadores: [ind(1, 'Psicologia'), ind(2, 'Café da manhã', true)], metas: [meta(1, 1, 100)], valores: [val(1, 50), val(2, 300)] });
  assert.equal(f.total.realizado.indiv, 50);
  assert.equal(f.extras[0].realizado.indiv, 300);
});

teste('Nutrição AB: meta 160 (indiv.) + texto "2 OU 4" no grupo', () => {
  const f = calcularFicha({ modelo, unidadeId: 1, competencia: '2026-11-01', indicadores: [ind(1, 'Nutrição')], metas: [meta(1, 1, 160, null, '2 OU 4')], valores: [val(1, 80, 3)] });
  const l = f.linhas[0];
  assert.equal(l.pactuado.indiv, 160);
  assert.equal(l.percentual.indiv, 50);
  assert.equal(l.percentual.grupo, null);
  assert.equal(pactuadoTexto(l, 'indiv'), '160');
  assert.equal(pactuadoTexto(l, 'grupo'), '2 OU 4');
  assert.equal(f.total.pactuado.indiv, 160);
});

console.log(`\n${n} testes passaram`);
