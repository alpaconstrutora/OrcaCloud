import React from 'react';
import { AlertCircle, AlertTriangle, ArrowRight, BellRing, CheckCircle2, ListChecks, Plus, Settings2, Trash2, Users } from 'lucide-react';
import StandardTable, { StandardTableColumn } from '../ui/StandardTable';
import TableSwitch from '../ui/TableSwitch';
import ActionIconButton from '../ui/ActionIconButton';
import Button from '../ui/Button';
import SaveStatus from '../ui/SaveStatus';
import { SecaoTitulo } from '../ui/SecaoTitulo';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import { useConfirm } from '../ui/confirm';
import { SecaoRecolhivel } from '../reconciliation/SecaoRecolhivel';
import EtapaForm, { etapaEmBranco } from '../cobranca/EtapaForm';
import TabelaDeEtapas from '../cobranca/TabelaDeEtapas';
import { useOrgContext, useOrgWriteTarget, errorMessage } from '../../hooks/useOrgContext';
import { usePermissaoCobranca } from '../../hooks/usePermissaoCobranca';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useStore } from '../../store/useStore';
import { CONFIRMAR_SAIDA } from '../../lib/guardaDeSaida';
import { dunningService, EXEMPLOS_DE_ETAPAS, NOME_PADRAO_DA_REGUA, type EtapaCobranca, type ReguaCobranca } from '../../services/dunningService';
import { MOTIVO_SEM_EDICAO_COBRANCA } from '../../utils/permissaoCobranca';
import { ROTULO_DO_ALVO, resumoCurtoDasEtapas, resumoDaEtapa, type AlvoRegua } from '../../utils/reguaCobranca';

/**
 * Configurações › Rotinas automáticas › Réguas de cobrança.
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md (entrega 3).
 *
 * - Réguas de TAREFAS DE EQUIPE e de CONTAS A PAGAR nascem e são editadas aqui ("nada fixo": quantas
 *   etapas o usuário quiser, dias antes/no dia/depois, hora, canais, textos, repetição).
 * - A régua de CLIENTES aparece na lista só para ver, com o atalho para Financeiro › Cobrança
 *   automática, que é onde ela se edita (§18.1, decisão 1 do plano).
 * - Organização: a do topo (`useOrgContext`); em "Todas", a união, com a coluna Organização, e criar
 *   pergunta UMA organização (`useOrgWriteTarget` 'single' — régua é de uma organização).
 * - Grava só quem pode editar a cobrança na organização da régua (utils/permissaoCobranca.ts).
 */

type AlvoNovo = Exclude<AlvoRegua, 'titulo_receber'>;
type Aviso = { mensagem: string; tipo: 'sucesso' | 'erro' };

const ehClientes = (r: ReguaCobranca) => r.alvo === 'titulo_receber';
const chaveDa = (r: ReguaCobranca) => r.id ?? `${r.organization_id}:${r.alvo}:${r.nome}`;

const ROTULO = 'block text-xs font-semibold text-slate-500';
const CAMPO = 'w-full px-3 h-9 bg-white border border-gray-200 rounded-[6px] text-sm text-gray-900 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all disabled:bg-slate-50 disabled:cursor-not-allowed';

const COLUNAS_BASE: StandardTableColumn[] = [
    { key: 'regua', label: 'Régua', sortable: true, width: 220 },
    { key: 'alvo', label: 'Para quem', sortable: true, width: 190 },
    { key: 'etapas', label: 'Etapas', sortable: true, width: 260 },
    { key: 'ativa', label: 'Situação', sortable: true, width: 140 },
];

