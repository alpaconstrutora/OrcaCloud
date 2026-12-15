import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
// @ts-ignore
import { saveAs } from 'file-saver';
import {
    ProjectSettings, BudgetEntry, SinapiItem,
    Organization, PaymentInstallment, PropertyDeal,
    Contract, ContractItem, ContractAddendum, ContractMeasurement,
} from '../types';

// jsPDF extended with jspdf-autotable
interface JsPDFWithAutoTable extends jsPDF {
    lastAutoTable: { finalY: number };
}

// Row type for PDF budget tables (jspdf-autotable reads rowType via didParseCell)
type PdfRowType = 'GROUP' | 'PHASE' | 'SUBPHASE' | 'ITEM';
type PdfRow = string[] & { rowType?: PdfRowType };

function makePdfRow(cells: string[], rowType?: PdfRowType): PdfRow {
    const row = cells as PdfRow;
    row.rowType = rowType;
    return row;
}
function hasBudgetCalculationMemory(item: BudgetEntry): boolean {
    return !!(
        item.calculationMemory?.formula?.trim() ||
        item.calculationMemory?.justification?.trim() ||
        item.calculationMemory?.result !== undefined
    );
}

function formatBudgetLocation(item: BudgetEntry): string {
    const location = item.location;
    if (!location) return '';
    return [
        location.block ? `Bloco ${location.block}` : '',
        // A Planta grava o nome da torre do Empreendimento ("Torre A"): sem o prefixo em dobro.
        location.tower ? (/^torre\b/i.test(location.tower) ? location.tower : `Torre ${location.tower}`) : '',
        location.floor ? `Pav. ${location.floor}` : '',
        location.unit ? `Un. ${location.unit}` : '',
        location.room ? `Amb. ${location.room}` : '',
    ].filter(Boolean).join(' / ');
}

function formatBudgetAttachments(item: BudgetEntry): string {
    return (item.attachments || []).map(attachment => attachment.name).filter(Boolean).join('; ');
}

function formatBudgetTechnicalAlerts(item: BudgetEntry): string {
    const alerts: string[] = [];
    if (!item.precisionClass) alerts.push('Sem classe de precisão');
    if (!hasBudgetCalculationMemory(item)) alerts.push('Sem memória de cálculo');
    if (item.status && ['Cancelado', 'Substituído'].includes(item.status)) alerts.push(item.status);
    return alerts.join('; ');
}

function buildBudgetTechnicalExcelFields(item: BudgetEntry): Record<string, string | number> {
    const memory = item.calculationMemory;
    return {
        'Classe de Precisão': item.precisionClass || '',
        'Status Técnico': item.status || '',
        'Disciplina': item.discipline || '',
        'Responsável': item.responsible || '',
        'Localização': formatBudgetLocation(item),
        'Memória de Cálculo': hasBudgetCalculationMemory(item) ? 'Sim' : 'Não',
        'Fórmula': memory?.formula || '',
        'Resultado da Memória': memory?.result ?? '',
        'Justificativa Técnica': memory?.justification || '',
        'Memória Aprovada': memory?.approved ? 'Sim' : 'Não',
        'Aprovado Por': memory?.approvedBy || '',
        'Aprovado Em': memory?.approvedAt ? new Date(memory.approvedAt).toLocaleDateString('pt-BR') : '',
        'Anexos Técnicos': formatBudgetAttachments(item),
        'Observações Técnicas': item.notes || '',
        'Alertas Técnicos': formatBudgetTechnicalAlerts(item),
    };
}

// Typed rows for generateFinancialPDF / generateFinancialExcel
interface ExtratoRow {
    dueDate?: string;
    date?: string;
    description: string;
    dealId?: string;
    value: number;
    status: string;
}

interface FluxoRow {
    name: string;
    receita: number;
    despesa: number;
    saldo: number;
}

/**
 * Linha já traduzida para exibição (credor/status em português, valores
 * formatados pelo chamador) — mesmo padrão de ExtratoRow/FluxoRow: o service
 * só formata e escreve o arquivo, quem conhece o domínio (rótulos de origem,
 * de status) é a tela. Evita duplicar ORIGEM_PT/STATUS_PT aqui.
 */
/** Financeiro › Conta Asaas — uma linha do extrato, já com os rótulos da tela. */
export interface ExtratoAsaasExportRow {
    data: string;          // AAAA-MM-DD
    tipo: string;
    descricao: string;
    titulo: string;
    entrada: number | null;
    saida: number | null;
    saldoApos: number | null;
    situacao: string;
}

interface PayableExportRow {
    credor: string;
    descricao: string;
    origem: string;
    obra: string;
    vencimento?: string;
    valor: number;
    status: string;
}

interface InvoiceExportRow {
    fornecedor: string;
    arquivo: string;
    origem: string;
    valor: number;
    vencimento?: string;
    status: string;
}

/**
 * Consolidado do Fechamento por Centro de Custo — uma linha por CC, não por
 * título. Tipo próprio porque as colunas são outras (não há credor, obra nem
 * vencimento: a competência é o cabeçalho, não a coluna).
 */
interface ClosingExportRow {
    centroCusto: string;
    previsto: number;
    pago: number;
    emAberto: number;
    titulos: number;
}

// Typed rows for milestone/SCurve reports
interface MilestoneRow {
    label: string;
    month: number;
    value: number;
    percentage: number;
}

interface SCurveRow {
    month: number;
    periodic: number;
    cumulative: number;
}

interface RegionalDataRow {
    state: string;
    rate: number;
}

interface HistoricalDataRow {
    date: string;
    rate: number;
}

interface SensitivityData {
    materials: number;
    labor: number;
}

interface ComparisonData {
    standard: string;
    m2: number;
}

