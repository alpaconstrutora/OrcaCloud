import MoneyCentsInput from './ui/MoneyCentsInput';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { X, DollarSign, Calendar, FileText, User, Info, Building, Check, AlertCircle, Maximize2, Layers, UserCheck, Percent, PenLine, Mail, Phone, MapPin, Pencil, Trash2, Plus, RefreshCw, BedDouble, Bath, DoorClosed, Car, Compass, ShieldCheck, FileDown, Settings, MoveHorizontal, Loader2, FileSignature } from 'lucide-react';
import { Property, PropertyDeal, Client, Organization, PaymentInstallment, BrokerProfile, PaymentType, DealUnit, DealBuyer, CostCenter } from '../types';
import { commercialService, dealUnitsOf, dealUnitsTotal, dealBuyersOf } from '../services/commercialService';
import ActionIconButton from './ui/ActionIconButton';
import ClientSelect from './ClientSelect';
import { ColumnConfig, useTableColumns, ColumnConfigButton, useResizableColumns, SortableHeader } from './ui/TableUtils';
import { paymentTypeService } from '../services/paymentTypeService';
import {
    DEFAULT_PAYMENT_TYPES,
    labelForInstallmentType,
    intervalMonthsForType,
    sortPaymentTypes,
} from '../constants/paymentTypes';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from './ui/sheet';
// Parte pura do Plano de Pagamento (expansão de bloco em parcelas, agrupamento
// de volta, saldo). Testada em __tests__/paymentPlan.test.ts.
import {
    agruparPlano,
    expandirBloco,
    subtotalDoBloco,
    saldoDoPlano,
    fimDaVigencia,
    mesesDaVigencia,
    vigenciaParaOContrato,
    alvoDasCobrancasLancadas,
    somarDias,
    somarMeses,
    agruparSeries,
    indiceDaSeriePrincipal,
    type BlocoPagamento,
} from '../utils/paymentPlan';
import SaveStatus from './ui/SaveStatus';
import { textoDaRegra } from '../utils/politicaDeVendasTexto';
import { registrarPendencia, CONFIRMAR_SAIDA } from '../lib/guardaDeSaida';
// Parcelamento COM JUROS (Price/SAC) do "Montar plano" — venda. Testado em
// __tests__/jurosParcelamento.test.ts.
import {
    preverPlano,
    montarPlanoNoNegocio,
    resumoDoPlano,
    precoSemJurosPadrao,
    editarValorTotal,
    manterJurosDoBlocoEditado,
    espelhoDoPlano,
    planoComoSchedule as planoDaNegociacaoComoSchedule,
    atualizacaoDoContratoPeloPlano,
    replanejarSerie,
    totalCalculadoDoContrato,
    type CamposDoPlano,
    type SerieAlvo,
    type SistemaAmortizacao,
} from '../utils/jurosParcelamento';
import { salesPlanService, type SalesPlan, type PolicyValidation, type Verdict } from '../services/salesPlanService';
import { clientService } from '../services/clientService';
import { organizationService } from '../services/organizationService';
import { financialRegistryService } from '../services/financialRegistryService';
import PlanoContasSelect from './PlanoContasSelect';
import CostCenterSelect from './CostCenterSelect';
import { propertyExportService } from '../services/propertyExportService';
import { projectService, ProjectData } from '../services/projectService';
import { brokerService } from '../services/brokerService';
import { commercialFinanceService } from '../services/commercialFinanceService';
import { taxPayableService } from '../services/taxPayableService';
import { receivableService } from '../services/receivableService';
import { contractService, generateRecurringInstallmentsForPeriod } from '../services/contractService';
import { resolverCategoriaReceitaFinanceira } from '../services/financialCategoryResolver';
import { buildRentalResolveContext } from '../services/rentalDocumentContextService';
import EmitDocumentModal from './EmitDocumentModal';
import DocxTemplateManager from './DocxTemplateManager';
import { contractRenewalService } from '../services/contractRenewalService';
import { termosDeReajusteParaOContrato } from '../utils/reajusteAniversario';
import { getNumberLockReason, regenerateContractNumber } from '../services/contractNumberRegenService';
import { getDealCodeLockReason, regenerateDealCode } from '../services/dealCodeRegenService';
import { DocType } from '../services/documentNumbering';
import { Contract } from '../types';
import DealWorkflowBar from './DealWorkflowBar';
import { DealWorkflowStatus } from '../lib/dealWorkflow';
import DealSignaturePanel from './DealSignaturePanel';
import SituacaoDaVigencia, { SituacaoRenovacao } from './rentals/SituacaoDaVigencia';
import RentalGuaranteePanel from './rentals/RentalGuaranteePanel';
import DocumentVersionsPanel from './contracts/DocumentVersionsPanel';
import CreditAnalysisPanel, { ROTULO_DO_RESULTADO_DE_CREDITO } from './CreditAnalysisPanel';
import type { CreditResult } from '../services/creditAnalysisService';
import TabsBar, { type TabsBarItem } from './ui/TabsBar';
import SecaoTitulo from './ui/SecaoTitulo';
import ResumoDoEscopo from './ui/ResumoDoEscopo';
import { useConfirm } from './ui/confirm';
import { useStore } from '../store/useStore';
import { deveReterIrrfLocacao } from '../utils/retencaoIrrfLocacao';
import { porDataDoLancamento } from '../utils/ordemDosLancamentos';
import { clienteDocumentosService } from '../services/clienteDocumentosService';
import type { OpuraDocument } from '../types/documents';
import ChecklistDocumentosDaPessoa from './clientes/ChecklistDocumentosCliente';
import { DocumentosDaNegociacaoPanel } from './assinatura/DocumentosDaNegociacaoPanel';

type TabId = 'cliente' | 'unidade' | 'pagamento' | 'parcelas' | 'partes' | 'contrato' | 'garantias' | 'documentos';

/** Data BR por split — `new Date(iso)` retrocede um dia em UTC-3. */
const fmtDateBR = (iso?: string) => {
    if (!iso) return '—';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
};

/** Alvo da geração de parcelas: a negociação, um contrato da cadeia ou um aditivo. */
interface GenerateTarget {
    id: string;
    kind: 'CONTRACT' | 'ADDENDUM';
    label: string;
    periodo: string;
    fromDate: string;
    toDate: string;
    amount: number;
    contract: Contract;
}

// Checklist de documentos exigidos do cliente/comprador: TIPOS_DOCUMENTO_CLIENTE
// em types/clienteDocumentos.ts (as chaves seguem as de commercial_deals.doc_checklist).

/** Tipos de Pagamento padrão do sistema, no formato de lista `PaymentType`.
 * Usado como fallback enquanto o catálogo da organização carrega. A fonte de
 * verdade agora é "Configurações → Categorias Gerais → Tipos de Pagamento"
 * (tabela `payment_types`); ver `constants/paymentTypes.ts`. Os rótulos, a
 * periodicidade do gerador e os tipos que geram série são resolvidos em runtime
 * a partir da lista carregada — SINAL/AVULSA/CHAVES continuam sendo códigos
 * tratados por literal na lógica de blocos abaixo. */
const DEFAULT_PAYMENT_TYPE_LIST: PaymentType[] = DEFAULT_PAYMENT_TYPES.map(d => ({
    id: `default-${d.code.toLowerCase()}`,
    name: d.name,
    code: d.code,
    interval_months: d.interval_months,
    generates_series: d.generates_series,
    active: true,
}));

/** Sentinela de "não alterar este campo" nos selects de edição em lote —
 * distinto de `''` (que, para Forma de Pagamento, significa limpar o campo).
 * Sem isso não dá pra abrir o modal só pra mudar o Tipo de Pagamento sem
 * também ser forçado a decidir algo pra Forma de Pagamento (e vice-versa). */
const BULK_KEEP = '__KEEP__';

/** Id de centro de custo / plano de contas gravado na parcela que não está na
 *  lista carregada = dimensão de outra organização. Mesmo texto do Extrato
 *  (`ROTULO_OUTRA_ORG` em reconciliation/tabelasDaConciliacao.tsx). */
const ROTULO_OUTRA_ORG = '— outra organização —';

/** Como o lote mexe no vencimento: a mesma data em todas, ou um deslocamento
 *  relativo (cada parcela anda a partir da PRÓPRIA data — o cronograma inteiro
 *  desliza sem colapsar num dia só). */
export type BulkDueDate =
    | { mode: 'SET'; value: string }
    | { mode: 'SHIFT_DAYS'; days: number }
    | { mode: 'SHIFT_MONTHS'; months: number };

/** O que o modal de lote devolve. `undefined` em qualquer campo = não mexer. */
export interface InstallmentLotePatch {
    dueDate?: BulkDueDate;
    /** Valor BRUTO (coluna "Valor"); o líquido é recalculado no servidor. */
    amount?: number;
    /** `undefined` = não mexer no desconto; `null` = limpar. */
    discountType?: 'VALUE' | 'PERCENT' | null;
    discountAmount: number;
    paymentType?: PaymentInstallment['paymentType'];
    installmentType?: PaymentInstallment['installmentType'];
    /** `''` = limpar a descrição de todas. */
    description?: string;
    /** Dimensões DA LINHA (o que Contas a Receber mostra). `undefined` = não
     *  alterar; limpar em lote não existe aqui (igual ao lote do Extrato) — o
     *  drawer da célula limpa uma a uma. */
    costCenterId?: string;
    planoContasId?: string;
}

/** Resolve o vencimento de UMA parcela a partir da escolha do lote. */
export const aplicarBulkDueDate = (atual: string, escolha: BulkDueDate): string => {
    switch (escolha.mode) {
        case 'SET': return escolha.value;
        case 'SHIFT_DAYS': return somarDias(atual, escolha.days);
        case 'SHIFT_MONTHS': return somarMeses(atual, escolha.months);
    }
};

/** `YYYY-MM-DD` → `dd/mm/aaaa` por split de string (sem `new Date`: o parse é
 *  UTC e em UTC-3 a data volta um dia). */
const fmtDataBR = (iso: string | undefined) => {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return a && m && d ? `${d}/${m}/${a}` : iso;
};

/**
 * Edição em lote (aba Parcelas → seleção múltipla). Cobre TODAS as colunas da
 * tabela: as editáveis por parcela (Vencimento, Valor, Desconto, Tipo, Forma de
 * pagamento, Centro de Custo, Plano de Contas, Descrição) viram campos; Cliente
 * é do NEGÓCIO (compradores, todos com o mesmo peso) e aparece como leitura com
 * o caminho para alterá-lo. Valor bruto e Origem são derivados e entram na
 * prévia de cada linha. Modelo: `components/BankTxEdicaoEmLoteModal.tsx`
 * (Financeiro → Extrato Bancário) — modal dedicado em vez de controles inline
 * na barra de seleção (guia §10).
 *
 * Todo campo nasce em "Não alterar" (`BULK_KEEP`): só o que o usuário escolher
 * mexer vai no patch. Sem isso, quem abria o lote só para trocar a Forma de
 * Pagamento APAGAVA, sem saber, o desconto de todas as parcelas selecionadas.
 *
 * Desconto recalcula o valor bruto de cada parcela a partir da própria base
 * (originalValue ?? value), então parcelas com valores diferentes recebem o
 * desconto proporcional (%) ou o mesmo abatimento fixo (R$) corretamente.
 */
