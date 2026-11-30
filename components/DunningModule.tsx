import React, { useState, useEffect, useCallback } from 'react';
import {
    Bell, BellRing,
    History,
    Plus,
    Play,
    CheckCircle2,
    XCircle,
    AlertTriangle,
    AlertCircle,
    Loader2,
    UserX,
    Clock,
} from 'lucide-react';
import { dunningService, type DunningEvent, type EtapaCobranca, type ReguaCobranca, type StatusDoEnvio } from '../services/dunningService';
import Button from './ui/Button';
import StandardTable, { StandardTableColumn } from './ui/StandardTable';
import TableSwitch from './ui/TableSwitch';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel } from './ui/sheet';
import { formatMoney, formatDateBR } from './ui/Format';
import { useConfirm } from './ui/confirm';
import EtapaForm, { etapaEmBranco } from './cobranca/EtapaForm';
import TabelaDeEtapas from './cobranca/TabelaDeEtapas';
import ReguasCobrancaSection from './cobranca/ReguasCobrancaSection';
import { useOrgContext, useOrgWriteTarget, errorMessage } from '../hooks/useOrgContext';
import { usePermissaoCobranca } from '../hooks/usePermissaoCobranca';
import { useStore } from '../store/useStore';
import { CONFIRMAR_SAIDA } from '../lib/guardaDeSaida';
import { MOTIVO_SEM_EDICAO_COBRANCA } from '../utils/permissaoCobranca';
import { ROTULO_DO_CANAL, type CanalRegua } from '../utils/reguaCobranca';

/**
 * Financeiro › Cobrança automática — as réguas FINANCEIRAS (decisão do usuário em 29/11): aba Clientes
 * (títulos a receber), aba Contas a pagar (`cobranca/ReguasCobrancaSection alvo="conta_pagar"`) e o
 * Histórico das duas. As réguas de TAREFAS ficam em Configurações › Rotinas automáticas ("Tarefas não tem
 * nenhuma relação com financeiro"). Plano: docs/planos/2026-11-29-reguas-cobranca.md.
 *
 * Organização: a do topo (`useOrgContext`); em "Todas", a lista junta as réguas de clientes de
 * cada organização e criar pergunta a organização (`useOrgWriteTarget` 'single').
 * Grava só quem pode editar a cobrança na organização da etapa (utils/permissaoCobranca.ts, a
 * mesma regra da RLS); os botões desligados dizem o porquê.
 */

const fmtDataHora = (s: string) => new Date(s).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit',
});

type Aviso = { mensagem: string; tipo: 'sucesso' | 'erro' };

