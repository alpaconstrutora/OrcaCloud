import { useApagarAviso } from '../hooks/useApagarAviso';
import React, { useState, useEffect, useMemo } from 'react';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import { Building2, Home, Key, TrendingUp, Percent, Plus, Search, Filter, RefreshCw, Home as HomeIcon, MapPin, DollarSign, Tag, User, Edit, Trash2, LayoutGrid, List, ChevronDown, X, AlertCircle, Mail, Phone, MoveHorizontal, BarChart3, Check, Sliders, Download, Link2 } from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { commercialService, dealBuyersOf } from '../services/commercialService';
import { empreendimentoService } from '../services/empreendimentoService';
import EmpreendimentoCell from './empreendimento/EmpreendimentoCell';
import { supabase } from '../lib/supabase';
import { brokerService } from '../services/brokerService';
import { Property, PropertyStatus, PropertyDeal, Client, BrokerProfile } from '../types';
import { TowerMatrixConfig, GridCellConfig, TowerNumberingConfig } from '../types/imovib';
import { ColumnConfig, useTableColumns, ColumnConfigButton, useResizableColumns, usePersistedState, SortableHeader } from './ui/TableUtils';
import { KpiCard } from './ui/KpiCard';
import { useConfirm } from './ui/confirm';


interface BulkConfig {
    matrix?: TowerMatrixConfig[];
    count?: number;
    startingNumber?: number;
    increment?: number;
    prefix?: string;
    connectedTowers?: boolean;
    connectionDirection?: 'HORIZONTAL' | 'VERTICAL';
}

type PropertyFormData = Partial<Property> & {
    _bulkConfig?: BulkConfig;
};
import { clientService } from '../services/clientService';
import PropertyModal from './PropertyModal';
import DealModal from './DealModal';
import DocxTemplateManager from './DocxTemplateManager';
import { RentalsDashboard } from './RentalsDashboard';
import PropertyUnitMap from './common/PropertyUnitMap';
import { PriceTableManager } from './PriceTableManager';
import RentalPricingIntelligencePanel from './RentalPricingIntelligencePanel';
import RentalIntelligenceTab from './RentalIntelligenceTab';
import { rentalPricingService } from '../services/rentalPricingService';
import { rentalPricingRuleService, computeAdjustmentBreakdown, type AdjustmentBreakdown } from '../services/rentalPricingRuleService';
import { pricingRuleApplicationService, buildApplicationRows } from '../services/pricingRuleApplicationService';
import { rentalPriceTableService } from '../services/rentalPriceTableService';
import { RentalPricingConfig } from '../types';
import RentalRenewals from './rentals/RentalRenewals';
import RentalReajustes from './rentals/RentalReajustes';
import RentalAnalysisOverview, { type AnalysisSources, type AnalysisSourceState, type AnalysisLeitura, type AnalysisDestino } from './rentals/RentalAnalysisOverview';
import { useStore } from '../store/useStore';
import { parseHashView } from '../lib/tabRouter';
import { contractRenewalService } from '../services/contractRenewalService';
import { getStepByStatus, getStepIndex, WORKFLOW_STEPS, DealWorkflowStatus, getWorkflowStep, getDealStatusDisplay as statusDaNegociacao } from '../lib/dealWorkflow';
// Conta de carteira compartilhada com services/rentalsDashboardService.ts — as
// duas telas mostram os mesmos KPIs e já divergiram por terem cópias da fórmula.
// getDealInstallmentValue trabalha na escala do CONTRATO (campos do próprio
// `deal`), sem o lookup por propriedade de getContractedRentalValue, que poderia
// achar um OUTRO contrato ativo da mesma unidade se este estiver cancelado.
import { sumPortfolioValue, leafNodes, getDealInstallmentValue } from '../lib/rentalPortfolio';
import { rentalVacancyService, type RentalVacancyMetrics } from '../services/rentalVacancyService';
import { rentalNoiService, type RentalNoiMetrics } from '../services/rentalNoiService';
import { rentalExecutiveService, type RentalExecutiveMetrics, type RentalExecutiveRaw } from '../services/rentalExecutiveService';
import { financialOccupancy } from '../lib/rentalExecutive';
import type { StatusEvent } from '../lib/rentalVacancy';
// Recorte da aba Análise por empreendimento. O agrupamento é no cliente, sobre
// o MESMO bruto que os KPIs do topo já carregam — ver
// docs/planos/2026-08-12-locacoes-analise-por-empreendimento.md.
import {
    groupRentalAnalysis,
    summarizeAnalysisRows,
    noiMeasured,
    SEM_EMPREENDIMENTO,
    type RentalAnalysisScope,
    type AnalysisRowsSummary,
} from '../lib/rentalByEmpreendimento';
// Segundo eixo de partição da aba Análise — por categoria do cliente
// (`clients.category`), não por empreendimento. Ver lib/rentalByClientType.ts.
import {
    groupRentalByClientType,
    SEM_CATEGORIA,
    type RentalClientTypeScope,
} from '../lib/rentalByClientType';
import MoneyCentsInput from './ui/MoneyCentsInput';

interface RentalsModuleProps {
    organizationId?: string;
}

// 'pricing-intelligence' (aba "Inteligência Hedônica") saiu em 2026-09-12: o
// conteúdo dela virou o bloco de precificação no topo da aba 'intelligence'.
type RentalsTab = 'inventory' | 'analysis' | 'deals' | 'dashboard' | 'renewals' | 'reajustes' | 'brokers' | 'price-tables' | 'intelligence';

// Valor de locação canônico da unidade: rental_price (gravado pela Inteligência
// de Aluguéis e pela Tabela de aluguéis); fallback para price ("Aluguel base"
// legado) enquanto rental_price não foi definido. Mesmo padrão de
// rentalPriceTableService.getTableItems.
const rentalValueOf = (p: Partial<Property>): number =>
    (p.rental_price != null ? Number(p.rental_price) : (p.price != null ? Number(p.price) : 0));

// Total do contrato (aba Contratos, coluna "Total do Contrato"). Locação:
// `contract_total_value` já é `installment_value * installments`, mantido pela
// UI (ver types/imovib.ts); sem ele (contrato legado/ainda sem parcelamento
// definido), calcula na hora a partir da parcela efetiva. Venda: `value` já é
// o total negociado.
const dealContractTotal = (deal: PropertyDeal): number => {
    if (deal.type !== 'RENTAL') return Number(deal.value) || 0;
    if (deal.contract_total_value) return Number(deal.contract_total_value);
    const mensal = getDealInstallmentValue(deal);
    const parcelas = deal.installments || 0;
    return parcelas > 0 ? mensal * parcelas : mensal;
};

/** Unidades do contrato: a lista explícita quando existe, senão o imóvel solto. */
const dealPropertyIds = (deal: PropertyDeal): string[] =>
    deal.units && deal.units.length > 0
        ? deal.units.map(u => u.property_id)
        : (deal.property_id ? [deal.property_id] : []);

// Soma da área privativa das unidades do contrato — mesmo padrão de
// propertyIds usado por dealBaseValue, para a coluna "Valor/m²".
const dealPrivateArea = (deal: PropertyDeal, properties: Property[]): number =>
    dealPropertyIds(deal).reduce((sum, id) => {
        const property = properties.find(p => p.id === id);
        return sum + (property?.private_area ? Number(property.private_area) : 0);
    }, 0);

// Soma do valor gerado pela Inteligência de Aluguéis (rentalValueOf) de cada
// unidade do contrato — a coluna "Valor de Referência" da aba Contratos, e o
// baseline contra o qual a parcela contratada (getDealInstallmentValue) é
// comparada. Mora no módulo (e não só no componente) porque a coluna
// "Referência Total" da visão mestre soma exatamente isto.
const dealBaseValue = (deal: PropertyDeal, properties: Property[]): number =>
    dealPropertyIds(deal).reduce((sum, id) => {
        const property = properties.find(p => p.id === id);
        return sum + (property ? rentalValueOf(property) : 0);
    }, 0);

