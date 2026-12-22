/**
 * Word mensal da Presidência (layout do "11 - Novembro.docx"), gerado no navegador.
 * Os números vêm de `calcularFicha` (o mesmo cálculo da tela), nunca de fórmula digitada.
 */
import {
  AlignmentType, BorderStyle, Document, Packer, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableRow,
  TextRun, VerticalAlign, WidthType,
} from 'docx';
import {
  MESES, colunasDo, formatarNumero, formatarPercentual, pactuadoTexto, rotuloColuna, rotuloQuadrimestre, totalQuadrimestre,
  type Col, type FichaCalculada, type LinhaCalculada, type Modelo,
} from './producao';

export type UnidadeWord = {
  nome: string;
  modelo: Modelo;
  ficha: FichaCalculada;
  analise: string | null;
  /** séries (PMEC, Gestacional): os meses do quadrimestre */
  serie?: { meses: number[]; porMes: (FichaCalculada | null)[] };
};
export type DadosWord = { ano: number; mes: number; blocos: Record<string, UnidadeWord[]>; parcial: string[] };

const FONTE = 'Arial';
const CINZA = 'D9D9D9';
const LARGURA_UTIL = 15398; // A4 paisagem (29,7 cm) − 2 × 1,27 cm, em twips
const borda = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
const bordas = { top: borda, bottom: borda, left: borda, right: borda };
type Filho = Paragraph | Table;

function celula(texto: string, o: { negrito?: boolean; cinza?: boolean; colSpan?: number; rowSpan?: number; largura?: number; esquerda?: boolean; tamanho?: number } = {}) {
  return new TableCell({
    columnSpan: o.colSpan,
    rowSpan: o.rowSpan,
    width: o.largura ? { size: o.largura, type: WidthType.DXA } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    shading: o.cinza ? { type: ShadingType.CLEAR, color: 'auto', fill: CINZA } : undefined,
    borders: bordas,
    margins: { top: 30, bottom: 30, left: 60, right: 60 },
    children: [new Paragraph({
      alignment: o.esquerda ? AlignmentType.LEFT : AlignmentType.CENTER,
      children: [new TextRun({ text: texto, bold: o.negrito, font: FONTE, size: o.tamanho ?? 20 })],
    })],
  });
}
const titulo = (t: string, centro = false) => new Paragraph({
  alignment: centro ? AlignmentType.CENTER : AlignmentType.LEFT,
  spacing: { before: 280, after: 120 },
  children: [new TextRun({ text: t, bold: true, font: FONTE, size: 22 })],
});
const texto = (t: string, o: { italico?: boolean; tamanho?: number } = {}) => new Paragraph({
  spacing: { after: 60 },
  children: [new TextRun({ text: t, italics: o.italico, font: FONTE, size: o.tamanho ?? 18 })],
});
const espaco = () => new Paragraph({ spacing: { after: 120 }, children: [] });

