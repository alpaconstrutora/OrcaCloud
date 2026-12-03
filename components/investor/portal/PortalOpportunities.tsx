import React from 'react';
import { Building2, CheckCircle2, ChevronDown, ExternalLink, FolderOpen, LineChart, MessageCircle, Send } from 'lucide-react';
import PortalOportunidadeDetalhe, { type AbaDoDetalhe } from './PortalOportunidadeDetalhe';
import { naVitrine, type OportunidadeNaVitrine } from '../../../utils/oportunidadeNumerosDaVersao';
import {
    InvestorOpportunity, OPPORTUNITY_STATUS_LABELS, OPPORTUNITY_TYPE_LABELS, OpportunityStatus,
} from '../../../services/investorPortalService';
import { investorPortalTokenService } from '../../../services/investorPortalTokenService';
import MoneyCentsInput from '../../ui/MoneyCentsInput';
import { DetalheVisivel } from '../../ui/DetalheVisivel';
import { nomeParaOInvestidor } from '../../../utils/nomeParaOInvestidor';
import { linkDoContato } from '../../../utils/contatoEPrazoDaOportunidade';
import { Investor } from '../../../services/investorService';
import {
    CardHeader, DetailField, fmtBRL, fmtBRLCents, PortalCard, PortalEmpty, PrimaryButton, SoftButton,
    StatusPill, TagChip, Td, Th, PillTone,
} from '../../portal/PortalKit';

interface Props {
    opportunities: InvestorOpportunity[];
    investorProfile?: Investor | null;
    portalToken?: string;
    /** Abre a aba Simulador do portal nesta oportunidade ("Simular meu aporte" na Viabilidade). */
    onSimularAporte?: (opportunityId: string) => void;
}

const STATUS_TONE: Record<OpportunityStatus, PillTone> = {
    estudo: 'muted',
    viabilidade: 'neutral',
    lancamento: 'info',
    captacao: 'good',
    encerrada: 'accent',
};

const pct = (v?: number | null) =>
    v == null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/**
 * Linha expandida: só o que tem valor, e só o que vem da VERSÃO do Imovib (plano
 * docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md, Fase 2). Antes: áreas, pavimentos,
 * custo, prazo, rentabilidade e início digitados no formulário.
 */
function camposDaLinha(o: OportunidadeNaVitrine): { rotulo: string; valor: string }[] {
    const campos: [string, string | null][] = [
        [o.custo_so_obra_e_terreno ? 'Custo (obra e terreno)' : 'Custo total', o.custo_total ? fmtBRL(o.custo_total) : null],
        ['Prazo', o.prazo_meses ? `${o.prazo_meses} meses` : null],
        ['Lucro líquido projetado', o.lucro_liquido != null ? fmtBRL(o.lucro_liquido) : null],
        ['Capital máximo exigido', o.exposicao_maxima ? fmtBRL(o.exposicao_maxima) : null],
    ];
    return campos.filter((c): c is [string, string] => c[1] != null).map(([rotulo, valor]) => ({ rotulo, valor }));
}

