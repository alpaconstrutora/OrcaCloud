import React from 'react';
import { X, Building2, Eye, EyeOff, Unlink } from 'lucide-react';
import {
    InvestorOpportunity, OpportunityStatus, OpportunityType,
    OPPORTUNITY_STATUS_LABELS, OPPORTUNITY_TYPE_LABELS,
    investorPortalService, type LocalDaOportunidade, type FotoDaVitrine,
} from '../../services/investorPortalService';
import { ROTULO_DO_PARECER } from '../../utils/imovibParecer';
import { nomeParaOInvestidor } from '../../utils/nomeParaOInvestidor';
import { imovibService } from '../../services/imovibService';
import { speService, type SpeEntity } from '../../services/speService';
import { ImovibStudy } from '../../types';
import type { ImovibStudyVersion } from '../../utils/imovibVersoes';
import Button from '../ui/Button';
import { useConfirmOuNulo } from '../ui/confirm';
import { avisoDeRetornoAbaixoDaTaxa } from '../../utils/oportunidadeNumerosDaVersao';
import MoneyCentsInput from '../ui/MoneyCentsInput';
import CampoDaCapa from './CampoDaCapa';
import CampoDasVistas from './CampoDasVistas';
import { motivoDasVistas, vistasDaLanding, type LandingDaOportunidadeConfig, type VistaDaLanding } from '../../utils/landingDaOportunidade';
import { lerMidiasDaCapa, primeiraImagem, tipoPelaUrl, type MidiaDaCapa } from '../../utils/capaDaOportunidade';

interface Props {
    initial?: Partial<InvestorOpportunity>;
    organizationId: string;
    onSave: (data: Omit<InvestorOpportunity, 'id' | 'created_at'>) => void;
    onClose: () => void;
}

const STATUSES: OpportunityStatus[] = ['estudo', 'viabilidade', 'lancamento', 'captacao', 'encerrada'];
const TYPES: OpportunityType[] = ['incorporacao', 'loteamento', 'obra_privada', 'obra_publica'];


