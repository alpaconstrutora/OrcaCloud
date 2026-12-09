import { useApagarAviso } from '../hooks/useApagarAviso';
import React, { useState, useEffect } from 'react';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import CostCenterSelect from './CostCenterSelect';
import PlanoContasSelect from './PlanoContasSelect';
import { AlertCircle, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { payrollService, PayrollRun, PayrollRubric, PayrollEvent, PayrollResultWithEmployee } from '../services/payrollService';
import { payrollEngine } from '../services/payrollEngine';
import { computeDateRange } from '../lib/payrollUIHelpers';
import PayrollRunList from './PayrollRunList';
import PayrollRunDetail from './PayrollRunDetail';
import PayrollEventModal from './PayrollEventModal';
import PaystubModal from './PaystubModal';
import LaborAllocations from './LaborAllocations';
import { Employee } from '../services/laborService';
import { usePersistedState } from './ui/TableUtils';
import { useConfirm } from './ui/confirm';
import { useWritableOrganizations } from '../hooks/useOrgContext';

// ── Local types ────────────────────────────────────────────────────────────────
interface OrganizationItem {
    id: string;
    name: string;
}

/**
 * Abas da tela. Alocação por obra e rateio contábil só existem para alimentar o
 * fechamento da folha — eram um item separado no menu lateral até 2026-08-23.
 */
export type PayrollTab = 'ciclos' | 'alocacoes';

/** §20: título e subtítulo acompanham a aba ativa. */
const TAB_HEADERS: Record<PayrollTab, { titulo: string; subtitulo: string }> = {
    ciclos: {
        titulo: 'Gestão de Folha de Pagamento',
        subtitulo: 'Ciclos de folha, cálculo de INSS, FGTS e IRRF por período.',
    },
    alocacoes: {
        titulo: 'Alocações',
        subtitulo: 'Rateio do custo de cada colaborador por obra e por centro de custo.',
    },
};

const TABS: Array<{ id: PayrollTab; label: string }> = [
    { id: 'ciclos',    label: 'Ciclos de folha' },
    { id: 'alocacoes', label: 'Alocações' },
];

/** Item de cadastro contábil (Centro de Custo ou Plano de Contas). */
interface ClassificationItem {
    id: string;
    name: string;
    code?: string;
    /** Só Centro de Custo (`cost_centers_v2`): grupo do item, para o accordion do seletor. */
    parent_id?: string | null;
}


interface LaborPayrollProps {
    /** Org ativa no seletor global do topo; 'all' = todas as organizações. */
    orgId: string;
    /** Aba inicial — o menu lateral entra direto em Alocações por esta prop. */
    initialTab?: PayrollTab;
    /* Repassados para a aba Alocações, que trabalha sobre a mesma lista de
       colaboradores já carregada pelo módulo. */
    employees?: Employee[];
    onRefresh?: () => void;
}

const LaborPayroll: React.FC<LaborPayrollProps> = ({ orgId, initialTab = 'ciclos', employees = [], onRefresh }) => {
    const [activeTab, setActiveTab] = useState<PayrollTab>(initialTab);
    // Lote em "Todas": só as orgs em que o usuário é membro (ver runBulkPayroll).
    const writableOrgs = useWritableOrganizations();

    // O menu lateral navega trocando a prop, não remontando o componente.
    useEffect(() => { setActiveTab(initialTab); }, [initialTab]);
    // ── Data ──────────────────────────────────────────────────────────────────
    const [runs, setRuns]               = useState<PayrollRun[]>([]);
    const [rubrics, setRubrics]         = useState<PayrollRubric[]>([]);
    const [organizations, setOrganizations] = useState<OrganizationItem[]>([]);
    // Dimensões contábeis da folha — cadastros DIFERENTES entre si:
    // Centro de Custo (`cost_centers_v2`) e Plano de Contas (`plano_de_contas`).
    const [costCenters, setCostCenters] = useState<ClassificationItem[]>([]);
    const [planoContas, setPlanoContas] = useState<ClassificationItem[]>([]);
    const [results, setResults]         = useState<PayrollResultWithEmployee[]>([]);
    const [runEvents, setRunEvents]     = useState<PayrollEvent[]>([]);
    const [runTotals, setRunTotals]     = useState<Record<string, number>>({});

    // ── UI state ──────────────────────────────────────────────────────────────
    const [loading, setLoading]         = useState(true);
    const [executing, setExecuting]     = useState(false);
    const [loadError, setLoadError]     = useState<string | null>(null);
    const [resultsLoading, setResultsLoading] = useState(false);
    const [selectedRun, setSelectedRun] = useState<PayrollRun | null>(null);

    // ── Filter state (F2: sobrevive a navegação/reload) ─────────────────────────
    const [typeFilter, setTypeFilter]   = usePersistedState<string>('payrollRunList:type', 'all');
    const [monthFilter, setMonthFilter] = usePersistedState<string>('payrollRunList:month', 'all');
    const [yearFilter, setYearFilter]   = usePersistedState<string>('payrollRunList:year', new Date().getFullYear().toString());
    const [search, setSearch]           = usePersistedState<string>('payrollRunList:search', '');

    // ── Modal state ───────────────────────────────────────────────────────────
    const [showNewRunModal, setShowNewRunModal] = useState(false);
    // Classificação escolhida no modal "Novo ciclo de folha" — '' = não definida.
    const [newRunCostCenter, setNewRunCostCenter] = useState('');
    const [newRunPlanoContas, setNewRunPlanoContas] = useState('');
    const [showEventModal, setShowEventModal]   = useState<{ employeeId: string; employeeName: string } | null>(null);
    const [showPaystub, setShowPaystub]         = useState<{ runId: string; employeeId: string } | null>(null);
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const confirm = useConfirm();

    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    // ── Effects ───────────────────────────────────────────────────────────────
    useEffect(() => {
        loadRuns();
        loadRubrics();
        loadOrganizations();
        loadClassificationCatalogs();
    }, [orgId, typeFilter, monthFilter, yearFilter]);

    useEffect(() => {
        if (selectedRun) loadEvents();
    }, [selectedRun]);

    // ── Loaders ───────────────────────────────────────────────────────────────
    const loadOrganizations = async () => {
        try {
            const { data } = await supabase.from('organizations').select('id, name');
            setOrganizations(data || []);
        } catch (err) {
            console.error(err);
        }
    };

    // Sem guard por organização: em "Todas" (orgId ausente/'all') os services
    // não filtram e a RLS recorta o que o usuário pode ver (REGRA #5).
    //
    // ⚠️ `allSettled`, não `Promise.all`: com um `try/catch` em volta dos dois,
    // a falha de UM cadastro zerava os DOIS selects. Foi assim que a tela de
    // detalhes da folha apareceu com "Centro de Custo…" e "Plano de Contas…"
    // vazios em 2026-08-23 — `LaborModule` passa `orgId='all'` (sentinela de
    // lote desta tela, LaborModule.tsx:494) e o `listCostCenters` publicado
    // filtrava com `.eq('organization_id', 'all')`, o que devolve 22P02.
    const loadClassificationCatalogs = async () => {
        const [cc, pc] = await Promise.allSettled([
            payrollService.listCostCenters(orgId),
            payrollService.listPlanoContas(orgId),
        ]);
        if (cc.status === 'fulfilled') setCostCenters(cc.value);
        else console.error('[LaborPayroll] Falha ao carregar Centro de Custo:', cc.reason);
        if (pc.status === 'fulfilled') setPlanoContas(pc.value);
        else console.error('[LaborPayroll] Falha ao carregar Plano de Contas:', pc.reason);
    };

    const loadRubrics = async () => {
        try {
            const data = await payrollService.listRubrics();
            setRubrics(data);
        } catch (err) {
            console.error(err);
            setLoadError('Não foi possível carregar as rubricas. O cálculo de folha pode ser afetado.');
        }
    };

    const loadRuns = async () => {
        try {
            setLoading(true);
            setLoadError(null);
            const activeOrgId = orgId;
            const { start, end } = computeDateRange(yearFilter, monthFilter);
            const data = await payrollService.listRuns(
                activeOrgId,
                typeFilter === 'all' ? undefined : typeFilter,
                start,
                end,
            );
            setRuns(data);
            if (data.length > 0) {
                const totals = await payrollService.getRunsTotals(data.map(r => r.id));
                setRunTotals(totals);
            } else {
                setRunTotals({});
            }
        } catch (err) {
            console.error(err);
            setLoadError('Não foi possível carregar as folhas de pagamento.');
        } finally {
            setLoading(false);
        }
    };

    const loadResults = async (runId: string) => {
        try {
            setResultsLoading(true);
            const res = await payrollService.listResultsByRun(runId);
            setResults(res);
        } finally {
            setResultsLoading(false);
        }
    };

    const loadEvents = async () => {
        if (!selectedRun) return;
        try {
            const events = await payrollService.listEvents(orgId, selectedRun.id);
            setRunEvents(events);
        } catch (err) {
            console.error(err);
        }
    };

    // ── Handlers ──────────────────────────────────────────────────────────────
    const handleCreateRun = async (start: string, end: string, type: string = 'mensal', subtype?: string) => {
        try {
            setExecuting(true);
            if (!orgId || orgId === 'all') {
                // Em lote não vai classificação: os dois cadastros são por
                // organização e o id escolhido valeria só para uma delas.
                await payrollEngine.runBulkPayroll(
                    start, end, type as PayrollRun['type'], subtype,
                    writableOrgs.map(o => o.id),
                );
            } else {
                await payrollEngine.runPayroll(orgId, start, end, type as PayrollRun['type'], subtype, undefined, {
                    cost_center_id:     newRunCostCenter || null,
                    plano_de_contas_id: newRunPlanoContas || null,
                });
            }
            setShowNewRunModal(false);
            setNewRunCostCenter('');
            setNewRunPlanoContas('');
            loadRuns();
            notify('Folha criada com sucesso.');
        } catch (err) {
            console.error(err);
            // A mensagem do lote sem org gravável explica o motivo; o resto
            // (erro cru do PostgREST) fica no console.
            const semOrg = err instanceof Error && err.message.startsWith('Nenhuma organização');
            notify(semOrg ? (err as Error).message : 'Erro ao criar folha. Verifique os dados.', 'error');
        } finally {
            setExecuting(false);
        }
    };

    /**
     * Classificação contábil do ciclo, editada na tela de detalhes. Atualiza o
     * array local em vez de recarregar a tabela inteira (§22 do guia de UI).
     */
    const handleChangeClassification = async (
        patch: { cost_center_id?: string | null; plano_de_contas_id?: string | null },
    ) => {
        if (!selectedRun) return;
        const anterior = selectedRun;
        const atualizado = { ...selectedRun, ...patch };
        setSelectedRun(atualizado);
        setRuns(prev => prev.map(r => (r.id === atualizado.id ? atualizado : r)));
        try {
            await payrollService.updateRunClassification(selectedRun.id, patch);
        } catch (err) {
            console.error(err);
            setSelectedRun(anterior);
            setRuns(prev => prev.map(r => (r.id === anterior.id ? anterior : r)));
            notify('Erro ao salvar a classificação contábil.', 'error');
        }
    };

    const handleSelectRun = (run: PayrollRun) => {
        setSelectedRun(run);
        loadResults(run.id);
    };

    const handleResyncFinance = async () => {
        if (!selectedRun) return;
        try {
            setExecuting(true);
            const result = await payrollService.syncPayrollToFinance(selectedRun.id);
            window.dispatchEvent(new CustomEvent('payroll-synced'));
            const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
            const lines: string[] = [];
            lines.push(`${result.count} título(s) gravado(s), ${result.removidos} de cálculo antigo removido(s), ${result.preservados} preservado(s) (pagos, conciliados, cancelados ou em DARF).`);
            lines.push('');
            lines.push('Totais da folha (os tributos ficam em Financeiro › Tributos a Pagar):');
            for (const [nome, valor] of Object.entries(result.totais)) lines.push(`  ${nome}: ${brl(valor)}`);
            if (result.count > 0 && !result.rubricasIndividualizadas.length) {
                lines.push('');
                lines.push('⚠️ Nenhuma rubrica com "Lançamento Individualizado" encontrada.');
                lines.push('Vá em Gestão de Rubricas e ative o campo na rubrica ADIANTAMENTO.');
            }
            if (result.avisos.length) {
                lines.push('');
                lines.push('Atenção:');
                result.avisos.forEach(a => lines.push(`  • ${a}`));
            }
            // Na tela, não `alert()`: o alert nativo trava o navegador (e a automação)
            // até alguém clicar OK — travou a conferência das folhas em 24/10/2026.
            void confirm({ title: 'Financeiro re-sincronizado', message: lines.join('\n'), confirmLabel: 'OK', hideCancel: true });
        } catch (err: unknown) {
            console.error(err);
            const error = err instanceof Error ? err : new Error(String(err));
            notify(`Erro ao re-sincronizar financeiro: ${error.message}`, 'error');
        } finally {
            setExecuting(false);
        }
    };

    const handleCloseRun = async () => {
        if (!selectedRun) return;
        try {
            setExecuting(true);
            await payrollService.updateRunStatus(selectedRun.id, 'FECHADO');
            const updated = await payrollService.getRun(selectedRun.id);
            setSelectedRun(updated);
            loadRuns();
            // Sync financeiro em background — não bloqueia a UI
            payrollService.syncPayrollToFinance(selectedRun.id).catch(syncErr => {
                console.error('[LaborPayroll] Erro na sincronização financeira:', syncErr);
                notify(`A folha foi fechada, mas o financeiro não foi gerado: ${syncErr instanceof Error ? syncErr.message : String(syncErr)}. Use "Re-sincronizar financeiro".`, 'error');
            });
            notify(selectedRun.type === 'adiantamento'
                ? 'Folha de adiantamento fechada. Ela não gera lançamento no financeiro: o adiantamento sai da folha mensal.'
                : 'Folha fechada! Os lançamentos financeiros serão sincronizados em instantes.');
        } catch (err) {
            console.error(err);
            notify('Erro ao fechar folha.', 'error');
        } finally {
            setExecuting(false);
        }
    };

    const handleReopenRun = async () => {
        if (!selectedRun) return;
        const ok = await confirm({
            title: 'Reabrir folha?',
            message: 'A folha voltará para rascunho e poderá ser editada novamente.',
            variant: 'warning',
            confirmLabel: 'Reabrir',
        });
        if (!ok) return;
        try {
            setExecuting(true);
            await payrollService.updateRunStatus(selectedRun.id, 'RASCUNHO');
            const updated = await payrollService.getRun(selectedRun.id);
            setSelectedRun(updated);
            loadRuns();
            notify('Folha reaberta para edição.');
        } catch (err) {
            console.error(err);
            notify('Erro ao reabrir folha. Tente novamente.', 'error');
        } finally {
            setExecuting(false);
        }
    };

    const handleReprocessRun = async () => {
        if (!selectedRun) return;
        const ok = await confirm({
            title: 'Reprocessar folha?',
            message: 'Isso irá recalcular todos os valores desta folha. Os lançamentos manuais serão mantidos.',
            variant: 'warning',
            confirmLabel: 'Reprocessar',
        });
        if (!ok) return;
        try {
            setExecuting(true);
            const updatedRun = await payrollEngine.runPayroll(
                selectedRun.org_id,
                selectedRun.start_date,
                selectedRun.end_date,
                selectedRun.type,
                selectedRun.subtype,
                selectedRun.id,
            );
            setSelectedRun(updatedRun);
            await loadResults(updatedRun.id);
            notify('Folha reprocessada com sucesso.');
        } catch (err) {
            console.error(err);
            notify('Erro ao reprocessar a folha de pagamento.', 'error');
        } finally {
            setExecuting(false);
        }
    };

    const handleDeleteRun = async (id: string) => {
        const ok = await confirm({
            title: 'Excluir ciclo de folha?',
            message: 'Todos os dados processados e eventos deste ciclo serão removidos permanentemente. Esta ação não pode ser desfeita.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await payrollService.deleteRun(id);
            setSelectedRun(null);
            loadRuns();
            notify('Folha excluída.');
        } catch (err) {
            console.error(err);
            notify('Erro ao excluir folha.', 'error');
        }
    };

    const handleDuplicateRun = async (id: string) => {
        try {
            setExecuting(true);
            const copy = await payrollService.duplicateRun(id);
            await payrollEngine.runPayroll(orgId, copy.start_date, copy.end_date, copy.type, copy.subtype);
            loadRuns();
            notify('Folha duplicada com sucesso.');
        } catch (err) {
            console.error(err);
            notify('Erro ao duplicar folha.', 'error');
        } finally {
            setExecuting(false);
        }
    };

    const handleEventSaved = async () => {
        await loadEvents();
        if (selectedRun) await loadResults(selectedRun.id);
    };

    // ── Render ────────────────────────────────────────────────────────────────
    // Sem spinner de tela inteira: ele escondia o título e as abas enquanto as
    // folhas carregavam, e travava quem queria ir direto para Alocações (que
    // tem carregamento próprio). `PayrollRunList` já mostra o seu (§11).

    return (
        <div className="space-y-6">
            {loadError && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 text-amber-800 text-sm">
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                    <p className="font-bold">{loadError}</p>
                </div>
            )}

            {selectedRun ? (
                <PayrollRunDetail
                    run={selectedRun}
                    orgId={orgId}
                    results={results}
                    resultsLoading={resultsLoading}
                    executing={executing}
                    onBack={() => setSelectedRun(null)}
                    onCloseRun={handleCloseRun}
                    onReopenRun={handleReopenRun}
                    onReprocessRun={handleReprocessRun}
                    onDeleteRun={handleDeleteRun}
                    onOpenEventModal={(empId, empName) => setShowEventModal({ employeeId: empId, employeeName: empName })}
                    onViewPaystub={(runId, empId) => setShowPaystub({ runId, employeeId: empId })}
                    onResyncFinance={handleResyncFinance}
                    costCenters={costCenters}
                    planoContas={planoContas}
                    onChangeClassification={handleChangeClassification}
                />
            ) : (
                <>
                    {/* 1. Título — muda com a aba ativa (§20) */}
                    <div>
                        <h1 className="text-3xl font-black text-gray-900 tracking-tight">{TAB_HEADERS[activeTab].titulo}</h1>
                        <p className="text-gray-400 text-sm mt-1.5 font-medium">{TAB_HEADERS[activeTab].subtitulo}</p>
                    </div>

                    {/* 2. Toolbar de abas (§19.1). Some no drill-down do ciclo:
                        lá a navegação é o "Voltar à lista". */}
                    <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                        <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                            {TABS.map(t => (
                                <button type="button" role="tab" aria-selected={activeTab === t.id} tabIndex={activeTab === t.id ? 0 : -1}
                                    key={t.id}
                                    onClick={() => setActiveTab(t.id)}
                                    className={`outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 h-7 pointer-coarse:h-8 px-3 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
                                        activeTab === t.id ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
                                    }`}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {activeTab === 'ciclos' ? (
                        <PayrollRunList
                            runs={runs}
                            organizations={organizations}
                            costCenters={costCenters}
                            planoContas={planoContas}
                            orgId={orgId}
                            loading={loading}
                            typeFilter={typeFilter}
                            monthFilter={monthFilter}
                            yearFilter={yearFilter}
                            search={search}
                            runTotals={runTotals}
                            onTypeFilter={setTypeFilter}
                            onMonthFilter={setMonthFilter}
                            onYearFilter={setYearFilter}
                            onSearch={setSearch}
                            onSelectRun={handleSelectRun}
                            onDeleteRun={handleDeleteRun}
                            onDuplicateRun={handleDuplicateRun}
                            onNewRun={() => setShowNewRunModal(true)}
                            onRefresh={loadRuns}
                        />
                    ) : (
                        <LaborAllocations
                            /* 'all' é sentinela desta tela (processar todas as
                               empresas), não o `null` de leitura da REGRA #5. */
                            orgId={orgId === 'all' ? null : orgId}
                            employees={employees}
                            onRefresh={onRefresh ?? loadRuns}
                        />
                    )}
                </>
            )}

            {/* Modal: Nova Folha */}
            {showNewRunModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
                    <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl p-8 space-y-6 overflow-y-auto max-h-[90vh]">
                        <div className="text-center">
                            <div className="w-16 h-16 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                                <Loader2 className="w-8 h-8" />
                            </div>
                            <h3 className="text-xl font-black text-slate-900">Novo ciclo de folha</h3>
                        </div>
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <label className="text-xs font-semibold text-slate-500">Tipo de folha</label>
                                <select
                                    id="payroll_type"
                                    className="w-full px-4 h-9 bg-white border rounded-[6px] text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 border-gray-300 enabled:hover:border-gray-400"
                                    onChange={e => {
                                        const subtype = document.getElementById('payroll_subtype_container');
                                        if (subtype) subtype.style.display = e.target.value === 'decimo_terceiro' ? 'block' : 'none';
                                    }}
                                >
                                    <option value="mensal">Mensal Padrão</option>
                                    <option value="adiantamento">Adiantamento</option>
                                    <option value="ferias">Férias</option>
                                    <option value="decimo_terceiro">13º Salário</option>
                                    <option value="rescisao">Rescisão</option>
                                </select>
                            </div>
                            <div id="payroll_subtype_container" className="space-y-2" style={{ display: 'none' }}>
                                <label className="text-xs font-semibold text-slate-500">Parcela (13º)</label>
                                <select id="payroll_subtype" className="w-full px-4 h-9 bg-white border rounded-[6px] text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 border-gray-300 enabled:hover:border-gray-400">
                                    <option value="1_parcela">1ª Parcela (50%)</option>
                                    <option value="2_parcela">2ª Parcela (Integral com desc.)</option>
                                </select>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-xs font-semibold text-slate-500">Início do período</label>
                                    <input id="payroll_start" type="date" className="w-full px-4 h-9 bg-white border rounded-[6px] text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 border-gray-300 enabled:hover:border-gray-400"
                                        defaultValue={new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]} />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-xs font-semibold text-slate-500">Fim do período</label>
                                    <input id="payroll_end" type="date" className="w-full px-4 h-9 bg-white border rounded-[6px] text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 border-gray-300 enabled:hover:border-gray-400"
                                        defaultValue={new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().split('T')[0]} />
                                </div>
                            </div>

                            {/* Classificação contábil padrão do ciclo. Só aparece com uma
                                organização escolhida no seletor do topo: os dois cadastros
                                são por organização, e em lote cada folha nasce numa org
                                diferente. */}
                            {orgId && orgId !== 'all' && (
                                <>
                                    <div className="space-y-2">
                                        <label className="text-xs font-semibold text-slate-500">Centro de Custo</label>
                                        <CostCenterSelect
                                            costCenters={costCenters}
                                            value={newRunCostCenter}
                                            onChange={setNewRunCostCenter}
                                            placeholder="Sem centro de custo"
                                            hoverCls="hover:bg-indigo-50"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-semibold text-slate-500">Plano de Contas</label>
                                        <PlanoContasSelect
                                            planoContas={planoContas}
                                            value={newRunPlanoContas}
                                            onChange={setNewRunPlanoContas}
                                            placeholder="Sem plano de contas"
                                            size="sm"
                                        />
                                        <p className="text-xs text-slate-400 font-medium">
                                            Herdados por todos os lançamentos financeiros desta folha. O colaborador com classificação própria sobrepõe os dois nas linhas dele.
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>

                        {(!orgId || orgId === 'all') && (
                            <div className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100">
                                <p className="text-xs font-semibold text-indigo-700 leading-relaxed text-center">
                                    O sistema identificará automaticamente as empresas com funcionários ativos e gerará as folhas individuais em lote. Centro de Custo e Plano de Contas são definidos depois, na tela de cada folha — os dois cadastros são por organização.
                                </p>
                            </div>
                        )}

                        <div className="flex flex-col gap-3">
                            <button
                                onClick={() => {
                                    const start   = (document.getElementById('payroll_start') as HTMLInputElement).value || new Date().toISOString().split('T')[0];
                                    const end     = (document.getElementById('payroll_end') as HTMLInputElement).value || new Date().toISOString().split('T')[0];
                                    const type    = (document.getElementById('payroll_type') as HTMLSelectElement).value;
                                    const subtype = (document.getElementById('payroll_subtype') as HTMLSelectElement).value;
                                    handleCreateRun(start, end, type, type === 'decimo_terceiro' ? subtype : undefined);
                                }}
                                className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-button uppercase tracking-widest shadow-lg shadow-indigo-200"
                            >
                                {!orgId || orgId === 'all' ? 'Processar Todas as Empresas' : 'Iniciar Cálculo'}
                            </button>
                            <button
                                onClick={() => setShowNewRunModal(false)}
                                className="w-full py-3 text-slate-400 font-bold text-button uppercase hover:text-slate-600 transition-colors"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Eventos */}
            {showEventModal && selectedRun && (
                <PayrollEventModal
                    run={selectedRun}
                    orgId={orgId}
                    employeeId={showEventModal.employeeId}
                    employeeName={showEventModal.employeeName}
                    rubrics={rubrics}
                    runEvents={runEvents}
                    results={results}
                    executing={executing}
                    onClose={() => setShowEventModal(null)}
                    onEventSaved={handleEventSaved}
                />
            )}

            {/* Modal: Holerite */}
            {showPaystub && (
                <PaystubModal
                    orgId={orgId}
                    runId={showPaystub.runId}
                    employeeId={showPaystub.employeeId}
                    onClose={() => setShowPaystub(null)}
                />
            )}

            {/* Toast */}
            {notification && (
                <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                    notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {notification.message}
                </div>
            )}
        </div>
    );
};

export default LaborPayroll;