function useAviso() {
    const [aviso, setAviso] = useState<Aviso | null>(null);
    const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const avisar = useCallback((mensagem: string, tipo: Aviso['tipo'] = 'sucesso') => {
        setAviso({ mensagem, tipo });
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setAviso(null), 4500);
    }, []);
    useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
    const toast = aviso && (
        <div
            role={aviso.tipo === 'erro' ? 'alert' : 'status'}
            className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-[10px] shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                aviso.tipo === 'sucesso' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
            }`}
        >
            {aviso.tipo === 'sucesso' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {aviso.mensagem}
        </div>
    );
    return { avisar, toast };
}

function useNomeDaOrg() {
    const organizations = useStore(s => s.organizations);
    return useCallback((id: string) => organizations.find(o => o.id === id)?.name ?? 'Organização', [organizations]);
}

// ── Régua ─────────────────────────────────────────────────────

const MOTIVO_TODAS_EXECUTAR = 'Escolha uma organização no seletor do topo: "Executar agora" roda as réguas de uma organização.';

function ReguaTab() {
    const confirm = useConfirm();
    const { orgId, isAllOrgs } = useOrgContext();
    const { podeNaOrg, algumaOrg } = usePermissaoCobranca();
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
    const nomeDaOrg = useNomeDaOrg();
    const { avisar, toast } = useAviso();

    const [etapas, setEtapas] = useState<EtapaCobranca[]>([]);
    const [reguas, setReguas] = useState<ReguaCobranca[]>([]);
    const [loading, setLoading] = useState(true);
    const [erro, setErro] = useState<string | null>(null);
    const [aberta, setAberta] = useState<EtapaCobranca | null>(null);
    const [formSujo, setFormSujo] = useState(false);
    const [gravando, setGravando] = useState<Set<string>>(() => new Set());
    const [rodando, setRodando] = useState(false);
    const [semeando, setSemeando] = useState(false);
    const [gravandoRegua, setGravandoRegua] = useState(false);

    const carregar = useCallback(async () => {
        setLoading(true);
        setErro(null);
        try {
            const [lista, rs] = await Promise.all([dunningService.listRules(orgId), dunningService.listReguasDeClientes(orgId)]);
            setEtapas(lista);
            setReguas(rs);
        } catch (e) {
            setErro(errorMessage(e, 'Erro ao carregar a régua.'));
        } finally {
            setLoading(false);
        }
    }, [orgId]);
    useEffect(() => { void carregar(); }, [carregar]);

    const motivoNaOrg = (org: string | null | undefined) => (podeNaOrg(org) ? null : MOTIVO_SEM_EDICAO_COBRANCA);
    const motivoCriar = algumaOrg && (!orgId || podeNaOrg(orgId)) ? null : MOTIVO_SEM_EDICAO_COBRANCA;
    const motivoExecutar = !orgId ? MOTIVO_TODAS_EXECUTAR : motivoNaOrg(orgId);
    const reguaDaOrg = orgId ? reguas.find(r => r.organization_id === orgId) ?? null : null;

    /** A organização de uma criação: a do topo; em "Todas", pergunta (uma só). */
    const orgParaCriar = async (): Promise<string | null> => {
        const alvo = orgId ? { kind: 'org' as const, orgId } : await resolveWriteOrg('single');
        if (!alvo || alvo.kind !== 'org') return null;
        if (!podeNaOrg(alvo.orgId)) { avisar(MOTIVO_SEM_EDICAO_COBRANCA, 'erro'); return null; }
        return alvo.orgId;
    };

    const novaEtapa = async () => {
        const org = await orgParaCriar();
        if (!org) return;
        const regua = reguas.find(r => r.organization_id === org);
        setAberta(etapaEmBranco('titulo_receber', org, regua?.id ?? null));
    };

    const salvarEtapa = async (e: EtapaCobranca): Promise<EtapaCobranca> => {
        const gravada = await dunningService.upsertRule(e);
        // §22: só a linha; a régua de clientes pode ter nascido agora (gatilho) — relê o cabeçalho dela.
        setEtapas(prev => (prev.some(x => x.id === gravada.id) ? prev.map(x => (x.id === gravada.id ? gravada : x)) : [...prev, gravada]));
        if (!e.id) {
            avisar('Etapa criada.');
            if (!reguas.some(r => r.organization_id === gravada.organization_id)) {
                dunningService.listReguasDeClientes(orgId).then(setReguas).catch(() => { /* o cabeçalho só some */ });
            }
        } else {
            avisar('Etapa salva.');
        }
        return gravada;
    };

    const excluir = async (e: EtapaCobranca) => {
        if (!e.id) return;
        const ok = await confirm({
            title: `Excluir a etapa "${e.name}"?`,
            message: 'O histórico de envios desta etapa também é apagado. Essa ação não pode ser desfeita.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await dunningService.deleteRule(e.id);
            setEtapas(prev => prev.filter(x => x.id !== e.id));
            avisar('Etapa excluída.');
        } catch (err) {
            avisar(`Não foi possível excluir: ${errorMessage(err, 'erro desconhecido')}`, 'erro');
        }
    };

    const alternar = async (e: EtapaCobranca) => {
        if (!e.id) return;
        const chave = e.id;
        setGravando(prev => new Set(prev).add(chave));
        try {
            const gravada = await dunningService.upsertRule({ ...e, is_active: !e.is_active });
            setEtapas(prev => prev.map(x => (x.id === chave ? gravada : x)));
        } catch (err) {
            avisar(`Não foi possível ${e.is_active ? 'desligar' : 'ligar'} a etapa: ${errorMessage(err, 'erro desconhecido')}`, 'erro');
        } finally {
            setGravando(prev => { const s = new Set(prev); s.delete(chave); return s; });
        }
    };

    const alternarRegua = async () => {
        if (!reguaDaOrg) return;
        const ligar = !reguaDaOrg.ativa;
        if (!ligar) {
            const ok = await confirm({
                title: 'Desligar a régua de clientes?',
                message: 'Nenhuma etapa sai enquanto a régua estiver desligada, nem as ligadas. Dá para ligar de novo aqui.',
                variant: 'warning',
                confirmLabel: 'Desligar',
            });
            if (!ok) return;
        }
        setGravandoRegua(true);
        try {
            const salva = await dunningService.upsertRegua({ ...reguaDaOrg, ativa: ligar });
            setReguas(prev => prev.map(r => (r.id === salva.id ? { ...r, ...salva } : r)));
            avisar(ligar ? 'Régua de clientes ligada.' : 'Régua de clientes desligada.');
        } catch (err) {
            avisar(`Não foi possível ${ligar ? 'ligar' : 'desligar'} a régua: ${errorMessage(err, 'erro desconhecido')}`, 'erro');
        } finally {
            setGravandoRegua(false);
        }
    };

    const executar = async () => {
        if (!orgId) return;
        const ok = await confirm({
            title: 'Executar as réguas agora?',
            message: 'Roda agora todas as réguas LIGADAS desta organização (clientes, tarefas e contas a pagar), sem esperar a hora marcada. As mensagens saem de verdade; o que já saiu não sai de novo.',
            variant: 'warning',
            confirmLabel: 'Executar agora',
        });
        if (!ok) return;
        setRodando(true);
        try {
            const res = await dunningService.triggerManual(orgId);
            avisar(`Enviados: ${res.totalSent ?? 0} · pulados: ${res.totalSkipped ?? 0} · falhas: ${res.totalFailed ?? 0}`, (res.totalFailed ?? 0) > 0 ? 'erro' : 'sucesso');
        } catch (err) {
            avisar(`Não foi possível executar: ${errorMessage(err, 'erro desconhecido')}`, 'erro');
        } finally {
            setRodando(false);
        }
    };

    const criarPadrao = async () => {
        const org = await orgParaCriar();
        if (!org) return;
        const ok = await confirm({
            title: 'Criar as etapas padrão?',
            message: 'Cria 6 etapas na régua de clientes: 7 e 1 dia antes, no dia, e 3, 15 e 30 dias depois do vencimento, às 09:00, por e-mail. Depois ajuste como quiser.',
            variant: 'warning',
            confirmLabel: 'Criar',
        });
        if (!ok) return;
        setSemeando(true);
        try {
            await dunningService.seedDefaults(org);
            await carregar();
            avisar('Etapas padrão criadas.');
        } catch (err) {
            avisar(`Não foi possível criar as etapas padrão: ${errorMessage(err, 'erro desconhecido')}`, 'erro');
        } finally {
            setSemeando(false);
        }
    };

    const fechar = () => { setAberta(null); setFormSujo(false); };
    // O X do cabeçalho não passa pelo `dirty` do Sheet (que guarda o Esc e o clique fora): pergunta aqui.
    const fecharPeloX = async () => {
        if (formSujo && !await confirm(CONFIRMAR_SAIDA)) return;
        fechar();
    };

    const toolbar = (
        <div className="flex flex-wrap items-center gap-2">
            {reguaDaOrg && (
                <TableSwitch
                    checked={reguaDaOrg.ativa}
                    onChange={() => { void alternarRegua(); }}
                    onLabel="Régua ligada"
                    offLabel="Régua desligada"
                    ariaLabel="Régua de clientes"
                    disabled={!!motivoNaOrg(orgId) || gravandoRegua}
                    title={motivoNaOrg(orgId) ?? (reguaDaOrg.ativa ? 'Desligar a régua inteira (nenhuma etapa sai)' : 'Ligar a régua')}
                />
            )}
            {isAllOrgs && reguas.length > 0 && (
                <span className="text-sm text-gray-600" title="Ligue ou desligue a régua de uma organização escolhendo-a no seletor do topo.">
                    {reguas.filter(r => r.ativa).length} de {reguas.length} {reguas.length === 1 ? 'régua ligada' : 'réguas ligadas'}
                </span>
            )}
            <span className="inline-flex" title={motivoExecutar ?? 'Roda agora as réguas ligadas desta organização, ignorando a hora marcada.'}>
                <Button variant="secondary" onClick={() => { void executar(); }} disabled={!!motivoExecutar || rodando}>
                    {rodando ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Play className="w-[15px] h-[15px]" />}
                    Executar agora
                </Button>
            </span>
            <span className="inline-flex" title={motivoCriar ?? undefined}>
                <Button onClick={() => { void novaEtapa(); }} disabled={!!motivoCriar}>
                    <Plus className="w-[15px] h-[15px]" />
                    Nova etapa
                </Button>
            </span>
        </div>
    );

    return (
        <div className="space-y-3">
            {erro && (
                <div role="alert" className="flex items-center gap-3 rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="flex-1">Não foi possível carregar a régua: {erro}</span>
                    <Button variant="secondary" onClick={() => { void carregar(); }}>Tentar de novo</Button>
                </div>
            )}
            {reguaDaOrg && !reguaDaOrg.ativa && (
                <div className="flex items-center gap-2 rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    A régua de clientes está desligada: nenhuma etapa sai, nem as ligadas.
                </div>
            )}

            <TabelaDeEtapas
                storageKey="financeiro:cobranca-automatica:etapas"
                alvo="titulo_receber"
                etapas={etapas}
                loading={loading}
                motivoSemEdicao={e => motivoNaOrg(e.organization_id)}
                onAbrir={setAberta}
                onExcluir={e => { void excluir(e); }}
                onAlternar={e => { void alternar(e); }}
                gravando={gravando}
                nomeDaOrg={isAllOrgs ? nomeDaOrg : undefined}
                toolbarRight={toolbar}
                empty={{
                    title: 'Nenhuma etapa na régua de clientes',
                    subtitle: 'Crie a primeira etapa ou comece pelas 6 etapas padrão (7 e 1 dia antes, no dia, 3, 15 e 30 dias depois).',
                    acao: {
                        rotulo: semeando ? 'Criando…' : 'Criar regras padrão',
                        onClick: () => { void criarPadrao(); },
                        desligadoPor: motivoCriar ?? (semeando ? 'Criando…' : undefined),
                    },
                }}
            />

            <Sheet open={!!aberta} onClose={fechar} size="2xl" dirty={formSujo}>
                {aberta && (
                    <>
                        <SheetHeader onClose={() => { void fecharPeloX(); }}>
                            <SheetTitle>{aberta.id ? (motivoNaOrg(aberta.organization_id) ? 'Ver etapa' : 'Editar etapa') : 'Nova etapa'}</SheetTitle>
                            <SheetDescription>Régua de clientes (títulos a receber) · {nomeDaOrg(aberta.organization_id)}</SheetDescription>
                        </SheetHeader>
                        <SheetPanel className="px-6 py-5">
                            <EtapaForm
                                key={aberta.id ?? 'nova'}
                                alvo="titulo_receber"
                                etapa={aberta}
                                onSalvar={salvarEtapa}
                                onCancelar={fechar}
                                podeEditar={podeNaOrg(aberta.organization_id)}
                                motivo={motivoNaOrg(aberta.organization_id)}
                                onDirtyChange={setFormSujo}
                            />
                        </SheetPanel>
                    </>
                )}
            </Sheet>
            {orgTargetModal}
            {toast}
        </div>
    );
}

// ── Histórico ─────────────────────────────────────────────────

const STATUS_CFG: Record<StatusDoEnvio, { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }> = {
    sent:        { label: 'Enviado',             icon: CheckCircle2,  cls: 'text-green-700' },
    failed:      { label: 'Falhou',              icon: XCircle,       cls: 'text-red-600' },
    skipped:     { label: 'Pulado',              icon: AlertTriangle, cls: 'text-gray-600' },
    sem_contato: { label: 'Cliente sem contato', icon: UserX,         cls: 'text-amber-800' },
    na_fila:     { label: 'Na fila do WhatsApp', icon: Clock,         cls: 'text-blue-700' },
};

// §8 — texto colorido, sem pílula.
function StatusDoEnvioTexto({ status }: { status: StatusDoEnvio }) {
    const cfg = STATUS_CFG[status] ?? STATUS_CFG.skipped;
    const Icon = cfg.icon;
    return (
        <span className={`inline-flex items-center gap-1 text-sm font-normal ${cfg.cls}`}>
            <Icon className="w-3.5 h-3.5" />
            {cfg.label}
        </span>
    );
}

const COLUNAS_HISTORICO: StandardTableColumn[] = [
    { key: 'status', label: 'Situação', sortable: true, width: 190 },
    { key: 'cliente', label: 'Cliente ou conta', sortable: true, width: 220 },
    { key: 'canal', label: 'Canal', sortable: true, width: 110 },
    { key: 'destino', label: 'Enviado para', sortable: true, width: 220 },
    { key: 'valor', label: 'Valor', sortable: true, width: 130, align: 'right' },
    { key: 'vencimento', label: 'Vencimento', sortable: true, width: 120 },
    { key: 'quando', label: 'Data do envio', sortable: true, width: 140 },
    { key: 'detalhe', label: 'Detalhe', sortable: false, width: 260 },
];

const canalDe = (c: string) => ROTULO_DO_CANAL[c as CanalRegua] ?? c;

function HistoricoTab() {
    const { orgId, isAllOrgs } = useOrgContext();
    const nomeDaOrg = useNomeDaOrg();
    const [events, setEvents] = useState<DunningEvent[]>([]);
    const [loading, setLoading] = useState(true);
    const [erro, setErro] = useState<string | null>(null);
    const [filtroStatus, setFiltroStatus] = useState<string>('');

    const carregar = useCallback(async () => {
        setLoading(true);
        setErro(null);
        try {
            // Só os envios da régua de clientes: os de tarefas e contas a pagar não são cobrança de cliente.
            // As réguas financeiras (clientes e contas a pagar); as de tarefas ficam em Rotinas automáticas.
            setEvents(await dunningService.listEvents(orgId, { status: filtroStatus || undefined, alvos: ['titulo_receber', 'conta_pagar'] }));
        } catch (e) {
            setErro(errorMessage(e, 'Erro ao carregar o histórico.'));
        } finally {
            setLoading(false);
        }
    }, [orgId, filtroStatus]);
    useEffect(() => { void carregar(); }, [carregar]);

    const colunas = React.useMemo(
        () => (isAllOrgs ? [...COLUNAS_HISTORICO, { key: 'org', label: 'Organização', sortable: true, width: 180 }] : COLUNAS_HISTORICO),
        [isAllOrgs],
    );

    const renderCell = (key: string, ev: DunningEvent): React.ReactNode => {
        switch (key) {
            case 'status': return <StatusDoEnvioTexto status={ev.status} />;
            case 'cliente': return <span className="block truncate text-sm font-normal text-gray-700">{ev.party_name ?? '—'}</span>;
            case 'canal': return <span className="text-sm font-normal text-gray-700">{canalDe(ev.channel)}</span>;
            case 'destino': {
                const d = ev.destinatario || ev.recipient_email || '';
                return <span className="block truncate text-sm font-normal text-gray-600" title={d || undefined}>{d || '—'}</span>;
            }
            case 'valor': return <span className="text-sm font-medium text-gray-800">{ev.amount != null ? formatMoney(ev.amount) : '—'}</span>;
            case 'vencimento': return <span className="text-sm font-normal text-gray-600">{ev.due_date ? formatDateBR(ev.due_date) : '—'}</span>;
            case 'quando': return <span className="text-sm font-normal text-gray-600 tabular-nums">{fmtDataHora(ev.sent_at)}</span>;
            case 'detalhe': {
                const texto = ev.error_message ?? ((ev.ocorrencia ?? 0) > 0 ? `${ev.ocorrencia}ª repetição` : '');
                return texto
                    ? <span className={`block truncate text-sm font-normal ${ev.status === 'failed' ? 'text-red-600' : 'text-gray-600'}`} title={texto}>{texto}</span>
                    : <span className="text-sm font-normal text-gray-600">—</span>;
            }
            case 'org': return <span className="block truncate text-sm font-normal text-gray-700">{nomeDaOrg(ev.organization_id)}</span>;
            default: return null;
        }
    };

    const sortValue = (key: string, ev: DunningEvent) => {
        switch (key) {
            case 'status': return STATUS_CFG[ev.status]?.label ?? ev.status;
            case 'cliente': return ev.party_name ?? '';
            case 'canal': return canalDe(ev.channel);
            case 'destino': return ev.destinatario || ev.recipient_email || '';
            case 'valor': return ev.amount ?? 0;
            case 'vencimento': return ev.due_date ?? '';
            case 'quando': return ev.sent_at;
            case 'org': return nomeDaOrg(ev.organization_id);
            default: return null;
        }
    };

    return (
        <div className="space-y-3">
            {erro && (
                <div role="alert" className="flex items-center gap-3 rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="flex-1">Não foi possível carregar o histórico: {erro}</span>
                    <Button variant="secondary" onClick={() => { void carregar(); }}>Tentar de novo</Button>
                </div>
            )}
            <StandardTable<DunningEvent>
                storageKey="financeiro:cobranca-automatica:historico"
                columns={colunas}
                rows={events}
                rowKey={ev => ev.id}
                loading={loading}
                searchText={ev => `${ev.party_name ?? ''} ${ev.destinatario ?? ''} ${ev.recipient_email ?? ''} ${ev.error_message ?? ''}`}
                searchPlaceholder="Buscar cliente ou destinatário..."
                defaultSort={{ column: 'quando', direction: 'desc' }}
                sortValue={sortValue}
                renderCell={renderCell}
                filters={(
                    <select
                        value={filtroStatus}
                        onChange={e => setFiltroStatus(e.target.value)}
                        aria-label="Filtrar pela situação"
                        className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none enabled:hover:border-gray-400"
                    >
                        <option value="">Todas as situações</option>
                        <option value="sent">Enviados</option>
                        <option value="na_fila">Na fila do WhatsApp</option>
                        <option value="sem_contato">Cliente sem contato</option>
                        <option value="failed">Falhas</option>
                        <option value="skipped">Pulados</option>
                    </select>
                )}
                empty={{
                    icon: <History className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                    title: filtroStatus ? 'Nenhum envio nesta situação' : 'Nenhum envio registrado ainda',
                    subtitle: 'Os envios aparecem aqui quando a régua roda (de hora em hora) ou com "Executar agora".',
                }}
            />
        </div>
    );
}

// ── Tela ──────────────────────────────────────────────────────

export default function DunningModule() {
    const [tab, setTab] = useState<'regua' | 'outras' | 'historico'>('regua');

    const TABS = [
        { key: 'regua',     label: 'Clientes',  icon: Bell },
        { key: 'outras',    label: 'Contas a pagar', icon: BellRing },
        { key: 'historico', label: 'Histórico', icon: History },
    ] as const;

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Cobrança automática</h1>
                <p className="text-gray-500 text-sm mt-1.5 font-medium">
                    Réguas de cobrança dos clientes e lembretes das contas a pagar: quantas etapas quiser, antes, no dia ou depois do vencimento, por e-mail e WhatsApp.
                </p>
            </div>

            <div className="space-y-3">
                <div className="flex border-b border-gray-200" role="tablist">
                    {TABS.map(t => {
                        const Icon = t.icon;
                        return (
                            <button
                                key={t.key}
                                type="button"
                                role="tab"
                                aria-selected={tab === t.key}
                                onClick={() => setTab(t.key)}
                                className={['flex items-center gap-1.5 px-4 h-9 text-sm font-medium border-b-2 transition-colors',
                                    tab === t.key
                                        ? 'border-blue-600 text-blue-600'
                                        : 'border-transparent text-gray-500 hover:text-gray-700'].join(' ')}
                            >
                                <Icon className="w-4 h-4" />
                                {t.label}
                            </button>
                        );
                    })}
                </div>

                {tab === 'regua'     && <ReguaTab />}
                {tab === 'outras'    && <ReguasCobrancaSection alvo="conta_pagar" />}
                {tab === 'historico' && <HistoricoTab />}
            </div>
        </div>
    );
}