const OpportunityForm: React.FC<Props> = ({ initial, organizationId, onSave, onClose }) => {
    const [studies, setStudies] = React.useState<ImovibStudy[]>([]);

    // Fase 4: a SPE que recebe o dinheiro (chamado e integralizado vêm dos sócios dela). Desde 30/11/2026 é a
    // Organização (a do Empreendimento do estudo): o banco a põe ao salvar (aplicar_20271130930000) — aqui só se lê.
    const [spes, setSpes] = React.useState<SpeEntity[]>([]);
    React.useEffect(() => {
        speService.list(organizationId).then(setSpes).catch(err => console.error('Erro ao carregar as SPEs', err));
    }, [organizationId]);

    React.useEffect(() => {
        imovibService.getStudies(organizationId)
            .then(setStudies)
            .catch(err => console.error('Erro ao carregar estudos do IMOVIB', err));
    }, [organizationId]);

    // Sub-estados para gerenciamento de listas dinâmicas no formulário
    const [form, setForm] = React.useState<Omit<InvestorOpportunity, 'id' | 'created_at'>>({
        organization_id: organizationId,
        title: initial?.title ?? '',
        subtitle: initial?.subtitle ?? '',
        status: initial?.status ?? 'estudo',
        opportunity_type: initial?.opportunity_type,
        thumbnail_url: initial?.thumbnail_url ?? '',
        ticket_min: initial?.ticket_min ?? null,
        contato_whatsapp: initial?.contato_whatsapp ?? null,
        captacao_ate: initial?.captacao_ate ?? null,
        is_published: initial?.is_published ?? false,
        imovib_study_id: initial?.imovib_study_id ?? null,
        imovib_version_id: initial?.imovib_version_id ?? null,
    });

    const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
        setForm(prev => ({ ...prev, [k]: v }));

    // Frases da landing (`/apresentacao/<token>`), uma por linha. O resto de `landing` (vistas, E2) é preservado.
    const [frases, setFrases] = React.useState(() => (initial?.landing?.frases ?? []).join('\n'));
    // E2 (docs/planos/2026-12-04-oportunidade-landing-e2-plano.md): as vistas da seção "Escolha a vista", com os pontos
    // de lazer. Editam-se só aqui (§18.1).
    const [vistas, setVistas] = React.useState<VistaDaLanding[]>(() => vistasDaLanding(initial ?? {}));
    const motivoDoSalvarVistas = motivoDasVistas(vistas);
    const landingParaSalvar = (): LandingDaOportunidadeConfig | null => {
        const lista = frases.split('\n').map(f => f.trim()).filter(Boolean);
        const { frases: _antigas, vistas: _vistasAntigas, ...resto } = initial?.landing ?? {};
        const landing: LandingDaOportunidadeConfig = { ...resto };
        if (lista.length) landing.frases = lista;
        if (vistas.length) landing.vistas = vistas.map(v => ({ ...v, nome: v.nome.trim(), video_url: v.video_url || null }));
        return Object.keys(landing).length ? landing : null;
    };

    // Plano docs/planos/2026-11-15-imovib-investidor-relatorio-e-dashboard.md, Fase 2: com estudo do
    // Imovib, o investidor vê uma VERSÃO congelada; publicar sem ela o banco recusa.
    const [versoes, setVersoes] = React.useState<ImovibStudyVersion[] | null>(null);
    const [erroDasVersoes, setErroDasVersoes] = React.useState<string | null>(null);
    const [voltouParaRascunho, setVoltouParaRascunho] = React.useState(false);
    const confirmar = useConfirmOuNulo();
    // 30/11/2026: publicar versão com VPL negativo avisa e deixa publicar.
    const alternarPublicacao = async () => {
        const aviso = form.is_published ? null : avisoDeRetornoAbaixoDaTaxa(versoes?.find(v => v.id === form.imovib_version_id)?.results);
        if (aviso && confirmar && !(await confirmar({ title: 'Publicar com retorno abaixo da taxa mínima?', message: aviso, variant: 'warning', confirmLabel: 'Publicar mesmo assim' }))) return;
        set('is_published', !form.is_published);
        setVoltouParaRascunho(false);
    };
    React.useEffect(() => {
        if (!form.imovib_study_id) { setVersoes(null); return; }
        let vivo = true;
        setVersoes(null);
        setErroDasVersoes(null);
        imovibService.listarVersoes(form.imovib_study_id)
            .then(l => { if (vivo) setVersoes(l); })
            .catch(err => { if (vivo) { console.error('Erro ao carregar as versões do estudo', err); setVersoes([]); setErroDasVersoes((err as Error).message); } });
        return () => { vivo = false; };
    }, [form.imovib_study_id]);
    // Trocar de estudo limpa a versão; se estava publicada, volta para rascunho (o banco recusaria
    // publicada sem versão) e a tela diz isso. Tirar o estudo não exige versão: continua como está.
    const trocarEstudo = (id: string | null) => {
        const voltou = !!form.is_published && !!id && id !== form.imovib_study_id;
        setVoltouParaRascunho(voltou);
        setForm(prev => ({ ...prev, imovib_study_id: id, imovib_version_id: null, is_published: voltou ? false : prev.is_published }));
    };
    // Fase 2: o que a vitrine LÊ do estudo (local, obra, parecer).
    const [lido, setLido] = React.useState<{ local: LocalDaOportunidade | null; parecer: string | null; empreendimento: string | null; fotos: FotoDaVitrine[] } | null>(null);

    // Capa (30/11/2026): lista de imagens e vídeos com o tempo de cada um (CampoDaCapa). Oportunidade de antes, sem
    // lista e com `thumbnail_url`, abre com essa imagem na lista.
    const [capa, setCapa] = React.useState<MidiaDaCapa[]>(() => {
        const lista = lerMidiasDaCapa(initial?.capa_midias);
        if (lista.length) return lista;
        const url = initial?.thumbnail_url?.trim();
        return url ? [{ url, tipo: tipoPelaUrl(url), segundos: null }] : [];
    });
    // Imagens que as vistas podem usar: as do empreendimento e as da capa (o Garden tem os renders do lazer na capa).
    const imagensDasVistas = React.useMemo(() => {
        const lista: { url: string; legenda: string | null }[] = (lido?.fotos ?? []).map(f => ({ url: f.url, legenda: f.legenda ?? null }));
        capa.filter(m => m.tipo === 'IMAGEM').forEach((m, i) => {
            if (!lista.some(x => x.url === m.url)) lista.push({ url: m.url, legenda: `Imagem da capa ${i + 1}` });
        });
        return lista;
    }, [lido, capa]);
    React.useEffect(() => {
        if (!form.imovib_study_id) { setLido(null); return; }
        let vivo = true;
        setLido(null);
        investorPortalService.lidoDoEstudo(form.imovib_study_id, organizationId)
            .then(l => { if (vivo) setLido(l); })
            .catch(err => { if (vivo) { console.error('Erro ao ler o estudo da oportunidade', err); setLido({ local: null, parecer: null, empreendimento: null, fotos: [] }); } });
        return () => { vivo = false; };
    }, [form.imovib_study_id, organizationId]);
    // Publicar: estudo + versão congelada (decisão D4) e parecer que não seja "reprovar" (item 5.2).
    // O banco confere o mesmo (fn_investor_opportunity_versao_valida).
    const motivoSemVersao = !form.imovib_study_id
        ? 'Vincule o estudo do Imovib: o investidor só vê números da versão congelada.'
        : !form.imovib_version_id
            ? 'Escolha a versão congelada do estudo que o investidor vai ver.'
            : lido?.parecer === 'reprovar'
                ? 'O parecer do estudo é "Reprovar": não se publica.'
                : null;
    const avisoDoParecer = lido && lido.parecer !== 'reprovar' && (!lido.parecer || lido.parecer === 'renegociar')
        ? (lido.parecer ? 'O parecer do estudo é "Renegociar".' : 'O estudo ainda não tem parecer do analista.')
        : null;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.title.trim() || motivoDoSalvarVistas) return;
        // Distâncias e equipe saíram em 29/11/2026 (decisão do usuário: "Excluir isto. Sem necessidade").
        // A 1ª imagem da lista vai em thumbnail_url: as listas e miniaturas mostram a capa num <img>.
        onSave({ ...form, landing: landingParaSalvar(), capa_midias: capa.length ? capa : null, thumbnail_url: primeiraImagem(capa) ?? '' });
    };

    return (
        <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            onClick={onClose}
        >
            <div
                className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between p-8 pb-6 border-b border-gray-100 sticky top-0 bg-white rounded-t-3xl z-10">
                    <div>
                        <span className="text-xs font-black text-blue-600 uppercase tracking-widest">
                            {initial?.id ? 'Editar' : 'Nova'} Oportunidade
                        </span>
                        <h2 className="text-xl font-black text-gray-900 mt-0.5">
                            {initial?.id ? form.title || 'Sem título' : 'Cadastro de Oportunidade'}
                        </h2>
                    </div>
                    <Button variant="ghost" size="icon" onClick={onClose} className="text-gray-400 hover:text-gray-600 hover:bg-gray-100">
                        <X className="w-5 h-5" />
                    </Button>
                </div>

                <form onSubmit={handleSubmit} className="p-8 space-y-8">
                    {/* ── Identificação ─────────────────────────────────── */}
                    <section>
                        <div className="flex items-center gap-2 mb-4">
                            <Building2 className="w-4 h-4 text-blue-600" />
                            <span className="text-xs font-black text-gray-500 uppercase tracking-widest">Identificação</span>
                        </div>
                        <div className="grid grid-cols-1 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1.5">Título (nome interno) *</label>
                                <input
                                    type="text"
                                    required
                                    value={form.title}
                                    onChange={e => set('title', e.target.value)}
                                    placeholder="Ex: Residencial Vila Nova"
                                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 bg-white enabled:hover:border-gray-400"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1.5">Subtítulo / Tagline</label>
                                <input
                                    type="text"
                                    value={form.subtitle ?? ''}
                                    onChange={e => set('subtitle', e.target.value)}
                                    placeholder="Ex: Condomínio fechado alto padrão, 48 unidades"
                                    className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 bg-white enabled:hover:border-gray-400"
                                />
                            </div>
                            <div>
                                <label htmlFor="oportunidade-frases" className="block text-xs font-semibold text-slate-500 mb-1.5">Frases da apresentação</label>
                                <textarea
                                    id="oportunidade-frases"
                                    rows={3}
                                    value={frases}
                                    onChange={e => setFrases(e.target.value)}
                                    placeholder={'Uma por linha. Ex:\nIdealizamos o morar no Cambuí.'}
                                    className="w-full px-4 py-2 border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 bg-white enabled:hover:border-gray-400"
                                />
                                <p className="mt-1 text-xs text-slate-500">Aparecem uma a uma na apresentação (link pessoal). Sem frases, vale o subtítulo.</p>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1.5">Status</label>
                                    <select
                                        value={form.status}
                                        onChange={e => set('status', e.target.value as OpportunityStatus)}
                                        className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 bg-white enabled:hover:border-gray-400"
                                    >
                                        {STATUSES.map(s => <option key={s} value={s}>{OPPORTUNITY_STATUS_LABELS[s]}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1.5">Tipo</label>
                                    <select
                                        value={form.opportunity_type ?? ''}
                                        onChange={e => set('opportunity_type', (e.target.value || undefined) as OpportunityType | undefined)}
                                        className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 bg-white enabled:hover:border-gray-400"
                                    >
                                        <option value="">Selecione...</option>
                                        {TYPES.map(t => <option key={t} value={t}>{OPPORTUNITY_TYPE_LABELS[t]}</option>)}
                                    </select>
                                </div>
                            </div>
                            <CampoDaCapa organizationId={organizationId} midias={capa} onChange={setCapa} fotos={lido?.fotos ?? []}
                                emUso={url => vistas.some(v => v.imagem_url === url || v.video_url === url)} />
                            <CampoDasVistas
                                organizationId={organizationId}
                                empreendimentoId={lido?.local?.empreendimento_id ?? null}
                                vistas={vistas}
                                onChange={setVistas}
                                imagens={imagensDasVistas}
                            />
                        </div>
                    </section>

                    {/* ── Viabilidade Vinculada (IMOVIB) ───────────────────────────────── */}
                    <section className="p-4 bg-blue-50 border border-blue-100 rounded-2xl">
                        <div className="flex items-center gap-2 mb-3">
                            <Building2 className="w-4 h-4 text-blue-600" />
                            <span className="text-xs font-black text-blue-600 uppercase tracking-widest">Viabilidade Vinculada (IMOVIB)</span>
                            <span className="text-xs text-blue-400 ml-1">(opcional)</span>
                        </div>
                        <p className="text-xs text-blue-500 mb-3 leading-relaxed">
                            O investidor vê os números da versão congelada do estudo — VGV, TIR, retorno sobre o capital, prazo, custo,
                            fluxo de caixa, cenários e ficha técnica. Nada disso se digita aqui.
                        </p>
                        <div className="flex items-center gap-2">
                            <select
                                aria-label="Estudo do Imovib"
                                value={form.imovib_study_id ?? ''}
                                onChange={e => trocarEstudo(e.target.value || null)}
                                className="flex-1 px-4 h-9 border border-blue-200 rounded-[6px] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400"
                            >
                                <option value="">Sem vínculo</option>
                                {studies.map(s => (
                                    <option key={s.id} value={s.id}>{s.name} (v{s.version})</option>
                                ))}
                            </select>
                            {form.imovib_study_id && (
                                <Button
                                    variant="secondary"
                                    size="icon"
                                    type="button"
                                    onClick={() => trocarEstudo(null)}
                                    title="Desvincular"
                                    className="text-blue-400 hover:text-red-500 hover:bg-red-50 border-blue-200"
                                >
                                    <Unlink className="w-4 h-4" />
                                </Button>
                            )}
                        </div>
                        {form.imovib_study_id && (
                            <div className="mt-4 space-y-1.5">
                                <label htmlFor="oportunidade-versao" className="block text-xs font-semibold text-slate-500">Versão que o investidor vê</label>
                                <select
                                    id="oportunidade-versao"
                                    value={form.imovib_version_id ?? ''}
                                    onChange={e => { set('imovib_version_id', e.target.value || null); setVoltouParaRascunho(false); }}
                                    disabled={versoes == null}
                                    className="w-full px-4 h-9 border border-blue-200 rounded-[6px] text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 disabled:bg-slate-50"
                                >
                                    <option value="">{versoes == null ? 'Lendo as versões…' : 'Escolha a versão'}</option>
                                    {(versoes ?? []).map(v => (
                                        <option key={v.id} value={v.id}>{v.label} · {new Date(v.created_at).toLocaleDateString('pt-BR')}</option>
                                    ))}
                                </select>
                                {erroDasVersoes && (
                                    <p className="text-xs text-red-700">Não foi possível ler as versões do estudo: {erroDasVersoes}</p>
                                )}
                                {versoes?.length === 0 && !erroDasVersoes && (
                                    <p className="text-xs text-amber-700">Este estudo ainda não tem versão congelada: congele uma na aba Versões do estudo.</p>
                                )}
                                <p className="text-xs text-blue-500">O investidor vê os números desta versão; editar o estudo depois não muda o que ele recebeu.</p>
                            </div>
                        )}
                        {voltouParaRascunho && (
                            <p className="mt-2 text-xs text-amber-700">Voltou para rascunho: escolha a versão do novo estudo para publicar de novo.</p>
                        )}
                    </section>

                    {/* ── Lido do estudo (plano 2026-11-21-imovib-oportunidades-consolidacao, Fase 2) ── */}
                    <section className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                        <p className="text-sm font-semibold text-slate-800">Do estudo e do empreendimento (não se digita aqui)</p>
                        {!form.imovib_study_id ? (
                            <p className="text-xs text-slate-500">Sem estudo vinculado: a oportunidade fica como rascunho, sem números. Para publicar, vincule o estudo e escolha a versão.</p>
                        ) : lido == null ? (
                            <p className="text-xs text-slate-500">Lendo o estudo…</p>
                        ) : (
                            <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                                <dt className="text-slate-500">Empreendimento</dt><dd className="text-slate-900">{lido.empreendimento ?? 'Nenhum ligado a este estudo'}</dd>
                                {/* Item 25 (29/11/2026): o investidor lê o nome do empreendimento; o título acima é interno. */}
                                <dt className="text-slate-500">Nome no portal</dt><dd className="text-slate-900">{nomeParaOInvestidor({ title: form.title || 'Sem título', local: lido.local })}</dd>
                                <dt className="text-slate-500">Local</dt><dd className="text-slate-900">{[lido.local?.cidade, lido.local?.uf].filter(Boolean).join(', ') || '—'}</dd>
                                <dt className="text-slate-500">Obra ao vivo</dt><dd className="text-slate-900">{lido.local?.obra_id ? 'Obra principal do empreendimento' : 'Empreendimento sem obra'}</dd>
                                <dt className="text-slate-500">Parecer do analista</dt><dd className="text-slate-900">{lido.parecer ? (ROTULO_DO_PARECER as Record<string, string>)[lido.parecer] ?? lido.parecer : 'Não registrado'}</dd>
                            </dl>
                        )}
                        <p className="text-xs text-slate-500">VGV, TIR, retorno sobre o capital, prazo, custo e ficha técnica vêm da versão escolhida acima.</p>
                    </section>

                    {/* ── Captação: ticket mínimo (regra comercial) e a SPE que recebe o dinheiro (Fase 4) ── */}
                    <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="oportunidade-spe" className="block text-xs font-semibold text-slate-500 mb-1.5">SPE da captação</label>
                            <input
                                id="oportunidade-spe"
                                readOnly
                                value={spes.find(e => e.organization_id === organizationId)?.name ?? ''}
                                placeholder="A Organização, ao salvar"
                                className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm text-gray-900 placeholder:text-gray-400 bg-gray-50 outline-none cursor-not-allowed"
                            />
                            <p className="text-xs text-slate-500 mt-1">
                                A SPE é a Organização do Empreendimento (Visão geral › Organização). A meta vem do estudo; o captado,
                                dos sócios da SPE (Portais › Portal do Investidor › um investidor › aba SPE).
                            </p>
                        </div>
                        <div>
                        <label htmlFor="oportunidade-ticket" className="block text-xs font-semibold text-slate-500 mb-1.5">Ticket mínimo (R$)</label>
                        <MoneyCentsInput
                            id="oportunidade-ticket"
                            value={form.ticket_min}
                            onChange={v => set('ticket_min', v === '' ? null : Number(v))}
                            placeholder="0,00"
                            className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 bg-white enabled:hover:border-gray-400"
                        />
                        </div>
                        {/* Item 28 (29/11/2026): prazo da captação, mostrado ao investidor na apresentação. */}
                        <div>
                            <label htmlFor="oportunidade-captacao-ate" className="block text-xs font-semibold text-slate-500 mb-1.5">Captação até</label>
                            <input
                                id="oportunidade-captacao-ate"
                                type="date"
                                value={form.captacao_ate ?? ''}
                                onChange={e => set('captacao_ate', e.target.value || null)}
                                className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 enabled:hover:border-gray-400"
                            />
                        </div>
                        {/* Item 21 (29/11/2026): contato humano — "Em cada oportunidade". */}
                        <div>
                            <label htmlFor="oportunidade-contato" className="block text-xs font-semibold text-slate-500 mb-1.5">WhatsApp do contato</label>
                            <input
                                id="oportunidade-contato"
                                type="tel"
                                inputMode="tel"
                                value={form.contato_whatsapp ?? ''}
                                onChange={e => set('contato_whatsapp', e.target.value || null)}
                                placeholder="(35) 99999-9999"
                                className="w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 bg-white enabled:hover:border-gray-400"
                            />
                            <p className="text-xs text-slate-500 mt-1">Vazio: o portal não mostra o botão "Falar no WhatsApp".</p>
                        </div>
                    </section>
                    {/* ── Publicação ───────────────────────────────────── */}
                    <section className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl">
                        <div>
                            <p className="text-sm font-bold text-gray-900">Visível para investidores</p>
                            <p className="text-xs text-gray-500 mt-0.5">Rascunhos não aparecem no portal</p>
                            {avisoDoParecer && <p className="text-xs text-amber-700 mt-1">{avisoDoParecer}</p>}
                        </div>
                        {/* Desligado, o botão não mostra o title: o motivo fica no invólucro. */}
                        <span title={!form.is_published && motivoSemVersao ? motivoSemVersao : undefined}>
                        <button
                            type="button"
                            onClick={() => void alternarPublicacao()}
                            disabled={!form.is_published && !!motivoSemVersao}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${form.is_published
                                ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                : 'bg-gray-200 text-gray-500 hover:bg-gray-300'
                                }`}
                        >
                            {form.is_published ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                            {form.is_published ? 'Publicado' : 'Rascunho'}
                        </button>
                        </span>
                    </section>
                    {/* ── Ações ─────────────────────────────────────────── */}
                    {motivoDoSalvarVistas && <p className="text-xs text-amber-700">{motivoDoSalvarVistas}</p>}
                    <div className="flex gap-3 pt-2">
                        <Button
                            type="submit"
                            disabled={!!motivoDoSalvarVistas}
                            title={motivoDoSalvarVistas ?? undefined}
                            className="flex-1 rounded-2xl transition-colors shadow-lg shadow-blue-600/20"
                        >
                            {initial?.id ? 'Salvar alterações' : 'Criar oportunidade'}
                        </Button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-6 py-3 text-gray-500 hover:text-gray-700 font-bold rounded-2xl hover:bg-gray-100 transition-colors"
                        >
                            Cancelar
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default OpportunityForm;
