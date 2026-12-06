import React from 'react';
import { moverEntreAbas } from '../ui/abasPeloTeclado';
import { ArrowLeft, Calculator, CheckCircle2, History, Landmark, Loader2, RefreshCw, Scissors, Upload } from 'lucide-react';
import { formatMoney, formatDateBR } from '../ui/Format';
import { useConfirm } from '../ui/confirm';
import ActionIconButton from '../ui/ActionIconButton';
import { Modal, ModalHeader, ModalBody, ModalFooter } from '../ui/modal';
import { debtService } from '../../services/debtService';
import { debtFinanceService, parcelasEmAberto, parcelasEmitiveis } from '../../services/debtFinanceService';
import { toCsv, baixarCsv } from '../../services/debtAnalyticsService';
import DebtRenegotiateSheet from './DebtRenegotiateSheet';
import DebtGuarantees from './DebtGuarantees';
import DebtAllocations from './DebtAllocations';
import DebtAccrual from './DebtAccrual';
import {
    DEBT_AMORTIZATION_PT,
    DEBT_INSTALLMENT_STATUS_PT,
    DEBT_MODALITY_PT,
    DEBT_STATUS_PT,
    type DebtAllocation,
    type DebtContract,
    type DebtDisbursement,
    type DebtInstallment,
    type DebtSchedule,
    type DebtScheduleKind,
} from '../../types/debt';

type Aba = 'visao' | 'cronograma' | 'competencia' | 'realizado' | 'liberacoes' | 'rateio' | 'garantias';

const ABAS: { id: Aba; label: string }[] = [
    { id: 'visao', label: 'Visão geral' },
    { id: 'cronograma', label: 'Cronograma' },
    // Competência ≠ cronograma: aqui os juros são rateados entre os meses que o
    // período atravessa, não jogados no mês do vencimento.
    { id: 'competencia', label: 'Competência' },
    // A terceira camada do PRD: o que de fato aconteceu, ao lado do contratual
    // e do vigente.
    { id: 'realizado', label: 'Realizado' },
    { id: 'liberacoes', label: 'Liberações' },
    { id: 'rateio', label: 'Rateio' },
    { id: 'garantias', label: 'Garantias' },
];

const EVENTO_PT: Record<string, string> = {
    PAGAMENTO: 'Pagamento',
    PAGAMENTO_PARCIAL: 'Pagamento parcial',
    AMORTIZACAO_EXTRAORDINARIA: 'Amortização extraordinária',
    ANTECIPACAO: 'Antecipação',
    RENEGOCIACAO: 'Renegociação',
    RECLASSIFICACAO_ENCARGO: 'Reclassificação de encargo',
    DIVERGENCIA_BANCARIA: 'Divergência bancária',
    LIBERACAO: 'Liberação',
    LIQUIDACAO: 'Liquidação',
};

const STATUS_PARCELA_COR: Record<string, string> = {
    PAGA: 'text-green-700',
    PARCIALMENTE_PAGA: 'text-amber-700',
    VENCIDA: 'text-red-600',
    A_VENCER: 'text-blue-700',
    EM_APROVACAO: 'text-orange-700',
    PROVISIONADA: 'text-indigo-700',
    PREVISTA: 'text-yellow-700',
    RENEGOCIADA: 'text-indigo-700',
    ANTECIPADA: 'text-teal-700',
    CANCELADA: 'text-gray-500',
};

interface Props {
    contract: DebtContract;
    onBack: () => void;
    onEdit: () => void;
    onChanged: (contract: DebtContract) => void;
}

/** Par rótulo/valor da aba Visão. */
const Dado = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="space-y-0.5">
        <p className="text-xs font-semibold text-slate-500">{label}</p>
        <p className="text-sm font-normal text-gray-800">{children ?? '—'}</p>
    </div>
);

