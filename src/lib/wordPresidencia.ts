/**
 * Word mensal da Presidência (layout do "11 - Novembro.docx"), gerado no navegador.
 * Fase 1: só o bloco CAPS. Os números vêm de `calcularFicha` (o mesmo cálculo da tela).
 */
import {
  AlignmentType, BorderStyle, Document, Packer, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableRow,
  TextRun, VerticalAlign, WidthType,
} from 'docx';
import { MESES, formatarNumero, formatarPercentual, type FichaCalculada, type LinhaCalculada } from './producao';

export type FichaNoWord = { unidade: string; ficha: FichaCalculada; analise: string | null; conferida: boolean };

const FONTE = 'Arial';
const CINZA = 'D9D9D9';
const LARGURA_UTIL = 15398; // A4 paisagem (29,7 cm) − 2 × 1,27 cm, em twips
const borda = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
const bordas = { top: borda, bottom: borda, left: borda, right: borda };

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

const titulo = (t: string) => new Paragraph({
  spacing: { before: 240, after: 120 },
  children: [new TextRun({ text: t, bold: true, font: FONTE, size: 22 })],
});
const texto = (t: string, o: { italico?: boolean; tamanho?: number } = {}) => new Paragraph({
  spacing: { after: 60 },
  children: [new TextRun({ text: t, italics: o.italico, font: FONTE, size: o.tamanho ?? 20 })],
});

/** Tabela CAPS: as unidades lado a lado, cada uma com Pactuado / Realizado / % em Indiv. e Grupo */
function tabelaCaps(fichas: FichaNoWord[]) {
  const nCols = fichas.length * 6;
  const largIndicador = 3200;
  const largNum = Math.floor((LARGURA_UTIL - largIndicador) / nCols);

  const cab1 = new TableRow({
    tableHeader: true,
    children: [
      celula('Indicador', { negrito: true, cinza: true, rowSpan: 3, largura: largIndicador }),
      ...fichas.map((f) => celula(f.unidade, { negrito: true, cinza: true, colSpan: 6 })),
    ],
  });
  const cab2 = new TableRow({
    tableHeader: true,
    children: fichas.flatMap(() => ['Pactuado', 'Realizado', '%'].map((t) => celula(t, { negrito: true, cinza: true, colSpan: 2 }))),
  });
  const cab3 = new TableRow({
    tableHeader: true,
    children: fichas.flatMap(() => Array.from({ length: 3 }).flatMap(() => ['Indiv.', 'Grupo'].map((t) => celula(t, { negrito: true, cinza: true, largura: largNum, tamanho: 18 })))),
  });

  // linhas na ordem do modelo (todas as unidades usam o mesmo)
  const base = fichas[0]?.ficha;
  const linhas = [...(base?.linhas ?? []), ...(base?.extras ?? [])];
  const corpo = linhas.map((ref) => new TableRow({
    children: [
      celula(ref.indicador.nome, { esquerda: true }),
      ...fichas.flatMap((f) => {
        const l: LinhaCalculada | undefined = [...f.ficha.linhas, ...f.ficha.extras].find((x) => x.indicador.id === ref.indicador.id);
        if (!l) return Array.from({ length: 6 }, () => celula(''));
        const pact = l.extra ? [celula('—', { colSpan: 2 })]
          : l.metaTexto ? [celula(l.metaTexto, { colSpan: 2 })]
            : [celula(formatarNumero(l.pactuado.indiv) || '—'), celula(formatarNumero(l.pactuado.grupo) || '—')];
        if (l.semProducao) return [...pact, celula('VIDE JUSTIFICATIVA', { colSpan: 4, tamanho: 16 })];
        if (l.extra) return [...pact, celula(formatarNumero(l.realizado.indiv), { colSpan: 2 }), celula('—', { colSpan: 2 })];
        return [
          ...pact,
          celula(formatarNumero(l.realizado.indiv)), celula(formatarNumero(l.realizado.grupo)),
          celula(l.pactuado.indiv === null ? '—' : formatarPercentual(l.percentual.indiv)),
          celula(l.pactuado.grupo === null ? '—' : formatarPercentual(l.percentual.grupo)),
        ];
      }),
    ],
  }));

  return new Table({
    width: { size: LARGURA_UTIL, type: WidthType.DXA },
    columnWidths: [largIndicador, ...Array.from({ length: nCols }, () => largNum)],
    rows: [cab1, cab2, cab3, ...corpo],
  });
}

function analises(fichas: FichaNoWord[]) {
  return new Table({
    width: { size: LARGURA_UTIL, type: WidthType.DXA },
    columnWidths: [2400, LARGURA_UTIL - 2400],
    rows: [
      new TableRow({ tableHeader: true, children: [celula('ANÁLISE CRÍTICA MENSAL', { negrito: true, cinza: true, colSpan: 2 })] }),
      ...fichas.map((f) => new TableRow({
        children: [
          celula(f.unidade, { negrito: true, largura: 2400 }),
          new TableCell({
            borders: bordas,
            margins: { top: 60, bottom: 60, left: 100, right: 100 },
            children: (f.analise?.trim() ? f.analise.trim().split(/\n+/) : ['(sem análise crítica)'])
              .map((p) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, children: [new TextRun({ text: p, font: FONTE, size: 20 })] })),
          }),
        ],
      })),
    ],
  });
}

export async function gerarWordPresidencia({ ano, mes, caps, parcial }: {
  ano: number; mes: number; caps: FichaNoWord[]; parcial: string[];
}): Promise<{ blob: Blob; nome: string }> {
  const notas = caps.flatMap((f) => f.ficha.notas.map((n) => `${f.unidade}: ${n}`));
  const filhos: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [new TextRun({ text: 'UNIDADES DE ATENÇÃO ESPECIALIZADA', bold: true, font: FONTE, size: 24 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [new TextRun({ text: `${MESES[mes - 1].toUpperCase()} DE ${ano}`, font: FONTE, size: 20 })],
    }),
  ];
  if (parcial.length) {
    filhos.push(texto(`RELATÓRIO PARCIAL. Pendências: ${parcial.join('; ')}.`, { italico: true, tamanho: 18 }));
  }
  filhos.push(titulo('CAPS'), tabelaCaps(caps));
  for (const n of notas) filhos.push(texto(n, { tamanho: 18 }));
  filhos.push(new Paragraph({ spacing: { after: 160 }, children: [] }), analises(caps));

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
      children: filhos,
    }],
  });
  const blob = await Packer.toBlob(doc);
  return { blob, nome: `${String(mes).padStart(2, '0')} - ${MESES[mes - 1]}.docx` };
}
