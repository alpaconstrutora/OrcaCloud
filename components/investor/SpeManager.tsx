import React from 'react';
import { opportunityProjectService } from '../../services/opportunityProjectService';
import { Building2, Plus, Users, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { formatCurrency } from '../../utils/financialMath';
import { speService, SpeEntity, SpePartner } from '../../services/speService';
import { investorService, Investor, investidorVisivelNaOrg } from '../../services/investorService';
import Button from '../ui/Button';
import MoneyCentsInput from '../ui/MoneyCentsInput';
import { useToast } from '../../hooks/useToast';
import { errorMessage } from '../../hooks/useOrgContext';
import CapitalCallPanel from './CapitalCallPanel';
import DistribuirResultadoPanel from './DistribuirResultadoPanel';

interface Props {
    /** A org do topo; `null` = "Todas" (lista as SPEs de todas). REGRA #5. */
    organizationId: string | null;
    isAdmin?: boolean;
    userEmail?: string;
}

/*
 * 30/11/2026 (pedido do usuário: "Em empreendimento > visão geral > formulario Organização: define qual é a SPE"):
 * a SPE é a Organização — uma por organização, criada pelo banco com o primeiro empreendimento dela, com o nome e o
 * CNPJ da organização (aplicar_20271130920000; plano docs/planos/2026-11-30-spe-e-a-organizacao-do-empreendimento.md).
 * Aqui não se cria nem se exclui SPE: só a obra, o capital social, os sócios e as chamadas de capital.
 */

// A RLS de `spe_entities`/`spe_partners` (e as RPCs de capital, que rodam como
// quem chama) só deixa owner/admin gravar: 42501 é "você não pode", não "deu pau".
const motivoDaFalha = (err: unknown, fallback: string): string => {
    const code = (err as { code?: unknown } | null)?.code;
    if (code === '42501') return 'Sem permissão: só proprietário ou administrador da organização altera SPEs e sócios.';
    return errorMessage(err, fallback);
};

const SpeManager: React.FC<Props> = ({ organizationId, isAdmin, userEmail }) => {
    const { showToast } = useToast();
    const [entities, setEntities] = React.useState<SpeEntity[]>([]);
    const [investors, setInvestors] = React.useState<Investor[]>([]);
    const [loading, setLoading] = React.useState(true);
    // Carga que falhou NÃO pode cair no "Nenhuma SPE cadastrada" — afirmaria que
    // não há dado quando só não se conseguiu ler.
    const [loadError, setLoadError] = React.useState<string | null>(null);
    const [expanded, setExpanded] = React.useState<string | null>(null);
    const [partners, setPartners] = React.useState<Record<string, SpePartner[]>>({});
    // Fase 4 do plano 2026-11-21-imovib-oportunidades-consolidacao: a SPE grava a obra dela (o portal mostra o nome
    // da obra da SPE). As obras são as da organização DA SPE, lidas ao abrir o cartão.
    const [obras, setObras] = React.useState<Record<string, { id: string; name: string }[]>>({});
    const [dados, setDados] = React.useState<Record<string, { project_id: string; capital_social: number | '' }>>({});
    const [savingEntity, setSavingEntity] = React.useState<string | null>(null);
    // partner add form per SPE
    const [partnerForm, setPartnerForm] = React.useState<Record<string, { investor_id: string; ownership_pct: number; capital_calls_total: number }>>({});

    const load = React.useCallback(() => {
        setLoading(true);
        setLoadError(null);
        Promise.all([
            speService.list(organizationId),
            investorService.listInvestors(organizationId ?? undefined),
        ]).then(([spes, invs]) => {
            setEntities(spes);
            setInvestors(invs);
        }).catch(err => {
            console.error('Error loading SPE data', err);
            setLoadError(motivoDaFalha(err, 'Erro desconhecido.'));
        }).finally(() => setLoading(false));
    }, [organizationId]);

    React.useEffect(() => { load(); }, [load]);

    const loadPartners = async (speId: string) => {
        if (partners[speId]) return;
        try {
            const data = await speService.listPartners(speId);
            setPartners(p => ({ ...p, [speId]: data }));
        } catch (err) {
            console.error('Error loading SPE partners', err);
            showToast(`Não foi possível carregar os sócios da SPE. ${motivoDaFalha(err, '')}`.trim(), 'error');
        }
    };

    const handleExpand = async (entity: SpeEntity) => {
        const id = entity.id!;
        const next = expanded === id ? null : id;
        setExpanded(next);
        if (!next) return;
        setDados(d => d[id] ? d : { ...d, [id]: { project_id: entity.project_id ?? '', capital_social: entity.capital_social ?? 0 } });
        if (!obras[entity.organization_id]) {
            opportunityProjectService.listForOrg(entity.organization_id)
                .then(lista => setObras(o => ({ ...o, [entity.organization_id]: lista })))
                .catch(err => console.error('Erro ao carregar as obras', err));
        }
        await loadPartners(id);
    };

    /** Obra e capital social da SPE (nome e CNPJ são os da Organização — o banco repõe). */
    const handleSaveEntity = async (entity: SpeEntity) => {
        const d = dados[entity.id!];
        if (!d) return;
        setSavingEntity(entity.id!);
        try {
            const saved = await speService.save({
                ...entity,
                project_id: d.project_id || null,
                capital_social: d.capital_social === '' ? 0 : d.capital_social,
            });
            setEntities(prev => prev.map(e => e.id === saved.id ? saved : e));
            showToast('SPE salva.');
        } catch (err) {
            console.error('Error saving SPE', err);
            showToast(`Erro ao salvar a SPE. ${motivoDaFalha(err, '')}`.trim(), 'error');
        } finally {
            setSavingEntity(null);
        }
    };

    const handleAddPartner = async (speId: string) => {
        const f = partnerForm[speId];
        if (!f?.investor_id) { showToast('Selecione um investidor.', 'error'); return; }
        try {
            const saved = await speService.savePartner({
                spe_entity_id: speId,
                investor_id: f.investor_id,
                ownership_pct: f.ownership_pct || 0,
                // Fase C2 (plano 2026-11-21-portal-do-investidor-consolidacao): chamado e integralizado só nascem das
                // chamadas de capital (painel abaixo) — o pagamento vira aporte no extrato do investidor.
                capital_calls_total: 0,
                capital_paid: 0,
                quota_count: 1,
            });
            const inv = investors.find(i => i.id === f.investor_id);
            setPartners(prev => ({
                ...prev,
                [speId]: [...(prev[speId] || []), { ...saved, investor_name: inv?.name, investor_email: inv?.email }],
            }));
            setPartnerForm(prev => ({ ...prev, [speId]: { investor_id: '', ownership_pct: 0, capital_calls_total: 0 } }));
        } catch (err) {
            console.error('Error adding partner', err);
            showToast(`Erro ao adicionar sócio. ${motivoDaFalha(err, '')}`.trim(), 'error');
        }
    };

    const totalPct = (speId: string) =>
        (partners[speId] || []).reduce((a, p) => a + Number(p.ownership_pct), 0);

    if (loading) return <div className="py-12 text-center text-sm text-gray-400">Carregando SPEs...</div>;

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-xl font-semibold text-gray-900">Gestão de SPEs</h3>
                <p className="text-sm text-slate-500 mt-1">
                    A SPE é a Organização do empreendimento (Empreendimento › Visão geral › Organização): uma por organização, com o
                    nome e o CNPJ dela. Aqui ficam a obra, o capital social, os sócios e as chamadas de capital.
                </p>
            </div>

            {loadError ? (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
                    <AlertCircle className="w-10 h-10 text-red-300 mx-auto mb-4" />
                    <p className="text-sm font-bold text-gray-700">Não foi possível carregar as SPEs.</p>
                    <p className="text-sm text-gray-500 mt-1">{loadError}</p>
                    <button onClick={load} className="mt-4 text-sm font-medium text-blue-600 hover:text-blue-800">
                        Tentar de novo
                    </button>
                </div>
            ) : entities.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
                    <Building2 className="w-10 h-10 text-gray-200 mx-auto mb-4" />
                    <p className="text-sm font-medium text-gray-700">Nenhuma SPE.</p>
                    <p className="text-sm text-gray-500 mt-1">A SPE nasce com o primeiro empreendimento da organização.</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {entities.map(entity => {
                        const isOpen = expanded === entity.id;
                        const pts = partners[entity.id!] || [];
                        const pct = totalPct(entity.id!);

                        return (
                            <div key={entity.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                                <div className="p-5 flex items-center gap-4 cursor-pointer hover:bg-gray-50/50"
                                    onClick={() => handleExpand(entity)}>
                                    <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                                        <Building2 className="w-5 h-5" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-bold text-gray-900">{entity.name}</p>
                                        <p className="text-xs text-gray-400">{entity.cnpj || 'CNPJ não informado'} • Capital: {formatCurrency(entity.capital_social)}</p>
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0">
                                        <span className="text-xs font-bold text-gray-500 flex items-center gap-1">
                                            <Users className="w-3.5 h-3.5" /> {pts.length || '—'} sócios
                                        </span>
                                        {isOpen ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                                    </div>
                                </div>

                                {isOpen && (
                                    <div className="border-t border-gray-50 p-5 space-y-4 animate-in fade-in duration-150">
                                        {isAdmin && dados[entity.id!] && (
                                            <div className="flex flex-wrap gap-3 items-end">
                                                <label className="flex flex-col gap-1.5">
                                                    <span className="text-xs font-semibold text-slate-500">Obra</span>
                                                    <select value={dados[entity.id!].project_id}
                                                        onChange={e => setDados(d => ({ ...d, [entity.id!]: { ...d[entity.id!], project_id: e.target.value } }))}
                                                        className="px-3 h-9 border border-gray-300 rounded-[6px] text-sm text-gray-900 bg-white min-w-56 focus:outline-none focus:ring-2 focus:ring-blue-500 enabled:hover:border-gray-400">
                                                        <option value="">Sem obra</option>
                                                        {(obras[entity.organization_id] ?? []).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                                                    </select>
                                                </label>
                                                <label className="flex flex-col gap-1.5">
                                                    <span className="text-xs font-semibold text-slate-500">Capital social (R$)</span>
                                                    <MoneyCentsInput value={dados[entity.id!].capital_social}
                                                        onChange={v => setDados(d => ({ ...d, [entity.id!]: { ...d[entity.id!], capital_social: v === '' ? '' : Number(v) } }))}
                                                        className="px-3 h-9 border border-gray-300 rounded-[6px] text-sm text-gray-900 w-40 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                                                        placeholder="0,00" />
                                                </label>
                                                <Button size="sm" onClick={() => void handleSaveEntity(entity)} disabled={savingEntity === entity.id}
                                                    title={savingEntity === entity.id ? 'Salvando…' : undefined} className="rounded-[6px]">
                                                    {savingEntity === entity.id ? 'Salvando...' : 'Salvar'}
                                                </Button>
                                            </div>
                                        )}
                                        {/* % total warning */}
                                        {pts.length > 0 && Math.abs(pct - 100) > 0.01 && (
                                            <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 p-3 rounded-xl">
                                                <AlertCircle className="w-4 h-4 shrink-0" />
                                                Participações somam {pct.toFixed(2)}% (deveria ser 100%)
                                            </div>
                                        )}

                                        {/* Partners table */}
                                        {pts.length > 0 && (
                                            <table className="w-full text-left">
                                                <thead>
                                                    <tr className="text-xs font-medium text-slate-500">
                                                        <th className="pb-2">Sócio</th>
                                                        <th className="pb-2 text-right">%</th>
                                                        <th className="pb-2 text-right">Chamado</th>
                                                        <th className="pb-2 text-right">Pago</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-50">
                                                    {pts.map(p => {
                                                        return (
                                                            <tr key={p.id} className="text-sm">
                                                                <td className="py-2">
                                                                    <p className="font-medium text-gray-900">{p.investor_name || '—'}</p>
                                                                    <p className="text-xs text-gray-400">{p.investor_email}</p>
                                                                </td>
                                                                <td className="py-2 text-right text-sm font-normal text-gray-600">{Number(p.ownership_pct).toFixed(2)}%</td>
                                                                <td className="py-2 text-right text-sm font-medium text-gray-800">{formatCurrency(Number(p.capital_calls_total))}</td>
                                                                <td className="py-2 text-right text-sm font-medium text-gray-800">{formatCurrency(Number(p.capital_paid))}</td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        )}

                                        {/* Add partner form (admin) */}
                                        {isAdmin && (
                                            <div className="flex flex-wrap gap-3 items-end pt-2 border-t border-gray-50">
                                                <label className="flex flex-col gap-1">
                                                    <span className="text-xs font-semibold text-slate-500">Investidor</span>
                                                    <select
                                                        value={partnerForm[entity.id!]?.investor_id || ''}
                                                        onChange={e => setPartnerForm(f => ({ ...f, [entity.id!]: { ...f[entity.id!], investor_id: e.target.value } }))}
                                                        className="px-2 py-1.5 border border-gray-300 rounded-lg text-form-input focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-40 bg-white enabled:hover:border-gray-400"
                                                    >
                                                        <option value="">Selecione...</option>
                                                        {/* Sócio = investidor da org DA SPE (dono ou compartilhado com ela). */}
                                                        {investors.filter(i => investidorVisivelNaOrg(i, entity.organization_id)).map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                                                    </select>
                                                </label>
                                                <label className="flex flex-col gap-1">
                                                    <span className="text-xs font-semibold text-slate-500">Participação (%)</span>
                                                    <input type="number" min="0" max="100" step="0.01"
                                                        value={partnerForm[entity.id!]?.ownership_pct || ''}
                                                        onChange={e => setPartnerForm(f => ({ ...f, [entity.id!]: { ...f[entity.id!], ownership_pct: parseFloat(e.target.value) || 0 } }))}
                                                        className="w-24 px-2 py-1.5 border border-gray-300 rounded-lg text-form-input focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                                                        placeholder="0"
                                                    />
                                                </label>
                                                <Button
                                                    size="sm"
                                                    onClick={() => handleAddPartner(entity.id!)}
                                                    className="flex items-center gap-1 rounded-lg text-button"
                                                >
                                                    <Plus className="w-4 h-4" /> Sócio
                                                </Button>
                                            </div>
                                        )}

                                        {pts.length > 0 && isAdmin && (
                                            <div className="flex justify-end">
                                                <DistribuirResultadoPanel speId={entity.id!} speName={entity.name} semObra={!entity.project_id} partners={pts} />
                                            </div>
                                        )}

                                        {pts.length > 0 && (
                                            <CapitalCallPanel
                                                organizationId={entity.organization_id}
                                                speEntityId={entity.id!}
                                                partners={pts}
                                                isAdmin={isAdmin}
                                                userEmail={userEmail}
                                                semObra={!entity.project_id}
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default SpeManager;