export default function DebtDetail({ contract, onBack, onEdit, onChanged }: Props) {
    const confirm = useConfirm();
    const [aba, setAba] = React.useState<Aba>('visao');
    const [camada, setCamada] = React.useState<DebtScheduleKind>('VIGENTE');
    const [schedules, setSchedules] = React.useState<DebtSchedule[]>([]);
    const [parcelas, setParcelas] = React.useState<DebtInstallment[]>([]);
    const [liberacoes, setLiberacoes] = React.useState<DebtDisbursement[]>([]);
    const [rateio, setRateio] = React.useState<DebtAllocation[]>([]);
    const [eventos, setEventos] = React.useState<Record<string, unknown>[]>([]);
    const [carregando, setCarregando] = React.useState(false);
    const [gerando, setGerando] = React.useState(false);
    const [emitindo, setEmitindo] = React.useState(false);
    const [quitando, setQuitando] = React.useState(false);
    // Parcelas em aberto de um contrato cujo cronograma inteiro já venceu — o
    // modal de decisão fica aberto enquanto isto não é null.
    const [decisaoRetroativa, setDecisaoRetroativa] = React.useState<DebtInstallment[] | null>(null);
    const [renegociando, setRenegociando] = React.useState(false);
    const [aviso, setAviso] = React.useState<string | null>(null);
    const [erro, setErro] = React.useState<string | null>(null);

    const carregar = React.useCallback(async () => {
        setCarregando(true);
        setErro(null);
        try {
            const [todos, libs, alocs, evs] = await Promise.all([
                debtService.listSchedules(contract.id),
                debtService.listDisbursements(contract.id),
                debtService.listAllocations(contract.id),
                debtFinanceService.listEvents(contract.id),
            ]);
            setSchedules(todos);
            setLiberacoes(libs);
            setRateio(alocs);
            setEventos(evs);
            const ativo = todos.find(s => s.kind === camada && s.isActive);
            setParcelas(ativo ? await debtService.listInstallments(ativo.id) : []);
        } catch (e) {
            setErro(e instanceof Error ? e.message : 'Não foi possível carregar o contrato.');
        } finally {
            setCarregando(false);
        }
    }, [contract.id, camada]);

    React.useEffect(() => { void carregar(); }, [carregar]);

    const gerarCronograma = async () => {
        const jaTem = schedules.some(s => s.kind === 'VIGENTE' && s.isActive);
        if (jaTem) {
            const ok = await confirm({
                title: 'Regerar o cronograma?',
                message: 'A versão vigente atual será substituída por uma nova. O cronograma CONTRATUAL original permanece intacto.',
                variant: 'warning',
                confirmLabel: 'Regerar',
            });
            if (!ok) return;
        }
        setGerando(true);
        setErro(null);
        try {
            await debtService.generateSchedule(contract);
            setAba('cronograma');
            setCamada('VIGENTE');
            await carregar();
            // Relê o contrato: a geração grava nele `final_due_date` e o CET.
            // Devolver o objeto ANTIGO ao pai deixava a Visão geral mostrando
            // "Vencimento final —" logo depois de gerar 44 parcelas.
            onChanged(await debtService.getContract(contract.id));
        } catch (e) {
            setErro(e instanceof Error ? e.message : 'Não foi possível gerar o cronograma.');
        } finally {
            setGerando(false);
        }
    };

    const hojeISO = () => new Date().toISOString().slice(0, 10);

    /** O cronograma vigente ativo, ou `null` — a base de toda emissão. */
    const scheduleVigente = React.useMemo(
        () => schedules.find(sc => sc.kind === 'VIGENTE' && sc.isActive) ?? null,
        [schedules],
    );

    /**
     * Grava os títulos e reporta o resultado.
     *
     * `fromDate` ausente = default do service (hoje): parcela vencida antes de
     * hoje pode estar em período fechado, e a trigger de bloqueio barraria a
     * escrita. Só a emissão retroativa, pedida explicitamente no modal, passa
     * uma data no passado.
     */
    const executarEmissao = async (todas: DebtInstallment[], fromDate?: string) => {
        const r = await debtFinanceService.syncInstallmentsToPayables(contract, todas, { rateio, fromDate });
        await debtFinanceService.registerEvent(contract, {
            eventType: 'LIBERACAO',
            eventDate: hojeISO(),
            notes: `${r.inseridas} título(s) emitido(s) no Contas a Pagar`,
            payload: { inseridas: r.inseridas, removidas: r.removidas, fromDate: fromDate ?? null },
        });
        // Zero título NÃO é sucesso. Até 09/09/2026 esta mensagem saía no mesmo
        // aviso esverdeado do caminho bom, e o contrato 5772 pareceu emitido
        // quando nada tinha ido para o Contas a Pagar.
        if (r.inseridas === 0) {
            setErro(
                'Nenhum título foi emitido no Contas a Pagar. ' +
                'Nenhuma parcela deste contrato vence a partir da data de corte.',
            );
            return;
        }
        setAviso(
            `${r.inseridas} título(s) no Contas a Pagar` +
            (r.removidas > 0 ? ` (${r.removidas} substituído(s))` : '') +
            '. Cada parcela vira uma linha por componente.',
        );
        await carregar();
    };

    /**
     * Materializa as parcelas em aberto como títulos no Contas a Pagar.
     *
     * Antes de gravar, refaz a conta do service (mesma função, `parcelasEmitiveis`).
     * Se nada vence a partir de hoje, o contrato é retroativo e a emissão daria
     * zero — aí a saída certa é perguntar, não gravar: emitir vencidos e
     * registrar um contrato histórico já quitado são decisões opostas, e só o
     * usuário sabe qual é o caso.
     */
    const emitirTitulos = async () => {
        if (!scheduleVigente) { setErro('Gere o cronograma antes de emitir os títulos.'); return; }
        setEmitindo(true);
        setErro(null);
        setAviso(null);
        try {
            const todas = await debtService.listInstallments(scheduleVigente.id);
            if (parcelasEmitiveis(todas, hojeISO()).length === 0) {
                const abertas = parcelasEmAberto(todas);
                if (abertas.length === 0) {
                    setErro('Todas as parcelas deste contrato já estão pagas ou canceladas — não há título a emitir.');
                    return;
                }
                setDecisaoRetroativa(abertas);
                return;
            }
            await executarEmissao(todas);
        } catch (e) {
            setErro(e instanceof Error ? e.message : 'Não foi possível emitir os títulos.');
        } finally {
            setEmitindo(false);
        }
    };

    /** Emite desde a primeira parcela em aberto — contrato retroativo ainda devido. */
    const emitirRetroativo = async () => {
        const abertas = decisaoRetroativa;
        if (!abertas || abertas.length === 0 || !scheduleVigente) return;
        setEmitindo(true);
        setErro(null);
        setAviso(null);
        try {
            const todas = await debtService.listInstallments(scheduleVigente.id);
            const primeira = abertas.reduce((a, p) => (p.dueDate < a ? p.dueDate : a), abertas[0].dueDate);
            setDecisaoRetroativa(null);
            await executarEmissao(todas, primeira);
        } catch (e) {
            setErro(e instanceof Error ? e.message : 'Não foi possível emitir os títulos retroativos.');
        } finally {
            setEmitindo(false);
        }
    };

    /** Contrato histórico já pago: encerra sem passar pelo Contas a Pagar. */
    const registrarQuitacao = async () => {
        const abertas = decisaoRetroativa;
        if (!abertas || abertas.length === 0) return;
        setQuitando(true);
        setErro(null);
        setAviso(null);
        try {
            const r = await debtFinanceService.settleHistoricalContract(contract, abertas);
            setDecisaoRetroativa(null);
            setAviso(
                `${r.parcelas} parcela(s) marcada(s) como paga(s), ${formatMoney(r.total)} no total. ` +
                'O contrato foi encerrado como Liquidado e nenhum título foi criado no Contas a Pagar.',
            );
            // §22: atualiza o registro na lista do pai em vez de recarregar tudo.
            onChanged({ ...contract, status: 'LIQUIDADO' });
            await carregar();
        } catch (e) {
            setErro(e instanceof Error ? e.message : 'Não foi possível registrar a quitação.');
        } finally {
            setQuitando(false);
        }
    };

    /** Extrato por contrato (PRD item 12) — a memória de cálculo em CSV. */
    const exportarExtrato = () => {
        const nome = (contract.contractNumber || DEBT_MODALITY_PT[contract.modality])
            .replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase();
        baixarCsv(
            `divida-extrato-${nome}-${camada.toLowerCase()}`,
            toCsv(
                ['Parcela', 'Vencimento', 'Saldo inicial', 'Amortização', 'Juros', 'Correção',
                 'IOF', 'Seguro', 'Tarifas', 'Parcela total', 'Saldo final', 'Situação'],
                parcelas.map(p => [
                    p.seq, p.dueDate, p.openingBalance, p.amortization, p.interest,
                    p.monetaryCorrection, p.iof, p.insurance, p.fees, p.total, p.closingBalance,
                    DEBT_INSTALLMENT_STATUS_PT[p.status],
                ]),
            ),
        );
    };

    /**
     * Saldo devedor = amortização ainda em aberto no cronograma vigente. É o
     * numerador do LTV das garantias e a base do rateio em reais. Não é o
     * `closing_balance` da última parcela vencida: em carência não existe
     * parcela vencida.
     */
    const saldoEmAberto = React.useMemo(
        () => parcelas
            .filter(p => p.status !== 'PAGA' && p.status !== 'CANCELADA')
            .reduce((a, p) => a + p.amortization, 0),
        [parcelas],
    );

    /**
     * Diferença entre o que as liberações somam e o "valor liberado" do
     * contrato — a base do cronograma.
     *
     * Digitar o valor liberado sem registrar liberação é uso legítimo (uma
     * tranche só), então isto NÃO bloqueia nada: só torna a diferença visível
     * onde o usuário já está olhando para liberações. Sem isso, o contrato 5772
     * ficou com R$ 57.000 liberados e ZERO linhas em `debt_disbursements`, e
     * nada na tela dizia isso.
     */
    const divergenciaLiberacoes = React.useMemo(() => {
        const somado = liberacoes.reduce((a, l) => a + l.grossAmount, 0);
        const diferenca = contract.principalReleased - somado;
        // Um centavo de folga: os dois lados são digitados e arredondados.
        return Math.abs(diferenca) < 0.01 ? null : { somado, diferenca };
    }, [liberacoes, contract.principalReleased]);

    const totais = React.useMemo(() => ({
        amortizacao: parcelas.reduce((a, p) => a + p.amortization, 0),
        juros: parcelas.reduce((a, p) => a + p.interest, 0),
        correcao: parcelas.reduce((a, p) => a + p.monetaryCorrection, 0),
        encargos: parcelas.reduce((a, p) => a + p.iof + p.insurance + p.fees, 0),
        total: parcelas.reduce((a, p) => a + p.total, 0),
    }), [parcelas]);

    const th = 'px-6 py-2 border-r border-gray-100 text-table-header font-semibold text-gray-500';
    const td = 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal';

    return (
        <div className="space-y-6 pb-20">
            <div>
                <div className="flex items-center gap-3">
                    <button onClick={onBack} title="Voltar" className="flex items-center justify-center h-9 w-9 -ml-2 rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-all shrink-0">
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">
                        {contract.contractNumber || DEBT_MODALITY_PT[contract.modality]}
                    </h1>
                </div>
                <p className="text-gray-400 text-sm mt-1.5 font-medium ml-12">
                    {contract.institutionName ?? 'Parte relacionada'} · {DEBT_MODALITY_PT[contract.modality]} · {DEBT_STATUS_PT[contract.status]}
                </p>
            </div>

            {/* Abas — §19.1 */}
            <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                    {ABAS.map(a => (
                        <button type="button" role="tab" aria-selected={aba === a.id} tabIndex={aba === a.id ? 0 : -1}
                            key={a.id}
                            onClick={() => setAba(a.id)}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
                                aba === a.id ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
                            }`}
                        >
                            {a.label}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <ActionIconButton kind="edit" onClick={onEdit} />
                    <button
                        onClick={() => setRenegociando(true)}
                        disabled={!schedules.some(sc => sc.kind === 'VIGENTE' && sc.isActive)}
                        className="flex items-center gap-1.5 h-9 px-3.5 text-slate-600 border border-gray-200 bg-white rounded-[6px] hover:bg-slate-50 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-40"
                    >
                        <Scissors className="w-[15px] h-[15px]" />
                        Amortizar / renegociar
                    </button>
                    <button
                        onClick={emitirTitulos}
                        disabled={emitindo}
                        className="flex items-center gap-1.5 h-9 px-3.5 text-slate-600 border border-gray-200 bg-white rounded-[6px] hover:bg-slate-50 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-40"
                    >
                        {emitindo ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Upload className="w-[15px] h-[15px]" />}
                        Emitir no Contas a Pagar
                    </button>
                    <button
                        onClick={gerarCronograma}
                        disabled={gerando}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-40"
                    >
                        {gerando ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Calculator className="w-[15px] h-[15px]" />}
                        {schedules.some(sc => sc.kind === 'VIGENTE') ? 'Regerar cronograma' : 'Gerar cronograma'}
                    </button>
                </div>
            </div>

            {erro && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-[10px] px-4 py-3">{erro}</div>
            )}
            {aviso && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-[10px] px-4 py-3">{aviso}</div>
            )}

            {aba === 'visao' && (
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-6 grid grid-cols-2 md:grid-cols-4 gap-5">
                    <Dado label="Empresa / SPE">{contract.companyName}</Dado>
                    <Dado label="Instituição">{contract.institutionName}</Dado>
                    <Dado label="Agência">{contract.institutionBranch}</Dado>
                    <Dado label="Finalidade">{contract.purpose}</Dado>
                    <Dado label="Valor contratado">{formatMoney(contract.principalContracted)}</Dado>
                    <Dado label="Valor liberado">{formatMoney(contract.principalReleased)}</Dado>
                    <Dado label="Líquido recebido">{formatMoney(contract.netReceived)}</Dado>
                    <Dado label="Sistema">{DEBT_AMORTIZATION_PT[contract.amortizationSystem]}</Dado>
                    <Dado label="Taxa nominal">
                        {contract.nominalRate}% {contract.ratePeriod === 'MENSAL' ? 'a.m.' : 'a.a.'}
                    </Dado>
                    <Dado label="Indexador">
                        {contract.indexName ? `${contract.indexName}${contract.indexPct ? ` (${contract.indexPct}%)` : ''}` : null}
                    </Dado>
                    <Dado label="Carência de principal">{contract.gracePrincipalMonths} meses</Dado>
                    <Dado label="Carência de juros">{contract.graceInterestMonths} meses</Dado>
                    <Dado label="Contratação">{contract.signedAt ? formatDateBR(contract.signedAt) : null}</Dado>
                    <Dado label="1º vencimento">{contract.firstDueDate ? formatDateBR(contract.firstDueDate) : null}</Dado>
                    <Dado label="Vencimento final">{contract.finalDueDate ? formatDateBR(contract.finalDueDate) : null}</Dado>
                    <Dado label="Nº de parcelas">{contract.installmentCount}</Dado>
                </div>
            )}

            {aba === 'cronograma' && (
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="p-2 border-b border-gray-100 bg-white flex flex-col md:flex-row gap-2.5 items-center">
                        {/* As três camadas do PRD: contratual (imutável) × vigente (revisada).
                            A camada "realizado" chega na Fase 1b, com debt_events. */}
                        <div className="flex items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1">
                            {(['CONTRATUAL', 'VIGENTE'] as DebtScheduleKind[]).map(k => (
                                <button type="button" aria-pressed={camada === k}
                                    key={k}
                                    onClick={() => setCamada(k)}
                                    className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium transition-all ${
                                        camada === k ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
                                    }`}
                                >
                                    {k === 'CONTRATUAL' ? 'Contratual (original)' : 'Vigente'}
                                </button>
                            ))}
                        </div>
                        <div className="flex-1" />
                        <button
                            onClick={exportarExtrato}
                            disabled={parcelas.length === 0}
                            className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all disabled:opacity-40"
                        >
                            Exportar extrato
                        </button>
                        <button onClick={() => void carregar()} className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95">
                            <RefreshCw className="w-4 h-4" />
                        </button>
                    </div>

                    {carregando ? (
                        <div className="text-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                            <p className="mt-2 text-gray-500">Carregando...</p>
                        </div>
                    ) : parcelas.length === 0 ? (
                        <div className="text-center py-12">
                            <Calculator className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Sem cronograma nesta camada</h3>
                            <p className="text-sm text-gray-500">
                                Preencha valor liberado, 1º vencimento e nº de parcelas e clique em “Gerar cronograma”.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-auto max-h-[70vh]">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        <th className={`${th} text-center`}>#</th>
                                        <th className={`${th} text-center`}>Vencimento</th>
                                        <th className={`${th} text-right`}>Saldo inicial</th>
                                        <th className={`${th} text-right`}>Amortização</th>
                                        <th className={`${th} text-right`}>Juros</th>
                                        <th className={`${th} text-right`}>Correção</th>
                                        <th className={`${th} text-right`}>IOF</th>
                                        <th className={`${th} text-right`}>Seguro</th>
                                        <th className={`${th} text-right`}>Tarifas</th>
                                        <th className={`${th} text-right`}>Parcela</th>
                                        <th className={`${th} text-right`}>Saldo final</th>
                                        <th className="px-6 py-2 text-center text-table-header font-semibold text-gray-500">Situação</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {parcelas.map(p => (
                                        <tr key={p.id} className="hover:bg-blue-50/50 transition-colors">
                                            <td className={`${td} text-center text-gray-600`}>{p.seq}</td>
                                            <td className={`${td} text-center text-gray-600`}>{formatDateBR(p.dueDate)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(p.openingBalance)}</td>
                                            <td className={`${td} text-right font-medium text-gray-800`}>{formatMoney(p.amortization)}</td>
                                            <td className={`${td} text-right font-medium text-gray-800`}>{formatMoney(p.interest)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(p.monetaryCorrection)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(p.iof)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(p.insurance)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(p.fees)}</td>
                                            <td className={`${td} text-right font-medium text-gray-800`}>{formatMoney(p.total)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(p.closingBalance)}</td>
                                            <td className="px-6 py-2.5 text-center">
                                                <span className={`text-sm font-normal ${STATUS_PARCELA_COR[p.status] ?? 'text-gray-600'}`}>
                                                    {DEBT_INSTALLMENT_STATUS_PT[p.status]}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="bg-gray-50 border-t border-gray-200">
                                        <td className={`${td} text-right text-gray-500`} colSpan={3}>Totais</td>
                                        <td className={`${td} text-right font-medium text-gray-800`}>{formatMoney(totais.amortizacao)}</td>
                                        <td className={`${td} text-right font-medium text-gray-800`}>{formatMoney(totais.juros)}</td>
                                        <td className={`${td} text-right text-gray-600`}>{formatMoney(totais.correcao)}</td>
                                        <td className={`${td} text-right text-gray-600`} colSpan={3}>{formatMoney(totais.encargos)}</td>
                                        <td className={`${td} text-right font-medium text-gray-800`}>{formatMoney(totais.total)}</td>
                                        <td className={`${td} text-right text-gray-600`} colSpan={2}></td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {aba === 'competencia' && (
                <DebtAccrual
                    contract={contract}
                    parcelas={parcelas}
                    onContratoAlterado={c => { onChanged(c); void carregar(); }}
                />
            )}

            {aba === 'realizado' && (
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    {eventos.length === 0 ? (
                        <div className="text-center py-12">
                            <History className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nada realizado ainda</h3>
                            <p className="text-sm text-gray-500">
                                Pagamentos, amortizações extraordinárias e renegociações aparecem aqui — é a
                                camada que permite comparar o contratado com o executado.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-auto max-h-[70vh]">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        <th className={`${th} text-center`}>Data</th>
                                        <th className={`${th} text-left`}>Evento</th>
                                        <th className={`${th} text-right`}>Valor</th>
                                        <th className="px-6 py-2 text-left text-table-header font-semibold text-gray-500">Observação</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {eventos.map(ev => (
                                        <tr key={String(ev.id)} className="hover:bg-blue-50/50 transition-colors">
                                            <td className={`${td} text-center text-gray-600`}>{formatDateBR(String(ev.event_date))}</td>
                                            <td className={`${td} text-left text-gray-700`}>
                                                {EVENTO_PT[String(ev.event_type)] ?? String(ev.event_type)}
                                            </td>
                                            <td className={`${td} text-right font-medium text-gray-800`}>
                                                {Number(ev.amount ?? 0) > 0 ? formatMoney(Number(ev.amount)) : '—'}
                                            </td>
                                            <td className="px-6 py-2.5 text-sm font-normal text-gray-600">
                                                <span className="block truncate" title={String(ev.notes ?? '')}>{String(ev.notes ?? '—')}</span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {aba === 'liberacoes' && (
                <div className="space-y-3">
                {divergenciaLiberacoes && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-[10px] px-4 py-3">
                        <span className="font-medium">
                            {liberacoes.length === 0
                                ? 'O contrato tem valor liberado, mas nenhuma liberação registrada.'
                                : 'As liberações não somam o valor liberado do contrato.'}
                        </span>{' '}
                        Liberações somam {formatMoney(divergenciaLiberacoes.somado)} e o contrato diz{' '}
                        {formatMoney(contract.principalReleased)} — diferença de{' '}
                        {formatMoney(Math.abs(divergenciaLiberacoes.diferenca))}. O cronograma usa o valor
                        do contrato; registre as liberações para que as duas leituras batam.
                    </div>
                )}
                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    {liberacoes.length === 0 ? (
                        <div className="text-center py-12">
                            <Landmark className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma liberação registrada</h3>
                            <p className="text-sm text-gray-500">
                                Enquanto não houver liberação, o cronograma usa o valor liberado do contrato.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        <th className={`${th} text-center`}>Data</th>
                                        <th className={`${th} text-right`}>Bruto</th>
                                        <th className={`${th} text-right`}>Retido</th>
                                        <th className={`${th} text-right`}>Tarifas</th>
                                        <th className={`${th} text-right`}>IOF</th>
                                        <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Líquido</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {liberacoes.map(l => (
                                        <tr key={l.id} className="hover:bg-blue-50/50 transition-colors">
                                            <td className={`${td} text-center text-gray-600`}>{formatDateBR(l.disbursedAt)}</td>
                                            <td className={`${td} text-right font-medium text-gray-800`}>{formatMoney(l.grossAmount)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(l.retainedAmount)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(l.fees)}</td>
                                            <td className={`${td} text-right text-gray-600`}>{formatMoney(l.iof)}</td>
                                            <td className="px-6 py-2.5 text-right text-sm font-medium text-gray-800">{formatMoney(l.netAmount)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
                </div>
            )}

            {aba === 'rateio' && (
                <DebtAllocations
                    contract={contract}
                    saldoDevedor={saldoEmAberto}
                    onSalvou={() => void carregar()}
                />
            )}

            {aba === 'garantias' && (
                <DebtGuarantees contract={contract} saldoDevedor={saldoEmAberto} />
            )}

            <DebtRenegotiateSheet
                open={renegociando}
                onClose={() => setRenegociando(false)}
                contract={contract}
                installments={parcelas}
                rateio={rateio}
                onDone={() => { setCamada('VIGENTE'); setAba('cronograma'); void carregar(); }}
            />

            {/* Contrato inteiramente vencido: emitir vencidos e registrar quitação
                histórica são decisões opostas, e a errada suja o Contas a Pagar ou
                deixa saldo devedor fantasma nos indicadores. `useConfirm()` (§14)
                não serve — é booleano, e aqui há DUAS ações além de cancelar; daí
                a primitiva `Modal` (UI_PATTERNS §5.2), com o bloco de contexto que
                o UI_PATTERNS §6.2 exige antes de ação financeira crítica. */}
            <Modal
                open={decisaoRetroativa !== null}
                onClose={() => setDecisaoRetroativa(null)}
                // xl, não lg: com 'lg' os dois botões de ação quebravam em duas
                // linhas e o rótulo 'Parcelas em aberto' quebrava a grade de 4
                // colunas — visto no print de produção em 09/09/2026.
                size="xl"
                dismissable={!emitindo && !quitando}
            >
                <ModalHeader
                    title="Nenhuma parcela vence a partir de hoje"
                    description="Todo o cronograma deste contrato já venceu. Escolha o que fazer com ele."
                    onClose={() => setDecisaoRetroativa(null)}
                />
                <ModalBody className="space-y-5">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
                        <Dado label="Credor">{contract.institutionName ?? 'Parte relacionada'}</Dado>
                        <Dado label="Contrato">{contract.contractNumber || DEBT_MODALITY_PT[contract.modality]}</Dado>
                        <Dado label="Parcelas em aberto">{decisaoRetroativa?.length ?? 0}</Dado>
                        <Dado label="Total em aberto">
                            {formatMoney((decisaoRetroativa ?? []).reduce((a, p) => a + p.total, 0))}
                        </Dado>
                        <Dado label="1º vencimento">
                            {decisaoRetroativa?.length
                                ? formatDateBR(decisaoRetroativa.reduce((a, p) => (p.dueDate < a ? p.dueDate : a), decisaoRetroativa[0].dueDate))
                                : null}
                        </Dado>
                        <Dado label="Último vencimento">
                            {decisaoRetroativa?.length
                                ? formatDateBR(decisaoRetroativa.reduce((a, p) => (p.dueDate > a ? p.dueDate : a), decisaoRetroativa[0].dueDate))
                                : null}
                        </Dado>
                    </div>

                    <div className="space-y-2 text-sm font-normal text-gray-600">
                        <p>
                            <span className="font-medium text-gray-800">Ainda devido?</span>{' '}
                            Emitir os títulos retroativos leva cada parcela ao Contas a Pagar, decomposta
                            por componente. Mês já fechado é recusado pelo bloqueio de período.
                        </p>
                        <p>
                            <span className="font-medium text-gray-800">Já pago?</span>{' '}
                            Registrar a quitação marca as parcelas como pagas na data do próprio
                            vencimento e encerra o contrato como Liquidado, tirando-o do saldo devedor.
                            Não cria nem apaga título no Contas a Pagar.
                        </p>
                    </div>
                </ModalBody>
                <ModalFooter>
                    <button
                        onClick={() => setDecisaoRetroativa(null)}
                        disabled={emitindo || quitando}
                        className="h-9 px-3.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-[6px] transition-all disabled:opacity-40"
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={registrarQuitacao}
                        disabled={emitindo || quitando}
                        className="flex items-center gap-1.5 h-9 px-3.5 text-slate-600 border border-gray-200 bg-white rounded-[6px] hover:bg-slate-50 font-medium text-[13px] whitespace-nowrap transition-all active:scale-95 disabled:opacity-40"
                    >
                        {quitando ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <CheckCircle2 className="w-[15px] h-[15px]" />}
                        Registrar quitação
                    </button>
                    <button
                        onClick={emitirRetroativo}
                        disabled={emitindo || quitando}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] whitespace-nowrap transition-all active:scale-95 disabled:opacity-40"
                    >
                        {emitindo ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Upload className="w-[15px] h-[15px]" />}
                        {/* Plural de verdade: "título(s) retroativo(s)" alargava o botão
                            o bastante para empurrar "Cancelar" para fora do rodapé. */}
                        Emitir {decisaoRetroativa?.length ?? 0} título{decisaoRetroativa?.length === 1 ? '' : 's'} retroativo{decisaoRetroativa?.length === 1 ? '' : 's'}
                    </button>
                </ModalFooter>
            </Modal>
        </div>
    );
}