export const exportService = {
    generateViabilityReport(settings: ProjectSettings, financialData: { totalValue: number; items: BudgetEntry[] }, simulation: { bdi: number; profit: number; costPerM2: number }) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();

        // Header
        doc.setFillColor(37, 99, 235); // Blue 600
        doc.rect(0, 0, pageWidth, 40, 'F');

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(22);
        doc.setFont('helvetica', 'bold');
        doc.text('ESTUDO DE VIABILIDADE PARAMÉTRICA', 15, 25);

        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(`Gerado em: ${new Date().toLocaleDateString('pt-BR')}`, 15, 33);

        // Project Info
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(14);
        doc.text('1. DADOS DO PROJETO', 15, 55);

        const projectInfo = [
            ['Projeto:', settings.name],
            ['Cliente:', settings.client || 'N/A'],
            ['Localização:', `${settings.location} - ${settings.city || ''}`],
            ['Padrão CUB:', settings.standard || 'R8-N'],
            ['Área Total:', `${settings.area} m²`],
            ['Referência:', settings.referenceMonth || 'Atual']
        ];

        autoTable(doc, {
            startY: 60,
            head: [],
            body: projectInfo,
            theme: 'plain',
            styles: { fontSize: 10, cellPadding: 2 },
            columnStyles: { 0: { fontStyle: 'bold', cellWidth: 40 } }
        });

        // Summary Results
        const currentY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15;
        doc.setFontSize(14);
        doc.text('2. RESUMO FINANCEIRO (SIMULADO)', 15, currentY);

        const summaryData = [
            ['Valor Total Estimado:', new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(financialData.totalValue)],
            ['Custo por m²:', new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(simulation.costPerM2)],
            ['BDI Aplicado:', `${simulation.bdi}%`],
            ['Margem de Lucro:', `${simulation.profit}%`]
        ];

        autoTable(doc, {
            startY: currentY + 5,
            head: [['Descrição', 'Valor']],
            body: summaryData,
            theme: 'striped',
            headStyles: { fillColor: [37, 99, 235] }
        });

        // Distribution
        const distY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15;
        doc.setFontSize(14);
        doc.text('3. DISTRIBUIÇÃO POR ETAPA', 15, distY);

        const distData = financialData.items.map(item => [
            (item.subPhase || '').split('.').slice(2).join('.').trim() || item.subPhase || 'Etapa Geral',
            new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.sinapiItem.price),
            `${((item.sinapiItem.price / (financialData.totalValue / (1 + simulation.profit / 100))) * 100).toFixed(1)}%`
        ]);

        autoTable(doc, {
            startY: distY + 5,
            head: [['Etapa', 'Valor Estimado', '%']],
            body: distData,
            theme: 'grid',
            headStyles: { fillColor: [75, 85, 99] }
        });

        // Footer / Disclaimer
        const footerY = doc.internal.pageSize.getHeight() - 30;
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('Nota: Este documento é uma estimativa preliminar baseada na NBR 12.721 e no CUB regional.', 15, footerY);
        doc.text('Opura - Inteligência em Orçamentação de Obras', 15, footerY + 5);

        doc.save(`Viabilidade_${settings.name.replace(/\s+/g, '_')}.pdf`);
    },

    generateFinancialPDF(data: ExtratoRow[] | FluxoRow[], settings: ProjectSettings, options: { organization?: Organization; title: string; fileName: string }, type: 'EXTRATO' | 'FLUXO') {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();

        // Header
        const primaryColor: [number, number, number] = [30, 41, 59]; // Slate 800
        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.rect(0, 0, pageWidth, 35, 'F');

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(20);
        doc.setFont('helvetica', 'bold');
        doc.text(options.title.toUpperCase(), 15, 22);

        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(`${options.organization?.name || 'OPURA'} | Gerado em: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`, 15, 30);

        // Project Info Section
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text('DADOS DO PROJETO/CONTRATO', 15, 45);
        doc.setFont('helvetica', 'normal');
        doc.text(`Nome: ${settings.name}`, 15, 50);
        doc.text(`Cliente: ${settings.client || 'N/A'}`, 15, 55);

        // Table Content
        let tableHead: string[][] = [];
        let tableBody: string[][] = [];

        if (type === 'EXTRATO') {
            tableHead = [['Data/Venc.', 'Descrição', 'Valor', 'Status']];
            tableBody = (data as ExtratoRow[]).map(item => [
                new Date((item.dueDate || item.date) ?? '').toLocaleDateString('pt-BR'),
                item.description + (item.dealId ? ` (#${item.dealId.substring(0, 8).toUpperCase()})` : ''),
                new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.value),
                item.status === 'PAID' ? 'PAGO' : 'PENDENTE'
            ]);
        } else {
            tableHead = [['Mês', 'Receita', 'Despesa', 'Saldo']];
            tableBody = (data as FluxoRow[]).map(item => [
                item.name,
                new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.receita),
                new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.despesa),
                new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.saldo)
            ]);
        }

        autoTable(doc, {
            startY: 65,
            head: tableHead,
            body: tableBody,
            theme: 'grid',
            headStyles: { fillColor: primaryColor, fontSize: 9 },
            styles: { fontSize: 8 },
            alternateRowStyles: { fillColor: [248, 250, 252] }
        });

        // Footer
        const finalY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 10;
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text('Relatório gerado via Opura Financial Suite.', pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });

        doc.save(`${options.fileName}.pdf`);
    },

    generateFinancialExcel(data: ExtratoRow[] | FluxoRow[], settings: ProjectSettings, options: { organization?: Organization; fileName: string }, type: 'EXTRATO' | 'FLUXO') {
        let exportData: Record<string, string | number>[] = [];

        if (type === 'EXTRATO') {
            exportData = (data as ExtratoRow[]).map(item => ({
                'Data/Vencimento': new Date((item.dueDate || item.date) ?? '').toLocaleDateString('pt-BR'),
                'Descrição': item.description,
                'ID Contrato': item.dealId || '-',
                'Valor': item.value,
                'Status': item.status === 'PAID' ? 'Pago' : 'Pendente'
            }));
        } else {
            exportData = (data as FluxoRow[]).map(item => ({
                'Mês': item.name,
                'Receita (R$)': item.receita,
                'Despesa (R$)': item.despesa,
                'Saldo (R$)': item.saldo
            }));
        }

        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Financeiro");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, `${options.fileName}.xlsx`);
    },

    /**
     * Contas a Pagar — Parcelas. Cabeçalho genérico (sem "DADOS DO
     * PROJETO/CONTRATO" da generateFinancialPDF): a lista cruza várias obras e
     * contratos, não pertence a um único `ProjectSettings`.
     */
    generatePayablesPDF(rows: PayableExportRow[], options: { organization?: Organization; fileName: string; title: string }) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const primaryColor: [number, number, number] = [30, 41, 59];

        doc.setFillColor(...primaryColor);
        doc.rect(0, 0, pageWidth, 35, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(20);
        doc.setFont('helvetica', 'bold');
        doc.text(options.title.toUpperCase(), 15, 22);
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(`${options.organization?.name || 'OPURA'} | Gerado em: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`, 15, 30);

        autoTable(doc, {
            startY: 45,
            head: [['Credor', 'Descrição', 'Origem', 'Obra', 'Vencimento', 'Valor', 'Status']],
            body: rows.map(r => [
                r.credor, r.descricao, r.origem, r.obra || '—',
                r.vencimento ? new Date(r.vencimento + 'T00:00:00').toLocaleDateString('pt-BR') : '—',
                new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(r.valor),
                r.status,
            ]),
            theme: 'grid',
            headStyles: { fillColor: primaryColor, fontSize: 9 },
            styles: { fontSize: 8 },
            alternateRowStyles: { fillColor: [248, 250, 252] },
        });

        const finalY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 10;
        const total = rows.reduce((s, r) => s + r.valor, 0);
        doc.setFontSize(9);
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'bold');
        doc.text(`Total: ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(total)}`, 15, finalY);

        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'normal');
        doc.text('Relatório gerado via Opura Financial Suite.', pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });

        doc.save(`${options.fileName}.pdf`);
    },

    generatePayablesExcel(rows: PayableExportRow[], options: { fileName: string }) {
        const exportData = rows.map(r => ({
            'Credor': r.credor,
            'Descrição': r.descricao,
            'Origem': r.origem,
            'Obra': r.obra || '-',
            'Vencimento': r.vencimento ? new Date(r.vencimento + 'T00:00:00').toLocaleDateString('pt-BR') : '-',
            'Valor': r.valor,
            'Status': r.status,
        }));
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Contas a Pagar");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, `${options.fileName}.xlsx`);
    },

    /** Financeiro › Conta Asaas — extrato do período com o saldo após cada movimento. */
    generateExtratoAsaasPDF(rows: ExtratoAsaasExportRow[], options: { fileName: string; title: string; subtitulo: string }) {
        const doc = new jsPDF({ orientation: 'landscape' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const primaryColor: [number, number, number] = [30, 41, 59];
        const brl = (v: number | null) => v == null ? '' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

        doc.setFillColor(...primaryColor);
        doc.rect(0, 0, pageWidth, 35, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(20);
        doc.setFont('helvetica', 'bold');
        doc.text(options.title.toUpperCase(), 15, 22);
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(`${options.subtitulo} | Gerado em: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`, 15, 30);

        autoTable(doc, {
            startY: 45,
            head: [['Data', 'Tipo', 'Descrição', 'Título', 'Entrada', 'Saída', 'Saldo após', 'Situação']],
            body: rows.map(r => [
                new Date(r.data + 'T00:00:00').toLocaleDateString('pt-BR'),
                r.tipo, r.descricao, r.titulo || '—',
                brl(r.entrada), brl(r.saida), brl(r.saldoApos), r.situacao,
            ]),
            theme: 'grid',
            headStyles: { fillColor: primaryColor, fontSize: 9 },
            styles: { fontSize: 8 },
            columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
            alternateRowStyles: { fillColor: [248, 250, 252] },
        });

        const finalY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 10;
        const entradas = rows.reduce((s, r) => s + (r.entrada ?? 0), 0);
        const saidas = rows.reduce((s, r) => s + (r.saida ?? 0), 0);
        doc.setFontSize(9);
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'bold');
        doc.text(`Entradas: ${brl(entradas)}    Saídas: ${brl(saidas)}`, 15, finalY);

        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'normal');
        doc.text('Relatório gerado via Opura Financial Suite.', pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });

        doc.save(`${options.fileName}.pdf`);
    },

    generateExtratoAsaasExcel(rows: ExtratoAsaasExportRow[], options: { fileName: string }) {
        const exportData = rows.map(r => ({
            'Data': new Date(r.data + 'T00:00:00').toLocaleDateString('pt-BR'),
            'Tipo': r.tipo,
            'Descrição': r.descricao,
            'Título': r.titulo || '-',
            'Entrada': r.entrada ?? '',
            'Saída': r.saida ?? '',
            'Saldo após': r.saldoApos ?? '',
            'Situação': r.situacao,
        }));
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Extrato Asaas");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, `${options.fileName}.xlsx`);
    },

    /** Contas a Pagar — Notas Fiscais (a visão que era a única antes de 2026-07-29). */
    generateInvoicesPDF(rows: InvoiceExportRow[], options: { organization?: Organization; fileName: string; title: string }) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const primaryColor: [number, number, number] = [30, 41, 59];

        doc.setFillColor(...primaryColor);
        doc.rect(0, 0, pageWidth, 35, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(20);
        doc.setFont('helvetica', 'bold');
        doc.text(options.title.toUpperCase(), 15, 22);
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(`${options.organization?.name || 'OPURA'} | Gerado em: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`, 15, 30);

        autoTable(doc, {
            startY: 45,
            head: [['Fornecedor', 'Arquivo', 'Origem', 'Vencimento', 'Valor', 'Status']],
            body: rows.map(r => [
                r.fornecedor, r.arquivo, r.origem,
                r.vencimento ? new Date(r.vencimento + 'T00:00:00').toLocaleDateString('pt-BR') : '—',
                new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(r.valor),
                r.status,
            ]),
            theme: 'grid',
            headStyles: { fillColor: primaryColor, fontSize: 9 },
            styles: { fontSize: 8 },
            alternateRowStyles: { fillColor: [248, 250, 252] },
        });

        const finalY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 10;
        const total = rows.reduce((s, r) => s + r.valor, 0);
        doc.setFontSize(9);
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'bold');
        doc.text(`Total: ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(total)}`, 15, finalY);

        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'normal');
        doc.text('Relatório gerado via Opura Financial Suite.', pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });

        doc.save(`${options.fileName}.pdf`);
    },

    generateInvoicesExcel(rows: InvoiceExportRow[], options: { fileName: string }) {
        const exportData = rows.map(r => ({
            'Fornecedor': r.fornecedor,
            'Arquivo': r.arquivo,
            'Origem': r.origem,
            'Vencimento': r.vencimento ? new Date(r.vencimento + 'T00:00:00').toLocaleDateString('pt-BR') : '-',
            'Valor': r.valor,
            'Status': r.status,
        }));
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Notas Fiscais");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, `${options.fileName}.xlsx`);
    },

    /**
     * Contas a Pagar — Fechamento por Centro de Custo (consolidado da competência).
     * `situacao` entra no cabeçalho, não como coluna: é atributo do fechamento
     * inteiro. Sem ele, dois PDFs do mesmo mês — um antes e um depois de fechar —
     * ficariam indistinguíveis.
     */
    generateClosingPDF(
        rows: ClosingExportRow[],
        options: { organization?: Organization; fileName: string; title: string; competencia: string; situacao: string },
    ) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const primaryColor: [number, number, number] = [30, 41, 59];
        const money = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

        doc.setFillColor(...primaryColor);
        doc.rect(0, 0, pageWidth, 35, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(20);
        doc.setFont('helvetica', 'bold');
        doc.text(options.title.toUpperCase(), 15, 22);
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(`${options.organization?.name || 'OPURA'} | Gerado em: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`, 15, 30);

        doc.setTextColor(0, 0, 0);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text(`Competência: ${options.competencia}`, 15, 42);
        doc.setFont('helvetica', 'normal');
        doc.text(`Situação: ${options.situacao}`, pageWidth - 15, 42, { align: 'right' });

        autoTable(doc, {
            startY: 48,
            head: [['Centro de Custo', 'Títulos', 'Previsto', 'Pago', 'Em aberto']],
            body: rows.map(r => [
                r.centroCusto,
                String(r.titulos),
                money(r.previsto),
                money(r.pago),
                money(r.emAberto),
            ]),
            theme: 'grid',
            headStyles: { fillColor: primaryColor, fontSize: 9 },
            styles: { fontSize: 8 },
            columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
            alternateRowStyles: { fillColor: [248, 250, 252] },
        });

        const finalY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 10;
        const totalPrevisto = rows.reduce((s, r) => s + r.previsto, 0);
        const totalPago     = rows.reduce((s, r) => s + r.pago, 0);
        const totalAberto   = rows.reduce((s, r) => s + r.emAberto, 0);
        doc.setFontSize(9);
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'bold');
        doc.text(`Previsto: ${money(totalPrevisto)}   ·   Pago: ${money(totalPago)}   ·   Em aberto: ${money(totalAberto)}`, 15, finalY);

        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'normal');
        doc.text('Relatório gerado via Opura Financial Suite.', pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });

        doc.save(`${options.fileName}.pdf`);
    },

    generateClosingExcel(rows: ClosingExportRow[], options: { fileName: string }) {
        const exportData = rows.map(r => ({
            'Centro de Custo': r.centroCusto,
            'Títulos': r.titulos,
            'Previsto': r.previsto,
            'Pago': r.pago,
            'Em aberto': r.emAberto,
        }));
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Fechamento");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, `${options.fileName}.xlsx`);
    },

    generateReceiptPDF(installment: PaymentInstallment & { clientName?: string; propertyName?: string; paymentDate?: string }, settings: ProjectSettings, organization: Pick<Organization, 'name'> & Partial<Organization> | undefined) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const fmtPrice = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

        // Header
        doc.setFillColor(16, 185, 129); // Emerald 500
        doc.rect(0, 0, pageWidth, 30, 'F');

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(24);
        doc.setFont('helvetica', 'bold');
        doc.text('RECIBO DE PAGAMENTO', pageWidth / 2, 20, { align: 'center' });

        // Body
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'normal');

        const margin = 20;
        let y = 50;

        doc.setFont('helvetica', 'bold');
        doc.text('NÚMERO DO RECIBO:', margin, y);
        doc.setFont('helvetica', 'normal');
        doc.text(`#${(installment.id || '').substring(0, 8).toUpperCase()}`, margin + 50, y);

        y += 15;
        doc.setFont('helvetica', 'bold');
        doc.text('VALOR:', margin, y);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.text(fmtPrice(installment.value), margin + 50, y);

        y += 20;
        doc.setFontSize(12);
        doc.setFont('helvetica', 'normal');
        // Imóvel só quando existe: no portal por link `settings.name` é undefined
        // e o recibo saía "do imóvel undefined" (27/09/2026).
        const imovel = installment.propertyName || settings?.name;
        const text = `Recebemos de ${installment.clientName || 'Cliente'}, a importância de ${fmtPrice(installment.value)}, referente a ${installment.description}${imovel ? ` do imóvel ${imovel}` : ''}.`;
        const splitText = doc.splitTextToSize(text, pageWidth - (margin * 2));
        doc.text(splitText, margin, y);

        y += 30;
        // 'YYYY-MM-DD' formatado por string: `new Date('2026-09-09')` é UTC e cai
        // no dia 08 em Brasília. Sem data de pagamento, a de hoje (como antes).
        const pago = installment.paymentDate?.slice(0, 10);
        const dataPagamento = pago && /^\d{4}-\d{2}-\d{2}$/.test(pago)
            ? pago.split('-').reverse().join('/')
            : new Date().toLocaleDateString('pt-BR');
        doc.text(`Data do Pagamento: ${dataPagamento}`, margin, y);

        y += 40;
        // Signature line
        doc.line(pageWidth / 2 - 40, y, pageWidth / 2 + 40, y);
        doc.setFontSize(10);
        doc.text(organization?.name || 'OPURA', pageWidth / 2, y + 5, { align: 'center' });
        doc.setFontSize(8);
        doc.text(organization?.cnpj || '', pageWidth / 2, y + 10, { align: 'center' });

        // Footer
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('Esse recibo é gerado eletronicamente via Opura Suite.', pageWidth / 2, doc.internal.pageSize.getHeight() - 15, { align: 'center' });

        doc.save(`Recibo_${(installment.id || '').substring(0, 8)}.pdf`);
    },

    generatePropertyContractPDF(deal: PropertyDeal & { client_name?: string; property_name?: string }, settings: ProjectSettings, organization: Organization | undefined) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const margin = 20;
        let y = 40;

        const fmtPrice = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

        // Professional Header
        doc.setFillColor(30, 41, 59); // Slate 800
        doc.rect(0, 0, pageWidth, 30, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18);
        doc.setFont('helvetica', 'bold');
        doc.text(`CONTRATO DE ${deal.type === 'SALE' ? 'COMPRA E VENDA' : 'LOCAÇÃO'} DE IMÓVEL`, pageWidth / 2, 20, { align: 'center' });

        doc.setTextColor(0, 0, 0);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');

        const addSection = (title: string, content: string) => {
            doc.setFont('helvetica', 'bold');
            doc.text(title, margin, y);
            y += 7;
            doc.setFont('helvetica', 'normal');
            const lines = doc.splitTextToSize(content, pageWidth - (margin * 2));
            doc.text(lines, margin, y);
            y += (lines.length * 5) + 10;
        };

        // 1. Identification
        addSection('1. DAS PARTES',
            `VENDEDOR/LOCADOR: ${organization?.name || 'OPURA'}, inscrito no CNPJ sob nº ${organization?.cnpj || '...'}, com sede em ${organization?.address?.city || 'Brasil'}.\n` +
            `COMPRADOR/LOCATÁRIO: ${deal.client_name || 'CLIENTE'}, inscrito no CPF/CNPJ sob nº ..., residente e domiciliado em ...`
        );

        // 2. Object
        addSection('2. DO OBJETO',
            `O presente contrato tem por objeto o imóvel ${deal.property_name || 'UNIDADE'}, localizado em ${settings.location || 'Endereço do Projeto'}, com área de ${settings.area || '...'} m².`
        );

        // 3. Price and Payment
        addSection('3. DO PREÇO E FORMA DE PAGAMENTO',
            `O valor total da negociação é de ${fmtPrice(deal.value || 0)}. O pagamento será realizado da seguinte forma: ${deal.payment_method || 'Parcelado'}, em ${deal.installments || 1} parcelas.`
        );

        // 4. General Clauses
        addSection('4. DAS CLÁUSULAS GERAIS',
            `O presente instrumento é regido pelas leis vigentes na República Federativa do Brasil. As partes elegem o foro da comarca de ${organization?.address?.city || 'sua cidade'} para dirimir quaisquer dúvidas oriundas deste contrato.`
        );

        y += 20;
        // Signature
        doc.line(margin, y, margin + 70, y);
        doc.text('REPRESENTANTE LEGAL', margin, y + 5);

        doc.line(pageWidth - margin - 70, y, pageWidth - margin, y);
        doc.text('CLIENTE / CONTRATANTE', pageWidth - margin - 70, y + 5);

        // Footer
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(`Documento gerado eletronicamente em ${new Date().toLocaleDateString('pt-BR')}`, pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });

        doc.save(`Contrato_${deal.type}_${(deal.id || '').substring(0, 8)}.pdf`);
    },

    async generatePDF(budget: BudgetEntry[], settings: ProjectSettings, options: { organization?: Organization; fileName: string; showNatureBreakdown?: boolean; auxiliaryItems?: Map<string, SinapiItem> }, type: 'ANALYTIC' | 'SYNTHETIC' | 'INPUTS') {
        const doc = new jsPDF('p', 'mm', 'a4');
        const pageWidth = doc.internal.pageSize.getWidth();
        const primaryColor: [number, number, number] = [30, 64, 175]; // Blue 800

        let currentY = 15;

        // Calculate Totals Early
        const calculateItemsTotal = (items: BudgetEntry[]) => {
            return items.reduce((acc, item) => {
                const price = item.sinapiItem?.price || 0;
                const quantity = item.quantity || 0;
                const bdi = item.bdi ?? (settings.bdi || 0);
                return acc + (quantity * price * (1 + bdi / 100));
            }, 0);
        };
        const totalGlobal = calculateItemsTotal(budget);
        const fmtMoney = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
        const cleanLabel = (label: string) => label.replace(/^\d+(\.\d+)*\.\s*/, '');

        // 1. Top Header (Logo & Identification)
        if (options.organization?.logoUrl) {
            try {
                const base64 = await this.urlToBase64(options.organization.logoUrl);
                doc.addImage(base64, 'JPEG', 15, currentY, 22, 14, undefined, 'FAST');
            } catch (e) { console.warn("Failed to add logo to PDF", e); }
        }

        doc.setTextColor(31, 41, 55);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        const orgName = (options.organization?.name || settings.name).toUpperCase();
        doc.text(orgName, options.organization?.logoUrl ? 42 : 15, currentY + 4);

        doc.setFontSize(7);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(107, 114, 128);
        if (options.organization?.cnpj) {
            doc.text(`CNPJ: ${options.organization.cnpj}`, options.organization?.logoUrl ? 42 : 15, currentY + 8);
        }
        doc.text(`Gerado via Opura em ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`, options.organization?.logoUrl ? 42 : 15, currentY + 12);

        // Total Global box
        doc.setFillColor(243, 244, 246);
        doc.roundedRect(pageWidth - 75, currentY, 60, 16, 1.5, 1.5, 'F');
        doc.setTextColor(107, 114, 128);
        doc.setFontSize(6);
        doc.setFont('helvetica', 'bold');
        doc.text('VALOR TOTAL ESTIMADO', pageWidth - 70, currentY + 5);
        doc.setTextColor(17, 24, 39);
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.text(fmtMoney(totalGlobal), pageWidth - 70, currentY + 11);

        currentY += 20;
        doc.setDrawColor(229, 231, 235);
        doc.line(15, currentY, pageWidth - 15, currentY);
        currentY += 5;

        // 2. Project Context Table
        const projectInfo = [
            ['CLIENTE:', settings.client || '—', 'BASE REFERÊNCIA:', settings.database || 'SINAPI'],
            ['LOCAL:', settings.location || '—', 'DATA REFERÊNCIA:', settings.referenceMonth || '—'],
            ['CIDADE/ESTADO:', `${settings.city || '—'} / ${settings.state || '—'}`, 'ENCARGOS:', settings.socialChargesMode || '—'],
            ['ÁREA TOTAL:', `${settings.area || 0} m²`, 'BDI (GLOBAL):', `${settings.bdi || 0}%`]
        ];

        autoTable(doc, {
            startY: currentY,
            body: projectInfo,
            theme: 'plain',
            styles: { fontSize: 7, cellPadding: 1, textColor: [55, 65, 81] },
            columnStyles: {
                0: { fontStyle: 'bold', textColor: [107, 114, 128], cellWidth: 25 },
                1: { cellWidth: 75 },
                2: { fontStyle: 'bold', textColor: [107, 114, 128], cellWidth: 30 },
                3: {}
            },
            margin: { left: 15 }
        });

        currentY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 8;

        // 3. Build Table Structure
        const head = [['Item', 'Base', 'Código', 'Descrição', 'Unid', 'Qtd', 'Unitário', 'Total', 'Classe', 'Memória']];
        const rawRows: PdfRow[] = [];

        if (type === 'INPUTS') {
            budget.forEach((item, i) => {
                rawRows.push(makePdfRow([
                    (i + 1).toString(),
                    item.sinapiItem?.isOverride ? 'PRÓP.' : 'SINAPI',
                    item.sinapiItem?.code || '-',
                    item.sinapiItem?.description || 'Item sem descrição',
                    item.sinapiItem?.unit || '-',
                    item.quantity.toLocaleString('pt-BR'),
                    new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(item.sinapiItem?.price || 0),
                    new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(item.quantity * (item.sinapiItem?.price || 0)),
                    item.precisionClass || '-',
                    hasBudgetCalculationMemory(item) ? 'Sim' : 'Pendente'
                ], 'ITEM'));
            });
        } else {
            (settings.wbs || []).forEach((group, gIndex) => {
                const gCode = String(gIndex + 1).padStart(2, '0');
                const groupItems = budget.filter(b => b.group === group.name);
                const gTotal = calculateItemsTotal(groupItems);

                rawRows.push(makePdfRow([gCode, '', '', cleanLabel(group.name).toUpperCase(), '', '', '', fmtMoney(gTotal), '', ''], 'GROUP'));

                (group.phases || []).forEach((phase, pIndex) => {
                    const pCode = `${gCode}.${String(pIndex + 1).padStart(2, '0')}`;
                    const phaseItems = budget.filter(b => b.group === group.name && b.phase === phase.name);
                    const pTotal = calculateItemsTotal(phaseItems);

                    rawRows.push(makePdfRow([pCode, '', '', cleanLabel(phase.name).toUpperCase(), '', '', '', fmtMoney(pTotal), '', ''], 'PHASE'));

                    (phase.subPhases || []).forEach((subPhase, spIndex) => {
                        const spCode = `${pCode}.${String(spIndex + 1).padStart(2, '0')}`;
                        const items = budget.filter(b => b.group === group.name && b.phase === phase.name && b.subPhase === subPhase);
                        const spTotal = calculateItemsTotal(items);

                        rawRows.push(makePdfRow([spCode, '', '', cleanLabel(subPhase).toUpperCase(), '', '', '', fmtMoney(spTotal), '', ''], 'SUBPHASE'));

                        items.forEach((item, iIdx) => {
                            const itemBdi = item.bdi ?? (settings.bdi || 0);
                            const basePrice = item.sinapiItem?.price || 0;
                            const finalTotal = item.quantity * basePrice * (1 + itemBdi / 100);

                            rawRows.push(makePdfRow([
                                `${spCode}.${String(iIdx + 1).padStart(2, '0')}`,
                                item.sinapiItem?.isOverride ? 'PRÓP.' : 'SINAPI',
                                item.sinapiItem?.code || '-',
                                item.sinapiItem?.description || 'Sem descrição',
                                item.sinapiItem?.unit || '-',
                                item.quantity.toLocaleString('pt-BR'),
                                new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(basePrice),
                                new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(finalTotal),
                                item.precisionClass || '-',
                                hasBudgetCalculationMemory(item) ? 'Sim' : 'Pendente'
                            ], 'ITEM'));
                        });
                    });
                });
            });
        }

        autoTable(doc, {
            startY: currentY,
            head: head,
            body: rawRows,
            theme: 'grid',
            headStyles: { fillColor: [37, 99, 235], fontSize: 7, fontStyle: 'bold', halign: 'center', textColor: [255, 255, 255] },
            styles: { fontSize: 6, cellPadding: 1.2, font: 'helvetica' },
            columnStyles: {
                0: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
                1: { cellWidth: 12, halign: 'center' },
                2: { cellWidth: 14, halign: 'center' },
                3: { cellWidth: 'auto' },
                4: { cellWidth: 8, halign: 'center' },
                5: { cellWidth: 12, halign: 'center' },
                6: { cellWidth: 16, halign: 'right' },
                7: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
                8: { cellWidth: 10, halign: 'center' },
                9: { cellWidth: 14, halign: 'center' }
            },
            didParseCell: (data) => {
                const rowType = (data.row.raw as PdfRow).rowType;
                if (rowType === 'GROUP') {
                    data.cell.styles.fillColor = [30, 58, 138]; // Slate 800 equiv
                    data.cell.styles.textColor = [255, 255, 255];
                    data.cell.styles.fontStyle = 'bold';
                } else if (rowType === 'PHASE') {
                    data.cell.styles.fillColor = [243, 244, 246]; // Gray 100
                    data.cell.styles.textColor = [31, 41, 55];
                    data.cell.styles.fontStyle = 'bold';
                } else if (rowType === 'SUBPHASE') {
                    data.cell.styles.fillColor = [255, 255, 255];
                    data.cell.styles.textColor = [75, 85, 99];
                    data.cell.styles.fontStyle = 'bold';
                }
            }
        });

        // Footer page numbers
        const totalPages = doc.getNumberOfPages();
        for (let i = 1; i <= totalPages; i++) {
            doc.setPage(i);
            doc.setFontSize(6);
            doc.setTextColor(156, 163, 175);
            doc.text(`Página ${i} de ${totalPages}`, pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });
        }

        doc.save(`${options.fileName}.pdf`);
    },

    generateExcel(budget: BudgetEntry[], settings: ProjectSettings, options: { organization?: Organization; fileName: string; showNatureBreakdown?: boolean; auxiliaryItems?: Map<string, SinapiItem> }, type: 'ANALYTIC' | 'SYNTHETIC' | 'INPUTS') {
        const excelRows: Record<string, string | number>[] = [];
        
        const calculateItemsTotal = (items: BudgetEntry[]) => {
            return items.reduce((acc, item) => {
                const price = item.sinapiItem?.price || 0;
                const quantity = item.quantity || 0;
                const bdi = item.bdi ?? (settings.bdi || 0);
                return acc + (quantity * price * (1 + bdi / 100));
            }, 0);
        };
        const cleanLabel = (label: string) => label.replace(/^\d+(\.\d+)*\.\s*/, '');

        if (type === 'INPUTS') {
            budget.forEach((item, i) => {
                excelRows.push({
                    'Item': i + 1,
                    'Fonte': item.sinapiItem?.isOverride ? 'PRÓPRIA' : 'SINAPI',
                    'Código': item.sinapiItem?.code || '',
                    'Descrição': item.sinapiItem?.description || '',
                    'Unidade': item.sinapiItem?.unit || '',
                    'Quantidade': item.quantity,
                    'Preço Unitário (R$)': item.sinapiItem?.price || 0,
                    'Total (R$)': item.quantity * (item.sinapiItem?.price || 0),
                    ...buildBudgetTechnicalExcelFields(item)
                });
            });
        } else {
            (settings.wbs || []).forEach((group, gIndex) => {
                const gCode = String(gIndex + 1).padStart(2, '0');
                const gTotal = calculateItemsTotal(budget.filter(b => b.group === group.name));
                
                excelRows.push({
                    'Item': gCode,
                    'Descrição': cleanLabel(group.name).toUpperCase(),
                    'Total (R$)': gTotal
                });

                (group.phases || []).forEach((phase, pIndex) => {
                    const pCode = `${gCode}.${String(pIndex + 1).padStart(2, '0')}`;
                    const pTotal = calculateItemsTotal(budget.filter(b => b.group === group.name && b.phase === phase.name));
                    
                    excelRows.push({
                        'Item': pCode,
                        'Descrição': `  ${cleanLabel(phase.name).toUpperCase()}`,
                        'Total (R$)': pTotal
                    });

                    (phase.subPhases || []).forEach((subPhase, spIndex) => {
                        const spCode = `${pCode}.${String(spIndex + 1).padStart(2, '0')}`;
                        const items = budget.filter(b => b.group === group.name && b.phase === phase.name && b.subPhase === subPhase);
                        const spTotal = calculateItemsTotal(items);
                        
                        excelRows.push({
                            'Item': spCode,
                            'Descrição': `    ${cleanLabel(subPhase).toUpperCase()}`,
                            'Total (R$)': spTotal
                        });

                        items.forEach((item, iIdx) => {
                            const itemBdi = item.bdi ?? (settings.bdi || 0);
                            const basePrice = item.sinapiItem?.price || 0;
                            const finalTotal = item.quantity * basePrice * (1 + itemBdi / 100);
                            
                            excelRows.push({
                                'Item': `${spCode}.${String(iIdx + 1).padStart(2, '0')}`,
                                'Fonte': item.sinapiItem?.isOverride ? 'PRÓPRIA' : 'SINAPI',
                                'Código': item.sinapiItem?.code || '',
                                'Descrição': `      ${item.sinapiItem?.description || ''}`,
                                'Unidade': item.sinapiItem?.unit || '',
                                'Quantidade': item.quantity,
                                'Preço Unitário (R$)': basePrice,
                                'Total (R$)': finalTotal,
                                ...buildBudgetTechnicalExcelFields(item)
                            });
                        });
                    });
                });
            });
        }

        const ws = XLSX.utils.json_to_sheet(excelRows);
        
        // Basic column width formatting
        const wscols = [
            { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 60 }, { wch: 8 }, { wch: 12 }, { wch: 15 }, { wch: 15 },
            { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 22 }, { wch: 28 }, { wch: 18 }, { wch: 28 }, { wch: 18 },
            { wch: 45 }, { wch: 18 }, { wch: 22 }, { wch: 14 }, { wch: 35 }, { wch: 40 }, { wch: 35 }
        ];
        ws['!cols'] = wscols;

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Orçamento");
        XLSX.writeFile(wb, `${options.fileName}.xlsx`);
    },

    downloadCostCenterTemplate() {
        const dataSheet = XLSX.utils.aoa_to_sheet([
            ['Código', 'Nome'],
            ['CC-001', 'Administração'],
            ['CC-002', 'Obras - Torre A'],
            ['CC-003', 'Infraestrutura'],
        ]);
        dataSheet['!cols'] = [{ wch: 15 }, { wch: 45 }];

        // highlight header row
        ['A1', 'B1'].forEach(cell => {
            if (!dataSheet[cell]) return;
            dataSheet[cell].s = { font: { bold: true }, fill: { fgColor: { rgb: 'DBEAFE' } } };
        });

        const instructionsSheet = XLSX.utils.aoa_to_sheet([
            ['INSTRUÇÕES DE IMPORTAÇÃO — PLANO DE CONTAS'],
            [''],
            ['• Não remova ou renomeie as colunas da aba "Plano de Contas".'],
            ['• A coluna "Nome" é obrigatória.'],
            ['• A coluna "Código" é opcional, mas recomendada para identificação única.'],
            ['• Remova as linhas de exemplo antes de importar.'],
            ['• Salve o arquivo no formato .xlsx ou .csv antes de importar.'],
        ]);
        instructionsSheet['!cols'] = [{ wch: 70 }];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, dataSheet, 'Plano de Contas');
        XLSX.utils.book_append_sheet(wb, instructionsSheet, 'Instruções');

        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, 'template_plano_de_contas.xlsx');
    },

    exportCostCenters(items: { name: string; code?: string }[]) {
        const exportData = items.map(item => ({
            'Código': item.code || '',
            'Nome': item.name,
        }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        ws['!cols'] = [{ wch: 15 }, { wch: 45 }];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Plano de Contas');

        const date = new Date().toISOString().slice(0, 10);
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, `plano_de_contas_${date}.xlsx`);
    },

    downloadCostCenterV2Template() {
        const dataSheet = XLSX.utils.aoa_to_sheet([
            ['Grupo', 'Centro de custo', 'Descrição'],
            ['Administrativo', '', 'Grupo administrativo (deixe "Centro de custo" vazio para criar só o grupo)'],
            ['Administrativo', 'Recursos Humanos', 'Departamento de RH'],
            ['Obras', 'Torre A', ''],
        ]);
        dataSheet['!cols'] = [{ wch: 28 }, { wch: 28 }, { wch: 45 }];

        ['A1', 'B1', 'C1'].forEach(cell => {
            if (!dataSheet[cell]) return;
            dataSheet[cell].s = { font: { bold: true }, fill: { fgColor: { rgb: 'DBEAFE' } } };
        });

        const instructionsSheet = XLSX.utils.aoa_to_sheet([
            ['INSTRUÇÕES DE IMPORTAÇÃO — CENTRO DE CUSTO'],
            [''],
            ['• Não remova ou renomeie as colunas da aba "Centro de Custo".'],
            ['• Preencha "Grupo" e deixe "Centro de custo" vazio para criar só o grupo (nível 1).'],
            ['• Preencha os dois para criar um subgrupo dentro do grupo (nível 2).'],
            ['• O código (001, 002...) é gerado automaticamente — não é preciso informar.'],
            ['• Remova as linhas de exemplo antes de importar.'],
            ['• Salve o arquivo no formato .xlsx ou .csv antes de importar.'],
        ]);
        instructionsSheet['!cols'] = [{ wch: 70 }];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, dataSheet, 'Centro de Custo');
        XLSX.utils.book_append_sheet(wb, instructionsSheet, 'Instruções');

        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, 'template_centro_de_custo.xlsx');
    },

    exportCostCentersV2(items: { code: string; name: string; description?: string | null; groupName?: string }[]) {
        const exportData = items.map(item => ({
            'Código': item.code,
            'Grupo': item.groupName || '',
            'Centro de custo': item.groupName ? item.name : '',
            'Descrição': item.description || '',
        }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        ws['!cols'] = [{ wch: 10 }, { wch: 28 }, { wch: 28 }, { wch: 45 }];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Centro de Custo');

        const date = new Date().toISOString().slice(0, 10);
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        saveAs(blob, `centro_de_custo_${date}.xlsx`);
    },

    async urlToBase64(url: string): Promise<string> {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'Anonymous';
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0);
                resolve(canvas.toDataURL('image/jpeg', 0.8));
            };
            img.onerror = (e) => reject(e);
            img.src = url;
        });
    },

    async generateContractFinancialReportPDF(
        contract: Contract,
        items: ContractItem[],
        measurements: ContractMeasurement[],
        addendums: ContractAddendum[],
        organization: Organization | undefined,
        projectSettings: ProjectSettings
    ) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const primaryColor: [number, number, number] = [30, 41, 59]; // Slate 800

        // Header
        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.rect(0, 0, pageWidth, 40, 'F');

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18);
        doc.setFont('helvetica', 'bold');
        doc.text('DOSSIÊ DE CONTROLE CONTRATUAL', 15, 20);

        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(`${organization?.name || 'OPURA'} | CNPJ: ${organization?.cnpj || '-'}`, 15, 28);
        doc.text(`Gerado em: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`, 15, 33);

        // Project & Contract Basic Info
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text('1. IDENTIFICAÇÃO', 15, 55);

        const projectInfo = [
            ['Obra:', projectSettings.name],
            ['Contrato:', `${contract.number} - ${contract.title}`],
            ['Tipo/Natureza:', `${contract.contract_type} - ${contract.nature}`],
            ['Vigência:', `${new Date(contract.start_date ?? '').toLocaleDateString()} a ${new Date(contract.end_date ?? '').toLocaleDateString()}`]
        ];

        autoTable(doc, {
            startY: 60,
            body: projectInfo,
            theme: 'plain',
            styles: { fontSize: 9, cellPadding: 1 },
            columnStyles: { 0: { fontStyle: 'bold', cellWidth: 40 } }
        });

        // Financial Summary
        const summaryY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15;
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text('2. RESUMO FINANCEIRO', 15, summaryY);

        const totalMeasured = measurements.reduce((sum, m) => sum + (m.total_value || 0), 0);
        const totalAddendums = addendums.filter(a => a.status === 'Aprovado').reduce((sum, a) => sum + (a.value_impact || 0), 0);
        const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

        const summaryData = [
            ['Valor Original:', fmt(contract.original_value)],
            ['Total em Aditivos:', fmt(totalAddendums)],
            ['Valor Atualizado:', fmt(contract.current_value)],
            ['Total Medido:', fmt(totalMeasured)],
            ['Saldo a Medir:', fmt(contract.current_value - totalMeasured)]
        ];

        autoTable(doc, {
            startY: summaryY + 5,
            body: summaryData,
            theme: 'striped',
            styles: { fontSize: 10 },
            columnStyles: { 0: { fontStyle: 'bold', cellWidth: 50 }, 1: { halign: 'right' } }
        });

        // Measurements Table
        const measurementsY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15;
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text('3. HISTÓRICO DE MEDIÇÕES', 15, measurementsY);

        const measurementRows = measurements.length > 0
            ? measurements.map(m => [
                m.number,
                `${new Date(m.period_start).toLocaleDateString()} - ${new Date(m.period_end).toLocaleDateString()}`,
                m.status.toUpperCase(),
                fmt(m.total_value),
                fmt(m.retention_value),
                fmt(m.net_value)
            ])
            : [['-', 'Sem medições registradas', '-', '-', '-', '-']];

        autoTable(doc, {
            startY: measurementsY + 5,
            head: [['Nº', 'Período', 'Status', 'Bruto', 'Retenção', 'Líquido']],
            body: measurementRows,
            theme: 'grid',
            headStyles: { fillColor: primaryColor, fontSize: 8 },
            styles: { fontSize: 8 }
        });

        // Addendums Table (if any)
        if (addendums.length > 0) {
            const addendumsY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15;
            doc.setFontSize(12);
            doc.setFont('helvetica', 'bold');
            doc.text('4. ADITIVOS CONTRATUAIS', 15, addendumsY);

            const addendumRows = addendums.map(a => [
                a.number,
                a.type,
                a.description,
                fmt(a.value_impact),
                a.status.toUpperCase()
            ]);

            autoTable(doc, {
                startY: addendumsY + 5,
                head: [['Nº', 'Tipo', 'Descrição', 'Impacto', 'Status']],
                body: addendumRows,
                theme: 'grid',
                headStyles: { fillColor: [100, 116, 139], fontSize: 8 },
                styles: { fontSize: 8 }
            });
        }

        // 5. Photo Annex
        const allPhotos: { url: string; itemName: string; measurementNumber: number; date: string; qty: number }[] = [];

        measurements.forEach(m => {
            type MeasurementItem = { attachment_urls?: string[]; contract_item_description?: string; quantity_executed: number };
            const mItems: MeasurementItem[] = ((m as ContractMeasurement & { items?: MeasurementItem[] }).items) || [];
            mItems.forEach(mi => {
                const urls = mi.attachment_urls || [];
                urls.forEach((url: string) => {
                    if (!url.match(/\.(mp4|webm|ogg)$/i)) {
                        allPhotos.push({
                            url,
                            itemName: mi.contract_item_description || 'Item',
                            measurementNumber: m.number,
                            date: new Date(m.measurement_date).toLocaleDateString(),
                            qty: mi.quantity_executed
                        });
                    }
                });
            });
        });

        if (allPhotos.length > 0) {
            doc.addPage();

            // Header for Annex
            doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.rect(0, 0, pageWidth, 30, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(16);
            doc.setFont('helvetica', 'bold');
            doc.text('ANEXO FOTOGRÁFICO DE EVIDÊNCIAS', pageWidth / 2, 20, { align: 'center' });

            let photoY = 45;
            const photosPerRow = 2;
            const photoWidth = (pageWidth - 45) / photosPerRow;
            const photoHeight = photoWidth * 0.75;
            const marginX = 15;

            for (let i = 0; i < allPhotos.length; i++) {
                const photo = allPhotos[i];
                const col = i % photosPerRow;
                const xPos = marginX + col * (photoWidth + 15);

                if (i > 0 && col === 0) {
                    photoY += photoHeight + 35;
                }

                // Check if we need a new page
                if (photoY + photoHeight + 30 > doc.internal.pageSize.getHeight()) {
                    doc.addPage();
                    photoY = 20;
                }

                try {
                    // Evidência mora no bucket `documents` (privado): a imagem só
                    // carrega por URL assinada. URL externa volta como está.
                    // Import dinâmico: este módulo não arrasta o cliente do Supabase.
                    const { urlAssinada, BUCKET_DOCUMENTOS } = await import('../lib/storageAssinado');
                    const src = (await urlAssinada(BUCKET_DOCUMENTOS, photo.url)) ?? photo.url;
                    const base64 = await this.urlToBase64(src);
                    doc.addImage(base64, 'JPEG', xPos, photoY, photoWidth, photoHeight);

                    // Legend
                    doc.setTextColor(50, 50, 50);
                    doc.setFontSize(7);
                    doc.setFont('helvetica', 'bold');
                    doc.text(photo.itemName.toUpperCase(), xPos, photoY + photoHeight + 5, { maxWidth: photoWidth });

                    doc.setFont('helvetica', 'normal');
                    doc.setTextColor(100, 100, 100);
                    doc.text(`Medição #${photo.measurementNumber} - ${photo.date}`, xPos, photoY + photoHeight + 10);
                    doc.text(`Qtd. Executada: ${photo.qty.toLocaleString()}`, xPos, photoY + photoHeight + 14);
                } catch (err) {
                    console.error("Error adding image to PDF:", err);
                    doc.rect(xPos, photoY, photoWidth, photoHeight);
                    doc.setFontSize(8);
                    doc.text('Erro ao carregar imagem', xPos + photoWidth / 2, photoY + photoHeight / 2, { align: 'center' });
                }
            }
        }

        // Footer
        const finalY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 20;
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('Este documento é um relatório gerencial emitido via plataforma Opura.', pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });

        doc.save(`Relatorio_Contrato_${contract.number}_${contract.title.replace(/\s+/g, '_')}.pdf`);
    },

    async generateServiceContractPDF(
        contract: Contract & { supplier?: { name: string }; supplierName?: string },
        items: ContractItem[],
        organization: Organization | undefined,
        projectSettings: ProjectSettings
    ): Promise<{ blob: Blob; fileName: string }> {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const margin = 20;
        let y = 40;

        const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

        // Header
        doc.setFillColor(30, 41, 59); // Slate 800
        doc.rect(0, 0, pageWidth, 35, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18);
        doc.setFont('helvetica', 'bold');
        doc.text('CONTRATO DE PRESTAÇÃO DE SERVIÇOS', pageWidth / 2, 22, { align: 'center' });

        doc.setTextColor(0, 0, 0);
        doc.setFontSize(10);

        const addSection = (title: string, content: string) => {
            doc.setFont('helvetica', 'bold');
            doc.text(title, margin, y);
            y += 6;
            doc.setFont('helvetica', 'normal');
            const lines = doc.splitTextToSize(content, pageWidth - (margin * 2));
            doc.text(lines, margin, y);
            y += (lines.length * 5) + 8;

            if (y > 270) {
                doc.addPage();
                y = 20;
            }
        };

        // 1. Partes
        const contractorInfo = `${organization?.name || 'OPURA'}, inscrito no CNPJ sob nº ${organization?.cnpj || '-'}, com sede em ${organization?.address?.city || '-'}, aqui denominada CONTRATANTE.`;
        const contractedInfo = `${contract.supplier?.name || contract.supplierName || 'CONTRATADO'}, aqui denominada CONTRATADA.`;
        addSection('1. DAS PARTES', contractorInfo + '\n' + contractedInfo);

        // 2. Objeto
        addSection('2. DO OBJETO', `O presente contrato tem por objeto a execução de ${contract.title} na obra ${projectSettings.name}, localizada em ${projectSettings.location}.`);

        // 3. Itens e Valores
        doc.setFont('helvetica', 'bold');
        doc.text('3. DOS ITENS E VALORES', margin, y);
        y += 5;

        const tableBody = items.map(item => [
            item.description,
            item.unit,
            item.quantity.toLocaleString(),
            fmt(item.unit_price),
            fmt(item.total_price)
        ]);

        autoTable(doc, {
            startY: y,
            head: [['Descrição', 'Unid', 'Qtd', 'Unitário', 'Total']],
            body: tableBody,
            theme: 'grid',
            headStyles: { fillColor: [71, 85, 105] },
            styles: { fontSize: 8 },
            margin: { left: margin, right: margin }
        });

        y = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 12;

        // 4. Pagamento
        addSection('4. DO PAGAMENTO', `O valor total deste contrato é de ${fmt(contract.original_value)}. O pagamento será realizado via ${contract.payment_method || 'A combinar'}, em ${contract.payment_installments || 1} parcela(s)${contract.payment_days ? `, com prazo de ${contract.payment_days} dias` : ''}.`);

        // 5. Vigência
        addSection('5. DA VIGÊNCIA', `O presente contrato terá vigência de ${new Date(contract.start_date ?? '').toLocaleDateString()} a ${new Date(contract.end_date ?? '').toLocaleDateString()}.`);

        // 6. Foro
        addSection('6. DO FORO', `As partes elegem o foro da comarca de ${organization?.address?.city || 'Brasil'} para dirimir quaisquer dúvidas oriundas deste contrato.`);

        // Signatures
        y += 20;
        if (y > 250) { doc.addPage(); y = 40; }

        doc.line(margin, y, margin + 70, y);
        doc.setFontSize(8);
        doc.text('CONTRATANTE', margin, y + 5);
        doc.text(organization?.name || '', margin, y + 9);

        doc.line(pageWidth - margin - 70, y, pageWidth - margin, y);
        doc.text('CONTRATADA', pageWidth - margin - 70, y + 5);
        doc.text(contract.supplier?.name || contract.supplierName || '', pageWidth - margin - 70, y + 9);

        // Baixa E devolve o arquivo: a aba Emissão grava o mesmo PDF como versão
        // (origem SISTEMA) — docs/planos/2026-10-04-gerar-pelo-modelo-versao-pdf.md
        const fileName = `Contrato_${contract.number}_${contract.title.replace(/\s+/g, '_')}.pdf`;
        doc.save(fileName);
        return { blob: doc.output('blob'), fileName };
    },

    generateMilestoneReport(settings: ProjectSettings, curveData: SCurveRow[], totalValue: number) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const primaryColor: [number, number, number] = [79, 70, 229]; // Indigo 600

        // Header
        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.rect(0, 0, pageWidth, 40, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(22);
        doc.setFont('helvetica', 'bold');
        doc.text('CRONOGRAMA DE MILESTONES', 15, 25);
        doc.setFontSize(10);
        doc.text(`Obra: ${settings.name} | Gerado em: ${new Date().toLocaleDateString('pt-BR')}`, 15, 33);

        // Summary Info
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(12);
        doc.text('RESUMO DO CRONOGRAMA FINANCEIRO', 15, 55);

        const summary = [
            ['Padrão Construtivo:', settings.standard],
            ['Área Total:', `${settings.area} m²`],
            ['Valor Total de VGV Estimado:', new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totalValue)],
            ['Referência de Custo:', settings.referenceMonth]
        ];

        autoTable(doc, {
            startY: 60,
            body: summary,
            theme: 'plain',
            styles: { fontSize: 10 },
            columnStyles: { 0: { fontStyle: 'bold', cellWidth: 60 } }
        });

        // Milestones Table
        const milestones = curveData.filter((_, i) => i % 3 === 0 || i === curveData.length - 1);
        const tableBody = milestones.map((m, idx) => [
            `M-0${idx + 1}`,
            `Final do Mês ${m.month}`,
            new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(m.periodic),
            `${((m.periodic / totalValue) * 100).toFixed(1)}%`,
            'Mediante Medição'
        ]);

        autoTable(doc, {
            startY: (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15,
            head: [['REF', 'MARCO DE MEDIÇÃO', 'VALOR ESTIMADO', '% DO TOTAL', 'STATUS']],
            body: tableBody,
            theme: 'grid',
            headStyles: { fillColor: primaryColor, fontSize: 10, halign: 'center' },
            styles: { fontSize: 9, halign: 'center' },
            columnStyles: { 1: { halign: 'left' }, 2: { halign: 'right' } }
        });

        // Footer
        const finalY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 20;
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('Este documento é uma projeção financeira baseada em modelos estatísticos de Curva S.', pageWidth / 2, doc.internal.pageSize.getHeight() - 15, { align: 'center' });

        doc.save(`Milestones_${settings.name.replace(/\s+/g, '_')}.pdf`);
    },

    generateCompleteParametricPDF(
        settings: ProjectSettings,
        financialData: { totalValue: number; items: BudgetEntry[]; baseCub: number },
        simulation: { bdi: number; profit: number; costPerM2: number; kFactor: number; bdiComposition: { profit: number; admin: number; taxes: number; risk: number; insurance?: number; guarantee?: number } },
        quantitativeItems: BudgetEntry[],
        sCurveData: SCurveRow[],
        milestones: MilestoneRow[],
        intelData: { historicalData: HistoricalDataRow[]; regionalData: RegionalDataRow[]; sensitivity: SensitivityData; comparison: ComparisonData | null }
    ) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
        const primaryColor: [number, number, number] = [37, 99, 235]; // Blue 600

        // 1. Header & Cover Info
        doc.setFillColor(37, 99, 235);
        doc.rect(0, 0, pageWidth, 50, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(24);
        doc.setFont('helvetica', 'bold');
        doc.text('ESTUDO TÉCNICO DE VIABILIDADE', 15, 30);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(`PROJETO: ${settings.name.toUpperCase()} | GERADO EM: ${new Date().toLocaleDateString('pt-BR')}`, 15, 40);

        // 2. Project Data Section
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text('1. DADOS DO PROJETO E REFERÊNCIA', 15, 65);

        const projectData = [
            ['Padrão CUB:', settings.standard, 'Localização:', `${settings.location} - ${settings.city || ''}`],
            ['Área Total:', `${settings.area} m²`, 'Mês Referência:', settings.referenceMonth || 'Atual'],
            ['Fator K:', `x${simulation.kFactor.toFixed(2)}`, 'CUB Base:', fmt(financialData.baseCub)]
        ];

        autoTable(doc, {
            startY: 70,
            body: projectData,
            theme: 'plain',
            styles: { fontSize: 9, cellPadding: 2 },
            columnStyles: { 0: { fontStyle: 'bold', cellWidth: 30 }, 2: { fontStyle: 'bold', cellWidth: 40 } }
        });

        // 3. Detailed BDI Section
        const bdiY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15;
        doc.setFontSize(14);
        doc.text('2. COMPOSIÇÃO DE BDI E TAXAS', 15, bdiY);

        const bdiData = [
            ['Lucro Líquido:', `${simulation.bdiComposition.profit}%`, 'Adm. Central:', `${simulation.bdiComposition.admin}%`],
            ['Impostos:', `${simulation.bdiComposition.taxes}%`, 'Riscos:', `${simulation.bdiComposition.risk}%`],
            ['Seguros/Gar.:', `${(simulation.bdiComposition.insurance || 0) + (simulation.bdiComposition.guarantee || 0)}%`, 'BDI FINAL:', `${simulation.bdi.toFixed(2)}%`]
        ];

        autoTable(doc, {
            startY: bdiY + 5,
            body: bdiData,
            theme: 'striped',
            styles: { fontSize: 9 },
            columnStyles: { 0: { fontStyle: 'bold' }, 2: { fontStyle: 'bold' } }
        });

        // 4. Financial Investment Summary
        const investY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15;
        doc.setFontSize(14);
        doc.text('3. INVESTIMENTO ESTIMADO GLOBAL', 15, investY);

        const summaryData = [
            ['CUSTO TOTAL ESTIMADO:', fmt(financialData.totalValue)],
            ['CUSTO POR M² (VENDA):', fmt(simulation.costPerM2)],
            ['DURAÇÃO ESTIMADA:', `${sCurveData.length} Meses`]
        ];

        autoTable(doc, {
            startY: investY + 5,
            body: summaryData,
            theme: 'grid',
            styles: { fontSize: 11, fontStyle: 'bold' },
            headStyles: { fillColor: primaryColor }
        });

        // 5. Phase Distribution
        doc.addPage();
        doc.setFontSize(14);
        doc.text('4. DISTRIBUIÇÃO FÍSICO-FINANCEIRA POR ETAPA', 15, 20);

        const phaseData = financialData.items.map(item => [
            (item.subPhase || '').split('.').slice(2).join('.').trim() || item.subPhase || 'Etapa Geral',
            fmt(item.sinapiItem.price * (1 + simulation.bdi / 100) * simulation.kFactor),
            `${((item.sinapiItem.price / (financialData.totalValue / (1 + simulation.bdi / 100) / simulation.kFactor)) * 100).toFixed(1)}%`
        ]);

        autoTable(doc, {
            startY: 25,
            head: [['Etapa da Obra', 'Investimento Proporcional', '%']],
            body: phaseData,
            theme: 'grid',
            headStyles: { fillColor: [75, 85, 99] },
            styles: { fontSize: 8 }
        });

        // 6. Market Intelligence & BI
        doc.addPage();
        doc.setFontSize(14);
        doc.text('5. INTELIGÊNCIA DE MERCADO E BENCHMARKING', 15, 20);

        // 6.1 Regional Chart (Simplified)
        doc.setFontSize(10);
        doc.text('Benchmarking de Custo por Estado (R$/m²)', 15, 30);

        const chartX = 15;
        let chartY = 35;
        const chartWidth = 180;
        const barHeight = 6;
        const maxRate = Math.max(...intelData.regionalData.map(d => d.rate));

        intelData.regionalData.forEach((d, i) => {
            const width = (d.rate / maxRate) * (chartWidth - 40);
            doc.setFillColor(d.state === settings.location ? 37 : 229, d.state === settings.location ? 99 : 231, d.state === settings.location ? 235 : 235);
            doc.rect(chartX + 25, chartY + (i * 8), width, barHeight, 'F');
            doc.setFontSize(7);
            doc.setTextColor(50, 50, 50);
            doc.text(d.state, chartX, chartY + (i * 8) + 4);
            doc.text(fmt(d.rate), chartX + 28 + width, chartY + (i * 8) + 4);
        });

        // 6.2 CUB Historical Trends (Simplified Line Representation)
        chartY += (intelData.regionalData.length * 8) + 15;
        doc.setFontSize(10);
        doc.text('Evolução Histórica do CUB (Variação no Tempo)', 15, chartY);

        const lineChartX = 25;
        const lineChartY = chartY + 25;
        const lineChartWidth = 160;
        const lineChartHeight = 30;
        const maxHistoryRate = Math.max(...intelData.historicalData.map(d => d.rate));
        const minHistoryRate = Math.min(...intelData.historicalData.map(d => d.rate));
        const historyRange = maxHistoryRate - minHistoryRate;

        // Draw Axes
        doc.setDrawColor(200, 200, 200);
        doc.line(lineChartX, lineChartY, lineChartX, lineChartY - lineChartHeight); // Y
        doc.line(lineChartX, lineChartY, lineChartX + lineChartWidth, lineChartY); // X

        intelData.historicalData.forEach((d, i) => {
            if (i === 0) return;
            const prev = intelData.historicalData[i - 1];
            const x1 = lineChartX + ((i - 1) / (intelData.historicalData.length - 1)) * lineChartWidth;
            const y1 = lineChartY - ((prev.rate - minHistoryRate) / (historyRange || 1)) * lineChartHeight;
            const x2 = lineChartX + (i / (intelData.historicalData.length - 1)) * lineChartWidth;
            const y2 = lineChartY - ((d.rate - minHistoryRate) / (historyRange || 1)) * lineChartHeight;

            doc.setDrawColor(37, 99, 235);
            doc.setLineWidth(0.5);
            doc.line(x1, y1, x2, y2);

            if (i % 3 === 0 || i === intelData.historicalData.length - 1) {
                doc.setFontSize(5);
                doc.setTextColor(150, 150, 150);
                doc.text(d.date, x2 - 5, lineChartY + 5);
            }
        });

        chartY = lineChartY + 15;

        // 6.3 Sensitivity Analysis
        doc.setFontSize(12);
        doc.setTextColor(0, 0, 0);
        doc.text('Análise de Sensibilidade (Impacto Projetado)', 15, chartY);

        const sensData = [
            ['Variação Materiais:', `${intelData.sensitivity.materials}%`, 'Encargos Sociais:', '80% (Desonerado)'],
            ['Variação Mão de Obra:', `${intelData.sensitivity.labor}%`, 'Custo Venda Atual:', fmt(simulation.costPerM2)]
        ];

        autoTable(doc, {
            startY: chartY + 5,
            body: sensData,
            theme: 'striped',
            styles: { fontSize: 8 }
        });

        // 6.3 Product Mix
        if (intelData.comparison) {
            const mixY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 10;
            doc.setFontSize(12);
            doc.text('Estudo de Mix de Produto (Comparativo)', 15, mixY);

            const mixData = [
                ['Padrão Atual:', settings.standard, fmt(simulation.costPerM2)],
                ['Padrão Alternativo:', intelData.comparison.standard, fmt(intelData.comparison.m2 * (1 + simulation.bdi / 100) * simulation.kFactor)]
            ];

            autoTable(doc, {
                startY: mixY + 5,
                head: [['Comparativo', 'Padrão', 'Custo/m²']],
                body: mixData,
                theme: 'grid',
                headStyles: { fillColor: [16, 185, 129] },
                styles: { fontSize: 8 }
            });
        }

        // 7. Quantitative List (NBR 12.721)
        doc.addPage();
        doc.setFontSize(14);
        doc.text('6. LISTA BASE DE INSUMOS (NBR 12.721)', 15, 20);

        const quantData = quantitativeItems.map(item => [
            item.sinapiItem.description.replace('NBR 12721 - ', ''),
            item.sinapiItem.unit,
            item.quantity.toLocaleString('pt-BR', { maximumFractionDigits: 2 }),
            (item.quantity / settings.area).toLocaleString('pt-BR', { maximumFractionDigits: 4 })
        ]);

        autoTable(doc, {
            startY: 25,
            head: [['Insumo/Especialidade', 'Unid', 'Qtd Total', 'Consumo (m²)']],
            body: quantData,
            theme: 'striped',
            headStyles: { fillColor: [100, 116, 139] },
            styles: { fontSize: 7 }
        });

        // 8. S-Curve & Milestones
        doc.addPage();
        doc.setFontSize(14);
        doc.text('7. FLUXO DE CAIXA E MARCOS DE PAGAMENTO', 15, 20);

        const milestoneData = milestones.map(ms => [
            ms.label,
            `Mês ${ms.month}`,
            fmt(ms.value),
            `${ms.percentage}%`
        ]);

        autoTable(doc, {
            startY: 25,
            head: [['Marco de Entrega', 'Previsão', 'Valor Estimado', '%']],
            body: milestoneData,
            theme: 'grid',
            headStyles: { fillColor: [99, 102, 241] },
            styles: { fontSize: 9 }
        });

        const sCurveTable = sCurveData.filter((_, i) => i % 3 === 0 || i === sCurveData.length - 1).map(row => [
            `Mês ${row.month}`,
            fmt(row.periodic),
            fmt(row.cumulative),
            `${((row.cumulative / financialData.totalValue) * 100).toFixed(1)}%`
        ]);

        autoTable(doc, {
            startY: (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 15,
            head: [['Período', 'Desembolso Mensal', 'Acumulado', '% Exec.']],
            body: sCurveTable,
            theme: 'striped',
            styles: { fontSize: 8 }
        });

        // Footer
        const finalY = (doc as JsPDFWithAutoTable).lastAutoTable.finalY + 20;
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('Nota: Estimativa baseada em modelos paramétricos. Opura.', pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });

        doc.save(`Relatorio_Completo_${settings.name.replace(/\s+/g, '_')}.pdf`);
    },

    generateParametricProposalPDF(
        settings: ProjectSettings,
        totalValue: number,
        costPerM2: number,
        milestones: MilestoneRow[],
        organization: Organization | undefined
    ) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

        // 1. Cover Page
        doc.setFillColor(30, 41, 59);
        doc.rect(0, 0, pageWidth, 150, 'F');

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(32);
        doc.setFont('helvetica', 'bold');
        doc.text('PROPOSTA COMERCIAL', pageWidth / 2, 80, { align: 'center' });
        doc.setFontSize(18);
        doc.text('ESTUDO DE VIABILIDADE DE OBRA', pageWidth / 2, 95, { align: 'center' });

        doc.setFontSize(12);
        doc.setFont('helvetica', 'normal');
        doc.text(`Cliente: ${settings.client || 'À disposição'}`, pageWidth / 2, 120, { align: 'center' });
        doc.text(`Projeto: ${settings.name}`, pageWidth / 2, 127, { align: 'center' });

        doc.text(`Data: ${new Date().toLocaleDateString('pt-BR')}`, pageWidth / 2, 200, { align: 'center' });
        doc.setFontSize(10);
        doc.text(organization?.name || 'OPURA ENGENHARIA', pageWidth / 2, 210, { align: 'center' });

        // 2. Main Proposal Page
        doc.addPage();
        doc.setTextColor(30, 41, 59);
        doc.setFontSize(16);
        doc.setFont('helvetica', 'bold');
        doc.text('RESUMO DO INVESTIMENTO', 15, 30);

        doc.setFontSize(11);
        doc.setFont('helvetica', 'normal');
        doc.text(`Descrição do Objeto: Construção de edificação padrão ${settings.standard}, em ${settings.location}.`, 15, 45, { maxWidth: pageWidth - 30 });
        doc.text(`Área do Projeto: ${settings.area} m²`, 15, 55);

        doc.setFillColor(248, 250, 252);
        doc.rect(15, 65, pageWidth - 30, 40, 'F');
        doc.setTextColor(30, 41, 59);
        doc.setFontSize(10);
        doc.text('VALOR TOTAL DO INVESTIMENTO:', 25, 80);
        doc.setFontSize(22);
        doc.setFont('helvetica', 'bold');
        doc.text(fmt(totalValue), 25, 92);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(`Custo Estimado por m²: ${fmt(costPerM2)}`, 25, 98);

        // 3. Milestones
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text('CRONOGRAMA DE PAGAMENTOS', 15, 125);

        const msData = milestones.map(ms => [
            ms.label,
            fmt(ms.value),
            `${ms.percentage}%`
        ]);

        autoTable(doc, {
            startY: 130,
            head: [['Gatilho de Pagamento (Marco)', 'Valor Estimado', '%']],
            body: msData,
            theme: 'grid',
            headStyles: { fillColor: [30, 41, 59] }
        });

        // 4. Signatures
        const footerY = doc.internal.pageSize.getHeight() - 60;
        doc.line(15, footerY, 90, footerY);
        doc.setFontSize(8);
        doc.text(organization?.name || 'EMPRESA CONTRATADA', 15, footerY + 5);

        doc.line(pageWidth - 90, footerY, pageWidth - 15, footerY);
        doc.text(settings.client || 'CLIENTE CONTRATANTE', pageWidth - 90, footerY + 5);

        doc.save(`Proposta_${settings.name.replace(/\s+/g, '_')}.pdf`);
    }
};