/** Unidades lado a lado: para cada uma, Pactuado / Realizado / % (com Indiv./Grupo/VD quando o modelo tem) */
function tabelaLadoALado(us: UnidadeWord[], o: { comTotal?: boolean; comRegiao?: boolean; rotuloIndicador?: string } = {}) {
  const modelo = us[0].modelo;
  const cols = colunasDo(modelo);
  const sozinha = cols.length === 1;
  const dec = modelo.decimal;
  const porUnidade = cols.length * 3;
  const nCols = us.length * porUnidade;
  const largReg = o.comRegiao ? 1600 : 0;
  const largInd = Math.min(3600, Math.max(2400, LARGURA_UTIL - nCols * 900 - largReg));
  const largNum = Math.floor((LARGURA_UTIL - largInd - largReg) / nCols);
  const nCab = (us.length > 1 ? 1 : 0) + 1 + (sozinha ? 0 : 1);

  const cabecalho: TableRow[] = [];
  const primeiras = [
    ...(o.comRegiao ? [celula('Região', { negrito: true, cinza: true, rowSpan: nCab, largura: largReg })] : []),
    celula(o.rotuloIndicador ?? 'Indicador', { negrito: true, cinza: true, rowSpan: nCab, largura: largInd }),
  ];
  if (us.length > 1) {
    cabecalho.push(new TableRow({ tableHeader: true, children: [...primeiras, ...us.map((u) => celula(u.nome, { negrito: true, cinza: true, colSpan: porUnidade }))] }));
  }
  cabecalho.push(new TableRow({
    tableHeader: true,
    children: [...(us.length > 1 ? [] : primeiras), ...us.flatMap(() => ['Pactuado', 'Realizado', '%'].map((t) => celula(t, { negrito: true, cinza: true, colSpan: sozinha ? 1 : cols.length, largura: sozinha ? largNum : undefined, tamanho: largNum * (sozinha ? 1 : cols.length) < 1100 ? 15 : 18 })))],
  }));
  if (!sozinha) {
    cabecalho.push(new TableRow({
      tableHeader: true,
      children: us.flatMap(() => Array.from({ length: 3 }).flatMap(() => cols.map((c) => celula(rotuloColuna(c, false), { negrito: true, cinza: true, largura: largNum, tamanho: 18 })))),
    }));
  }

  const base = us[0].ficha;
  const linhas = [...base.linhas, ...base.extras];
  // região: mescla as linhas seguidas da mesma seção
  const spans = new Map<number, number>();
  if (o.comRegiao) {
    for (let i = 0; i < linhas.length; i++) {
      const sec = linhas[i].indicador.secao;
      if (i > 0 && linhas[i - 1].indicador.secao === sec) continue;
      let j = i;
      while (j + 1 < linhas.length && linhas[j + 1].indicador.secao === sec) j++;
      spans.set(i, j - i + 1);
    }
  }
  const corpo = linhas.map((ref, i) => new TableRow({
    children: [
      ...(o.comRegiao && spans.has(i) ? [celula(ref.indicador.secao ?? '—', { rowSpan: spans.get(i), tamanho: 18 })] : []),
      celula(ref.indicador.nome, { esquerda: true }),
      ...us.flatMap((u) => celulasUnidade([...u.ficha.linhas, ...u.ficha.extras].find((x) => x.indicador.id === ref.indicador.id), cols, dec)),
    ],
  }));
  if (o.comTotal) {
    corpo.push(new TableRow({
      children: [
        ...(o.comRegiao ? [celula('', {})] : []),
        celula('Total', { negrito: true, esquerda: true, cinza: true }),
        ...us.flatMap((u) => [
          ...cols.map((c) => celula(formatarNumero(u.ficha.total.pactuado[c], dec) || '—', { negrito: true, cinza: true })),
          ...cols.map((c) => celula(formatarNumero(u.ficha.total.realizado[c], dec), { negrito: true, cinza: true })),
          ...cols.map((c) => celula(formatarPercentual(u.ficha.total.percentual[c]), { negrito: true, cinza: true })),
        ]),
      ],
    }));
  }
  return new Table({
    width: { size: LARGURA_UTIL, type: WidthType.DXA },
    columnWidths: [...(o.comRegiao ? [largReg] : []), largInd, ...Array.from({ length: nCols }, () => largNum)],
    rows: [...cabecalho, ...corpo],
  });
}

function celulasUnidade(l: LinhaCalculada | undefined, cols: Col[], dec: boolean): TableCell[] {
  const n = cols.length;
  if (!l) return Array.from({ length: n * 3 }, () => celula(''));
  if (l.extra) return [celula('—', { colSpan: n }), celula(formatarNumero(l.realizado.indiv, dec), { colSpan: n }), celula('—', { colSpan: n })];
  // meta em texto (ex.: "2 OU 4"): as colunas sem número viram uma célula só com o texto
  const semNumero = cols.filter((c) => l.pactuado[c] === null);
  const pact = l.metaTexto && semNumero.length
    ? [...cols.filter((c) => l.pactuado[c] !== null).map((c) => celula(pactuadoTexto(l, c, dec))), celula(l.metaTexto, { colSpan: semNumero.length, tamanho: 18 })]
    : cols.map((c) => celula(pactuadoTexto(l, c, dec)));
  if (l.semProducao) return [...pact, celula('VIDE JUSTIFICATIVA', { colSpan: n * 2, tamanho: 16 })];
  return [
    ...pact,
    ...cols.map((c) => celula(formatarNumero(l.realizado[c], dec))),
    ...cols.map((c) => celula(l.pactuado[c] === null ? '—' : formatarPercentual(l.percentual[c]))),
  ];
}