// Colunas da tabela de Unidades (§2/§5.2) — a mesma tabela troca de contexto
// (edifícios × unidades de um edifício, ver `selectedBuildingId`), então esta
// lista cobre as colunas dos dois modos; cada célula de cabeçalho/dado já
// checa qual modo está ativo antes de aplicar `visibleColumns`.
const PROPERTY_COLUMNS: ColumnConfig[] = [
    { key: 'name', label: 'Unidade', sortable: true },
    { key: 'empreendimento', label: 'Empreendimento', sortable: true },
    { key: 'address', label: 'Endereço', sortable: true },
    // Totais de contrato do edifício (só visão mestre) — ver rentalTotalsByProperty.
    { key: 'rental_base_total', label: 'Referência Total', sortable: true },
    { key: 'rental_value_total', label: 'Aluguel Total', sortable: true },
    { key: 'occupancy', label: 'Ocupação', sortable: false },
    { key: 'block', label: 'Bloco', sortable: true },
    { key: 'floor', label: 'Pavimento', sortable: true },
    { key: 'private_area', label: 'Área privativa', sortable: true },
    { key: 'rental_analysis', label: 'Análise', sortable: false },
    { key: 'rental_value', label: 'Valor aluguel', sortable: false },
    { key: 'price', label: 'Valor', sortable: true },
    { key: 'status', label: 'Status', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Larguras padrão do redimensionamento de colunas (§6.1). Calibradas em
// 2026-08-07 medindo no navegador, contra o container real de 1130px (viewport
// 1440, gutter §20.2), duas coisas diferentes:
//   • o PISO DO CABEÇALHO — largura do rótulo + seta de ordenação + 48px de
//     padding (§6.6). Independe do dado: abaixo dele o cabeçalho é cortado, o
//     que é sempre defeito. É a régua das colunas de dado.
//   • o CONTEÚDO DA CÉLULA DE AÇÕES — 213px (botão "Negociação" + 2
//     ActionIconButton). Também independe do dado.
// ⚠️ `actions` estava em 130px contra 213px de conteúdo. A célula de ação é um
// flex com `whitespace-nowrap`: não trunca nem quebra — TRANSBORDA para a
// esquerda e pinta por cima da coluna de Status ("DisponíNegociação"). Coluna
// de ação nunca é candidata a aperto.
//
// Os dois modos da tabela (edifícios × unidades de um edifício) têm records
// separados porque disputavam a mesma largura de `name`: nome de edifício
// ("Edifício Vista Alegre") pede 206px, nome de unidade ("Apto 101") pede 115.
// Um valor só obrigava a escolher entre quebrar o nome do edifício em duas
// linhas ou estourar o container no modo Unidades. A chave de storage continua
// única — o que o usuário arrastar vale nos dois modos, como antes.
// `address` desceu de 330 para 250 quando "Referência Total"/"Aluguel Total"
// entraram: com 8 colunas, 330 empurrava a tabela para bem além do container e
// endereço é o campo que melhor tolera truncar (já tem overflow-hidden, e o
// endereço completo continua no cadastro do imóvel). Mesmo assim a soma passa
// dos 1130px do container — o scroll horizontal interno é o comportamento
// correto aqui (mesma decisão da aba Contratos), e quem quiser a tela inteira
// esconde coluna pela engrenagem (§3) ou usa o autofit (§6.1.2).
const BUILDING_MODE_COL_WIDTHS: Record<string, number> = {
    name: 210, empreendimento: 184, address: 250, rental_base_total: 165, rental_value_total: 150,
    occupancy: 120, status: 115, actions: 210,
};
// Soma 1141 num container de 1130: os 11px que sobram são comidos pelo padding
// direito da última célula (24px), então nenhum ícone de ação some. Não dá para
// baixar mais sem cortar cabeçalho — 9 colunas com `px-6` não cabem em 1130.
// Quem quiser ajuste ao dado real tem o autofit (§6.1.2) na régua de controles.
const UNIT_MODE_COL_WIDTHS: Record<string, number> = {
    name: 115, empreendimento: 184, block: 108, floor: 98, private_area: 118,
    rental_analysis: 100, rental_value: 138, price: 141, status: 113, actions: 210,
};

// Colunas de dado aplicáveis a cada modo da tabela (edifícios × unidades de um
// edifício) — usado para somar a largura total (§6.1) e montar o colgroup.
// rental_analysis/rental_value só existem no modo Unidades (dentro de um
// edifício) — building-mode não tem "valor de aluguel" próprio da unidade.
// rental_base_total/rental_value_total são o inverso: só existem no modo
// Edifícios — dentro de um edifício a própria aba Contratos já mostra contrato
// a contrato, e a unidade não tem "total" nenhum para somar.
const buildingModeColumnKeys = ['name', 'empreendimento', 'address', 'rental_base_total', 'rental_value_total', 'occupancy', 'status'] as const;
const unitModeColumnKeys = ['name', 'empreendimento', 'block', 'floor', 'private_area', 'rental_analysis', 'rental_value', 'price', 'status'] as const;

// Colunas da aba Contratos (§5.2/§6.1).
const DEAL_COLUMNS: ColumnConfig[] = [
    // ID (uuid cortado) e Código saíram (pedido de 27/11/2026): o que identifica o
    // contrato é o número dele (contracts.number, ex.: CTL-006-012-0001).
    { key: '_contractNumber', label: 'Número do Contrato', sortable: true },
    { key: '_propertyName', label: 'Unidade', sortable: true },
    { key: 'empreendimento', label: 'Empreendimento', sortable: true },
    { key: '_clientName', label: 'Cliente', sortable: true },
    { key: 'type', label: 'Tipo', sortable: true },
    { key: 'value', label: 'Total do Contrato', sortable: true },
    { key: 'date', label: 'Data', sortable: true },
    { key: 'rental_analysis', label: 'Análise', sortable: false },
    { key: 'rental_value', label: 'Valor aluguel', sortable: false },
    { key: 'rental_base', label: 'Valor de Referência', sortable: false },
    { key: 'value_per_sqm', label: 'Valor/m²', sortable: false },
    { key: 'status', label: 'Status', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];
// Mesma calibragem por piso de cabeçalho. Somavam 1560px; com 11
// colunas visíveis não existe arranjo legível que caiba nos 1130px do container
// — aqui o scroll horizontal interno é o comportamento correto, e quem quiser a
// tela inteira esconde coluna pela engrenagem (§3). O que foi corrigido é o
// excesso gratuito (1560 → 1410) e a folga da coluna de ação.
const DEAL_DEFAULT_COL_WIDTHS: Record<string, number> = {
    _contractNumber: 170, _propertyName: 150, empreendimento: 184, _clientName: 200, type: 100, value: 150, date: 115,
    rental_analysis: 110, rental_value: 137, rental_base: 150, value_per_sqm: 120, status: 120, actions: 130,
};

// Colunas da aba Corretores (§5.2/§6.1).
const BROKER_COLUMNS: ColumnConfig[] = [
    { key: 'name', label: 'Corretor', sortable: true },
    { key: 'email', label: 'E-mail', sortable: true },
    { key: 'phone', label: 'Telefone', sortable: true },
    { key: 'agency_name', label: 'Imobiliária', sortable: true },
    { key: 'commission_rate', label: 'Comissão', sortable: true },
    { key: 'creci', label: 'CRECI', sortable: true },
    { key: 'is_active', label: 'Status', sortable: false },
    { key: 'access', label: 'Acesso ao Portal', sortable: false },
];
const BROKER_DEFAULT_COL_WIDTHS: Record<string, number> = {
    name: 200, email: 220, phone: 140, agency_name: 180, commission_rate: 136, creci: 111, is_active: 100, access: 140,
};

// Colunas da tabela "Por empreendimento" da aba Análise. Sem coluna de ações: a
// única ação é filtrar, e ela mora no clique da linha (§9.1).
const ANALYSIS_COLUMNS: ColumnConfig[] = [
    { key: 'name', label: 'Empreendimento', sortable: true },
    { key: 'unitsCount', label: 'Alugadas / unidades', sortable: true },
    { key: 'occupancyRate', label: 'Ocupação física', sortable: true },
    { key: 'financialRate', label: 'Ocupação financeira', sortable: true },
    { key: 'monthlyRevenue', label: 'Receita mensal', sortable: true },
    // A chave segue `referenceMonthlyRevenue` só para não perder a largura e a
    // visibilidade que o usuário já gravou; o valor é `financial.potential`,
    // a mesma receita potencial do KPI do topo.
    { key: 'referenceMonthlyRevenue', label: 'Receita potencial', sortable: true },
    { key: 'annualRevenue', label: 'Receita anual', sortable: true },
    { key: 'vacancyDays', label: 'Vacância média', sortable: true },
    { key: 'noi', label: 'NOI no ano', sortable: true },
    { key: 'waleYears', label: 'WALE', sortable: true },
    { key: 'overdue90Rate', label: 'Vencido > 90 dias', sortable: true },
    { key: 'valuePerSqmMax', label: 'Valor máx. locação /m²', sortable: true },
    { key: 'valuePerSqmMin', label: 'Valor mín. locação /m²', sortable: true },
    { key: 'valuePerSqmAvg', label: 'Valor médio locação /m²', sortable: true },
];
/** Colunas que cada leitura mostra de saída (as outras ficam na engrenagem).
 *  Cada leitura guarda as próprias escolhas — trocar de leitura não desfaz o
 *  que o usuário ligou ou desligou na outra. */
const ANALYSIS_VISIVEIS: Record<AnalysisLeitura, string[]> = {
    operacao: ['name', 'unitsCount', 'occupancyRate', 'vacancyDays', 'overdue90Rate', 'monthlyRevenue'],
    investimento: ['name', 'monthlyRevenue', 'referenceMonthlyRevenue', 'financialRate', 'noi', 'waleYears', 'valuePerSqmAvg'],
};
const analysisColumnsDa = (leitura: AnalysisLeitura): ColumnConfig[] =>
    ANALYSIS_COLUMNS.map(c => ({ ...c, defaultHidden: !ANALYSIS_VISIVEIS[leitura].includes(c.key) }));
const ANALYSIS_COLUMNS_OPERACAO = analysisColumnsDa('operacao');
const ANALYSIS_COLUMNS_INVESTIMENTO = analysisColumnsDa('investimento');

const LEITURAS: { id: AnalysisLeitura; label: string; dica: string }[] = [
    { id: 'operacao', label: 'Operação', dica: 'Ocupação, cobrança, vencimentos e vacância — o dia a dia da locação' },
    { id: 'investimento', label: 'Investimento', dica: 'Receita contra o potencial, NOI, WALE e yield — a leitura da diretoria' },
];

/**
 * Recorte da aba Análise lido do link (`#/rentals?aba=analise&emp=…&leitura=…`).
 * Até 26/10/2026 o recorte vivia só no localStorage: não dava para mandar
 * "olha a Galeria Altavista" para alguém.
 */
const linkDaAnalise = (): { emp?: string; leitura?: AnalysisLeitura } | null => {
    if (typeof window === 'undefined') return null;
    const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
    if (q.get('aba') !== 'analise') return null;
    const leitura = q.get('leitura');
    return {
        emp: q.get('emp') ?? undefined,
        leitura: leitura === 'operacao' || leitura === 'investimento' ? leitura : undefined,
    };
};

const ANALYSIS_DEFAULT_COL_WIDTHS: Record<string, number> = {
    name: 230, unitsCount: 150, occupancyRate: 130, financialRate: 155,
    monthlyRevenue: 140, referenceMonthlyRevenue: 150, annualRevenue: 140,
    vacancyDays: 130, noi: 130, waleYears: 110, overdue90Rate: 145,
    valuePerSqmMax: 155, valuePerSqmMin: 155, valuePerSqmAvg: 160,
};

const moneyBRL = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);

/** `—` para "não medido". Zero é uma afirmação sobre o negócio; `null` é a
 *  ausência de base para afirmar — a aba inteira depende dessa distinção. */
const orDash = (v: number | null | undefined, formata: (n: number) => string) =>
    v == null ? '—' : formata(v);

/** "34,3%" — vírgula decimal, como a moeda ao lado. `toFixed` dava "34.3%". */
const percent1 = (v: number) =>
    `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

const anos1 = (v: number) =>
    `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} anos`;

/** Dias médios de vacância só quando há unidade vaga medida — sem vaga, a
 *  média não existe ("0 dias" afirmaria uma medição que não aconteceu). */
const vacancyDaysOf = (row: RentalAnalysisScope): number | null =>
    row.vacancy && row.vacancy.vacantCount > 0 ? row.vacancy.averageDays : null;

/**
 * Célula da tabela "Por empreendimento".
 *
 * Cada coluna lê o MESMO campo do escopo que o KPI equivalente do topo — o
 * `RentalAnalysisScope` é uma fonte só, de propósito.
 */
const renderAnalysisCell = (key: string, row: RentalAnalysisScope): React.ReactNode => {
    switch (key) {
        case 'name':
            return row.empreendimentoId === SEM_EMPREENDIMENTO
                // O balde dos não vinculados existe para as colunas fecharem com
                // o topo — mas ele é resíduo de cadastro, não um empreendimento.
                ? <span className="text-gray-500">{row.name}</span>
                : row.name;
        case 'unitsCount':
            return `${row.rentedCount}/${row.unitsCount}`;
        case 'occupancyRate':
            return orDash(row.occupancyRate, percent1);
        case 'financialRate':
            return orDash(row.financial.rate, percent1);
        case 'monthlyRevenue':
            return moneyBRL(row.monthlyRevenue);
        case 'referenceMonthlyRevenue':
            return moneyBRL(row.financial.potential);
        case 'annualRevenue':
            return moneyBRL(row.monthlyRevenue * 12);
        case 'vacancyDays':
            return orDash(vacancyDaysOf(row), d => `${d} dias`);
        case 'noi':
            return noiMeasured(row.noi) ? moneyBRL(row.noi!.noi) : '—';
        case 'waleYears':
            return orDash(row.executive?.wale.years, anos1);
        case 'overdue90Rate':
            return orDash(row.executive?.collection.overdue90Rate, percent1);
        case 'valuePerSqmMax':
            return orDash(row.valuePerSqm.max, moneyBRL);
        case 'valuePerSqmMin':
            return orDash(row.valuePerSqm.min, moneyBRL);
        case 'valuePerSqmAvg':
            return orDash(row.valuePerSqm.avg, moneyBRL);
        default:
            return null;
    }
};

/** Célula do rodapé — só as 6 colunas pedidas têm soma/média (ponderada, ver
 *  `summarizeAnalysisRows`); as demais ficam em branco (não "0", que
 *  afirmaria uma medição que não foi feita). */
const renderAnalysisFooterCell = (key: string, footer: AnalysisRowsSummary): React.ReactNode => {
    switch (key) {
        case 'monthlyRevenue':
            return moneyBRL(footer.monthlyRevenue);
        case 'referenceMonthlyRevenue':
            return moneyBRL(footer.potentialMonthlyRevenue);
        case 'annualRevenue':
            return moneyBRL(footer.annualRevenue);
        case 'valuePerSqmAvg':
            return orDash(footer.valuePerSqmAvg, moneyBRL);
        case 'occupancyRate':
            return orDash(footer.occupancyRate, percent1);
        case 'financialRate':
            return orDash(footer.financialRate, percent1);
        default:
            return '';
    }
};

// Colunas da tabela "Por tipo de cliente" da aba Análise — segundo eixo de
// partição, ao lado de "Por empreendimento" (ver lib/rentalByClientType.ts).
// Sem coluna de ações, mesmo motivo da tabela irmã: não há ação por linha.
const CLIENT_TYPE_COLUMNS: ColumnConfig[] = [
    { key: 'label', label: 'Tipo de cliente', sortable: true },
    { key: 'clientCount', label: 'Nº de clientes', sortable: true },
    { key: 'avgRentalValue', label: 'Valor médio de locação', sortable: true },
    { key: 'avgValuePerSqm', label: 'Valor médio de locação /m²', sortable: true },
];
const CLIENT_TYPE_DEFAULT_COL_WIDTHS: Record<string, number> = {
    label: 220, clientCount: 140, avgRentalValue: 190, avgValuePerSqm: 200,
};

/** Célula da tabela "Por tipo de cliente" — mesmo `orDash`/`moneyBRL` da
 *  tabela "Por empreendimento" (uma fonte de formatação só). */
const renderClientTypeCell = (key: string, row: RentalClientTypeScope): React.ReactNode => {
    switch (key) {
        case 'label':
            return row.categoryId === SEM_CATEGORIA
                ? <span className="text-gray-500">{row.label}</span>
                : row.label;
        case 'clientCount':
            return row.clientCount;
        case 'avgRentalValue':
            return moneyBRL(row.avgRentalValue);
        case 'avgValuePerSqm':
            return orDash(row.avgValuePerSqm, moneyBRL);
        default:
            return null;
    }
};

// ---------------------------------------------------------------------------
// Reordenar colunas por arraste (estilo ClickUp, ver GUIA_TABLE_UTILS.md) —
// cada tabela mapeia `tableColumns.orderedVisibleColumns` (ordem que o usuário
// arrasta) para colgroup/thead/tbody, em vez de uma sequência fixa de JSX.
// 'actions' fica fora dos mapas de header — é coluna estrutural fixa no fim,
// nunca arrastável.
// ---------------------------------------------------------------------------

// Header por coluna da tabela de Unidades — dois mapas porque a mesma tabela
// troca de colunas conforme o modo (edifícios × unidades de um edifício, ver
// `selectedBuildingId`); 'name'/'status' existem nos dois modos. 'price'
// ("Valor base") só existe no modo Unidades — a coluna "Patrimônio" do modo
// Edifícios foi removida a pedido do usuário (2026-08-18).
interface UnitsHeaderDef { label: string; sortable?: boolean; className: string }

const UNITS_BUILDING_COLUMN_HEADERS: Record<string, UnitsHeaderDef> = {
    name:      { label: 'Unidade',               sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    empreendimento: { label: 'Empreendimento',   sortable: true,  className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    address:   { label: 'Endereço / referência',  sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    rental_base_total:  { label: 'Referência Total', sortable: true, className: 'px-6 py-2 border-r border-gray-100 text-right whitespace-nowrap overflow-hidden' },
    rental_value_total: { label: 'Aluguel Total',    sortable: true, className: 'px-6 py-2 border-r border-gray-100 text-right whitespace-nowrap overflow-hidden' },
    occupancy: { label: 'Ocupação',               sortable: false, className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
    status:    { label: 'Status',                 sortable: true,  className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
};

const UNITS_UNIT_COLUMN_HEADERS: Record<string, UnitsHeaderDef> = {
    name:            { label: 'Unidade',       sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    empreendimento:  { label: 'Empreendimento', sortable: true, className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    block:           { label: 'Bloco',         sortable: true,  className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
    floor:           { label: 'Pav.',          sortable: true,  className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
    private_area:    { label: 'Á. priv.',      sortable: true,  className: 'px-6 py-2 border-r border-gray-100 text-center whitespace-nowrap overflow-hidden' },
    rental_analysis: { label: 'Análise',       sortable: false, className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden whitespace-nowrap' },
    rental_value:    { label: 'Valor aluguel', sortable: false, className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden whitespace-nowrap' },
    price:           { label: 'Valor base',    sortable: true,  className: 'px-6 py-2 border-r border-gray-100 text-right whitespace-nowrap overflow-hidden' },
    status:          { label: 'Status',        sortable: true,  className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
};

// Classes específicas por coluna do <td> (além da base comum aplicada na
// renderização da linha) — extraídas 1:1 do que já estava hardcoded em cada
// <td>. 'price' usa as mesmas classes nos dois modos (só o valor formatado muda).
const UNITS_TD_CLASS: Record<string, string> = {
    name: '',
    empreendimento: '',
    address: 'text-sm font-normal text-gray-600',
    rental_base_total: 'text-sm font-medium text-gray-800 text-right',
    rental_value_total: 'text-sm font-medium text-gray-800 text-right',
    price: 'text-sm font-medium text-gray-800 text-right',
    occupancy: 'text-center',
    block: 'text-sm font-normal text-gray-600 text-center',
    floor: 'text-sm font-normal text-gray-600 text-center',
    private_area: 'text-sm font-normal text-gray-600 text-center',
    rental_analysis: 'text-right',
    rental_value: 'text-sm font-medium text-gray-800 text-right',
    status: 'text-center',
};

interface UnitsRowCtx {
    selectedBuildingId: string | null;
    properties: Property[];
    getContractedRentalValue: (propertyId: string) => number | null;
    getUnitStatusDisplay: (property: Property) => { label: string; color: string };
    /** Imóvel → empreendimento (unidade via rental_property_id; edifício via commercial_rental_building_id). */
    empreendimentoByProperty: Record<string, { id: string; name: string; towerName?: string }>;
    /** Totais dos contratos do edifício — colunas "Referência Total"/"Aluguel Total". */
    rentalTotalsByProperty: Record<string, { base: number; rent: number }>;
}

function renderUnitsCell(key: string, property: Property, ctx: UnitsRowCtx): React.ReactNode {
    switch (key) {
        case 'name':
            return (
                <div className="flex items-center gap-2">
                    {property.type === 'BUILDING' ? (
                        <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                    ) : (
                        <Home className="w-4 h-4 text-gray-400 shrink-0" />
                    )}
                    <span className="text-sm font-normal text-gray-900 group-hover:text-blue-600 transition-colors">{property.name}</span>
                </div>
            );
        case 'empreendimento':
            return <EmpreendimentoCell value={ctx.empreendimentoByProperty[property.id]} showTower={false} />;
        case 'address':
            return property.address;
        // Somatório dos contratos do edifício, espelhando 1:1 as colunas
        // "Valor de Referência" e "Valor aluguel" da aba Contratos dele.
        // Edifício sem contrato nenhum mostra `—`: zero afirmaria "os contratos
        // somam nada", quando o caso é não haver contrato para somar.
        case 'rental_base_total':
        case 'rental_value_total': {
            const totais = ctx.rentalTotalsByProperty[String(property.id).toLowerCase()];
            if (!totais) return <span className="text-sm text-gray-400">—</span>;
            const valor = key === 'rental_base_total' ? totais.base : totais.rent;
            return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
        }
        case 'price':
            return ctx.selectedBuildingId
                ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(rentalValueOf(property))
                : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(property.price || 0);
        case 'occupancy': {
            const bUnits = ctx.properties.filter(u => u.parent_id === property.id);
            const rentedCount = bUnits.filter(u => u.status === PropertyStatus.RENTED).length;
            const pct = bUnits.length > 0 ? (rentedCount / bUnits.length) * 100 : 0;
            return (
                <div className="flex flex-col items-center gap-1">
                    <span className="text-sm font-normal text-blue-600">{pct.toFixed(0)}%</span>
                    <div className="w-12 h-1 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-500" style={{ width: `${pct}%` }} />
                    </div>
                </div>
            );
        }
        case 'block':
            return property.block || '-';
        case 'floor':
            return property.floor ? `${property.floor}º` : 'T';
        case 'private_area':
            return property.private_area ? `${property.private_area}m²` : '-';
        case 'rental_analysis': {
            const base = rentalValueOf(property);
            const contratado = ctx.getContractedRentalValue(property.id);
            if (contratado == null) {
                return <span className="text-sm text-gray-400">—</span>;
            }
            const diff = contratado - base;
            const ratio = base > 0 ? (contratado / base) * 100 : null;
            const diffColor = diff > 0 ? 'text-emerald-600' : diff < 0 ? 'text-red-600' : 'text-gray-400';
            return (
                <div className="flex flex-col items-end leading-tight">
                    <span className={`text-sm font-medium ${diffColor}`}>
                        {diff > 0 ? '+' : ''}{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(diff)}
                    </span>
                    <span className="text-xs text-gray-400">
                        {ratio != null ? `${ratio.toFixed(1)}%` : '—'}
                    </span>
                </div>
            );
        }
        case 'rental_value': {
            const contratado = ctx.getContractedRentalValue(property.id);
            return contratado != null
                ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(contratado)
                : <span className="text-gray-400 font-normal">Sem contrato</span>;
        }
        case 'status':
            return (
                <span className={`text-sm font-normal ${ctx.getUnitStatusDisplay(property).color}`}>
                    {ctx.getUnitStatusDisplay(property).label}
                </span>
            );
        default:
            return null;
    }
}

// Header por coluna da tabela de Contratos (ver DEAL_COLUMNS acima).
const DEAL_COLUMN_HEADERS: Record<string, UnitsHeaderDef> = {
    _contractNumber: { label: 'Número do Contrato', sortable: true, className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    _propertyName:   { label: 'Unidade',        sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    empreendimento:  { label: 'Empreendimento', sortable: true,  className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    _clientName:     { label: 'Cliente',        sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    type:            { label: 'Tipo',           sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    value:           { label: 'Total do Contrato', sortable: true, className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden whitespace-nowrap' },
    date:            { label: 'Data',           sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    rental_analysis: { label: 'Análise',        sortable: false, className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden whitespace-nowrap' },
    rental_value:    { label: 'Valor aluguel',  sortable: false, className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden whitespace-nowrap' },
    rental_base:     { label: 'Valor de Referência', sortable: false, className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden whitespace-nowrap' },
    value_per_sqm:   { label: 'Valor/m²',       sortable: false, className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden whitespace-nowrap' },
    status:          { label: 'Status',         sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

const DEAL_TD_CLASS: Record<string, string> = {
    _contractNumber: 'text-sm font-normal text-gray-700 truncate',
    _propertyName: 'text-sm font-normal text-gray-900 group-hover:text-blue-600 transition-colors truncate',
    empreendimento: '',
    _clientName: 'text-sm font-normal text-gray-600 truncate',
    type: 'text-sm font-normal text-gray-600',
    value: 'text-sm font-medium text-gray-800 text-right',
    date: 'text-sm font-normal text-gray-600',
    rental_analysis: 'text-right',
    rental_value: 'text-sm font-medium text-gray-800 text-right',
    rental_base: 'text-sm font-medium text-gray-800 text-right',
    value_per_sqm: 'text-sm font-medium text-gray-800 text-right',
    status: '',
};

// Mesmo shape do item que `sortedDeals` produz (ver useMemo mais abaixo no
// componente) — negócio + os campos resolvidos (_propertyName/_clientName/...).
type SortedDeal = PropertyDeal & { _propertyName: string; _unitCount: number; _unitNames: string; _clientName: string; _contractNumber: string };

interface DealRowCtx {
    properties: Property[];
    clients: Client[];
    getDealBaseValue: (deal: PropertyDeal) => number;
    getDealStatusDisplay: (status?: string) => { label: string; color: string };
    empreendimentoByProperty: Record<string, { id: string; name: string; towerName?: string }>;
}

function renderDealCell(key: string, deal: SortedDeal, ctx: DealRowCtx): React.ReactNode {
    switch (key) {
        case '_contractNumber':
            // Negociação ainda sem contrato gerado: diz isso, em vez de um traço mudo.
            return deal._contractNumber || <span className="text-gray-500" title="Contrato ainda não gerado nesta negociação">Sem contrato</span>;
        case '_propertyName': {
            const property = ctx.properties.find(p => p.id === deal.property_id);
            return (
                <span title={deal._unitNames || undefined}>
                    {deal._propertyName || property?.name || '---'}
                    {deal._unitCount > 1 && (
                        <span className="ml-1.5 text-xs text-gray-400">+{deal._unitCount - 1}</span>
                    )}
                </span>
            );
        }
        case 'empreendimento':
            return <EmpreendimentoCell value={deal.property_id ? ctx.empreendimentoByProperty[deal.property_id] : undefined} showTower={false} />;
        case '_clientName': {
            // Todos os locatários (mesmo peso), não só o client_id.
            const names = dealBuyersOf(deal)
                .map(b => ctx.clients.find(c => c.id === b.client_id)?.name)
                .filter(Boolean) as string[];
            return names.join(', ') || 'Não vinculado';
        }
        case 'type':
            return deal.type === 'SALE' ? 'Venda' : 'Locação';
        case 'value':
            return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(dealContractTotal(deal));
        case 'date':
            return new Date(deal.date).toLocaleDateString('pt-BR');
        case 'rental_analysis': {
            const base = ctx.getDealBaseValue(deal);
            const contratado = getDealInstallmentValue(deal);
            const diff = contratado - base;
            const ratio = base > 0 ? (contratado / base) * 100 : null;
            const diffColor = diff > 0 ? 'text-emerald-600' : diff < 0 ? 'text-red-600' : 'text-gray-400';
            return (
                <div className="flex flex-col items-end leading-tight">
                    <span className={`text-sm font-medium ${diffColor}`}>
                        {diff > 0 ? '+' : ''}{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(diff)}
                    </span>
                    <span className="text-xs text-gray-400">
                        {ratio != null ? `${ratio.toFixed(1)}%` : '—'}
                    </span>
                </div>
            );
        }
        case 'rental_value':
            return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(getDealInstallmentValue(deal));
        case 'rental_base':
            return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(ctx.getDealBaseValue(deal));
        case 'value_per_sqm': {
            const area = dealPrivateArea(deal, ctx.properties);
            if (area <= 0) return <span className="text-sm text-gray-400">—</span>;
            const valorM2 = getDealInstallmentValue(deal) / area;
            return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valorM2);
        }
        case 'status':
            return (
                <span className={`text-sm font-normal ${ctx.getDealStatusDisplay(deal.status).color}`}>
                    {ctx.getDealStatusDisplay(deal.status).label}
                </span>
            );
        default:
            return null;
    }
}

// Header por coluna da tabela de Corretores (ver BROKER_COLUMNS acima).
const BROKER_COLUMN_HEADERS: Record<string, UnitsHeaderDef> = {
    name:            { label: 'Corretor',          sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    email:           { label: 'E-mail',            sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    phone:           { label: 'Telefone',          sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    agency_name:     { label: 'Imobiliária',       sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    commission_rate: { label: 'Comissão',          sortable: true,  className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
    creci:           { label: 'CRECI',             sortable: true,  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    is_active:       { label: 'Status',            sortable: false, className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    access:          { label: 'Acesso ao Portal',  sortable: false, className: 'px-6 py-2 overflow-hidden' },
};

const BROKER_TD_CLASS: Record<string, string> = {
    name: 'text-sm font-normal text-gray-900 truncate',
    email: 'text-sm font-normal text-gray-600 truncate',
    phone: 'text-sm font-normal text-gray-600 truncate',
    agency_name: 'text-sm font-normal text-blue-600 truncate',
    commission_rate: 'text-sm font-medium text-gray-800 text-right truncate',
    creci: 'text-sm font-normal text-gray-600 truncate',
    is_active: '',
    access: '',
};

interface BrokerRowCtx {
    brokerAccess: Record<string, boolean>;
    onToggleAccess: (brokerId: string, enabled: boolean) => void;
}

function renderBrokerCell(key: string, broker: BrokerProfile, ctx: BrokerRowCtx): React.ReactNode {
    switch (key) {
        case 'name':
            return broker.name;
        case 'email':
            return broker.email;
        case 'phone':
            return broker.phone || '---';
        case 'agency_name':
            return broker.agency_name || 'Autônomo';
        case 'commission_rate':
            return `${broker.commission_rate}%`;
        case 'creci':
            return broker.creci || '---';
        case 'is_active':
            return (
                <span className={`text-sm font-normal ${broker.is_active ? 'text-emerald-600' : 'text-red-600'}`}>
                    {broker.is_active ? 'Ativo' : 'Inativo'}
                </span>
            );
        case 'access':
            return (
                <label className="relative inline-flex items-center cursor-pointer">
                    <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={!!ctx.brokerAccess[broker.id]}
                        onChange={e => ctx.onToggleAccess(broker.id, e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
            );
        default:
            return null;
    }
}

const RentalsModule: React.FC<RentalsModuleProps> = ({ organizationId }) => {
    const [activeTab, setActiveTab] = useState<RentalsTab>(
        linkDaAnalise() ? 'analysis' : ((localStorage.getItem('rentals_active_tab') as RentalsTab) || 'inventory')
    );
    // Contratos de locação vencendo em 30 dias — badge da aba Renovações.
    const [renewalsBadge, setRenewalsBadge] = useState(0);
    // `null` = NOI não calculado (falha). Despesa vem do Centro de Custo do empreendimento.
    // Sem ela o "NOI" seria a receita disfarçada de resultado — pior que ocultar.
    // Aqui interessa sobretudo o `byProperty`: é dele que sai o NOI de cada
    // empreendimento, sem uma segunda consulta por balde.
    const [noi, setNoi] = useState<RentalNoiMetrics | null>(null);
    // Os insumos CRUS da aba Análise. Ela agrupa por empreendimento no cliente —
    // uma consulta, muitos baldes — em vez de uma chamada de serviço por
    // empreendimento; guardar o agregado aqui criaria uma segunda fórmula para
    // divergir da tabela. Quem agrega é `groupRentalAnalysis`.
    // `null` = não medido (log de status / contratos indisponíveis), nunca zero.
    const [vacancyEvents, setVacancyEvents] = useState<StatusEvent[] | null>(null);
    const [executiveRaw, setExecutiveRaw] = useState<RentalExecutiveRaw | null>(null);
    // Estado de cada insumo da aba Análise. `null` nos dados acima significa
    // "não medido"; sem este estado, "ainda carregando" e "a consulta falhou"
    // chegavam à tela iguais a ele ("—", "Contratos indisponíveis") — com rede
    // lenta o gestor lia que não havia contratos. `analysisReload` é o
    // "Tentar de novo": muda a chave e os três efeitos rodam outra vez.
    const [analysisSources, setAnalysisSources] = useState<AnalysisSources>({
        vacancy: 'loading', noi: 'loading', executive: 'loading',
    });
    const [analysisReload, setAnalysisReload] = useState(0);
    const marcarFonte = (fonte: keyof AnalysisSources, estado: AnalysisSourceState) =>
        setAnalysisSources(prev => (prev[fonte] === estado ? prev : { ...prev, [fonte]: estado }));
    // Recorte da aba Análise. 'ALL' = a carteira inteira (o comportamento
    // original da aba). Persistido pelo mesmo motivo do `showDetail`: o usuário
    // volta para a tela querendo o recorte em que estava.
    const [analysisEmpId, setAnalysisEmpId] = usePersistedState('rentals:analysisEmpreendimento', 'ALL');
    const [analysisSearch, setAnalysisSearch] = usePersistedState('rentals:analysisSearch', '');
    // Operação | Investimento — ver `AnalysisLeitura`. Persistido como o recorte.
    const [analysisLeitura, setAnalysisLeitura] = usePersistedState<AnalysisLeitura>('rentals:analysisLeitura', 'operacao');
    const [linkCopiado, setLinkCopiado] = useState(false);
    // O painel executivo são 8 indicadores; o resto fica recolhido. "20 não é
    // dashboard, é relatório" — decisão registrada no plano da Fase 3.
    const [showDetail, setShowDetail] = usePersistedState('rentals:analysisDetail', false);
    // Renovar e reajustar acontecem AQUI (abas Renovações e Reajustes, com gaveta
    // própria — plano docs/planos/2026-11-25-renovacoes-e-reajustes-um-lugar.md).
    // "Ver contrato" abre a negociação em Contrato › Dados do contrato, que só
    // mostra a situação da vigência e o atalho de volta para cá.
    const [dealModalTab, setDealModalTab] = useState<string | undefined>(undefined);
    // Renovações › Ver › Documentos do aditivo › "Modelos de documento": a mesma
    // tela de modelos da negociação, aberta daqui (plano 2026-11-25, item 3b).
    const [modelosDaOrg, setModelosDaOrg] = useState<string | null>(null);
    const [properties, setProperties] = useState<Property[]>([]);
    // Imóvel → empreendimento. O vínculo não é FK na tabela do Comercial: vem de
    // `empreendimento_units.rental_property_id` (unidade) ou de
    // `empreendimentos.commercial_rental_building_id` (edifício-pai).
    const [empreendimentoByProperty, setEmpreendimentoByProperty] = useState<Record<string, { id: string; name: string; towerName?: string }>>({});
    const [deals, setDeals] = useState<PropertyDeal[]>([]);
    // Número do contrato de cada negociação (contracts.number por deal_id). O campo
    // da negociação (commercial_deals.contract_number) está vazio em 9 das 10
    // locações — quem tem o número é o contrato gerado (27/11/2026).
    const [numeroDoContrato, setNumeroDoContrato] = useState<Record<string, string>>({});
    const [clients, setClients] = useState<Client[]>([]);
    const [brokers, setBrokers] = useState<BrokerProfile[]>([]);
    const [brokerAccess, setBrokerAccess] = useState<Record<string, boolean>>({});
    const [loading, setLoading] = useState(true);
    // F2: filtros sobrevivem a navegação/reload.
    const [searchTerm, setSearchTerm] = usePersistedState('rentalsModuleFilters:search', '');
    const [dealSearchTerm, setDealSearchTerm] = usePersistedState('rentalsModuleFilters:dealSearch', '');
    const [brokerSearchTerm, setBrokerSearchTerm] = usePersistedState('rentalsModuleFilters:brokerSearch', '');
    const [viewMode, setViewMode] = usePersistedState<'grid' | 'list' | 'tower'>('rentalsModuleFilters:viewMode', 'list');
    const [selectedProperties, setSelectedProperties] = useState<string[]>([]);
    const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(() => {
        const saved = localStorage.getItem('rentals_selected_building_id');
        return (saved && saved !== 'undefined') ? saved : null;
    });
    // Colunas + ordenação + visibilidade da tabela de Unidades (§1/§2/§5.2) —
    // substitui o antigo sortConfig local; handleColumnSort/visibleColumns vêm daqui.
    const unitsTableColumns = useTableColumns(PROPERTY_COLUMNS, 'rentalsUnitsColumns');
    const sortConfig = unitsTableColumns.sortColumn
        ? { key: unitsTableColumns.sortColumn, direction: unitsTableColumns.sortDirection }
        : null;
    const handleSort = unitsTableColumns.handleColumnSort;
    // Redimensionamento de colunas (§6.1) — a tabela troca de colunas conforme o
    // modo (edifícios × unidades de um edifício), por isso a largura total soma
    // só as colunas de dado do modo ativo, além de "Ações".
    // `getWidth` lê `defaultWidths` a cada render (não captura no mount), então
    // trocar o record ao entrar/sair do edifício vale na hora.
    const unitsCols = useResizableColumns(
        selectedBuildingId ? UNIT_MODE_COL_WIDTHS : BUILDING_MODE_COL_WIDTHS,
        'rentalsUnitsColWidths',
    );
    const unitsModeColumnKeys = selectedBuildingId ? unitModeColumnKeys : buildingModeColumnKeys;
    const unitsTableTotalWidth = unitsModeColumnKeys
        .filter(key => unitsTableColumns.visibleColumns.includes(key))
        .reduce((sum, key) => sum + unitsCols.getWidth(key), 0)
        + unitsCols.getWidth('actions');
    // Colunas + ordenação + redimensionamento da aba Contratos (§5.2/§6.1).
    const dealTableColumns = useTableColumns(DEAL_COLUMNS, 'rentalsDealsColumns');
    const dealCols = useResizableColumns(DEAL_DEFAULT_COL_WIDTHS, 'rentalsDealsColWidths');
    const dealSortConfig = dealTableColumns.sortColumn
        ? { key: dealTableColumns.sortColumn, direction: dealTableColumns.sortDirection }
        : null;
    const handleDealSort = dealTableColumns.handleColumnSort;
    const dealsTableTotalWidth = DEAL_COLUMNS
        .filter(c => dealTableColumns.visibleColumns.includes(c.key))
        .reduce((sum, c) => sum + dealCols.getWidth(c.key), 0);

    // Colunas + ordenação + redimensionamento da aba Corretores (§5.2/§6.1).
    const brokerTableColumns = useTableColumns(BROKER_COLUMNS, 'rentalsBrokersColumns');
    const brokerCols = useResizableColumns(BROKER_DEFAULT_COL_WIDTHS, 'rentalsBrokersColWidths');
    const brokerSortConfig = brokerTableColumns.sortColumn
        ? { key: brokerTableColumns.sortColumn, direction: brokerTableColumns.sortDirection }
        : null;
    const handleBrokerSort = brokerTableColumns.handleColumnSort;
    const brokersTableTotalWidth = BROKER_COLUMNS
        .filter(c => brokerTableColumns.visibleColumns.includes(c.key))
        .reduce((sum, c) => sum + brokerCols.getWidth(c.key), 0);

    // Colunas + ordenação + redimensionamento da tabela "Por empreendimento".
    const analysisColumnsOperacao = useTableColumns(ANALYSIS_COLUMNS_OPERACAO, 'rentalsAnalysisColumns:operacao');
    const analysisColumnsInvestimento = useTableColumns(ANALYSIS_COLUMNS_INVESTIMENTO, 'rentalsAnalysisColumns:investimento');
    const analysisTableColumns = analysisLeitura === 'investimento' ? analysisColumnsInvestimento : analysisColumnsOperacao;
    const analysisCols = useResizableColumns(ANALYSIS_DEFAULT_COL_WIDTHS, 'rentalsAnalysisColWidths');
    const analysisTableTotalWidth = ANALYSIS_COLUMNS
        .filter(c => analysisTableColumns.visibleColumns.includes(c.key))
        .reduce((sum, c) => sum + analysisCols.getWidth(c.key), 0);

    // Colunas + ordenação + redimensionamento + busca da tabela "Por tipo de
    // cliente" — segundo eixo de partição da aba Análise, ver
    // lib/rentalByClientType.ts.
    const [clientTypeSearch, setClientTypeSearch] = usePersistedState<string>('rentalsClientTypeSearch', '');
    const clientTypeTableColumns = useTableColumns(CLIENT_TYPE_COLUMNS, 'rentalsClientTypeColumns');
    const clientTypeCols = useResizableColumns(CLIENT_TYPE_DEFAULT_COL_WIDTHS, 'rentalsClientTypeColWidths');
    const clientTypeTableTotalWidth = CLIENT_TYPE_COLUMNS
        .filter(c => clientTypeTableColumns.visibleColumns.includes(c.key))
        .reduce((sum, c) => sum + clientTypeCols.getWidth(c.key), 0);

    // Modals Control
    const [isPropertyModalOpen, setIsPropertyModalOpen] = useState(false);
    const [isDealModalOpen, setIsDealModalOpen] = useState(false);
    const [editingProperty, setEditingProperty] = useState<Property | undefined>(undefined);
    const [editingDeal, setEditingDeal] = useState<PropertyDeal | undefined>(undefined);
    const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);
    const [bulkPriceValue, setBulkPriceValue] = useState('');

    const confirm = useConfirm();
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    const loadData = async () => {
        console.log('[Commercial] Loading data for organization:', organizationId);
        setLoading(true);
        try {
            const [propsData, dealsData, clientsData, empMap, numeros] = await Promise.all([
                commercialService.listProperties(organizationId),
                commercialService.listDeals(),
                // Clientes alimentam a COLUNA de locatário e o modal — não a
                // carteira nem a Análise. Dentro de um `Promise.all`, porém, uma
                // falha aqui derrubava tudo: foi o que aconteceu com o `42703`
                // de `clients.status` (migration 20270906000000 pendente), e a
                // aba Análise abriu vazia por causa de uma coluna de outra tela.
                clientService.listClients().catch(err => {
                    console.warn('[Commercial] Clientes indisponíveis — a lista segue sem o nome do locatário:', err);
                    return [] as Client[];
                }),
                // Imóvel → empreendimento pelo eixo de LOCAÇÃO (rental_property_id) —
                // a unidade pode estar publicada em Vendas e Locações ao mesmo tempo,
                // e os dois eixos são independentes.
                empreendimentoService.mapPropertiesToEmpreendimentos(organizationId, 'RENTAL').catch(() => ({})),
                // Sem filtro de organização (REGRA #5): a RLS recorta, como em listDeals.
                supabase
                    .from('contracts')
                    .select('deal_id, number')
                    .eq('domain', 'LOCACAO')
                    .not('deal_id', 'is', null)
                    .then(({ data, error }) => {
                        if (error) { console.warn('[Commercial] Números de contrato indisponíveis:', error.message); return {}; }
                        return Object.fromEntries((data ?? []).map(c => [c.deal_id as string, c.number as string]));
                    }),
            ]);
            setProperties(propsData.filter(p => !p.purpose || p.purpose === 'RENTAL' || p.purpose === 'BOTH'));
            setDeals(dealsData.filter(d => d.type === 'RENTAL'));
            setClients(clientsData);
            setEmpreendimentoByProperty(empMap);
            setNumeroDoContrato(numeros as Record<string, string>);
        } catch (err) {
            console.error('[Commercial] Error loading data:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, [organizationId]);

    /**
     * Da fila de Renovações para a negociação de origem, já na aba
     * "Contrato e Assinatura" (Ver contrato) — dados e documentos do contrato.
     * O vínculo é `contracts.deal_id`; contrato sem negociação (ex.: filho de uma
     * renovação anterior) não tem para onde ir, e a fila avisa em vez de abrir vazio.
     */
    const openDealForContract = async (contractId: string) => {
        try {
            // Sobe a cadeia de renovação até achar a negociação. Contrato-filho
            // não herda `deal_id` de propósito (getContractByDealId usa
            // maybeSingle; dois contratos no mesmo deal quebrariam o DealModal),
            // então sem esta subida ele ficaria sem porta de entrada por
            // Locações. A renovação por ADITIVO — a via padrão do Sheet — não
            // cria esse caso: mantém o mesmo contrato e a mesma negociação.
            let atual = contractId;
            let numero = '';
            let dealId: string | undefined;
            const visitados = new Set<string>();

            for (let i = 0; i < 20 && !dealId; i++) {
                if (visitados.has(atual)) break;
                visitados.add(atual);
                const { data } = await supabase
                    .from('contracts')
                    .select('deal_id, number, parent_contract_id')
                    .eq('id', atual)
                    .maybeSingle();
                if (!data) break;
                if (!numero) numero = (data.number as string) ?? '';
                if (data.deal_id) { dealId = data.deal_id as string; break; }
                if (!data.parent_contract_id) break;
                atual = data.parent_contract_id as string;
            }

            const deal = dealId ? deals.find(d => d.id === dealId) : undefined;
            if (!deal) {
                notify(`O contrato ${numero} não tem negociação vinculada nesta organização — abra por Comercial › Contratos.`, 'error');
                return;
            }
            setEditingDeal(deal);
            setDealModalTab('contrato');
            setIsDealModalOpen(true);
        } catch (e) {
            notify(`Erro ao abrir a negociação: ${e instanceof Error ? e.message : ''}`, 'error');
        }
    };

    // Badge da aba Renovações. REGRA #5: org nula não bloqueia — a RLS recorta.
    useEffect(() => {
        let active = true;
        contractRenewalService.listRentalsExpiring(organizationId, 30)
            .then(list => { if (active) setRenewalsBadge(list.length); })
            .catch(err => console.error('[Rentals] Erro ao contar renovações pendentes:', err));
        return () => { active = false; };
    }, [organizationId]);

    // Habilitação de corretor por empreendimento (Portal do Corretor) — carrega
    // só quando a aba Corretores está aberta num prédio específico. Toggle
    // independente do mesmo prédio em Venda de Ativos (eixo separado).
    useEffect(() => {
        if (activeTab !== 'brokers' || !selectedBuildingId) return;
        brokerService.listPropertyAccess(selectedBuildingId)
            .then(setBrokerAccess)
            .catch(err => console.error('[Commercial] Error loading broker access:', err));
    }, [activeTab, selectedBuildingId]);

    const handleToggleBrokerAccess = async (brokerId: string, enabled: boolean) => {
        if (!selectedBuildingId) return;
        setBrokerAccess(prev => ({ ...prev, [brokerId]: enabled }));
        try {
            await brokerService.setPropertyAccess(brokerId, selectedBuildingId, enabled);
        } catch (err) {
            console.error('[Commercial] Error toggling broker access:', err);
            setBrokerAccess(prev => ({ ...prev, [brokerId]: !enabled }));
        }
    };

    // Persistência de estado
    useEffect(() => {
        if (activeTab) localStorage.setItem('rentals_active_tab', activeTab);
    }, [activeTab]);

    // Aviso de renovação/reajuste aberto com Locações já na tela (App.handleNavigate).
    const ABAS_DO_AVISO: RentalsTab[] = ['renewals', 'reajustes'];
    useEffect(() => {
        const abrir = (e: Event) => {
            const aba = (e as CustomEvent<string>).detail as RentalsTab;
            if (ABAS_DO_AVISO.includes(aba)) setActiveTab(aba);
        };
        window.addEventListener('rentals:abrir-aba', abrir);
        return () => window.removeEventListener('rentals:abrir-aba', abrir);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (selectedBuildingId) {
            localStorage.setItem('rentals_selected_building_id', selectedBuildingId);
        } else {
            localStorage.removeItem('rentals_selected_building_id');
        }
    }, [selectedBuildingId]);

    // Reset de navegação se o edifício for removido
    useEffect(() => {
        if (!selectedBuildingId) {
            if (activeTab !== 'inventory' && activeTab !== 'analysis') setActiveTab('inventory');
            if (sortConfig) unitsTableColumns.setSortColumn(null);
            if (viewMode === 'tower') setViewMode('grid');
        }
    }, [selectedBuildingId, activeTab, sortConfig, viewMode]);


    const handleSaveProperty = async (data: PropertyFormData) => {
        if (!organizationId && !data.organization_id) {
            notify('Erro: Nenhuma organização ativa selecionada. Por favor, selecione uma empresa no menu lateral.', 'error');
            return;
        }

        try {
            const { _bulkConfig, ...propertyData } = data;

            // Garantir que a organização está vinculada ao criar novo imóvel
            const propertyToSave: Partial<Property> & { organization_id?: string } = {
                ...propertyData,
                organization_id: propertyData.organization_id || organizationId
            };

            if (propertyToSave.type === 'BUILDING' && _bulkConfig && _bulkConfig.matrix) {
                propertyToSave.specs = {
                    ...(propertyToSave.specs || {}),
                    matrixConfig: _bulkConfig.matrix,
                    connectedTowers: _bulkConfig.connectedTowers,
                    connectionDirection: _bulkConfig.connectionDirection
                };
            }

            console.log('[Commercial] Saving property with organization:', propertyToSave.organization_id);
            const savedProperty = await commercialService.saveProperty(propertyToSave);

            // Se for Edifício e houver configuração de unidades em lote via Matriz
            if (propertyToSave.type === 'BUILDING' && _bulkConfig && _bulkConfig.matrix) {
                // 1. Buscar unidades existentes para preservar IDs e status (especialmente VENDIDO/ALUGADO)
                let existingUnits: Property[] = [];
                if (savedProperty.id) {
                    existingUnits = await commercialService.listProperties(undefined, undefined);
                    existingUnits = existingUnits.filter(u => u.parent_id === savedProperty.id);
                }

                const units: Partial<Property>[] = [];
                let totalCount = 0;
                const usedIds: string[] = [];
                
                _bulkConfig.matrix.forEach((tower: TowerMatrixConfig) => {
                    const floors = tower.floors || 0;
                    const gridCells = tower.gridCells || [];

                    for (let f = 1; f <= floors; f++) {
                        gridCells.forEach((cell: GridCellConfig) => {
                            const numCfg: TowerNumberingConfig = tower.numberingConfig || { type: 'FLOOR_BASED', startNumber: 101, prefix: 'Apto ' };
                            let displayNum = 0;
                            if (numCfg.type === 'FLOOR_BASED') {
                                const unitOffset = numCfg.startNumber % 100;
                                displayNum = (f * 100) + (cell.unitIndex - 1 + unitOffset);
                            } else {
                                displayNum = numCfg.startNumber + ((f - 1) * gridCells.length + (cell.unitIndex - 1));
                            }
                            const finalName = `${numCfg.prefix || ''}${displayNum}${numCfg.suffix || ''}`;
                            
                            // TENTAR ENCONTRAR UNIDADE EXISTENTE PARA PRESERVAR ID E STATUS
                            const existing = existingUnits.find(u => 
                                String(u.name).trim().toUpperCase() === finalName.trim().toUpperCase() && 
                                String(u.block || '').trim().toUpperCase() === String(tower.name).trim().toUpperCase()
                            );

                            if (existing?.id) usedIds.push(existing.id);

                            totalCount++;
                            units.push({
                                id: existing?.id,
                                name: finalName,
                                type: 'APARTMENT',
                                purpose: propertyToSave.purpose || 'BOTH',
                                address: propertyToSave.address,
                                area: propertyToSave.area || 0,
                                private_area: propertyToSave.private_area || 0,
                                common_area: propertyToSave.common_area || 0,
                                total_area: propertyToSave.total_area || 0,
                                block: tower.name,
                                floor: f,
                                number: String(displayNum),
                                position_type: (cell.position_type === 'NONE' ? undefined : cell.position_type) || 'LATERAL',
                                sun_orientation: cell.sun_orientation,
                                price: propertyToSave.price || 0,
                                initial_price: propertyToSave.initial_price || propertyToSave.price || 0,
                                status: existing?.status || PropertyStatus.AVAILABLE,
                                organization_id: propertyToSave.organization_id,
                                parent_id: savedProperty.id,
                                specs: { 
                                    ...(propertyToSave.specs || {}),
                                    grid_x: cell.x,
                                    grid_y: cell.y 
                                }
                            });
                        });
                    }
                });

                if (units.length > 0) {
                    await commercialService.savePropertiesBatch(units);

                    // 2. Limpar unidades que NÃO estão mais na matriz e NÃO têm negócios
                    const unusedIds = existingUnits
                        .filter(u => u.id && !usedIds.includes(u.id))
                        .map(u => u.id as string);
                    
                    if (unusedIds.length > 0) {
                        for(const id of unusedIds) {
                            try {
                                await commercialService.deleteProperty(id);
                            } catch (e) {
                                console.log(`[RentalsModule] Could not delete unused unit ${id}`);
                            }
                        }
                    }

                    notify(`Edifício e ${totalCount} unidades processados com sucesso!`);
                }
            } 
            // Fallback legado
            else if (propertyToSave.type === 'BUILDING' && _bulkConfig && (_bulkConfig.count ?? 0) > 0) {
                const units: Partial<Property>[] = [];
                for (let i = 0; i < (_bulkConfig.count ?? 0); i++) {
                    const unitNumber = (_bulkConfig.startingNumber ?? 1) + (i * (_bulkConfig.increment || 1));
                    units.push({
                        name: `${_bulkConfig.prefix}${unitNumber}`,
                        type: 'APARTMENT',
                        address: propertyToSave.address,
                        area: propertyToSave.area || 0,
                        private_area: propertyToSave.private_area || 0,
                        common_area: propertyToSave.common_area || 0,
                        total_area: propertyToSave.total_area || 0,
                        block: propertyToSave.block,
                        floor: propertyToSave.floor,
                        price: propertyToSave.price || 0,
                        initial_price: propertyToSave.initial_price || propertyToSave.price || 0,
                        status: PropertyStatus.AVAILABLE,
                        organization_id: propertyToSave.organization_id,
                        parent_id: savedProperty.id,
                        specs: { ...(propertyToSave.specs || {}) }
                    });
                }
                await commercialService.savePropertiesBatch(units);
                notify(`Edifício e ${_bulkConfig.count} unidades cadastrados com sucesso!`);
            } else {
                notify(editingProperty ? 'Imóvel atualizado com sucesso!' : 'Imóvel cadastrado com sucesso!');
            }

            setIsPropertyModalOpen(false);
            setEditingProperty(undefined);
            loadData();
        } catch (err: unknown) {
            const error = err instanceof Error ? err : new Error(String(err));
            console.error('[Commercial] Save Error:', error);
            notify('Erro ao salvar imóvel: ' + error.message, 'error');
        }
    };

    // Excluir direto (sem diálogo) — usado pelo InlineDisclosureMenu, se necessário no futuro.
    const handleDeleteDeal = async (id: string) => {
        const ok = await confirm({
            title: 'Excluir negociação?',
            message: 'Tem certeza que deseja excluir esta negociação?',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await commercialService.deleteDeal(id);
            notify('Negociação excluída!');
            loadData();
        } catch (err: any) {
            notify('Erro ao excluir: ' + (err.message || 'Erro desconhecido'), 'error');
        }
    };

    const handleDeleteProperty = async (id: string) => {
        // Mede o estrago ANTES de perguntar: excluir um edifício leva junto as
        // unidades filhas e as negociações delas (FK CASCADE em commercial_deals).
        let impact = { children: 0, deals: 0 };
        try {
            impact = await commercialService.getPropertyDeleteImpact(id);
        } catch (err) {
            console.error('[Rentals] falha ao medir impacto da exclusão:', err);
        }

        const parts: string[] = [];
        if (impact.children > 0) parts.push(`${impact.children} unidade${impact.children > 1 ? 's' : ''}`);
        if (impact.deals > 0) parts.push(`${impact.deals} negociaç${impact.deals > 1 ? 'ões' : 'ão'}`);

        const ok = await confirm({
            title: impact.children > 0 ? 'Excluir edifício e tudo dentro dele?' : 'Excluir imóvel?',
            message: parts.length
                ? `Isto vai apagar ${parts.join(' e ')} vinculada(s) a este imóvel. Não pode ser desfeito.`
                : 'Tem certeza que deseja excluir este imóvel?',
            variant: 'danger',
            confirmLabel: impact.children > 0 ? 'Excluir tudo' : 'Excluir',
        });
        if (!ok) return;

        try {
            await commercialService.deleteProperty(id, impact.children > 0);
            notify('Imóvel excluído!');
            loadData();
        } catch (err: any) {
            notify(err.message || 'Erro ao excluir imóvel.', 'error');
        }
    };

    /**
     * Totais de contrato por imóvel da visão mestre — colunas "Referência
     * Total" e "Aluguel Total" de Gestão de Locações.
     *
     * Cada linha da visão mestre é um EDIFÍCIO (ou um imóvel avulso), e o
     * número é a soma da coluna equivalente da aba Contratos daquele edifício:
     * `base` = "Valor de Referência" (dealBaseValue), `rent` = "Valor aluguel"
     * (getDealInstallmentValue). O escopo de contratos é o MESMO que
     * `sortedDeals` aplica ao entrar no edifício — contrato de qualquer unidade
     * filha, ou do próprio edifício alugado inteiro — para que somar a coluna
     * lá dentro dê exatamente o que a visão mestre mostra aqui.
     *
     * Contrato multi-unidade entra pelo valor cheio, uma vez por edifício
     * (Set de raízes): é assim que ele aparece na aba Contratos, uma linha só
     * com o valor do contrato inteiro. Contrato cancelado também entra, pelo
     * mesmo motivo — a aba Contratos lista todos, sem filtro de status.
     */
    const rentalTotalsByProperty = useMemo(() => {
        // Unidade → edifício-pai; imóvel sem pai é a própria raiz.
        const parentOf = new Map<string, string>();
        properties.forEach(p => {
            if (p.parent_id) parentOf.set(String(p.id).toLowerCase(), String(p.parent_id).toLowerCase());
        });

        const totals: Record<string, { base: number; rent: number }> = {};
        deals.forEach(deal => {
            const raizes = new Set<string>();
            dealPropertyIds(deal).forEach(id => {
                if (!id) return;
                const key = String(id).toLowerCase();
                raizes.add(parentOf.get(key) ?? key);
            });
            if (raizes.size === 0) return;
            const base = dealBaseValue(deal, properties);
            const rent = getDealInstallmentValue(deal);
            raizes.forEach(raiz => {
                const atual = totals[raiz] ?? { base: 0, rent: 0 };
                totals[raiz] = { base: atual.base + base, rent: atual.rent + rent };
            });
        });
        return totals;
    }, [properties, deals]);

    const filteredProperties = useMemo(() => {
        let result = properties.filter(p => {
            const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                p.address.toLowerCase().includes(searchTerm.toLowerCase());
            
            if (!selectedBuildingId) {
                // Master View: Mostrar apenas Edifícios ou unidades que NÃO são filhas de edifícios (parent_id null)
                // Se o termo de busca for preenchido, mostrar tudo que bater com o nome para facilitar a localização
                if (searchTerm) return matchesSearch;
                
                // Relaxamos a regra: se for BUILDING, mostramos sempre na visão mestre (mesmo que tenha parent_id por erro)
                return matchesSearch && (p.type === 'BUILDING' || !p.parent_id);
            }
            
            // Detail View: Mostrar apenas filhos do edifício selecionado
            return matchesSearch && String(p.parent_id).toLowerCase() === String(selectedBuildingId).toLowerCase();
        });

        if (sortConfig) {
            // Colunas derivadas (não são campo do imóvel): o lookup genérico por
            // `a[key]` devolveria undefined para todas as linhas, e a tabela não
            // ordenaria nada ao clicar no cabeçalho.
            const derivado = (p: any): string | number | null => {
                switch (sortConfig.key) {
                    case 'empreendimento': return empreendimentoByProperty[p.id]?.name ?? '';
                    case 'rental_base_total': return rentalTotalsByProperty[String(p.id).toLowerCase()]?.base ?? null;
                    case 'rental_value_total': return rentalTotalsByProperty[String(p.id).toLowerCase()]?.rent ?? null;
                    default: return p[sortConfig.key];
                }
            };
            result.sort((a: any, b: any) => {
                let aValue: any = derivado(a);
                let bValue: any = derivado(b);

                if (aValue === null || aValue === undefined) aValue = sortConfig.direction === 'asc' ? Infinity : -Infinity;
                if (bValue === null || bValue === undefined) bValue = sortConfig.direction === 'asc' ? Infinity : -Infinity;

                if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
                if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
                return 0;
            });
        }

        return result;
    }, [properties, searchTerm, selectedBuildingId, sortConfig, empreendimentoByProperty, rentalTotalsByProperty]);

    // Contratos ordenáveis (§6.3) — Imóvel/Cliente não são campos diretos do
    // negócio, então resolvemos o nome uma vez antes de comparar.
    // Dentro de "Gestão de Unidades" as abas mostram SÓ os contratos deste
    // edifício — antes listavam todos os contratos de locação da organização,
    // misturando unidades de imóveis diferentes. O vínculo é pela unidade:
    // qualquer unidade do contrato (units[] ou property_id) que seja filha do
    // edifício aberto — ou o próprio edifício, quando ele é alugado inteiro.
    // Uma regra só para Contratos e Reajustes (Reajustes listava todos — 24/11/2026).
    const dealsDoEdificio = useMemo(() => {
        if (!selectedBuildingId) return deals;
        const pertenceAoEdificio = (id?: string | null) => {
            if (!id) return false;
            if (String(id).toLowerCase() === String(selectedBuildingId).toLowerCase()) return true;
            const unidade = properties.find(p => p.id === id);
            return !!unidade && String(unidade.parent_id ?? '').toLowerCase() === String(selectedBuildingId).toLowerCase();
        };
        return deals.filter(d => {
            const ids = (d.units && d.units.length > 0)
                ? d.units.map(u => u.property_id)
                : [d.property_id];
            return ids.some(pertenceAoEdificio);
        });
    }, [deals, properties, selectedBuildingId]);
    /** Negociações do edifício aberto; null = fora dele (Reajustes mostra a fila inteira). */
    const negociacoesDoEdificio = useMemo(
        () => (selectedBuildingId ? new Set(dealsDoEdificio.map(d => d.id)) : null),
        [selectedBuildingId, dealsDoEdificio],
    );

    const sortedDeals = useMemo(() => {
        const escopo = dealsDoEdificio;

        const withLookup = escopo.map(d => {
            // Um contrato pode reunir várias unidades — o rótulo mostra a
            // principal + a contagem das demais; o title lista todas.
            const unitIds = (d.units && d.units.length > 0)
                ? d.units.map(u => u.property_id)
                : (d.property_id ? [d.property_id] : []);
            const unitNames = unitIds
                .map(id => properties.find(p => p.id === id)?.name || '')
                .filter(Boolean);
            const primaryName = properties.find(p => p.id === d.property_id)?.name || unitNames[0] || '';
            return {
                ...d,
                _propertyName: primaryName,
                _unitCount: unitIds.length,
                _unitNames: unitNames.join(' + '),
                // Todos os locatários, para busca/ordenação — não só o client_id.
                _clientName: dealBuyersOf(d)
                    .map(b => clients.find(c => c.id === b.client_id)?.name)
                    .filter(Boolean).join(', '),
                _contractNumber: numeroDoContrato[d.id] ?? '',
            };
        });
        const term = dealSearchTerm.toLowerCase();
        const filtered = term
            ? withLookup.filter(d =>
                d._propertyName.toLowerCase().includes(term) ||
                d._clientName.toLowerCase().includes(term) ||
                d._contractNumber.toLowerCase().includes(term)
            )
            : withLookup;
        if (!dealSortConfig) return filtered;
        const { key, direction } = dealSortConfig;
        return [...filtered].sort((a: any, b: any) => {
            // "empreendimento" é derivado do imóvel do negócio, não é campo dele.
            const derive = (d: any) => (d.property_id ? (empreendimentoByProperty[d.property_id]?.name ?? '') : '');
            let aValue = key === 'empreendimento' ? derive(a) : a[key];
            let bValue = key === 'empreendimento' ? derive(b) : b[key];
            // "status" cru (IN_NEGOTIATION/PENDING/RESERVA/...) não tem ordem
            // alfabética que bata com a progressão mostrada em tela
            // (getDealStatusDisplay) — dessincroniza ordenação × rótulo exibido.
            // Ordena pelo índice do workflow (lib/dealWorkflow.ts); CANCELLED
            // não é um step da esteira, então fica sempre por último.
            if (key === 'status') {
                aValue = aValue === 'CANCELLED' ? WORKFLOW_STEPS.length : getStepIndex(aValue as DealWorkflowStatus);
                bValue = bValue === 'CANCELLED' ? WORKFLOW_STEPS.length : getStepIndex(bValue as DealWorkflowStatus);
            }
            if (aValue === null || aValue === undefined) aValue = direction === 'asc' ? Infinity : -Infinity;
            if (bValue === null || bValue === undefined) bValue = direction === 'asc' ? Infinity : -Infinity;
            if (aValue < bValue) return direction === 'asc' ? -1 : 1;
            if (aValue > bValue) return direction === 'asc' ? 1 : -1;
            return 0;
        });
    }, [dealsDoEdificio, properties, clients, dealSortConfig, dealSearchTerm, empreendimentoByProperty, numeroDoContrato]);

    // Corretores ordenáveis (§6.3) — busca própria (§5.2): o searchTerm global
    // pertence à aba Unidades e não tem input visível aqui, então a aba
    // Corretores precisa da sua própria caixa de busca persistida.
    const sortedBrokers = useMemo(() => {
        const filtered = brokers.filter(b =>
            b.name.toLowerCase().includes(brokerSearchTerm.toLowerCase()) || b.email.toLowerCase().includes(brokerSearchTerm.toLowerCase())
        );
        if (!brokerSortConfig) return filtered;
        const { key, direction } = brokerSortConfig;
        return [...filtered].sort((a: any, b: any) => {
            let aValue = a[key];
            let bValue = b[key];
            if (aValue === null || aValue === undefined) aValue = direction === 'asc' ? Infinity : -Infinity;
            if (bValue === null || bValue === undefined) bValue = direction === 'asc' ? Infinity : -Infinity;
            if (aValue < bValue) return direction === 'asc' ? -1 : 1;
            if (aValue > bValue) return direction === 'asc' ? 1 : -1;
            return 0;
        });
    }, [brokers, brokerSearchTerm, brokerSortConfig]);

    const currentBuilding = selectedBuildingId ? properties.find(p => String(p.id).toLowerCase() === String(selectedBuildingId).toLowerCase()) : null;

    // Organização em cascata (mesmo padrão do SalesModule): quando há um edifício
    // aberto, a org DELE é a fonte de verdade para corretores — um fornecedor
    // "Todas as organizações" é materializado em broker_profiles UMA VEZ POR
    // ORGANIZAÇÃO, então sem esse escopo os corretores apareciam repetidos, um
    // por organização que o usuário gerencia.
    const effectiveOrganizationId = currentBuilding?.organization_id || organizationId;

    useEffect(() => {
        brokerService.listSupplierLinkedProfiles(effectiveOrganizationId)
            .then(setBrokers)
            .catch(err => console.error('[Commercial] Error loading brokers:', err));
    }, [effectiveOrganizationId]);

    // Link do recorte. O primeiro efeito LÊ (precisa vir antes do segundo, que
    // reescreve o endereço); o segundo mantém `?aba=analise&emp=…&leitura=…`
    // em dia com a tela, por `replaceState` — não cria entrada no histórico
    // nem dispara `hashchange` (o roteador do app só olha a vista, não a query).
    // Lido UMA vez, no primeiro render, e guardado em estado: reler o endereço
    // no efeito pegava o que o efeito de baixo já tinha reescrito com o valor
    // antigo (o StrictMode roda os efeitos duas vezes — o link abria na leitura
    // salva, não na pedida).
    const [linkInicial] = useState(linkDaAnalise);
    useEffect(() => {
        // Link sem `emp` é "Todos os empreendimentos" (o botão Copiar link só
        // escreve `emp` fora de Todos) — não o recorte salvo neste navegador.
        if (linkInicial) setAnalysisEmpId(linkInicial.emp ?? 'ALL');
        if (linkInicial?.leitura) setAnalysisLeitura(linkInicial.leitura);
        // Link colado numa aba que JÁ está nesta tela: o navegador só troca o
        // `#…` (sem recarregar), e o recorte tem de seguir o endereço novo.
        const aoMudarEndereco = () => {
            const link = linkDaAnalise();
            if (!link) return;
            setActiveTab('analysis');
            setAnalysisEmpId(link.emp ?? 'ALL');
            if (link.leitura) setAnalysisLeitura(link.leitura);
        };
        window.addEventListener('hashchange', aoMudarEndereco);
        return () => window.removeEventListener('hashchange', aoMudarEndereco);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const vista = parseHashView(window.location.hash);
        if (!vista) return;
        const alvo = activeTab === 'analysis'
            ? `#/${vista}?${new URLSearchParams({
                aba: 'analise',
                ...(analysisEmpId !== 'ALL' ? { emp: analysisEmpId } : {}),
                leitura: analysisLeitura,
            }).toString()}`
            : `#/${vista}`;
        if (window.location.hash !== alvo) window.history.replaceState(null, '', alvo);
    }, [activeTab, analysisEmpId, analysisLeitura]);

    // Ação de um indicador principal da Análise: leva aonde o número se resolve.
    const irParaDaAnalise = (destino: AnalysisDestino) => {
        if (destino === 'renovacoes') setActiveTab('renewals');
        else if (destino === 'imoveis') setActiveTab('inventory');
        else useStore.getState().setActiveView(destino);
    };

    const copiarLinkDaAnalise = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            setLinkCopiado(true);
            window.setTimeout(() => setLinkCopiado(false), 2000);
        } catch {
            notify('Não foi possível copiar o link — copie da barra de endereço.', 'error');
        }
    };

    // Exporta a tabela "Por empreendimento" como está na tela: colunas visíveis
    // na ordem, linhas filtradas e ordenadas, e a linha de total. Números vão
    // como NÚMERO (com formato de célula), não como texto — é para continuar a
    // conta no Excel.
    const exportarAnalise = async () => {
        const XLSX = await import('xlsx');
        const colunas = ANALYSIS_COLUMNS.filter(c => analysisTableColumns.visibleColumns.includes(c.key));
        const MOEDA = '"R$" #,##0';
        const PCT = '0.0%';
        const celula = (key: string, r: RentalAnalysisScope): { v: string | number | null; z?: string } => {
            switch (key) {
                case 'name': return { v: r.name };
                case 'unitsCount': return { v: `${r.rentedCount}/${r.unitsCount}` };
                case 'occupancyRate': return { v: r.occupancyRate, z: PCT };
                case 'financialRate': return { v: r.financial.rate, z: PCT };
                case 'monthlyRevenue': return { v: r.monthlyRevenue, z: MOEDA };
                case 'referenceMonthlyRevenue': return { v: r.financial.potential, z: MOEDA };
                case 'annualRevenue': return { v: r.monthlyRevenue * 12, z: MOEDA };
                case 'vacancyDays': return { v: vacancyDaysOf(r) };
                case 'noi': return { v: noiMeasured(r.noi) ? r.noi!.noi : null, z: MOEDA };
                case 'waleYears': return { v: r.executive?.wale.years ?? null, z: '0.0' };
                case 'overdue90Rate': return { v: r.executive?.collection.overdue90Rate ?? null, z: PCT };
                case 'valuePerSqmMax': return { v: r.valuePerSqm.max, z: MOEDA };
                case 'valuePerSqmMin': return { v: r.valuePerSqm.min, z: MOEDA };
                case 'valuePerSqmAvg': return { v: r.valuePerSqm.avg, z: MOEDA };
                default: return { v: null };
            }
        };
        const rodape = (key: string): { v: string | number | null; z?: string } => {
            switch (key) {
                case 'name': return { v: analysisSearch.trim() ? 'Total das linhas filtradas' : 'Total da carteira' };
                case 'monthlyRevenue': return { v: analysisFooter.monthlyRevenue, z: MOEDA };
                case 'referenceMonthlyRevenue': return { v: analysisFooter.potentialMonthlyRevenue, z: MOEDA };
                case 'annualRevenue': return { v: analysisFooter.annualRevenue, z: MOEDA };
                case 'occupancyRate': return { v: analysisFooter.occupancyRate, z: PCT };
                case 'financialRate': return { v: analysisFooter.financialRate, z: PCT };
                case 'valuePerSqmAvg': return { v: analysisFooter.valuePerSqmAvg, z: MOEDA };
                default: return { v: null };
            }
        };
        const linhas = [...analysisRows.map(r => colunas.map(c => celula(c.key, r))), colunas.map(c => rodape(c.key))];
        const ws = XLSX.utils.aoa_to_sheet([colunas.map(c => c.label), ...linhas.map(l => l.map(x => x.v))]);
        // "Não medido" sai como célula vazia, nunca 0 — mesma regra da tela.
        linhas.forEach((l, i) => l.forEach((x, j) => {
            const ref = XLSX.utils.encode_cell({ r: i + 1, c: j });
            if (x.v != null && x.z && ws[ref]) ws[ref].z = x.z;
        }));
        ws['!cols'] = colunas.map(c => ({ wch: c.key === 'name' ? 34 : 18 }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Por empreendimento');
        const leituraNome = analysisLeitura === 'investimento' ? 'investimento' : 'operacao';
        XLSX.writeFile(wb, `locacoes-analise-${leituraNome}-${new Date().toISOString().slice(0, 10)}.xlsx`);
    };

    // Vacância (Fase 1). Só busca na aba Análise — o log pode ter muitos eventos
    // e não faz sentido pagar essa consulta em quem está mexendo no inventário.
    // `selectedBuildingId` entra na chave porque dentro de um edifício a métrica
    // é só das unidades dele.
    //
    // Traz os eventos CRUS: os mesmos alimentam o KPI do topo e a coluna de
    // vacância da tabela por empreendimento, sem uma segunda consulta. O
    // agrupamento é `groupRentalAnalysis`. `analysisEmpId` de propósito **não**
    // entra nas dependências — trocar o recorte não dispara rede.
    useEffect(() => {
        if (activeTab !== 'analysis') return;
        let alive = true;
        marcarFonte('vacancy', 'loading');
        rentalVacancyService
            .getVacancyEvents(effectiveOrganizationId, selectedBuildingId, { throwOnError: true })
            .then(eventos => { if (alive) { setVacancyEvents(eventos); marcarFonte('vacancy', 'ready'); } })
            .catch(() => { if (alive) marcarFonte('vacancy', 'error'); });
        return () => { alive = false; };
    }, [activeTab, effectiveOrganizationId, selectedBuildingId, analysisReload]);

    // NOI (Fase 2). Janela: ano corrente até o mês atual — a despesa é somada no
    // período, e o cap rate é anualizado a partir dela.
    //
    // `properties` é passado de propósito: sem isso o serviço lista a carteira
    // por conta própria, SEM o `visible_in_sales is not false` que a tela aplica,
    // e a soma do NOI por empreendimento não fecharia com o KPI do topo.
    useEffect(() => {
        if (activeTab !== 'analysis') return;
        let alive = true;
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        marcarFonte('noi', 'loading');
        rentalNoiService
            .getNoiMetrics(effectiveOrganizationId, `${year}-01-01`, `${year}-${month}-28`, properties, { throwOnError: true })
            .then(data => { if (alive) { setNoi(data); marcarFonte('noi', 'ready'); } })
            .catch(() => { if (alive) marcarFonte('noi', 'error'); });
        return () => { alive = false; };
    }, [activeTab, effectiveOrganizationId, properties, analysisReload]);

    // WALE, taxa de renovação e cobrança (Fase 3). Vem de `contracts` +
    // `vw_receivables`, não de `deals` — por isso não cabe no `stats`.
    // `loadRaw` (e não `load`): o agrupamento por empreendimento precisa saber a
    // qual contrato cada parcela pertence, e as contas rodam por balde.
    useEffect(() => {
        if (activeTab !== 'analysis') return;
        let alive = true;
        marcarFonte('executive', 'loading');
        rentalExecutiveService
            .loadRaw(effectiveOrganizationId, null, { throwOnError: true })
            .then(data => { if (alive) { setExecutiveRaw(data); marcarFonte('executive', 'ready'); } })
            .catch(() => { if (alive) marcarFonte('executive', 'error'); });
        return () => { alive = false; };
    }, [activeTab, effectiveOrganizationId, analysisReload]);

    // Texto simples colorido — sem pílula/fundo/uppercase (ui_ux_guia_unificado.md §8).
    const getStatusColor = (status: PropertyStatus) => {
        switch (status) {
            case PropertyStatus.AVAILABLE: return 'text-emerald-600';
            case PropertyStatus.SOLD: return 'text-blue-600';
            case PropertyStatus.RENTED: return 'text-purple-600';
            case PropertyStatus.RESERVED: return 'text-amber-600';
            case PropertyStatus.EXCHANGED: return 'text-blue-600';
            default: return 'text-gray-600';
        }
    };

    const getStatusLabel = (status: PropertyStatus) => {
        switch (status) {
            case PropertyStatus.AVAILABLE: return 'Disponível';
            case PropertyStatus.SOLD: return 'Vendido';
            case PropertyStatus.RENTED: return 'Alugado';
            case PropertyStatus.RESERVED: return 'Reservado';
            case PropertyStatus.EXCHANGED: return 'Permutado';
            default: return status;
        }
    };

    // Mesmo vocabulário/cores do StatusStepper do DealModal (lib/dealWorkflow.ts) —
    // antes a aba Contratos colapsava Proposta/Aprovação/Reserva/Contrato/Assinatura
    // num genérico "Pendente", dessincronizado do status (mais granular) que a
    // Unidade já exibe a partir do mesmo negócio.
    // Locação: a etapa final (COMPLETED) é "Alugado", não "Concluído" — mesmo
    // texto do stepper de Gerenciar Negociação (DealWorkflowBar). A cópia local
    // desta função virou `getDealStatusDisplay` de lib/dealWorkflow em
    // 2026-09-22, quando Venda de Ativos precisou do mesmo vocabulário.
    const getDealStatusDisplay = (status?: string) => statusDaNegociacao(status, 'RENTAL');

    // Status da UNIDADE no mesmo vocabulário da aba Contratos.
    //
    // As duas abas descreviam o mesmo estado com palavras diferentes: a unidade
    // de um contrato em Assinatura aparecia como "Reservado" aqui e "Assinatura"
    // lá — o dado sempre esteve correto (RESERVED é o reflexo certo de
    // ASSINATURA), mas o usuário lia como dessincronia porque as palavras não
    // batiam. Agora a unidade mostra o ESTÁGIO do contrato que a ocupa;
    // "Disponível" só quando não há contrato ativo nenhum.
    const getUnitStatusDisplay = (property: Property) => {
        const deal = deals.find(d => d.status !== 'CANCELLED' &&
            (d.units && d.units.length > 0
                ? d.units.some(u => u.property_id === property.id)
                : d.property_id === property.id));
        if (deal) return getDealStatusDisplay(deal.status);
        // Sem contrato ativo: cai no estado do cadastro. Vendido/Permutado não
        // vêm de contrato de locação, então continuam com o rótulo próprio.
        return { label: getStatusLabel(property.status), color: getStatusColor(property.status) };
    };

    // Valor efetivamente CONTRATADO desta unidade — a PARCELA mensal, não o
    // total do contrato (mesma armadilha de project_locacao_valor_parcela_vs_total:
    // `deal.value`/`unit.value` são a soma/participação no TOTAL; quem carrega o
    // valor mensal é `installment_value`). Uma unidade tem no máximo um
    // contrato ativo (regra de unicidade do commercialService), então o
    // primeiro achado já é o certo.
    /**
     * @param onlyCompleted quando true, considera SÓ contrato fechado
     *   (`COMPLETED`). A coluna da tabela quer o contrato vigente em qualquer
     *   estágio; já a **ocupação financeira** precisa da mesma definição de
     *   "contratado" que a Receita mensal usa — senão dois cards vizinhos
     *   medem coisas diferentes com o mesmo nome, e a ocupação financeira
     *   incorpora negociação que ainda pode não fechar.
     */
    const getContractedRentalValue = (propertyId: string, onlyCompleted = false): number | null => {
        const deal = deals.find(d => d.type === 'RENTAL' &&
            (onlyCompleted ? d.status === 'COMPLETED' : d.status !== 'CANCELLED') &&
            (d.units && d.units.length > 0
                ? d.units.some(u => u.property_id === propertyId)
                : d.property_id === propertyId));
        if (!deal) return null;
        // Contrato legado sem installment_value gravado: cai no value bruto da
        // unidade (ou do negócio, se não houver lista de unidades).
        if (deal.installment_value == null) {
            const unit = deal.units?.find(u => u.property_id === propertyId);
            return unit ? unit.value : deal.value;
        }
        // installment_value é do CONTRATO inteiro. Com várias unidades, rateia
        // pela participação de cada uma no total (mesma proporção de unit.value
        // dentro da soma deal.value) — sem isso, cada unidade mostraria a
        // parcela cheia do contrato, multiplicando o valor.
        const units = deal.units && deal.units.length > 1 ? deal.units : null;
        if (!units) return deal.installment_value;
        const unit = units.find(u => u.property_id === propertyId);
        if (!unit || !(deal.value > 0)) return deal.installment_value;
        return deal.installment_value * (unit.value / deal.value);
    };

    /**
     * A aba Análise inteira, agrupada por empreendimento — **uma consulta,
     * muitos baldes**.
     *
     * Todos os indicadores da aba (ocupação física e financeira, receita,
     * patrimônio, vacância, NOI, WALE, renovação, cobrança) saem daqui, tanto
     * para os KPIs do topo quanto para as linhas da tabela. É de propósito uma
     * fonte só: os dois blocos exibem os mesmos nomes, e mantê-los em contas
     * separadas é exatamente como patrimônio e receita já divergiram entre
     * telas antes da Fase 0.
     *
     * Ver lib/rentalByEmpreendimento.ts e
     * docs/planos/2026-08-12-locacoes-analise-por-empreendimento.md.
     */
    const analysis = useMemo(() => groupRentalAnalysis({
        properties,
        deals,
        empreendimentoByProperty,
        rentalValueOf,
        // `true` = só contrato fechado, a MESMA base da Receita mensal.
        contractedValueOf: (id: string) => getContractedRentalValue(id, true) ?? 0,
        contracts: executiveRaw?.contracts ?? null,
        receivablesByContract: executiveRaw?.receivablesByContract ?? null,
        vacancyEvents,
        noiByProperty: noi?.byProperty ?? null,
        // A janela do NOI é a do useEffect acima (ano corrente até o mês
        // atual); sem ela o cap rate por balde não pode ser anualizado.
        noiMonthsInWindow: noi?.monthsInWindow ?? null,
    }), [properties, deals, empreendimentoByProperty, executiveRaw, vacancyEvents, noi]);

    /** O recorte ativo: um empreendimento, ou a carteira inteira em "Todos".
     *  Empreendimento que sumiu da carteira (filtro salvo apontando para o que
     *  não existe mais) cai no total em vez de zerar a tela. */
    const scope = (analysisEmpId !== 'ALL' && analysis.byId.get(analysisEmpId)) || analysis.total;
    const isAllEmpreendimentos = scope.empreendimentoId === 'ALL';

    // Linhas da tabela "Por empreendimento": busca (§5.2) + ordenação pelo
    // cabeçalho (§6.3). A ordem padrão (maior receita primeiro, "Sem
    // empreendimento" por último) já vem da lib.
    const analysisRows = useMemo(() => {
        const termo = analysisSearch.trim().toLowerCase();
        const filtradas = termo
            ? analysis.rows.filter(r => r.name.toLowerCase().includes(termo))
            : analysis.rows;

        const key = analysisTableColumns.sortColumn as keyof RentalAnalysisScope | null;
        if (!key) return filtradas;

        const direction = analysisTableColumns.sortDirection;
        // Colunas aninhadas no escopo — a tabela mostra uma folha de cada bloco.
        const valorDe = (r: RentalAnalysisScope): string | number | null => {
            switch (analysisTableColumns.sortColumn) {
                case 'financialRate': return r.financial.rate;
                case 'referenceMonthlyRevenue': return r.financial.potential;
                case 'vacancyDays': return vacancyDaysOf(r);
                case 'noi': return noiMeasured(r.noi) ? r.noi!.noi : null;
                case 'waleYears': return r.executive?.wale.years ?? null;
                case 'overdue90Rate': return r.executive?.collection.overdue90Rate ?? null;
                case 'annualRevenue': return r.monthlyRevenue * 12;
                case 'valuePerSqmMax': return r.valuePerSqm.max;
                case 'valuePerSqmMin': return r.valuePerSqm.min;
                case 'valuePerSqmAvg': return r.valuePerSqm.avg;
                default: return (r[key] as string | number | null) ?? null;
            }
        };

        return [...filtradas].sort((a, b) => {
            const av = valorDe(a);
            const bv = valorDe(b);
            // "Não medido" vai sempre para o fim, nos dois sentidos: `null` não é
            // o menor valor, é ausência de valor — ordená-lo como zero faria a
            // coluna afirmar que o empreendimento é o pior da carteira.
            if (av == null && bv == null) return 0;
            if (av == null) return 1;
            if (bv == null) return -1;
            if (typeof av === 'string' || typeof bv === 'string') {
                const cmp = String(av).localeCompare(String(bv), 'pt-BR');
                return direction === 'asc' ? cmp : -cmp;
            }
            return direction === 'asc' ? av - bv : bv - av;
        });
    }, [analysis.rows, analysisSearch, analysisTableColumns.sortColumn, analysisTableColumns.sortDirection]);

    /**
     * Rodapé da tabela "Por empreendimento" — somatório/média sobre as linhas
     * VISÍVEIS (`analysisRows`, já filtradas pela busca), não o total bruto da
     * carteira. Um rodapé de tabela lê como "some/tire a média do que está na
     * tela" — usar `analysis.total` (que ignora a busca) mostraria um número
     * maior que a soma das linhas visíveis sempre que houvesse filtro ativo.
     *
     * Soma: Receita mensal, Receita potencial, Receita anual. Ocupação física,
     * Ocupação financeira e Valor médio /m² são médias PONDERADAS pela base de
     * cada linha — sem busca, o rodapé é igual ao KPI do topo por construção.
     * A conta e o porquê moram em `summarizeAnalysisRows`.
     */
    const analysisFooter = useMemo(() => summarizeAnalysisRows(analysisRows), [analysisRows]);

    /**
     * A aba Análise, agrupada por TIPO DE CLIENTE (`clients.category`) — segundo
     * eixo de partição, independente de empreendimento (cliente não pertence a
     * um único empreendimento). Mesmo bruto já carregado (`deals`/`properties`/
     * `clients`), sem consulta nova. Ver lib/rentalByClientType.ts.
     */
    const clientTypeAnalysis = useMemo(() => groupRentalByClientType({
        deals,
        properties,
        clients,
    }), [deals, properties, clients]);

    // Linhas da tabela "Por tipo de cliente": busca por rótulo + ordenação pelo
    // cabeçalho — mesmo padrão de analysisRows.
    const clientTypeRows = useMemo(() => {
        const termo = clientTypeSearch.trim().toLowerCase();
        const filtradas = termo
            ? clientTypeAnalysis.rows.filter(r => r.label.toLowerCase().includes(termo))
            : clientTypeAnalysis.rows;

        const sortKey = clientTypeTableColumns.sortColumn as keyof RentalClientTypeScope | null;
        if (!sortKey) return filtradas;

        const direction = clientTypeTableColumns.sortDirection;
        return [...filtradas].sort((a, b) => {
            const av = a[sortKey] as string | number | null;
            const bv = b[sortKey] as string | number | null;
            if (av == null && bv == null) return 0;
            if (av == null) return 1;
            if (bv == null) return -1;
            if (typeof av === 'string' || typeof bv === 'string') {
                const cmp = String(av).localeCompare(String(bv), 'pt-BR');
                return direction === 'asc' ? cmp : -cmp;
            }
            return direction === 'asc' ? av - bv : bv - av;
        });
    }, [clientTypeAnalysis.rows, clientTypeSearch, clientTypeTableColumns.sortColumn, clientTypeTableColumns.sortDirection]);

    // A regra mora em `dealBaseValue` (nível do módulo) porque a coluna
    // "Referência Total" da visão mestre soma exatamente este mesmo número.
    const getDealBaseValue = (deal: PropertyDeal): number => dealBaseValue(deal, properties);

    const handleBulkUpdate = async (updates: Partial<Property>) => {
        if (selectedProperties.length === 0) return;

        try {
            setLoading(true);
            await commercialService.updatePropertiesBatch(selectedProperties, updates);
            notify(`${selectedProperties.length} imóveis atualizados com sucesso!`);
            setSelectedProperties([]);
            loadData();
        } catch (err: any) {
            notify('Erro na atualização em massa: ' + (err.message || 'Erro desconhecido'), 'error');
        } finally {
            setLoading(false);
        }
    };

    // Inteligência de Aluguéis — precifica rental_price das unidades do prédio
    // selecionado (R$/m² ou aluguel-alvo total), com o score sendo área × regras
    // da aba Inteligência. Espelha handleApplyPricing do SalesModule na mecânica,
    // mas grava SOMENTE rental_price. Os pesos hedônicos saíram daqui em
    // 2026-09-11 e de Venda em 2026-09-12.
    const handleApplyRentalPricing = async (config: RentalPricingConfig) => {
        if (!selectedBuildingId) return;
        try {
            setLoading(true);
            const units = properties.filter(p => p.parent_id === selectedBuildingId);
            // Regras da aba "Inteligência" (rental_pricing_rules): somadas por
            // unidade, entram como fator sobre a área — é o único ajuste do score
            // em locação. Best-effort: se a resolução de atributos falhar (ex:
            // ponte com empreendimento indisponível), segue sem ajuste (só área).
            let adjustPctByPropertyId: Record<string, number> = {};
            let breakdownByProperty: Record<string, AdjustmentBreakdown> = {};
            try {
                const rules = await rentalPricingRuleService.list(selectedBuildingId);
                const attrs = await rentalPricingRuleService.resolveUnitAttributes(units, effectiveOrganizationId);
                breakdownByProperty = computeAdjustmentBreakdown(attrs, rules);
                adjustPctByPropertyId = Object.fromEntries(
                    Object.entries(breakdownByProperty)
                        .filter(([, b]) => b.totalPct !== 0)
                        .map(([id, b]) => [id, b.totalPct]),
                );
            } catch (ruleErr) {
                console.warn('[RentalsModule] regras de ajuste indisponíveis, seguindo sem elas:', ruleErr);
            }
            // `WithSplit` devolve, além dos aluguéis, o contrafactual exato de cada
            // unidade (quanto ela receberia sem regra nenhuma) — é o que vai para
            // o registro da aplicação e permite a coluna "Regras da Inteligência"
            // mostrar R$ por regra sem estimar.
            const { units: updated, splitByPropertyId } =
                rentalPricingService.calculateRentsWithSplit(units, config, adjustPctByPropertyId);
            if (updated.length === 0) {
                notify('Nenhuma unidade elegível para precificação neste edifício.', 'error');
                return;
            }
            await commercialService.savePropertiesBatch(updated);
            // Registro do que gerou cada aluguel (pricing_rule_applications).
            // Best-effort: o preço já está gravado, e perder o registro não pode
            // desfazer a precificação — a coluna cai na estimativa ao vivo.
            if (effectiveOrganizationId) {
                try {
                    await pricingRuleApplicationService.saveBatch(buildApplicationRows({
                        organizationId: effectiveOrganizationId,
                        buildingPropertyId: selectedBuildingId,
                        purpose: 'RENTAL',
                        breakdownByProperty,
                        splitByPropertyId,
                    }));
                } catch (appErr) {
                    console.warn('[RentalsModule] registro da aplicação das regras não gravado:', appErr);
                }
            }
            // Mantém a tabela de aluguéis ATIVA coerente com o novo vigente: sem isso
            // o Portal do Corretor (lê o item da versão ativa) mostraria valor defasado
            // e reativar a versão sobrescreveria o vigente de volta. No-op se não há
            // tabela ativa. Ver rentalPriceTableService.syncActiveTableItems.
            const rentByPropertyId = Object.fromEntries(
                updated.filter(u => u.id != null).map(u => [u.id as string, Number(u.rental_price ?? 0)]),
            );
            const sync = await rentalPriceTableService.syncActiveTableItems(selectedBuildingId, rentByPropertyId);
            // Volta para "Unidades" — não há mais diálogo pra fechar, mas o
            // usuário quer ver o resultado (aluguéis atualizados) na lista.
            setActiveTab('inventory');
            const rulesNote = Object.keys(adjustPctByPropertyId).length > 0
                ? ` (${Object.keys(adjustPctByPropertyId).length} com ajuste da aba Inteligência)`
                : '';
            notify(
                sync.hadActiveTable
                    ? `${updated.length} unidades precificadas${rulesNote} — tabela de aluguéis ativa também atualizada.`
                    : `${updated.length} unidades precificadas${rulesNote} com sucesso usando Inteligência Hedônica!`,
            );
            loadData();
        } catch (err: any) {
            notify('Erro ao aplicar inteligência de aluguéis: ' + (err.message || 'Erro desconhecido'), 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleSelectProperty = (id: string) => {
        setSelectedProperties(prev =>
            prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
        );
    };

    // Seleção de intervalo com Shift+clique (§10.1) — só existe hoje na visão em
    // grade, onde o checkbox de seleção em lote mora.
    const [lastCheckedIndex, setLastCheckedIndex] = useState<number | null>(null);
    const handleRowCheck = (id: string, index: number, shiftKey: boolean) => {
        if (shiftKey && lastCheckedIndex !== null) {
            const [start, end] = lastCheckedIndex < index ? [lastCheckedIndex, index] : [index, lastCheckedIndex];
            const rangeIds = filteredProperties.slice(start, end + 1).map(p => p.id);
            setSelectedProperties(prev => Array.from(new Set([...prev, ...rangeIds])));
        } else {
            handleSelectProperty(id);
            setLastCheckedIndex(index);
        }
    };



    const PropertyCard: React.FC<{
        property: Property,
        onEdit: () => void,
        onDelete: () => void,
        onRegisterDeal: () => void,
        /** Resolve rótulo+cor no vocabulário do contrato (ver getUnitStatusDisplay). */
        getStatusDisplay: (p: Property) => { label: string; color: string },
        selected?: boolean,
        onSelect?: (shiftKey: boolean) => void,
        compact?: boolean
    }> = ({ property, onEdit, onDelete, onRegisterDeal, getStatusDisplay, selected, onSelect, compact }) => (
        <div 
            onClick={() => {
                if (property.type === 'BUILDING' && !selectedBuildingId) {
                    setSelectedBuildingId(property.id);
                }
            }}
            className={`bg-white border rounded-[10px] overflow-hidden group hover:shadow-lg transition-all duration-300 cursor-pointer ${compact ? 'scale-95 origin-top' : ''} ${selected ? 'border-blue-500 ring-4 ring-blue-500/10' : 'border-gray-200'}`}
        >
            <div className="aspect-[16/11] bg-gray-100 relative overflow-hidden">
                <div className="absolute top-6 left-6 z-10" onClick={(e) => e.stopPropagation()}>
                    <input
                        type="checkbox"
                        checked={selected}
                        title="Dica: segure Shift e clique para selecionar um intervalo"
                        onChange={(e) => { e.stopPropagation(); onSelect?.((e.nativeEvent as MouseEvent).shiftKey); }}
                        className="w-6 h-6 rounded-lg border-white/20 bg-white/10 backdrop-blur-md text-blue-600 focus:ring-blue-500 cursor-pointer shadow-xl transition-all accent-blue-600"
                    />
                </div>
                <div className="absolute top-6 right-6 z-10 flex flex-col gap-2 scale-90 origin-top-right">
                    <span className={`text-sm font-normal drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] ${getStatusDisplay(property).color}`}>
                        {getStatusDisplay(property).label}
                    </span>
                    <div className="flex gap-2">
                        <button onClick={(e) => { e.stopPropagation(); onEdit(); }} className="p-2 bg-white/90 backdrop-blur-md rounded-xl text-gray-600 hover:text-blue-600 shadow-lg transition-all"><Edit className="w-4 h-4" /></button>
                        <button onClick={(e) => { e.stopPropagation(); onDelete(); }} className="p-2 bg-white/90 backdrop-blur-md rounded-xl text-gray-600 hover:text-red-500 shadow-lg transition-all"><Trash2 className="w-4 h-4" /></button>
                    </div>
                </div>
                {property.client_id && (
                    <div className="absolute top-24 left-6 z-10 animate-in fade-in zoom-in-95 duration-300">
                        <div className="px-4 py-2 bg-white/90 backdrop-blur-md rounded-2xl border border-white shadow-xl flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-blue-600" />
                            <span className="text-[9px] font-black text-blue-900 uppercase tracking-widest leading-none">
                                {clients.find(c => c.id === property.client_id)?.name || 'Proprietário'}
                            </span>
                        </div>
                    </div>
                )}
                {property.images?.[0] ? (
                    <img src={property.images[0]} alt={property.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-1000" />
                ) : <div className="w-full h-full flex items-center justify-center"><Home className="w-16 h-16 text-gray-200" /></div>}
                <div className="absolute inset-x-0 bottom-0 p-8 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-white">
                    <div className="flex items-center gap-2 mb-2">
                        <MapPin className="w-4 h-4 text-blue-400" />
                        <span className="text-xs font-black text-blue-200 uppercase tracking-widest leading-none">
                            {property.type === 'BUILDING' ? (property.address.split('-')[1]?.trim() || property.address) : (properties.find(p => p.id === property.parent_id)?.name || 'Unidade Independente')}
                        </span>
                    </div>
                    <h3 className="text-xl font-black leading-tight mb-2 group-hover:text-blue-400 transition-colors">{property.name}</h3>
                    <div className="flex items-center gap-4 text-gray-300 font-bold text-xs uppercase tracking-widest">
                        <span>{property.type === 'BUILDING' ? 'Edifício' : property.type}</span>
                        <span>• {property.area} m²</span>
                    </div>
                </div>
            </div>
            <div className="p-8">
                {empreendimentoByProperty[property.id] && (
                    /* Tipografia conforme §21/§7 (sentence case, peso normal) — o resto
                       deste card é legado "gritado" e está pendente de migração; código novo
                       não reproduz o estilo deprecado. */
                    <div className="flex flex-col mb-4">
                        <span className="text-xs font-semibold text-slate-500 mb-1">Empreendimento</span>
                        <EmpreendimentoCell value={empreendimentoByProperty[property.id]} />
                    </div>
                )}
                <div className="flex items-center justify-between mb-6">
                    <div className="flex flex-col">
                        <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Aluguel Sugerido</span>
                        <span className="text-2xl font-black text-gray-900 font-mono tracking-tighter">
                            {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(rentalValueOf(property))}
                        </span>
                    </div>
                </div>
                
                <div className="flex flex-wrap gap-2 mb-6">
                    <div className="flex-1 bg-gray-50 p-3 rounded-2xl flex flex-col items-center justify-center border border-gray-100">
                        <span className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1">Valor m²</span>
                        <span className="text-xs font-black text-gray-700">
                            {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(rentalValueOf(property) / (property.private_area || property.area || 1))}
                        </span>
                    </div>
                    {property.position_type && (
                        <div className="bg-blue-50 p-3 rounded-2xl flex flex-col items-center justify-center border border-blue-100">
                            <span className="text-[8px] font-black text-blue-600 uppercase tracking-widest mb-1">Posição</span>
                            <span className="text-xs font-black text-blue-700 uppercase">
                                {property.position_type === 'FRONT' ? 'Frente' : property.position_type === 'BACK' ? 'Fundo' : 'Lat.'}
                            </span>
                        </div>
                    )}
                    {property.sun_orientation && (
                        <div className="bg-amber-50 p-3 rounded-2xl flex flex-col items-center justify-center border border-amber-100">
                            <span className="text-[8px] font-black text-amber-600 uppercase tracking-widest mb-1">Sol</span>
                            <span className="text-xs font-black text-amber-700 uppercase">
                                {property.sun_orientation === 'NORTH' ? 'Norte' : property.sun_orientation === 'EAST' ? 'Leste' : 'Oeste'}
                            </span>
                        </div>
                    )}
                </div>
                <button
                    onClick={(e) => { e.stopPropagation(); onRegisterDeal(); }}
                    className="w-full py-4 bg-gray-900 text-white rounded-2xl font-black text-button uppercase tracking-[0.2em] hover:bg-blue-600 transition-all active:scale-95 shadow-xl shadow-gray-900/10 hover:shadow-blue-600/20"
                >
                    Registrar Negócio
                </button>
            </div>
        </div>
    );

    // Toast de Notificação — §13 (compartilhado entre a lista e a tela do imóvel)
    const notificationToast = notification && (
        <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
            notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            {notification.message}
        </div>
    );

    // Editar/criar imóvel abre uma tela dedicada (UI_PATTERNS §2: fluxo multi-aba),
    // não um painel — a lista fica atrás e volta pelo "Voltar" do cabeçalho.
    if (isPropertyModalOpen) {
        return (
            <div>
                <PropertyModal
                    renderMode="page"
                    isOpen
                    onClose={() => { setIsPropertyModalOpen(false); setEditingProperty(undefined); }}
                    onSubmit={handleSaveProperty}
                    initialData={editingProperty}
                    defaultPurpose="RENTAL"
                    buildings={properties.filter(p => p.type === 'BUILDING')}
                    organizationId={organizationId}
                />
                {notificationToast}
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-20">
            {/* Header — §20 (flat, sem hero). */}
            <div className="flex items-center gap-3">
                {selectedBuildingId && (
                    <button
                        onClick={() => setSelectedBuildingId(null)}
                        className="h-9 w-9 flex items-center justify-center bg-gray-50 hover:bg-gray-100 text-gray-600 rounded-[6px] transition-all"
                        title="Voltar para Edifícios"
                    >
                        <ChevronDown className="w-4 h-4 rotate-90" />
                    </button>
                )}
                <div>
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">
                        {currentBuilding ? 'Gestão de Unidades' : 'Gestão de Locações'}
                    </h1>
                    <p className="text-gray-400 text-sm mt-1.5 font-medium">
                        {currentBuilding ? `Administração de ativos para ${currentBuilding.name}` : 'Controle de inventário, ocupação e performance imobiliária.'}
                    </p>
                </div>
            </div>

            {/* Toolbar de abas da visão mestre — mesmo padrão §19.1 da toolbar de
                "Gestão de Unidades" (trilho cinza dentro de card branco). Os KPIs que
                ficavam soltos aqui (Ativos sob gestão, Receita mensal, Yield mensal,
                Taxa de ocupação, Valor patrimonial) migraram para dentro da aba "Análise",
                a pedido do usuário. */}
            {!currentBuilding && (
                <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                    <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                        <button type="button" role="tab" aria-selected={activeTab === 'inventory'} tabIndex={activeTab === 'inventory' ? 0 : -1}
                            onClick={() => setActiveTab('inventory')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'inventory' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <HomeIcon className="w-3.5 h-3.5" />
                            Imóveis
                        </button>
                        <button type="button" role="tab" aria-selected={activeTab === 'analysis'} tabIndex={activeTab === 'analysis' ? 0 : -1}
                            onClick={() => setActiveTab('analysis')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'analysis' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <BarChart3 className="w-3.5 h-3.5" />
                            Análise
                        </button>
                    </div>
                </div>
            )}

            {/* Seletor de escopo (§5.3) — controla QUAL carteira os indicadores
                abaixo descrevem. Fica acima dos KPIs de propósito: o dado não
                pode aparecer antes do controle que decide de quem ele fala. */}
            {!currentBuilding && activeTab === 'analysis' && (
                <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor="analysis-emp" className="text-xs font-semibold text-slate-500">Empreendimento</label>
                        <select
                            id="analysis-emp"
                            value={analysisEmpId}
                            onChange={e => setAnalysisEmpId(e.target.value)}
                            className="h-9 pl-3 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer enabled:hover:border-gray-400"
                        >
                            <option value="ALL">Todos os empreendimentos ({analysis.total.unitsCount} unidades)</option>
                            {/* Balde sem unidade e sem locação fechada (só contrato
                                órfão) não é recorte que se escolha: "Sem
                                empreendimento (0 unidades)" levava a uma tela vazia.
                                Ele continua na tabela, para a soma fechar. */}
                            {analysis.rows.filter(r => r.unitsCount > 0 || r.dealsCount > 0).map(r => (
                                <option key={r.empreendimentoId} value={r.empreendimentoId}>
                                    {r.name} ({r.unitsCount} unidade{r.unitsCount === 1 ? '' : 's'})
                                </option>
                            ))}
                        </select>
                    {/* Leitura: quais indicadores sobem para a primeira dobra.
                        Mesmo trilho das abas (§19.1), em escala de escopo; colado
                        ao seletor de empreendimento — os dois decidem o recorte. */}
                    <div role="radiogroup" aria-label="Leitura da análise" className="flex items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 sm:ml-2">
                        {LEITURAS.map(l => (
                            <button
                                key={l.id}
                                type="button"
                                role="radio"
                                aria-checked={analysisLeitura === l.id}
                                onClick={() => setAnalysisLeitura(l.id)}
                                title={l.dica}
                                className={`px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${analysisLeitura === l.id ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                            >
                                {l.label}
                            </button>
                        ))}
                    </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                        {!isAllEmpreendimentos && (
                            <button
                                onClick={() => setAnalysisEmpId('ALL')}
                                className="flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] text-sm font-medium text-gray-600 hover:text-gray-900 transition-all shrink-0"
                            >
                                <X className="w-4 h-4" />
                                Ver todos os empreendimentos
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={copiarLinkDaAnalise}
                            className="flex items-center gap-1.5 h-9 px-3 rounded-[6px] text-sm font-medium text-gray-600 hover:text-gray-900 transition-all whitespace-nowrap"
                            title="Copia o endereço desta análise — abre no mesmo empreendimento e na mesma leitura"
                        >
                            {linkCopiado ? <Check className="w-4 h-4 text-emerald-600" /> : <Link2 className="w-4 h-4" />}
                            {linkCopiado ? 'Link copiado' : 'Copiar link'}
                        </button>
                    </div>
                </div>
            )}

            {/* KPIs executivos, gráficos e detalhamento do recorte ativo — ver
                components/rentals/RentalAnalysisOverview.tsx. O comparativo
                por empreendimento (gráfico de receita) só aparece em "Todos":
                com um empreendimento escolhido, os KPIs já falam dele.
                A soma das linhas da tabela abaixo fecha com os KPIs por
                construção — as duas coisas saem do mesmo `groupRentalAnalysis`. */}
            {!currentBuilding && activeTab === 'analysis' && (
                <RentalAnalysisOverview
                    scope={scope}
                    rows={analysis.rows}
                    isAll={isAllEmpreendimentos}
                    onSelectEmpreendimento={setAnalysisEmpId}
                    showDetail={showDetail}
                    onToggleDetail={() => setShowDetail(!showDetail)}
                    sources={analysisSources}
                    onRetry={() => setAnalysisReload(n => n + 1)}
                    leitura={analysisLeitura}
                    onNavigate={irParaDaAnalise}
                    onOpenUnit={cell => {
                        // A torre da unidade, no inventário — onde ela se edita.
                        if (cell.parentId) setSelectedBuildingId(cell.parentId);
                        setActiveTab('inventory');
                    }}
                />
            )}

            {/* Tabela por empreendimento — toolbar acoplada (§5.2). */}
            {!currentBuilding && activeTab === 'analysis' && isAllEmpreendimentos && (
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="p-2 border-b border-gray-100 bg-white">
                        <div className="flex flex-wrap gap-2.5 items-center">
                            <div className="relative flex-[1_1_16rem] min-w-0">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Buscar empreendimento..."
                                    aria-label="Buscar empreendimento"
                                    value={analysisSearch}
                                    onChange={e => setAnalysisSearch(e.target.value)}
                                    className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                />
                            </div>
                            <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                <ColumnConfigButton
                                    columns={ANALYSIS_COLUMNS}
                                    visibleColumns={analysisTableColumns.visibleColumns}
                                    showColumnConfig={analysisTableColumns.showColumnConfig}
                                    onToggleShow={() => analysisTableColumns.setShowColumnConfig(!analysisTableColumns.showColumnConfig)}
                                    onToggleColumn={analysisTableColumns.toggleColumn}
                                    onReset={analysisTableColumns.resetColumns}
                                />
                                <button
                                    onClick={() => analysisCols.autoFit()}
                                    className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                    title="Ajustar largura das colunas ao conteúdo"
                                    aria-label="Ajustar largura das colunas ao conteúdo"
                                >
                                    <MoveHorizontal className="w-4 h-4" />
                                </button>
                                <button
                                    onClick={exportarAnalise}
                                    disabled={analysisRows.length === 0}
                                    className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                                    title={analysisRows.length === 0 ? 'Nada para exportar: nenhuma linha na tabela' : 'Exportar a tabela para Excel (colunas visíveis, na ordem da tela)'}
                                    aria-label="Exportar a tabela para Excel"
                                >
                                    <Download className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>

                    {analysisRows.length === 0 ? (
                        <div className="text-center py-12">
                            <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum empreendimento encontrado</h3>
                            <p className="text-sm text-gray-500">
                                {analysisSearch
                                    ? 'Tente ajustar a busca.'
                                    : 'Vincule os imóveis de locação a um empreendimento pelo Espelho de Locações.'}
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-auto max-h-[70vh]">
                            <table ref={analysisCols.tableRef} data-fixas={1} className={`text-left ${analysisCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: analysisTableTotalWidth, minWidth: '100%' }}>
                                <caption className="sr-only">Análise por empreendimento — escolha um empreendimento para recortar a aba</caption>
                                <colgroup>
                                    {ANALYSIS_COLUMNS.filter(c => analysisTableColumns.visibleColumns.includes(c.key)).map(c => (
                                        <col key={c.key} data-col-key={c.key} style={{ width: `${analysisCols.getWidth(c.key)}px` }} />
                                    ))}
                                    {/* Espaçador (§6.1.1): absorve a folga quando a soma
                                        das colunas é menor que o container, para a borda
                                        da última coluna não andar a cada arraste. */}
                                    <col />
                                </colgroup>
                                <thead>
                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        {ANALYSIS_COLUMNS.filter(c => analysisTableColumns.visibleColumns.includes(c.key)).map(c => (
                                            <SortableHeader
                                                key={c.key}
                                                colKey={c.key}
                                                label={c.label}
                                                uppercase={false}
                                                sortColumn={analysisTableColumns.sortColumn}
                                                sortDirection={analysisTableColumns.sortDirection}
                                                onSort={analysisTableColumns.handleColumnSort}
                                                className={`px-6 py-2 border-r border-gray-100 overflow-hidden ${c.key === 'name' ? 'sticky left-0 z-20 bg-white' : ''}`}
                                            >
                                                <analysisCols.ResizeHandle colKey={c.key} />
                                            </SortableHeader>
                                        ))}
                                        <th aria-hidden="true" className="border-r border-gray-100"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {analysisRows.map(row => (
                                        // Clique na linha = a ação dominante desta tabela
                                        // (§9.1): recortar a aba para o empreendimento.
                                        <tr
                                            key={row.empreendimentoId}
                                            className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                                            onClick={() => setAnalysisEmpId(row.empreendimentoId)}
                                            title={`Ver a análise de ${row.name}`}
                                        >
                                            {ANALYSIS_COLUMNS.filter(c => analysisTableColumns.visibleColumns.includes(c.key)).map(c => (
                                                <td
                                                    key={c.key}
                                                    className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm ${
                                                        // Fixa à esquerda: a partir de "Vencido > 90 dias" o
                                                        // nome sumia e não se sabia de qual linha era o número.
                                                        c.key === 'name' ? 'sticky left-0 z-[1] bg-white group-hover:bg-[#f7fbff] ' : ''
                                                    }${
                                                        c.key === 'monthlyRevenue' || c.key === 'noi'
                                                            || c.key === 'referenceMonthlyRevenue' || c.key === 'annualRevenue'
                                                            || c.key === 'valuePerSqmMax' || c.key === 'valuePerSqmMin' || c.key === 'valuePerSqmAvg'
                                                            ? 'font-medium text-gray-800'
                                                            : c.key === 'name'
                                                                ? 'font-normal text-gray-700 truncate'
                                                                : 'font-normal text-gray-600'
                                                    }`}
                                                >
                                                    {c.key === 'name' ? (
                                                        // O clique na linha é do mouse; o teclado e o
                                                        // leitor de tela chegam pelo nome, que é botão.
                                                        <button
                                                            type="button"
                                                            onClick={e => { e.stopPropagation(); setAnalysisEmpId(row.empreendimentoId); }}
                                                            className="max-w-full truncate text-left rounded-[4px] hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                                                            aria-label={`Ver a análise de ${row.name}`}
                                                        >
                                                            {renderAnalysisCell(c.key, row)}
                                                        </button>
                                                    ) : renderAnalysisCell(c.key, row)}
                                                </td>
                                            ))}
                                            <td aria-hidden="true"></td>
                                        </tr>
                                    ))}
                                </tbody>
                                {/* Rodapé (§6.7-adjacente, mesmo padrão do modo Unidades
                                    acima): soma nas 3 colunas de receita, média PONDERADA nas
                                    3 de ocupação/valor-m² pedidas pelo usuário — as demais
                                    colunas ficam em branco, não "0". */}
                                <tfoot>
                                    <tr className="border-t border-gray-100 bg-gray-50/80">
                                        {ANALYSIS_COLUMNS.filter(c => analysisTableColumns.visibleColumns.includes(c.key)).map((c, idx) => (
                                            <td
                                                key={c.key}
                                                className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm ${c.key === 'name' ? 'sticky left-0 z-[1] bg-gray-50 ' : ''}${
                                                    ['monthlyRevenue', 'referenceMonthlyRevenue', 'annualRevenue', 'valuePerSqmAvg'].includes(c.key)
                                                        ? 'font-medium text-gray-800'
                                                        : 'font-normal text-gray-500'
                                                }`}
                                            >
                                                {idx === 0
                                                    ? (analysisSearch.trim() ? 'Total das linhas filtradas' : 'Total da carteira')
                                                    : renderAnalysisFooterCell(c.key, analysisFooter)}
                                            </td>
                                        ))}
                                        <td aria-hidden="true"></td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* Tabela por tipo de cliente — segundo eixo de partição da aba
                Análise (ver lib/rentalByClientType.ts), mesma toolbar acoplada
                (§5.2) da tabela "Por empreendimento". Sem clique-para-filtrar:
                não existe "escopo de tipo de cliente" como existe para
                empreendimento. */}
            {!currentBuilding && activeTab === 'analysis' && isAllEmpreendimentos && (
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden mt-3">
                    <div className="p-2 border-b border-gray-100 bg-white">
                        <div className="flex flex-wrap gap-2.5 items-center">
                            <div className="relative flex-[1_1_16rem] min-w-0">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Buscar tipo de cliente..."
                                    aria-label="Buscar tipo de cliente"
                                    value={clientTypeSearch}
                                    onChange={e => setClientTypeSearch(e.target.value)}
                                    className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                />
                            </div>
                            <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                <ColumnConfigButton
                                    columns={CLIENT_TYPE_COLUMNS}
                                    visibleColumns={clientTypeTableColumns.visibleColumns}
                                    showColumnConfig={clientTypeTableColumns.showColumnConfig}
                                    onToggleShow={() => clientTypeTableColumns.setShowColumnConfig(!clientTypeTableColumns.showColumnConfig)}
                                    onToggleColumn={clientTypeTableColumns.toggleColumn}
                                    onReset={clientTypeTableColumns.resetColumns}
                                />
                                <button
                                    onClick={() => clientTypeCols.autoFit()}
                                    className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                    title="Ajustar largura das colunas ao conteúdo"
                                >
                                    <MoveHorizontal className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>

                    {clientTypeRows.length === 0 ? (
                        <div className="text-center py-12">
                            <User className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum tipo de cliente encontrado</h3>
                            <p className="text-sm text-gray-500">
                                {clientTypeSearch
                                    ? 'Tente ajustar a busca.'
                                    : 'Nenhum contrato de locação fechado tem cliente vinculado.'}
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-auto max-h-[70vh]">
                            <table ref={clientTypeCols.tableRef} data-fixas={1} className={`text-left ${clientTypeCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: clientTypeTableTotalWidth, minWidth: '100%' }}>
                                <caption className="sr-only">Análise por tipo de cliente</caption>
                                <colgroup>
                                    {CLIENT_TYPE_COLUMNS.filter(c => clientTypeTableColumns.visibleColumns.includes(c.key)).map(c => (
                                        <col key={c.key} data-col-key={c.key} style={{ width: `${clientTypeCols.getWidth(c.key)}px` }} />
                                    ))}
                                    {/* Espaçador (§6.1.1) — mesma posição da tabela irmã. */}
                                    <col />
                                </colgroup>
                                <thead>
                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        {CLIENT_TYPE_COLUMNS.filter(c => clientTypeTableColumns.visibleColumns.includes(c.key)).map(c => (
                                            <SortableHeader
                                                key={c.key}
                                                colKey={c.key}
                                                label={c.label}
                                                uppercase={false}
                                                sortColumn={clientTypeTableColumns.sortColumn}
                                                sortDirection={clientTypeTableColumns.sortDirection}
                                                onSort={clientTypeTableColumns.handleColumnSort}
                                                className="px-6 py-2 border-r border-gray-100 overflow-hidden"
                                            >
                                                <clientTypeCols.ResizeHandle colKey={c.key} />
                                            </SortableHeader>
                                        ))}
                                        <th aria-hidden="true" className="border-r border-gray-100"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {clientTypeRows.map(row => (
                                        <tr key={row.categoryId} className="hover:bg-blue-50/50 transition-colors">
                                            {CLIENT_TYPE_COLUMNS.filter(c => clientTypeTableColumns.visibleColumns.includes(c.key)).map(c => (
                                                <td
                                                    key={c.key}
                                                    className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm ${
                                                        c.key === 'avgRentalValue' || c.key === 'avgValuePerSqm'
                                                            ? 'font-medium text-gray-800'
                                                            : c.key === 'label'
                                                                ? 'font-normal text-gray-700 truncate'
                                                                : 'font-normal text-gray-600'
                                                    }`}
                                                >
                                                    {renderClientTypeCell(c.key, row)}
                                                </td>
                                            ))}
                                            <td aria-hidden="true"></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* Com um empreendimento escolhido, o lugar da tabela vira o lembrete
                do recorte — senão o usuário lê os KPIs como se fossem da carteira. */}
            {!currentBuilding && activeTab === 'analysis' && !isAllEmpreendimentos && (
                <p className="text-sm text-gray-500">
                    Mostrando apenas <strong className="font-medium text-gray-700">{scope.name}</strong>.{' '}
                    <button onClick={() => setAnalysisEmpId('ALL')} className="text-blue-600 hover:text-blue-800 font-medium">
                        Ver todos os empreendimentos
                    </button>
                </p>
            )}

            {/* Toolbar de abas — ui_ux_guia_unificado.md §19.1: card branco externo
                envolvendo o trilho cinza interno onde ficam os botões das abas.
                Antes só existia o trilho, sem o card — abas ficavam "soltas" na
                página. "Inteligência de aluguéis" era um botão à direita, fora do
                trilho, abrindo um modal — virou aba (a pedido do usuário) igual
                às demais. */}
            {selectedBuildingId && (
                <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                    <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                        <button type="button" role="tab" aria-selected={activeTab === 'inventory'} tabIndex={activeTab === 'inventory' ? 0 : -1}
                            onClick={() => setActiveTab('inventory')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'inventory' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <HomeIcon className="w-3.5 h-3.5" />
                            Unidades
                        </button>
                        <button type="button" role="tab" aria-selected={activeTab === 'deals'} tabIndex={activeTab === 'deals' ? 0 : -1}
                            onClick={() => setActiveTab('deals')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'deals' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <Tag className="w-3.5 h-3.5" />
                            Contratos
                        </button>
                        <button type="button" role="tab" aria-selected={activeTab === 'dashboard'} tabIndex={activeTab === 'dashboard' ? 0 : -1}
                            onClick={() => setActiveTab('dashboard')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'dashboard' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <TrendingUp className="w-3.5 h-3.5" />
                            Resultados
                        </button>
                        <button type="button" role="tab" aria-selected={activeTab === 'renewals'} tabIndex={activeTab === 'renewals' ? 0 : -1}
                            onClick={() => setActiveTab('renewals')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'renewals' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Renovações
                            {renewalsBadge > 0 && (
                                <span className="ml-0.5 px-1.5 rounded-[6px] bg-amber-100 text-amber-700 text-xs font-medium">
                                    {renewalsBadge}
                                </span>
                            )}
                        </button>
                        {/* Reajuste anual tem aba própria: Renovações trata só o contrato
                            que chega ao fim (pedido 24/11/2026). */}
                        <button type="button" role="tab" aria-selected={activeTab === 'reajustes'} tabIndex={activeTab === 'reajustes' ? 0 : -1}
                            onClick={() => setActiveTab('reajustes')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'reajustes' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <Percent className="w-3.5 h-3.5" />
                            Reajustes
                        </button>
                        <button type="button" role="tab" aria-selected={activeTab === 'brokers'} tabIndex={activeTab === 'brokers' ? 0 : -1}
                            onClick={() => setActiveTab('brokers')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'brokers' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <User className="w-3.5 h-3.5" />
                            Corretores
                        </button>
                        <button type="button" role="tab" aria-selected={activeTab === 'price-tables'} tabIndex={activeTab === 'price-tables' ? 0 : -1}
                            onClick={() => setActiveTab('price-tables')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'price-tables' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <DollarSign className="w-3.5 h-3.5" />
                            Tabela de aluguéis
                        </button>
                        <button type="button" role="tab" aria-selected={activeTab === 'intelligence'} tabIndex={activeTab === 'intelligence' ? 0 : -1}
                            onClick={() => setActiveTab('intelligence')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'intelligence' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                        >
                            <Sliders className="w-3.5 h-3.5" />
                            Inteligência
                        </button>
                    </div>
                </div>
            )}

            {/* Content */}
            {activeTab === 'inventory' && (
                <div className="space-y-6">
                    {/* Toolbar acoplada à tabela (§5.2, padrão OpuraDocsModule/GED) — toolbar e
                        conteúdo dividem um único card (border/rounded/shadow só no container
                        pai); a costura visível entre os dois é o border-b da toolbar. */}
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="flex flex-wrap gap-2.5 items-center p-2 border-b border-gray-100 bg-white">
                        <div className="relative flex-[1_1_16rem] min-w-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder={selectedBuildingId ? "Buscar por unidade ou bloco..." : "Escolha um empreendimento para gerenciar..."}
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>
                        <button className="flex items-center gap-1.5 h-9 px-3 rounded-[6px] text-sm font-medium bg-gray-50 text-gray-600 hover:bg-gray-100 transition-all whitespace-nowrap">
                            <Filter className="w-4 h-4" />
                            Mais filtros
                        </button>

                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            {/* ColumnConfigButton — só faz sentido em modo lista (§5.1): grade e torre não renderizam <table>. */}
                            {viewMode === 'list' && (
                                <>
                                    <ColumnConfigButton
                                        columns={PROPERTY_COLUMNS.filter(c => c.key !== 'actions')}
                                        visibleColumns={unitsTableColumns.visibleColumns}
                                        showColumnConfig={unitsTableColumns.showColumnConfig}
                                        onToggleShow={() => unitsTableColumns.setShowColumnConfig(!unitsTableColumns.showColumnConfig)}
                                        onToggleColumn={unitsTableColumns.toggleColumn}
                                        onReset={unitsTableColumns.resetColumns}
                                    />
                                    {/* Ajustar largura ao conteúdo (§6.1.2) — sob comando explícito, nunca
                                        automático. Duplo clique no divisor da coluna já significa "restaurar padrão". */}
                                    <button
                                        onClick={() => unitsCols.autoFit()}
                                        className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                        title="Ajustar largura das colunas ao conteúdo"
                                    >
                                        <MoveHorizontal className="w-4 h-4" />
                                    </button>
                                    <div className="w-px h-5 bg-gray-200 mx-0.5"></div>
                                </>
                            )}
                            <button onClick={() => setViewMode('grid')} className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`} title="Grade"><LayoutGrid className="w-4 h-4" /></button>
                            <button onClick={() => setViewMode('list')} className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`} title="Lista"><List className="w-4 h-4" /></button>
                            {selectedBuildingId && (
                                <button onClick={() => setViewMode('tower')} className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'tower' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`} title="Torre"><Building2 className="w-4 h-4" /></button>
                            )}
                        </div>
                    </div>

                    {/* Property Display — sem bg/border/rounded próprios: já está dentro do
                        card acoplado toolbar+conteúdo (ver abertura acima) */}
                    {loading ? (
                        <div className="text-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                            <p className="mt-2 text-gray-500">Consultando inventário...</p>
                        </div>
                    ) : filteredProperties.length > 0 ? (
                        <>
                            {viewMode === 'grid' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 p-4">
                                    {filteredProperties.map((property, index) => (
                                        <PropertyCard
                                            key={property.id}
                                            property={property}
                                            selected={selectedProperties.includes(property.id)}
                                            onSelect={(shiftKey) => handleRowCheck(property.id, index, shiftKey)}
                                            onEdit={() => { setEditingProperty(property); setIsPropertyModalOpen(true); }}
                                            onDelete={() => handleDeleteProperty(property.id)}
                                            onRegisterDeal={() => {
                                                setEditingDeal({
                                                    id: '', property_id: property.id, client_id: '', type: 'RENTAL',
                                                    value: rentalValueOf(property), date: new Date().toISOString().split('T')[0], status: 'PENDING',
                                                    // O contrato nasce com esta unidade; outras podem ser
                                                    // acrescentadas na aba Unidade do DealModal.
                                                    units: [{ property_id: property.id, value: rentalValueOf(property), is_primary: true }]
                                                });
                                                setIsDealModalOpen(true);
                                            }}
                                            getStatusDisplay={getUnitStatusDisplay}
                                        />
                                    ))}
                                </div>
                            )}

                            {viewMode === 'list' && (
                                <div className="overflow-auto max-h-[70vh]">
                                    <table ref={unitsCols.tableRef} data-fixas={1} className={`text-left ${unitsCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: unitsTableTotalWidth, minWidth: '100%' }}>
                                        <colgroup>
                                            {unitsTableColumns.orderedVisibleColumns.filter(key => (unitsModeColumnKeys as readonly string[]).includes(key)).map(key => (
                                                <col key={key} data-col-key={key} style={{ width: `${unitsCols.getWidth(key)}px` }} />
                                            ))}
                                            {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio, para a
                                                borda de "Ações" não andar a cada redimensionamento. */}
                                            <col />
                                            <col data-col-key="actions" style={{ width: `${unitsCols.getWidth('actions')}px` }} />
                                        </colgroup>
                                        {/* thead em sentence case (§6.2) — escala compacta; colunas ordenáveis
                                            ligadas ao sortConfig que já filtrava filteredProperties (§6.3).
                                            Visibilidade por coluna vem do ColumnConfigButton (§5.2/unitsTableColumns);
                                            ordem vem de `orderedVisibleColumns` (arraste estilo ClickUp) filtrada pelas
                                            colunas do modo ativo (edifícios × unidades de um edifício — ver
                                            unitsModeColumnKeys). Mapa de header troca com o modo porque 'price' muda
                                            de rótulo ("Patrimônio" × "Valor base"). */}
                                        <thead>
                                            <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                {unitsTableColumns.orderedVisibleColumns.filter(key => (unitsModeColumnKeys as readonly string[]).includes(key)).map(key => {
                                                    const def = (selectedBuildingId ? UNITS_UNIT_COLUMN_HEADERS : UNITS_BUILDING_COLUMN_HEADERS)[key];
                                                    if (!def) return null;
                                                    return (
                                                        <SortableHeader
                                                            key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                                                            sortColumn={sortConfig?.key ?? null} sortDirection={sortConfig?.direction ?? 'asc'}
                                                            onSort={handleSort}
                                                            onMoveColumn={unitsTableColumns.moveColumn}
                                                            className={def.className}
                                                        >
                                                            <unitsCols.ResizeHandle colKey={key} />
                                                        </SortableHeader>
                                                    );
                                                })}
                                                {/* espaçador — casa com o <col /> sem largura, na mesma ordem */}
                                                <th aria-hidden="true" className="border-r border-gray-100" />
                                                <th className="px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-500">
                                                    Ações
                                                    <unitsCols.ResizeHandle colKey="actions" />
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-200">
                                            {filteredProperties.map((property) => {
                                                const unitsRowCtx: UnitsRowCtx = { selectedBuildingId, properties, getContractedRentalValue, getUnitStatusDisplay, empreendimentoByProperty, rentalTotalsByProperty };
                                                return (
                                                    <tr
                                                    key={property.id}
                                                    className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                                                    onClick={() => {
                                                        if (property.type === 'BUILDING' && !selectedBuildingId) {
                                                            setSelectedBuildingId(property.id);
                                                        } else {
                                                            setEditingProperty(property);
                                                            setIsPropertyModalOpen(true);
                                                        }
                                                    }}
                                                >
                                                    {unitsTableColumns.orderedVisibleColumns.filter(key => (unitsModeColumnKeys as readonly string[]).includes(key)).map(key => (
                                                        <td key={key} className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 ${UNITS_TD_CLASS[key] || ''}`}>
                                                            {renderUnitsCell(key, property, unitsRowCtx)}
                                                        </td>
                                                    ))}
                                                    <td aria-hidden="true" className="border-r border-gray-100"></td>
                                                    <td className="px-6 py-2.5 text-right">
                                                        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                            <button
                                                                onClick={() => {
                                                                    setEditingDeal({
                                                    id: '', property_id: property.id, client_id: '', type: 'RENTAL',
                                                    value: rentalValueOf(property), date: new Date().toISOString().split('T')[0], status: 'PENDING',
                                                    // O contrato nasce com esta unidade; outras podem ser
                                                    // acrescentadas na aba Unidade do DealModal.
                                                    units: [{ property_id: property.id, value: rentalValueOf(property), is_primary: true }]
                                                });
                                                                    setIsDealModalOpen(true);
                                                                }}
                                                                className="text-emerald-600 hover:text-emerald-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-emerald-50 rounded-lg transition-all"
                                                            >
                                                                Negociação
                                                            </button>
                                                            <ActionIconButton kind="edit" onClick={() => { setEditingProperty(property); setIsPropertyModalOpen(true); }} />
                                                            <ActionIconButton kind="delete" onClick={() => handleDeleteProperty(property.id)} />
                                                        </div>
                                                    </td>
                                                </tr>
                                                );
                                            })}
                                        </tbody>
                                        {/* Total de "Valor base" (§6.7-adjacente) — só existe no modo
                                            Unidades (Valor base só existe aí, ver UNITS_UNIT_COLUMN_HEADERS).
                                            Percorre as MESMAS colunas visíveis/ordenadas da linha de dado
                                            para a soma cair sempre embaixo de 'price', não importa a ordem
                                            que o usuário arrastou. */}
                                        {selectedBuildingId && filteredProperties.length > 0 && unitsTableColumns.visibleColumns.includes('price') && (
                                            <tfoot>
                                                <tr className="border-t border-gray-100 bg-gray-50/80">
                                                    {unitsTableColumns.orderedVisibleColumns.filter(key => (unitsModeColumnKeys as readonly string[]).includes(key)).map((key, idx) => (
                                                        <td
                                                            key={key}
                                                            className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 ${key === 'price' ? 'text-sm font-medium text-gray-800 text-right whitespace-nowrap' : 'text-sm font-normal text-gray-500'}`}
                                                        >
                                                            {key === 'price'
                                                                ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(filteredProperties.reduce((sum, p) => sum + rentalValueOf(p), 0))
                                                                : (idx === 0 ? 'Total' : '')}
                                                        </td>
                                                    ))}
                                                    <td aria-hidden="true" className="border-r border-gray-100"></td>
                                                    <td className="px-6 py-2.5"></td>
                                                </tr>
                                            </tfoot>
                                        )}
                                    </table>
                                </div>
                            )}


                            {viewMode === 'tower' && (
                                <div className="p-4">
                                <PropertyUnitMap
                                    units={properties.filter(p => String(p.parent_id).toLowerCase() === String(selectedBuildingId).toLowerCase())}
                                    parentProperty={properties.find(p => p.id === selectedBuildingId)}
                                    deals={deals}
                                    mode="admin"
                                    onEditUnit={(unit) => {
                                        setEditingProperty(unit);
                                        setIsPropertyModalOpen(true);
                                    }}
                                    onSelectUnit={(unit) => {
                                        setEditingDeal({ 
                                            id: '', 
                                            property_id: unit.id, 
                                            client_id: '', 
                                            type: 'RENTAL',
                                            value: rentalValueOf(unit as Partial<Property>),
                                            date: new Date().toISOString().split('T')[0], 
                                            status: 'PENDING' 
                                        });
                                        setIsDealModalOpen(true);
                                    }}
                                />
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="text-center py-12">
                            <Home className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">
                                {searchTerm ? 'Nenhum resultado encontrado' : 'Nenhum imóvel cadastrado'}
                            </h3>
                            <p className="text-sm text-gray-500 mb-6">
                                {searchTerm
                                    ? `Não encontramos imóveis para "${searchTerm}" nesta organização. Verifique os filtros ou tente outro termo.`
                                    : 'Adicione o primeiro imóvel para iniciar a gestão de locações.'}
                            </p>
                            <button
                                onClick={() => setIsPropertyModalOpen(true)}
                                className="text-blue-600 font-bold hover:underline"
                            >
                                Cadastrar primeiro imóvel
                            </button>
                        </div>
                    )}
                    </div>

                    {/* Barra de ações em lote (§10) */}
                    {selectedProperties.length > 0 && (
                        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 p-4 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-900/20">
                            <span className="flex-1 text-sm font-bold whitespace-nowrap">
                                {selectedProperties.length} selecionado{selectedProperties.length !== 1 ? 's' : ''}
                            </span>
                            <button
                                onClick={() => setIsBulkEditOpen(true)}
                                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-blue-700 text-sm font-semibold hover:bg-blue-50 transition-colors"
                            >
                                <Edit className="w-3.5 h-3.5" />
                                Editar em Lote
                            </button>
                            <button
                                onClick={() => setSelectedProperties([])}
                                className="flex items-center gap-2 px-3 py-2 bg-blue-500 rounded-xl font-bold text-sm uppercase tracking-widest hover:bg-blue-400 transition-colors"
                            >
                                <X className="w-3.5 h-3.5" />
                                Desmarcar
                            </button>
                        </div>
                    )}

                    {/* Modal de Edição em Lote (§10) */}
                    {isBulkEditOpen && (
                        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm" onClick={() => setIsBulkEditOpen(false)}>
                            <div className="bg-white rounded-[10px] shadow-2xl max-w-md w-full p-6 border border-gray-100" onClick={(e) => e.stopPropagation()}>
                                <h3 className="text-lg font-bold text-gray-900 mb-1">Editar {selectedProperties.length} imóve{selectedProperties.length !== 1 ? 'is' : 'l'} em lote</h3>
                                <p className="text-sm text-gray-500 mb-5">Escolha uma ação para aplicar a todos os imóveis selecionados.</p>

                                <div className="space-y-2 mb-5">
                                    <span className="text-xs font-semibold text-gray-500">Alterar status para</span>
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            onClick={() => { handleBulkUpdate({ status: PropertyStatus.AVAILABLE }); setIsBulkEditOpen(false); }}
                                            className="h-9 px-3 rounded-[6px] text-sm font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-all"
                                        >
                                            Disponível
                                        </button>
                                        <button
                                            onClick={() => { handleBulkUpdate({ status: PropertyStatus.RESERVED }); setIsBulkEditOpen(false); }}
                                            className="h-9 px-3 rounded-[6px] text-sm font-medium bg-amber-50 text-amber-700 hover:bg-amber-100 transition-all"
                                        >
                                            Reservar
                                        </button>
                                        <button
                                            onClick={() => { handleBulkUpdate({ status: PropertyStatus.EXCHANGED }); setIsBulkEditOpen(false); }}
                                            className="h-9 px-3 rounded-[6px] text-sm font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition-all"
                                        >
                                            Permutar
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-xs font-semibold text-slate-500">Mudar preço sugerido para</label>
                                    <div className="flex gap-2">
                                        <MoneyCentsInput
                                            value={bulkPriceValue}
                                            onChange={(v) => setBulkPriceValue(v)}
                                            placeholder="Novo preço (R$)"
                                            className="flex-1 h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                        />
                                        <button
                                            onClick={() => {
                                                const price = parseFloat(bulkPriceValue);
                                                if (!isNaN(price)) {
                                                    handleBulkUpdate({ price });
                                                    setBulkPriceValue('');
                                                    setIsBulkEditOpen(false);
                                                }
                                            }}
                                            disabled={!bulkPriceValue || isNaN(parseFloat(bulkPriceValue))}
                                            className="h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            Aplicar
                                        </button>
                                    </div>
                                </div>

                                <button
                                    onClick={() => setIsBulkEditOpen(false)}
                                    className="w-full mt-6 px-6 py-2.5 bg-gray-50 text-gray-500 rounded-[6px] text-sm font-medium hover:bg-gray-100 transition-all"
                                >
                                    Cancelar
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {
                (selectedBuildingId && activeTab === 'deals') && (
                    <div className="space-y-6">
                        <div className="flex items-center gap-2">
                            <Tag className="w-5 h-5 text-blue-600" />
                            <h3 className="text-lg font-bold text-gray-900 tracking-tight">Registro de contratos</h3>
                        </div>

                        {/* Toolbar acoplada à tabela — §5.2: toolbar e conteúdo (grade OU
                            lista) dividem um único card (border/rounded/shadow só no
                            container pai); a costura visível é o border-b da toolbar. */}
                        <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                            <div className="flex flex-wrap gap-2.5 items-center p-2 border-b border-gray-100 bg-white">
                                <div className="relative flex-[1_1_16rem] min-w-0">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                    <input
                                        type="text"
                                        placeholder="Buscar por número do contrato, imóvel ou cliente..."
                                        value={dealSearchTerm}
                                        onChange={(e) => setDealSearchTerm(e.target.value)}
                                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                                <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                    {viewMode === 'list' && (
                                        <>
                                            <ColumnConfigButton
                                                columns={DEAL_COLUMNS.filter(c => c.key !== 'actions')}
                                                visibleColumns={dealTableColumns.visibleColumns}
                                                showColumnConfig={dealTableColumns.showColumnConfig}
                                                onToggleShow={() => dealTableColumns.setShowColumnConfig(!dealTableColumns.showColumnConfig)}
                                                onToggleColumn={dealTableColumns.toggleColumn}
                                                onReset={dealTableColumns.resetColumns}
                                            />
                                            {/* Ajustar largura ao conteúdo (§6.1.2) — sob comando explícito, nunca automático. */}
                                            <button
                                                onClick={() => dealCols.autoFit()}
                                                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                                title="Ajustar largura das colunas ao conteúdo"
                                            >
                                                <MoveHorizontal className="w-4 h-4" />
                                            </button>
                                            <div className="w-px h-5 bg-gray-200 mx-0.5"></div>
                                        </>
                                    )}
                                    <button onClick={() => setViewMode('grid')} className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`} title="Grade"><LayoutGrid className="w-4 h-4" /></button>
                                    <button onClick={() => setViewMode('list')} className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`} title="Lista"><List className="w-4 h-4" /></button>
                                </div>
                            </div>

                            {/* Conteúdo — sem bg/border/rounded próprios: já está dentro do
                                card acoplado toolbar+conteúdo (ver abertura acima). */}
                            {viewMode === 'grid' ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
                                {sortedDeals.map(deal => {
                                    const property = properties.find(p => p.id === deal.property_id);
                                    return (
                                        <div key={deal.id} className="bg-white p-6 rounded-[10px] border border-gray-100 hover:border-blue-200 transition-colors relative group">
                                            <div className="absolute top-6 right-6 flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                <ActionIconButton kind="edit" onClick={() => { setEditingDeal(deal); setIsDealModalOpen(true); }} />
                                                <ActionIconButton kind="delete" onClick={() => handleDeleteDeal(deal.id)} />
                                            </div>
                                            <div className="flex items-center gap-2 mb-4">
                                                <span className={`text-sm font-normal ${getDealStatusDisplay(deal.status).color}`}>
                                                    {getDealStatusDisplay(deal.status).label}
                                                </span>
                                                <div className="flex flex-col items-end ml-auto">
                                                    <span className="text-xs font-medium text-blue-600">{(deal as { _contractNumber?: string })._contractNumber || 'Sem contrato'}</span>
                                                    <span className="text-xs text-gray-400 mt-0.5">
                                                        {new Date(deal.date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="mb-6">
                                                <h4 className="text-lg font-bold text-gray-900 group-hover:text-blue-600 transition-colors"
                                                    title={deal._unitNames || undefined}>
                                                    {deal._propertyName || property?.name || 'Unidade em referência'}
                                                    {deal._unitCount > 1 && (
                                                        <span className="ml-1.5 text-sm font-normal text-gray-400">+{deal._unitCount - 1}</span>
                                                    )}
                                                </h4>
                                                <div className="flex items-center gap-2 mt-2 text-gray-500 min-w-0" title={(deal as { _clientName?: string })._clientName || undefined}>
                                                    <User className="w-4 h-4 shrink-0" />
                                                    <span className="block truncate text-sm font-normal">
                                                        {(deal as { _clientName?: string })._clientName || (deal.client_id ? `ID: ${deal.client_id.substring(0, 8)}` : 'Cliente não informado')}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="p-4 bg-blue-50/50 rounded-[10px] border border-blue-100 flex items-center justify-between mb-4">
                                                <div className="flex flex-col">
                                                    <span className="text-xs font-medium text-blue-600 mb-1">Valor do contrato</span>
                                                    <span className="text-xl font-bold text-gray-900">
                                                        {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(deal.value)}
                                                    </span>
                                                </div>
                                                <DollarSign className="w-5 h-5 text-emerald-500" />
                                            </div>

                                            {deal.notes && (
                                                <div className="p-3 bg-gray-50 rounded-[10px] italic text-gray-500 text-sm font-normal border-l-2 border-gray-200">
                                                    "{deal.notes}"
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}

                                {/* Add New Deal Placeholder */}
                                <button
                                    onClick={() => {
                                        setEditingDeal({ id: '', property_id: '', client_id: '', type: 'RENTAL', value: 0, date: new Date().toISOString().split('T')[0], status: 'PENDING' } as any);
                                        setIsDealModalOpen(true);
                                    }}
                                    className="bg-gray-50 border-2 border-dashed border-gray-200 rounded-[10px] p-6 flex flex-col items-center justify-center group hover:bg-white hover:border-blue-200 transition-all min-h-[220px]"
                                >
                                    <Plus className="w-8 h-8 text-gray-300 group-hover:text-blue-600 mb-3" />
                                    <span className="text-sm font-bold text-gray-400 group-hover:text-gray-900">Novo contrato</span>
                                    <p className="text-xs text-gray-400 text-center mt-1 px-4">Inicie o registro de um novo contrato de aluguel.</p>
                                </button>
                            </div>
                            ) : (
                            <>
                                <div className="overflow-auto max-h-[70vh]">
                                <table ref={dealCols.tableRef} data-fixas={1} className={`text-left ${dealCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: dealsTableTotalWidth, minWidth: '100%' }}>
                                    <colgroup>
                                        {dealTableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                            <col key={key} data-col-key={key} style={{ width: `${dealCols.getWidth(key)}px` }} />
                                        ))}
                                        {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio, para a
                                            borda de "Ações" não andar a cada redimensionamento. */}
                                        <col />
                                        <col data-col-key="actions" style={{ width: `${dealCols.getWidth('actions')}px` }} />
                                    </colgroup>
                                    {/* thead em sentence case (§6.2) — escala compacta; ordenável (§6.3);
                                        ordem vem de orderedVisibleColumns (arraste estilo ClickUp) */}
                                    <thead>
                                        <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                            {dealTableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                                const def = DEAL_COLUMN_HEADERS[key];
                                                if (!def) return null;
                                                return (
                                                    <SortableHeader
                                                        key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                                                        sortColumn={dealSortConfig?.key ?? null} sortDirection={dealSortConfig?.direction ?? 'asc'}
                                                        onSort={handleDealSort}
                                                        onMoveColumn={dealTableColumns.moveColumn}
                                                        className={def.className}
                                                    >
                                                        <dealCols.ResizeHandle colKey={key} />
                                                    </SortableHeader>
                                                );
                                            })}
                                            {/* espaçador — casa com o <col /> sem largura, na mesma ordem */}
                                            <th aria-hidden="true" className="border-r border-gray-100" />
                                            <th className="px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-500">
                                                Ações
                                                <dealCols.ResizeHandle colKey="actions" />
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {sortedDeals.map(deal => {
                                            const dealRowCtx: DealRowCtx = { properties, clients, getDealBaseValue, getDealStatusDisplay, empreendimentoByProperty };
                                            return (
                                                <tr key={deal.id} className="hover:bg-blue-50/50 transition-colors cursor-pointer group" onClick={() => { setEditingDeal(deal); setIsDealModalOpen(true); }}>
                                                    {dealTableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                                        <td key={key} className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 ${DEAL_TD_CLASS[key] || ''}`}>
                                                            {renderDealCell(key, deal, dealRowCtx)}
                                                        </td>
                                                    ))}
                                                    {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                                    <td aria-hidden="true" className="border-r border-gray-100"></td>
                                                    <td className="px-6 py-2.5 text-right">
                                                        <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                            <ActionIconButton kind="edit" onClick={() => { setEditingDeal(deal); setIsDealModalOpen(true); }} />
                                                            <ActionIconButton kind="delete" onClick={() => handleDeleteDeal(deal.id)} />
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                </div>
                                <button
                                    onClick={() => {
                                        setEditingDeal({ type: 'RENTAL' } as any);
                                        setIsDealModalOpen(true);
                                    }}
                                    className="w-full py-4 bg-gray-50/50 hover:bg-gray-50 text-gray-500 font-medium text-sm transition-all border-t border-gray-100 flex items-center justify-center gap-2"
                                >
                                    <Plus className="w-5 h-5 group-hover:rotate-90 transition-transform" />
                                    Registrar Novo Contrato
                                </button>
                            </>
                            )}
                        </div>
                    </div>
                )
            }

            {
                activeTab === 'dashboard' && (
                    <RentalsDashboard
                        selectedBuildingId={selectedBuildingId}
                        organizationId={effectiveOrganizationId}
                    />
                )
            }

            {activeTab === 'renewals' && (
                <RentalRenewals
                    organizationId={effectiveOrganizationId}
                    clients={clients}
                    onChanged={(message) => { loadData(); notify(message); }}
                    onOpenContract={id => openDealForContract(id)}
                    onGerenciarModelos={org => setModelosDaOrg(org)}
                    negociacoesDoEmpreendimento={negociacoesDoEdificio}
                />
            )}

            {activeTab === 'reajustes' && (
                <RentalReajustes
                    organizationId={effectiveOrganizationId || null}
                    clients={clients}
                    onOpenContract={openDealForContract}
                    onNotify={(message, type) => { if (type === 'success') loadData(); notify(message, type); }}
                    negociacoesDoEmpreendimento={negociacoesDoEdificio}
                />
            )}

            {activeTab === 'brokers' && (
                <div className="space-y-6">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <User className="w-5 h-5 text-blue-600" />
                            <div>
                                <h3 className="text-lg font-bold text-gray-900 tracking-tight">Gestão de corretores</h3>
                                <p className="text-xs text-gray-400">Parceiros e comissionamento</p>
                            </div>
                        </div>
                        <div className="h-9 flex items-center px-3 rounded-[6px] bg-amber-50 text-amber-700 text-xs font-medium">
                            Cadastre em Minha Organização &gt; Fornecedores &gt; Corretor Imobiliário
                        </div>
                    </div>

                    {/* Toolbar acoplada à tabela — §5.2: busca própria desta aba +
                        conteúdo dividem um único card (border/rounded/shadow só no pai). */}
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="flex flex-wrap gap-2.5 items-center p-2 border-b border-gray-100 bg-white">
                        <div className="relative flex-[1_1_16rem] min-w-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar corretor por nome ou e-mail..."
                                value={brokerSearchTerm}
                                onChange={(e) => setBrokerSearchTerm(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>
                        <button onClick={loadData} className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95" title="Atualizar">
                            <RefreshCw className="w-4 h-4" />
                        </button>

                        <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={BROKER_COLUMNS}
                                visibleColumns={brokerTableColumns.visibleColumns}
                                showColumnConfig={brokerTableColumns.showColumnConfig}
                                onToggleShow={() => brokerTableColumns.setShowColumnConfig(!brokerTableColumns.showColumnConfig)}
                                onToggleColumn={brokerTableColumns.toggleColumn}
                                onReset={brokerTableColumns.resetColumns}
                            />
                            {/* Ajustar largura ao conteúdo (§6.1.2) — sob comando explícito, nunca automático. */}
                            <button
                                onClick={() => brokerCols.autoFit()}
                                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                title="Ajustar largura das colunas ao conteúdo"
                            >
                                <MoveHorizontal className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {sortedBrokers.length > 0 ? (
                            <div className="overflow-auto max-h-[70vh]">
                            <table ref={brokerCols.tableRef} data-fixas={1} className={`text-left ${brokerCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: brokersTableTotalWidth }}>
                                <colgroup>
                                    {brokerTableColumns.orderedVisibleColumns.map(key => (
                                        <col key={key} data-col-key={key} style={{ width: `${brokerCols.getWidth(key)}px` }} />
                                    ))}
                                </colgroup>
                                <thead>
                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        {brokerTableColumns.orderedVisibleColumns.map(key => {
                                            const def = BROKER_COLUMN_HEADERS[key];
                                            if (!def) return null;
                                            return (
                                                <SortableHeader
                                                    key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                                                    sortColumn={brokerSortConfig?.key ?? null} sortDirection={brokerSortConfig?.direction ?? 'asc'}
                                                    onSort={handleBrokerSort}
                                                    onMoveColumn={brokerTableColumns.moveColumn}
                                                    className={def.className}
                                                >
                                                    <brokerCols.ResizeHandle colKey={key} />
                                                </SortableHeader>
                                            );
                                        })}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {sortedBrokers.map(broker => {
                                        const brokerRowCtx: BrokerRowCtx = { brokerAccess, onToggleAccess: handleToggleBrokerAccess };
                                        return (
                                            <tr key={broker.id} className="hover:bg-blue-50/50 transition-colors">
                                                {brokerTableColumns.orderedVisibleColumns.map(key => (
                                                    <td key={key} className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 ${BROKER_TD_CLASS[key] || ''}`}>
                                                        {renderBrokerCell(key, broker, brokerRowCtx)}
                                                    </td>
                                                ))}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            </div>
                    ) : (
                        <div className="text-center py-12">
                            <User className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum corretor encontrado</h3>
                            <p className="text-sm text-gray-500">Tente ajustar sua busca ou cadastre um corretor em Minha Organização &gt; Fornecedores.</p>
                        </div>
                    )}
                    </div>

                    <div className="bg-amber-50/40 border border-dashed border-amber-100 rounded-[10px] p-4 flex items-center gap-3">
                        <span className="text-sm font-bold text-amber-700 shrink-0">Cadastro centralizado:</span>
                        <p className="text-xs text-amber-600">Novos corretores devem ser fornecedores na categoria Corretor Imobiliário.</p>
                    </div>
                </div>
            )}

            {activeTab === 'price-tables' && selectedBuildingId && currentBuilding && effectiveOrganizationId && (
                <div className="animate-in slide-in-from-bottom-5 duration-300">
                    <PriceTableManager
                        mode="rental"
                        organizationId={effectiveOrganizationId}
                        properties={properties}
                        buildingId={selectedBuildingId}
                        buildingName={currentBuilding.name}
                    />
                </div>
            )}

            {/* Aba "Inteligência": o que aplica o preço em cima, as regras que ele
                usa embaixo. Eram duas abas até 2026-09-12 — separadas, a tela do
                botão não mostrava as regras que o botão ia usar. */}
            {activeTab === 'intelligence' && selectedBuildingId && currentBuilding && effectiveOrganizationId && (
                <div className="space-y-4">
                    <RentalPricingIntelligencePanel
                        onApply={handleApplyRentalPricing}
                        loading={loading}
                    />
                    <RentalIntelligenceTab
                        properties={properties}
                        buildingPropertyId={selectedBuildingId}
                        organizationId={effectiveOrganizationId}
                    />
                </div>
            )}

            <DealModal
                isOpen={isDealModalOpen}
                onClose={() => { setIsDealModalOpen(false); setEditingDeal(undefined); setDealModalTab(undefined); }}
                onSave={() => loadData()}
                initialData={editingDeal}
                organizationId={organizationId}
                initialTab={dealModalTab}
                onIrParaLocacoes={aba => { setIsDealModalOpen(false); setEditingDeal(undefined); setDealModalTab(undefined); setActiveTab(aba); }}
                // Dentro de "Gestão de Unidades" a negociação só pode enxergar as
                // unidades DESTE edifício — sem isso o seletor de unidades listava
                // as unidades de todos os imóveis misturadas (Vendas já passava).
                buildingId={selectedBuildingId || undefined}
            />

            {/* Tela de modelos por cima do módulo — mesmo invólucro da negociação
                (DealModal): absolute + overflow-y-auto, quem rola é ele. */}
            {modelosDaOrg && (
                <div className="absolute inset-0 z-[110] bg-gray-50 overflow-y-auto">
                    <div className="p-4 md:p-6">
                        <DocxTemplateManager organizationId={modelosDaOrg} onClose={() => setModelosDaOrg(null)} />
                    </div>
                </div>
            )}

            {notificationToast}
        </div >
    );
};

export default RentalsModule;