export default function ReguasCobrancaSection({ recolhivel }: {
    /** Com a tabela de jobs embaixo (superadmin), a seção fica recolhível ACIMA dela (§6.14). */
    recolhivel: boolean;
}) {
    const confirm = useConfirm();
    const { orgId, isAllOrgs } = useOrgContext();
    const { podeNaOrg, algumaOrg } = usePermissaoCobranca();
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
    const organizations = useStore(s => s.organizations);
    const setActiveView = useStore(s => s.setActiveView);
    const nomeDaOrg = React.useCallback((id: string) => organizations.find(o => o.id === id)?.name ?? 'Organização', [organizations]);

    const [reguas, setReguas] = React.useState<ReguaCobranca[]>([]);
    const [carregando, setCarregando] = React.useState(true);
    const [erro, setErro] = React.useState<string | null>(null);
    const [gravando, setGravando] = React.useState<Set<string>>(() => new Set());
    const [aberta, setAberta] = React.useState<ReguaCobranca | null>(null);
    const [aviso, setAviso] = React.useState<Aviso | null>(null);
    const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    const avisar = React.useCallback((mensagem: string, tipo: Aviso['tipo'] = 'sucesso') => {
        setAviso({ mensagem, tipo });
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setAviso(null), 4500);
    }, []);
    React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

    const carregar = React.useCallback(async () => {
        setCarregando(true);
        setErro(null);
        try {
            setReguas(await dunningService.listReguas(orgId));
        } catch (e) {
            setErro(errorMessage(e, 'erro desconhecido'));
        } finally {
            setCarregando(false);
        }
    }, [orgId]);
    React.useEffect(() => { void carregar(); }, [carregar]);

    const motivoNaOrg = (org: string | null | undefined) => (podeNaOrg(org) ? null : MOTIVO_SEM_EDICAO_COBRANCA);
    const motivoCriar = algumaOrg && (!orgId || podeNaOrg(orgId)) ? null : MOTIVO_SEM_EDICAO_COBRANCA;

    /** §22: troca só a régua mexida (ou acrescenta a nova). */
    const atualizar = React.useCallback((r: ReguaCobranca) => {
        setReguas(prev => (prev.some(x => x.id === r.id) ? prev.map(x => (x.id === r.id ? { ...x, ...r } : x)) : [...prev, r]));
        setAberta(prev => (prev && (prev.id === r.id || !prev.id) ? { ...prev, ...r } : prev));
    }, []);

    const remover = React.useCallback((id: string) => {
        setReguas(prev => prev.filter(x => x.id !== id));
        setAberta(null);
    }, []);

    // Régua nova: a organização é a do topo (em "Todas", pergunta uma); o alvo se escolhe no Sheet.
    const nova = async () => {
        const alvoOrg = orgId ? { kind: 'org' as const, orgId } : await resolveWriteOrg('single');
        if (!alvoOrg || alvoOrg.kind !== 'org') return;
        if (!podeNaOrg(alvoOrg.orgId)) { avisar(MOTIVO_SEM_EDICAO_COBRANCA, 'erro'); return; }
        setAberta({ organization_id: alvoOrg.orgId, nome: NOME_PADRAO_DA_REGUA.tarefa_equipe, alvo: 'tarefa_equipe', ativa: false, destinatarios: [], etapas: [] });
    };

    const alternar = async (r: ReguaCobranca) => {
        if (!r.id) return;
        const ligar = !r.ativa;
        if (ligar && r.alvo === 'conta_pagar' && r.destinatarios.length === 0) {
            avisar('Escolha quem recebe os avisos antes de ligar a régua (abra a régua e marque as pessoas).', 'erro');
            return;
        }
        const chave = chaveDa(r);
        setGravando(prev => new Set(prev).add(chave));
        try {
            const salva = await dunningService.upsertRegua({ ...r, ativa: ligar });
            atualizar({ ...salva, etapas: r.etapas });
            avisar(`${salva.nome}: ${salva.ativa ? 'ligada' : 'desligada'}.`);
        } catch (e) {
            avisar(`Não foi possível ${ligar ? 'ligar' : 'desligar'} "${r.nome}": ${errorMessage(e, 'erro desconhecido')}`, 'erro');
        } finally {
            setGravando(prev => { const s = new Set(prev); s.delete(chave); return s; });
        }
    };

    const irParaFinanceiro = () => setActiveView('dunning');

    const colunas = React.useMemo(
        () => (isAllOrgs ? [...COLUNAS_BASE, { key: 'org', label: 'Organização', sortable: true, width: 180 }] : COLUNAS_BASE),
        [isAllOrgs],
    );

    const renderCell = (key: string, r: ReguaCobranca): React.ReactNode => {
        switch (key) {
            case 'regua':
                return <span className="block truncate text-sm font-normal text-gray-700" title={r.nome}>{r.nome}</span>;
            case 'alvo':
                return <span className="block truncate text-sm font-normal text-gray-700">{ROTULO_DO_ALVO[r.alvo]}</span>;
            case 'etapas':
                return <span className="block text-sm font-normal text-gray-600">{resumoCurtoDasEtapas(r.etapas ?? [])}</span>;
            case 'ativa': {
                if (ehClientes(r)) {
                    // §18.1: aqui só se vê; liga e desliga em Financeiro › Cobrança automática.
                    return (
                        <span className={`text-sm font-normal ${r.ativa ? 'text-green-700' : 'text-gray-600'}`}
                            title="Liga e desliga em Financeiro › Cobrança automática">
                            {r.ativa ? 'Ligada' : 'Desligada'}
                        </span>
                    );
                }
                const motivo = motivoNaOrg(r.organization_id);
                const ocupado = gravando.has(chaveDa(r));
                return (
                    <TableSwitch
                        checked={r.ativa}
                        onChange={() => { void alternar(r); }}
                        onLabel="Ligada"
                        offLabel="Desligada"
                        ariaLabel={`Régua ${r.nome}`}
                        disabled={!!motivo || ocupado}
                        title={motivo ?? (ocupado ? 'Gravando…' : r.ativa ? 'Desligar esta régua' : 'Ligar esta régua')}
                    />
                );
            }
            case 'org':
                return <span className="block truncate text-sm font-normal text-gray-700">{nomeDaOrg(r.organization_id)}</span>;
            default:
                return null;
        }
    };

    const sortValue = (key: string, r: ReguaCobranca) => {
        switch (key) {
            case 'regua': return r.nome;
            case 'alvo': return ROTULO_DO_ALVO[r.alvo];
            case 'etapas': return r.etapas?.length ?? 0;
            case 'ativa': return r.ativa ? 1 : 0;
            case 'org': return nomeDaOrg(r.organization_id);
            default: return null;
        }
    };

    const botaoNova = (
        <span className="inline-flex" title={motivoCriar ?? 'Régua de tarefas de equipe ou de contas a pagar. A de clientes fica em Financeiro › Cobrança automática.'}>
            <Button onClick={() => { void nova(); }} disabled={!!motivoCriar}>
                <Plus className="w-[15px] h-[15px]" />
                Nova régua
            </Button>
        </span>
    );

    const ligadas = reguas.filter(r => r.ativa).length;
    const resumo = carregando && reguas.length === 0
        ? 'carregando…'
        : `${reguas.length} ${reguas.length === 1 ? 'régua' : 'réguas'} · ${ligadas} ${ligadas === 1 ? 'ligada' : 'ligadas'}`;

    const conteudo = (
        <div className="space-y-3">
            {erro && (
                <div role="alert" className="flex items-center gap-3 rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="flex-1">Não foi possível carregar as réguas: {erro}</span>
                    <Button variant="secondary" onClick={() => { void carregar(); }}>Tentar de novo</Button>
                </div>
            )}
            <StandardTable<ReguaCobranca>
                storageKey="configuracoes:reguas-cobranca"
                dense
                bare={recolhivel}
                columns={colunas}
                rows={reguas}
                rowKey={chaveDa}
                rowLabel={r => (ehClientes(r) ? `${r.nome} (edita em Financeiro › Cobrança automática)` : `Abrir a régua ${r.nome}`)}
                loading={carregando}
                searchText={r => `${r.nome} ${ROTULO_DO_ALVO[r.alvo]} ${nomeDaOrg(r.organization_id)}`}
                searchPlaceholder="Buscar régua..."
                sortValue={sortValue}
                renderCell={renderCell}
                // A régua de clientes não abre aqui (§18.1): o atalho da coluna de ações leva ao Financeiro.
                onRowClick={r => { if (!ehClientes(r)) setAberta(r); }}
                rowClassName={r => (ehClientes(r) ? 'cursor-default' : '')}
                toolbarRight={recolhivel ? undefined : botaoNova}
                actions={{
                    width: 230,
                    render: r => ehClientes(r)
                        ? (
                            <button type="button" onClick={e => { e.stopPropagation(); irParaFinanceiro(); }}
                                className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 hover:bg-blue-50 rounded-[6px] transition-all">
                                Editar em Financeiro › Cobrança automática
                                <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                        )
                        : (
                            <div className="flex items-center justify-end gap-1.5">
                                <ActionIconButton kind={motivoNaOrg(r.organization_id) ? 'view' : 'edit'}
                                    title={motivoNaOrg(r.organization_id) ? 'Ver régua' : 'Editar régua'}
                                    onClick={e => { e.stopPropagation(); setAberta(r); }} />
                            </div>
                        ),
                }}
                empty={{
                    icon: <BellRing className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                    title: 'Nenhuma régua de cobrança ainda',
                    subtitle: 'Crie uma régua para avisar a equipe das tarefas ou lembrar as contas a pagar. A régua de clientes nasce em Financeiro › Cobrança automática.',
                }}
            />
        </div>
    );

    return (
        <>
            {recolhivel ? (
                <SecaoRecolhivel chave="rotinas-automaticas:reguas" icone={<BellRing className="w-4 h-4 text-blue-600 shrink-0" />}
                    titulo="Réguas de cobrança" resumo={resumo} acoes={botaoNova}>
                    <div className="p-3">{conteudo}</div>
                </SecaoRecolhivel>
            ) : (
                <div className="space-y-3">
                    <div className="flex items-start gap-4">
                        <div className="p-3 bg-blue-50 rounded-[10px]">
                            <BellRing className="w-6 h-6 text-blue-600" />
                        </div>
                        <div>
                            <h3 className="text-base font-semibold text-gray-800">Réguas de cobrança</h3>
                            <p className="text-sm text-gray-500 mt-1">
                                Avisos por e-mail e WhatsApp antes, no dia ou depois do vencimento — {resumo}. Horários de Brasília.
                            </p>
                        </div>
                    </div>
                    {conteudo}
                </div>
            )}

            <ReguaSheet
                regua={aberta}
                onFechar={() => setAberta(null)}
                podeEditar={!!aberta && podeNaOrg(aberta.organization_id)}
                nomeDaOrg={nomeDaOrg}
                onAtualizar={atualizar}
                onRemover={remover}
                avisar={avisar}
                confirm={confirm}
            />
            {orgTargetModal}
            {aviso && (
                <div
                    role={aviso.tipo === 'erro' ? 'alert' : 'status'}
                    className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-[10px] shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                        aviso.tipo === 'sucesso' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                    }`}
                >
                    {aviso.tipo === 'sucesso' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                    {aviso.mensagem}
                </div>
            )}
        </>
    );
}

// ── Sheet da régua ────────────────────────────────────────────

function ReguaSheet({ regua, onFechar, podeEditar, nomeDaOrg, onAtualizar, onRemover, avisar, confirm }: {
    regua: ReguaCobranca | null;
    onFechar: () => void;
    podeEditar: boolean;
    nomeDaOrg: (id: string) => string;
    onAtualizar: (r: ReguaCobranca) => void;
    onRemover: (id: string) => void;
    avisar: (m: string, t?: 'sucesso' | 'erro') => void;
    confirm: ReturnType<typeof useConfirm>;
}) {
    const organizations = useStore(s => s.organizations);
    const emailDaSessao = useStore(s => s.session?.user?.email);
    const emailDoPerfil = useStore(s => s.currentProfile?.email);
    const meuEmail = (emailDaSessao ?? emailDoPerfil ?? '').toLowerCase();

    const [nome, setNome] = React.useState('');
    // Alvo: escolhido ao criar; depois fica fixo (as variáveis dos textos dependem dele).
    const [alvoNovo, setAlvoNovo] = React.useState<AlvoNovo>('tarefa_equipe');
    const [ativa, setAtiva] = React.useState(false);
    const [destinatarios, setDestinatarios] = React.useState<string[]>([]);
    const [erro, setErro] = React.useState<string | null>(null);
    const [salvando, setSalvando] = React.useState(false);
    const [savedAt, setSavedAt] = React.useState<number | null>(null);
    const [etapaAberta, setEtapaAberta] = React.useState<EtapaCobranca | null>(null);
    const [etapaSuja, setEtapaSuja] = React.useState(false);
    const [gravandoEtapa, setGravandoEtapa] = React.useState<Set<string>>(() => new Set());
    const { dirty, markDirty, markSaved, confirmDiscard } = useUnsavedChanges();
    const id = React.useId();

    const reguaId = regua?.id ?? null;
    const criando = !!regua && !regua.id;
    const membros = React.useMemo(
        () => organizations.find(o => o.id === regua?.organization_id)?.members ?? [],
        [organizations, regua?.organization_id],
    );

    // Abriu outra régua (ou a mesma acabou de ser criada): o formulário recomeça dela.
    const chaveAberta = regua ? `${regua.organization_id}:${regua.alvo}:${regua.id ?? 'nova'}` : '';
    React.useEffect(() => {
        if (!regua) return;
        setNome(regua.nome);
        setAtiva(regua.ativa);
        if (regua.alvo !== 'titulo_receber') setAlvoNovo(regua.alvo);
        // Quem cria uma régua de contas a pagar já vem marcado: o app sabe quem é.
        const eu = membros.find(m => m.email?.toLowerCase() === meuEmail)?.userId;
        setDestinatarios(regua.id ? regua.destinatarios : (regua.alvo === 'conta_pagar' && eu ? [eu] : []));
        setErro(null);
        setEtapaAberta(null);
        markSaved();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chaveAberta]);

    if (!regua) return <Sheet open={false} onClose={onFechar}><div /></Sheet>;

    const motivo = podeEditar ? null : MOTIVO_SEM_EDICAO_COBRANCA;
    const etapas = regua.etapas ?? [];
    const alvo: AlvoRegua = criando ? alvoNovo : regua.alvo;

    const escolherAlvo = (a: AlvoNovo) => {
        // Nome ainda o padrão do alvo anterior: acompanha o novo; nome digitado fica.
        if (nome === NOME_PADRAO_DA_REGUA[alvoNovo]) setNome(NOME_PADRAO_DA_REGUA[a]);
        const eu = membros.find(m => m.email?.toLowerCase() === meuEmail)?.userId;
        setDestinatarios(a === 'conta_pagar' && eu ? [eu] : []);
        setAlvoNovo(a);
        setErro(null);
        markDirty();
    };

    const validar = (): string | null => {
        const n = nome.trim();
        if (!n) return 'Dê um nome à régua.';
        if (n.length > 120) return 'O nome vai até 120 caracteres.';
        if (alvo === 'conta_pagar' && destinatarios.length === 0) return 'Escolha pelo menos uma pessoa para receber os avisos.';
        if (destinatarios.length > 50) return 'No máximo 50 pessoas por régua.';
        return null;
    };

    const salvar = async () => {
        if (!podeEditar) return;
        const problema = validar();
        if (problema) { setErro(problema); return; }
        setSalvando(true);
        setErro(null);
        try {
            const salva = await dunningService.upsertRegua({ ...regua, alvo, nome, ativa, destinatarios });
            if (criando && salva.id && alvo !== 'titulo_receber') {
                // Nasce com as etapas de exemplo (e desligada, se o usuário não ligou): nada sai antes de ele conferir.
                let exemplos: EtapaCobranca[] = [];
                try {
                    exemplos = await dunningService.criarEtapasDeExemplo({ id: salva.id, organization_id: salva.organization_id, alvo: alvoNovo });
                } catch (e) {
                    avisar(`Régua criada, mas as etapas de exemplo não: ${errorMessage(e, 'erro desconhecido')}. Acrescente as etapas aqui.`, 'erro');
                }
                onAtualizar({ ...salva, etapas: exemplos });
                avisar('Régua criada, com etapas de exemplo. Confira os textos e ligue quando estiver pronta.');
            } else {
                onAtualizar({ ...salva, etapas });
                avisar('Régua salva.');
            }
            markSaved();
            setSavedAt(Date.now());
        } catch (e) {
            setErro(`Não foi possível gravar a régua: ${errorMessage(e, 'erro desconhecido')}`);
        } finally {
            setSalvando(false);
        }
    };

    const excluirRegua = async () => {
        if (!regua.id) return;
        const ok = await confirm({
            title: `Excluir a régua "${regua.nome}"?`,
            message: `As ${etapas.length} etapas e o histórico de envios dela também são apagados. Essa ação não pode ser desfeita.`,
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await dunningService.deleteRegua(regua.id);
            onRemover(regua.id);
            avisar('Régua excluída.');
        } catch (e) {
            avisar(`Não foi possível excluir a régua: ${errorMessage(e, 'erro desconhecido')}`, 'erro');
        }
    };

    const comEtapas = (lista: EtapaCobranca[]) => onAtualizar({ ...regua, etapas: [...lista].sort((a, b) => a.days_offset - b.days_offset || a.trigger_hour - b.trigger_hour) });

    const salvarEtapa = async (e: EtapaCobranca): Promise<EtapaCobranca> => {
        const gravada = await dunningService.upsertEtapa({ ...e, regua_id: reguaId, organization_id: regua.organization_id });
        comEtapas(etapas.some(x => x.id === gravada.id) ? etapas.map(x => (x.id === gravada.id ? gravada : x)) : [...etapas, gravada]);
        avisar(e.id ? 'Etapa salva.' : 'Etapa criada.');
        return gravada;
    };

    const excluirEtapa = async (e: EtapaCobranca) => {
        if (!e.id) return;
        const ok = await confirm({
            title: `Excluir a etapa "${e.name}"?`,
            message: 'O histórico de envios desta etapa também é apagado. Essa ação não pode ser desfeita.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await dunningService.deleteEtapa(e.id);
            comEtapas(etapas.filter(x => x.id !== e.id));
            avisar('Etapa excluída.');
        } catch (err) {
            avisar(`Não foi possível excluir a etapa: ${errorMessage(err, 'erro desconhecido')}`, 'erro');
        }
    };

    const alternarEtapa = async (e: EtapaCobranca) => {
        if (!e.id) return;
        const chave = e.id;
        setGravandoEtapa(prev => new Set(prev).add(chave));
        try {
            const gravada = await dunningService.upsertEtapa({ ...e, is_active: !e.is_active });
            comEtapas(etapas.map(x => (x.id === chave ? gravada : x)));
        } catch (err) {
            avisar(`Não foi possível ${e.is_active ? 'desligar' : 'ligar'} a etapa: ${errorMessage(err, 'erro desconhecido')}`, 'erro');
        } finally {
            setGravandoEtapa(prev => { const s = new Set(prev); s.delete(chave); return s; });
        }
    };

    // X do cabeçalho e "Voltar": perguntam se há pendência (na régua ou na etapa aberta). O Esc e o
    // clique fora passam pelo `dirty` do Sheet, que já pergunta — por isso o onClose dele fecha direto.
    const fechar = async () => {
        if (etapaSuja) {
            if (!await confirm({ ...CONFIRMAR_SAIDA, message: 'Há alterações não salvas na etapa. Se sair agora, elas serão perdidas.' })) return;
        } else if (!await confirmDiscard()) return;
        onFechar();
    };

    const motivoNovaEtapa = motivo ?? (criando ? 'Crie a régua primeiro; depois acrescente as etapas.' : null);
    const alternarDestinatario = (userId: string) => {
        setDestinatarios(prev => (prev.includes(userId) ? prev.filter(x => x !== userId) : [...prev, userId]));
        setErro(null);
        markDirty();
    };

    return (
        <Sheet open onClose={onFechar} size="2xl" dirty={dirty || etapaSuja}>
            <SheetHeader onClose={() => { void fechar(); }}>
                <SheetTitle>
                    {etapaAberta
                        ? (etapaAberta.id ? (motivo ? 'Ver etapa' : 'Editar etapa') : 'Nova etapa')
                        : (criando ? 'Nova régua' : (motivo ? 'Ver régua' : 'Editar régua'))}
                </SheetTitle>
                <SheetDescription>{ROTULO_DO_ALVO[alvo]} · {nomeDaOrg(regua.organization_id)}{etapaAberta ? ` · ${regua.nome}` : ''}</SheetDescription>
            </SheetHeader>

            {etapaAberta ? (
                <SheetPanel className="px-6 py-5">
                    <EtapaForm
                        key={etapaAberta.id ?? 'nova'}
                        alvo={alvo}
                        etapa={etapaAberta}
                        onSalvar={salvarEtapa}
                        onCancelar={() => { setEtapaAberta(null); setEtapaSuja(false); }}
                        podeEditar={podeEditar}
                        motivo={motivo}
                        onDirtyChange={setEtapaSuja}
                    />
                </SheetPanel>
            ) : (
                <>
                    <SheetPanel className="px-6 py-5 space-y-8">
                        {motivo && (
                            <div className="flex items-start gap-2 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{motivo}</span>
                            </div>
                        )}
                        {erro && (
                            <div role="alert" className="flex items-start gap-2 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{erro}</span>
                            </div>
                        )}

                        <fieldset disabled={!podeEditar} className="space-y-4 min-w-0">
                            <SecaoTitulo icon={Settings2} titulo="Régua" />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                                <div className="space-y-1.5 sm:col-span-2">
                                    <label htmlFor={`${id}-nome`} className={ROTULO}>Nome da régua</label>
                                    <input id={`${id}-nome`} type="text" value={nome} maxLength={120}
                                        onChange={e => { setNome(e.target.value); setErro(null); markDirty(); }} className={CAMPO} />
                                </div>
                                <div className="space-y-1.5">
                                    <label htmlFor={`${id}-alvo`} className={ROTULO}>Para quem</label>
                                    {criando ? (
                                        <select id={`${id}-alvo`} value={alvoNovo} onChange={e => escolherAlvo(e.target.value as AlvoNovo)} className={CAMPO}>
                                            <option value="tarefa_equipe">{ROTULO_DO_ALVO.tarefa_equipe}</option>
                                            <option value="conta_pagar">{ROTULO_DO_ALVO.conta_pagar}</option>
                                        </select>
                                    ) : (
                                        // Fixo depois de criada: as etapas e as variáveis dos textos dependem do alvo.
                                        <p id={`${id}-alvo`} className="h-9 flex items-center text-sm text-gray-900" title="Não muda depois de criada: as variáveis dos textos dependem dele.">{ROTULO_DO_ALVO[alvo]}</p>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <span className={ROTULO}>Situação</span>
                                    <label className="inline-flex h-9 items-center gap-2 text-sm text-gray-700 cursor-pointer">
                                        <input type="checkbox" checked={ativa} onChange={e => { setAtiva(e.target.checked); setErro(null); markDirty(); }} className="w-4 h-4 accent-blue-600" />
                                        Régua ligada
                                    </label>
                                </div>
                            </div>
                            {alvo === 'tarefa_equipe' && (
                                <p className="text-sm text-gray-600">
                                    Quem recebe: o responsável de cada tarefa de equipe em aberto (o colaborador com login; sem login, quem criou a tarefa). Para quando a tarefa é concluída.
                                </p>
                            )}
                            {criando && alvo !== 'titulo_receber' && (
                                <div className="rounded-[10px] border border-blue-100 bg-blue-50/60 px-3 py-2 text-sm text-blue-900">
                                    Nasce com {EXEMPLOS_DE_ETAPAS[alvo].length === 1 ? 'a etapa de exemplo' : 'as etapas de exemplo'}:{' '}
                                    {EXEMPLOS_DE_ETAPAS[alvo].map(m => resumoDaEtapa(m, alvo).toLowerCase()).join('; ')}.
                                    Depois de criar, mude, apague ou acrescente etapas aqui.
                                </div>
                            )}
                        </fieldset>

                        {alvo === 'conta_pagar' && (
                            <fieldset disabled={!podeEditar} className="space-y-4 min-w-0">
                                <SecaoTitulo icon={Users} titulo="Quem recebe" resumo={`${destinatarios.length} ${destinatarios.length === 1 ? 'pessoa' : 'pessoas'}`} />
                                {membros.length === 0 ? (
                                    <p className="text-sm text-gray-600">Nenhum membro desta organização carregado. Confira em Minha organização › Usuários.</p>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                                        {membros.map(m => {
                                            const semLogin = !m.userId;
                                            return (
                                                <label key={m.id}
                                                    title={semLogin ? 'Ainda não entrou no app: sem usuário para receber o aviso.' : m.email}
                                                    className={`inline-flex items-center gap-2 text-sm ${semLogin ? 'text-gray-500 cursor-not-allowed' : 'text-gray-700 cursor-pointer'}`}>
                                                    <input type="checkbox" className="w-4 h-4 accent-blue-600" disabled={semLogin}
                                                        checked={!!m.userId && destinatarios.includes(m.userId)}
                                                        onChange={() => m.userId && alternarDestinatario(m.userId)} />
                                                    <span>{m.name || m.email}</span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </fieldset>
                        )}

                        <div className="space-y-4">
                            <SecaoTitulo
                                icon={ListChecks}
                                titulo="Etapas"
                                resumo={criando ? undefined : resumoCurtoDasEtapas(etapas)}
                                acoes={(
                                    <span className="inline-flex" title={motivoNovaEtapa ?? undefined}>
                                        <Button variant="secondary" disabled={!!motivoNovaEtapa}
                                            onClick={() => setEtapaAberta(etapaEmBranco(alvo, regua.organization_id, reguaId))}>
                                            <Plus className="w-[15px] h-[15px]" />
                                            Nova etapa
                                        </Button>
                                    </span>
                                )}
                            />
                            {!criando && (
                                <TabelaDeEtapas
                                    storageKey={`configuracoes:reguas-cobranca:etapas:${alvo}`}
                                    alvo={alvo}
                                    etapas={etapas}
                                    dense
                                    motivoSemEdicao={() => motivo}
                                    onAbrir={setEtapaAberta}
                                    onExcluir={e => { void excluirEtapa(e); }}
                                    onAlternar={e => { void alternarEtapa(e); }}
                                    gravando={gravandoEtapa}
                                    empty={{ title: 'Nenhuma etapa', subtitle: 'Sem etapa a régua não manda nada. Use "Nova etapa".' }}
                                />
                            )}
                        </div>
                    </SheetPanel>
                    <SheetFooter>
                        {!criando && (
                            <span className="inline-flex mr-auto" title={motivo ?? undefined}>
                                <Button variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" disabled={!!motivo} onClick={() => { void excluirRegua(); }}>
                                    <Trash2 className="w-[15px] h-[15px]" />
                                    Excluir régua
                                </Button>
                            </span>
                        )}
                        {!criando && <SaveStatus dirty={dirty} savedAt={savedAt} />}
                        <Button variant="ghost" onClick={() => { void fechar(); }}>{criando ? 'Cancelar' : 'Voltar'}</Button>
                        <span className="inline-flex" title={motivo ?? (!criando && !dirty ? 'Nada a salvar: nenhuma alteração.' : undefined)}>
                            <Button onClick={() => { void salvar(); }} disabled={!!motivo || salvando || (!criando && !dirty)}>
                                {salvando ? 'Salvando…' : criando ? 'Criar régua' : 'Salvar alterações'}
                            </Button>
                        </span>
                    </SheetFooter>
                </>
            )}
        </Sheet>
    );
}