/** Séries (PMEC, Gestacional): meses do quadrimestre + Total QD (percentual usa média) */
function tabelaSerie(u: UnidadeWord, ano: number, mes: number) {
  const s = u.serie!;
  const dec = u.modelo.decimal;
  const largInd = 5200;
  const largNum = Math.floor((LARGURA_UTIL - largInd) / (s.meses.length + 1));
  const rotMes = (m: number) => `${MESES[m - 1].slice(0, 3).toUpperCase()}/${String(ano).slice(2)}`;
  const linhas = u.ficha.linhas;
  return new Table({
    width: { size: LARGURA_UTIL, type: WidthType.DXA },
    columnWidths: [largInd, ...Array.from({ length: s.meses.length + 1 }, () => largNum)],
    rows: [
      new TableRow({ tableHeader: true, children: [celula(rotuloQuadrimestre(ano, mes), { negrito: true, cinza: true, colSpan: s.meses.length + 2 })] }),
      new TableRow({
        tableHeader: true,
        children: [celula('Indicador', { negrito: true, cinza: true, largura: largInd }), ...s.meses.map((m) => celula(rotMes(m), { negrito: true, cinza: true, largura: largNum })), celula('Total QD', { negrito: true, cinza: true, largura: largNum })],
      }),
      ...linhas.map((ref) => {
        const porMes = s.porMes.map((f) => f?.linhas.find((x) => x.indicador.id === ref.indicador.id) ?? null);
        const total = totalQuadrimestre(porMes.map((l) => (l && !l.semProducao ? l.realizado : { indiv: null, grupo: null, vd: null })), ref.indicador.agregacao_qd);
        const fmt = (v: number | null) => (ref.indicador.unidade_medida === '%' && v !== null ? `${formatarNumero(v, true)}%` : formatarNumero(v, dec));
        return new TableRow({
          children: [
            celula(ref.indicador.nome, { esquerda: true }),
            ...porMes.map((l) => celula(l?.semProducao ? 'VIDE JUST.' : fmt(l?.realizado.indiv ?? null), { tamanho: l?.semProducao ? 14 : 20 })),
            celula(fmt(total.indiv), { negrito: true }),
          ],
        });
      }),
    ],
  });
}

function analises(us: UnidadeWord[]) {
  return new Table({
    width: { size: LARGURA_UTIL, type: WidthType.DXA },
    columnWidths: [2600, LARGURA_UTIL - 2600],
    rows: [
      new TableRow({ tableHeader: true, children: [celula('ANÁLISE CRÍTICA MENSAL', { negrito: true, cinza: true, colSpan: 2 })] }),
      ...us.map((u) => new TableRow({
        children: [
          celula(u.nome, { negrito: true, largura: 2600 }),
          new TableCell({
            borders: bordas,
            margins: { top: 60, bottom: 60, left: 100, right: 100 },
            children: (u.analise?.trim() ? u.analise.trim().split(/\n+/) : ['(sem análise crítica)'])
              .map((p) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, children: [new TextRun({ text: p, font: FONTE, size: 20 })] })),
          }),
        ],
      })),
    ],
  });
}

const notas = (us: UnidadeWord[], comNome = true) =>
  us.flatMap((u) => u.ficha.notas.map((n) => texto(comNome && us.length > 1 ? `${u.nome} — ${n}` : n)));