interface InstallmentLoteModalProps {
    /** Selecionadas; `origem` é a coluna Origem da tabela (só para a prévia). */
    installments: (PaymentInstallment & { origem?: string })[];
    installmentTypes: PaymentType[];    // catálogo Tipos de Pagamento (ordenado)
    /** Cliente do negócio — só leitura no modal (mesmo valor em toda a série). */
    clienteLabel: string;
    /** Catálogos para os drawers de Centro de Custo / Plano de Contas. */
    costCenters: CostCenter[];
    planoContas: CostCenter[];
    onClose: () => void;
    onSave: (patch: InstallmentLotePatch) => void;
}
export const InstallmentLoteEditModal: React.FC<InstallmentLoteModalProps> = ({ installments, installmentTypes, clienteLabel, costCenters, planoContas, onClose, onSave }) => {
    const [dueMode, setDueMode] = useState<typeof BULK_KEEP | 'SET' | 'SHIFT_DAYS' | 'SHIFT_MONTHS'>(BULK_KEEP);
    const [dueValue, setDueValue] = useState('');       // data (SET) ou número (SHIFT_*)
    const [amountMode, setAmountMode] = useState<typeof BULK_KEEP | 'SET'>(BULK_KEEP);
    const [amountValue, setAmountValue] = useState('');
    // `BULK_KEEP` = não mexer no desconto. Sem esta terceira opção o campo
    // nascia em "Remover desconto de todas": quem abria o lote só para trocar a
    // Forma de Pagamento APAGAVA, sem saber, o desconto de todas as parcelas
    // selecionadas — e ainda levava a pergunta de ajustar o total do contrato.
    const [discountType, setDiscountType] = useState<'VALUE' | 'PERCENT' | '' | typeof BULK_KEEP>(BULK_KEEP);
    const [discountAmount, setDiscountAmount] = useState('');
    const [bulkPaymentType, setBulkPaymentType] = useState(BULK_KEEP);
    const [bulkInstallmentType, setBulkInstallmentType] = useState(BULK_KEEP);
    const [descMode, setDescMode] = useState<typeof BULK_KEEP | 'SET' | 'CLEAR'>(BULK_KEEP);
    const [descValue, setDescValue] = useState('');
    // Centro de Custo / Plano de Contas: o drawer padrão do app, DIRETO — sem
    // select de modo na frente (regra do usuário, 15/09/2026; guia §7.1.1).
    // `''` = não alterar, igual ao lote do Extrato (BankTxEdicaoEmLoteModal).
    const [ccValue, setCcValue] = useState('');
    const [pcValue, setPcValue] = useState('');

    const fmtMoney = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
    const totalBruto = installments.reduce((s, i) => s + (i.originalValue ?? i.value), 0);
    const amount = parseFloat(discountAmount.replace(',', '.')) || 0;
    const novoValor = parseFloat(amountValue.replace(',', '.'));
    const deslocamento = parseInt(dueValue, 10);

    const mexeuNoVencimento = dueMode !== BULK_KEEP;
    const vencimentoValido = !mexeuNoVencimento
        || (dueMode === 'SET' ? /^\d{4}-\d{2}-\d{2}$/.test(dueValue) : Number.isFinite(deslocamento) && deslocamento !== 0);
    const mexeuNoValor = amountMode !== BULK_KEEP;
    const valorValido = !mexeuNoValor || (Number.isFinite(novoValor) && novoValor > 0);
    const mexeuNoDesconto = discountType !== BULK_KEEP;
    const descontoValido = !mexeuNoDesconto || discountType === '' /* limpar */ || amount > 0;
    const mexeuNaDescricao = descMode !== BULK_KEEP;
    const descricaoValida = !mexeuNaDescricao || descMode === 'CLEAR' || descValue.trim().length > 0;
    const mexeuNoCc = ccValue !== '';
    const mexeuNoPc = pcValue !== '';

    const nadaAMudar = !mexeuNoVencimento && !mexeuNoValor && !mexeuNoDesconto && !mexeuNaDescricao
        && !mexeuNoCc && !mexeuNoPc
        && bulkPaymentType === BULK_KEEP && bulkInstallmentType === BULK_KEEP;
    const canSave = !nadaAMudar && vencimentoValido && valorValido && descontoValido && descricaoValida;

    /** A escolha de vencimento no formato do patch (ou `undefined` se não mexeu). */
    const escolhaVencimento = (): BulkDueDate | undefined => {
        if (!mexeuNoVencimento) return undefined;
        if (dueMode === 'SET') return { mode: 'SET', value: dueValue };
        if (dueMode === 'SHIFT_DAYS') return { mode: 'SHIFT_DAYS', days: deslocamento };
        return { mode: 'SHIFT_MONTHS', months: deslocamento };
    };

    /** Prévia do vencimento de cada linha depois do lote (mesma regra do save). */
    const previaVencimento = (atual: string | undefined): string | undefined => {
        const escolha = escolhaVencimento();
        if (!escolha || !vencimentoValido || !atual) return undefined;
        return aplicarBulkDueDate(atual.slice(0, 10), escolha);
    };

    const handleSave = () => {
        onSave({
            dueDate: escolhaVencimento(),
            amount: mexeuNoValor ? novoValor : undefined,
            // `undefined` = não enviar o desconto; `null` = limpar o desconto.
            discountType: discountType === BULK_KEEP ? undefined : (discountType || null),
            discountAmount: amount,
            paymentType: bulkPaymentType === BULK_KEEP
                ? undefined
                : ((bulkPaymentType || undefined) as PaymentInstallment['paymentType']),
            installmentType: bulkInstallmentType === BULK_KEEP
                ? undefined
                : ((bulkInstallmentType || undefined) as PaymentInstallment['installmentType']),
            description: !mexeuNaDescricao ? undefined : (descMode === 'CLEAR' ? '' : descValue.trim()),
            costCenterId: mexeuNoCc ? ccValue : undefined,
            planoContasId: mexeuNoPc ? pcValue : undefined,
        });
    };

    const FIELD = 'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400';
    const LABEL = 'text-xs font-semibold text-slate-500 mb-1 block';

    return (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div className="bg-white rounded-[10px] shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
                <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
                    <div>
                        <h2 className="text-lg font-black text-gray-900">Editar Parcelas em Lote</h2>
                        <p className="text-xs text-gray-400 mt-0.5">
                            {installments.length} parcela{installments.length !== 1 ? 's' : ''} selecionada{installments.length !== 1 ? 's' : ''} · {fmtMoney(totalBruto)} (bruto)
                        </p>
                    </div>
                    <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 transition-colors">
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="overflow-y-auto flex-1 px-6 py-5 space-y-4">
                    {/* Campos na mesma ordem das colunas da tabela. */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="lote-vencimento" className={LABEL}>Vencimento</label>
                            <select id="lote-vencimento"
                                value={dueMode}
                                onChange={(e) => { setDueMode(e.target.value as typeof dueMode); setDueValue(''); }}
                                className={FIELD}
                            >
                                <option value={BULK_KEEP}>Não alterar</option>
                                <option value="SET">Mesma data em todas</option>
                                <option value="SHIFT_DAYS">Deslocar em dias (+/-)</option>
                                <option value="SHIFT_MONTHS">Deslocar em meses (+/-)</option>
                            </select>
                        </div>
                        {dueMode === 'SET' && (
                            <div>
                                <label htmlFor="lote-vencimento-data" className={LABEL}>Nova data</label>
                                <input id="lote-vencimento-data" type="date" value={dueValue} onChange={(e) => setDueValue(e.target.value)} className={FIELD} />
                            </div>
                        )}
                        {(dueMode === 'SHIFT_DAYS' || dueMode === 'SHIFT_MONTHS') && (
                            <div>
                                <label htmlFor="lote-vencimento-deslocar" className={LABEL}>{dueMode === 'SHIFT_DAYS' ? 'Dias' : 'Meses'} (negativo adianta)</label>
                                <input id="lote-vencimento-deslocar"
                                    type="number" step="1"
                                    value={dueValue}
                                    onChange={(e) => setDueValue(e.target.value)}
                                    placeholder={dueMode === 'SHIFT_DAYS' ? 'Ex: 15 ou -7' : 'Ex: 1 ou -1'}
                                    className={FIELD}
                                />
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="lote-valor" className={LABEL}>Valor (bruto)</label>
                            <select id="lote-valor"
                                value={amountMode}
                                onChange={(e) => { setAmountMode(e.target.value as typeof amountMode); setAmountValue(''); }}
                                className={FIELD}
                            >
                                <option value={BULK_KEEP}>Não alterar</option>
                                <option value="SET">Mesmo valor em todas</option>
                            </select>
                        </div>
                        {amountMode === 'SET' && (
                            <div>
                                <label htmlFor="lote-valor-novo" className={LABEL}>Novo valor (R$)</label>
                                <MoneyCentsInput id="lote-valor-novo"
                                    value={amountValue}
                                    onChange={(v) => setAmountValue(v)}
                                    placeholder="Ex: 2500,00"
                                    className={FIELD}
                                />
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="lote-desconto" className={LABEL}>Desconto</label>
                            <select id="lote-desconto"
                                value={discountType}
                                onChange={(e) => setDiscountType(e.target.value as 'VALUE' | 'PERCENT' | '' | typeof BULK_KEEP)}
                                className={FIELD}
                            >
                                <option value={BULK_KEEP}>Não alterar</option>
                                <option value="">Remover desconto de todas</option>
                                <option value="VALUE">Desconto em R$ (mesmo valor em todas)</option>
                                <option value="PERCENT">Desconto em % (mesmo percentual em todas)</option>
                            </select>
                        </div>
                        {discountType !== '' && discountType !== BULK_KEEP && (
                            <div>
                                <label htmlFor="lote-desconto-valor" className={LABEL}>
                                    Valor do desconto {discountType === 'PERCENT' ? '(%)' : '(R$)'}
                                </label>
                                <input id="lote-desconto-valor"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={discountAmount}
                                    onChange={(e) => setDiscountAmount(e.target.value)}
                                    placeholder={discountType === 'PERCENT' ? 'Ex: 10' : 'Ex: 100,00'}
                                    className={FIELD}
                                />
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="lote-tipo" className={LABEL}>Tipo</label>
                            <select id="lote-tipo"
                                value={bulkInstallmentType}
                                onChange={(e) => setBulkInstallmentType(e.target.value)}
                                className={FIELD}
                            >
                                <option value={BULK_KEEP}>Não alterar</option>
                                <option value="">Nenhum (limpar de todas)</option>
                                {installmentTypes.map(t => (
                                    <option key={t.code || t.id} value={t.code}>{t.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="lote-forma" className={LABEL}>Forma de pagamento</label>
                            <select id="lote-forma"
                                value={bulkPaymentType}
                                onChange={(e) => setBulkPaymentType(e.target.value)}
                                className={FIELD}
                            >
                                <option value={BULK_KEEP}>Não alterar</option>
                                <option value="">Nenhuma (limpar de todas)</option>
                                <option value="PIX">PIX</option>
                                <option value="TED">TED</option>
                                <option value="DINHEIRO">Dinheiro</option>
                                <option value="CHEQUE">Cheque</option>
                                <option value="PERMUTA">Permuta</option>
                            </select>
                        </div>
                    </div>

                    {/* Centro de Custo / Plano de Contas: dimensões DA LINHA (Contas a
                        Receber lê a parcela, não o negócio). O drawer padrão do app,
                        direto no campo — sem <select> de modo na frente (§7.1.1). Vazio =
                        não alterar; a primeira linha do drawer volta ao vazio. */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className={LABEL}>Centro de Custo</label>
                            <CostCenterSelect
                                costCenters={costCenters}
                                value={ccValue}
                                onChange={setCcValue}
                                placeholder="Não alterar"
                                hoverCls="hover:bg-blue-50"
                                triggerClassName={FIELD}
                            />
                        </div>
                        <div>
                            <label className={LABEL}>Plano de Contas</label>
                            <PlanoContasSelect
                                planoContas={planoContas}
                                value={pcValue}
                                onChange={setPcValue}
                                placeholder="Não alterar"
                                hoverCls="hover:bg-blue-50"
                                triggerClassName={FIELD}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="lote-descricao" className={LABEL}>Descrição</label>
                            <select id="lote-descricao"
                                value={descMode}
                                onChange={(e) => { setDescMode(e.target.value as typeof descMode); setDescValue(''); }}
                                className={FIELD}
                            >
                                <option value={BULK_KEEP}>Não alterar</option>
                                <option value="SET">Mesmo texto em todas</option>
                                <option value="CLEAR">Limpar de todas</option>
                            </select>
                        </div>
                        {descMode === 'SET' && (
                            <div>
                                <label htmlFor="lote-descricao-texto" className={LABEL}>Texto</label>
                                <input id="lote-descricao-texto"
                                    type="text"
                                    value={descValue}
                                    onChange={(e) => setDescValue(e.target.value)}
                                    placeholder="Descrição / observação"
                                    className={FIELD}
                                />
                            </div>
                        )}
                    </div>

                    {/* Cliente é do NEGÓCIO (compradores, mesmo peso), não da parcela —
                        leitura aqui; mudar é em Dados do Cliente. */}
                    <div className="bg-gray-50 rounded-[10px] border border-gray-100 px-4 py-3 space-y-1">
                        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                            <dt className="text-gray-400">Cliente</dt>
                            <dd className="text-gray-700 truncate" title={clienteLabel}>{clienteLabel || '—'}</dd>
                        </dl>
                        <p className="text-xs text-gray-500">Cliente é do negócio, igual em toda a série — para alterar, use a aba Dados do Cliente.</p>
                    </div>

                    {/* Prévia: cada parcela com origem, vencimento (atual → novo, se o
                        lote mexer nele), valor e valor bruto atual. */}
                    <div className="bg-gray-50 rounded-[10px] border border-gray-100 divide-y divide-gray-100 max-h-40 overflow-y-auto">
                        {installments.map(i => {
                            const novo = previaVencimento(i.dueDate);
                            return (
                                <div key={i.id} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                                    <div className="min-w-0">
                                        <span className="block text-gray-700 font-medium truncate">{i.description || 'Parcela'}</span>
                                        <span className="block text-gray-400 truncate">
                                            {i.origem ? `${i.origem} · ` : ''}
                                            {fmtDataBR(i.dueDate)}
                                            {novo && novo !== i.dueDate?.slice(0, 10) && <> → <span className="text-blue-600">{fmtDataBR(novo)}</span></>}
                                        </span>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <span className="block text-gray-500 font-bold">{fmtMoney(i.originalValue ?? i.value)}</span>
                                        {i.originalValue != null && i.originalValue !== i.value && (
                                            <span className="block text-gray-400">bruto {fmtMoney(i.value)}</span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                <div className="px-6 pb-6 pt-4 border-t border-gray-100 flex items-center gap-3">
                    <button
                        onClick={onClose}
                        className="flex-1 h-9 rounded-[6px] bg-white border border-gray-200 shadow-sm text-gray-600 font-medium text-[13px] hover:text-gray-900 transition-all active:scale-95"
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={!canSave}
                        className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-[6px] bg-blue-600 text-white font-medium text-[13px] hover:bg-blue-700 transition-all active:scale-95 disabled:opacity-40"
                    >
                        <Check className="w-3.5 h-3.5" />
                        Aplicar
                    </button>
                </div>
            </div>
        </div>
    );
};

/**
 * Assinatura do formulário para o dirty-check (§25): JSON com as chaves em
 * ordem — `setFormData({ ...prev, x })` acrescenta chave nova no FIM, e a mesma
 * negociação com chaves em outra ordem não pode contar como alterada.
 */
const assinaturaDoForm = (d: unknown) => JSON.stringify(d, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
        : v);

/** Montador de plano da aba Financeiro: o que o usuário digitou; `null` = não mexeu. */
type CamposDoMontador = { entrada: string | null; parcelas: string | null; tipo: string | null; primeiroVencimento: string | null };
const MONTADOR_INTOCADO: CamposDoMontador = { entrada: null, parcelas: null, tipo: null, primeiroVencimento: null };

/**
 * Botão secundário da negociação. §17: "Salvar alterações" é o ÚNICO azul sólido
 * da tela; até 10/11/2026 a aba Financeiro tinha cinco (Adicionar pagamento,
 * Montar/Substituir plano, Lançar no Financeiro, Ver plano de pagamento, Salvar)
 * e o olho não sabia qual era o próximo passo (crítica de design, item 4).
 */
const BOTAO_SECUNDARIO = 'flex items-center gap-1.5 h-9 px-3.5 bg-white text-blue-700 border border-blue-200 rounded-[6px] hover:bg-blue-50 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed';

/**
 * Gatilho de Centro de Custo e Plano de Contas (§7.1.1) na régua dos campos ao lado
 * (h-9, fundo branco). O `size="sm"` padrão tem fundo cinza — ao lado de campos
 * brancos, lia como campo desligado (guia §32: valor de campo nunca em cinza).
 */
const CLASSE_SELETOR_DO_FORM = 'h-9 bg-white border border-gray-300 rounded-[6px] pl-3 pr-2 enabled:hover:border-gray-400';

const CLASSE_CAMPO_DA_LINHA = 'h-8 px-2 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400';

/**
 * Campo editado NA LINHA da tabela do plano (aba Financeiro). Estado local:
 * confirma no Enter ou ao sair do campo, nunca a cada tecla — cada confirmação
 * recalcula a série, e o campo de data dispara a cada segmento ("0002" já é
 * uma data válida no meio da digitação). Escape volta ao valor de antes.
 */
const CampoDaLinha: React.FC<{
    tipo: 'number' | 'date';
    valor: string;
    rotulo: string;
    /** `false` = recusado (ex.: passaria do total): o campo volta ao valor de antes. */
    onConfirmar: (v: string) => boolean;
    className?: string;
}> = ({ tipo, valor, rotulo, onConfirmar, className = '' }) => {
    const [texto, setTexto] = useState(valor);
    useEffect(() => { setTexto(valor); }, [valor]);
    return (
        <input
            type={tipo}
            aria-label={rotulo}
            value={texto}
            {...(tipo === 'number' ? { min: 1, step: 1 } : {})}
            onChange={e => setTexto(e.target.value)}
            onBlur={() => { if (texto !== valor && !onConfirmar(texto)) setTexto(valor); }}
            onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
                if (e.key === 'Escape') setTexto(valor);
            }}
            className={`${CLASSE_CAMPO_DA_LINHA} ${className}`}
        />
    );
};

/** Valor em R$ editado na linha (sinal, reforço, chaves) — mesma regra do `CampoDaLinha`. */
const ValorDaLinha: React.FC<{ valor: number; rotulo: string; onConfirmar: (v: number) => boolean }> = ({ valor, rotulo, onConfirmar }) => {
    const inicial = valor.toFixed(2);
    const [texto, setTexto] = useState(inicial);
    useEffect(() => { setTexto(inicial); }, [inicial]);
    const confirmar = () => {
        const n = parseFloat(texto) || 0;
        if (!(texto !== inicial && n > 0 && onConfirmar(n))) setTexto(inicial);
    };
    return (
        <div className="relative inline-block">
            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm font-normal text-gray-500">R$</span>
            <MoneyCentsInput
                aria-label={rotulo}
                value={texto}
                onChange={setTexto}
                onBlur={confirmar}
                onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
                    if (e.key === 'Escape') setTexto(inicial);
                }}
                className={`${CLASSE_CAMPO_DA_LINHA} w-36 pl-8 text-right`}
            />
        </div>
    );
};

/** Veredito do Plano de vendas (`fn_validate_sales_simulation`) — os rótulos da Simulação do corretor. */
const ROTULO_DO_VEREDITO: Record<Verdict, string> = {
    ALLOWED: 'Dentro da política', WARN: 'Permitido com alerta',
    NEEDS_APPROVAL: 'Exige aprovação', BLOCKED: 'Bloqueado',
};
const COR_DO_VEREDITO: Record<Verdict, string> = {
    ALLOWED: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    WARN: 'bg-amber-50 border-amber-200 text-amber-900',
    NEEDS_APPROVAL: 'bg-orange-50 border-orange-200 text-orange-900',
    BLOCKED: 'bg-red-50 border-red-200 text-red-800',
};

interface DealModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialData?: Partial<PropertyDeal>;
    onSave?: () => void;
    defaultType?: 'SALE' | 'RENTAL' | 'SERVICE';
    organizationId?: string;
    /** ID do edifício selecionado — se informado, filtra o dropdown apenas para unidades filhas deste edifício */
    buildingId?: string;
    /** Abre direto numa aba (ex.: 'contrato', vindo da fila de Renovações). */
    initialTab?: string;
    /**
     * Dentro da Gestão de Unidades: o atalho da situação da vigência fecha a
     * negociação e abre a aba (Renovações ou Reajustes). Fora dela, sem atalho.
     */
    onIrParaLocacoes?: (aba: 'renewals' | 'reajustes') => void;
}

// Colunas da aba Parcelas. A aba tem UMA tabela só desde 2026-08-01: plano da
// negociação, Entrada e parcelas de contrato dividem a mesma lista, separadas
// pela coluna "Origem".
/** Larguras iniciais das colunas da aba Parcelas (§6.1). Chutes de partida — o
 *  botão de auto-ajuste (§6.1.2) mede o conteúdo real e corrige. */
const PARCELAS_COL_WIDTHS: Record<string, number> = {
    vencimento: 150,
    cliente: 160,
    valor: 120,
    desconto: 170,
    valor_final: 120,
    tributos: 120,
    valor_liquido: 120,
    origem: 170,
    tipo: 150,
    forma_pagto: 150,
    centro_custo: 190,
    plano_contas: 190,
    descricao: 220,
    actions: 110,
};

const PARCELAS_COLUMNS: ColumnConfig[] = [
    { key: 'vencimento', label: 'Vencimento', sortable: false },
    // Cliente da negociação (cabeçalho, mesmo valor em toda a série) — mesmo
    // padrão de centro_custo/plano_contas abaixo.
    { key: 'cliente', label: 'Cliente', sortable: false },
    { key: 'valor', label: 'Valor', sortable: false },
    { key: 'desconto', label: 'Desconto', sortable: false },
    // "Valor bruto" = valor − desconto (chave antiga `valor_final` mantida: ordem e
    // largura salvas). Tributos = os de Tributos a Pagar sobre a parcela
    // (tributos_da_parcela); Valor líquido = bruto − tributos. Pedido 24/11/2026.
    { key: 'valor_final', label: 'Valor bruto', sortable: false },
    { key: 'tributos', label: 'Tributos', sortable: false },
    { key: 'valor_liquido', label: 'Valor líquido', sortable: false },
    // De onde a linha vem, agora que a aba tem UMA tabela: o plano da negociação
    // ou um contrato (renovação/aditivo). Substituiu o seletor "Ver parcelas de".
    { key: 'origem', label: 'Origem', sortable: false },
    { key: 'tipo', label: 'Tipo', sortable: false },
    { key: 'forma_pagto', label: 'Forma pagto.', sortable: false },
    // Dimensões DA LINHA (internal_transactions) — editáveis por parcela e no
    // lote; é o que Contas a Receber exibe. Nascem iguais ao cabeçalho.
    { key: 'centro_custo', label: 'Centro de Custo', sortable: false },
    { key: 'plano_contas', label: 'Plano de Contas', sortable: false },
    { key: 'descricao', label: 'Descrição', sortable: false },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Header por coluna — usado para renderizar o <thead> a partir de
// `parcelasCols.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'actions' fica fora (coluna estrutural fixa no
// fim, nunca arrastável — ver renderização da tabela). sortable:false em
// TODAS (igual a PARCELAS_COLUMNS): a ORDEM DAS LINHAS é o cronograma, então
// clicar para ordenar mentiria (guia §6.3) — mas isso não impede arrastar a
// POSIÇÃO DAS COLUNAS, que é um eixo independente (não mexe na ordem das
// parcelas).
const PARCELAS_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    vencimento:   { label: 'Vencimento',      sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    cliente:      { label: 'Cliente',         sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    valor:        { label: 'Valor',           sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    desconto:     { label: 'Desconto',        sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    valor_final:  { label: 'Valor bruto',     sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    tributos:     { label: 'Tributos',        sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    valor_liquido:{ label: 'Valor líquido',   sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    origem:       { label: 'Origem',          sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    tipo:         { label: 'Tipo',            sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    forma_pagto:  { label: 'Forma pagto.',    sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    centro_custo: { label: 'Centro de Custo', sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    plano_contas: { label: 'Plano de Contas', sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
    descricao:    { label: 'Descrição',       sortable: false, className: 'overflow-hidden px-6 py-2 border-r border-gray-100' },
};

// Classes específicas por coluna do <td> (além da base comum "px-6 py-2.5
// border-r border-gray-100", aplicada na renderização da linha) — extraídas
// 1:1 das classes que já estavam hardcoded em cada <td>.
const PARCELAS_TD_CLASS: Record<string, string> = {
    vencimento: '',
    cliente: 'text-sm font-normal text-gray-600 truncate',
    valor: '',
    desconto: '',
    valor_final: 'text-sm font-medium text-gray-800',
    tributos: 'text-sm font-normal text-gray-600',
    valor_liquido: 'text-sm font-medium text-gray-800',
    origem: 'text-sm font-normal text-gray-600 truncate',
    tipo: '',
    forma_pagto: '',
    centro_custo: '',
    plano_contas: '',
    descricao: '',
};

const DealModal: React.FC<DealModalProps> = ({ isOpen, onClose, initialData, onSave, defaultType, organizationId, buildingId, initialTab, onIrParaLocacoes }) => {
    const [activeTab, setActiveTab] = useState<TabId>((initialTab as TabId) || 'cliente');
    // Sub-aba de "Contrato e Assinatura" (só locação com contrato gerado).
    const [contratoSubTab, setContratoSubTab] = useState<'dados' | 'documentos'>('dados');
    // Sub-abas da aba Financeiro (30/11/2026 — docs/planos/2026-11-30-negociacao-
    // financeiro-subabas.md): condições, plano e análise de crédito eram uma
    // página só, com tributos e crédito embaixo da tabela do plano (§6.14).
    const [financeiroSubTab, setFinanceiroSubTab] = useState<'condicoes' | 'plano' | 'credito'>('condicoes');
    // Status da análise de crédito, para o rótulo da sub-aba (o painel avisa ao ler e ao salvar).
    const [resultadoDoCredito, setResultadoDoCredito] = useState<CreditResult | null>(null);
    // "Digitar outro valor" no Valor Total do Contrato calculado (item 3 do plano).
    const [digitandoTotal, setDigitandoTotal] = useState(false);
    // Contrato já renovado: os campos de vigência daqui viram o período ORIGINAL
    // (a vigência atual é a da renovação). Pedido de 25/11/2026: o CTL-006 mostrava
    // "Fim da Vigência 22/03/2019" logo abaixo de "Vigência até 22/09/2021".
    const [renovacaoDoContrato, setRenovacaoDoContrato] = useState<SituacaoRenovacao | null>(null);
    const confirm = useConfirm();
    // Organizações do usuário — para listar corretores de TODAS elas (um corretor
    // cadastrado na Alpa Construtora aparece nas negociações das SPEs de cada
    // empreendimento), não só da org da própria negociação.
    const userOrganizations = useStore(s => s.organizations);

    const [formData, setFormData] = useState<Partial<PropertyDeal>>({
        type: defaultType || 'SALE',
        status: 'IN_NEGOTIATION',
        value: 0,
        date: new Date().toISOString().split('T')[0],
        notes: '',
        payment_method: 'CASH',
        installments: 1,
        down_payment: 0,
        down_payment_installment_type: 'SINAL',
        contract_number: '',
        organization_id: organizationId,
        broker_commission_pct: 0,
        broker_commission_value: 0,
        ...initialData
    });

    /**
     * §25 do guia — alterações não salvas. Sem um `setField` único (cada campo
     * grava direto via `setFormData`), o dirty é o diff contra o último estado
     * salvo/carregado, como no ProjectModal. Até 2026-11-10 "Cancelar" e a seta
     * do cabeçalho fechavam sem perguntar: um plano montado com o cliente na
     * frente se perdia em silêncio (crítica de design da aba Financeiro).
     *
     * O que o PRÓPRIO sistema ajusta depois de abrir (plano reconstruído do
     * cofre, total semeado pela soma das unidades, código regerado no banco)
     * passa por `ajustarDoSistema`, que aplica o mesmo ajuste ao snapshot — senão
     * toda negociação abriria acusando "alterações não salvas".
     */
    const formSalvoRef = useRef<Partial<PropertyDeal>>(formData);
    const [savedAt, setSavedAt] = useState<number | null>(null);
    const ajustarDoSistema = useCallback((ajuste: (d: Partial<PropertyDeal>) => Partial<PropertyDeal>) => {
        formSalvoRef.current = ajuste(formSalvoRef.current);
        setFormData(ajuste);
    }, []);
    const dirty = assinaturaDoForm(formData) !== assinaturaDoForm(formSalvoRef.current);

    useEffect(() => {
        if (isOpen) {
            // Abre na aba pedida por quem chamou (a fila de Renovações manda
            // 'contrato'); sem isso o modal sempre voltava para 'cliente'.
            setActiveTab((initialTab as TabId) || 'cliente');
            setContratoSubTab('dados');
            setFinanceiroSubTab('condicoes');
            setResultadoDoCredito(null);
            setDigitandoTotal(false);
            setRenovacaoDoContrato(null);
            const inicial: Partial<PropertyDeal> = {
                type: defaultType || 'SALE',
                status: 'IN_NEGOTIATION',
                value: 0,
                date: new Date().toISOString().split('T')[0],
                notes: '',
                payment_method: 'CASH',
                installments: 1,
                down_payment: 0,
                down_payment_installment_type: 'SINAL',
                contract_number: '',
                organization_id: organizationId,
                broker_commission_pct: 0,
                broker_commission_value: 0,
                ...initialData
            };
            formSalvoRef.current = inicial;
            setFormData(inicial);
            setSelectedEntryIds(new Set());
            setLastEntryIndex(null);
            setExpandedBuyerId(null);
            // A instância do modal não desmonta entre aberturas (RentalsModule
            // sempre a renderiza, só alterna `isOpen`) — sem isso, reabrir depois
            // de um salvamento anterior mostrava o aviso "salva com sucesso" de
            // novo, sem o usuário ter clicado em Salvar.
            setSavedNotice(false);
        }
    }, [initialData, isOpen]);

    // Catálogo de Tipos de Pagamento (Configurações → Categorias Gerais). Alimenta
    // o dropdown "Tipo Pagto." de cada parcela/Entrada, o gerador de parcelas e a
    // edição em lote. Cai nos padrões do sistema enquanto carrega (não pisca vazio).
    const [paymentTypes, setPaymentTypes] = useState<PaymentType[]>(DEFAULT_PAYMENT_TYPE_LIST);

    /**
     * PLANO DE PAGAMENTO — o miolo da aba Financeiro.
     *
     * Uma venda de imóvel não é uma série homogênea: é sinal + série mensal +
     * reforços semestrais + parcela nas chaves. O plano é montado por BLOCOS e
     * persistido expandido (uma linha por parcela) — ver utils/paymentPlan.ts,
     * que tem a parte pura e os testes.
     *
     * Duas fontes, porque é assim que o resto do sistema já lê (a proposta em
     * PDF soma as duas, em propertyExportService):
     *   • Sinal  → `down_payment` + `down_payment_installment_type = 'SINAL'`
     *   • resto  → `custom_installments`
     * O sinal NÃO entra em custom_installments: gravado nos dois lugares, ele
     * dobraria na proposta.
     */
    const arredonda2 = (n: number) => Number(n.toFixed(2));
    const fmtMoeda = (n: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);

    /** Entrada da negociação — em venda é o Sinal; locação não usa. */
    const entradaDoTotal = (d: Partial<PropertyDeal>) =>
        d.type === 'SALE' ? (Number(d.down_payment) || 0) : 0;

    /** Tipos com plano de pagamento na aba Financeiro. */
    const usaTrioFinanceiro = formData.type === 'RENTAL' || formData.type === 'SALE';

    /** "Valor mensal" é vocabulário de locação; em venda a parcela não é mensal por definição. */
    const rotuloParcela = formData.type === 'RENTAL' ? 'Valor mensal' : 'Valor da parcela';

    /**
     * As linhas do plano como a tela mostra: o Sinal (vindo de `down_payment`)
     * seguido dos blocos reconstituídos de `custom_installments`.
     */
    const linhasDoPlano = useMemo(() => {
        const linhas: { chave: string; bloco: BlocoPagamento; ehSinal: boolean }[] = [];
        const sinal = Number(formData.down_payment) || 0;
        if (sinal > 0) {
            linhas.push({
                chave: 'sinal',
                ehSinal: true,
                bloco: {
                    tipo: formData.down_payment_installment_type || 'SINAL',
                    quantidade: 1,
                    valorParcela: sinal,
                    // O sinal não tem vencimento próprio no banco: a proposta em PDF
                    // imprime a linha "Entrada" com a data da NEGOCIAÇÃO
                    // (propertyExportService). A tela diz o mesmo, para não sugerir
                    // uma data que não seria gravada em lugar nenhum.
                    primeiroVencimento: formData.date || '',
                    intervaloMeses: null,
                    paymentType: formData.down_payment_payment_type,
                    notes: formData.down_payment_notes,
                },
            });
        }
        agruparPlano(formData.custom_installments || []).forEach((b, i) => {
            linhas.push({ chave: `bloco-${i}-${b.ids?.[0] ?? i}`, bloco: b, ehSinal: false });
        });
        return linhas;
    }, [formData.down_payment, formData.down_payment_installment_type, formData.down_payment_payment_type,
        formData.down_payment_notes, formData.payment_due_date, formData.date, formData.custom_installments]);

    /** Quantas parcelas o plano tem (o sinal conta como uma). */
    const parcelasDoPlano = linhasDoPlano.reduce((t, l) => t + Math.max(1, l.bloco.quantidade || 1), 0);

    /** Total − sinal − parcelas do cronograma. Positivo = falta distribuir. */
    const saldoPlano = saldoDoPlano(
        Number(formData.contract_total_value) || 0,
        Number(formData.down_payment) || 0,
        formData.custom_installments || [],
    );

    // ── Formulário do bloco (Sheet) ─────────────────────────────────────────
    type CampoDerivado = 'SUBTOTAL' | 'PARCELA' | 'NUMERO';
    const emptyBlocoForm = () => ({
        tipo: 'SINAL',
        quantidade: '1',
        valorParcela: '',
        subtotal: '',
        primeiroVencimento: formData.payment_due_date || formData.date || '',
        paymentType: '' as '' | NonNullable<PaymentInstallment['paymentType']>,
        notes: '',
    });
    const [blocoSheetOpen, setBlocoSheetOpen] = useState(false);
    const [blocoEditandoIdx, setBlocoEditandoIdx] = useState<number | null>(null);
    const [blocoForm, setBlocoForm] = useState(emptyBlocoForm());
    const [campoDerivado, setCampoDerivado] = useState<CampoDerivado>('SUBTOTAL');

    const tipoSelecionado = paymentTypes.find(t => t.code === blocoForm.tipo);
    const geraSerie = !!tipoSelecionado?.generates_series;
    const intervaloDoTipo = intervalMonthsForType(paymentTypes, blocoForm.tipo);

    /**
     * Resolve o trio DENTRO do bloco: subtotal = parcela × nº. O usuário escolhe
     * qual dos três o sistema calcula; os outros dois ele digita. Nº é inteiro,
     * então o modo NUMERO arredonda e a sobra é dita na tela — nunca reescreve
     * um valor digitado para "fechar a conta".
     */
    const recalcularBloco = (f: ReturnType<typeof emptyBlocoForm>, modo: CampoDerivado) => {
        const parcela = parseFloat(f.valorParcela) || 0;
        const n = Math.max(0, Math.floor(Number(f.quantidade) || 0));
        const subtotal = parseFloat(f.subtotal) || 0;
        switch (modo) {
            case 'SUBTOTAL':
                return { ...f, subtotal: parcela > 0 && n > 0 ? String(arredonda2(parcela * n)) : '' };
            case 'PARCELA':
                return { ...f, valorParcela: n > 0 && subtotal > 0 ? String(arredonda2(subtotal / n)) : '' };
            case 'NUMERO':
                return { ...f, quantidade: parcela > 0 && subtotal > 0 ? String(Math.max(1, Math.round(subtotal / parcela))) : '' };
        }
    };

    /** Sobra do arredondamento do nº: subtotal − parcela × nº. */
    const sobraDoBloco = campoDerivado === 'NUMERO'
        ? arredonda2((parseFloat(blocoForm.subtotal) || 0)
            - (parseFloat(blocoForm.valorParcela) || 0) * Math.max(0, Math.floor(Number(blocoForm.quantidade) || 0)))
        : 0;

    const temSinalNoPlano = (Number(formData.down_payment) || 0) > 0;

    /** Tipos oferecidos: o Sinal sai da lista quando já existe um no plano. */
    const tiposDisponiveis = useMemo(() => {
        const editandoOSinal = blocoEditandoIdx === 0 && temSinalNoPlano;
        return sortPaymentTypes(paymentTypes.filter(t => t.active !== false))
            .filter(t => !(temSinalNoPlano && !editandoOSinal && t.code === 'SINAL'));
    }, [paymentTypes, temSinalNoPlano, blocoEditandoIdx]);

    const abrirNovoBloco = () => {
        const primeiro = sortPaymentTypes(paymentTypes.filter(t => t.active !== false))
            .filter(t => !(temSinalNoPlano && t.code === 'SINAL'))[0];
        setBlocoEditandoIdx(null);
        setCampoDerivado('SUBTOTAL');
        setBlocoForm({
            ...emptyBlocoForm(),
            tipo: primeiro?.code || 'AVULSA',
            // Sugere o que falta: o caso comum é "o resto vai nas chaves".
            valorParcela: saldoPlano > 0 ? String(arredonda2(saldoPlano)) : '',
            subtotal: saldoPlano > 0 ? String(arredonda2(saldoPlano)) : '',
        });
        setBlocoSheetOpen(true);
    };

    const abrirEdicaoBloco = (idx: number) => {
        const linha = linhasDoPlano[idx];
        if (!linha) return;
        setBlocoEditandoIdx(idx);
        setCampoDerivado('SUBTOTAL');
        setBlocoForm({
            tipo: linha.bloco.tipo,
            quantidade: String(linha.bloco.quantidade),
            valorParcela: String(linha.bloco.valorParcela),
            subtotal: String(subtotalDoBloco(linha.bloco)),
            primeiroVencimento: linha.bloco.primeiroVencimento,
            paymentType: linha.bloco.paymentType || '',
            notes: linha.bloco.notes || '',
        });
        setBlocoSheetOpen(true);
    };

    /** Blocos do cronograma (tudo menos o sinal, que mora no campo). */
    const blocosNaoSinal = () => linhasDoPlano.filter(l => !l.ehSinal).map(l => l.bloco);

    /** Reescreve custom_installments a partir dos blocos do cronograma. */
    const aplicarBlocos = (blocos: BlocoPagamento[]) => {
        const linhas = blocos.flatMap((b, i) => expandirBloco(b, `plano-${Date.now()}-${i}`));
        // Espelho para o gerador do contrato, que só sabe UMA série homogênea e
        // lê estes dois campos (ver geracaoContrato). Sem isso o modal "Gerar
        // parcelas" volta a mostrar "—".
        const espelho = espelhoDoPlano(blocos);
        setFormData(prev => ({
            ...prev,
            custom_installments: linhas,
            ...(espelho ? { installment_value: espelho.valor, installments: espelho.quantidade } : {}),
        }));
    };

    // ── Gerador rápido: "Parcelado" → entrada + N parcelas de X em X meses ──
    // Até 2026-09-21 o select "Forma de Pagamento = Parcelado" não mostrava campo
    // nenhum: o plano por blocos existia (acima), mas quem escolhia "Parcelado"
    // não via onde dizer quantas parcelas, com qual entrada e de quanto em quanto
    // tempo. Este gerador vive logo abaixo do select e escreve nos MESMOS lugares
    // que o Sheet de bloco (down_payment + custom_installments): nenhum formato novo.
    // A parte pura é `montarPlanoRapido` (utils/paymentPlan.ts, testada) e, desde
    // 09/11/2026, `preverPlano`/`montarPlanoNoNegocio` (utils/jurosParcelamento.ts),
    // que somam o parcelamento COM JUROS (Price/SAC) em venda.
    /**
     * O que o usuário DIGITOU no montador; `null` = não mexeu, e o campo mostra
     * o que o app já sabe (`planoRapido`, abaixo): o plano gravado, ou o padrão
     * 12× mensal. Até 2026-11-10 o montador nascia fixo em "12×, sem entrada" e
     * não zerava ao reabrir — sobre um plano de sinal + 60 parcelas, "Substituir
     * plano" trocava tudo por 12× e apagava o sinal; e o digitado numa
     * negociação aparecia na próxima (crítica de design da aba Financeiro).
     */
    const [planoRapidoDigitado, setPlanoRapido] = useState<CamposDoMontador>(MONTADOR_INTOCADO);
    /**
     * Juros do "Montar plano" (só venda). `null` = o usuário não mexeu no campo,
     * e o painel mostra o que o app já sabe: a taxa/sistema/preço gravados na
     * negociação ou, sem juros gravado, a taxa do Plano de vendas do
     * empreendimento (`sugestaoJuros`). O que o usuário digita nunca é
     * sobrescrito; zera a cada abertura, porque a instância do modal não desmonta.
     */
    const [planoJuros, setPlanoJuros] = useState<{ taxa: string | null; sistema: SistemaAmortizacao | null; preco: string | null }>(
        { taxa: null, sistema: null, preco: null },
    );
    const [sugestaoJuros, setSugestaoJuros] = useState<{ taxa: number; plano: string } | null>(null);
    /**
     * O Plano de vendas ATIVO do empreendimento, quando há exatamente um: dá a
     * linha de partida da venda sem plano (entrada mínima, máximo de parcelas) e
     * a conferência do plano contra a política (`fn_validate_sales_simulation`).
     */
    const [planoDeVendas, setPlanoDeVendas] = useState<SalesPlan | null>(null);
    useEffect(() => {
        if (isOpen) {
            setPlanoJuros({ taxa: null, sistema: null, preco: null });
            setPlanoRapido(MONTADOR_INTOCADO);
        }
    }, [isOpen, initialData]);
    const ehVenda = formData.type === 'SALE';
    // A sugestão do Plano de vendas só preenche venda SEM plano montado e sem
    // juros gravado. Venda que já tem plano sem juros abre com o campo vazio:
    // senão "Substituir plano" para trocar o nº de parcelas somaria juros em
    // silêncio (Ruling 10 da revisão da Task 3).
    const usaSugestaoDeJuros = !!sugestaoJuros && planoJuros.taxa === null
        && formData.interest_rate_monthly == null && linhasDoPlano.length === 0;
    const taxaJurosTexto = planoJuros.taxa
        ?? (formData.interest_rate_monthly != null
            ? String(formData.interest_rate_monthly)
            : (usaSugestaoDeJuros && sugestaoJuros ? String(sugestaoJuros.taxa) : ''));
    const taxaJuros = ehVenda ? Math.max(0, parseFloat(taxaJurosTexto) || 0) : 0;
    const sistemaJuros: SistemaAmortizacao = planoJuros.sistema ?? formData.amortization_system ?? 'PRICE';
    const jurosVemDoPlanoDeVendas = usaSugestaoDeJuros;
    /**
     * "Preço sem juros" fica na tela com taxa > 0 E sempre que o negócio tem
     * `price_before_interest` — nesse caso ele é a base mesmo com taxa 0, e
     * esconder o campo escondia por que o Valor Total ia mudar. Valor digitado
     * só vale com o campo à vista.
     */
    const mostrarPrecoSemJuros = ehVenda && (taxaJuros > 0 || formData.price_before_interest != null);
    /** Tipos que geram série (Parcelas mensais/bimestrais/…), na ordem do catálogo. */
    const tiposDeSerie = useMemo(
        () => sortPaymentTypes(paymentTypes.filter(t => t.active !== false && t.generates_series)),
        [paymentTypes],
    );
    /**
     * Os campos da linha de partida (venda SEM plano) como a tela mostra: o
     * digitado, senão o Plano de vendas (entrada mínima, máximo de parcelas),
     * senão o padrão (sem entrada, 12× mensal). Com plano montado a linha de
     * partida some — o plano se edita na própria tabela.
     */
    const baseDaEntrada = Number(formData.price_before_interest ?? formData.contract_total_value) || 0;
    const planoRapido = {
        entrada: planoRapidoDigitado.entrada
            ?? (ehVenda && planoDeVendas && planoDeVendas.min_down_payment_pct > 0 && baseDaEntrada > 0
                ? (baseDaEntrada * planoDeVendas.min_down_payment_pct / 100).toFixed(2)
                : ''),
        parcelas: planoRapidoDigitado.parcelas ?? String((ehVenda && planoDeVendas?.max_installments) || 12),
        tipo: planoRapidoDigitado.tipo ?? 'MENSAL',
        primeiroVencimento: planoRapidoDigitado.primeiroVencimento ?? '',
    };
    /** Os campos do painel, já em números. */
    const camposDoPlano = (): CamposDoPlano => ({
        entrada: ehVenda ? (parseFloat(planoRapido.entrada) || 0) : 0,
        parcelas: Math.floor(Number(planoRapido.parcelas) || 1),
        tipo: planoRapido.tipo,
        intervaloMeses: intervalMonthsForType(paymentTypes, planoRapido.tipo),
        primeiroVencimento: planoRapido.primeiroVencimento || formData.payment_due_date || formData.date || '',
        taxaMensal: taxaJuros,
        sistema: sistemaJuros,
        ...(mostrarPrecoSemJuros && planoJuros.preco !== null ? { precoSemJuros: parseFloat(planoJuros.preco) || 0 } : {}),
    });
    /** O que "Montar plano" vai gravar, calculado a cada tecla para a linha de resumo. */
    const previaPlanoRapido = useMemo(
        () => preverPlano(formData, camposDoPlano()),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [formData.type, formData.value, formData.date, formData.contract_total_value, formData.price_before_interest,
            formData.payment_due_date, planoRapido.entrada, planoRapido.parcelas, planoRapido.tipo, planoRapido.primeiroVencimento,
            planoJuros.preco, mostrarPrecoSemJuros, taxaJuros, sistemaJuros, paymentTypes],
    );
    /** Preço sem juros que o campo mostra (o digitado, ou o gravado/total). */
    const precoSemJurosExibido = planoJuros.preco ?? precoSemJurosPadrao(formData);
    /**
     * Venda sem base para distribuir. A validação olha a base que o plano USA
     * (`previa.base`), não o Valor Total — com juros gravados eles diferem.
     */
    /** Σ juros das parcelas do plano gravado (venda com juros). */
    const jurosNoPlano = arredonda2((formData.custom_installments || [])
        .reduce((soma, l) => soma + (Number(l.interest) || 0), 0));
    const faltaBaseDoPlano = ehVenda && previaPlanoRapido.base <= 0
        ? (mostrarPrecoSemJuros ? 'o preço sem juros' : 'o Valor Total do Contrato')
        : null;

    /**
     * "Entrada de R$ 20.000,00 + 10× Parcelas mensais de R$ 10.000,00" — com
     * juros: "… de R$ 8.884,88 (Price, 1% a.m.) — juros R$ 6.618,53, total R$ 126.618,53".
     */
    const resumoPlanoRapido = resumoDoPlano(
        previaPlanoRapido,
        labelForInstallmentType(paymentTypes, planoRapido.tipo) || planoRapido.tipo,
    );

    const montarPlano = async () => {
        const campos = camposDoPlano();
        const primeiro = campos.primeiroVencimento;
        if (!primeiro) { notifyError('Informe o 1º vencimento das parcelas.'); return; }
        if (faltaBaseDoPlano) { notifyError(`Informe ${faltaBaseDoPlano} antes de montar o plano.`); return; }
        if (formData.type === 'RENTAL' && (Number(formData.value) || 0) <= 0) { notifyError('Informe o valor mensal antes de montar o plano.'); return; }
        if (linhasDoPlano.length > 0) {
            const ok = await confirm({
                title: 'Substituir o plano de pagamento?',
                message: 'O plano atual será trocado por ' + resumoPlanoRapido + '. Parcelas já lançadas no financeiro não mudam.',
                variant: 'warning',
                confirmLabel: 'Substituir',
            });
            if (!ok) return;
        }
        // Sinal, 1º vencimento, cronograma (+ espelho do gerador de contrato) e,
        // com juros, taxa/sistema/preço sem juros e o total com juros. Comissão
        // não muda: continua sobre `value` (soma das unidades).
        const idBase = `plano-${Date.now()}`;
        setFormData(prev => ({ ...prev, ...montarPlanoNoNegocio(prev, campos, idBase) }));
    };

    // ── Tabela do plano: uma linha por SÉRIE; a principal fecha a conta ─────
    // Desenho aprovado em 10/11/2026 (docs/planos/2026-11-10-negociacao-aba-
    // financeiro.md, item 2): o painel "Montar plano" saiu; o plano se edita na
    // própria tabela. Os índices de cada série apontam para `linhasDoPlano` — a
    // gaveta e o salvar continuam bloco a bloco, como antes.
    const seriesDaTabela = useMemo(() => agruparSeries(linhasDoPlano.map(l => l.bloco)), [linhasDoPlano]);
    const idxSeriePrincipal = useMemo(() => indiceDaSeriePrincipal(seriesDaTabela), [seriesDaTabela]);
    const seriePrincipal = idxSeriePrincipal >= 0 ? seriesDaTabela[idxSeriePrincipal] : null;
    /** Os blocos (objetos de `linhasDoPlano`) que formam a série principal. */
    const membrosDaPrincipal = () => new Set((seriePrincipal?.membros || []).map(i => linhasDoPlano[i]?.bloco));

    /** Juros em vigor para recalcular a série: o digitado na faixa, senão o gravado. */
    const jurosDoPlano = (j: typeof planoJuros = planoJuros) => {
        const texto = j.taxa ?? (formData.interest_rate_monthly != null ? String(formData.interest_rate_monthly) : '');
        const taxa = ehVenda ? Math.max(0, parseFloat(texto) || 0) : 0;
        const comPreco = ehVenda && (taxa > 0 || formData.price_before_interest != null);
        return {
            taxaMensal: taxa,
            sistema: (j.sistema ?? formData.amortization_system ?? 'PRICE') as SistemaAmortizacao,
            ...(comPreco && j.preco !== null ? { precoSemJuros: parseFloat(j.preco) || 0 } : {}),
        };
    };

    /**
     * Recalcula a série principal para fechar a conta (`replanejarSerie`):
     * `alteracao` é o que mudou NELA (nº, periodicidade, 1º vencimento); `sinal`,
     * `outros` e `juros`, o que mudou em volta. `false` = recusado (o sinal e as
     * demais linhas já cobrem o total) — o aviso já foi dado.
     */
    const replanejarPrincipal = (
        alteracao: Partial<SerieAlvo>,
        opcoes: { sinal?: number; outros?: BlocoPagamento[]; juros?: ReturnType<typeof jurosDoPlano> } = {},
    ): boolean => {
        if (!seriePrincipal) return false;
        const membros = membrosDaPrincipal();
        const primeiro = linhasDoPlano[seriePrincipal.membros[0]]?.bloco;
        const r = replanejarSerie(
            formData,
            opcoes.sinal ?? (Number(formData.down_payment) || 0),
            opcoes.outros ?? linhasDoPlano.filter(l => !l.ehSinal && !membros.has(l.bloco)).map(l => l.bloco),
            {
                parcelas: seriePrincipal.parcelas,
                tipo: seriePrincipal.tipo,
                intervaloMeses: seriePrincipal.intervaloMeses || intervalMonthsForType(paymentTypes, seriePrincipal.tipo) || 1,
                primeiroVencimento: seriePrincipal.primeiroVencimento,
                paymentType: primeiro?.paymentType,
                notes: primeiro?.notes,
                ...alteracao,
            },
            opcoes.juros ?? jurosDoPlano(),
            `plano-${Date.now()}`,
        );
        if (!r.ok) {
            notifyError(r.motivo + (r.excesso > 0 ? ` Passam do total em ${fmtMoeda(r.excesso)}.` : ''));
            return false;
        }
        setFormData(prev => ({ ...prev, ...r.patch }));
        return true;
    };

    /**
     * Grava a lista de blocos do cronograma (sem o sinal). Se a série principal
     * continua nela, é ela que fecha a conta de novo sobre o resto; sem série
     * principal (ou se ela acabou de sair), grava como está e o saldo aparece.
     */
    const aplicarEFechar = (naoSinal: BlocoPagamento[], sinal = Number(formData.down_payment) || 0): boolean => {
        const membros = membrosDaPrincipal();
        if (membros.size > 0 && naoSinal.some(b => membros.has(b))) {
            return replanejarPrincipal({}, { sinal, outros: naoSinal.filter(b => !membros.has(b)) });
        }
        aplicarBlocos(naoSinal);
        return true;
    };

    /** Remove linhas da tabela (índices de `linhasDoPlano`); a série principal fecha de novo. */
    const removerLinhas = (idxs: number[]) => {
        const sai = new Set(idxs.map(i => linhasDoPlano[i]?.bloco));
        const tiraSinal = idxs.some(i => linhasDoPlano[i]?.ehSinal);
        const ok = aplicarEFechar(blocosNaoSinal().filter(b => !sai.has(b)), tiraSinal ? 0 : undefined);
        if (ok && tiraSinal) {
            setFormData(prev => ({ ...prev, down_payment: 0, down_payment_installment_type: undefined, down_payment_notes: undefined }));
        }
    };

    /** Valor digitado na linha (sinal, reforço, chaves…): a série principal fecha de novo. */
    const mudarValorDaLinha = (idx: number, valor: number): boolean => {
        const linha = linhasDoPlano[idx];
        if (!linha || !(valor > 0)) return false;
        if (linha.ehSinal) {
            if (!aplicarEFechar(blocosNaoSinal(), valor)) return false;
            setFormData(prev => ({ ...prev, down_payment: valor, down_payment_installment_type: prev.down_payment_installment_type || 'SINAL' }));
            return true;
        }
        // Valor mudou: a decomposição de juros do bloco deixa de ser conhecida.
        const { juros: _j, principal: _p, ...semJuros } = linha.bloco;
        const novo: BlocoPagamento = { ...semJuros, valorParcela: valor };
        return aplicarEFechar(blocosNaoSinal().map(b => (b === linha.bloco ? novo : b)));
    };

    /** Faixa de juros: muda taxa, sistema ou preço sem juros e a série fecha de novo. */
    const mudarJuros = (campo: keyof typeof planoJuros, valor: string) => {
        const novo = { ...planoJuros, [campo]: valor } as typeof planoJuros;
        setPlanoJuros(novo);
        if (seriePrincipal) replanejarPrincipal({}, { juros: jurosDoPlano(novo) });
    };

    // Gaveta em modo "detalhe da série": só forma de pagamento e observação,
    // aplicadas a TODA a série principal (nº, periodicidade e 1º vencimento se
    // editam na linha; o valor é calculado).
    const [editandoSerie, setEditandoSerie] = useState(false);
    const abrirDetalheDaSerie = () => {
        const primeiro = seriePrincipal ? linhasDoPlano[seriePrincipal.membros[0]]?.bloco : undefined;
        if (!primeiro) return;
        setEditandoSerie(true);
        setBlocoEditandoIdx(null);
        setBlocoForm({
            ...emptyBlocoForm(),
            tipo: primeiro.tipo,
            paymentType: primeiro.paymentType || '',
            notes: primeiro.notes || '',
        });
        setBlocoSheetOpen(true);
    };
    const fecharGaveta = () => {
        setBlocoSheetOpen(false);
        setBlocoEditandoIdx(null);
        setEditandoSerie(false);
    };

    const salvarBloco = () => {
        if (editandoSerie) {
            const membros = membrosDaPrincipal();
            const detalhe = { paymentType: blocoForm.paymentType || undefined, notes: blocoForm.notes || undefined };
            // Mesmos valores e datas: a decomposição de juros vem junto.
            aplicarBlocos(blocosNaoSinal().map(b => (membros.has(b) ? { ...b, ...detalhe } : b)));
            fecharGaveta();
            return;
        }

        const quantidade = geraSerie ? Math.max(1, Math.floor(Number(blocoForm.quantidade) || 1)) : 1;
        const valorParcela = parseFloat(blocoForm.valorParcela) || 0;
        if (valorParcela <= 0) { notifyError('Informe o valor do pagamento.'); return; }
        if (blocoForm.tipo !== 'SINAL' && !blocoForm.primeiroVencimento) { notifyError('Informe a data de vencimento.'); return; }

        const editandoSinal = blocoEditandoIdx !== null && !!linhasDoPlano[blocoEditandoIdx]?.ehSinal;
        const original = blocoEditandoIdx !== null && !editandoSinal ? linhasDoPlano[blocoEditandoIdx]?.bloco : undefined;
        // Só a forma de pagamento/observação mudou (mesmos nº, valor, 1º
        // vencimento e intervalo): os juros/principal do bloco original vêm
        // junto. Mudou parcela de verdade: a decomposição deixa de ser conhecida.
        const novo: BlocoPagamento = manterJurosDoBlocoEditado(original, {
            tipo: blocoForm.tipo,
            quantidade,
            valorParcela,
            primeiroVencimento: blocoForm.primeiroVencimento,
            intervaloMeses: geraSerie ? intervaloDoTipo : null,
            paymentType: blocoForm.paymentType || undefined,
            notes: blocoForm.notes || undefined,
        });

        const atuais = blocosNaoSinal();

        if (novo.tipo === 'SINAL') {
            // Virou sinal um bloco que era do cronograma: ele sai da lista.
            const lista = original ? atuais.filter(b => b !== original) : atuais;
            if (!aplicarEFechar(lista, valorParcela)) return;
            setFormData(prev => ({
                ...prev,
                down_payment: valorParcela,
                down_payment_installment_type: 'SINAL',
                down_payment_payment_type: blocoForm.paymentType || undefined,
                down_payment_notes: blocoForm.notes || undefined,
            }));
        } else {
            const lista = original ? atuais.map(b => (b === original ? novo : b)) : [...atuais, novo];
            // Editar o sinal trocando o tipo para outro: o campo tem de zerar.
            if (!aplicarEFechar(lista, editandoSinal ? 0 : undefined)) return;
            if (editandoSinal) {
                setFormData(prev => ({ ...prev, down_payment: 0, down_payment_installment_type: undefined, down_payment_notes: undefined }));
            }
        }
        fecharGaveta();
    };

    /**
     * "Lançar no Financeiro" — materializa o Plano de Pagamento em Contas a
     * Receber.
     *
     * Reusa o motor que já existe: a parcela é do CONTRATO
     * (project_deal_installments_serie_unica), e um contrato de VENDA não é
     * recorrente — ele cobra pelo `payment_schedule`, que
     * `syncParceladoScheduleToFinance` materializa em internal_transactions.
     * Então lançar = escrever o plano no payment_schedule do contrato; o
     * `updateContract` dispara a sincronização sozinho. Nenhum caminho novo de
     * inserção foi criado: um segundo motor seria uma segunda chance de
     * duplicar cobrança.
     *
     * ⚠️ LOCAÇÃO não passa por aqui. Aluguel é faturado pela série recorrente
     * (botão "Gerar parcelas"), e `syncContractToFinance` recusa contrato de
     * locação original justamente para não criar uma segunda série do mesmo
     * aluguel. Lançar o plano aqui duplicaria a cobrança do inquilino.
     */
    const [lancandoNoFinanceiro, setLancandoNoFinanceiro] = useState(false);

    /**
     * O plano no formato `payment_schedule` do contrato (sinal + cronograma, por
     * data, com tipo, forma de pagamento e, com juros, `interest`/`principal`).
     * A regra é pura e testada: `planoComoSchedule` de utils/jurosParcelamento.
     */
    const planoComoSchedule = () => planoDaNegociacaoComoSchedule(formData);

    /**
     * Grava o plano no contrato e devolve quantas parcelas ficaram em Contas a
     * Receber. É o único ponto que escreve: usado pelo botão "Lançar no
     * Financeiro" e pelo "Gerar no contrato" do modal quando o alvo é um
     * contrato NÃO recorrente (venda) — que é o caso em que o gerador
     * recorrente respondia "Geração por período só se aplica a contrato
     * recorrente" e deixava o usuário sem saída.
     */
    const aplicarPlanoNoContrato = async (contrato: Contract): Promise<number> => {
        // Venda SEM juros agora: o contrato pode ter ficado no total COM juros de
        // um lançamento anterior (juros zerado depois de lançar). Só o
        // `payment_schedule` gravado sabe — lido na hora, porque o objeto do
        // contrato que a tela tem não o traz e fica velho após o 1º lançamento.
        // Com juros (o valor vai de qualquer jeito) e locação: não precisa ler.
        const precisaDoCronogramaAtual = formData.type === 'SALE' && !((Number(formData.interest_rate_monthly) || 0) > 0);
        const cronogramaAtual = precisaDoCronogramaAtual
            ? await contractService.getPaymentSchedule(contrato.id).catch(() => contrato.payment_schedule)
            : undefined;
        // Cronograma, prazo Parcelado, Centro de Custo/Plano de Contas do cabeçalho
        // (a parcela herda deles) e, em venda, o valor do contrato — ver
        // atualizacaoDoContratoPeloPlano/valorDoContratoPeloPlano.
        await contractService.updateContract(contrato.id, atualizacaoDoContratoPeloPlano(formData, cronogramaAtual));
        // Conferir o resultado em vez de confiar: a propagação tem um portão
        // (podeFaturarContratoComercial) que, quando barra, só escreve no
        // console. Sem esta leitura, o usuário veria "lançado" e Contas a
        // Receber vazio.
        await carregarAlvosDeGeracao(contrato);
        const lancadas = await contractService.listFinancialEntries(contrato).catch(() => []);
        await regerarTributos();
        await recarregarParcelas();
        return lancadas.length;
    };

    /**
     * Plano com juros e org sem a Conta Financeira "Receita Financeira": o sync lança
     * as parcelas do mesmo jeito (juros sem categoria), mas a DRE não consegue separar
     * os juros da receita da venda — o usuário precisa saber, senão só descobre na DRE.
     * O sync resolve a categoria de novo por conta própria; esta consulta é só o aviso.
     */
    const avisoJurosSemCategoria = async (parcelas: ReturnType<typeof planoComoSchedule>): Promise<string> => {
        if (!parcelas.some(p => (Number(p.interest) || 0) > 0)) return '';
        const categoria = await resolverCategoriaReceitaFinanceira(formData.organization_id || organizationId);
        return categoria ? '' : ' Atenção: a organização não tem a Conta Financeira "Receita Financeira" — os juros foram lançados sem categoria própria e a DRE não os separa da receita da venda. Cadastre-a e lance de novo.';
    };

    const handleLancarNoFinanceiro = async () => {
        const parcelas = planoComoSchedule();

        if (parcelas.length === 0) {
            notifyError('O plano de pagamento está vazio — adicione ao menos um pagamento antes de lançar.');
            return;
        }

        // Negociação nova fecha ao salvar (§25): o botão fica desligado até o 1º salvar.
        if (!formData.id) {
            notifyError('Salve a negociação antes de lançar — a cobrança sai do contrato dela.');
            return;
        }
        if (motivoContratoNaoConferido) {
            notifyError(motivoContratoNaoConferido);
            return;
        }
        // Com alterações pendentes, salva ANTES: o lançamento lê o plano da tela
        // e grava no contrato — sem isso, Contas a Receber divergia da negociação
        // gravada, e "Voltar" ainda podia descartar o resto (crítica 10/11/2026).
        const salvarAntes = dirty;

        const total = parcelas.reduce((sum, i) => sum + i.value, 0);
        const jaLancadas = contractEntries.filter(e => e.status === 'PENDING').length;
        const ok = await confirm({
            title: salvarAntes ? 'Salvar e lançar o plano em Contas a Receber?' : 'Lançar o plano em Contas a Receber?',
            message: (salvarAntes ? 'A negociação será salva antes, com as alterações desta tela. ' : '')
                + `${parcelas.length} parcela(s), somando ${fmtMoeda(total)}, serão lançadas como cobrança do contrato desta negociação.`
                + (jaLancadas > 0
                    ? ` As ${jaLancadas} parcela(s) ainda PREVISTAS deste contrato serão substituídas; as já pagas ou conciliadas ficam intactas.`
                    : '')
                + (Math.abs(saldoPlano) >= 0.01
                    ? ` Atenção: o plano ainda não fecha o Valor Total do Contrato (${saldoPlano > 0 ? 'faltam' : 'excedem'} ${fmtMoeda(Math.abs(saldoPlano))}).`
                    : ''),
            variant: 'warning',
            confirmLabel: salvarAntes ? 'Salvar e lançar' : 'Lançar no Financeiro',
            cancelLabel: 'Cancelar',
        });
        if (!ok) return;

        if (salvarAntes) {
            // Mesma trava de envio duplo do botão Salvar (ver handleSubmit).
            if (enviandoRef.current) return;
            enviandoRef.current = true;
            let gravou = false;
            try {
                gravou = await salvarNegociacao();
            } finally {
                enviandoRef.current = false;
            }
            if (!gravou) return;
        }

        setLancandoNoFinanceiro(true);
        setGenerateResult(null);
        try {
            // Sem contrato não há cobrança: cria a partir da negociação, mesmo
            // caminho do botão "Gerar contrato e parcelas".
            const contrato = linkedContract ?? await handleGenerateContract();
            if (!contrato) {
                notifyError(erroContratoRef.current || 'Não foi possível gerar o contrato desta negociação — o motivo está na aba "Contrato e Assinatura".');
                return;
            }

            const aviso = await avisoJurosSemCategoria(parcelas);
            const lancadas = { length: await aplicarPlanoNoContrato(contrato) };

            if (lancadas.length === 0) {
                setGenerateResult({
                    ok: false,
                    msg: `O contrato ${contrato.number || ''} foi atualizado com o plano, mas nada apareceu em Contas a Receber. `
                        + 'Contrato comercial só propaga cobrança depois de emitido/assinado — veja a aba "Contrato e Assinatura".',
                });
                notifyError('Plano gravado no contrato, mas nenhuma parcela foi lançada. Veja o aviso na aba Parcelas.');
                return;
            }

            setActiveTab('parcelas');
            notifySuccess(`${lancadas.length} parcela(s) lançadas em Contas a Receber pelo contrato ${contrato.number || ''}.${aviso}`);
        } catch (err) {
            notifyError(err instanceof Error ? err.message : 'Erro ao lançar o plano no financeiro.');
        } finally {
            setLancandoNoFinanceiro(false);
        }
    };

    const [properties, setProperties] = useState<Property[]>([]);
    /** Unidade cujo cartão de detalhe/specs está aberto na aba Unidades. */
    const [expandedUnitId, setExpandedUnitId] = useState<string | null>(null);
    /** Comprador cujo cartão "Dados Cadastrados" está aberto na aba Cliente (venda). */
    const [expandedBuyerId, setExpandedBuyerId] = useState<string | null>(null);
    const [clients, setClients] = useState<Client[]>([]);
    const [projects, setProjects] = useState<ProjectData[]>([]);
    const [brokers, setBrokers] = useState<BrokerProfile[]>([]);
    const [loading, setLoading] = useState(false);
    const enviandoRef = useRef(false); // trava de envio duplo — ver handleSubmit
    // Aviso padrão de salvamento — mostrado dentro da própria tela "Gerenciar
    // Negociação" (tela cheia), que permanece aberta após salvar (o toast do
    // módulo-pai só aparece depois que a tela some, e em modo edição ela não
    // some mais). Some sozinho — ver handleSubmit.
    const [savedNotice, setSavedNotice] = useState(false);
    // Toast de erro (§13) — substitui os alert() nativos, que quebravam a
    // identidade visual e não são acessíveis (mesma razão do §14 p/ confirm()).
    const [errorNotice, setErrorNotice] = useState<string | null>(null);
    const notifyError = (message: string) => {
        setErrorNotice(message);
        setTimeout(() => setErrorNotice(null), 5000);
    };
    /** Toast verde com mensagem livre (§13) — o `savedNotice` é fixo em "salva
     *  com sucesso" e não serve para o relatório de publicação de parcelas. */
    const [successNotice, setSuccessNotice] = useState<string | null>(null);
    const notifySuccess = (message: string) => {
        setSuccessNotice(message);
        setTimeout(() => setSuccessNotice(null), 6000);
    };
    const [org, setOrg] = useState<Organization | null>(null);

    const installmentTypeOptions = useMemo(
        () => sortPaymentTypes(paymentTypes.filter(t => t.active !== false)),
        [paymentTypes],
    );
    const generatorTypes = useMemo(
        () => installmentTypeOptions.filter(t => t.generates_series),
        [installmentTypeOptions],
    );
    const typeLabel = (code?: string) => labelForInstallmentType(paymentTypes, code);

    // Seleção em lote das parcelas (Plano de Pagamento) — mesmo padrão de
    // BankReconciliation.tsx (Extrato Bancário): Set de ids + âncora de
    // Shift+clique (guia §10.1) + modal dedicado de edição em lote (§10).
    // Colunas visíveis da aba Parcelas — compartilhada pelas duas tabelas (plano
    // de pagamento e parcelas do contrato), guia §5.2 (toolbar acoplada).
    const parcelasCols = useTableColumns(PARCELAS_COLUMNS, 'dealModalParcelasColumns');
    /* Redimensionamento (§6.1) das colunas da aba Parcelas. Uma instância só
       serve as DUAS tabelas (plano de pagamento e série do contrato) porque elas
       são ramos de um ternário: nunca estão montadas ao mesmo tempo, então só
       existe um `tableRef` vivo por vez — e a largura escolhida vale para as
       duas, que têm exatamente as mesmas colunas. */
    const parcelasResize = useResizableColumns(PARCELAS_COL_WIDTHS, 'dealModalParcelasColWidths');
    /** Largura da tabela = soma exata das colunas visíveis (§6.1: nunca w-full).
     *  Checkbox (40) e "#" (48) são estruturais, largura fixa. */
    const parcelasTableWidth = 40 + 48
        + PARCELAS_COLUMNS
            .filter(c => c.key !== 'actions' && parcelasCols.visibleColumns.includes(c.key))
            .reduce((s, c) => s + parcelasResize.getWidth(c.key), 0)
        + (parcelasCols.visibleColumns.includes('actions') ? parcelasResize.getWidth('actions') : 0);

    /** colgroup das duas tabelas — mesma ordem das células de cabeçalho e de
     *  dado, com o espaçador ANTES de "Ações" (§6.1.1) para a folga não empurrar
     *  a última coluna. (Sem escrever as tags aqui: o check-ui-standard.sh lê
     *  comentário como código e a tag literal liga o detector de §7.) */
    const parcelasColGroup = (
        <colgroup>
            <col style={{ width: '40px' }} />
            <col style={{ width: '48px' }} />
            {parcelasCols.orderedVisibleColumns
                .filter(key => key !== 'actions')
                .map(key => (
                    <col key={key} data-col-key={key} style={{ width: `${parcelasResize.getWidth(key)}px` }} />
                ))}
            <col />
            {parcelasCols.visibleColumns.includes('actions') && (
                <col data-col-key="actions" style={{ width: `${parcelasResize.getWidth('actions')}px` }} />
            )}
        </colgroup>
    );
    const [showGenerateModal, setShowGenerateModal] = useState(false);
    // `generateInstallmentType`/`generateInstallmentCount` saíram em 10/08/2026:
    // eram controles do gerador da NEGOCIAÇÃO, extinto em 02/08 (série única).
    // Ficavam na tela sem alimentar nada. Quantidade vem de formData.installments.
    const [generateFirstDueDate, setGenerateFirstDueDate] = useState('');
    /** Rascunho da data em edição na tabela de parcelas do contrato (id + valor).
     *  Cada tecla ali seria um UPDATE no banco — ver a nota na própria célula. */
    const [entryDateDraft, setEntryDateDraft] = useState<{ id: string; value: string } | null>(null);
    /** Idem para o valor do desconto: cada tecla gravava e já abria a pergunta
     *  "Ajustar o Valor Total do Contrato?" no meio da digitação. */
    const [entryDiscountDraft, setEntryDiscountDraft] = useState<{ id: string; value: string } | null>(null);
    /** Data do 1º Pagamento no momento em que o campo recebeu o foco — base de
     *  comparação para perguntar (uma vez, no blur) se as parcelas recalculam. */
    const dueDateAoFocar = useRef<string>('');
    /** Vigência da locação (aba Contrato): rascunho do campo "Prazo (meses)"
     *  enquanto digita, e o prazo em meses no momento em que o Início recebeu o
     *  foco — é ele que o Fim acompanha. Lido no foco, não a cada tecla: o
     *  campo de data passa por anos intermediários ("0002", "0020"…) enquanto
     *  o ano é digitado, e o prazo recalculado sobre eles se perderia. */
    const [prazoVigenciaDraft, setPrazoVigenciaDraft] = useState<string | null>(null);
    /** Rascunho do "Avisar antes do reajuste" (grava no contrato ao sair do campo). */
    const [avisoReajusteDraft, setAvisoReajusteDraft] = useState<string | null>(null);
    const prazoVigenciaAoFocarInicio = useRef<number | null>(null);

    /**
     * Pergunta se o Valor Total do Contrato deve acompanhar o desconto.
     *
     * Na geração o total é sempre mensal × parcelas — não há como divergir. A
     * divergência só nasce DEPOIS, quando o usuário aplica um desconto numa
     * parcela já lançada: aí a soma do que será cobrado deixa de bater com o
     * total acordado. Quem decide é o usuário, pela mesma razão do
     * perguntarCorrigirFechamento: desconto comercial baixa o total; desconto
     * pontual (pagamento antecipado, acerto de um mês) não mexe no contrato.
     *
     * `somaCobrada` é a soma das PARCELAS lançadas. Em venda o total acordado
     * inclui a Entrada, que não vira parcela — sem somá-la de volta a pergunta
     * dispararia sempre, acusando divergência onde só há a entrada.
     */
    const perguntarCorrigirTotalContrato = async (somaCobrada: number) => {
        const atual = Number(formData.contract_total_value) || 0;
        const comparavel = Number((somaCobrada + entradaDoTotal(formData)).toFixed(2));
        if (!(atual > 0) || Math.abs(comparavel - atual) < 0.01) return;
        const fmt = (n: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
        const temEntrada = entradaDoTotal(formData) > 0;
        const ok = await confirm({
            title: 'Ajustar o Valor Total do Contrato?',
            message: `Com o desconto, a soma das parcelas passa a ser ${fmt(somaCobrada)}`
                + (temEntrada ? ` (${fmt(comparavel)} com a entrada de ${fmt(entradaDoTotal(formData))})` : '')
                + `, e o Valor Total do Contrato é ${fmt(atual)}. `
                + `Atualizar o total para ${fmt(comparavel)}? `
                + 'Mantenha como está se o desconto for pontual e o valor acordado não mudou.',
            variant: 'default',
            confirmLabel: 'Atualizar total',
            cancelLabel: 'Manter valor',
        });
        if (ok) setFormData(prev => ({ ...prev, contract_total_value: comparavel }));
    };


    // Ponte Negociação → Contrato formal. Venda (domain='VENDAS') gera um contrato
    // de compra e venda; Locação (domain='LOCACAO') gera um contrato recorrente.
    const [linkedContract, setLinkedContract] = useState<Contract | null>(null);
    // Gerar Parcelas: alvo escolhido ('DEAL' = plano de pagamento da negociação)
    /** Contrato (ou aditivo) que vai faturar. Vazio = nenhum carregado ainda. */
    const [generateTarget, setGenerateTarget] = useState<string>('');
    const [generateTargets, setGenerateTargets] = useState<GenerateTarget[]>([]);
    /** Motivo REAL de a lista de alvos ter vindo vazia por erro de leitura —
     *  distinguido de "esta negociação ainda não tem contrato". */
    const [falhaAlvos, setFalhaAlvos] = useState<string | null>(null);
    const alvoSelecionado = generateTargets.find(t => t.id === generateTarget);
    const [generateResult, setGenerateResult] = useState<{ ok: boolean; msg: string } | null>(null);
    // Parcelas que os CONTRATOS do negócio já lançaram em Contas a Receber.
    // Entram na MESMA tabela do plano de pagamento, distinguidas pela coluna
    // "Origem" — até 2026-08-01 viviam numa segunda tabela, atrás de um seletor
    // "Ver parcelas de" que escondia metade da informação.
    const [contractEntries, setContractEntries] = useState<{
        id: string; reference_id?: string | null;
        transaction_date: string; amount: number; status: string; description: string | null;
        original_amount?: number | null; discount_type?: string | null; discount_amount?: number | null;
        installment_type?: string | null; payment_type?: string | null;
        /** Dimensões DA LINHA — o que Contas a Receber mostra. */
        cost_center_id?: string | null; plano_de_contas_id?: string | null;
        /** Rótulo do contrato de origem — alimenta a coluna "Origem" da série única. */
        __origem?: string;
    }[]>([]);
    const [loadingEntries, setLoadingEntries] = useState(false);
    /** Tributos de cada parcela (os mesmos de Tributos a Pagar, via `tributos_da_parcela`).
     *  Parcela ausente = ainda não lido / leitura falhou → "—". */
    const [tributosPorParcela, setTributosPorParcela] = useState<Map<string, number> | null>(null);
    const tributosLeituraRef = useRef(0);
    // Dimensões contábeis do cabeçalho (aba Financeiro). São DUAS
    // dimensões distintas — Centro de Custo é `cost_centers_v2`, Plano de Contas
    // é `plano_de_contas` (ver migration 20270822000013). Não intercambiáveis.
    const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
    const [planoContas, setPlanoContas] = useState<CostCenter[]>([]);
    // Selecao em lote da serie do CONTRATO — espelha selectedInstallmentIds do
    // plano de pagamento, inclusive o Shift+clique (guia §10.1).
    const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(new Set());
    const [lastEntryIndex, setLastEntryIndex] = useState<number | null>(null);
    const [showEntryLoteModal, setShowEntryLoteModal] = useState(false);
    const [generatingContract, setGeneratingContract] = useState(false);
    const [contractError, setContractError] = useState<string | null>(null);
    // "Regerar número" (contrato JÁ gerado) — mesmo padrão de ContractModal.tsx.
    // Venda de Ativos/Locações gravam em `contracts.number`, então a MESMA trava
    // do banco (fn_contract_number_lock_reason) já vale sem alteração nenhuma.
    const [numberLockReason, setNumberLockReason] = useState<string | null>(null);
    const [isRegeneratingNumber, setIsRegeneratingNumber] = useState(false);
    // Emissão do documento (minuta) do contrato — ver EmitDocumentModal.
    const [emitOpen, setEmitOpen] = useState(false);
    const [docxManagerOpen, setDocxManagerOpen] = useState(false);
    // Remonta o DocumentVersionsPanel para o usuário VER a versão recém-gravada
    // aparecer (o painel não expõe recarga imperativa).
    const [docsRefreshKey, setDocsRefreshKey] = useState(0);

    // Quem tem ponte para contrato formal: Venda e Locação (Serviço não).
    const canGenerateContract = formData.type === 'SALE' || formData.type === 'RENTAL';

    // Ao abrir uma negociação de venda/locação já salva, verifica se já há contrato gerado.
    // Até a resposta chegar, "sem contrato" não quer dizer que não existe: "Lançar no
    // Financeiro" e "Gerar Contrato" esperam (`motivoContratoNaoConferido`) — antes, um clique
    // nessa janela tentava CRIAR outro contrato para a negociação (14/11: era a falha
    // intermitente de dealModalAvisoReceitaFinanceira no CI; reproduzida com o contrato
    // chegando 150 ms depois).
    const [contratoConferido, setContratoConferido] = useState<'sim' | 'conferindo' | 'falhou'>('sim');
    useEffect(() => {
        setLinkedContract(null);
        setContractError(null);
        if (!(isOpen && formData.id && canGenerateContract)) { setContratoConferido('sim'); return; }
        let vivo = true;
        setContratoConferido('conferindo');
        contractService.getContractByDealId(formData.id)
            .then(c => { if (vivo) { setLinkedContract(c); setContratoConferido('sim'); } })
            .catch(err => {
                console.error('[DealModal] Erro ao buscar contrato da negociação:', err);
                if (vivo) setContratoConferido('falhou');
            });
        return () => { vivo = false; };
    }, [isOpen, formData.id, formData.type]);
    const motivoContratoNaoConferido = contratoConferido === 'conferindo'
        ? 'Conferindo o contrato desta negociação…'
        : contratoConferido === 'falhou'
            ? 'Não foi possível conferir o contrato desta negociação — feche e abra de novo antes de lançar ou gerar (gerar outro duplicaria a cobrança).'
            : null;

    // Trava de "Regerar número" — mesma consulta que ContractModal.tsx faz para
    // Suprimentos/Serviços, aqui reaproveitada porque o contrato de Venda/Locação
    // é a MESMA tabela `contracts`. Falha na consulta trava por padrão (na dúvida, bloqueia).
    useEffect(() => {
        if (!linkedContract?.id) { setNumberLockReason(null); return; }
        let cancelled = false;
        getNumberLockReason(linkedContract.id)
            .then(r => { if (!cancelled) setNumberLockReason(r); })
            .catch(() => { if (!cancelled) setNumberLockReason('Não foi possível verificar se o número pode ser alterado.'); });
        return () => { cancelled = true; };
    }, [linkedContract?.id]);

    const handleRegenerateContractNumber = async () => {
        if (!linkedContract?.id) return;
        if (!await confirm({
            title: 'Regerar o número deste contrato?',
            message: `O número atual (${linkedContract.number ?? '—'}) será substituído por um novo, gerado pela máscara vigente em Configurações do Sistema › Nomenclatura. O anterior fica registrado no histórico.\n\nA troca é gravada na hora — não depende de "Salvar".`,
            variant: 'warning',
            confirmLabel: 'Regerar',
        })) return;

        const docType: DocType = formData.type === 'RENTAL' ? 'RENTAL_CONTRACT' : 'UNIT_SALE_CONTRACT';
        const organizationIdParaRegerar = linkedContract.organization_id || formData.organization_id || organizationId;
        if (!organizationIdParaRegerar) return;

        setIsRegeneratingNumber(true);
        setContractError(null);
        try {
            const novo = await regenerateContractNumber(linkedContract.id, docType, organizationIdParaRegerar, {
                propertyId: formData.property_id || undefined,
                unitPurpose: docType === 'RENTAL_CONTRACT' ? 'RENTAL' : 'SALE',
                clientId: formData.client_id || undefined,
                costCenterId: formData.cost_center_id || undefined,
            });
            setLinkedContract(prev => (prev ? { ...prev, number: novo } : prev));
        } catch (e: unknown) {
            setContractError(e instanceof Error ? e.message : String(e));
        } finally {
            setIsRegeneratingNumber(false);
        }
    };

    // "Regerar número" do CÓDIGO da negociação (commercial_deals.code) —
    // diferente do número do contrato acima. Trava: já existe contrato
    // vinculado (fn_deal_code_lock_reason, migration
    // aplicar_20270918000001_commercial_deal_code_history.sql).
    const [dealCodeLockReason, setDealCodeLockReason] = useState<string | null>(null);
    const [isRegeneratingDealCode, setIsRegeneratingDealCode] = useState(false);

    useEffect(() => {
        if (!formData.id || !canGenerateContract) { setDealCodeLockReason(null); return; }
        let cancelled = false;
        getDealCodeLockReason(formData.id)
            .then(r => { if (!cancelled) setDealCodeLockReason(r); })
            .catch(() => { if (!cancelled) setDealCodeLockReason('Não foi possível verificar se o código pode ser alterado.'); });
        return () => { cancelled = true; };
    }, [formData.id, canGenerateContract]);

    const handleRegenerateDealCode = async () => {
        if (!formData.id) return;
        if (!await confirm({
            title: 'Regerar o código desta negociação?',
            message: `O código atual (${formData.code ?? '—'}) será substituído por um novo, gerado pela máscara vigente em Configurações do Sistema › Nomenclatura. O anterior fica registrado no histórico.\n\nA troca é gravada na hora — não depende de "Salvar".`,
            variant: 'warning',
            confirmLabel: 'Regerar',
        })) return;

        const orgIdParaRegerar = formData.organization_id || organizationId;
        if (!orgIdParaRegerar) return;

        setIsRegeneratingDealCode(true);
        setContractError(null);
        try {
            const novo = await regenerateDealCode(formData.id, orgIdParaRegerar, {
                propertyId: formData.property_id || undefined,
                unitPurpose: formData.type === 'RENTAL' ? 'RENTAL' : 'SALE',
                clientId: formData.client_id || undefined,
                costCenterId: formData.cost_center_id || undefined,
            });
            // Já gravado no banco pelo serviço — não é pendência do formulário.
            ajustarDoSistema(prev => ({ ...prev, code: novo }));
        } catch (e: unknown) {
            setContractError(e instanceof Error ? e.message : String(e));
        } finally {
            setIsRegeneratingDealCode(false);
        }
    };

    // Ao abrir uma negociação já salva, reconstrói o Plano de Pagamento a partir
    // do cofre financeiro (Gestão Comercial) — custom_installments NUNCA é coluna
    // de commercial_deals (removido antes do insert/update, ver
    // commercialService.saveDeal), só sobrevive materializado no cofre. Sem isto,
    // reabrir a negociação sempre mostrava o plano vazio mesmo com parcelas já
    // geradas e salvas — "as parcelas somem" ao sair e voltar.
    useEffect(() => {
        if (!isOpen || !formData.id) return;
        const orgId = formData.organization_id || organizationId;
        if (!orgId) return;
        let active = true;
        commercialFinanceService.getDealInstallments(formData.id, orgId)
            .then(insts => {
                if (active && insts.length > 0) {
                    // Não sobrescreve se já houver algo em edição (ex: efeito refirou
                    // depois que o usuário já gerou/editou parcelas nesta sessão).
                    ajustarDoSistema(prev => (prev.custom_installments?.length ? prev : { ...prev, custom_installments: insts }));
                }
            })
            .catch(err => console.error('[DealModal] Erro ao recuperar parcelas do cofre:', err));
        return () => { active = false; };
    }, [isOpen, formData.id]);

    // Cadastros das duas dimensões contábeis da aba Financeiro.
    // A org vem da PRÓPRIA negociação quando o seletor global está em "Todas as
    // organizações" (REGRA #5) — e mesmo sem org nenhuma a busca é feita, com a
    // RLS filtrando; bloquear aqui deixaria os dois campos vazios sem explicação.
    useEffect(() => {
        if (!isOpen) return;
        const orgId = formData.organization_id || organizationId || undefined;
        let ativo = true;
        Promise.all([
            financialRegistryService.listCostCenters(orgId),
            financialRegistryService.listPlanoContas(orgId),
        ])
            .then(([cc, pc]) => {
                if (!ativo) return;
                setCostCenters(cc);
                setPlanoContas(pc);
            })
            .catch(err => console.error('[DealModal] Erro ao carregar Centro de Custo / Plano de Contas:', err));
        return () => { ativo = false; };
    }, [isOpen, formData.organization_id, organizationId]);

    /** Nome por id para as células de Centro de Custo / Plano de Contas da aba
     *  Parcelas. Id gravado que não está na lista carregada = dimensão de outra
     *  organização (mesmo caso do Extrato, `ROTULO_OUTRA_ORG`). */
    const costCenterNameById = useMemo(() => new Map(costCenters.map(c => [c.id, c.name])), [costCenters]);
    const planoContasNameById = useMemo(() => new Map(planoContas.map(c => [c.id, c.name])), [planoContas]);

    // Contexto de emissão do documento. `useCallback` porque o EmitDocumentModal
    // o usa como dependência de efeito — uma arrow nova a cada render refaria a
    // carga sem parar.
    const loadRentalDocContext = useCallback(() => {
        if (!linkedContract) return Promise.resolve({});
        return buildRentalResolveContext({
            contractId: linkedContract.id,
            dealId: formData.id,
            organizationId: linkedContract.organization_id || formData.organization_id || organizationId,
        });
    }, [linkedContract, formData.id, formData.organization_id, organizationId]);

    /* Ação de emitir a minuta. Aparece em dois lugares — no card "Contrato
       Gerado" (onde a geração termina hoje num beco sem saída) e no topo da
       sub-aba Documentos (para quem já está lá vendo as versões). */
    const emitDocumentActions = (
        <div className="flex flex-wrap items-center gap-2">
            <button
                type="button"
                onClick={() => setEmitOpen(true)}
                className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95"
            >
                <FileDown className="w-[15px] h-[15px]" />
                Gerar Documento do Contrato
            </button>
            <button
                type="button"
                onClick={() => setDocxManagerOpen(true)}
                className="flex items-center gap-1.5 h-9 px-3 text-blue-600 hover:text-blue-700 font-medium text-[13px] transition-all"
            >
                <Settings className="w-[15px] h-[15px]" />
                Modelos de documento
            </button>
        </div>
    );

    /** Gera o contrato formal a partir da negociação. Devolve o contrato para
     *  quem precisa seguir usando ele na mesma ação (ver
     *  handleGerarContratoEParcelas) — o `setLinkedContract` é assíncrono e o
     *  estado ainda não valeria na linha seguinte. */
    const erroContratoRef = useRef<string | null>(null);
    const handleGenerateContract = async (): Promise<Contract | null> => {
        erroContratoRef.current = null;
        if (!formData.id) return null;
        const isRental = formData.type === 'RENTAL';
        if (!formData.client_id) { setContractError(`Adicione ao menos um ${isRental ? 'locatário' : 'comprador'} antes de gerar o contrato.`); return null; }
        setGeneratingContract(true);
        setContractError(null);
        try {
            const contract = await contractService.createFromDeal({
                id: formData.id,
                organization_id: formData.organization_id || organizationId,
                client_id: formData.client_id,
                property_id: formData.property_id,
                value: formData.value || 0,
                date: formData.date,
                contract_number: formData.contract_number,
                notes: formData.notes,
                payment_method: formData.payment_method,
                installments: formData.installments,
                status: formData.status,
                signature_status: formData.signature_status,
                signature_url: formData.signature_url,
                signed_contract_url: formData.signed_contract_url,
                // Locação: alimenta recorrência/reajuste do contrato
                payment_due_date: formData.payment_due_date,
                end_date: formData.end_date,
                billing_cycle: formData.billing_cycle,
                reajuste_index: formData.reajuste_index,
                // Fonte do valor da PARCELA do aluguel — `value` é o total do contrato.
                installment_value: formData.installment_value,
                cost_center_id: formData.cost_center_id,
                plano_de_contas_id: formData.plano_de_contas_id,
                // Venda com juros: o contrato nasce com o Valor Total (com juros).
                interest_rate_monthly: formData.interest_rate_monthly,
                contract_total_value: formData.contract_total_value,
            }, isRental ? 'LOCACAO' : 'VENDAS');
            setLinkedContract(contract);
            return contract;
        } catch (err: any) {
            console.error('[DealModal] Erro ao gerar contrato:', err);
            setContractError(err?.message || 'Erro ao gerar contrato.');
            // Também num ref: quem chama de outra aba (Gerar parcelas, Lançar no
            // Financeiro) lê o motivo na hora, sem esperar o próximo render —
            // antes mandava o usuário "ver a aba Contrato e Assinatura".
            erroContratoRef.current = err?.message || 'Erro ao gerar contrato.';
            return null;
        } finally {
            setGeneratingContract(false);
        }
    };

    useEffect(() => {
        const load = async () => {
            try {
                const [allProps, c, o, projs] = await Promise.all([
                    commercialService.listProperties(),
                    clientService.listClients(),
                    organizationService.listOrganizations(),
                    // 'ALL': mapa de resolução do `formData.linked_project_id` já escolhido,
                    // não seletor — por isso traz todas as classificações (REGRA #3).
                    projectService.listProjects({ classifications: 'ALL' })
                ]);

                const negotiableProps = buildingId
                    ? allProps.filter(p => p.parent_id === buildingId)
                    : allProps.filter(p => p.type !== 'BUILDING');

                setProperties(negotiableProps);
                setClients(c);
                setProjects(projs.map(proj => ({ ...proj, budget: [] })));
                if (o && o.length > 0) {
                    setOrg(o[0]);
                    if (!formData.id && !formData.organization_id) {
                        ajustarDoSistema(prev => ({ ...prev, organization_id: o[0].id }));
                    }
                    // Corretores de TODAS as organizações do usuário — não só a da
                    // negociação. Um empreendimento vira uma org-SPE própria (ex:
                    // "Garden Cambuhy SPE"), mas os corretores costumam estar
                    // cadastrados na org do grupo (ex: "Alpa Construtora"); filtrar só
                    // pela org da negociação (a SPE) deixava o dropdown vazio. A RLS de
                    // broker_profiles (is_org_member) já garante que só vêm corretores
                    // das orgs que o usuário participa. Fallback para a org da própria
                    // negociação se a lista de orgs do store ainda não carregou.
                    const orgIdsForBrokers = userOrganizations.length > 0
                        ? userOrganizations.map(org => org.id)
                        : (initialData?.organization_id || organizationId);
                    const brokerData = await brokerService.listProfiles(orgIdsForBrokers);
                    setBrokers(brokerData);
                }
            } catch (err) {
                console.error('Error loading DealModal data:', err);
            }
        };
        if (isOpen) load();
    }, [isOpen, buildingId, userOrganizations.length]);

    // Catálogo de Tipos de Pagamento da org da negociação (REGRA #5: sem org,
    // o service devolve os padrão + o que a RLS liberar; nunca bloqueia a leitura).
    useEffect(() => {
        if (!isOpen) return;
        const dealOrgId = formData.organization_id || organizationId || undefined;
        let cancelled = false;
        paymentTypeService.listTypes(dealOrgId)
            .then(list => { if (!cancelled && list.length) setPaymentTypes(list); })
            .catch(err => console.error('[DealModal] Erro ao carregar tipos de pagamento:', err));
        return () => { cancelled = true; };
    }, [isOpen, formData.organization_id, organizationId]);

    // ─────────────────────────────────────────────────────────────────────
    // UNIDADES DO CONTRATO
    // Um contrato pode reunir várias unidades (apto + vaga + box no mesmo
    // aluguel). `formData.units` é a fonte de verdade: `value` do contrato é a
    // SOMA das unidades e `property_id` é a unidade principal. Contratos
    // legados (só property_id) são normalizados por dealUnitsOf.
    // ─────────────────────────────────────────────────────────────────────
    const dealUnits = useMemo(() => dealUnitsOf(formData), [formData]);
    const unitsTotal = useMemo(() => dealUnitsTotal(dealUnits), [dealUnits]);

    /**
     * VENDA: o Valor Total do Contrato começa valendo a soma das unidades.
     *
     * Sem isso o campo nascia VAZIO ao lado de uma composição já somada — e
     * quem escolhia "Valor da parcela" e digitava o nº recebia 0, porque a
     * conta é (total − entrada) ÷ nº e o total era zero. Foram dois totais na
     * mesma tela, um preenchido e outro não.
     *
     * Só venda: em locação `value` é o valor MENSAL e o total do contrato é
     * mensal × nº — semear com a soma das unidades daria um total de um mês só.
     * Semeia apenas quando está vazio: total já definido (ou zerado de
     * propósito por parcela × nº no modo TOTAL) não é sobrescrito.
     */
    useEffect(() => {
        if (!isOpen || formData.type !== 'SALE') return;
        if ((Number(formData.contract_total_value) || 0) > 0) return;
        if (unitsTotal <= 0) return;
        ajustarDoSistema(prev => ((Number(prev.contract_total_value) || 0) > 0
            ? prev
            : { ...prev, contract_total_value: Number(unitsTotal.toFixed(2)) }));
    }, [isOpen, formData.type, formData.contract_total_value, unitsTotal]);

    /**
     * Valor Total do Contrato CALCULADO, com opção de digitar (30/11/2026 —
     * docs/planos/2026-11-30-negociacao-financeiro-subabas.md, item 3). A conta
     * mora em `totalCalculadoDoContrato` (testada). Sem coluna nova: gravado igual
     * ao calculado = automático; diferente = digitado, e o digitado não se toca.
     */
    const totalCalculado = useMemo(() => totalCalculadoDoContrato({
        tipo: formData.type,
        somaDasUnidades: unitsTotal,
        seriePrincipal: seriePrincipal ? { parcelas: seriePrincipal.parcelas, subtotal: seriePrincipal.subtotal } : null,
        totalDoPlano: seriesDaTabela.reduce((t, s) => t + s.subtotal, 0),
        jurosNoPlano,
        precoSemJurosGravado: formData.price_before_interest,
    }), [formData.type, unitsTotal, seriePrincipal, seriesDaTabela, jurosNoPlano, formData.price_before_interest]);
    const totalGravado = Number(formData.contract_total_value) || 0;
    const totalEhDigitado = !!totalCalculado && totalGravado > 0 && Math.abs(totalGravado - totalCalculado.valor) >= 0.01;

    /**
     * Automático acompanha a conta: mudou o valor da unidade ou o nº de parcelas e
     * o total gravado era o calculado de antes → passa a ser o calculado de agora.
     * Só dentro da mesma negociação aberta (a 1ª leitura só registra) — abrir não
     * muda o total. Sem pendência, foi o próprio sistema (plano lido do cofre):
     * `ajustarDoSistema`, para não acusar "alterações não salvas".
     */
    const calculadoAnteriorRef = useRef<{ chave: string; valor: number | null } | null>(null);
    useEffect(() => {
        if (!isOpen) { calculadoAnteriorRef.current = null; return; }
        const chave = String(formData.id ?? 'nova');
        const agora = totalCalculado?.valor ?? null;
        const antes = calculadoAnteriorRef.current;
        calculadoAnteriorRef.current = { chave, valor: agora };
        const gravado = Number(formData.contract_total_value) || 0;
        // Total vazio com cálculo possível (ex.: locação com série e total nunca
        // gravado): passa a valer o calculado, que é o que o campo mostra.
        if (agora != null && gravado <= 0) {
            const preencher = (d: Partial<PropertyDeal>) => ((Number(d.contract_total_value) || 0) > 0 ? d : { ...d, contract_total_value: agora });
            if (dirty) setFormData(preencher); else ajustarDoSistema(preencher);
            return;
        }
        if (!antes || antes.chave !== chave || antes.valor == null || agora == null) return;
        if (Math.abs(antes.valor - agora) < 0.005) return;
        if (Math.abs(gravado - antes.valor) >= 0.01) return;
        const acompanhar = (d: Partial<PropertyDeal>) => ({ ...d, contract_total_value: agora });
        if (dirty) setFormData(acompanhar); else ajustarDoSistema(acompanhar);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, formData.id, totalCalculado?.valor]);

    /**
     * Conferência do plano com o Plano de vendas (venda com UM plano ativo e
     * série principal). O SERVIDOR decide (`fn_validate_sales_simulation`) —
     * mesmos campos da Simulação do corretor: entrada %, nº e valor da série,
     * desconto sobre o preço de tabela das unidades, intermediárias (reforços:
     * as outras séries, menos sinal e chaves). Espera 400 ms entre mudanças.
     */
    const [politica, setPolitica] = useState<PolicyValidation | null>(null);
    const entradaDaPolitica = useMemo(() => {
        if (!ehVenda || !planoDeVendas || !seriePrincipal) return null;
        const base = Number(formData.price_before_interest ?? formData.contract_total_value) || 0;
        if (base <= 0) return null;
        const tabela = dealUnits.reduce((t, u) => t + (Number(properties.find(p => p.id === u.property_id)?.price) || 0), 0);
        const negociado = Number(formData.value) || 0;
        return {
            down_payment_pct: arredonda2(((Number(formData.down_payment) || 0) / base) * 100),
            installments: seriePrincipal.parcelas,
            discount_pct: tabela > 0 && negociado > 0 ? Math.max(0, arredonda2(((tabela - negociado) / tabela) * 100)) : 0,
            installment_value: seriePrincipal.valorPrimeira,
            intermediary_count: seriesDaTabela
                .filter((s, i) => i !== idxSeriePrincipal && s.tipo !== 'SINAL' && s.tipo !== 'CHAVES'
                    && !s.membros.some(m => linhasDoPlano[m]?.ehSinal))
                .reduce((t, s) => t + s.parcelas, 0),
        };
    }, [ehVenda, planoDeVendas, seriePrincipal, seriesDaTabela, idxSeriePrincipal, linhasDoPlano,
        formData.price_before_interest, formData.contract_total_value, formData.down_payment, formData.value, dealUnits, properties]);
    const chaveDaPolitica = entradaDaPolitica ? JSON.stringify(entradaDaPolitica) : '';
    useEffect(() => {
        if (!isOpen || !planoDeVendas || !entradaDaPolitica) { setPolitica(null); return; }
        let vivo = true;
        const t = setTimeout(() => {
            salesPlanService.validateSimulation(planoDeVendas.id, entradaDaPolitica)
                .then(v => { if (vivo) setPolitica(v); })
                .catch(err => {
                    console.error('[DealModal] Erro ao conferir o plano com a política de vendas:', err);
                    if (vivo) setPolitica(null);
                });
        }, 400);
        return () => { vivo = false; clearTimeout(t); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, planoDeVendas?.id, chaveDaPolitica]);

    /** Preço de referência da unidade conforme o eixo (locação usa rental_price). */
    const referenceValueOf = (p: Property | undefined) =>
        !p ? 0 : (formData.type === 'RENTAL' ? (p.rental_price ?? p.price ?? 0) : (p.price ?? 0));

    /** Aplica uma nova lista de unidades e propaga total, principal e comissão. */
    const applyUnits = (next: DealUnit[]) => {
        const normalized = next.map((u, i) => ({ ...u, is_primary: next.some(x => x.is_primary) ? !!u.is_primary : i === 0 }));
        const primary = normalized.find(u => u.is_primary) || normalized[0];
        const total = dealUnitsTotal(normalized);
        const primaryProp = properties.find(p => p.id === primary?.property_id);
        setFormData(prev => ({
            ...prev,
            units: normalized,
            property_id: primary?.property_id || '',
            value: total,
            broker_commission_value: recalcCommission(total, prev.broker_commission_pct || 0),
            linked_project_id: primaryProp?.project_id || prev.linked_project_id || ''
        }));
    };

    const addUnit = (propertyId: string) => {
        if (!propertyId || dealUnits.some(u => u.property_id === propertyId)) return;
        const prop = properties.find(p => p.id === propertyId);
        applyUnits([...dealUnits, {
            property_id: propertyId,
            value: referenceValueOf(prop),
            is_primary: dealUnits.length === 0
        }]);
        setExpandedUnitId(propertyId);
    };

    const removeUnit = (propertyId: string) => {
        const rest = dealUnits.filter(u => u.property_id !== propertyId);
        // Se a principal saiu, a primeira restante assume.
        applyUnits(rest.map((u, i) => ({ ...u, is_primary: i === 0 })));
        if (expandedUnitId === propertyId) setExpandedUnitId(null);
    };

    const setUnitValue = (propertyId: string, value: number) =>
        applyUnits(dealUnits.map(u => u.property_id === propertyId ? { ...u, value } : u));

    const setPrimaryUnit = (propertyId: string) =>
        applyUnits(dealUnits.map(u => ({ ...u, is_primary: u.property_id === propertyId })));

    const availableToAdd = useMemo(
        () => properties.filter(p => !dealUnits.some(u => u.property_id === p.id)),
        [properties, dealUnits]
    );

    /** Obras distintas entre as unidades — só para avisar, nunca bloquear. */
    const mixedProjects = useMemo(() => {
        const ids = new Set(dealUnits
            .map(u => properties.find(p => p.id === u.property_id)?.project_id)
            .filter(Boolean) as string[]);
        return ids.size > 1;
    }, [dealUnits, properties]);

    // ─────────────────────────────────────────────────────────────────────
    // COMPRADORES DA NEGOCIAÇÃO (venda) — mesmo desenho das unidades acima,
    // com uma diferença de produto: NÃO existe comprador principal. Todos têm
    // o mesmo peso (decisão do usuário, 2026-09-12) e todos vão para o
    // contrato, a proposta, o checklist e a assinatura. `client_id` é só o
    // ponteiro de compatibilidade (primeiro da lista) que o código legado lê.
    // A lista vive em `buyers` (commercial_deal_buyers); negociações legadas
    // (só client_id) são normalizadas por dealBuyersOf. Locação continua no
    // <select> único, mas grava `buyers` junto: se só `client_id` mudasse, o
    // antigo em `buyers` venceria no saveDeal e a troca de locatário se perderia.
    // ─────────────────────────────────────────────────────────────────────
    const dealBuyers = useMemo(() => dealBuyersOf(formData), [formData]);
    // Venda E locação usam a lista (2026-09-12: "Locação com N locatários",
    // mesmo mecanismo). Só o vocabulário muda.
    const isMultiBuyer = formData.type === 'SALE' || formData.type === 'RENTAL';
    const partyLabel = formData.type === 'RENTAL'
        ? { plural: 'Locatários', singular: 'locatário', umMais: 'mais de um locatário' }
        : { plural: 'Compradores', singular: 'comprador', umMais: 'mais de um comprador' };
    /** Cadastros dos compradores, na ordem da lista. */
    const buyerClients = useMemo(
        () => dealBuyers.map(b => clients.find(c => c.id === b.client_id)).filter((c): c is Client => !!c),
        [dealBuyers, clients]
    );
    /** "Ana e Bruno" — como as saídas nomeiam as partes. */
    const buyerNames = useMemo(() => {
        const names = buyerClients.map(c => c.name).filter(Boolean);
        return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
    }, [buyerClients]);

    /** Aplica uma nova lista de compradores; client_id recebe o primeiro (compat). */
    const applyBuyers = (next: DealBuyer[]) => {
        const normalized = dealBuyersOf({ buyers: next.map((b, i) => ({ ...b, is_primary: i === 0 })) });
        setFormData(prev => ({ ...prev, buyers: normalized, client_id: normalized[0]?.client_id || '' }));
    };

    const addBuyer = (clientId: string) => {
        if (!clientId || dealBuyers.some(b => b.client_id === clientId)) return;
        applyBuyers([...dealBuyers, { client_id: clientId }]);
        setExpandedBuyerId(clientId);
    };

    const removeBuyer = (clientId: string) => {
        applyBuyers(dealBuyers.filter(b => b.client_id !== clientId));
        if (expandedBuyerId === clientId) setExpandedBuyerId(null);
    };

    /** Serviço (tipo sem lista): um cliente — o select grava client_id E a lista,
     *  senão o antigo em `buyers` venceria no saveDeal. */
    const setSingleClient = (clientId: string) =>
        setFormData(prev => ({
            ...prev,
            client_id: clientId,
            buyers: clientId ? [{ client_id: clientId, is_primary: true }] : [],
        }));

    const clientsAvailableToAdd = useMemo(
        () => clients.filter(c => !dealBuyers.some(b => b.client_id === c.id)),
        [clients, dealBuyers]
    );

    const selectedProperty = properties.find(p => p.id === formData.property_id);

    /**
     * Juros sugerido no "Montar plano" (venda): a taxa do Plano de vendas ATIVO
     * do empreendimento da unidade principal (`sales_plans.building_id` =
     * `parent_id` da unidade, como no Simulador do corretor). Só quando há
     * EXATAMENTE um plano ativo com juros > 0 — com dois, não há como escolher
     * por quem negocia. É sugestão: o campo continua editável e o que o usuário
     * digita, ou a taxa já gravada na negociação, vence (ver `planoJuros`).
     */
    const empreendimentoDaUnidade = selectedProperty?.parent_id || buildingId || null;
    useEffect(() => {
        if (!isOpen || formData.type !== 'SALE' || !empreendimentoDaUnidade) {
            setSugestaoJuros(null);
            setPlanoDeVendas(null);
            return;
        }
        let vivo = true;
        salesPlanService.listActive(empreendimentoDaUnidade)
            .then(planos => {
                if (!vivo) return;
                const comJuros = planos.filter(p => (Number(p.interest_rate_monthly) || 0) > 0);
                setPlanoDeVendas(planos.length === 1 ? planos[0] : null);
                setSugestaoJuros(comJuros.length === 1
                    ? { taxa: Number(comJuros[0].interest_rate_monthly), plano: comJuros[0].name }
                    : null);
            })
            .catch(err => {
                console.error('[DealModal] Erro ao carregar o plano de vendas do empreendimento:', err);
                if (vivo) { setSugestaoJuros(null); setPlanoDeVendas(null); }
            });
        return () => { vivo = false; };
    }, [isOpen, formData.type, empreendimentoDaUnidade]);
    const expandedProperty = properties.find(p => p.id === (expandedUnitId || formData.property_id));
    /** O cliente apontado por `client_id` — UM dos compradores (o primeiro).
     *  Só para o que ainda é de cliente único (análise de crédito, locação). */
    const selectedClient = clients.find(c => c.id === formData.client_id);

    // ── Documentos dos compradores (15/11/2026) ─────────────────────────────
    // A casa dos documentos é Meus Clientes (GED, opura_documents.client_id): o
    // checklist abaixo lê de lá e o "Enviar" grava lá. Nada disso passa pelo
    // salvar da negociação, e ler nunca marca doc_checklist sozinho.
    const pessoasDoChecklist = useMemo(
        () => (isMultiBuyer ? buyerClients : (selectedClient ? [selectedClient] : [])),
        [isMultiBuyer, buyerClients, selectedClient],
    );
    const idsDasPessoas = pessoasDoChecklist.map(p => p.id).join(',');
    const [docsDasPessoas, setDocsDasPessoas] = useState<OpuraDocument[]>([]);
    const [docsCarregando, setDocsCarregando] = useState(false);
    useEffect(() => {
        if (!isOpen || activeTab !== 'cliente' || !idsDasPessoas) { if (!idsDasPessoas) setDocsDasPessoas([]); return; }
        let vivo = true;
        setDocsCarregando(true);
        clienteDocumentosService.listar(idsDasPessoas.split(','))
            .then(docs => { if (vivo) setDocsDasPessoas(docs); })
            .catch(err => { if (vivo) notifyError(err instanceof Error ? err.message : 'Erro ao carregar os documentos do cliente.'); })
            .finally(() => { if (vivo) setDocsCarregando(false); });
        return () => { vivo = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, activeTab, idsDasPessoas]);

    // ── Locação: locador e retenção de IRRF ─────────────────────────────────
    // Inquilino PJ + locador PF = o cliente retém o IRRF (utils/retencaoIrrfLocacao).
    // PF/PJ vem do cadastro de Clientes. Locador sugerido = "Cliente / proprietário"
    // do imóvel, quando não é um dos inquilinos (o campo do imóvel é ambíguo). A
    // sugestão não é gravada sozinha — só quando o usuário escolhe ou confirma o
    // IRRF; `null` em locador_client_id = "nenhum", escolhido de propósito.
    const inquilinosLocacao = buyerClients.length > 0 ? buyerClients : (selectedClient ? [selectedClient] : []);
    const locadorSugeridoId = selectedProperty?.client_id && !inquilinosLocacao.some(c => c.id === selectedProperty.client_id)
        ? selectedProperty.client_id : null;
    const locadorId = formData.locador_client_id !== undefined ? formData.locador_client_id : locadorSugeridoId;
    const locadorLocacao = locadorId ? clients.find(c => c.id === locadorId) : undefined;
    const regraPedeIrrf = deveReterIrrfLocacao(inquilinosLocacao, locadorLocacao);
    const inquilinoPj = inquilinosLocacao.find(c => c.type === 'PJ');
    /** Comprador cujo cartão de conferência está aberto (venda: o clicado; senão o primeiro). */
    const conferenceClient = isMultiBuyer
        ? clients.find(c => c.id === (expandedBuyerId || formData.client_id))
        : selectedClient;
    const selectedBroker = brokers.find(b => b.id === formData.broker_id);
    // Locação: comissão é % sobre CADA parcela do aluguel (gatilho no banco,
    // migration 20271017600000); venda: % uma vez sobre o total.
    const comissaoPorParcela = formData.type === 'RENTAL';
    const fmtComissao = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

    // Um mesmo corretor cadastrado como fornecedor "em todas as organizações"
    // é materializado em broker_profiles UMA vez por org (syncRealEstateBrokerProfiles
    // roda para cada org do usuário). Como a negociação lista corretores de todas as
    // orgs, o mesmo corretor aparecia 2, 3 vezes no dropdown. Deduplica por
    // identidade real do corretor (e-mail → CPF → nome+agência), mantendo o primeiro
    // registro. Se o corretor já selecionado tiver sido "engolido" pela dedup, mantém
    // sua linha para não zerar a seleção salva.
    const uniqueBrokers = useMemo(() => {
        const seen = new Set<string>();
        const list: BrokerProfile[] = [];
        for (const b of brokers) {
            const key = (b.email || '').trim().toLowerCase()
                || (b.cpf || '').replace(/\D/g, '')
                || `${(b.name || '').trim().toLowerCase()}|${(b.agency_name || '').trim().toLowerCase()}`;
            if (key && seen.has(key)) continue;
            if (key) seen.add(key);
            list.push(b);
        }
        if (formData.broker_id && !list.some(b => b.id === formData.broker_id)) {
            const current = brokers.find(b => b.id === formData.broker_id);
            if (current) list.push(current);
        }
        return list;
    }, [brokers, formData.broker_id]);

    // Linhas de endereço do cliente selecionado — conferência antes de emitir
    // contrato (aba "Dados do Cliente"). Mesma convenção de exibição de
    // ClientList.tsx: campos vazios não geram vírgula/traço solto.
    const clientAddressLine1 = [conferenceClient?.address, conferenceClient?.address_number].filter(Boolean).join(', ');
    const clientAddressLine2 = [
        conferenceClient?.neighborhood,
        [conferenceClient?.city, conferenceClient?.state].filter(Boolean).join('/'),
        conferenceClient?.zip_code ? `CEP ${conferenceClient.zip_code}` : '',
    ].filter(Boolean).join(' — ');

    const recalcCommission = (value: number, pct: number) => +(value * (pct / 100)).toFixed(2);

    /** Abre o modal de Gerar Parcelas — a checagem de parcelas pagas e a geração
     * de fato acontecem só ao confirmar (handleConfirmGenerateInstallments),
     * depois de escolher o Tipo de Pagamento (periodicidade), o Nº de Parcelas
     * e a Data do 1º Pagamento lá dentro. Nº de Parcelas parte do valor já
     * salvo em formData.installments; a data sugerida é a mesma que o campo
     * "Data do 1º Pagamento" da aba já usa hoje (ou a Data Efetiva, se aquele
     * campo nunca foi preenchido) — ambos só são atualizados de fato ao
     * confirmar a geração. */
    // Alvos disponíveis também na aba Parcelas (para o seletor de visualização).
    useEffect(() => {
        if (activeTab === 'parcelas' && linkedContract && generateTargets.length === 0) {
            void carregarAlvosDeGeracao();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, linkedContract]);

    useEffect(() => {
        // SÉRIE ÚNICA (2026-08-01): a aba tem UMA tabela só. Antes existia um
        // seletor "Ver parcelas de" que alternava entre o plano da negociação e
        // as parcelas de cada contrato — duas origens, duas tabelas, que nunca
        // se reconciliavam. Agora as parcelas de TODOS os contratos do negócio
        // são carregadas de uma vez e entram na mesma lista, distinguidas pela
        // coluna "Origem".
        setSelectedEntryIds(new Set());
        setLastEntryIndex(null);
        let ativo = true;
        setLoadingEntries(true);
        recarregarParcelas().finally(() => { if (ativo) setLoadingEntries(false); });
        return () => { ativo = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [generateTargets, formData.id]);

    /**
     * Edita uma parcela do contrato. Atualiza a tela na hora (otimista) e grava;
     * se o banco recusar (parcela paga), recarrega a série e mostra o motivo —
     * é o mesmo comportamento das células do plano de pagamento.
     */
    const patchContractEntry = (entryId: string, patch: {
        due_date?: string; amount?: number; description?: string;
        discount_type?: string | null; discount_amount?: number | null;
        installment_type?: string | null; payment_type?: string | null;
        cost_center_id?: string | null; plano_de_contas_id?: string | null;
    }) => {
        setContractEntries(prev => prev.map(e => e.id === entryId
            ? {
                ...e,
                ...(patch.due_date ? { transaction_date: patch.due_date } : {}),
                ...(patch.amount != null ? { amount: patch.amount } : {}),
                ...(patch.description != null ? { description: patch.description } : {}),
                ...(patch.discount_type !== undefined ? { discount_type: patch.discount_type } : {}),
                ...(patch.discount_amount !== undefined ? { discount_amount: patch.discount_amount } : {}),
                ...(patch.installment_type !== undefined ? { installment_type: patch.installment_type } : {}),
                ...(patch.payment_type !== undefined ? { payment_type: patch.payment_type } : {}),
                ...(patch.cost_center_id !== undefined ? { cost_center_id: patch.cost_center_id } : {}),
                ...(patch.plano_de_contas_id !== undefined ? { plano_de_contas_id: patch.plano_de_contas_id } : {}),
            }
            : e));
        // Valor e desconto são recalculados no servidor (bruto → líquido), então
        // a linha é relida depois; os demais campos ficam com o estado otimista.
        const recalcula = patch.amount != null
            || patch.discount_type !== undefined || patch.discount_amount !== undefined;
        // Desconto muda o que será COBRADO; o total acordado é decisão do usuário.
        const mexeuNoDesconto = patch.discount_type !== undefined || patch.discount_amount !== undefined;
        void contractService.updateFinancialEntry(entryId, patch)
            .then(async () => {
                // Vencimento muda a data do tributo; valor/desconto, o valor dele.
                if (recalcula || patch.due_date) await regerarTributos();
                if (!recalcula) return;
                const rows = await recarregarParcelas();
                if (mexeuNoDesconto) {
                    await perguntarCorrigirTotalContrato(
                        rows.reduce((s, r) => s + (Number(r.amount) || 0), 0));
                }
            })
            .catch(async (err) => {
                notifyError(err instanceof Error ? err.message : 'Erro ao salvar a parcela.');
                await recarregarParcelas();
            });
    };

    /**
     * Relê as parcelas de TODOS os contratos do negócio. Com a série única não
     * existe mais "contrato em exibição": a tabela mostra todos de uma vez, então
     * qualquer recarga é a lista inteira. Devolve as linhas para quem precisa
     * somar (ex.: conferir o total do contrato depois de um desconto).
     */
    /**
     * Recarrega TODAS as cobranças desta negociação — as dela própria e as dos
     * contratos. Desde 2026-08-02 existe uma fonte só: `internal_transactions`.
     * Não há rascunho nem "parcela de proposta": o que está na tabela é o que
     * está em Contas a Receber.
     */
    const recarregarParcelas = useCallback(async () => {
        const orgId = formData.organization_id || organizationId;
        const alvos = generateTargets.filter(t => t.kind === 'CONTRACT');
        // Parcela gerada por aditivo de prorrogação diz qual (pedido de 25/11/2026:
        // as da renovação do CTL-006 não se distinguiam das do contrato original).
        const rotuloDoAditivo = new Map(generateTargets
            .filter(t => t.kind === 'ADDENDUM')
            .map(t => [t.id.replace(/^ad:/, ''), t.label]));

        const dosContratos = await Promise.all(alvos.map(a =>
            contractService.listFinancialEntries(a.contract)
                .then(rows => rows.map(r => ({
                    ...r,
                    __origem: (r.contract_addendum_id && rotuloDoAditivo.get(r.contract_addendum_id)) || (a.label as string),
                })))
                .catch(() => [])
        ));

        const todas = [...dosContratos.flat()].sort(porDataDoLancamento);
        setContractEntries(todas);
        return todas;
    }, [generateTargets, formData.id, formData.organization_id, organizationId]);

    // Colunas Tributos / Valor líquido: relidas a cada recarga das parcelas. A
    // leitura mais nova vence (resposta antiga que chega depois é descartada).
    useEffect(() => {
        const ids = contractEntries.map(e => e.id);
        const leitura = ++tributosLeituraRef.current;
        if (ids.length === 0) { setTributosPorParcela(new Map()); return; }
        void receivableService.resolveTributos(ids).then(mapa => {
            if (leitura !== tributosLeituraRef.current) return;
            setTributosPorParcela(new Map([...mapa].map(([id, t]) => [id, t.tributos])));
        });
    }, [contractEntries]);

    /**
     * Regera os tributos da negociação (Tributos a Pagar) depois de mudar valor,
     * desconto, vencimento ou a lista de parcelas — a mesma regeração do Salvar
     * (só os pendentes; pagos, conciliados e em DARF ficam). Sem isso a coluna
     * Tributos mostrava o imposto do valor antigo até alguém salvar.
     */
    const regerarTributos = async () => {
        const orgId = formData.organization_id || organizationId;
        if (!formData.id || !orgId || (formData.type !== 'SALE' && formData.type !== 'RENTAL')) return;
        try {
            await taxPayableService.generateForDeal(
                { id: formData.id, type: formData.type, property_id: formData.property_id ?? '' }, orgId);
        } catch (err) {
            console.error('[DealModal] Falha ao regerar tributos:', err);
            notifyError('Parcela gravada, mas os tributos não foram recalculados — salve a negociação para refazê-los.');
        }
    };

    /** Seleção com intervalo por Shift+clique — mesmo comportamento do plano. */
    const handleEntryRowCheck = (id: string, index: number, checked: boolean, shiftKey: boolean, visiveis: string[]) => {
        setSelectedEntryIds(prev => {
            const next = new Set(prev);
            if (shiftKey && lastEntryIndex !== null) {
                const [ini, fim] = lastEntryIndex < index ? [lastEntryIndex, index] : [index, lastEntryIndex];
                visiveis.slice(ini, fim + 1).forEach(v => next.add(v));
                return next;
            }
            if (checked) next.add(id); else next.delete(id);
            return next;
        });
        if (!shiftKey) setLastEntryIndex(index);
    };

    /**
     * Aplica o lote (vencimento, valor, desconto, tipo, forma de pagamento,
     * centro de custo, plano de contas, descrição) às parcelas selecionadas. Cada linha é gravada no banco (o
     * servidor recalcula o líquido pela mesma regra da célula) e a série é
     * relida no fim.
     */
    const applyBulkEntryEdit = async (patch: InstallmentLotePatch) => {
        const alvos = contractEntries.filter(e => selectedEntryIds.has(e.id) && e.status === 'PENDING');
        setShowEntryLoteModal(false);
        // Só o que o usuário escolheu mudar vai no patch. Mandar o desconto sempre
        // fazia o serviço entrar no ramo "mexeu no valor" e RECALCULAR o líquido —
        // trocar só a Forma de Pagamento apagava o desconto das parcelas.
        const mexeuNoDesconto = patch.discountType !== undefined;
        const mexeuNoValor = patch.amount !== undefined;
        const camposComuns = {
            ...(mexeuNoValor ? { amount: patch.amount } : {}),
            ...(mexeuNoDesconto ? {
                discount_type: patch.discountType ?? null,
                discount_amount: patch.discountType ? patch.discountAmount : null,
            } : {}),
            ...(patch.paymentType !== undefined ? { payment_type: patch.paymentType || null } : {}),
            ...(patch.installmentType !== undefined ? { installment_type: patch.installmentType || null } : {}),
            ...(patch.description !== undefined ? { description: patch.description } : {}),
            ...(patch.costCenterId !== undefined ? { cost_center_id: patch.costCenterId } : {}),
            ...(patch.planoContasId !== undefined ? { plano_de_contas_id: patch.planoContasId } : {}),
        };
        if (Object.keys(camposComuns).length === 0 && !patch.dueDate) return;

        // Vencimento é por linha: "deslocar" parte da data atual de CADA parcela.
        const escolha = patch.dueDate;
        const camposDe = (e: (typeof alvos)[number]) => ({
            ...camposComuns,
            ...(escolha ? { due_date: aplicarBulkDueDate(e.transaction_date.slice(0, 10), escolha) } : {}),
        });

        setLoading(true);
        try {
            // Em paralelo: cada parcela custa duas leituras e uma escrita, e em
            // série 14 parcelas viravam ~40 idas ao servidor esperando uma pela
            // outra — a demora que o usuário sentiu.
            await Promise.all(alvos.map(e => contractService.updateFinancialEntry(e.id, camposDe(e))));
            if (mexeuNoDesconto || mexeuNoValor || escolha) await regerarTributos();
            const rows = await recarregarParcelas();
            // A pergunta só faz sentido quando o VALOR cobrado mudou. Fora disso
            // ela aparecia depois de qualquer edição em lote — inclusive uma que
            // só trocou a forma de pagamento.
            if ((mexeuNoDesconto || mexeuNoValor) && rows.length > 0) {
                await perguntarCorrigirTotalContrato(
                    rows.reduce((s, r) => s + (Number(r.amount) || 0), 0));
            }
            setSelectedEntryIds(new Set());
            notifySuccess(`${alvos.length} parcela(s) atualizadas.`);
        } catch (err) {
            notifyError(err instanceof Error ? err.message : 'Erro ao editar as parcelas em lote.');
        } finally {
            setLoading(false);
        }
    };

    /** Exclui uma parcela lançada pelo contrato. Paga/conciliada é recusada pelo serviço. */
    const handleRemoveContractEntry = async (entryId: string) => {
        const ok = await confirm({
            title: 'Excluir esta parcela?',
            message: 'A cobrança sai de Contas a Receber. Parcela já paga ou conciliada não pode ser excluída.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await contractService.removeFinancialEntry(entryId);
            setContractEntries(prev => prev.filter(e => e.id !== entryId));
            await regerarTributos();
        } catch (e) {
            notifyError(e instanceof Error ? e.message : 'Erro ao excluir a parcela.');
        }
    };

    /** `targetId` pré-seleciona o alvo — usado pela barra da série do contrato,
     *  onde abrir em "Negociação" obrigaria o usuário a reescolher o que ele
     *  acabou de escolher no seletor de cima. */
    const handleOpenGenerateModal = (targetId?: string) => {
        setGenerateFirstDueDate(formData.payment_due_date || formData.date || new Date().toISOString().split('T')[0]);
        setFalhaAlvos(null);
        // Sem 'DEAL': a negociação não é alvo de geração. Se o chamador não
        // disse qual contrato, carregarAlvosDeGeracao escolhe o primeiro.
        setGenerateTarget(targetId || '');
        setGenerateResult(null);
        void carregarAlvosDeGeracao();
        setShowGenerateModal(true);
    };

    /**
     * Alvos possíveis da geração: um CONTRATO da cadeia de renovação ou o
     * período de um ADITIVO de prorrogação. A negociação NÃO é alvo — parcela
     * é do contrato (2026-08-02).
     */
    const carregarAlvosDeGeracao = async (base?: Contract): Promise<GenerateTarget[]> => {
        // `base` é o contrato recém-criado por handleGerarContratoEParcelas:
        // `linkedContract` só existiria no próximo render, e a ação não pode
        // esperar por isso.
        const raiz = base ?? linkedContract;
        setFalhaAlvos(null);
        if (!raiz) { setGenerateTargets([]); return []; }
        try {
            const cadeia = await contractRenewalService.getRenewalChain(raiz.id);
            const contratos = cadeia.length > 0 ? cadeia : [raiz];
            const listas = await Promise.all(contratos.map(c => contractService.listAddendums(c.id)));

            const alvos: GenerateTarget[] = contratos.map(c => ({
                id: c.id,
                kind: 'CONTRACT' as const,
                label: `Contrato ${c.number}`,
                periodo: `${c.start_date ?? ''} a ${c.end_date ?? ''}`,
                fromDate: c.start_date,
                toDate: c.end_date ?? '',
                amount: c.current_value ?? c.original_value ?? 0,
                contract: c,
            }));

            listas.flat()
                .filter(a => a.new_start_date && a.new_end_date && a.status !== 'Cancelado')
                .forEach(a => {
                    const dono = contratos.find(c => c.id === a.contract_id);
                    if (!dono) return;
                    alvos.push({
                        id: `ad:${a.id}`,
                        kind: 'ADDENDUM',
                        label: `Aditivo ${a.number} (${dono.number})`,
                        periodo: `${a.new_start_date} a ${a.new_end_date}`,
                        fromDate: a.new_start_date!,
                        toDate: a.new_end_date!,
                        amount: a.new_value ?? dono.current_value ?? 0,
                        contract: dono,
                    });
                });

            setGenerateTargets(alvos);
            // Pré-seleciona o primeiro contrato. O estado nasce em 'DEAL' por
            // herança do modelo antigo, e como a opção "Negociação" deixou de
            // existir no select, sem isto `alvoSelecionado` ficava indefinido e
            // o botão "Gerar no contrato" travava mesmo com contrato gerado.
            setGenerateTarget(prev => (alvos.some(a => a.id === prev) ? prev : (alvos[0]?.id ?? '')));
            return alvos;
        } catch (e) {
            console.error('[DealModal] Erro ao carregar alvos de geração:', e);
            setGenerateTargets([]);
            // Sem isto o modal culpava o usuário ("gere o contrato primeiro")
            // por uma falha de leitura — o contrato podia existir e a mensagem
            // mandava criar outro. O erro real só aparecia no console.
            setFalhaAlvos(e instanceof Error ? e.message : 'Erro ao ler o contrato desta negociação.');
            return [];
        }
    };

    /**
     * Valor e quantidade da geração no contrato — vêm dos campos da aba Forma de
     * Pagamento (Valor Mensal do Contrato e Número de Parcelas), que são o que o
     * usuário negociou. O valor do próprio contrato (current/original_value) fica
     * só como fallback de contrato antigo, cadastrado antes desses campos.
     * O Valor Total é sempre mensal × parcelas — não entra como terceiro input
     * porque divergir dele aqui seria contradição; a divergência só nasce depois,
     * ao aplicar desconto numa parcela (ver perguntarCorrigirTotalContrato).
     */
    const geracaoContrato = (target: GenerateTarget) => {
        const mensal = Number(formData.installment_value) || 0;
        const parcelas = Math.floor(Number(formData.installments) || 0);
        return {
            amount: mensal > 0 ? mensal : target.amount,
            maxCount: parcelas > 0 ? parcelas : undefined,
            usouCampos: mensal > 0,
        };
    };

    /**
     * Gera as parcelas de um CONTRATO ou de um ADITIVO — cadência (ciclo, dia de
     * vencimento) vem do contrato; a janela, do alvo escolhido; valor e
     * quantidade, dos campos da aba Financeiro.
     * Idempotente por data: repetir não duplica.
     */
    const handleGenerateForContract = async (target: GenerateTarget) => {
        // Contrato NÃO recorrente (venda) não tem série por período: ele cobra
        // pelo `payment_schedule`, que é o Plano de Pagamento da aba Financeiro.
        // Sem este desvio o clique caía no gerador recorrente e respondia
        // "Geração por período só se aplica a contrato recorrente" — um beco sem
        // saída que só apareceu quando a venda passou a ter contrato.
        if (!target.contract.is_recurring) {
            const parcelas = planoComoSchedule();
            if (parcelas.length === 0) {
                setGenerateResult({
                    ok: false,
                    msg: 'Contrato de venda cobra pelo Plano de Pagamento, e ele está vazio. '
                        + 'Monte o plano em Financeiro › Plano de pagamento (Adicionar pagamento) e gere de novo.',
                });
                return;
            }
            setLoading(true);
            try {
                const aviso = await avisoJurosSemCategoria(parcelas);
                const quantas = await aplicarPlanoNoContrato(target.contract);
                setGenerateResult(quantas > 0
                    ? {
                        ok: true,
                        msg: `${quantas} parcela(s) do Plano de Pagamento lançadas em Contas a Receber pelo contrato ${target.contract.number || ''}. `
                            + 'Elas aparecem nesta mesma tabela.' + aviso,
                    }
                    : {
                        ok: false,
                        msg: `O contrato ${target.contract.number || ''} recebeu o plano, mas nada apareceu em Contas a Receber. `
                            + 'Contrato comercial só propaga cobrança depois de emitido/assinado — veja a aba "Contrato e Assinatura".',
                    });
            } catch (err) {
                setGenerateResult({ ok: false, msg: err instanceof Error ? err.message : 'Erro ao lançar o plano no contrato.' });
            } finally {
                setLoading(false);
            }
            return;
        }

        const { amount, maxCount } = geracaoContrato(target);

        // Sem fim de vigência E sem Nº de Parcelas a série não tem onde parar:
        // o gerador devolveria zero vencimentos e um erro genérico de cadência.
        // Dizer qual dos dois campos falta evita a caça ao tesouro.
        if (!target.toDate && !maxCount) {
            setGenerateResult({
                ok: false,
                msg: 'O contrato não tem data de fim de vigência e o "Nº de parcelas" está vazio — sem um dos dois a série não tem onde terminar. '
                    + 'Preencha o "Número de Parcelas" na aba Financeiro, ou a data de fim na aba Contrato.',
            });
            return;
        }

        // Regerar refaz a série. Como isso apaga as parcelas ainda PREVISTAS
        // (perdendo descontos e ajustes manuais nelas), pergunta antes — §14.
        // Parcela paga/conciliada não é tocada e é dita na pergunta, senão o
        // usuário confirmaria achando que perde o histórico do que já recebeu.
        // Série única: a tabela traz as parcelas de TODOS os contratos, então a
        // contagem tem que ser filtrada pelo contrato em questão (o reference_id
        // sempre começa pelo id dele) — antes bastava comparar com o contrato
        // selecionado no seletor, que não existe mais.
        const desteContrato = contractEntries.filter(e => (e.reference_id || '').startsWith(target.id));
        if (desteContrato.length > 0) {
            const previstas = desteContrato.filter(e => e.status === 'PENDING').length;
            const pagas = desteContrato.length - previstas;
            const ok = await confirm({
                title: 'Refazer as parcelas deste contrato?',
                message: `As ${previstas} parcela(s) ainda previstas serão apagadas e recriadas com o valor e a quantidade atuais da aba Financeiro. `
                    + 'Descontos e ajustes manuais nelas serão perdidos. '
                    + (pagas > 0 ? `As ${pagas} já pagas/conciliadas são mantidas e puladas.` : ''),
                variant: 'warning',
                confirmLabel: 'Refazer parcelas',
                cancelLabel: 'Cancelar',
            });
            if (!ok) return;
        }

        setLoading(true);
        try {
            const r = await generateRecurringInstallmentsForPeriod(target.contract, {
                fromDate: target.fromDate,
                toDate: target.toDate,
                amount,
                maxCount,
                label: target.label,
                // A cobrança do aluguel é MENSAL. A Periodicidade da aba Contrato
                // fica ao lado do Índice de Reajuste e vale para o reajuste (IPCA
                // anual) — usá-la como cadência gerava uma parcela por ano.
                cycleOverride: maxCount ? 'Mensal' : undefined,
                replaceExisting: true,
                // "Data do 1º Pagamento" do modal ancora a série. Ela era lida
                // só pelo gerador da negociação, que foi removido — o campo
                // ficou na tela sem efeito até esta correção (02/08/2026).
                firstDueDate: generateFirstDueDate || undefined,
                // Centro de Custo/Plano de Contas do cabeçalho da negociação
                // (aba Financeiro) — propaga para cada parcela gerada.
                costCenterId: formData.cost_center_id,
                planoDeContasId: formData.plano_de_contas_id,
            });
            // O modal continua ABERTO com o resultado: as parcelas de contrato vão
            // para Contas a Receber (internal_transactions), NÃO para o plano de
            // pagamento desta negociação — fechar em silêncio dava a impressão de
            // que nada tinha sido gerado.
            // Período REAL da série gerada — com o Nº de Parcelas mandando, o
            // último vencimento pode passar do fim da vigência do contrato, e
            // repetir a janela pedida aqui mentiria sobre o que foi lançado.
            const ini = r.dueDates[0] ?? target.fromDate;
            const fim = r.dueDates[r.dueDates.length - 1] ?? target.toDate;
            // Escrever no valor do contrato sem avisar é o tipo de coisa que vira
            // surpresa depois — ver o plano 2026-08-11-valor-do-contrato-*.
            const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
            const avisoValor = r.contractValueUpdated
                ? ` Valor do contrato atualizado de ${fmtBRL(r.contractValueUpdated.from)} para ${fmtBRL(r.contractValueUpdated.to)} — é ele que serve de base para o reajuste.`
                : '';
            setGenerateResult(r.inserted > 0
                ? {
                    ok: true,
                    msg: `${r.inserted} parcela(s) geradas em Contas a Receber para ${target.label}, de ${fmtDateBR(ini)} a ${fmtDateBR(fim)}.`
                        + (r.removed > 0 ? ` ${r.removed} parcela(s) previstas foram refeitas.` : '')
                        + (r.skipped > 0 ? ` ${r.skipped} já paga(s)/conciliada(s) foram mantidas.` : '')
                        + ' Elas aparecem nesta mesma tabela, com Origem = ' + target.label + '.'
                        + avisoValor,
                }
                : { ok: false, msg: `Nenhuma parcela nova — as ${r.skipped} do período (${fmtDateBR(ini)} a ${fmtDateBR(fim)}) já estão pagas ou conciliadas e não são refeitas.` });
            // A tabela na tela ficou desatualizada depois do refazimento.
            await regerarTributos();
            await recarregarParcelas();
        } catch (e) {
            // Log detalhado: o erro do PostgREST traz code/details/hint que a
            // mensagem sozinha esconde — sem isso, "não gerou" fica indepurável.
            console.error('[DealModal] Falha ao gerar parcelas do contrato:', {
                alvo: target.label, contrato: target.contract.number,
                janela: [target.fromDate, target.toDate],
                valor: geracaoContrato(target).amount,
                parcelas: geracaoContrato(target).maxCount,
                ciclo: target.contract.billing_cycle, dia: target.contract.due_day,
                erro: e,
            });
            const det = (e as { message?: string; details?: string; hint?: string; code?: string });
            setGenerateResult({
                ok: false,
                msg: [det?.message, det?.details, det?.hint, det?.code && `(${det.code})`]
                    .filter(Boolean).join(' · ') || 'Erro ao gerar as parcelas do contrato.',
            });
        } finally {
            setLoading(false);
        }
    };

    /**
     * Por que "Gerar contrato e parcelas" não pode rodar. `null` = pode.
     * São pré-requisitos de DADO da negociação — nada a ver com status,
     * assinatura ou emissão do contrato, que não gateiam geração desde
     * 05/08/2026 (ver generateRecurringInstallmentsForPeriod).
     */
    const motivoSemContrato = !canGenerateContract
        ? 'Só negociação de Locação ou de Venda gera contrato.'
        : !formData.id
            ? 'Salve a negociação antes de gerar o contrato.'
            : !formData.client_id
                ? `Adicione ao menos um ${formData.type === 'RENTAL' ? 'locatário' : 'comprador'} na aba Dados antes de gerar.`
                // createFromDeal numera o contrato pela unidade — sem ela, lança
                // "Negociação sem unidade". Dizer antes, com o botão desabilitado.
                : dealUnits.length === 0 && !formData.property_id
                    ? 'Adicione a unidade na aba Dados da Unidade antes de gerar o contrato.'
                    : null;

    /**
     * Não ter contrato deixou de ser bloqueio (10/08/2026). A parcela continua
     * sendo do CONTRATO — série única, ver project_deal_installments_serie_unica
     * — mas o contrato passa a ser criado por esta mesma ação, em vez de o
     * usuário ter que ir na aba "Contrato e Assinatura" antes e voltar. O modal
     * dizia "Gere o contrato primeiro" e não oferecia como.
     */
    const handleGerarContratoEParcelas = async () => {
        if (motivoSemContrato) { setGenerateResult({ ok: false, msg: motivoSemContrato }); return; }
        setGenerateResult(null);
        const contrato = await handleGenerateContract();
        if (!contrato) {
            // O motivo foi para `contractError`, mas ler essa variável aqui daria
            // o valor do render anterior (closure) — apontar onde ele aparece é
            // mais honesto do que exibir um valor velho.
            setGenerateResult({ ok: false, msg: erroContratoRef.current || 'Não foi possível gerar o contrato desta negociação — o motivo está na aba "Contrato e Assinatura".' });
            return;
        }
        const alvos = await carregarAlvosDeGeracao(contrato);

        // VENDA: o contrato não é recorrente, então não há série a gerar por
        // período — as parcelas saem do plano de pagamento do próprio contrato,
        // lançadas por createContract. Chamar o gerador recorrente aqui daria
        // "só se aplica a contrato recorrente" logo depois de criar o contrato.
        //
        // Até 2026-09-21 este ramo só LIA as parcelas do contrato recém-criado —
        // e createContractFromDeal não copia o Plano de Pagamento da negociação
        // para o payment_schedule. Resultado: contrato criado e a mensagem
        // "plano vazio, preencha na aba Financeiro" com o plano preenchido lá.
        // Agora aplica o plano, como "Lançar no Financeiro" e como o mesmo botão
        // já fazia quando o contrato existia (handleGenerateForContract).
        if (!contrato.is_recurring) {
            const alvo = alvos.find(a => a.id === contrato.id)
                ?? { id: contrato.id, kind: 'CONTRACT' as const, label: contrato.number || '', periodo: '', fromDate: '', toDate: '', amount: 0, contract: contrato };
            await handleGenerateForContract(alvo);
            return;
        }

        const alvo = alvos.find(a => a.id === contrato.id) ?? alvos[0];
        if (!alvo) {
            setGenerateResult({ ok: false, msg: `Contrato ${contrato.number} criado, mas não foi possível lê-lo de volta para gerar as parcelas. Tente "Gerar parcelas" de novo.` });
            return;
        }
        await handleGenerateForContract(alvo);
    };

    /* A NEGOCIAÇÃO NÃO GERA PARCELA (2026-08-02, ordem do usuário).
       Parcela é do CONTRATO: gere o contrato e fature por ele. O handler que
       criava a série da negociação foi removido daqui — não o recrie. */


    /**
     * Handler do campo "Data do 1º Pagamento". Se já existem parcelas geradas
     * (custom_installments), muda-la sozinha deixaria a data e o cronograma
     * dessincronizados — pergunta antes de recalcular os vencimentos (mantendo
     * os valores). A gravação em Contas a Receber só acontece ao Salvar.
     */
    /**
     * Chamado no blur/Enter do campo de data, nunca a cada tecla — ver a nota no
     * próprio input. A data já está gravada; o que se decide aqui é só se as
     * parcelas já geradas acompanham a mudança.
     */
    const perguntarRecalculoDatas = async () => {
        const nova = formData.payment_due_date || '';
        const anterior = dueDateAoFocar.current;
        dueDateAoFocar.current = nova;
        if (!nova || nova === anterior) return;
        await handlePaymentDueDateChange(nova, anterior);
    };

    const handlePaymentDueDateChange = async (newDate: string, dataAnterior?: string) => {
        const hasGenerated = (formData.custom_installments?.length ?? 0) > 0;
        const mudou = newDate !== (dataAnterior ?? formData.payment_due_date);
        if (hasGenerated && newDate && mudou) {
            const ok = await confirm({
                title: 'Atualizar datas das parcelas?',
                message: (
                    <>
                        As parcelas já foram geradas. Deseja recalcular o vencimento de cada
                        uma a partir da nova Data do 1º Pagamento (os valores não mudam)?
                        <p className="mt-2 text-xs text-gray-500">
                            A mudança só é gravada em Contas a Receber ao clicar em "Salvar Alterações".
                        </p>
                    </>
                ),
                variant: 'warning',
                confirmLabel: 'Recalcular parcelas',
            });
            if (ok) {
                setFormData(prev => {
                    const recalced = (prev.custom_installments || []).map((inst, idx) => {
                        const d = new Date(newDate + 'T12:00:00Z');
                        d.setUTCMonth(d.getUTCMonth() + idx);
                        return { ...inst, dueDate: d.toISOString().split('T')[0] };
                    });
                    return { ...prev, payment_due_date: newDate, custom_installments: recalced };
                });
                return;
            }
        }
        setFormData(prev => ({ ...prev, payment_due_date: newDate }));
    };

    const handleExportPDF = () => {
        if (!selectedProperty) {
            notifyError('Selecione um imóvel antes de exportar.');
            return;
        }
        // Todas as unidades do contrato, na ordem da lista (principal primeiro).
        const unitProperties = dealUnits
            .map(u => properties.find(p => p.id === u.property_id))
            .filter(Boolean) as Property[];
        // Todos os compradores, com o mesmo peso — a proposta lista cada um.
        propertyExportService.generateProposalPDF(formData as PropertyDeal, selectedProperty, selectedClient, org, unitProperties, buyerClients);
    };

    /** Grava a negociação. `true` = gravou (o "Salvar e lançar" só segue assim). */
    const salvarNegociacao = async (): Promise<boolean> => {
        if (dealUnits.length === 0 || !formData.client_id) {
            setActiveTab(dealUnits.length === 0 ? 'unidade' : 'cliente');
            notifyError('Por favor, selecione ao menos um imóvel e o cliente para continuar.');
            return false;
        }

        if (formData.value === 0) {
            const ok = await confirm({
                title: 'Valor zerado',
                message: 'O valor da negociação está zerado. Deseja continuar assim mesmo?',
                variant: 'warning',
                confirmLabel: 'Continuar',
            });
            if (!ok) return false;
        }

        setLoading(true);
        console.log('[DealModal] Tentando salvar negociação:', formData);

        try {
            const payload = {
                ...formData,
                organization_id: formData.organization_id || organizationId || org?.id || (initialData as any)?.organization_id
            };

            if (!payload.organization_id) {
                console.error('[DealModal] ERRO: organization_id ausente no payload');
                notifyError('Erro: Organização não identificada. Por favor, recarregue a página.');
                setLoading(false);
                return false;
            }

            const savedDeal = await commercialService.saveDeal(payload);
            console.log('[DealModal] Negociação salva com sucesso:', savedDeal);
            // §25 — o que acabou de ser gravado vira a referência do dirty-check.
            formSalvoRef.current = formData;
            setSavedAt(Date.now());

            // Venda que chegou à etapa Contrato (ou já passou dela) sem contrato
            // gerado: o contrato nasce aqui, e com ele o número pela máscara de
            // Nomenclatura. Antes só nascia no botão "Gerar Contrato de Venda", e a
            // negociação ficava na etapa Contrato com o campo do número vazio
            // (0007 e 0008, medido em 14/11/2026). Só negociação já gravada: a
            // nova fecha o modal logo abaixo e não teria onde mostrar a falha.
            // Falta de comprador/unidade vira o aviso do campo (contractError).
            if (formData.id && formData.type === 'SALE' && !linkedContract
                && ['CONTRATO', 'ASSINATURA'].includes(formData.status || '')) {
                const contrato = await handleGenerateContract();
                if (!contrato && erroContratoRef.current) {
                    notifyError(`Negociação salva, mas o contrato não foi gerado: ${erroContratoRef.current}`);
                }
            }

            // Locação com contrato já gerado: a vigência de "Dados do contrato"
            // é gravada na negociação, mas quem a lê é o CONTRATO (aba
            // Renovações, fila de vencimentos). Sem isto, o fim preenchido
            // depois de gerar o contrato nunca chegava a ele — "Preencha o fim
            // da vigência" com o campo preenchido (CTL-006-012-0001, 23/11/2026).
            // Contrato renovado fica de fora — ver vigenciaParaOContrato.
            if (formData.type === 'RENTAL' && linkedContract) {
                try {
                    const cadeia = await contractRenewalService.getRenewalChain(linkedContract.id);
                    const atual = cadeia.find(c => c.id === linkedContract.id) ?? cadeia[0];
                    const aditivos = await contractService.listAddendums(linkedContract.id);
                    const renovado = cadeia.length > 1
                        || aditivos.some(a => a.new_start_date && a.status !== 'Cancelado');
                    const patch = atual ? {
                        ...(vigenciaParaOContrato(formData, atual, renovado) ?? {}),
                        // Periodicidade e índice do reajuste valem mesmo depois de renovado:
                        // são termos do contrato, não do período (reajuste em Locações › Reajustes).
                        ...(termosDeReajusteParaOContrato(formData, atual) ?? {}),
                    } : null;
                    if (patch && Object.keys(patch).length > 0) {
                        await contractService.updateContract(linkedContract.id, patch);
                        setLinkedContract(prev => (prev ? { ...prev, ...patch } : prev));
                    }
                } catch (err) {
                    notifyError(`Negociação salva, mas a vigência e o reajuste não foram levados ao contrato: ${err instanceof Error ? err.message : 'erro desconhecido'}`);
                }
            }

            // "Gerenciar Negociação" (registro já existente) permanece aberta —
            // o aviso some sozinho, igual ao padrão de notifySuccess/notifyError.
            // Só "Nova Negociação Comercial" (criação) continua fechando, com um
            // instante de espera para o usuário ver o aviso antes do modal sumir.
            // Não usar `isEditMode` (declarado mais abaixo no componente, depois
            // deste handler) — o dado que importa é o mesmo: já tinha id.
            const isEditModeSave = !!formData.id;
            setSavedNotice(true);
            if (isEditModeSave) {
                setTimeout(() => setSavedNotice(false), 3000);
            } else {
                await new Promise(resolve => setTimeout(resolve, 900));
            }

            if (onSave) onSave();
            if (!isEditModeSave) onClose();
            return true;
        } catch (err: any) {
            console.error('[DealModal] Erro ao salvar:', err);
            notifyError(`Erro ao salvar negociação: ${err.message || 'Erro de conexão/banco'}`);
            return false;
        } finally {
            setLoading(false);
        }
    };

    // Trava de envio duplo. `disabled={loading}` no botão não basta: o estado só
    // chega ao DOM no próximo render, e um segundo envio nesse intervalo grava
    // a negociação DUAS vezes — 23/09/2026, unidade 42 do Bella Vista: 0010 e
    // 0011 idênticas, inseridas com 13 ms de diferença. O ref (`enviandoRef`,
    // junto de `loading`) muda na hora.
    const handleSubmit = async (e?: React.FormEvent | React.MouseEvent) => {
        if (e) e.preventDefault();
        if (enviandoRef.current) return;
        enviandoRef.current = true;
        try {
            await salvarNegociacao();
        } finally {
            enviandoRef.current = false;
        }
    };

    /** "Lançar no Financeiro" — ação da aba Parcelas (cabeçalho e estado vazio). */
    const botaoLancar = () => (
        <button
            type="button"
            disabled={lancandoNoFinanceiro || !formData.id || !!motivoContratoNaoConferido}
            onClick={handleLancarNoFinanceiro}
            title={!formData.id ? 'Salve a negociação para lançar — a cobrança sai do contrato dela.' : motivoContratoNaoConferido ?? undefined}
            className={BOTAO_SECUNDARIO}
        >
            {lancandoNoFinanceiro
                ? <Loader2 className="w-[15px] h-[15px] animate-spin" />
                : <DollarSign className="w-[15px] h-[15px]" />}
            {lancandoNoFinanceiro
                ? 'Lançando…'
                : dirty && formData.id ? 'Salvar e lançar no Financeiro' : 'Lançar no Financeiro'}
        </button>
    );

    /** Voltar/Cancelar, seta do cabeçalho e fundo: perguntam antes de descartar (§25). */
    const handleRequestClose = async () => {
        if (dirty && !(await confirm(CONFIRMAR_SAIDA))) return;
        onClose();
    };

    // Trocar de módulo pelo menu, voltar do navegador ou fechar a aba também
    // perguntam (lib/guardaDeSaida). Só com o modal ABERTO: a instância não
    // desmonta ao fechar, e um dirty esquecido perguntaria em toda navegação.
    const idGuardaSaida = React.useId();
    useEffect(() => {
        registrarPendencia(idGuardaSaida, isOpen && dirty);
        return () => registrarPendencia(idGuardaSaida, false);
    }, [idGuardaSaida, isOpen, dirty]);

    /**
     * Enter num campo NÃO envia o formulário. Todos os campos moram dentro do
     * <form onSubmit=salvar>: um Enter no Nº de parcelas gravava a negociação
     * inteira (só a Data do 1º Pagamento se defendia). Só campos DESTE form —
     * eventos de portal (o Sheet do bloco) também sobem pela árvore do React.
     */
    const bloquearEnterQueEnvia = (e: React.KeyboardEvent<HTMLFormElement>) => {
        if (e.key !== 'Enter') return;
        const alvo = e.target;
        if (alvo instanceof HTMLInputElement && alvo.form === e.currentTarget) e.preventDefault();
    };

    if (!isOpen) return null;

    // "Modelos de documento" é TELA, não overlay: troca o conteúdo desta
    // negociação no mesmo lugar, com "voltar" para a sub-aba Documentos.
    // O invólucro repete a caixa que o próprio DealModal ocupa (a área de
    // conteúdo do Layout, sidebar e barra superior visíveis) porque este
    // componente é montado no fim do JSX do RentalsModule — sem ele, a tela
    // apareceria embaixo da lista. `overflow-y-auto` no próprio invólucro: quem
    // rola é ele, não o <main>, senão dá para rolar além do fim da tela e ver a
    // lista de novo (ver project_overlay_absolute_em_main_rolavel).
    if (docxManagerOpen) {
        return (
            <div className="absolute inset-0 z-[110] bg-gray-50 overflow-y-auto">
                <div className="p-4 md:p-6">
                    <DocxTemplateManager
                        organizationId={linkedContract?.organization_id || formData.organization_id || organizationId || ''}
                        onClose={() => setDocxManagerOpen(false)}
                    />
                </div>
            </div>
        );
    }

    // "Gerenciar Negociação" (registro já existente) vira tela cheia — mesmo padrão
    // de conversão do ProjectModal (modo edit): sem backdrop/dim, seta "voltar" no
    // lugar do X. "Nova Negociação Comercial" (criação simples) continua modal.
    const isEditMode = !!formData.id;

    // Antes um único hasMissingRequired cobria os dois campos na mesma aba;
    // divididos agora que cada um vive na sua própria aba, aponta exatamente
    // onde falta o dado (badge por aba, não mais genérico).
    const hasMissingClient = !formData.client_id;
    const hasMissingProperty = dealUnits.length === 0;
    const hasBroker = !!formData.broker_id;
    const hasContratoContent = formData.id && (
        ['WAITING_PAYMENT', 'CONTRATO', 'ASSINATURA'].includes(formData.status || '') ||
        formData.contract_number
    );

    const tabs: { id: TabId; label: string; icon: React.ReactNode; badge?: boolean }[] = [
        {
            id: 'cliente',
            label: 'Dados do Cliente',
            icon: <User className="w-4 h-4" />,
            badge: hasMissingClient
        },
        {
            id: 'unidade',
            label: 'Dados da Unidade',
            icon: <Building className="w-4 h-4" />,
            badge: hasMissingProperty
        },
        {
            id: 'pagamento',
            // Renomeada de "Forma de Pagamento": além das condições de pagamento
            // a aba passou a carregar as dimensões contábeis e a análise de
            // crédito — o rótulo antigo já não descrevia o conteúdo.
            label: 'Financeiro',
            icon: <DollarSign className="w-4 h-4" />,
        },
        {
            // O plano de pagamento saiu de "Financeiro" para cá: lá são
            // as CONDIÇÕES do acordo, aqui é a lista de cobranças — tarefa
            // diferente, e que precisa da largura toda da tela.
            id: 'parcelas',
            label: 'Parcelas',
            icon: <Layers className="w-4 h-4" />,
            // Ponto = há plano e NADA em Contas a Receber ainda. Antes acendia só
            // por haver plano, ao lado de um vazio "Nenhuma parcela no plano".
            badge: linhasDoPlano.length > 0 && contractEntries.length === 0 && !loadingEntries,
        },
        {
            id: 'partes',
            label: 'Partes e Comissões',
            icon: <UserCheck className="w-4 h-4" />,
            badge: hasBroker
        },
        {
            id: 'contrato',
            label: 'Contrato',
            icon: <PenLine className="w-4 h-4" />,
            badge: !!hasContratoContent
        },
        // Documentos da negociação + assinatura interna (proposta, reserva, ficha,
        // vistoria, distrato). Só com a negociação gravada — a pasta é dela.
        ...(isEditMode ? [{
            id: 'documentos' as TabId,
            label: 'Documentos',
            icon: <FileSignature className="w-4 h-4" />,
        }] : []),
        // Só locação: garantia locatícia é regida pela Lei do Inquilinato e não
        // existe em venda de ativo nem em prestação de serviço.
        ...(formData.type === 'RENTAL' ? [{
            id: 'garantias' as TabId,
            label: 'Garantias Locatícias',
            icon: <ShieldCheck className="w-4 h-4" />,
            badge: !linkedContract,
        }] : []),
    ];

    // `absolute` (não `fixed`): Layout.tsx tem <main className="relative"> abaixo da
    // barra superior sticky (irmã do main, não ancestral) — absolute preenche só a
    // área de conteúdo, deixando a barra visível. `fixed` ignora esse container e
    // cobre a janela inteira, escondendo a navegação do app.
    // Em tela cheia o fundo é o mesmo `bg-gray-50` do shell do app (Layout.tsx),
    // para os cards brancos terem o contraste de Gestão de Unidades. Em modal, o
    // card continua branco sobre o backdrop escuro.
    // Em edição os botões moram no cabeçalho da tela (à direita do título); em
    // criação (modal), no rodapé. O JSX é o mesmo nos dois lugares — só o
    // contêiner muda, então "Gerar proposta / Voltar / Salvar" não divergem.
    const botoesDeAcao = (
        <>
            {formData.id && (
                <button
                    type="button"
                    onClick={handleExportPDF}
                    className="flex items-center gap-1.5 h-9 px-3.5 bg-white text-gray-600 rounded-[6px] border border-gray-200 shadow-sm font-medium text-[13px] hover:text-blue-600 hover:border-blue-200 transition-all active:scale-95"
                >
                    <FileText className="w-[15px] h-[15px]" />
                    Gerar proposta
                </button>
            )}
            {/* §25 — "Voltar" em edição: o que já foi salvo fica salvo, só
                se sai da tela. Criação mantém "Cancelar". */}
            <button
                type="button"
                onClick={() => { void handleRequestClose(); }}
                className="h-9 px-3.5 bg-white text-gray-500 rounded-[6px] border border-gray-200 shadow-sm font-medium text-[13px] hover:text-gray-900 transition-all active:scale-95"
            >
                {isEditMode ? 'Voltar' : 'Cancelar'}
            </button>
            <button
                type="submit"
                form="deal-modal-form"
                disabled={loading}
                className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50"
            >
                {loading ? (
                    <div className="w-[15px] h-[15px] border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                    <Check className="w-[15px] h-[15px]" />
                )}
                Salvar alterações
            </button>
        </>
    );

    return (
        <div className={isEditMode ? 'absolute inset-0 z-[110] bg-gray-50 flex flex-col' : 'absolute inset-0 z-[110] flex items-center justify-center p-8'}>
            {!isEditMode && (
                <div className="absolute inset-0 bg-[#0B1727]/80 backdrop-blur-xl animate-in fade-in duration-300" onClick={() => { void handleRequestClose(); }} />
            )}

            <div className={isEditMode
                ? 'relative w-full h-full overflow-hidden flex flex-col animate-in fade-in duration-300'
                : 'relative bg-white w-full h-full overflow-hidden rounded-[10px] shadow-2xl border border-white/20 animate-in zoom-in-95 duration-300 flex flex-col'
            }>

                {/* Cabeçalho — §20: h1 solto + subtítulo mt-1.5, sem card/banda colorida.
                    Sem blocos de métrica: tela de edição não exibe KPI (ver abaixo). */}
                <div className="px-8 pt-6 pb-3 shrink-0">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                        <div className="min-w-0">
                            <h1 className="text-3xl font-black text-gray-900 tracking-tight">
                                {formData.id ? 'Gerenciar Negociação' : 'Nova Negociação Comercial'}
                            </h1>
                            <p className="text-gray-400 text-sm mt-1.5 font-medium truncate max-w-xl">
                                {selectedProperty
                                    ? `${selectedProperty.name}${dealUnits.length > 1 ? ` +${dealUnits.length - 1}` : ''} • ${selectedProperty.address}`
                                    : 'Registro de ativo imobiliário'}
                            </p>
                        </div>
                        {isEditMode ? (
                            // Gerar proposta / Voltar / Salvar alterações na linha do título,
                            // à direita (§25). O "Voltar" de texto substitui a seta solta.
                            <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                                <SaveStatus dirty={dirty} savedAt={savedAt} className="mr-2" />
                                {botoesDeAcao}
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() => { void handleRequestClose(); }}
                                title="Fechar"
                                aria-label="Fechar"
                                className="h-9 w-9 shrink-0 flex items-center justify-center bg-white text-gray-400 rounded-[6px] border border-gray-200 shadow-sm hover:text-blue-600 hover:border-blue-200 transition-all active:scale-95"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Toolbar de abas — §19.1: trilho bg-gray-50 em card branco, aba ativa
                    bg-white text-blue-600 shadow-sm; flex-wrap, nunca overflow-x-auto. */}
                <div className="px-8 shrink-0">
                    <div className="flex items-center bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                        {/* Padrão de abas do WAI-ARIA (`ui/abasPeloTeclado`): o leitor de tela
                            anuncia "aba, 3 de 8, selecionada"; Tab entra só na aba ativa e as
                            setas (Home/End) andam entre elas. Trilho próprio, não `TabsBar`:
                            cada aba carrega o ponto com o motivo (title + leitor de tela). */}
                        <div
                            role="tablist"
                            aria-label="Seções da negociação"
                            onKeyDown={moverEntreAbas}
                            className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full"
                        >
                            {tabs.map((tab) => {
                                const isActive = activeTab === tab.id;
                                // Ponto de atenção por aba: vermelho = obrigatório faltando,
                                // âmbar/azul = informativo. Mantém o sinal sem virar pílula (§8).
                                // Cada ponto diz o motivo em texto (title + leitor de tela) —
                                // a cor sozinha não dizia nada a quem não decorou a legenda.
                                const [dot, motivo] = tab.id === 'cliente' && hasMissingClient ? ['bg-red-400', 'Falta o cliente']
                                    : tab.id === 'unidade' && hasMissingProperty ? ['bg-red-400', 'Falta a unidade']
                                    : tab.id === 'partes' && hasBroker ? ['bg-amber-400', 'Com corretor vinculado']
                                    : tab.id === 'contrato' && hasContratoContent ? ['bg-blue-400', 'Contrato em andamento']
                                    // Sem contrato gerado não há a que prender a garantia — vermelho.
                                    : tab.id === 'garantias' && !linkedContract ? ['bg-red-400', 'Gere o contrato antes']
                                    : tab.id === 'parcelas' && tab.badge ? ['bg-amber-400', 'Plano ainda não lançado em Contas a Receber']
                                    : [null, null];
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        tabIndex={isActive ? 0 : -1}
                                        onClick={() => setActiveTab(tab.id)}
                                        title={motivo ?? undefined}
                                        className={`relative flex items-center gap-1.5 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                            isActive
                                                ? 'bg-white text-blue-600 shadow-sm'
                                                : 'text-gray-700 hover:text-gray-900'
                                        }`}
                                    >
                                        {tab.icon}
                                        {tab.label}
                                        {dot && <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />}
                                        {motivo && <span className="sr-only">({motivo})</span>}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Sem KPIs no cabeçalho: esta é uma tela de EDIÇÃO, não um painel.
                    Tipo/Situação/Valor/Comissão são campos editáveis logo abaixo —
                    repeti-los como cartão só empurrava o formulário para baixo. */}

                {/* Form content */}
                <form
                    id="deal-modal-form"
                    onSubmit={handleSubmit}
                    onKeyDown={bloquearEnterQueEnvia}
                    /* pt-3: as abas acima já carregam mb-3 — somados dão os 24px
                       do último bloco de cromo até o conteúdo (§20.1). */
                    className="flex-1 overflow-y-auto px-8 pb-8 pt-3"
                >
                    {/* ══════════════════════════════════════════
                        ABA 1 — DADOS DO CLIENTE
                    ══════════════════════════════════════════ */}
                    {activeTab === 'cliente' && (
                        // Largura toda da tela (pedido do usuário, 11/10/2026): antes
                        // `max-w-2xl` deixava metade da tela vazia. Duas colunas em vez
                        // de campos esticados (§30): quem preenche à esquerda, a ficha
                        // de conferência à direita; documentos em grade embaixo.
                        <div className="space-y-8">
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-8 gap-y-8 items-start">
                        <div className="space-y-8 min-w-0">
                            {/* Código da negociação — campo rotulado, e não um ícone solto no
                                cabeçalho: escondido lá, ninguém achava (relato do usuário,
                                2026-08-31). Mesmo padrão de "Número do Contrato/Pedido/Cotação".
                                Somente leitura: quem define o formato é a máscara em
                                Configurações do Sistema › Nomenclatura. */}
                            {canGenerateContract && formData.id && (
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500">
                                        {formData.type === 'RENTAL' ? 'Código da Negociação de Locação' : 'Código da Negociação de Venda'}
                                    </label>
                                    <div className="relative">
                                        <input
                                            type="text"
                                            readOnly
                                            value={formData.code || ''}
                                            placeholder="Gerado ao salvar"
                                            className="w-full h-9 pl-3 pr-12 bg-white border border-gray-300 rounded-[6px] text-sm font-mono text-gray-500 outline-none enabled:hover:border-gray-400 read-only:bg-gray-50"
                                        />
                                        <div className="absolute right-2 top-1/2 -translate-y-1/2">
                                            <ActionIconButton
                                                kind="settings"
                                                icon={isRegeneratingDealCode ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                                title={dealCodeLockReason ?? 'Regerar código pela máscara atual'}
                                                disabled={!!dealCodeLockReason || isRegeneratingDealCode}
                                                onClick={handleRegenerateDealCode}
                                            />
                                        </div>
                                    </div>
                                    {dealCodeLockReason && (
                                        <p className="text-xs text-gray-400">{dealCodeLockReason}</p>
                                    )}
                                </div>
                            )}

                            {/* Cliente — venda e locação: lista de compradores/locatários
                                (casal, sócios, pai + filho sob um contrato), no mesmo desenho
                                da lista de unidades, sem hierarquia entre eles. */}
                            {isMultiBuyer ? (
                                <div className="space-y-4">
                                    <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                        <User className="w-4 h-4 text-blue-600" />
                                        <h3 className="text-sm font-semibold text-gray-900">{partyLabel.plural}</h3>
                                        <span className="text-xs font-semibold text-red-500">Obrigatório</span>
                                    </div>

                                    <p className="text-xs text-gray-500 px-1">
                                        Uma mesma negociação pode ter {partyLabel.umMais}, todos com o mesmo peso:
                                        cada um consta no contrato, na proposta, no checklist de documentos e assina.
                                    </p>

                                    <div className="space-y-2">
                                        {dealBuyers.length === 0 && (
                                            <div className="p-6 bg-white rounded-[10px] border border-dashed border-gray-200 text-center text-sm text-gray-400">
                                                Nenhum {partyLabel.singular} adicionado. Selecione abaixo.
                                            </div>
                                        )}
                                        {dealBuyers.map(b => {
                                            const client = clients.find(c => c.id === b.client_id);
                                            const isExpanded = (expandedBuyerId || formData.client_id) === b.client_id;
                                            return (
                                                <div
                                                    key={b.client_id}
                                                    className={`flex items-center gap-3 p-3 rounded-[10px] border transition-all ${isExpanded ? 'bg-white border-blue-200 shadow-sm' : 'bg-white border-gray-100'}`}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => setExpandedBuyerId(b.client_id)}
                                                        className="flex-1 text-left min-w-0"
                                                    >
                                                        <p className="text-sm text-gray-900 truncate">{client?.name || 'Cliente removido do cadastro'}</p>
                                                        <p className="text-xs text-gray-400 truncate">
                                                            {[client?.document, client?.email].filter(Boolean).join(' · ') || '—'}
                                                        </p>
                                                    </button>

                                                    <ActionIconButton
                                                        kind="delete"
                                                        title={`Remover ${partyLabel.singular} da negociação`}
                                                        onClick={() => removeBuyer(b.client_id)}
                                                    />
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Sempre vazio: escolher ADICIONA à lista acima, não seleciona. */}
                                    <ClientSelect
                                        clients={clientsAvailableToAdd}
                                        value=""
                                        onChange={(v) => { if (v) addBuyer(v); }}
                                        disabled={clientsAvailableToAdd.length === 0}
                                        icon={null}
                                        title={`Adicionar ${partyLabel.singular}`}
                                        placeholder={clientsAvailableToAdd.length === 0
                                            ? 'Todos os clientes cadastrados já estão nesta negociação'
                                            : `+ Adicionar ${partyLabel.singular}...`}
                                        triggerClassName="w-full h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                        <User className="w-4 h-4 text-blue-600" />
                                        <h3 className="text-sm font-semibold text-gray-900">Cliente</h3>
                                        <span className="text-xs font-semibold text-red-500">Obrigatório</span>
                                    </div>
                                    <ClientSelect
                                        clients={clients}
                                        value={formData.client_id || ''}
                                        onChange={setSingleClient}
                                        allowClear={false}
                                        icon={null}
                                        title="Selecionar Cliente"
                                        placeholder="Selecione o Cliente..."
                                        triggerClassName="w-full h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                            )}

                            {/* Origem / Canal — alimenta "Fontes de Locação" (e Vendas) */}
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-slate-500">Origem / Canal</label>
                                <select
                                    value={formData.origin_channel || ''}
                                    onChange={(e) => setFormData({ ...formData, origin_channel: e.target.value })}
                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                >
                                    <option value="">Não informado</option>
                                    <option value="Direto">Direto</option>
                                    <option value="Indicação">Indicação</option>
                                    <option value="Portal Imobiliário">Portal Imobiliário</option>
                                    <option value="Imobiliária / Corretor">Imobiliária / Corretor</option>
                                    <option value="Redes Sociais">Redes Sociais</option>
                                    <option value="Site">Site</option>
                                    <option value="Outros">Outros</option>
                                </select>
                            </div>

                            {/* Competência do aluguel — só locação. Define o mês de auferimento
                                em relação ao vencimento, usado na apuração por competência. */}
                            {formData.type === 'RENTAL' && (
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500">Competência do aluguel</label>
                                    <select
                                        value={String(formData.rental_competencia_offset_months ?? 0)}
                                        onChange={(e) => setFormData({ ...formData, rental_competencia_offset_months: parseInt(e.target.value, 10) })}
                                        className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                    >
                                        <option value="0">Mesmo mês do vencimento</option>
                                        <option value="1">Vence 1 mês após a competência (postecipado)</option>
                                        <option value="2">Vence 2 meses após a competência</option>
                                        <option value="-1">Vence no mês anterior (antecipado)</option>
                                    </select>
                                    <p className="text-xs font-normal text-gray-400 px-1">
                                        Mês em que o aluguel é auferido, em relação ao vencimento. Usado no regime de competência para datar os tributos.
                                    </p>
                                </div>
                            )}

                        </div>

                        {/* Coluna da direita: só leitura, para conferir antes de emitir. */}
                        <div className="min-w-0">
                            {/* Dados cadastrados do cliente (Minha Organização → Meus Clientes) —
                                somente leitura, para conferência antes de emitir o contrato. Não
                                edita o cadastro aqui (evita duas fontes de verdade); qualquer
                                correção é feita em Meus Clientes. Em venda mostra o comprador
                                clicado na lista acima (o primeiro, por padrão). */}
                            {conferenceClient && (
                                <div className="p-6 bg-white rounded-[10px] border border-gray-100 space-y-4 animate-in slide-in-from-left-4 duration-300 shadow-sm">
                                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                                        <div className="flex items-center gap-2">
                                            <UserCheck className="w-4 h-4 text-blue-600" />
                                            <h4 className="text-sm font-semibold text-gray-900">
                                                Dados Cadastrados — Conferência
                                                {isMultiBuyer && dealBuyers.length > 1 && (
                                                    <span className="font-normal text-gray-500"> · {conferenceClient.name}</span>
                                                )}
                                            </h4>
                                        </div>
                                        {conferenceClient.category && (
                                            <span className="text-sm font-normal text-blue-600">
                                                {conferenceClient.category}
                                            </span>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                        <div>
                                            <p className="text-xs font-semibold text-slate-500 mb-1.5">Tipo de Pessoa</p>
                                            <p className="text-sm font-bold text-gray-800">{conferenceClient.type === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'}</p>
                                        </div>
                                        <div>
                                            <p className="text-xs font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
                                                <FileText className="w-3 h-3" /> CPF / CNPJ
                                            </p>
                                            <p className="text-sm font-bold text-gray-800">{conferenceClient.document || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-xs font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
                                                <Mail className="w-3 h-3" /> E-mail
                                            </p>
                                            <p className="text-sm font-bold text-gray-800 truncate">{conferenceClient.email || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-xs font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
                                                <Phone className="w-3 h-3" /> Telefone
                                            </p>
                                            <p className="text-sm font-bold text-gray-800">{conferenceClient.phone || '—'}</p>
                                        </div>
                                    </div>

                                    <div>
                                        <p className="text-xs font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
                                            <MapPin className="w-3 h-3" /> Endereço
                                        </p>
                                        <p className="text-sm font-bold text-gray-800">{clientAddressLine1 || '—'}</p>
                                        {clientAddressLine2 && (
                                            <p className="text-xs font-medium text-gray-500 mt-0.5">{clientAddressLine2}</p>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                        </div>

                            {/* Checklist de documentos — UM bloco por comprador, cada um
                                conforme Pessoa Física / Jurídica do seu cadastro. Persistido em
                                commercial_deals.doc_checklist: com mais de um comprador a chave
                                é `<client_id>::<doc>`; com um só, a chave legada `<doc>` continua
                                sendo lida e gravada (negociações antigas não perdem o que já foi
                                marcado). */}
                            {pessoasDoChecklist.map(pessoa => (
                                <ChecklistDocumentosDaPessoa
                                    key={pessoa.id}
                                    pessoa={pessoa}
                                    soUm={dealBuyers.length <= 1}
                                    ehClientePrincipal={pessoa.id === formData.client_id}
                                    checked={formData.doc_checklist || {}}
                                    onToggle={(chave, valor) => setFormData(prev => ({
                                        ...prev,
                                        doc_checklist: { ...(prev.doc_checklist || {}), [chave]: valor },
                                    }))}
                                    documentos={docsDasPessoas.filter(d => d.client_id === pessoa.id)}
                                    carregando={docsCarregando}
                                    onDocumentosChange={upd => setDocsDasPessoas(prev => {
                                        const deles = prev.filter(d => d.client_id === pessoa.id);
                                        const outros = prev.filter(d => d.client_id !== pessoa.id);
                                        return [...upd(deles), ...outros];
                                    })}
                                    onNotificar={(msg, tipo) => (tipo === 'error' ? notifyError(msg) : notifySuccess(msg))}
                                />
                            ))}
                        </div>
                    )}

                    {/* ══════════════════════════════════════════
                        ABA 2 — DADOS DA UNIDADE
                    ══════════════════════════════════════════ */}
                    {activeTab === 'unidade' && (
                        // Largura toda (11/10/2026): a lista de unidades à esquerda e a
                        // ficha da unidade selecionada à direita, em vez de empilhadas
                        // numa coluna de 672px com metade da tela vazia.
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-8 gap-y-8 items-start">
                            <div className="space-y-4 min-w-0">
                                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <Building className="w-4 h-4 text-blue-600" />
                                    <h3 className="text-sm font-semibold text-gray-900">Imóveis da Negociação</h3>
                                    <span className="text-xs font-semibold text-red-500">Obrigatório</span>
                                </div>

                                <p className="text-xs text-gray-500 px-1">
                                    Um mesmo contrato pode reunir várias unidades (apartamento, vaga, box).
                                    O valor de cada uma é editado na aba <strong className="font-semibold">Financeiro</strong>,
                                    onde a soma delas forma o valor do contrato.
                                </p>

                                {/* Lista das unidades do contrato */}
                                <div className="space-y-2">
                                    {dealUnits.length === 0 && (
                                        <div className="p-6 bg-white rounded-[10px] border border-dashed border-gray-200 text-center text-sm text-gray-400">
                                            Nenhuma unidade adicionada. Selecione abaixo.
                                        </div>
                                    )}
                                    {dealUnits.map(u => {
                                        const prop = properties.find(p => p.id === u.property_id);
                                        const isExpanded = (expandedUnitId || formData.property_id) === u.property_id;
                                        return (
                                            <div
                                                key={u.property_id}
                                                className={`flex items-center gap-3 p-3 rounded-[10px] border transition-all ${isExpanded ? 'bg-white border-blue-200 shadow-sm' : 'bg-white border-gray-100'}`}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => setExpandedUnitId(u.property_id)}
                                                    className="flex-1 text-left min-w-0"
                                                >
                                                    <p className="text-sm text-gray-900 truncate">{prop?.name || 'Unidade removida do inventário'}</p>
                                                    <p className="text-xs text-gray-400 truncate">{prop?.address || '—'}</p>
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => setPrimaryUnit(u.property_id)}
                                                    title={u.is_primary ? 'Unidade principal do contrato' : 'Definir como unidade principal'}
                                                    className={`px-2 py-1 rounded-[6px] border text-xs transition-colors shrink-0 ${u.is_primary ? 'border-blue-200 bg-blue-50 text-blue-600' : 'border-gray-200 text-gray-400 hover:text-blue-600'}`}
                                                >
                                                    {u.is_primary ? 'Principal' : 'Tornar principal'}
                                                </button>

                                                {/* O valor de cada unidade mudou para a aba Financeiro
                                                    (bloco "Composição do valor"): esta aba descreve o
                                                    imóvel, não o dinheiro. */}
                                                <ActionIconButton
                                                    kind="delete"
                                                    title="Remover unidade do contrato"
                                                    onClick={() => removeUnit(u.property_id)}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Adicionar unidade */}
                                <select
                                    value=""
                                    onChange={(e) => addUnit(e.target.value)}
                                    disabled={availableToAdd.length === 0}
                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed enabled:hover:border-gray-400 disabled:bg-gray-50"
                                >
                                    <option value="">
                                        {availableToAdd.length === 0
                                            ? 'Todas as unidades do inventário já estão neste contrato'
                                            : '+ Adicionar unidade ao contrato...'}
                                    </option>
                                    {availableToAdd.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                </select>

                                {/* O total do contrato mudou para a aba Financeiro, junto com os
                                    valores por unidade que o compõem. */}

                                {mixedProjects && (
                                    <div className="flex items-start gap-2 px-4 py-3 bg-amber-50 rounded-[10px] border border-amber-100 text-xs text-amber-700">
                                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                        <span>
                                            As unidades deste contrato pertencem a obras diferentes. O contrato será
                                            vinculado à obra da unidade principal.
                                        </span>
                                    </div>
                                )}

                            </div>

                            {/* Coluna da direita: a unidade clicada na lista. */}
                            <div className="space-y-4 min-w-0">
                                {expandedProperty && (
                                    <div className="p-6 bg-white rounded-[10px] border border-gray-100 flex items-center gap-6 animate-in slide-in-from-left-4 duration-300 shadow-sm">
                                        <div className="w-20 h-20 rounded-[6px] border-2 border-white shadow-lg overflow-hidden bg-white shrink-0">
                                            {expandedProperty.images?.[0] ?
                                                <img src={expandedProperty.images[0]} className="w-full h-full object-cover" alt="Preview" /> :
                                                <div className="w-full h-full flex items-center justify-center text-gray-200"><Building className="w-10 h-10" /></div>
                                            }
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex items-center justify-between mb-2">
                                                <p className="text-base font-bold text-gray-900">{expandedProperty.name}</p>
                                                <span className="text-sm font-normal text-blue-600">Ativo Disponível</span>
                                            </div>
                                            <p className="text-sm font-normal text-gray-500 leading-relaxed">{expandedProperty.address}</p>
                                            <div className="flex items-center gap-4 mt-4">
                                                {/* `area` costuma vir vazio quando a unidade só tem
                                                    `private_area` — antes o preço ao lado disfarçava, e a
                                                    linha ficava com um "m²" solto depois que ele saiu. */}
                                                {(expandedProperty.private_area || expandedProperty.area) && (
                                                    <div className="flex items-center gap-1.5 text-gray-400">
                                                        <Maximize2 className="w-3.5 h-3.5" />
                                                        <span className="text-sm font-normal">
                                                            {expandedProperty.private_area || expandedProperty.area} m²
                                                        </span>
                                                    </div>
                                                )}
                                                {/* O preço de tabela do imóvel saiu daqui: valor é assunto
                                                    da aba Financeiro, e este card descreve o ativo. */}
                                                {formData.linked_project_id && (() => {
                                                    const proj = projects.find(p => p.id === formData.linked_project_id);
                                                    return proj ? (
                                                        <>
                                                            <div className="h-3 w-px bg-gray-200" />
                                                            <div className="flex items-center gap-1.5 text-gray-400">
                                                                <Layers className="w-3.5 h-3.5" />
                                                                <span className="text-sm font-normal truncate max-w-[140px]">{proj.name}</span>
                                                            </div>
                                                        </>
                                                    ) : null;
                                                })()}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {expandedProperty && (() => {
                                    const posLabel: Record<string, string> = { FRONT: 'Frente', LATERAL: 'Lateral', BACK: 'Fundos' };
                                    const sunLabel: Record<string, string> = { NORTH: 'Norte', SOUTH: 'Sul', EAST: 'Leste', WEST: 'Oeste' };
                                    const specs = [
                                        { label: 'Pavimento', icon: <Layers className="w-3.5 h-3.5" />, value: expandedProperty.floor ?? '—' },
                                        { label: 'Área Privativa', icon: <Maximize2 className="w-3.5 h-3.5" />, value: expandedProperty.private_area ? `${expandedProperty.private_area} m²` : '—' },
                                        { label: 'Dormitórios', icon: <BedDouble className="w-3.5 h-3.5" />, value: expandedProperty.specs?.bedrooms ?? '—' },
                                        { label: 'Banheiros', icon: <Bath className="w-3.5 h-3.5" />, value: expandedProperty.specs?.bathrooms ?? '—' },
                                        { label: 'Suítes', icon: <DoorClosed className="w-3.5 h-3.5" />, value: expandedProperty.specs?.suites ?? '—' },
                                        { label: 'Vagas', icon: <Car className="w-3.5 h-3.5" />, value: expandedProperty.specs?.parkingSpaces ?? '—' },
                                        { label: 'Posição', icon: <Building className="w-3.5 h-3.5" />, value: expandedProperty.position_type ? (posLabel[expandedProperty.position_type] || expandedProperty.position_type) : '—' },
                                        { label: 'Orientação', icon: <Compass className="w-3.5 h-3.5" />, value: expandedProperty.sun_orientation ? (sunLabel[expandedProperty.sun_orientation] || expandedProperty.sun_orientation) : '—' },
                                    ];
                                    return (
                                        <div className="grid grid-cols-4 gap-3 animate-in slide-in-from-left-4 duration-300">
                                            {specs.map((s) => (
                                                <div key={s.label} className="p-3 bg-white rounded-[10px] border border-gray-100 flex flex-col gap-1">
                                                    <div className="flex items-center gap-1.5 text-gray-400">
                                                        {s.icon}
                                                        <label className="text-xs font-semibold text-slate-500">{s.label}</label>
                                                    </div>
                                                    <span className="text-sm font-medium text-gray-700 truncate">{s.value}</span>
                                                </div>
                                            ))}
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>
                    )}

                    {/* ══════════════════════════════════════════
                        ABA 3 — FORMA DE PAGAMENTO
                    ══════════════════════════════════════════ */}
                    {activeTab === 'pagamento' && (() => {
                        /* Sub-abas (30/11/2026 — docs/planos/2026-11-30-negociacao-financeiro-subabas.md):
                           Condições · Plano de pagamento · Análise de crédito. Antes era uma página só,
                           com campos de assuntos diferentes lado a lado e tributos + crédito embaixo da
                           tabela do plano (§6.14). Os painéis ficam montados (`hidden` nos inativos):
                           trocar de sub-aba não perde o que está sendo editado no plano, e o status da
                           análise de crédito chega ao rótulo. */
                        const temCredito = !!(formData.id && (formData.organization_id || organizationId));
                        const subAbas: TabsBarItem<'condicoes' | 'plano' | 'credito'>[] = [
                            { id: 'condicoes', label: 'Condições' },
                            ...(usaTrioFinanceiro ? [{ id: 'plano' as const, label: 'Plano de pagamento' }] : []),
                            ...(temCredito ? [{
                                id: 'credito' as const,
                                label: 'Análise de crédito',
                                badge: resultadoDoCredito ? ROTULO_DO_RESULTADO_DE_CREDITO[resultadoDoCredito] : undefined,
                                badgeTom: resultadoDoCredito === 'REPROVADO' ? 'alerta' as const : undefined,
                            }] : []),
                        ];
                        const comSubAbas = subAbas.length > 1;
                        const subAtiva = subAbas.some(t => t.id === financeiroSubTab) ? financeiroSubTab : 'condicoes';
                        const painel = (id: typeof subAtiva, rotulo: string) => (comSubAbas
                            ? { role: 'tabpanel' as const, 'aria-label': rotulo, hidden: subAtiva !== id }
                            : {});
                        const totalDoPlanoNaTela = seriesDaTabela.reduce((t, s) => t + s.subtotal, 0);
                        return (
                        <div className="space-y-6">
                            {comSubAbas && (
                                <TabsBar nivel={2} rotulo="Seções do Financeiro" tabs={subAbas} value={subAtiva} onChange={setFinanceiroSubTab}>
                                    {/* Resumo à direita, nas três sub-abas (§19.1.1): o total e o plano
                                        ficam em sub-abas diferentes, e o "excede/faltam" não pode sumir. */}
                                    {usaTrioFinanceiro && totalGravado > 0 && (
                                        <ResumoDoEscopo
                                            data-testid="financeiro-resumo"
                                            partes={[
                                                { valor: fmtMoeda(totalGravado), rotulo: 'total do contrato' },
                                                ...(linhasDoPlano.length > 0 ? [{ valor: fmtMoeda(totalDoPlanoNaTela), rotulo: 'no plano' }] : []),
                                            ]}
                                            aviso={linhasDoPlano.length > 0 && Math.abs(saldoPlano) >= 0.01
                                                ? (saldoPlano > 0 ? `faltam ${fmtMoeda(saldoPlano)}` : `excede em ${fmtMoeda(-saldoPlano)}`)
                                                : undefined}
                                        />
                                    )}
                                </TabsBar>
                            )}

                            {/* ── CONDIÇÕES ── três seções por assunto (§30): valor; locador e
                                tributos; classificação financeira. */}
                            <div {...painel('condicoes', 'Condições')} className="space-y-8">
                                {/* Tipo */}
                                <div className={`flex items-center bg-white p-1 rounded-[10px] border border-gray-200 shadow-sm gap-1 w-fit ${(initialData?.type || defaultType) ? 'hidden' : ''}`}>
                                    {(['SALE', 'RENTAL', 'SERVICE'] as const).map((t) => (
                                        <button
                                            key={t}
                                            type="button"
                                            onClick={() => setFormData({ ...formData, type: t })}
                                            className={`h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${formData.type === t ? 'bg-blue-50 text-blue-600' : 'text-gray-700 hover:text-gray-900'}`}
                                        >
                                            {t === 'SALE' ? 'Venda' : t === 'RENTAL' ? 'Aluguel' : 'Serviço'}
                                        </button>
                                    ))}
                                </div>

                                <div className="space-y-4">
                                <SecaoTitulo icon={DollarSign} titulo={formData.type === 'RENTAL' ? 'Valor do aluguel' : 'Valor'} />
                                <div className="grid grid-cols-1 xl:grid-cols-12 gap-x-8 gap-y-6 items-start">
                                <div className="xl:col-span-5 min-w-0">
                                {/* Composição do valor — o valor de cada unidade e a soma. Estava na
                                    aba Dados da Unidade até 2026-09-04, junto do banner "Total do
                                    contrato"; quem montava o valor de um contrato tinha de pular
                                    entre as duas abas. A lista de unidades (adicionar, remover,
                                    principal) continua lá: aqui fica só o dinheiro.

                                    Substitui também o antigo campo read-only "Valor do Fechamento",
                                    que era este mesmo `formData.value` — a soma agora é o total
                                    deste bloco, sem repetir o número duas vezes na tela. */}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500">
                                        {formData.type === 'RENTAL' ? 'Composição do valor mensal' : 'Composição do valor'}
                                    </label>
                                    {dealUnits.length === 0 ? (
                                        <div className="p-6 bg-white rounded-[10px] border border-dashed border-gray-200 text-center space-y-2">
                                            <p className="text-sm text-gray-400">Nenhuma unidade neste contrato.</p>
                                            <button
                                                type="button"
                                                onClick={() => setActiveTab('unidade')}
                                                className="text-xs text-blue-600 hover:underline"
                                            >
                                                Adicionar na aba Dados da Unidade
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="bg-white rounded-[10px] border border-gray-100 overflow-hidden">
                                            {dealUnits.map(u => {
                                                const prop = properties.find(p => p.id === u.property_id);
                                                return (
                                                    <div key={u.property_id} className="flex items-center gap-3 px-4 py-2.5 border-b border-gray-100">
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-sm text-gray-900 truncate">{prop?.name || 'Unidade removida do inventário'}</p>
                                                            {u.is_primary && dealUnits.length > 1 && (
                                                                <p className="text-xs text-gray-400">Principal</p>
                                                            )}
                                                        </div>
                                                        <div className="relative shrink-0">
                                                            <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-gray-500">R$</span>
                                                            <MoneyCentsInput
                                                                value={u.value || ''}
                                                                onChange={(v) => setUnitValue(u.property_id, v === '' ? 0 : Number(v))}
                                                                aria-label={`Valor de ${prop?.name || 'unidade removida'}`}
                                                                className="w-40 h-9 pl-9 pr-3 bg-white border border-gray-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 rounded-[6px] outline-none text-sm text-right text-gray-700 transition-all enabled:hover:border-gray-400"
                                                                placeholder="0,00"
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            <div className="flex items-center justify-between px-4 py-3 bg-blue-50">
                                                <span className="text-sm font-normal text-gray-600">
                                                    {formData.type === 'RENTAL' ? 'Valor mensal sugerido' : 'Total do contrato'} · {dealUnits.length} {dealUnits.length === 1 ? 'unidade' : 'unidades'}
                                                </span>
                                                <span className="text-lg font-bold text-gray-900">
                                                    R$ {unitsTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                </div>
                                <div className="xl:col-span-7 min-w-0 grid grid-cols-2 gap-x-6 gap-y-4">
                                {/* Valor Total do Contrato — o alvo que o Plano de Pagamento precisa
                                    fechar. CALCULADO, com opção de digitar (30/11/2026, item 3 de
                                    docs/planos/2026-11-30-negociacao-financeiro-subabas.md): locação =
                                    mensal × nº de parcelas da série; venda = soma das unidades (+ juros).
                                    Automático é só leitura, com a conta embaixo; "Digitar outro valor"
                                    libera o campo, e o digitado mostra o calculado ao lado para voltar.
                                    Substitui o aviso âmbar "a composição das unidades soma…". */}
                                {usaTrioFinanceiro && (() => {
                                    const editavel = !totalCalculado || totalEhDigitado || digitandoTotal;
                                    return (
                                    <div className="space-y-1.5">
                                        <label htmlFor="deal-valor-total" className="block text-xs font-semibold text-slate-500">Valor Total do Contrato</label>
                                        <div className="relative">
                                            <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-normal text-gray-500">R$</span>
                                            <MoneyCentsInput
                                                id="deal-valor-total"
                                                readOnly={!editavel}
                                                value={editavel || !totalCalculado ? (formData.contract_total_value ?? '') : totalCalculado.valor}
                                                onChange={(v) => setFormData(prev => ({
                                                    ...prev,
                                                    // À mão: com juros, o preço sem juros gravado deixa de valer
                                                    // e o total digitado vira a base da próxima montagem.
                                                    ...editarValorTotal(prev, v === '' ? undefined : Number(v)),
                                                }))}
                                                onBlur={() => { if (!totalEhDigitado) setDigitandoTotal(false); }}
                                                className="w-full h-9 pl-9 pr-3 bg-white read-only:bg-gray-50 border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                placeholder="0,00"
                                            />
                                        </div>
                                        {totalCalculado && (
                                            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-1 text-xs text-gray-500">
                                                {totalEhDigitado ? (
                                                    <>
                                                        <span>Digitado. Calculado: {fmtMoeda(totalCalculado.valor)} ({totalCalculado.conta})</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setFormData(prev => ({ ...prev, contract_total_value: totalCalculado.valor }));
                                                                setDigitandoTotal(false);
                                                            }}
                                                            className="font-medium text-blue-700 hover:underline"
                                                        >
                                                            Usar o calculado
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <span>{totalCalculado.conta}</span>
                                                        {!digitandoTotal && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setDigitandoTotal(true);
                                                                    requestAnimationFrame(() => document.getElementById('deal-valor-total')?.focus());
                                                                }}
                                                                className="font-medium text-blue-700 hover:underline"
                                                            >
                                                                Digitar outro valor
                                                            </button>
                                                        )}
                                                    </>
                                                )}
                                            </p>
                                        )}
                                    </div>
                                    );
                                })()}

                                {/* Condição de pagamento — À vista / Parcelado / Financiamento…
                                    Era "Forma de Pagamento", o mesmo nome do campo PIX/TED/Dinheiro
                                    da gaveta, da edição em lote e da coluna da aba Parcelas. Desde
                                    10/11/2026 (decisão do usuário) "forma" é só o MEIO de pagamento. */}
                                <div className="space-y-1.5">
                                    <label htmlFor="deal-condicao" className="text-xs font-semibold text-slate-500">Condição de pagamento</label>
                                    <select
                                        id="deal-condicao"
                                        value={formData.payment_method}
                                        onChange={(e) => {
                                            const method = e.target.value;
                                            setFormData({
                                                ...formData,
                                                payment_method: method,
                                                installments: method === 'CASH' ? 1 : formData.installments
                                            });
                                        }}
                                        className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                    >
                                        <option value="CASH">À vista</option>
                                        <option value="INSTALLMENTS">{formData.type === 'RENTAL' ? 'Mensalidade' : 'Parcelado direto'}</option>
                                        {formData.type === 'SALE' && (
                                            <>
                                                <option value="FINANCING">Financiamento</option>
                                                <option value="PERMUTA">Permuta</option>
                                                <option value="HIBRIDO">Híbrido</option>
                                            </>
                                        )}
                                    </select>
                                </div>

                                    <div className="space-y-1.5">
                                        <label htmlFor="deal-data-efetiva" className="text-xs font-semibold text-slate-500">Data Efetiva</label>
                                        <div className="relative">
                                            <Calendar aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                                            <input
                                                id="deal-data-efetiva"
                                                type="date"
                                                value={formData.date}
                                                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                                                className="w-full h-9 pl-9 pr-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                            />
                                        </div>
                                    </div>
                                    {/* Só sem série no plano (à vista, ou plano ainda vazio): com série, a
                                        1ª data mora na própria linha da tabela, que recalcula a série
                                        inteira — este campo deslocava as parcelas mês a mês, ignorando
                                        reforços e chaves (decisão do usuário, 10/11/2026). */}
                                    {!seriePrincipal && (
                                    <div className="space-y-1.5">
                                        <label htmlFor="deal-primeiro-pagamento" className="text-xs font-semibold text-slate-500">Data do 1º Pagamento</label>
                                        <div className="relative">
                                            <Calendar aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                                            {/* A data é gravada a cada tecla (nada se perde se o
                                                usuário clicar direto em Salvar), mas a PERGUNTA de
                                                recalcular as parcelas só sai no blur/Enter. Ligada ao
                                                onChange, ela abria no meio da digitação: o input de
                                                data dispara a cada segmento e, ao digitar o ano,
                                                "0002" já é uma data válida. */}
                                            <input
                                                id="deal-primeiro-pagamento"
                                                type="date"
                                                value={formData.payment_due_date || ''}
                                                onFocus={() => { dueDateAoFocar.current = formData.payment_due_date || ''; }}
                                                onChange={(e) => setFormData(prev => ({ ...prev, payment_due_date: e.target.value }))}
                                                onBlur={() => perguntarRecalculoDatas()}
                                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
                                                className="w-full h-9 pl-9 pr-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                            />
                                        </div>
                                    </div>
                                    )}
                                </div>
                                </div>
                                </div>

                                {/* Locador ao lado dos tributos: é ele (pessoa física, com inquilino
                                    pessoa jurídica) que faz a regra pedir a retenção de IRRF. */}
                                {formData.type === 'RENTAL' && (
                                <div className="space-y-4">
                                    <SecaoTitulo icon={Percent} titulo="Locador e tributos" />
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 items-start">
                                {/* Retenção na fonte (commercial_deals.tributos_retidos). Ao salvar,
                                    taxPayableService.generateForDeal regera os tributos: o retido
                                    nasce como "Retido pelo cliente" e a parcela passa a conciliar
                                    pelo valor líquido (valor_esperado). Chaves = as da locação. */}
                                {formData.type === 'RENTAL' && (
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500">Locador</label>
                                        <ClientSelect
                                            clients={clients}
                                            value={locadorId || ''}
                                            onChange={(v) => setFormData({ ...formData, locador_client_id: v || null })}
                                            icon={null}
                                            title="Selecionar Locador"
                                            placeholder="Locador não informado (empresa)"
                                            triggerClassName="w-full h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                        />
                                        <p className="text-xs text-gray-500">
                                            {locadorLocacao
                                                ? `${locadorLocacao.type === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'} (cadastro de Clientes)${formData.locador_client_id === undefined ? ' — sugerido pelo proprietário do imóvel' : ''}.`
                                                : 'Sem locador pessoa física informado: não há retenção de IRRF.'}
                                        </p>
                                    </div>
                                )}
                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-semibold text-slate-500">Tributos retidos pelo cliente</label>
                                        {/* Pedido de confirmação: a regra pede IRRF e ele não está marcado. */}
                                        {regraPedeIrrf && !(formData.tributos_retidos ?? []).includes('irrf') && (
                                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-amber-200 bg-amber-50 px-3 py-2">
                                                <p className="text-sm font-normal text-amber-800">
                                                    Inquilino pessoa jurídica ({inquilinoPj?.name}) e locador pessoa física ({locadorLocacao?.name}):
                                                    o cliente retém o IRRF e paga a parcela líquida.
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData({
                                                        ...formData,
                                                        locador_client_id: locadorId,
                                                        tributos_retidos: [...(formData.tributos_retidos ?? []).filter(k => k !== 'irrf'), 'irrf'],
                                                    })}
                                                    className="h-8 px-3 bg-amber-600 text-white rounded-[6px] hover:bg-amber-700 font-medium text-[13px] transition-all"
                                                >
                                                    Confirmar retenção de IRRF
                                                </button>
                                            </div>
                                        )}
                                        {/* Locador PF: só IRRF. PIS/COFINS/INSS não incidem (taxPayableService
                                            não gera) — saem da tela e a linha de baixo diz por quê, em vez de
                                            três caixas desligadas (30/11/2026). */}
                                        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 min-h-9">
                                            {([['pis', 'PIS'], ['cofins', 'COFINS'], ['inss', 'INSS'], ['irrf', 'IRRF']] as const)
                                                .filter(([chave]) => !(locadorLocacao?.type === 'PF' && chave !== 'irrf'))
                                                .map(([chave, rotulo]) => {
                                                    const retidos = formData.tributos_retidos ?? [];
                                                    return (
                                                        <label key={chave} className="flex items-center gap-2 text-sm font-normal text-gray-700 cursor-pointer">
                                                            <input
                                                                type="checkbox"
                                                                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                                checked={retidos.includes(chave)}
                                                                onChange={e => setFormData({
                                                                    ...formData,
                                                                    tributos_retidos: e.target.checked
                                                                        ? [...retidos.filter(k => k !== chave), chave]
                                                                        : retidos.filter(k => k !== chave),
                                                                })}
                                                            />
                                                            {rotulo}
                                                        </label>
                                                    );
                                                })}
                                        </div>
                                        <p className="text-xs text-gray-500">
                                            {locadorLocacao?.type === 'PF'
                                                && 'Locador pessoa física: só há IRRF, retido quando o inquilino é pessoa jurídica (senão o locador recolhe no Carnê-Leão); PIS, COFINS e INSS são de pessoa jurídica. '}
                                            Marcado: o cliente desconta o tributo e a parcela concilia pelo valor líquido (&quot;Retido pelo cliente&quot; em Tributos a Pagar). Desmarcado: concilia pelo bruto e o tributo fica a pagar.
                                        </p>
                                        {(formData.tributos_retidos ?? []).includes('irrf') && !regraPedeIrrf && (
                                            <p className="text-xs text-amber-700">
                                                IRRF marcado, mas pela regra só há retenção com inquilino pessoa jurídica e locador pessoa física —
                                                confira o Locador e o tipo de pessoa dos inquilinos.
                                            </p>
                                        )}
                                    </div>
                                    </div>
                                </div>
                                )}

                                <div className="space-y-4">
                                    <SecaoTitulo icon={Layers} titulo="Classificação financeira" />
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                                {/* Dimensões contábeis do negócio. São DUAS coisas
                                    diferentes: Centro de Custo é `cost_centers_v2`
                                    (Minha Organização > Centro de Custo) e Plano de
                                    Contas é `plano_de_contas` (Minha Organização >
                                    Plano de Contas). Definidas aqui uma única vez e
                                    herdadas por TODAS as parcelas — na aba Parcelas
                                    aparecem só como colunas de leitura. */}
                                <div className="space-y-1.5">
                                    <label id="deal-rotulo-cc" className="text-xs font-semibold text-slate-500">Centro de Custo</label>
                                    <CostCenterSelect
                                        costCenters={costCenters}
                                        value={formData.cost_center_id || ''}
                                        onChange={(v) => setFormData({ ...formData, cost_center_id: v || null })}
                                        placeholder="Nenhum centro de custo vinculado"
                                        hoverCls="hover:bg-blue-50"
                                        triggerClassName={CLASSE_SELETOR_DO_FORM}
                                        labelledBy="deal-rotulo-cc"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label id="deal-rotulo-plano-contas" className="text-xs font-semibold text-slate-500">Plano de Contas</label>
                                    <PlanoContasSelect
                                        planoContas={planoContas}
                                        value={formData.plano_de_contas_id || ''}
                                        onChange={(v) => setFormData({ ...formData, plano_de_contas_id: v || null })}
                                        placeholder="Nenhuma conta vinculada"
                                        hoverCls="hover:bg-blue-50"
                                        triggerClassName={CLASSE_SELETOR_DO_FORM}
                                        labelledBy="deal-rotulo-plano-contas"
                                    />
                                </div>
                                    </div>
                                </div>
                            </div>

                            {/* ── PLANO DE PAGAMENTO ──────────────────────────────────
                                Uma tabela, um plano (desenho aprovado em 10/11/2026 —
                                docs/planos/2026-11-10-negociacao-aba-financeiro.md, item 2).
                                Uma linha por SÉRIE; a série principal se edita na linha (nº,
                                periodicidade, 1º vencimento) e FECHA a conta; as demais linhas
                                têm o valor editável. Persistência: Sinal em `down_payment`, o
                                resto expandido em `custom_installments` (utils/paymentPlan.ts).
                                Desde 30/11/2026 a tabela é a ÚLTIMA coisa da sub-aba (§6.14): a
                                explicação da série, a conferência com o Plano de vendas e o
                                caminho para a aba Parcelas vêm antes dela. */}
                            {usaTrioFinanceiro && (
                                <div {...painel('plano', 'Plano de pagamento')} className="space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            {seriePrincipal && (
                                                <p className="flex-1 min-w-[16rem] text-xs text-gray-500">
                                                    {formData.type === 'RENTAL'
                                                        ? 'A série é o aluguel: o valor vem do contrato, e mudar o nº de parcelas muda o fim.'
                                                        : `A série "${labelForInstallmentType(paymentTypes, seriePrincipal.tipo) || seriePrincipal.tipo}" (fundo azul) fecha o total: o valor das parcelas é calculado sobre o que sobra do sinal e das demais linhas. Mude o nº, a periodicidade ou o 1º vencimento na própria linha.`}
                                                </p>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => abrirNovoBloco()}
                                                className={`${BOTAO_SECUNDARIO} ml-auto`}
                                            >
                                                <Plus className="w-[15px] h-[15px]" />
                                                Adicionar pagamento
                                            </button>
                                        </div>

                                        {/* Faixa de juros (só venda). Com série principal, mudar a taxa,
                                            o sistema ou o preço sem juros recalcula a série na hora; sem
                                            plano, vale para o "Montar plano" da linha de partida. */}
                                        {ehVenda && (formData.payment_method === 'INSTALLMENTS' || formData.interest_rate_monthly != null)
                                            && (linhasDoPlano.length === 0 || seriePrincipal) && (
                                            <div className="flex flex-wrap items-end gap-x-6 gap-y-3 px-4 py-3 bg-gray-50 border border-gray-100 rounded-[10px]">
                                                <div className="space-y-1.5 w-32">
                                                    <label htmlFor="plano-juros-taxa" className="text-xs font-semibold text-slate-500">Juros a.m. (%)</label>
                                                    <input
                                                        id="plano-juros-taxa"
                                                        type="number" min="0" step="0.01" placeholder="0"
                                                        value={taxaJurosTexto}
                                                        onChange={(e) => mudarJuros('taxa', e.target.value)}
                                                        className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                    />
                                                </div>
                                                {taxaJuros > 0 && (
                                                    <div className="space-y-1.5 w-44">
                                                        <label htmlFor="plano-juros-sistema" className="text-xs font-semibold text-slate-500">Sistema</label>
                                                        <select
                                                            id="plano-juros-sistema"
                                                            value={sistemaJuros}
                                                            onChange={(e) => mudarJuros('sistema', e.target.value)}
                                                            className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                                        >
                                                            <option value="PRICE">Price (fixa)</option>
                                                            <option value="SAC">SAC (decrescente)</option>
                                                        </select>
                                                    </div>
                                                )}
                                                {mostrarPrecoSemJuros && (
                                                    <div className="space-y-1.5 w-48">
                                                        <label htmlFor="plano-juros-preco" className="text-xs font-semibold text-slate-500">Preço sem juros</label>
                                                        <div className="relative">
                                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-normal text-gray-500">R$</span>
                                                            <MoneyCentsInput
                                                                id="plano-juros-preco"
                                                                placeholder="0,00"
                                                                value={precoSemJurosExibido}
                                                                onChange={(v) => mudarJuros('preco', v)}
                                                                className="w-full h-9 pl-10 pr-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                            />
                                                        </div>
                                                    </div>
                                                )}
                                                <p className="flex-1 min-w-[14rem] pb-2 text-xs text-gray-500">
                                                    {jurosVemDoPlanoDeVendas && sugestaoJuros
                                                        ? `Taxa do plano de vendas ${sugestaoJuros.plano}.`
                                                        : taxaJuros > 0
                                                            ? 'Os juros incidem sobre a série principal; sinal e demais linhas entram pelo valor.'
                                                            : 'Sem juros: a série divide o saldo em partes iguais.'}
                                                </p>
                                            </div>
                                        )}

                                        {linhasDoPlano.length > 0 && (
                                            <>
                                            {/* Conferência com o Plano de vendas — o SERVIDOR decide
                                                (fn_validate_sales_simulation); a tela só mostra. Substitui o
                                                aviso fixo "Aprovação sistêmica…" que ficava no rodapé. */}
                                            {politica && politica.checks.length > 0 && planoDeVendas && (
                                                <div role="status" className={`rounded-[10px] border px-4 py-3 ${COR_DO_VEREDITO[politica.overall]}`}>
                                                    <p className="flex items-center gap-2 text-sm font-medium">
                                                        {politica.overall === 'ALLOWED'
                                                            ? <ShieldCheck className="w-4 h-4 shrink-0" />
                                                            : <AlertCircle className="w-4 h-4 shrink-0" />}
                                                        {ROTULO_DO_VEREDITO[politica.overall]} · plano de vendas {planoDeVendas.name}
                                                    </p>
                                                    <ul className="mt-1.5 space-y-1">
                                                        {politica.checks.map((c, k) => (
                                                            <li key={k} className="flex items-start gap-2 text-sm font-normal">
                                                                {c.verdict === 'ALLOWED'
                                                                    ? <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                                                    : <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
                                                                <span>{textoDaRegra(c)}</span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}

                                        {/* "Lançar no Financeiro" morava aqui e passou a ser a ação da aba
                                            Parcelas (item 4 do plano): aqui fica só a situação e o caminho.
                                            Só venda — aluguel é faturado pela série recorrente do contrato
                                            ("Gerar parcelas"); lançar o plano criaria uma segunda série. */}
                                        {formData.type === 'SALE' && linhasDoPlano.length > 0 && (
                                            <p className="flex items-center justify-end gap-2 pt-1 text-xs text-gray-500">
                                                {contractEntries.length > 0
                                                    ? (contractEntries.length === 1
                                                        ? 'Contas a Receber tem 1 cobrança deste plano.'
                                                        : `Contas a Receber tem ${contractEntries.length} cobranças deste plano.`)
                                                    : 'Plano ainda não lançado em Contas a Receber.'}
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveTab('parcelas')}
                                                    className="font-medium text-blue-700 hover:underline"
                                                >
                                                    {contractEntries.length > 0 ? 'Ver na aba Parcelas' : 'Lançar pela aba Parcelas'}
                                                </button>
                                            </p>
                                        )}
                                            </>
                                        )}

                                        {linhasDoPlano.length === 0 ? (
                                            formData.payment_method === 'INSTALLMENTS' ? (
                                                /* Linha de partida — venda/locação sem plano. Valores do
                                                   Plano de vendas quando há (entrada mínima, máximo de
                                                   parcelas); "Montar plano" cria Sinal + série e, dali em
                                                   diante, o plano se edita na tabela. */
                                                <div className="p-4 bg-white rounded-[10px] border border-dashed border-gray-200 space-y-4">
                                                    <p className="text-sm text-gray-700">
                                                        {planoDeVendas
                                                            ? `Ponto de partida do plano de vendas ${planoDeVendas.name} — ajuste e monte. Depois, edite na própria tabela.`
                                                            : 'Monte o plano a partir da entrada e das parcelas. Depois, edite na própria tabela.'}
                                                    </p>
                                                    <div className={`grid grid-cols-2 gap-x-6 gap-y-4 ${ehVenda ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
                                                        {ehVenda && (
                                                            <div className="space-y-1.5">
                                                                <label htmlFor="plano-partida-entrada" className="text-xs font-semibold text-slate-500">Entrada (opcional)</label>
                                                                <div className="relative">
                                                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-normal text-gray-500">R$</span>
                                                                    <MoneyCentsInput
                                                                        id="plano-partida-entrada"
                                                                        placeholder="0,00"
                                                                        value={planoRapido.entrada}
                                                                        onChange={(v) => setPlanoRapido(prev => ({ ...prev, entrada: v }))}
                                                                        className="w-full h-9 pl-10 pr-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                                    />
                                                                </div>
                                                            </div>
                                                        )}
                                                        <div className="space-y-1.5">
                                                            <label htmlFor="plano-partida-parcelas" className="text-xs font-semibold text-slate-500">Nº de parcelas</label>
                                                            <input
                                                                id="plano-partida-parcelas"
                                                                type="number" min="1" step="1" placeholder="12"
                                                                value={planoRapido.parcelas}
                                                                onChange={(e) => setPlanoRapido(prev => ({ ...prev, parcelas: e.target.value }))}
                                                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                            />
                                                        </div>
                                                        <div className="space-y-1.5">
                                                            <label htmlFor="plano-partida-tipo" className="text-xs font-semibold text-slate-500">Periodicidade</label>
                                                            <select
                                                                id="plano-partida-tipo"
                                                                value={planoRapido.tipo}
                                                                onChange={(e) => setPlanoRapido(prev => ({ ...prev, tipo: e.target.value }))}
                                                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                                            >
                                                                {tiposDeSerie.map(t => (
                                                                    <option key={t.id} value={t.code}>{t.name}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                        <div className="space-y-1.5">
                                                            <label htmlFor="plano-partida-vencimento" className="text-xs font-semibold text-slate-500">1º vencimento</label>
                                                            <input
                                                                id="plano-partida-vencimento"
                                                                type="date"
                                                                value={planoRapido.primeiroVencimento || formData.payment_due_date || formData.date || ''}
                                                                onChange={(e) => setPlanoRapido(prev => ({ ...prev, primeiroVencimento: e.target.value }))}
                                                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                            />
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                                                        <span className="text-xs text-gray-500">
                                                            {faltaBaseDoPlano
                                                                ? `Informe ${faltaBaseDoPlano} para calcular as parcelas.`
                                                                : `Vai gerar: ${resumoPlanoRapido}.`}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => { void montarPlano(); }}
                                                            className={`${BOTAO_SECUNDARIO} shrink-0`}
                                                        >
                                                            <Layers className="w-[15px] h-[15px]" />
                                                            Montar plano
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="p-6 bg-white rounded-[10px] border border-dashed border-gray-200 text-center">
                                                    <p className="text-sm text-gray-500">
                                                        Nenhum pagamento no plano — comece pelo sinal ou por uma série de parcelas.
                                                    </p>
                                                </div>
                                            )
                                        ) : (
                                            <div className="bg-white rounded-[10px] border border-gray-100 overflow-hidden">
                                                {/* Tabela do plano, como o usuário lê uma proposta (pedido de
                                                    2026-09-21): Parcela / Quantidade / Valor / Tipo / Descrição.
                                                    Uma linha por SÉRIE (`agruparSeries`): a sobra 1× do
                                                    arredondamento, o SAC e a série partida por reforços viram
                                                    uma linha só. A série principal (fundo azul-claro) se edita
                                                    na linha e fecha a conta. Tabela dentro de modal: §6.9
                                                    (px-3, texto livre px-4), §6.2, §7, §7.1, §7.2. */}
                                                {(() => {
                                                    let proxima = 1;
                                                    const numeradas = seriesDaTabela.map((s, i) => {
                                                        const de = proxima;
                                                        const ate = de + Math.max(1, s.parcelas) - 1;
                                                        proxima = ate + 1;
                                                        return { s, i, rotulo: de === ate ? `Parcela ${de}` : `Parcelas ${de}–${ate}` };
                                                    });
                                                    const totalPlano = seriesDaTabela.reduce((t, s) => t + s.subtotal, 0);
                                                    const TH = 'px-3 py-2 border-r border-gray-100 whitespace-nowrap';
                                                    const TD = 'px-3 py-2.5 border-r border-gray-100 last:border-r-0';
                                                    return (
                                                        <div className="overflow-x-auto">
                                                            <table className="w-full text-left border-collapse">
                                                                <thead>
                                                                    <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                                        <th className={TH}>Parcela</th>
                                                                        <th className={`${TH} text-right`}>Quantidade</th>
                                                                        <th className={`${TH} text-right`}>Valor</th>
                                                                        <th className={TH}>Tipo</th>
                                                                        <th className="px-4 py-2 border-r border-gray-100">Descrição</th>
                                                                        <th className={TH}>1º vencimento</th>
                                                                        <th className="px-3 py-2 text-right">Ações</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody className="divide-y divide-gray-200">
                                                                    {numeradas.map(({ s, i, rotulo }) => {
                                                                        const principal = i === idxSeriePrincipal;
                                                                        const unico = s.membros.length === 1 ? s.membros[0] : null;
                                                                        const primeiroBloco = linhasDoPlano[s.membros[0]]?.bloco;
                                                                        const tipo = labelForInstallmentType(paymentTypes, s.tipo) || s.tipo;
                                                                        const valorTexto = Math.abs(s.valorPrimeira - s.valorUltima) < 0.005
                                                                            ? fmtMoeda(s.valorPrimeira)
                                                                            : `${fmtMoeda(s.valorPrimeira)} → ${fmtMoeda(s.valorUltima)}`;
                                                                        return (
                                                                            <tr key={`${s.tipo}-${s.primeiroVencimento}-${i}`} className={principal ? 'bg-blue-50' : 'hover:bg-blue-50/50 transition-colors'}>
                                                                                <td className={`${TD} text-sm font-normal text-gray-700 whitespace-nowrap`}>{rotulo}</td>
                                                                                <td className={`${TD} text-sm font-normal text-gray-600 text-right`}>
                                                                                    {principal ? (
                                                                                        <CampoDaLinha
                                                                                            tipo="number"
                                                                                            valor={String(s.parcelas)}
                                                                                            rotulo={`Nº de parcelas — ${tipo}`}
                                                                                            onConfirmar={(v) => {
                                                                                                const n = Math.floor(Number(v));
                                                                                                return n >= 1 && (n === s.parcelas || replanejarPrincipal({ parcelas: n }));
                                                                                            }}
                                                                                            className="w-20 text-right"
                                                                                        />
                                                                                    ) : s.parcelas}
                                                                                </td>
                                                                                <td className={`${TD} text-sm font-normal text-gray-800 text-right whitespace-nowrap`}>
                                                                                    {!principal && unico !== null ? (
                                                                                        <ValorDaLinha
                                                                                            valor={s.valorPrimeira}
                                                                                            rotulo={`Valor — ${rotulo}`}
                                                                                            onConfirmar={(v) => mudarValorDaLinha(unico, v)}
                                                                                        />
                                                                                    ) : valorTexto}
                                                                                </td>
                                                                                <td className={`${TD} text-sm font-normal text-gray-700`}>
                                                                                    {principal ? (
                                                                                        <select
                                                                                            aria-label="Periodicidade da série"
                                                                                            value={s.tipo}
                                                                                            onChange={(e) => replanejarPrincipal({
                                                                                                tipo: e.target.value,
                                                                                                intervaloMeses: intervalMonthsForType(paymentTypes, e.target.value) || 1,
                                                                                            })}
                                                                                            className={`${CLASSE_CAMPO_DA_LINHA} cursor-pointer`}
                                                                                        >
                                                                                            {!tiposDeSerie.some(t => t.code === s.tipo) && <option value={s.tipo}>{tipo}</option>}
                                                                                            {tiposDeSerie.map(t => (
                                                                                                <option key={t.id} value={t.code}>{t.name}</option>
                                                                                            ))}
                                                                                        </select>
                                                                                    ) : (
                                                                                        <span className="block truncate" title={tipo}>{tipo}</span>
                                                                                    )}
                                                                                </td>
                                                                                <td className="px-4 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">
                                                                                    <span className="block truncate" title={primeiroBloco?.notes || ''}>{primeiroBloco?.notes || '—'}</span>
                                                                                </td>
                                                                                <td className={`${TD} text-sm font-normal text-gray-600 whitespace-nowrap`}>
                                                                                    {principal ? (
                                                                                        <CampoDaLinha
                                                                                            tipo="date"
                                                                                            valor={s.primeiroVencimento}
                                                                                            rotulo="1º vencimento da série"
                                                                                            onConfirmar={(v) => !!v && replanejarPrincipal({ primeiroVencimento: v })}
                                                                                        />
                                                                                    ) : fmtDateBR(s.primeiroVencimento)}
                                                                                </td>
                                                                                <td className="px-3 py-2.5 text-right">
                                                                                    <div className="flex items-center justify-end gap-1.5">
                                                                                        {principal ? (
                                                                                            <ActionIconButton kind="edit" title="Forma de pagamento e descrição da série" onClick={abrirDetalheDaSerie} />
                                                                                        ) : unico !== null && (
                                                                                            <ActionIconButton kind="edit" title="Editar pagamento" onClick={() => abrirEdicaoBloco(unico)} />
                                                                                        )}
                                                                                        <ActionIconButton
                                                                                            kind="delete"
                                                                                            title={principal ? 'Remover a série do plano' : 'Remover do plano'}
                                                                                            onClick={() => removerLinhas(s.membros)}
                                                                                        />
                                                                                    </div>
                                                                                </td>
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                                <tfoot>
                                                                    {/* Total e saldo numa linha só (antes eram duas faixas). */}
                                                                    <tr className="bg-gray-50 border-t border-gray-200">
                                                                        <td className="px-3 py-2.5 text-sm font-normal text-gray-600" colSpan={2}>Total do plano</td>
                                                                        <td className="px-3 py-2.5 text-sm font-medium text-gray-900 text-right whitespace-nowrap">{fmtMoeda(totalPlano)}</td>
                                                                        <td className="px-3 py-2.5 text-sm font-medium text-right" colSpan={4}>
                                                                            <span className={saldoPlano === 0 ? 'text-emerald-700' : 'text-amber-800'}>
                                                                                {saldoPlano === 0
                                                                                    ? 'Plano fechado'
                                                                                    : saldoPlano > 0
                                                                                        ? `Faltam ${fmtMoeda(saldoPlano)} para fechar`
                                                                                        : `Excede o total em ${fmtMoeda(-saldoPlano)}`}
                                                                            </span>
                                                                        </td>
                                                                    </tr>
                                                                </tfoot>
                                                            </table>
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        )}
                                </div>
                            )}

                            {/* Análise de Crédito — veio da aba Contrato: decidir a condição de
                                pagamento depende de saber se o cliente tem crédito. Sub-aba própria
                                desde 30/11/2026: é formulário com decisão e laudo, não consulta. */}
                            {temCredito && (
                                <div {...painel('credito', 'Análise de crédito')}>
                                    <CreditAnalysisPanel
                                        dealId={formData.id as string}
                                        organizationId={(formData.organization_id || organizationId) as string}
                                        clientName={selectedClient?.name}
                                        onResultado={setResultadoDoCredito}
                                    />
                                </div>
                            )}
                        </div>
                        );
                    })()}


                    {/* ══════════════════════════════════════════
                        ABA — PARCELAS (Plano de Pagamento)
                        Saiu de "Financeiro": lá ficam as CONDIÇÕES
                        (valor, datas, forma, entrada); aqui fica a LISTA, que
                        é outra tarefa e precisa da largura toda.
                        Padrão: docs/ui_ux_guia_unificado.md — KPIs §4, toolbar
                        de botões §5.3, tabela acoplada §5.2/§6, tipografia §7,
                        editáveis inline §7.1, lote §10, vazio §12, escala §16.
                    ══════════════════════════════════════════ */}
                    {activeTab === 'parcelas' && (() => {
                        /* A aba lista COBRANÇAS REAIS (internal_transactions). Não há
                           mais rascunho: o que aparece aqui está em Contas a Receber. */
                        const somaBruta = contractEntries.reduce((s, e) => s + (e.original_amount ?? e.amount), 0);
                        const alvoDaSoma = alvoDasCobrancasLancadas(formData);
                        const bate = alvoDaSoma === null || Math.abs(somaBruta - alvoDaSoma) < 0.01;
                        // Célula editável dentro de TD: mesma tipografia do texto (§7.1).
                        const CELL = 'w-full text-sm font-normal px-2 py-1 rounded border border-gray-300 bg-white focus:border-blue-400 outline-none transition-all';
                        // Mesma caixa da célula editável, em estado bloqueado: parcela paga
                        // não se altera pela negociação (estorno é no financeiro).
                        const CELL_RO = 'w-full text-sm font-normal px-2 py-1 rounded border border-gray-100 bg-gray-100 text-gray-500 outline-none cursor-not-allowed';

                        /** Conteúdo de cada <td> da tabela de parcelas, por chave de coluna —
                         *  extraído 1:1 do que já estava hardcoded, para o <tbody> poder mapear
                         *  `parcelasCols.orderedVisibleColumns` em vez de uma sequência fixa de
                         *  JSX. Fecha sobre CELL/CELL_RO e os handlers do componente (não é
                         *  módulo-level: precisaria de um ctx com ~8 campos para as mesmas
                         *  coisas que já estão no escopo aqui). */
                        const renderParcelaCell = (key: string, e: (typeof contractEntries)[number], i: number, pago: boolean): React.ReactNode => {
                            switch (key) {
                                case 'vencimento':
                                    // Rascunho local + gravação no blur. Ligado ao onChange, cada
                                    // segmento digitado virava um UPDATE no banco (ao digitar o ano,
                                    // "0002" já é data válida) e o re-render otimista cortava a
                                    // digitação no meio — a data final nunca chegava a Contas a Receber.
                                    return (
                                        <input
                                            type="date"
                                            value={entryDateDraft?.id === e.id
                                                ? entryDateDraft.value
                                                : e.transaction_date.slice(0, 10)}
                                            disabled={pago}
                                            onChange={(ev) => setEntryDateDraft({ id: e.id, value: ev.target.value })}
                                            onBlur={() => {
                                                const rascunho = entryDateDraft;
                                                setEntryDateDraft(null);
                                                if (!rascunho || rascunho.id !== e.id) return;
                                                if (!rascunho.value || rascunho.value === e.transaction_date.slice(0, 10)) return;
                                                patchContractEntry(e.id, { due_date: rascunho.value });
                                            }}
                                            onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } }}
                                            className={`${pago ? CELL_RO : CELL} disabled:bg-gray-50`}
                                        />
                                    );
                                case 'valor':
                                    return (
                                        <MoneyCentsInput
                                            value={e.original_amount ?? e.amount}
                                            disabled={pago}
                                            onChange={(v) => patchContractEntry(e.id, { amount: v === '' ? 0 : Number(v) })}
                                            className={`${pago ? CELL_RO : CELL} disabled:bg-gray-50`}
                                        />
                                    );
                                // Mesmos dropdowns do plano de pagamento — os campos passaram a
                                // existir em internal_transactions (migration 20270828000005).
                                // "Valor" e' o original; "Valor bruto" e' o cobrado (valor - desconto).
                                case 'desconto':
                                    return (
                                        <div className="flex items-center gap-1.5">
                                            <select
                                                value={e.discount_type ?? ''}
                                                disabled={pago}
                                                onChange={(ev) => patchContractEntry(e.id, {
                                                    discount_type: ev.target.value || null,
                                                    discount_amount: ev.target.value ? (e.discount_amount ?? 0) : null,
                                                })}
                                                className={`${pago ? CELL_RO : CELL} cursor-pointer disabled:bg-gray-50`}
                                            >
                                                <option value="">Sem desconto</option>
                                                <option value="VALUE">R$</option>
                                                <option value="PERCENT">%</option>
                                            </select>
                                            {/* Rascunho + gravação no blur/Enter, como o vencimento:
                                                gravar a cada tecla abria "Ajustar o Valor Total do
                                                Contrato?" no 1º dígito (desconto de 150 virava 1). */}
                                            {e.discount_type && (
                                                <input
                                                    type="number" min="0" step="0.01"
                                                    value={entryDiscountDraft?.id === e.id
                                                        ? entryDiscountDraft.value
                                                        : (e.discount_amount ?? '')}
                                                    disabled={pago}
                                                    placeholder={e.discount_type === 'PERCENT' ? '%' : 'R$'}
                                                    onChange={(ev) => setEntryDiscountDraft({ id: e.id, value: ev.target.value })}
                                                    onBlur={() => {
                                                        const rascunho = entryDiscountDraft;
                                                        setEntryDiscountDraft(null);
                                                        if (!rascunho || rascunho.id !== e.id) return;
                                                        const novo = parseFloat(rascunho.value) || 0;
                                                        if (novo === (Number(e.discount_amount) || 0)) return;
                                                        patchContractEntry(e.id, { discount_amount: novo });
                                                    }}
                                                    onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } }}
                                                    className={`${pago ? CELL_RO : CELL} w-24 disabled:bg-gray-50`}
                                                />
                                            )}
                                        </div>
                                    );
                                case 'valor_final':
                                    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(e.amount);
                                case 'tributos': {
                                    const t = tributosPorParcela?.get(e.id);
                                    return t === undefined ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(t);
                                }
                                case 'valor_liquido': {
                                    const t = tributosPorParcela?.get(e.id);
                                    return t === undefined ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(e.amount) || 0) - t);
                                }
                                case 'origem':
                                    return e.__origem || 'Contrato';
                                case 'tipo':
                                    return (
                                        <select
                                            value={e.installment_type ?? ''}
                                            disabled={pago}
                                            onChange={(ev) => patchContractEntry(e.id, { installment_type: ev.target.value || null })}
                                            className={`${pago ? CELL_RO : CELL} cursor-pointer disabled:bg-gray-50`}
                                        >
                                            <option value="">Tipo Pagto.</option>
                                            {installmentTypeOptions.map(t => (
                                                <option key={t.code || t.id} value={t.code}>{t.name}</option>
                                            ))}
                                        </select>
                                    );
                                case 'forma_pagto':
                                    return (
                                        <select
                                            value={e.payment_type ?? ''}
                                            disabled={pago}
                                            onChange={(ev) => patchContractEntry(e.id, { payment_type: ev.target.value || null })}
                                            className={`${pago ? CELL_RO : CELL} cursor-pointer disabled:bg-gray-50`}
                                        >
                                            <option value="">Forma Pagto.</option>
                                            <option value="PIX">PIX</option>
                                            <option value="TED">TED</option>
                                            <option value="DINHEIRO">Dinheiro</option>
                                            <option value="CHEQUE">Cheque</option>
                                            <option value="PERMUTA">Permuta</option>
                                        </select>
                                    );
                                // Cliente é do CABEÇALHO (compradores da negociação, todos com o
                                // mesmo peso) — leitura; mudar é na aba Dados do Cliente.
                                case 'cliente': {
                                    const clientLabel = buyerNames || selectedClient?.name || '—';
                                    return <span className="block truncate text-table-body text-gray-600" title={clientLabel}>{clientLabel}</span>;
                                }
                                // Centro de Custo / Plano de Contas são DA LINHA: é o que Contas a
                                // Receber mostra e filtra. Nascem iguais ao cabeçalho, mas a parcela
                                // pode ser reclassificada (aqui, no lote, na Conciliação). Até
                                // 15/09/2026 a célula mostrava o valor do negócio — mentia quando a
                                // linha divergia. Mesmo drawer das células do Extrato.
                                case 'centro_custo': {
                                    const nome = e.cost_center_id ? costCenterNameById.get(e.cost_center_id) : undefined;
                                    return (
                                        <CostCenterSelect
                                            costCenters={costCenters}
                                            value={e.cost_center_id || ''}
                                            onChange={(v) => patchContractEntry(e.id, { cost_center_id: v || null })}
                                            placeholder="Centro de Custo"
                                            hoverCls="hover:bg-blue-50"
                                            compact
                                            disabled={pago}
                                            fallbackLabel={e.cost_center_id && !nome ? ROTULO_OUTRA_ORG : undefined}
                                            triggerClassName={`${pago ? CELL_RO : CELL} cursor-pointer`}
                                        />
                                    );
                                }
                                case 'plano_contas': {
                                    const nome = e.plano_de_contas_id ? planoContasNameById.get(e.plano_de_contas_id) : undefined;
                                    return (
                                        <PlanoContasSelect
                                            planoContas={planoContas}
                                            value={e.plano_de_contas_id || ''}
                                            onChange={(v) => patchContractEntry(e.id, { plano_de_contas_id: v || null })}
                                            placeholder="Plano de Contas"
                                            hoverCls="hover:bg-blue-50"
                                            compact
                                            disabled={pago}
                                            fallbackLabel={e.plano_de_contas_id && !nome ? ROTULO_OUTRA_ORG : undefined}
                                            triggerClassName={`${pago ? CELL_RO : CELL} cursor-pointer`}
                                        />
                                    );
                                }
                                case 'descricao':
                                    return (
                                        <input
                                            type="text"
                                            value={e.description ?? ''}
                                            disabled={pago}
                                            placeholder="Descrição / observação"
                                            onChange={(ev) => patchContractEntry(e.id, { description: ev.target.value })}
                                            className={`${pago ? CELL_RO : CELL} disabled:bg-gray-50`}
                                        />
                                    );
                                default:
                                    return null;
                            }
                        };

                        /* SÉRIE ÚNICA — o seletor "Ver parcelas de" foi removido em
                           2026-08-01. Ele existia porque o plano da negociação e as
                           parcelas do contrato eram origens diferentes, cada uma com sua
                           tabela; quem abria a aba tinha que descobrir que havia uma
                           segunda lista escondida atrás de um dropdown. Agora é uma
                           tabela só, e o que era o seletor virou a coluna "Origem". */

                        return (
                            <div className="space-y-6">
                                <>
                                {/* Sem KPIs (removidos a pedido): o rodapé de totais da própria
                                    tabela de parcelas já mostra soma, desconto e líquido. */}

                                {/* §5.2 — toolbar acoplada: descrição, colunas e ações dividem UM
                                    card com a tabela, separados só pelo border-b. Antes a barra de
                                    ações era um card à parte (§5.3) e a tabela trazia outra faixa
                                    só com o botão de colunas — três molduras para um bloco só. */}
                                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                                    <div className="p-2 border-b border-gray-100 bg-white flex flex-col lg:flex-row gap-2.5 lg:items-center justify-between">
                                        <div className="flex flex-col md:flex-row md:items-center gap-2.5 min-w-0">
                                            <p className="text-sm text-gray-500 truncate">
                                                {formData.payment_method === 'INSTALLMENTS'
                                                    ? 'Cada linha é uma cobrança. A coluna Origem diz se ela vem do plano da negociação ou de um contrato.'
                                                    : 'A forma de pagamento atual não é parcelada — troque em "Financeiro" para montar um plano.'}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                                <ColumnConfigButton
                                                    columns={PARCELAS_COLUMNS}
                                                    visibleColumns={parcelasCols.visibleColumns}
                                                    showColumnConfig={parcelasCols.showColumnConfig}
                                                    onToggleShow={() => parcelasCols.setShowColumnConfig(!parcelasCols.showColumnConfig)}
                                                    onToggleColumn={parcelasCols.toggleColumn}
                                                    onReset={parcelasCols.resetColumns}
                                                />
                                                <div className="w-px h-5 bg-gray-200 mx-0.5"></div>
                                                <button
                                                    type="button"
                                                    onClick={() => parcelasResize.autoFit()}
                                                    className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                                    title="Ajustar largura das colunas ao conteúdo"
                                                >
                                                    <MoveHorizontal className="w-4 h-4" />
                                                </button>
                                            </div>
                                            {/* "Recalcular" e "Parcela avulsa" saíram em 2026-08-02:
                                                mexiam num rascunho que não existe mais. Hoje a linha
                                                da tabela É a cobrança — edite a célula, exclua a
                                                linha, ou refaça a série em "Gerar parcelas". */}
                                            {/* Venda já lançada: relançar o plano (substitui as PREVISTAS;
                                                pagas e conciliadas ficam). Sem nada lançado, o convite é o
                                                do estado vazio, logo abaixo — não dois botões iguais. */}
                                            {formData.type === 'SALE' && linhasDoPlano.length > 0 && contractEntries.length > 0 && botaoLancar()}
                                            <button type="button" onClick={() => handleOpenGenerateModal()} disabled={loading}
                                                className={BOTAO_SECUNDARIO}>
                                                <Plus className="w-[15px] h-[15px]" />
                                                {loading ? 'Verificando…' : 'Gerar parcelas'}
                                            </button>
                                        </div>
                                    </div>
                                    {/* Só é "vazio" quando NENHUMA das origens tem linha — o
                                        plano da negociação, a Entrada e as parcelas de
                                        contrato agora dividem a mesma tabela. */}
                                    {contractEntries.length === 0 ? (
                                        /* Empty state — §12 (sem moldura própria dentro do card) */
                                        <div className="text-center py-12">
                                            <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma cobrança em Contas a Receber</h3>
                                            {formData.type === 'SALE' && parcelasDoPlano > 0 ? (
                                                /* O plano existe (aba Financeiro) e não foi lançado: dizer
                                                   isso e oferecer o lançamento aqui mesmo. Antes: "Nenhuma
                                                   parcela no plano", com o plano montado na aba ao lado. */
                                                <>
                                                    <p className="text-sm text-gray-500">
                                                        {parcelasDoPlano === 1
                                                            ? 'O plano (Financeiro › Plano de pagamento) tem 1 parcela, ainda não lançada.'
                                                            : `O plano (Financeiro › Plano de pagamento) tem ${parcelasDoPlano} parcelas, ainda não lançadas.`}
                                                    </p>
                                                    <div className="mt-4 flex justify-center">{botaoLancar()}</div>
                                                    {!formData.id && (
                                                        <p className="mt-2 text-xs text-gray-500">Salve a negociação para lançar — a cobrança sai do contrato dela.</p>
                                                    )}
                                                </>
                                            ) : (
                                                <p className="text-sm text-gray-500">
                                                    Use "Gerar parcelas" para criar as cobranças a partir do contrato.
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="overflow-auto max-h-[60vh]">
                                            <table ref={parcelasResize.tableRef} data-fixas={2} className={`text-left ${parcelasResize.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: parcelasTableWidth, minWidth: '100%' }}>
{parcelasColGroup}
                                                <thead>
                                                    {/* Sticky §6.5, sentence case §6.2, px-6 + border-r §6.6.
                                                        sortable=false em toda coluna (§6.3): a ORDEM DAS LINHAS
                                                        é o cronograma — a posição da parcela é o próprio dado
                                                        (Parcela Avulsa insere "na posição N"), então ordenar
                                                        clicando mentiria. O arraste de COLUNAS (estilo ClickUp,
                                                        via SortableHeader + onMoveColumn) é um eixo diferente —
                                                        só troca a posição visual, não mexe na ordem das linhas —
                                                        por isso pode ficar ligado mesmo aqui. */}
                                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                        <th className="w-10 px-4 py-2 border-r border-gray-100 text-center">
                                                            {contractEntries.length > 0 && (
                                                                <input
                                                                    type="checkbox"
                                                                    title="Selecionar todas"
                                                                    checked={contractEntries.length > 0 && contractEntries.every(e => selectedEntryIds.has(e.id))}
                                                                    onChange={() => setSelectedEntryIds(
                                                                        contractEntries.every(e => selectedEntryIds.has(e.id))
                                                                            ? new Set()
                                                                            : new Set(contractEntries.map(e => e.id)))}
                                                                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                                />
                                                            )}
                                                        </th>
                                                        <th className="w-12 px-6 py-2 border-r border-gray-100 text-table-header font-semibold">#</th>
                                                        {parcelasCols.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                                            const def = PARCELAS_COLUMN_HEADERS[key];
                                                            if (!def) return null;
                                                            return (
                                                                <SortableHeader
                                                                    key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                                                                    sortColumn={parcelasCols.sortColumn} sortDirection={parcelasCols.sortDirection}
                                                                    onSort={parcelasCols.handleColumnSort}
                                                                    onMoveColumn={parcelasCols.moveColumn}
                                                                    className={def.className}
                                                                >
                                                                    <parcelasResize.ResizeHandle colKey={key} />
                                                                </SortableHeader>
                                                            );
                                                        })}
                                                        <th aria-hidden="true" className="border-r border-gray-100"></th>
                                                        {parcelasCols.visibleColumns.includes('actions') && (
                                                            <th className="relative overflow-hidden px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações<parcelasResize.ResizeHandle colKey="actions" /></th>
                                                        )}
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-200">
                                                    {/* Só as parcelas lançadas (internal_transactions). A Entrada
                                                        (`down_payment`) NÃO aparece aqui: ela é campo da aba
                                                        Financeiro e não vira cobrança na série. Entra apenas no
                                                        Valor Total do Contrato, em venda — por isso quem compara
                                                        soma cobrada × total soma a entrada de volta (ver
                                                        perguntarCorrigirTotalContrato). O comentário anterior
                                                        dizia que ela era a 1ª linha desta tabela; não é, e não
                                                        era o código desde a série única. */}
                                                        {[...contractEntries]
                                                            .sort(porDataDoLancamento)
                                                            .map((e, i) => {
                                                                const pago = e.status !== 'PENDING';
                                                                return (
                                                                    <tr key={e.id} className={`hover:bg-blue-50/50 transition-colors ${selectedEntryIds.has(e.id) ? 'bg-blue-50/60' : ''}`}>
                                                                        <td className="px-4 py-2.5 border-r border-gray-100 text-center">
                                                                            {/* Só parcela PENDENTE entra no lote: paga/conciliada
                                                                                nao pode ser alterada (§10 — checkbox so' onde a
                                                                                acao em lote e' valida). */}
                                                                            {!pago && (
                                                                                <input
                                                                                    type="checkbox"
                                                                                    title="Dica: segure Shift e clique para selecionar um intervalo"
                                                                                    checked={selectedEntryIds.has(e.id)}
                                                                                    onChange={(ev) => handleEntryRowCheck(
                                                                                        e.id, i, ev.target.checked,
                                                                                        (ev.nativeEvent as MouseEvent).shiftKey,
                                                                                        [...contractEntries]
                                                                                            .sort(porDataDoLancamento)
                                                                                            .map(x => x.id),
                                                                                    )}
                                                                                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                                                />
                                                                            )}
                                                                        </td>
                                                                        <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">{i + 1}</td>
                                                                        {parcelasCols.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                                                            <td key={key} className={`px-6 py-2.5 border-r border-gray-100 ${PARCELAS_TD_CLASS[key] || ''}`}>
                                                                                {renderParcelaCell(key, e, i, pago)}
                                                                            </td>
                                                                        ))}
                                                                        <td aria-hidden="true"></td>
                                                                        {parcelasCols.visibleColumns.includes('actions') && (
                                                                            <td className="px-6 py-2.5 text-right">
                                                                                <div className="flex items-center justify-end gap-1.5">
                                                                                    <span className={`text-sm font-normal ${pago ? 'text-emerald-600' : 'text-gray-400'}`}>
                                                                                        {e.status === 'PENDING' ? 'Previsto'
                                                                                            : e.status === 'PAID' ? 'Pago'
                                                                                                : e.status === 'CONCILIATED' ? 'Conciliado' : e.status}
                                                                                    </span>
                                                                                    <ActionIconButton
                                                                                        kind="delete"
                                                                                        title={pago
                                                                                            ? 'Parcela paga/conciliada — estorne no financeiro antes de excluir'
                                                                                            : 'Excluir esta parcela'}
                                                                                        onClick={() => handleRemoveContractEntry(e.id)}
                                                                                    />
                                                                                </div>
                                                                            </td>
                                                                        )}
                                                                    </tr>
                                                                );
                                                            })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>

                                {!bate && contractEntries.length > 0 && (
                                    <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-[10px] p-3 text-sm">
                                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                        <span>
                                            A soma das parcelas ({new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(somaBruta)})
                                            não fecha com o Valor Total do Contrato ({new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(alvoDaSoma ?? 0)}).
                                            Ajuste as parcelas ou refaça a série em "Gerar parcelas".
                                        </span>
                                    </div>
                                )}
                                </>
                            </div>
                        );
                    })()}

                    {/* ══════════════════════════════════════════
                        ABA 4 — PARTES & COMISSÃO
                    ══════════════════════════════════════════ */}
                    {activeTab === 'partes' && (
                        // Largura toda (11/10/2026): seletor e ficha do corretor lado a
                        // lado; os quatro campos da comissão numa linha só (§30).
                        <div className="space-y-8">
                            {/* Corretor */}
                            <div className="space-y-4">
                                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <UserCheck className="w-4 h-4 text-amber-600" />
                                    <h3 className="text-sm font-semibold text-gray-900">Corretor da Negociação</h3>
                                    <span className="text-xs font-semibold text-amber-500">Opcional</span>
                                </div>

                                <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-4 items-center">
                                <select
                                    value={formData.broker_id || ''}
                                    onChange={(e) => {
                                        const brokerId = e.target.value;
                                        const broker = brokers.find(b => b.id === brokerId);
                                        const commissionPct = 0;
                                        const commissionValue = recalcCommission(formData.value || 0, commissionPct);
                                        setFormData({
                                            ...formData,
                                            broker_id: brokerId || undefined,
                                            broker_name: broker?.name || undefined,
                                            broker_commission_pct: commissionPct,
                                            broker_commission_value: commissionValue
                                        });
                                    }}
                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                >
                                    <option value="">Sem corretor / Venda direta</option>
                                    {uniqueBrokers.map(b => (
                                        <option key={b.id} value={b.id}>
                                            {b.name}{b.agency_name ? ` - ${b.agency_name}` : ''}
                                        </option>
                                    ))}
                                </select>

                                {selectedBroker && (
                                    <div className="p-4 bg-amber-50 rounded-[10px] border border-amber-100 flex items-center gap-4 animate-in slide-in-from-left-4 duration-300">
                                        <div className="w-10 h-10 bg-amber-100 rounded-[6px] flex items-center justify-center shrink-0">
                                            <UserCheck className="w-5 h-5 text-amber-600" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-gray-900 truncate">{selectedBroker.name}</p>
                                            <div className="flex items-center gap-3 mt-0.5">
                                                {selectedBroker.cpf && (
                                                    <span className="text-sm font-normal text-gray-500">Doc: {selectedBroker.cpf}</span>
                                                )}
                                                {selectedBroker.agency_name && (
                                                    <span className="text-xs font-bold text-gray-400 truncate">{selectedBroker.agency_name}</span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            {/* O % atual da negociação — era "Comissão inicial 0%" fixo, que
                                                contradizia o campo logo abaixo (17/10/2026). */}
                                            <span className="text-xs font-semibold text-slate-500 block">
                                                {comissaoPorParcela ? 'Comissão por parcela' : 'Comissão'}
                                            </span>
                                            <span className="text-sm font-medium text-gray-800">
                                                {(formData.broker_commission_pct || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%
                                            </span>
                                        </div>
                                    </div>
                                )}
                                </div>

                                {formData.broker_id && (
                                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-4 animate-in slide-in-from-top-2 duration-300">
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-semibold text-slate-500">
                                                <Percent className="w-3 h-3 inline mr-1" />{comissaoPorParcela ? '% sobre cada parcela do aluguel' : '% Comissão'}
                                            </label>
                                            <div className="relative">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max="100"
                                                    step="0.01"
                                                    value={formData.broker_commission_pct ?? ''}
                                                    onChange={(e) => {
                                                        const pct = parseFloat(e.target.value) || 0;
                                                        // Locação: estimativa de UMA parcela (a real nasce por parcela no financeiro).
                                                        const base = comissaoPorParcela
                                                            ? (Number(formData.installment_value) || Number(formData.value) || 0)
                                                            : (formData.value || 0);
                                                        setFormData({
                                                            ...formData,
                                                            broker_commission_pct: pct,
                                                            broker_commission_value: recalcCommission(base, pct)
                                                        });
                                                    }}
                                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                    placeholder="Ex: 5.00"
                                                />
                                                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-normal text-gray-400">%</span>
                                            </div>
                                        </div>

                                        {comissaoPorParcela ? (
                                            // Locação: o % é a fonte. A comissão nasce por parcela no
                                            // financeiro (gatilho fn_trg_comissao_parcela), sobre o valor
                                            // de CADA parcela — aqui é só a estimativa de uma.
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-semibold text-slate-500">Comissão por parcela (estimada)</label>
                                                <div className="w-full h-9 px-3 flex items-center bg-gray-50 border border-gray-200 rounded-[6px] text-sm font-medium text-gray-700">
                                                    {fmtComissao(recalcCommission(Number(formData.installment_value) || Number(formData.value) || 0, formData.broker_commission_pct || 0))}
                                                </div>
                                                <p className="text-xs text-gray-500">
                                                    {(formData.broker_commission_pct || 0) > 0
                                                        ? 'Calculada sobre cada parcela do aluguel — informe o %.'
                                                        : 'Sem % não há comissão para este corretor.'}
                                                </p>
                                            </div>
                                        ) : (
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-semibold text-slate-500">Valor da Comissão</label>
                                            <div className="relative">
                                                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-500 font-mono">R$</span>
                                                <MoneyCentsInput
                                                    value={formData.broker_commission_value ?? ''}
                                                    onChange={(v) => {
                                                        const val = v === '' ? 0 : Number(v);
                                                        setFormData({
                                                            ...formData,
                                                            broker_commission_value: val,
                                                            broker_commission_pct: 0
                                                        });
                                                    }}
                                                    className="w-full h-9 pl-9 pr-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                    placeholder="0.00"
                                                />
                                            </div>
                                        </div>
                                        )}

                                        <div className="space-y-1.5">
                                            <label className="text-xs font-semibold text-slate-500">Forma de Pagto.</label>
                                            <select
                                                value={formData.broker_payment_method || ''}
                                                onChange={(e) => setFormData({ ...formData, broker_payment_method: e.target.value || undefined })}
                                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                            >
                                                {/* Sem esta opção, campo vazio no banco aparecia como PIX
                                                    (1ª opção) sem nunca ter sido gravado (17/10/2026). */}
                                                <option value="">Não informada</option>
                                                <option value="PIX">PIX</option>
                                                <option value="BOLETO">Boleto Bancário</option>
                                                <option value="TRANSFERENCIA">Transferência Bancária</option>
                                                <option value="DINHEIRO">Dinheiro Espécie</option>
                                                <option value="PERMUTA">Permuta</option>
                                                <option value="OUTROS">Outros</option>
                                            </select>
                                        </div>

                                        {comissaoPorParcela ? (
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-semibold text-slate-500">Data de Pagto.</label>
                                                <div className="w-full h-9 px-3 flex items-center bg-gray-50 border border-gray-200 rounded-[6px] text-sm font-medium text-gray-500">
                                                    Segue o vencimento de cada parcela
                                                </div>
                                            </div>
                                        ) : (
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-semibold text-slate-500">Data de Pagto.</label>
                                            <input
                                                type="date"
                                                value={formData.broker_payment_due_date || formData.date || ''}
                                                onChange={(e) => setFormData({ ...formData, broker_payment_due_date: e.target.value })}
                                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                            />
                                        </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ══════════════════════════════════════════
                        ABA 6 — GARANTIAS LOCATÍCIAS
                        A garantia pertence ao CONTRATO, não à negociação: é ele
                        que a Lei do Inquilinato regula, e é dele que a garantia
                        precisa herdar vigência e valor do aluguel. Por isso a
                        aba mora aqui (onde o usuário trabalha) mas exige o
                        contrato gerado — sem ele não há a que prender.
                    ══════════════════════════════════════════ */}
                    {/* ══════════════════════════════════════════
                        DOCUMENTOS DA NEGOCIAÇÃO + ASSINATURA INTERNA
                        Plano: docs/planos/2026-11-21-assinatura-eletronica-interna.md (F5)
                    ══════════════════════════════════════════ */}
                    {activeTab === 'documentos' && formData.id && (formData.organization_id || organizationId) && (
                        <DocumentosDaNegociacaoPanel
                            dealId={formData.id}
                            organizationId={(formData.organization_id || organizationId) as string}
                            rotulo={`${formData.type === 'RENTAL' ? 'Locação' : 'Venda'}${selectedProperty?.name ? ` — ${selectedProperty.name}` : ''}`}
                            gerarProposta={() => {
                                if (!selectedProperty) return null;
                                const unitProperties = dealUnits
                                    .map(u => properties.find(p => p.id === u.property_id))
                                    .filter(Boolean) as Property[];
                                return propertyExportService.proposalPdfBlob(formData as PropertyDeal, selectedProperty, selectedClient, org, unitProperties, buyerClients);
                            }}
                            motivoSemProposta={!selectedProperty ? 'Selecione a unidade antes de gravar a proposta.'
                                : dirty ? 'Salve a negociação antes: a proposta gravada é a prova do que foi proposto.'
                                : null}
                            onNotify={(m, tipo) => (tipo === 'error' ? notifyError(m) : notifySuccess(m))}
                        />
                    )}

                    {activeTab === 'garantias' && (
                        linkedContract ? (
                            <RentalGuaranteePanel
                                contract={linkedContract}
                                onNotify={(msg, type) => {
                                    if (type === 'error') notifyError(msg);
                                    else { setSavedNotice(true); setTimeout(() => setSavedNotice(false), 3000); }
                                }}
                            />
                        ) : (
                            <div className="text-center py-12">
                                <ShieldCheck className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                <h3 className="text-lg font-bold text-gray-900 mb-2">Contrato ainda não gerado</h3>
                                <p className="text-sm text-gray-500 max-w-md mx-auto">
                                    A garantia locatícia é vinculada ao contrato — vigência, valor do
                                    aluguel e as regras da Lei 8.245/91 saem dele. Gere o contrato na
                                    aba Contrato para cadastrar a garantia.
                                </p>
                            </div>
                        )
                    )}

                    {/* ══════════════════════════════════════════
                        ABA 5 — CONTRATO & ASSINATURA
                    ══════════════════════════════════════════ */}
                    {activeTab === 'contrato' && (
                        <div className="space-y-8">
                            {/* Sub-abas — só locação com contrato gerado. Renovar e
                                reajustar NÃO moram aqui (plano 2026-11-25-renovacoes-e-
                                reajustes-um-lugar): ficam em Gestão de Unidades ›
                                Renovações / Reajustes; aqui só a situação, só leitura. */}
                            {/* Trilho em card branco (§19.1) — sobre o fundo cinza da
                                página um trilho bg-gray-50 solto perderia definição. */}
                            {formData.type === 'RENTAL' && linkedContract && (
                                <div className="flex flex-wrap items-center bg-white p-1 rounded-[10px] border border-gray-200 shadow-sm gap-1 w-fit">
                                    {([
                                        { id: 'dados', label: 'Dados do contrato' },
                                        { id: 'documentos', label: 'Documentos' },
                                    ] as const).map(sub => (
                                        <button
                                            key={sub.id}
                                            type="button"
                                            onClick={() => setContratoSubTab(sub.id)}
                                            className={`px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
                                                contratoSubTab === sub.id
                                                    ? 'bg-blue-50 text-blue-600'
                                                    : 'text-gray-700 hover:text-gray-900'
                                            }`}
                                        >
                                            {sub.label}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {formData.type === 'RENTAL' && linkedContract && contratoSubTab === 'dados' && (
                                <SituacaoDaVigencia contract={linkedContract} onIrPara={onIrParaLocacoes} onSituacao={setRenovacaoDoContrato} />
                            )}

                            {formData.type === 'RENTAL' && linkedContract && contratoSubTab === 'documentos' && (
                                <div className="space-y-4">
                                    {/* Quem já está vendo as versões precisa poder gerar uma
                                        nova sem voltar para a sub-aba de dados. */}
                                    {emitDocumentActions}
                                    <DocumentVersionsPanel
                                        key={`docs-${docsRefreshKey}`}
                                        ownerType="CONTRACT"
                                        ownerId={linkedContract.id}
                                        contractId={linkedContract.id}
                                        organizationId={linkedContract.organization_id}
                                        label={`Contrato ${linkedContract.number}`}
                                        onNotify={(msg, type) => (type === 'error' ? setContractError(msg) : setContractError(null))}
                                    />
                                </div>
                            )}

                            {(formData.type !== 'RENTAL' || !linkedContract || contratoSubTab === 'dados') && (
                            <>
                            {/* Nº Contrato + Etapa lado a lado */}
                            <div className="grid grid-cols-12 gap-8">
                                <div className="col-span-12 lg:col-span-5 space-y-6">
                                    <div className="space-y-2">
                                        <label className="text-xs font-semibold text-slate-500">
                                            {formData.type === 'SALE' ? 'Nº Contrato de Compra e Venda' :
                                                formData.type === 'RENTAL' ? 'Nº Contrato de Locação' : 'Nº Contrato de Prestação de Serviço'}
                                        </label>
                                        {/* Dois estados, porque são DUAS coisas diferentes:
                                            • sem contrato gerado → `contract_number` é o
                                              pré-preenchimento manual (texto livre) que
                                              `createFromDeal` usa se estiver preenchido;
                                            • com contrato gerado → o número que vale é o do
                                              contrato (`linkedContract.number`). Editar o
                                              pré-preenchimento aqui não faria mais nada, e era
                                              exatamente neste campo que o usuário procurava o
                                              botão de regerar e não achava (relato 2026-08-31). */}
                                        <div className="relative group">
                                            <FileText className="absolute left-6 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                                            {linkedContract ? (
                                                <>
                                                    <input
                                                        type="text"
                                                        readOnly
                                                        value={linkedContract.number ?? ''}
                                                        className="w-full h-9 pl-9 pr-12 bg-white border border-gray-300 rounded-[6px] text-sm font-mono text-gray-600 outline-none enabled:hover:border-gray-400 read-only:bg-gray-50"
                                                    />
                                                    <div className="absolute right-2 top-1/2 -translate-y-1/2">
                                                        <ActionIconButton
                                                            kind="settings"
                                                            icon={isRegeneratingNumber ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                                            title={numberLockReason ?? 'Regerar número pela máscara atual'}
                                                            disabled={!!numberLockReason || isRegeneratingNumber}
                                                            onClick={handleRegenerateContractNumber}
                                                        />
                                                    </div>
                                                </>
                                            ) : (
                                                <input
                                                    type="text"
                                                    value={formData.contract_number || ''}
                                                    onChange={(e) => setFormData({ ...formData, contract_number: e.target.value })}
                                                    className="w-full h-9 pl-9 pr-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                    placeholder={formData.type === 'SALE' ? 'Ex: CV-2026-001' : formData.type === 'RENTAL' ? 'Ex: CL-2026-001' : 'Ex: CPS-2026-001'}
                                                />
                                            )}
                                        </div>
                                        <p className="text-xs text-gray-400">
                                            {linkedContract
                                                ? (numberLockReason ?? 'Gerado pela máscara em Configurações do Sistema › Nomenclatura.')
                                                : formData.type === 'SALE'
                                                    ? 'O contrato e o número são gerados ao salvar a negociação na etapa Contrato, pela máscara em Configurações do Sistema › Nomenclatura. Preencha só para forçar um número específico.'
                                                    : 'O número é gerado ao criar o contrato, pela máscara em Configurações do Sistema › Nomenclatura. Preencha só para forçar um número específico.'}
                                        </p>
                                    </div>

                                    {/* Vigência da locação — mora AQUI, na aba Contrato, junto do
                                        número: é dado do contrato, não da negociação. (Nasceu na aba
                                        Cliente, ao lado da competência do aluguel, e ninguém achava.)
                                        Sem `end_date` o contrato gerado não tem fim de vigência: as
                                        parcelas caem no fallback de 12 ciclos, nada entra na fila de
                                        Renovações e nenhum alerta de vencimento dispara.
                                        Ver contractService.createFromDeal. */}
                                    {formData.type === 'RENTAL' && (
                                        <div className="space-y-6">
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <label className="text-xs font-semibold text-slate-500">
                                                        {renovacaoDoContrato?.renovado ? 'Início da Vigência original' : 'Início da Vigência'}
                                                    </label>
                                                    <input
                                                        type="date"
                                                        value={formData.date || ''}
                                                        onFocus={() => {
                                                            prazoVigenciaAoFocarInicio.current =
                                                                mesesDaVigencia((formData.date || '').slice(0, 10), formData.end_date || '');
                                                        }}
                                                        onChange={(e) => {
                                                            // Fim acompanha o Início (decisão do usuário, 23/11/2026):
                                                            // se o fim era início + N meses, continua sendo N meses.
                                                            // Fim digitado à mão (não fecha meses inteiros) não é tocado.
                                                            const novo = e.target.value;
                                                            const prazo = prazoVigenciaAoFocarInicio.current;
                                                            const anoCompleto = Number(novo.slice(0, 4)) >= 1900;
                                                            setFormData({
                                                                ...formData,
                                                                date: novo,
                                                                ...(prazo && anoCompleto ? { end_date: fimDaVigencia(novo, prazo) } : {}),
                                                            });
                                                        }}
                                                        className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                    />
                                                </div>

                                                {/* Fim da Vigência = Início + prazo em meses − 1 dia
                                                    (fimDaVigencia). O prazo não é gravado: deriva das duas
                                                    datas (mesesDaVigencia), e fica vazio quando o fim foi
                                                    digitado à mão fora de meses inteiros. */}
                                                {(() => {
                                                    const inicio = (formData.date || '').slice(0, 10);
                                                    const semInicio = Number(inicio.slice(0, 4)) < 1900 || !inicio;
                                                    const motivoSemInicio = semInicio ? 'Preencha o Início da Vigência para calcular o fim pelo prazo.' : undefined;
                                                    const prazoAtual = mesesDaVigencia(inicio, formData.end_date || '');
                                                    const aplicarPrazo = (meses: number) =>
                                                        setFormData(prev => ({ ...prev, end_date: fimDaVigencia((prev.date || '').slice(0, 10), meses) }));
                                                    return (
                                                        <div className="space-y-2">
                                                            <div className="flex items-center justify-between px-1">
                                                                <label htmlFor="deal-fim-vigencia" className="text-xs font-semibold text-slate-500">
                                                                    {renovacaoDoContrato?.renovado ? 'Fim da Vigência original' : 'Fim da Vigência'}
                                                                </label>
                                                                <div className="flex items-center gap-2 text-xs" title={motivoSemInicio}>
                                                                    {[12, 24, 30, 36].map(n => (
                                                                        <button
                                                                            key={n}
                                                                            type="button"
                                                                            disabled={semInicio}
                                                                            aria-label={`Prazo de ${n} meses`}
                                                                            onClick={() => { setPrazoVigenciaDraft(null); aplicarPrazo(n); }}
                                                                            className={`font-medium disabled:text-gray-400 disabled:cursor-not-allowed ${prazoAtual === n ? 'text-blue-700 underline underline-offset-2' : 'text-blue-600 hover:text-blue-700'}`}
                                                                        >
                                                                            {n} meses
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <div className="relative w-32 shrink-0" title={motivoSemInicio}>
                                                                    <input
                                                                        type="number"
                                                                        min={1}
                                                                        step={1}
                                                                        inputMode="numeric"
                                                                        aria-label="Prazo da vigência em meses"
                                                                        placeholder="Prazo"
                                                                        disabled={semInicio}
                                                                        value={prazoVigenciaDraft ?? (prazoAtual ?? '')}
                                                                        onChange={(e) => {
                                                                            setPrazoVigenciaDraft(e.target.value);
                                                                            const meses = Math.floor(Number(e.target.value));
                                                                            if (meses >= 1) aplicarPrazo(meses);
                                                                        }}
                                                                        onBlur={() => setPrazoVigenciaDraft(null)}
                                                                        className="w-full h-9 pl-3 pr-14 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all disabled:bg-gray-50 disabled:cursor-not-allowed enabled:hover:border-gray-400"
                                                                    />
                                                                    <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 pointer-events-none">meses</span>
                                                                </div>
                                                                <input
                                                                    id="deal-fim-vigencia"
                                                                    type="date"
                                                                    value={formData.end_date || ''}
                                                                    onChange={(e) => { setPrazoVigenciaDraft(null); setFormData({ ...formData, end_date: e.target.value }); }}
                                                                    className="flex-1 min-w-0 h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                            {renovacaoDoContrato?.renovado && (
                                                <p className="text-xs text-gray-500 px-1">
                                                    Período original desta negociação. O contrato foi prorrogado
                                                    {renovacaoDoContrato.fimAtual ? ` até ${renovacaoDoContrato.fimAtual.slice(0, 10).split('-').reverse().join('/')}` : ''}
                                                    {renovacaoDoContrato.por ? ` (${renovacaoDoContrato.por})` : ''}: a vigência atual é a da linha acima, e as
                                                    renovações ficam em Gestão de Unidades › Renovações.
                                                </p>
                                            )}

                                            {formData.end_date && formData.date && formData.end_date <= formData.date && (
                                                <p className="text-xs font-normal text-red-600 px-1">
                                                    O fim da vigência deve ser posterior ao início.
                                                </p>
                                            )}

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                {/* Este campo fica ao lado do Índice de Reajuste e é lido
                                                    como a periodicidade DO REAJUSTE — foi o que aconteceu
                                                    na prática (IPCA anual ⇒ "Anual"), e a geração de
                                                    parcelas passou a sair de ano em ano. O rótulo agora
                                                    diz o que ele é, e a cobrança do aluguel não depende
                                                    mais dele: quem manda é o Nº de Parcelas da aba Forma
                                                    de Pagamento, com cadência mensal. */}
                                                <div className="space-y-2">
                                                    <label className="text-xs font-semibold text-slate-500">Periodicidade do Reajuste</label>
                                                    <select
                                                        value={formData.billing_cycle || 'Anual'}
                                                        onChange={(e) => setFormData({ ...formData, billing_cycle: e.target.value as PropertyDeal['billing_cycle'] })}
                                                        className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                                    >
                                                        <option value="Mensal">Mensal</option>
                                                        <option value="Bimestral">Bimestral</option>
                                                        <option value="Trimestral">Trimestral</option>
                                                        <option value="Semestral">Semestral</option>
                                                        <option value="Anual">Anual</option>
                                                    </select>
                                                    <p className="text-xs text-gray-500 px-1">
                                                        De quanto em quanto tempo o índice é aplicado (vazio = Anual). Não define
                                                        as parcelas: o aluguel é cobrado mensalmente, na
                                                        quantidade do campo Número de Parcelas.
                                                    </p>
                                                </div>

                                                <div className="space-y-2">
                                                    <label className="text-xs font-semibold text-slate-500">Índice de Reajuste</label>
                                                    <select
                                                        value={formData.reajuste_index || 'IGP-M'}
                                                        onChange={(e) => setFormData({ ...formData, reajuste_index: e.target.value })}
                                                        className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all cursor-pointer enabled:hover:border-gray-400"
                                                    >
                                                        <option value="IGP-M">IGP-M</option>
                                                        <option value="IPCA">IPCA</option>
                                                        <option value="INCC">INCC</option>
                                                        <option value="INCC-M">INCC-M</option>
                                                        <option value="CUB">CUB</option>
                                                        <option value="OUTROS">Outros</option>
                                                    </select>
                                                </div>
                                            </div>
                                            <p className="text-xs font-normal text-gray-500 px-1">
                                                O reajuste é decidido em Locações › Reajustes, no aniversário do contrato. O índice
                                                precisa estar cadastrado em Configurações do Sistema › Índices de Reajuste.
                                            </p>

                                            {/* Aviso de reajuste — por contrato (padrão da organização em
                                                Configurações › Índices de Reajuste). Grava direto no contrato ao
                                                sair do campo, como o número do contrato: é dado do contrato, que
                                                a negociação não guarda (decisão do usuário, 24/11/2026). */}
                                            {linkedContract && (() => {
                                                const salvo = linkedContract.reajuste_aviso_dias ?? null;
                                                const texto = avisoReajusteDraft ?? (salvo == null ? '' : String(salvo));
                                                const gravarAviso = async () => {
                                                    if (avisoReajusteDraft == null) return;
                                                    const bruto = avisoReajusteDraft.trim();
                                                    const dias = bruto === '' ? null : Math.floor(Number(bruto));
                                                    if (dias != null && (!Number.isFinite(dias) || dias < 0 || dias > 365)) {
                                                        notifyError('O aviso de reajuste deve ficar entre 0 e 365 dias (vazio = padrão da organização).');
                                                        return;
                                                    }
                                                    setAvisoReajusteDraft(null);
                                                    if (dias === salvo) return;
                                                    try {
                                                        await contractService.updateContract(linkedContract.id, { reajuste_aviso_dias: dias });
                                                        setLinkedContract(prev => (prev ? { ...prev, reajuste_aviso_dias: dias } : prev));
                                                        notifySuccess(dias == null ? 'Aviso de reajuste: padrão da organização.' : `Aviso de reajuste: ${dias} dia(s) antes.`);
                                                    } catch (err) {
                                                        notifyError(`Não foi possível gravar o aviso de reajuste: ${err instanceof Error ? err.message : 'erro desconhecido'}`);
                                                    }
                                                };
                                                return (
                                                    <div className="space-y-1.5">
                                                        <label htmlFor="deal-aviso-reajuste" className="block text-xs font-semibold text-slate-500">Avisar antes do reajuste</label>
                                                        <div className="relative w-40">
                                                            <input
                                                                id="deal-aviso-reajuste"
                                                                type="number" min={0} max={365} step={1} inputMode="numeric"
                                                                placeholder="Padrão"
                                                                value={texto}
                                                                onChange={(e) => setAvisoReajusteDraft(e.target.value)}
                                                                onBlur={gravarAviso}
                                                                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                                                className="w-full h-9 pl-3 pr-12 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                                            />
                                                            <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 pointer-events-none">dias</span>
                                                        </div>
                                                        <p className="text-xs text-gray-500 px-1">
                                                            Gravado no contrato ao sair do campo. Vazio = padrão da organização
                                                            (Configurações do Sistema › Índices de Reajuste), ou 30 dias.
                                                        </p>
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    )}

                                    {/* Ponte → Contrato formal (Venda ou Locação, negociação já salva) */}
                                    {canGenerateContract && formData.id && (
                                        <div className="space-y-2">
                                            <label className="text-xs font-semibold text-slate-500">
                                                {formData.type === 'RENTAL' ? 'Contrato de Locação' : 'Contrato de Venda'}
                                            </label>
                                            {linkedContract ? (
                                                <div className="p-5 bg-emerald-50 rounded-[10px] border border-emerald-100 flex gap-4 items-start">
                                                    <Check className="w-6 h-6 text-emerald-500 shrink-0 mt-0.5" />
                                                    <div className="min-w-0 space-y-3">
                                                        <div>
                                                            <p className="text-sm font-bold text-emerald-800 mb-1">Contrato Gerado</p>
                                                            <p className="text-xs text-emerald-700 leading-relaxed">
                                                                {formData.type === 'RENTAL'
                                                                    ? <>Contrato recorrente mensal, disponível no <span className="font-bold">Portal do Cliente</span> (categoria Locação).</>
                                                                    : <>Disponível em <span className="font-bold">Vendas de Ativos → Contratos</span> e no Portal do Cliente.</>}
                                                            </p>
                                                            {/* Número como CAMPO rotulado (não texto corrido com um
                                                                ícone ao lado): escondido no meio da frase, o botão de
                                                                regerar não era encontrado — relato do usuário, 2026-08-31. */}
                                                            <div className="space-y-1 mt-3">
                                                                <label className="text-xs font-semibold text-emerald-800">Número do Contrato</label>
                                                                <div className="relative max-w-xs">
                                                                    <input
                                                                        type="text"
                                                                        readOnly
                                                                        value={linkedContract.number ?? ''}
                                                                        className="w-full h-9 pl-3 pr-12 bg-white border border-emerald-200 rounded-[6px] text-sm font-mono text-gray-600 outline-none read-only:bg-gray-50"
                                                                    />
                                                                    <div className="absolute right-2 top-1/2 -translate-y-1/2">
                                                                        <ActionIconButton
                                                                            kind="settings"
                                                                            icon={isRegeneratingNumber ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                                                            title={numberLockReason ?? 'Regerar número pela máscara atual'}
                                                                            disabled={!!numberLockReason || isRegeneratingNumber}
                                                                            onClick={handleRegenerateContractNumber}
                                                                        />
                                                                    </div>
                                                                </div>
                                                                <p className="text-xs text-emerald-700">
                                                                    Status: {linkedContract.status}
                                                                    {numberLockReason ? ` · ${numberLockReason}` : ''}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        {/* O registro do contrato existe, mas o DOCUMENTO não — é
                                                            aqui que a minuta é gerada a partir de um modelo .docx. */}
                                                        {emitDocumentActions}
                                                    </div>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={handleGenerateContract}
                                                    disabled={generatingContract || !!motivoContratoNaoConferido}
                                                    title={motivoContratoNaoConferido ?? undefined}
                                                    className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
                                                >
                                                    <FileText className="w-5 h-5" />
                                                    <span>{generatingContract ? 'Gerando…' : formData.type === 'RENTAL' ? 'Gerar Contrato de Locação' : 'Gerar Contrato de Venda'}</span>
                                                </button>
                                            )}
                                            {contractError && (
                                                <p className="text-xs font-normal text-red-600 px-1 flex items-center gap-1">
                                                    <AlertCircle className="w-3 h-3" /> {contractError}
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    <div className="p-6 bg-amber-50 rounded-[10px] border border-amber-100 flex gap-4">
                                        <AlertCircle className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-sm font-bold text-amber-800 mb-1">Aviso de Disponibilidade</p>
                                            <p className="text-xs text-amber-700 leading-relaxed">
                                                O status "{formData.type === 'RENTAL' ? 'Alugado' : 'Vendido'}" altera automaticamente a visibilidade do ativo no catálogo público.
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="col-span-12 lg:col-span-7 space-y-4">
                                    <label className="text-xs font-semibold text-slate-500 block">Etapa da Negociação</label>
                                    <DealWorkflowBar
                                        currentStatus={(formData.status as DealWorkflowStatus) || 'IN_NEGOTIATION'}
                                        deal={formData}
                                        organizationId={formData.organization_id || organizationId}
                                        onTransition={(to, meta) => {
                                            const updates: Partial<typeof formData> = { status: to };
                                            if (to === 'CANCELLED' && meta?.reason) {
                                                updates.cancellation_reason = meta.reason;
                                                updates.cancellation_date = new Date().toISOString();
                                                updates.cancellation_refund_amount = meta.refundAmount || 0;
                                                const distratNotes = `[DISTRATO ${new Date().toLocaleDateString('pt-BR')}] Motivo: ${meta.reason}${meta.refundAmount ? ` | Devolução: R$ ${meta.refundAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''}`;
                                                updates.notes = formData.notes ? `${formData.notes}\n${distratNotes}` : distratNotes;
                                            }
                                            setFormData({ ...formData, ...updates });
                                        }}
                                    />
                                    {(formData.payment_method === 'INSTALLMENTS' || formData.payment_method === 'FINANCING') && (
                                        <p className="text-xs font-normal text-gray-500 px-1 flex items-center gap-1">
                                            <AlertCircle className="w-3 h-3" /> Status "{formData.type === 'RENTAL' ? 'Alugado' : 'Concluído'}" será ativado automaticamente após a baixa da última parcela.
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Assinatura Eletrônica */}
                            {formData.id && ['WAITING_PAYMENT', 'CONTRATO', 'ASSINATURA'].includes(formData.status || '') && (
                                <DealSignaturePanel
                                    deal={formData}
                                    client={selectedClient}
                                    clients={isMultiBuyer ? buyerClients : undefined}
                                    organizationId={formData.organization_id || organizationId || ''}
                                    contrato={linkedContract ? { id: linkedContract.id, organization_id: linkedContract.organization_id, number: linkedContract.number } : null}
                                    onGerarDocumento={linkedContract ? () => setEmitOpen(true) : undefined}
                                    versoesRefreshKey={docsRefreshKey}
                                    onNotify={(m, tipo) => (tipo === 'error' ? notifyError(m) : notifySuccess(m))}
                                    onStatusChange={(sigStatus: 'PENDING' | 'SIGNED') => {
                                        // O painel lê o status da assinatura de fora (provedor) — é fato, não edição.
                                        ajustarDoSistema(prev => ({ ...prev, signature_status: sigStatus }));
                                        if (sigStatus === 'SIGNED' && formData.status === 'ASSINATURA') {
                                            confirm({
                                                title: 'Contrato assinado!',
                                                message: `Deseja avançar a negociação para ${formData.type === 'RENTAL' ? 'Alugado' : 'Concluído'}?`,
                                                variant: 'default',
                                                confirmLabel: 'Avançar',
                                            }).then(ok => {
                                                if (ok) setFormData(prev => ({ ...prev, signature_status: 'SIGNED', status: 'COMPLETED' }));
                                            });
                                        }
                                    }}
                                />
                            )}

                            {/* Observações */}
                            <div className="space-y-4">
                                <div className="flex items-center gap-2 text-blue-600">
                                    <FileText className="w-5 h-5" />
                                    <h3 className="text-sm font-bold text-gray-800">Observações da Negociação</h3>
                                </div>
                                <textarea
                                    value={formData.notes || ''}
                                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                    rows={4}
                                    placeholder="Descreva aqui detalhes das parcelas, garantias, taxas de transferência ou observações gerais do fechamento..."
                                    className="w-full p-3 bg-white border border-gray-300 rounded-[6px] outline-none text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all resize-none leading-relaxed enabled:hover:border-gray-400"
                                />
                            </div>
                            </>
                            )}
                        </div>
                    )}
                </form>

                {/* Rodapé — só na criação (modal). Em edição os botões moram no
                    cabeçalho da tela. §17: ação primária compacta (h-9, sentence
                    case, sem shadow-xl/ring/uppercase); secundárias no mesmo h-9. */}
                {!isEditMode && (
                    <div className="px-8 py-4 border-t border-gray-100 bg-white flex flex-wrap items-center justify-end gap-2 shrink-0">
                        {/* O aviso fixo "Aprovação sistêmica obrigatória…" saiu em 10/11/2026:
                            não estava ligado a regra nenhuma. A conferência real com o Plano de
                            vendas fica embaixo da tabela do plano (aba Financeiro). */}
                        {botoesDeAcao}
                    </div>
                )}

                {/* Aviso padrão de salvamento (toast) — mesmo padrão visual do
                    toast de sucesso dos módulos (fixo, canto inferior direito). */}
                {savedNotice && (
                    <div className="fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-[10px] shadow-xl text-sm font-medium bg-emerald-600 text-white animate-in slide-in-from-bottom-4 duration-300">
                        <Check className="w-5 h-5 shrink-0" />
                        Negociação salva com sucesso!
                    </div>
                )}

                {successNotice && (
                    <div className="fixed bottom-6 right-6 z-[300] flex items-start gap-3 px-5 py-4 rounded-[10px] shadow-xl text-sm font-medium bg-emerald-600 text-white max-w-md animate-in slide-in-from-bottom-4 duration-300">
                        <Check className="w-4 h-4 shrink-0 mt-0.5" />
                        {successNotice}
                    </div>
                )}

                {/* Formulário de um bloco do Plano de Pagamento (§REGRA #4: painel
                    lateral, não modal). É AQUI que o trio parcela × nº × subtotal
                    vive, com o seletor de qual dos três o sistema calcula — solto
                    na aba ele competia com a lista do plano e os dois números
                    podiam se contradizer. */}
                <Sheet open={blocoSheetOpen} onClose={fecharGaveta} size="md">
                    <SheetHeader onClose={fecharGaveta}>
                        <SheetTitle>{editandoSerie ? 'Forma de pagamento da série' : blocoEditandoIdx === null ? 'Adicionar pagamento' : 'Editar pagamento'}</SheetTitle>
                        <SheetDescription>
                            {editandoSerie
                                ? 'Vale para todas as parcelas da série. Nº, periodicidade e 1º vencimento se editam na própria linha; o valor é calculado para fechar o total.'
                                : saldoPlano > 0
                                ? `Faltam ${fmtMoeda(saldoPlano)} para fechar o Valor Total do Contrato.`
                                : saldoPlano < 0
                                    ? `O plano já excede o total em ${fmtMoeda(Math.abs(saldoPlano))}.`
                                    : 'O plano já fecha o Valor Total do Contrato.'}
                        </SheetDescription>
                    </SheetHeader>
                    <SheetPanel className="p-6 space-y-4">
                        {!editandoSerie && (<>
                        <div className="space-y-2">
                            <label htmlFor="bloco-tipo" className="text-xs font-semibold text-slate-500">Tipo de pagamento</label>
                            <select
                                id="bloco-tipo"
                                value={blocoForm.tipo}
                                onChange={(e) => setBlocoForm(prev => ({ ...prev, tipo: e.target.value }))}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer enabled:hover:border-gray-400"
                            >
                                {tiposDisponiveis.map(t => (
                                    <option key={t.id} value={t.code}>{t.name}</option>
                                ))}
                            </select>
                            <span className="block text-xs text-gray-500 px-1">
                                {geraSerie
                                    ? `Gera uma série: uma parcela a cada ${intervaloDoTipo} ${intervaloDoTipo === 1 ? 'mês' : 'meses'}.`
                                    : 'Pagamento único.'}
                            </span>
                        </div>

                        {geraSerie && (
                            <div className="flex flex-wrap items-center gap-3">
                                <span id="bloco-calcular" className="text-xs font-semibold text-slate-500">Calcular automaticamente</span>
                                <div role="group" aria-labelledby="bloco-calcular" className="flex items-center bg-white p-1 rounded-[10px] border border-gray-200 shadow-sm gap-1 w-fit">
                                    {([
                                        { id: 'PARCELA' as const, label: rotuloParcela },
                                        { id: 'NUMERO' as const, label: 'Nº de parcelas' },
                                        { id: 'SUBTOTAL' as const, label: 'Subtotal' },
                                    ]).map(op => (
                                        <button
                                            key={op.id}
                                            type="button"
                                            onClick={() => { setCampoDerivado(op.id); setBlocoForm(prev => recalcularBloco(prev, op.id)); }}
                                            aria-pressed={campoDerivado === op.id}
                                            className={`h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${campoDerivado === op.id ? 'bg-blue-50 text-blue-600' : 'text-gray-700 hover:text-gray-900'}`}
                                        >
                                            {op.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className={geraSerie ? 'grid grid-cols-3 gap-4' : 'grid grid-cols-1 gap-4'}>
                            <div className="space-y-2">
                                <label htmlFor="bloco-valor" className="text-xs font-semibold text-slate-500">
                                    {geraSerie ? (formData.type === 'RENTAL' ? 'Valor mensal' : 'Valor da parcela') : 'Valor'}
                                </label>
                                <div className="relative">
                                    <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-normal text-gray-500">R$</span>
                                    <MoneyCentsInput
                                        id="bloco-valor"
                                        readOnly={geraSerie && campoDerivado === 'PARCELA'}
                                        value={blocoForm.valorParcela}
                                        onChange={(v) => setBlocoForm(prev => recalcularBloco({ ...prev, valorParcela: v }, campoDerivado))}
                                        className={`w-full h-9 pl-9 pr-3 border border-gray-300 rounded-[6px] text-sm font-medium outline-none transition-all ${geraSerie && campoDerivado === 'PARCELA'
                                            ? 'bg-white text-gray-800 cursor-default'
                                            : 'bg-white text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'} enabled:hover:border-gray-400 read-only:bg-gray-50`}
                                        placeholder="0,00"
                                    />
                                </div>
                            </div>

                            {geraSerie && (
                                <>
                                    <div className="space-y-2">
                                        <label htmlFor="bloco-quantidade" className="text-xs font-semibold text-slate-500">Nº de parcelas</label>
                                        <input
                                            id="bloco-quantidade"
                                            type="number"
                                            min="1"
                                            step="1"
                                            readOnly={campoDerivado === 'NUMERO'}
                                            value={blocoForm.quantidade}
                                            onChange={(e) => setBlocoForm(prev => recalcularBloco({ ...prev, quantidade: e.target.value }, campoDerivado))}
                                            className={`w-full h-9 px-3 border border-gray-300 rounded-[6px] text-sm font-medium outline-none transition-all ${campoDerivado === 'NUMERO'
                                                ? 'bg-white text-gray-800 cursor-default'
                                                : 'bg-white text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'} enabled:hover:border-gray-400 read-only:bg-gray-50`}
                                            placeholder="12"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label htmlFor="bloco-subtotal" className="text-xs font-semibold text-slate-500">Subtotal do bloco</label>
                                        <div className="relative">
                                            <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-normal text-gray-500">R$</span>
                                            <MoneyCentsInput
                                                id="bloco-subtotal"
                                                readOnly={campoDerivado === 'SUBTOTAL'}
                                                value={blocoForm.subtotal}
                                                onChange={(v) => setBlocoForm(prev => recalcularBloco({ ...prev, subtotal: v }, campoDerivado))}
                                                className={`w-full h-9 pl-9 pr-3 border border-gray-300 rounded-[6px] text-sm font-medium outline-none transition-all ${campoDerivado === 'SUBTOTAL'
                                                    ? 'bg-white text-gray-800 cursor-default'
                                                    : 'bg-white text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'} enabled:hover:border-gray-400 read-only:bg-gray-50`}
                                                placeholder="0,00"
                                            />
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Sobra do arredondamento: nº é inteiro, a divisão raramente
                            fecha. Dizemos o quanto falta em vez de reescrever um valor
                            que o usuário digitou. */}
                        {geraSerie && campoDerivado === 'NUMERO' && Math.abs(sobraDoBloco) >= 0.01 && (
                            <span className="block text-xs text-gray-500 px-1">
                                {Math.max(0, Math.floor(Number(blocoForm.quantidade) || 0))} × {fmtMoeda(parseFloat(blocoForm.valorParcela) || 0)} = {fmtMoeda((parseFloat(blocoForm.valorParcela) || 0) * Math.max(0, Math.floor(Number(blocoForm.quantidade) || 0)))} · {sobraDoBloco > 0 ? 'faltam' : 'sobram'} {fmtMoeda(Math.abs(sobraDoBloco))} para o subtotal
                            </span>
                        )}

                        {blocoForm.tipo === 'SINAL' ? (
                            <div className="space-y-2">
                                <span className="block text-xs font-semibold text-slate-500">Vencimento</span>
                                <p className="text-sm font-normal text-gray-700">{fmtDateBR(formData.date) || '—'}</p>
                                <span className="block text-xs text-gray-500 px-1">
                                    O sinal vence na Data Efetiva da negociação — a data que a proposta imprime na linha "Entrada". Para mudar, feche esta gaveta e altere a Data Efetiva nas condições da aba Financeiro.
                                </span>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <label htmlFor="bloco-vencimento" className="text-xs font-semibold text-slate-500">
                                    {geraSerie ? 'Vencimento da 1ª parcela' : 'Vencimento'}
                                </label>
                                <input
                                    id="bloco-vencimento"
                                    type="date"
                                    value={blocoForm.primeiroVencimento}
                                    onChange={(e) => setBlocoForm(prev => ({ ...prev, primeiroVencimento: e.target.value }))}
                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                />
                            </div>
                        )}
                        </>)}

                        <div className="space-y-2">
                            <label htmlFor="bloco-forma" className="text-xs font-semibold text-slate-500">Forma de pagamento (opcional)</label>
                            <select
                                id="bloco-forma"
                                value={blocoForm.paymentType}
                                onChange={(e) => setBlocoForm(prev => ({ ...prev, paymentType: e.target.value as typeof prev.paymentType }))}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer enabled:hover:border-gray-400"
                            >
                                <option value="">Não informada</option>
                                <option value="PIX">PIX</option>
                                <option value="TED">TED</option>
                                <option value="DINHEIRO">Dinheiro</option>
                                <option value="CHEQUE">Cheque</option>
                                <option value="PERMUTA">Permuta</option>
                            </select>
                        </div>

                        <div className="space-y-2">
                            <label htmlFor="bloco-descricao" className="text-xs font-semibold text-slate-500">Descrição (opcional)</label>
                            <input
                                id="bloco-descricao"
                                type="text"
                                value={blocoForm.notes}
                                onChange={(e) => setBlocoForm(prev => ({ ...prev, notes: e.target.value }))}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                placeholder="Ex: entrada em dinheiro, parcelas em cheque, nas chaves"
                            />
                        </div>
                    </SheetPanel>
                    <SheetFooter>
                        <button
                            type="button"
                            onClick={fecharGaveta}
                            className="h-9 px-3.5 rounded-[6px] text-sm font-medium bg-gray-50 text-gray-600 hover:bg-gray-100 transition-all"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={salvarBloco}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95"
                        >
                            <Check className="w-[15px] h-[15px]" />
                            {editandoSerie ? 'Aplicar à série' : blocoEditandoIdx === null ? 'Adicionar ao plano' : 'Salvar pagamento'}
                        </button>
                    </SheetFooter>
                </Sheet>

                {/* Toast de erro — §13 (vermelho = erro). Substitui os alert() nativos. */}
                {errorNotice && (
                    <div className="fixed bottom-6 right-6 z-[300] flex items-start gap-3 px-5 py-4 rounded-[10px] shadow-xl text-sm font-medium bg-red-600 text-white max-w-md animate-in slide-in-from-bottom-4 duration-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        {errorNotice}
                    </div>
                )}

                {/* Ações em lote sobre as parcelas selecionadas (§10). Uma barra
                    só: desde 2026-08-02 toda linha da tabela é cobrança real. */}
                {activeTab === 'parcelas' && selectedEntryIds.size > 0 && (
                    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[120] flex items-center gap-3 p-4 bg-blue-600 text-white rounded-[10px] shadow-lg shadow-blue-900/20">
                        <span className="flex-1 text-sm font-bold whitespace-nowrap">
                            {selectedEntryIds.size} parcela{selectedEntryIds.size !== 1 ? 's' : ''} selecionada{selectedEntryIds.size !== 1 ? 's' : ''}
                            <span className="ml-2 font-normal opacity-75">
                                · {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                                    contractEntries
                                        .filter(e => selectedEntryIds.has(e.id))
                                        .reduce((acc, e) => acc + (e.original_amount ?? e.amount), 0)
                                )}
                            </span>
                        </span>
                        <button
                            onClick={() => setShowEntryLoteModal(true)}
                            className="flex items-center gap-2 px-3 py-2 bg-white text-blue-700 rounded-[6px] font-bold text-button uppercase tracking-widest hover:bg-blue-50 transition-colors"
                        >
                            <Pencil className="w-3.5 h-3.5" />
                            Editar em Lote
                        </button>
                        <button
                            onClick={() => setSelectedEntryIds(new Set())}
                            className="flex items-center gap-2 px-3 py-2 bg-blue-500 rounded-[6px] font-bold text-button uppercase tracking-widest hover:bg-blue-400 transition-colors"
                        >
                            <X className="w-3.5 h-3.5" />
                            Desmarcar
                        </button>
                    </div>
                )}

                {showEntryLoteModal && (
                    <InstallmentLoteEditModal
                        installments={contractEntries
                            .filter(e => selectedEntryIds.has(e.id))
                            .map(e => ({
                                // O modal só lê a parcela para montar a prévia —
                                // mapear a parcela do contrato para o formato dele evita
                                // duplicar um modal idêntico só por causa do tipo.
                                id: e.id,
                                origem: e.__origem || 'Contrato',
                                dueDate: e.transaction_date.slice(0, 10),
                                value: e.amount,
                                originalValue: e.original_amount ?? e.amount,
                                discountType: (e.discount_type as 'VALUE' | 'PERCENT' | undefined) ?? undefined,
                                discountAmount: e.discount_amount ?? undefined,
                                installmentType: (e.installment_type as PaymentInstallment['installmentType']) ?? undefined,
                                paymentType: (e.payment_type as PaymentInstallment['paymentType']) ?? undefined,
                                status: 'PENDING',
                                description: e.description ?? '',
                            } as PaymentInstallment & { origem?: string }))}
                        installmentTypes={installmentTypeOptions}
                        clienteLabel={buyerNames || selectedClient?.name || ''}
                        costCenters={costCenters}
                        planoContas={planoContas}
                        onClose={() => setShowEntryLoteModal(false)}
                        onSave={applyBulkEntryEdit}
                    />
                )}

                {showGenerateModal && (
                    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
                        <div className="bg-white rounded-[10px] shadow-2xl w-full max-w-md flex flex-col max-h-[90vh]">
                            <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
                                <div>
                                    <h2 className="text-lg font-black text-gray-900">Gerar Parcelas</h2>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        Parcelas de valor igual, a partir do Valor e da Entrada.
                                    </p>
                                </div>
                                <button onClick={() => setShowGenerateModal(false)} className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 transition-colors">
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="overflow-y-auto flex-1 px-6 py-5 space-y-4">
                                {/* Alvo da geração. Desde 2026-08-02 a NEGOCIAÇÃO não tem
                                    parcelas: parcela é do CONTRATO. Aqui só se escolhe qual
                                    contrato (ou aditivo de prorrogação) vai faturar. */}
                                {generateTargets.length > 0 && (
                                    <div>
                                        <label className="text-xs font-semibold text-slate-500 mb-1 block">Gerar parcelas para</label>
                                        <select
                                            value={generateTarget}
                                            onChange={(e) => setGenerateTarget(e.target.value)}
                                            className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer enabled:hover:border-gray-400"
                                        >
                                            {generateTargets.map(t => (
                                                <option key={t.id} value={t.id}>
                                                    {t.label} · {fmtDateBR(t.fromDate)} a {fmtDateBR(t.toDate)}
                                                </option>
                                            ))}
                                        </select>
                                        <p className="text-xs text-gray-400 mt-1">
                                            {alvoSelecionado
                                                ? `Cobrança mensal no dia ${alvoSelecionado.contract.due_day ?? '—'}, a partir de ${fmtDateBR(alvoSelecionado.fromDate)}. Gerar de novo REFAZ a série: as parcelas previstas são recriadas com os valores atuais; as já pagas são mantidas.`
                                                : 'Escolha o contrato que vai faturar.'}
                                        </p>
                                    </div>
                                )}

                                {/* Conferência do que vai ser gerado. Os três valores são os
                                    campos da aba Financeiro — aqui só se lê, para o
                                    usuário não ter que confiar de memória no que digitou lá. */}
                                {/* Venda cobra pelo Plano de Pagamento (blocos da aba Financeiro), não
                                    por "mensal × nº": os cartões abaixo mostram o plano. Antes liam o
                                    espelho `installment_value`/`installments`, que num plano
                                    heterogêneo (entrada + série + chaves) fica vazio e mostrava "—". */}
                                {formData.type === 'SALE' && (() => {
                                    const parcelas = planoComoSchedule();
                                    const total = parcelas.reduce((soma, i) => soma + i.value, 0);
                                    return (
                                        <div className="space-y-2">
                                            <div className="grid grid-cols-2 gap-2">
                                                {[
                                                    { label: 'Parcelas do plano', value: parcelas.length > 0 ? String(parcelas.length) : '—' },
                                                    { label: 'Valor total', value: parcelas.length > 0 ? fmtMoeda(total) : '—' },
                                                ].map(c => (
                                                    <div key={c.label} className="p-3 bg-gray-50 rounded-[6px] border border-gray-100">
                                                        <p className="text-xs font-semibold text-slate-500">{c.label}</p>
                                                        <p className="text-sm font-medium text-gray-800 mt-0.5">{c.value}</p>
                                                    </div>
                                                ))}
                                            </div>
                                            <p className="text-xs text-gray-400">
                                                {parcelas.length > 0
                                                    ? 'Financeiro › Plano de pagamento — altere lá para gerar diferente. Gerar de novo REFAZ as parcelas previstas; as já pagas são mantidas.'
                                                    : 'O Plano de Pagamento está vazio — monte-o em Financeiro › Plano de pagamento (Adicionar pagamento) antes de gerar.'}
                                            </p>
                                        </div>
                                    );
                                })()}

                                {alvoSelecionado && formData.type !== 'SALE' && (() => {
                                    const { amount, maxCount, usouCampos } = geracaoContrato(alvoSelecionado);
                                    const n = maxCount ?? 0;
                                    const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
                                    return (
                                        <div className="space-y-2">
                                            <div className="grid grid-cols-3 gap-2">
                                                {[
                                                    { label: rotuloParcela, value: fmt(amount) },
                                                    { label: 'Nº de parcelas', value: n > 0 ? String(n) : 'Toda a vigência' },
                                                    { label: 'Valor total', value: n > 0 ? fmt(amount * n) : '—' },
                                                ].map(c => (
                                                    <div key={c.label} className="p-3 bg-gray-50 rounded-[6px] border border-gray-100">
                                                        <p className="text-xs font-semibold text-slate-500">{c.label}</p>
                                                        <p className="text-sm font-medium text-gray-800 mt-0.5">{c.value}</p>
                                                    </div>
                                                ))}
                                            </div>
                                            <p className="text-xs text-gray-400">
                                                {usouCampos
                                                    ? 'Valores da aba Financeiro — altere lá para gerar diferente.'
                                                    : `O ${rotuloParcela} está vazio na aba Financeiro; usando o valor cadastrado no contrato.`}
                                            </p>
                                        </div>
                                    );
                                })()}

                                {/* SEM CONTRATO — deixou de ser beco sem saída (10/08/2026).
                                    Os campos que ficavam aqui (Nº de Parcelas, Tipo de
                                    Pagamento) eram do gerador da NEGOCIAÇÃO, extinto em
                                    02/08: não alimentavam mais nada, e o botão do rodapé
                                    ficava desabilitado mandando "gerar o contrato primeiro"
                                    sem oferecer como. Agora o rodapé cria o contrato e
                                    emenda as parcelas, e este painel mostra o que vai ser
                                    criado. */}
                                {!alvoSelecionado && (() => {
                                    const mensal = Number(formData.installment_value) || 0;
                                    const parcelas = Math.floor(Number(formData.installments) || 0);
                                    const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
                                    return (
                                        <div className="space-y-4">
                                            {falhaAlvos ? (
                                                <div className="p-3 bg-amber-50 border border-amber-100 rounded-[6px] text-xs text-amber-800">
                                                    Não foi possível ler o contrato desta negociação: {falhaAlvos} Feche e reabra a
                                                    negociação; se persistir, o contrato precisa ser conferido em Comercial › Contratos
                                                    (gerar outro aqui poderia duplicar a cobrança).
                                                </div>
                                            ) : (
                                                <div className="p-3 bg-blue-50 border border-blue-100 rounded-[6px] text-xs text-blue-800">
                                                    Esta negociação ainda não tem contrato. A parcela é sempre do contrato, então
                                                    "Gerar contrato e parcelas" cria o contrato de
                                                    {formData.type === 'RENTAL' ? ' locação' : ' venda'} a partir desta negociação e,
                                                    na sequência, lança a série em Contas a Receber — sem passar pela aba Contrato.
                                                </div>
                                            )}

                                            {formData.type !== 'SALE' && (
                                                <>
                                                    <div className="grid grid-cols-3 gap-2">
                                                        {[
                                                            { label: rotuloParcela, value: mensal > 0 ? fmt(mensal) : '—' },
                                                            { label: 'Nº de parcelas', value: parcelas > 0 ? String(parcelas) : 'Toda a vigência' },
                                                            { label: 'Valor total', value: mensal > 0 && parcelas > 0 ? fmt(mensal * parcelas) : '—' },
                                                        ].map(c => (
                                                            <div key={c.label} className="p-3 bg-gray-50 rounded-[6px] border border-gray-100">
                                                                <p className="text-xs font-semibold text-slate-500">{c.label}</p>
                                                                <p className="text-sm font-medium text-gray-800 mt-0.5">{c.value}</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                    <p className="text-xs text-gray-400 -mt-2">
                                                        Valores da aba Financeiro — altere lá para gerar diferente.
                                                    </p>
                                                </>
                                            )}

                                            {/* Venda: as datas vêm do plano, linha a linha — a âncora
                                                é só da série recorrente (locação). */}
                                            {formData.type !== 'SALE' && (
                                            <div>
                                                <label className="text-xs font-semibold text-slate-500 mb-1 block">Data do 1º Pagamento</label>
                                                <input
                                                    type="date"
                                                    value={generateFirstDueDate}
                                                    onChange={(e) => setGenerateFirstDueDate(e.target.value)}
                                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                />
                                                <p className="text-xs text-gray-400 mt-1">
                                                    Ancora a série: a 1ª parcela cai exatamente neste dia, e o dia do mês das seguintes passa a ser o dela.
                                                </p>
                                            </div>
                                            )}

                                            {motivoSemContrato && (
                                                <p className="text-xs text-red-600 flex items-center gap-1">
                                                    <AlertCircle className="w-3 h-3 shrink-0" /> {motivoSemContrato}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })()}
                            </div>

                            {generateResult && (
                                <div className={`mx-6 mb-4 flex items-start gap-2 rounded-[6px] p-3 text-sm ${
                                    generateResult.ok
                                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                                        : 'bg-amber-50 border border-amber-200 text-amber-800'
                                }`}>
                                    {generateResult.ok
                                        ? <Check className="w-4 h-4 shrink-0 mt-0.5" />
                                        : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                                    <span>{generateResult.msg}</span>
                                </div>
                            )}

                            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
                                <button
                                    type="button"
                                    onClick={() => setShowGenerateModal(false)}
                                    className="px-4 py-2.5 text-sm font-bold text-gray-500 hover:text-gray-900 transition-colors"
                                >
                                    {generateResult?.ok ? 'Fechar' : 'Cancelar'}
                                </button>
                                {/* Sem contrato o botão não bloqueia mais: ele CRIA o contrato
                                    e gera as parcelas na sequência. Só fica desabilitado por
                                    falta de dado da negociação (motivoSemContrato) ou por
                                    falha de leitura do contrato existente (falhaAlvos) — aí
                                    gerar outro duplicaria a cobrança. */}
                                {(() => {
                                    const ocupado = loading || generatingContract;
                                    const travado = alvoSelecionado
                                        ? null
                                        : falhaAlvos
                                            ? 'Não foi possível ler o contrato desta negociação — confira em Comercial › Contratos antes de gerar.'
                                            : motivoSemContrato;
                                    const desabilitado = ocupado || !!travado;
                                    const rotulo = ocupado
                                        ? (generatingContract ? 'Gerando contrato...' : 'Gerando...')
                                        : alvoSelecionado ? 'Gerar no contrato' : 'Gerar contrato e parcelas';
                                    return (
                                        <button
                                            type="button"
                                            disabled={desabilitado}
                                            title={travado ?? undefined}
                                            onClick={() => (alvoSelecionado
                                                ? handleGenerateForContract(alvoSelecionado)
                                                : handleGerarContratoEParcelas())}
                                            className={`flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] text-[13px] font-medium text-white transition-all active:scale-95 ${desabilitado ? 'bg-gray-300 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}
                                        >
                                            {rotulo}
                                        </button>
                                    );
                                })()}
                            </div>
                        </div>
                    </div>
                )}

                {/* Emissão do documento do contrato. Painel lateral (UI_PATTERNS §3:
                    "Criar registro simples" → Sheet) — o EmitDocumentModal já é
                    Sheet-like. Contexto de locação (locador, unidades, garantia,
                    fiador) vem do rentalDocumentContextService; `persistVersion`
                    grava a minuta como versão rascunho antes de baixar. */}
                {emitOpen && linkedContract && (
                    <EmitDocumentModal
                        organizationId={linkedContract.organization_id || formData.organization_id || organizationId || ''}
                        contract={linkedContract}
                        organization={null}
                        loadContext={loadRentalDocContext}
                        persistVersion
                        lockClient
                        onVersionSaved={() => { setContratoSubTab('documentos'); setDocsRefreshKey(k => k + 1); }}
                        onManageTemplates={() => { setEmitOpen(false); setDocxManagerOpen(true); }}
                        onClose={() => setEmitOpen(false)}
                        notify={(msg, type) => setContractError(type === 'error' ? msg : null)}
                    />
                )}

                {/* "Modelos de documento" não é montado aqui: é tela, e troca o
                    conteúdo desta negociação no early return lá em cima. */}
            </div>
        </div>
    );
};

export default DealModal;