const PortalOpportunities: React.FC<Props> = ({ opportunities: recebidas, investorProfile, portalToken, onSimularAporte }) => {
    // Todos os números: os da versão do Imovib (utils/oportunidadeNumerosDaVersao.ts, naVitrine).
    const opportunities = React.useMemo(() => recebidas.map(naVitrine), [recebidas]);
    const [expanded, setExpanded] = React.useState<string | null>(null);
    const [sending, setSending] = React.useState<string | null>(null);
    const [sent, setSent] = React.useState<string[]>([]);
    const [error, setError] = React.useState<string | null>(null);
    // Conferência de 16/11 (plano 2026-11-15, Fase 7): o detalhe — viabilidade e documentos. Desde o
    // pedido de 16/11 ("a lista ocupa metade da tela") ele é uma tela própria: a lista sai enquanto
    // ele está aberto e "← Oportunidades" volta, com a linha ainda expandida.
    const [aberta, setAberta] = React.useState<{ opp: InvestorOpportunity; aba: AbaDoDetalhe } | null>(null);
    const listaRef = React.useRef<HTMLDivElement>(null);
    const voltarParaALista = () => {
        setAberta(null);
        requestAnimationFrame(() => listaRef.current?.scrollIntoView?.({ block: 'start' }));
    };

    // Fase C3 (plano 2026-11-21-portal-do-investidor-consolidacao): o interesse leva o valor pretendido (piso: o
    // ticket mínimo). O banco já gravava `valor_pretendido` desde a Fase 4, mas o portal não mandava.
    const [valores, setValores] = React.useState<Record<string, number | ''>>({});
    const motivoDoValor = (opp: InvestorOpportunity): string | null => {
        const v = valores[opp.id!];
        if (v === '' || v == null || !(Number(v) > 0)) return 'Informe quanto você pretende investir.';
        if (opp.ticket_min && Number(v) < Number(opp.ticket_min)) return `O ticket mínimo é ${fmtBRLCents(Number(opp.ticket_min))}.`;
        return null;
    };

    const submitInterest = async (opp: InvestorOpportunity) => {
        if (!portalToken || !opp.id || motivoDoValor(opp)) return;
        setSending(opp.id);
        setError(null);
        try {
            await investorPortalTokenService.submitInterestByToken(portalToken, {
                opportunityId: opp.id,
                name: investorProfile?.name || 'Investidor',
                email: investorProfile?.email || undefined,
                phone: (investorProfile as any)?.phone || undefined,
                role: 'investidor',
                message: 'Interesse manifestado pelo Portal do Investidor.',
                valor: Number(valores[opp.id]),
            });
            setSent(prev => [...prev, opp.id!]);
        } catch (e) {
            console.error('Erro ao registrar interesse', e);
            setError('Não foi possível registrar seu interesse agora. Tente novamente em instantes.');
        } finally {
            setSending(null);
        }
    };

    if (aberta && portalToken) {
        return (
            <PortalOportunidadeDetalhe
                key={aberta.opp.id}
                opportunity={aberta.opp}
                portalToken={portalToken}
                aba={aberta.aba}
                onAba={aba => setAberta(a => (a ? { ...a, aba } : a))}
                onVoltar={voltarParaALista}
                onSimularAporte={onSimularAporte && aberta.opp.id ? () => onSimularAporte(aberta.opp.id!) : undefined}
            />
        );
    }

    return (
        <div ref={listaRef} className="space-y-3 scroll-mt-4 portal-troca">
            <PortalCard className="overflow-hidden">
                <CardHeader
                    title="Oportunidades"
                    subtitle={opportunities.length > 0
                        ? `${opportunities.length} empreendimento${opportunities.length === 1 ? '' : 's'} aberto${opportunities.length === 1 ? '' : 's'} para captação`
                        : undefined}
                />

                {error && (
                    <div className="mx-5 mb-3 px-3 py-2 rounded-[8px] bg-[#FDEDE8] text-[13px] text-[#C24428]">{error}</div>
                )}

                <div className="overflow-x-auto border-t border-[#ECECEF]">
                    <table className="w-full min-w-[820px]">
                        <thead>
                            <tr className="border-b border-[#ECECEF]">
                                <Th>Empreendimento</Th>
                                <Th>Tipo</Th>
                                <Th>VGV</Th>
                                <Th>Retorno sobre o capital</Th>
                                <Th>TIR</Th>
                                <Th>Ticket mínimo</Th>
                                <Th>Status</Th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F4F4F6]">
                            {opportunities.length === 0 ? (
                                <tr>
                                    <td colSpan={7}>
                                        <PortalEmpty
                                            icon={<Building2 className="w-9 h-9" />}
                                            title="Nenhuma oportunidade publicada"
                                            subtitle="Assim que houver captação aberta, ela aparece aqui."
                                        />
                                    </td>
                                </tr>
                            ) : opportunities.map((o, i) => {
                                const key = o.id ?? `opp-${i}`;
                                const isOpen = expanded === key;
                                const status = (o.status ?? 'estudo') as OpportunityStatus;
                                const campos = isOpen ? camposDaLinha(o) : [];
                                return (
                                    <React.Fragment key={key}>
                                        <tr
                                            className={`cursor-pointer transition-colors ${isOpen ? 'bg-[#FDF8F6]' : 'hover:bg-gray-50/70'}`}
                                            onClick={() => setExpanded(isOpen ? null : key)}
                                        >
                                            <Td className="text-[#1F2430] font-medium">
                                                <span className="inline-flex items-center gap-2">
                                                    <ChevronDown className={`w-3.5 h-3.5 text-gray-300 transition-transform ${isOpen ? 'rotate-180' : '-rotate-90'}`} />
                                                    {/* Capa na própria linha (28/11/2026): antes era uma galeria de cards DEPOIS da
                                                        tabela, repetindo nome e cidade — contra o §6.14 do guia (nada abaixo de tabela). */}
                                                    {o.capa && (
                                                        <img src={o.capa} alt="" className="w-14 h-10 shrink-0 rounded-[6px] object-cover border border-[#ECECEF]" />
                                                    )}
                                                    <span className="min-w-0">
                                                        <span className="block truncate">{nomeParaOInvestidor(o)}</span>
                                                        {(o.cidade || o.subtitle) && (
                                                            <span className="block text-[12px] text-[#5F6573] font-normal truncate">
                                                                {o.cidade ? `${o.cidade}${o.uf ? `/${o.uf}` : ''}` : o.subtitle}
                                                            </span>
                                                        )}
                                                        {/* Item 11 do plano 2026-11-28: a apresentação só aparecia depois de abrir a linha pela
                                                            setinha. Agora está na linha; clicar no resto da linha continua abrindo o detalhe. */}
                                                        {portalToken && o.id && (
                                                            <button
                                                                type="button"
                                                                onClick={e => { e.stopPropagation(); setAberta({ opp: o, aba: 'apresentacao' }); }}
                                                                className="mt-0.5 text-[12px] font-semibold text-[#C24428] hover:text-[#E1553C] focus-visible:outline-none focus-visible:underline"
                                                            >
                                                                Ver apresentação →
                                                            </button>
                                                        )}
                                                    </span>
                                                </span>
                                            </Td>
                                            <Td>{o.opportunity_type ? <TagChip>{OPPORTUNITY_TYPE_LABELS[o.opportunity_type]}</TagChip> : '—'}</Td>
                                            <Td className="tabular-nums">{o.vgv ? fmtBRL(o.vgv) : '—'}</Td>
                                            <Td className={`tabular-nums ${(o.retorno_capital_pct ?? 0) > 0 ? 'text-emerald-600' : ''}`}>{pct(o.retorno_capital_pct)}</Td>
                                            <Td className="tabular-nums">{pct(o.tir_pct)}</Td>
                                            <Td className="tabular-nums">{o.ticket_min ? fmtBRL(o.ticket_min) : '—'}</Td>
                                            <Td><StatusPill tone={STATUS_TONE[status]}>{OPPORTUNITY_STATUS_LABELS[status]}</StatusPill></Td>
                                        </tr>
                                        {isOpen && (
                                            <tr className="bg-[#FDF8F6] border-t border-[#F3D9D1]">
                                                <Td colSpan={7} className="pt-3 pb-4 portal-desdobra">
                                                    {/* §6.13: a tabela tem 820 px mínimos; sem isto, a 390 px o "Tenho interesse" e os
                                                        valores ficavam fora da tela (medido em 28/11/2026). left-5 = o px-5 do Td. */}
                                                    <DetalheVisivel rotulo={`Detalhes de ${nomeParaOInvestidor(o)}`} className="left-5" folga={40}>
                                                    {campos.length > 0 && (
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-1 max-w-3xl mb-4">
                                                            {campos.map(c => <DetailField key={c.rotulo} label={c.rotulo}>{c.valor}</DetailField>)}
                                                        </div>
                                                    )}

                                                    {/* Captação (Fase 4 do plano 2026-11-21): meta da versão, integralizado da SPE. */}
                                                    {o.captacaoReal.meta != null && o.captacaoReal.comSpe && (
                                                        <div className="mb-4 max-w-md">
                                                            <div className="flex items-center justify-between text-[12px] text-[#5F6573] mb-1.5">
                                                                <span>Captação</span>
                                                                <span className="tabular-nums">{fmtBRL(o.captacaoReal.integralizado)} de {fmtBRL(o.captacaoReal.meta)}</span>
                                                            </div>
                                                            <div className="h-1.5 bg-white rounded-full overflow-hidden border border-[#F3D9D1]">
                                                                <div className="h-full bg-[#E1553C] rounded-full" style={{ width: `${o.captacaoReal.pctIntegralizado ?? 0}%` }} />
                                                            </div>
                                                        </div>
                                                    )}

                                                    <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                                                        {portalToken && o.id && (
                                                            sent.includes(o.id) ? (
                                                                <span className="portal-confirma inline-flex items-center gap-2 h-9 px-4 rounded-[8px] bg-[#E7F6EC] text-[#1F7A3D] text-[13px] font-semibold">
                                                                    <CheckCircle2 className="w-4 h-4" />
                                                                    Interesse registrado
                                                                </span>
                                                            ) : (
                                                                <>
                                                                    <label className="flex flex-col items-stretch gap-1.5 text-[13px] text-[#5B6070] sm:flex-row sm:items-center sm:gap-2">
                                                                        Quanto pretende investir
                                                                        <MoneyCentsInput
                                                                            aria-label="Valor pretendido"
                                                                            value={valores[o.id] ?? ''}
                                                                            onChange={v => setValores(prev => ({ ...prev, [o.id!]: v === '' ? '' : Number(v) }))}
                                                                            placeholder={o.ticket_min ? `mín. ${fmtBRLCents(Number(o.ticket_min))}` : '0,00'}
                                                                            className="w-full sm:w-40 h-9 px-3 border border-[#ECECEF] rounded-[6px] text-sm text-[#1F2430] bg-white border-gray-300 enabled:hover:border-gray-400"
                                                                        />
                                                                    </label>
                                                                    <span className="flex sm:inline-flex" title={motivoDoValor(o) ?? undefined}>
                                                                        <PrimaryButton
                                                                            className="w-full justify-center sm:w-auto"
                                                                            disabled={sending === o.id || !!motivoDoValor(o)}
                                                                            onClick={() => submitInterest(o)}
                                                                        >
                                                                            <Send className="w-4 h-4" />
                                                                            {sending === o.id ? 'Enviando...' : 'Tenho interesse'}
                                                                        </PrimaryButton>
                                                                    </span>
                                                                    {/* Item 12 do plano 2026-11-28: o motivo só ia no `title` — no celular ninguém via. */}
                                                                    {sending !== o.id && motivoDoValor(o) && (
                                                                        <p className="basis-full text-[12px] text-[#5F6573]">{motivoDoValor(o)}</p>
                                                                    )}
                                                                </>
                                                            )
                                                        )}
                                                        {portalToken && o.id && (
                                                            <SoftButton className="justify-center" onClick={() => setAberta({ opp: o, aba: 'apresentacao' })}>
                                                                <Building2 className="w-4 h-4" />
                                                                Ver apresentação
                                                            </SoftButton>
                                                        )}
                                                        {portalToken && o.id && o.imovib_study_id && (
                                                            <SoftButton className="justify-center" onClick={() => setAberta({ opp: o, aba: 'viabilidade' })}>
                                                                <LineChart className="w-4 h-4" />
                                                                Ver viabilidade
                                                            </SoftButton>
                                                        )}
                                                        {portalToken && o.id && (
                                                            <SoftButton className="justify-center" onClick={() => setAberta({ opp: o, aba: 'documentos' })}>
                                                                <FolderOpen className="w-4 h-4" />
                                                                Documentos
                                                            </SoftButton>
                                                        )}
                                                        {/* Item 21 (29/11/2026): contato da oportunidade; sem WhatsApp cadastrado, some. */}
                                                        {linkDoContato(o, nomeParaOInvestidor(o)) && (
                                                            <SoftButton className="justify-center" onClick={() => window.open(linkDoContato(o, nomeParaOInvestidor(o))!, '_blank', 'noopener')}>
                                                                <MessageCircle className="w-4 h-4" />
                                                                Falar no WhatsApp
                                                            </SoftButton>
                                                        )}
                                                        {o.link && (
                                                            <SoftButton onClick={() => window.open(o.link, '_blank', 'noopener')}>
                                                                <ExternalLink className="w-4 h-4" />
                                                                Material completo
                                                            </SoftButton>
                                                        )}
                                                    </div>
                                                    </DetalheVisivel>
                                                </Td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </PortalCard>
        </div>
    );
};

export default PortalOpportunities;