export async function gerarWordPresidencia({ ano, mes, blocos, parcial }: DadosWord): Promise<{ blob: Blob; nome: string }> {
  const f: Filho[] = [];
  const b = (k: string) => blocos[k] ?? [];
  const comLinhas = (us: UnidadeWord[]) => us.filter((u) => u.ficha.linhas.length + u.ficha.extras.length > 0);

  f.push(titulo('UNIDADES DE ATENÇÃO ESPECIALIZADA', true));
  f.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [new TextRun({ text: `${MESES[mes - 1].toUpperCase()} DE ${ano}`, font: FONTE, size: 20 })] }));
  if (parcial.length) f.push(texto(`RELATÓRIO PARCIAL. Pendências: ${parcial.join('; ')}.`, { italico: true }));

  // 1. CAPS
  if (b('CAPS').length) {
    f.push(titulo('CAPS'), tabelaLadoALado(b('CAPS')), ...notas(b('CAPS')), espaco(), analises(b('CAPS')));
  }
  // 2. Centros de Saúde
  if (b('CENTROS_SAUDE').length) {
    f.push(titulo('Garantir Atendimento Especializado em Saúde'), tabelaLadoALado(b('CENTROS_SAUDE')), ...notas(b('CENTROS_SAUDE')), espaco(), analises(b('CENTROS_SAUDE')));
  }
  // 3. Reabilitação (+ Reforça só com análise)
  if (b('REABILITACAO').length) {
    const t = comLinhas(b('REABILITACAO'));
    f.push(titulo('CENTROS DE REABILITAÇÃO'));
    if (t.length) f.push(tabelaLadoALado(t));
    f.push(texto('(*) A produção da Clínica de Reabilitação da Força e Saúde (Reforça) é apresentada na análise crítica abaixo.', { italico: true }));
    f.push(...notas(t), espaco(), analises(b('REABILITACAO')));
  }
  // 4. CIAMA + Banco de Leite
  if (b('CIAMA_BLH').length) {
    const ciama = b('CIAMA_BLH').filter((u) => u.modelo.codigo === 'CIAMA');
    const blh = b('CIAMA_BLH').filter((u) => u.modelo.codigo === 'BLH');
    if (ciama.length) f.push(titulo('CIAMA'), tabelaLadoALado(ciama), ...notas(ciama));
    if (blh.length) f.push(titulo('BANCO DE LEITE HUMANO'), tabelaLadoALado(blh), ...notas(blh));
    f.push(espaco(), analises([...ciama, ...blh]));
  }
  // 5. CEMIN (com Total)
  if (b('CEMIN').length) {
    f.push(titulo('CEMIN'), tabelaLadoALado(b('CEMIN'), { comTotal: true }), ...notas(b('CEMIN')), espaco(), analises(b('CEMIN')));
  }
  // 6–7. Séries
  for (const [k, t] of [['PMEC', 'PROGRAMA MELHOR EM CASA (PMEC)'], ['GESTACIONAL', 'CENTRO GESTACIONAL']] as const) {
    for (const u of b(k)) {
      if (!u.serie) continue;
      f.push(titulo(t), tabelaSerie(u, ano, mes), ...notas([u]), espaco(), analises([u]));
    }
  }
  // 8. AB
  if (b('AB').length) {
    f.push(titulo('ATENDIMENTO ESPECIALIZADO NAS UNIDADES DE ATENÇÃO BÁSICA', true));
    for (const u of b('AB')) {
      const temRegiao = u.ficha.linhas.some((l) => l.indicador.secao);
      f.push(titulo(u.nome.toUpperCase()), tabelaLadoALado([u], { comTotal: true, comRegiao: temRegiao, rotuloIndicador: 'Local' }), ...notas([u], false));
    }
  }

  const doc = new Document({
    creator: 'SIGER DAE',
    title: `Atenção Especializada – ${MESES[mes - 1]} de ${ano}`,
    styles: { default: { document: { run: { font: FONTE, size: 20 } } } },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE },
          margin: { top: 720, bottom: 720, left: 720, right: 720 },
        },
      },
      children: f,
    }],
  });
  const blob = await Packer.toBlob(doc);
  return { blob, nome: `${String(mes).padStart(2, '0')} - ${MESES[mes - 1]}.docx` };
}
