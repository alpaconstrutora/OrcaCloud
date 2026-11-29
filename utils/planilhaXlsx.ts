// utils/planilhaXlsx.ts — gerar e ler planilha .xlsx (genérico)
//
// Só o arquivo: as regras de cada tabela moram no seu próprio utilitário puro (ex.:
// empreendimentoUnidadesPlanilha.ts). Mesmo desenho de catalogoPlanilhaExcel.ts (Marcas e Modelos),
// generalizado para Torres & Unidades (28/11/2026, docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md).
// O ExcelJS é carregado SÓ quando a pessoa clica (import dinâmico) — abrir a tela não paga ~1 MB.

export interface ColunaPlanilha {
  campo: string;
  titulo: string;
  largura: number;
  /** Lista de escolha na coluna (validação do Excel, só aviso: o app aceita também sem acento/caixa). */
  opcoes?: string[];
  /** Coluna só informativa: sai em cinza no cabeçalho e a importação ignora. */
  informativa?: boolean;
}

const ULTIMA_LINHA_VALIDADA = 5000;
const ABA_INSTRUCOES = 'Instruções';
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type ExcelJSNs = typeof import('exceljs');
const carregarExcelJS = async (): Promise<ExcelJSNs> => {
  const mod = await import('exceljs');
  return ((mod as unknown as { default?: ExcelJSNs }).default ?? mod) as ExcelJSNs;
};

/** Texto de uma célula, qualquer que seja o tipo (fórmula, rich text, link, data, número). */
export function textoDaCelula(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === 'object') {
    const o = valor as Record<string, unknown>;
    if ('hyperlink' in o && typeof o.hyperlink === 'string') return o.hyperlink.replace(/^mailto:/, '');
    if ('result' in o) return o.result === null || o.result === undefined ? '' : String(o.result);
    if ('richText' in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map(r => r.text).join('');
    if ('text' in o) return String(o.text ?? '');
    return '';
  }
  return String(valor);
}

const letra = (n: number) => {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

/** Planilha com uma aba de dados (cabeçalho congelado) e uma de instruções. Sem linhas = modelo para preencher. */
export async function gerarPlanilha(params: {
  aba: string;
  colunas: ColunaPlanilha[];
  linhas: Record<string, string | number | null | undefined>[];
  instrucoes: string[];
}): Promise<Blob> {
  const { aba, colunas, linhas, instrucoes } = params;
  const ExcelJS = await carregarExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ÒPURA';
  const ws = wb.addWorksheet(aba, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = colunas.map(c => ({ header: c.titulo, key: c.campo, width: c.largura }));
  const cab = ws.getRow(1);
  cab.font = { bold: true };
  colunas.forEach((c, i) => {
    const cel = cab.getCell(i + 1);
    cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.informativa ? 'FFF3F4F6' : 'FFEFF6FF' } };
    if (c.informativa) cel.font = { bold: true, color: { argb: 'FF6B7280' } };
  });
  linhas.forEach(l => ws.addRow(colunas.map(c => l[c.campo] ?? '')));
  colunas.forEach((c, i) => {
    if (!c.opcoes?.length) return;
    const col = letra(i + 1);
    (ws as unknown as { dataValidations: { add: (r: string, v: unknown) => void } }).dataValidations.add(`${col}2:${col}${ULTIMA_LINHA_VALIDADA}`, {
      type: 'list', allowBlank: true, formulae: [`"${c.opcoes.join(',')}"`],
      showErrorMessage: true, errorStyle: 'warning', errorTitle: c.titulo, error: `Use um destes: ${c.opcoes.join(', ')}.`,
    });
  });

  const ins = wb.addWorksheet(ABA_INSTRUCOES);
  ins.getColumn(1).width = 110;
  instrucoes.forEach((t, i) => {
    const c = ins.getCell(`A${i + 1}`);
    c.value = t;
    if (i === 0) c.font = { bold: true, size: 13 };
    c.alignment = { wrapText: true, vertical: 'top' };
  });

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: TIPO_XLSX });
}

/**
 * Lê a aba `aba` (ou a primeira que não é a de instruções) como matriz de texto: a 1ª linha é o cabeçalho.
 * Linhas totalmente vazias saem como `[]`; o nº da linha na planilha é o índice + 1.
 */
export async function lerPlanilha(dados: ArrayBuffer, aba: string): Promise<{ linhas: string[][]; erro?: string }> {
  const ExcelJS = await carregarExcelJS();
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(dados);
  } catch {
    return { linhas: [], erro: 'Não foi possível ler o arquivo. Confira se é uma planilha Excel (.xlsx).' };
  }
  const ws = wb.getWorksheet(aba) ?? wb.worksheets.find(w => w.name !== ABA_INSTRUCOES) ?? wb.worksheets[0];
  if (!ws) return { linhas: [], erro: 'A planilha está vazia.' };
  const largura = ws.columnCount;
  const linhas: string[][] = [];
  for (let n = 1; n <= ws.rowCount; n++) {
    const row = ws.getRow(n);
    const out: string[] = [];
    for (let c = 1; c <= Math.max(row.cellCount, largura); c++) out.push(textoDaCelula(row.getCell(c).value));
    linhas.push(out.some(v => v.trim() !== '') ? out : []);
  }
  if (linhas.length === 0) return { linhas, erro: 'A planilha está vazia.' };
  return { linhas };
}

/** Lê um número da célula: "1.234,56", "62,5", "62.5" (número do Excel) ou vazio. `false` = inválido. */
export function lerNumero(texto: string): number | null | false {
  const t = texto.trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!t) return null;
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(normal);
  return Number.isFinite(n) ? n : false;
}
