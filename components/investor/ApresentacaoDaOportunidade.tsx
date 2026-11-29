import React from 'react';
import { AlertTriangle, Building2, ExternalLink, HardHat, LayoutGrid, MapPin, MessageCircle, Ruler, Users, ZoomIn } from 'lucide-react';
import VisualizadorDeImagens from '../ui/VisualizadorDeImagens';
import type { OportunidadeNaVitrine } from '../../utils/oportunidadeNumerosDaVersao';
import { nomeParaOInvestidor } from '../../utils/nomeParaOInvestidor';
import { AVISO_DE_RISCO } from '../../constants/avisoDeRisco';
import { linkDoContato, textoDoPrazo } from '../../utils/contatoEPrazoDaOportunidade';
import { enderecoPorExtenso, linkDoMapa, quemConstroi } from '../../utils/localizacaoDaOportunidade';
import type { TipologiaDaVersao } from '../../utils/tipologiasDaVersao';
import { OPPORTUNITY_STATUS_LABELS, OPPORTUNITY_TYPE_LABELS } from '../../services/investorPortalService';
import { InvestmentSimulator, podeSimular } from './InvestmentSimulator';

/**
 * A apresentação da oportunidade — UMA para o gestor (OpportunityDetail › Detalhes) e para o investidor
 * (portal › Apresentação). Fase C8 do plano docs/planos/2026-11-21-portal-do-investidor-consolidacao.md: o
 * investidor não via captação, ficha técnica, fotos, distâncias, equipe, simulador nem a obra.
 * Tudo aqui vem da versão publicada (naVitrine) e do empreendimento — nada digitado à parte, além de equipe e
 * distâncias (que não existem no estudo).
 */
export interface ObraAoVivo {
    nome: string;
    avanco: number | null;
    fase: string | null;
    marcos: { nome: string; previsto: string | null; concluido: string | null; status: string | null }[];
}

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const fmtPct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const fmtData = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('pt-BR') : '—');

/**
 * Capa da apresentação (item 6 do plano docs/planos/2026-11-28-portal-investidor-captacao.md): imagem de destaque,
 * uma linha com onde e o quê, e os números principais da versão. Até 28/11 era um parágrafo montado ("Garden 01 está
 * em fase de viabilidade no formato incorporação. Localização: …") que o investidor lia como texto de máquina.
 * Só entra número que a versão tem: nenhum "—" na capa.
 */
export interface NumeroDaCapa { rotulo: string; valor: string; apoio: string | null }
export function numerosDaCapa(op: OportunidadeNaVitrine): NumeroDaCapa[] {
    const numeros: (NumeroDaCapa | null)[] = [
        op.vgv != null ? { rotulo: 'VGV', valor: fmtBRL(op.vgv), apoio: 'valor geral de vendas' } : null,
        op.tir_pct != null ? { rotulo: 'TIR', valor: `${fmtPct(op.tir_pct)} a.a.`, apoio: 'taxa interna de retorno' } : null,
        op.roi_pct != null ? { rotulo: 'Retorno sobre o capital', valor: fmtPct(op.roi_pct), apoio: op.lucro_liquido != null ? `lucro de ${fmtBRL(op.lucro_liquido)}` : null } : null,
        op.prazo_meses ? { rotulo: 'Prazo', valor: `${op.prazo_meses} meses`, apoio: 'duração do projeto no estudo' } : null,
    ];
    return numeros.filter((x): x is NumeroDaCapa => x != null);
}

/** "Cambuí, MG · Incorporação · Viabilidade · Ticket mínimo R$ 50.000" — só o que existe. */
export function linhaDaCapa(op: OportunidadeNaVitrine): string {
    return [
        [op.cidade, op.uf].filter(Boolean).join(', ') || null,
        op.opportunity_type ? OPPORTUNITY_TYPE_LABELS[op.opportunity_type] : null,
        op.status ? OPPORTUNITY_STATUS_LABELS[op.status] : null,
        op.ticket_min != null ? `Ticket mínimo ${fmtBRL(op.ticket_min)}` : null,
    ].filter(Boolean).join(' · ');
}

const CapaDaOportunidade: React.FC<{ op: OportunidadeNaVitrine }> = ({ op }) => {
    // Capa que não carrega (ex.: o vídeo do passeio virou capa — item 29) some, em vez de mostrar a moldura quebrada.
    const [semImagem, setSemImagem] = React.useState(false);
    const numeros = numerosDaCapa(op);
    const linha = linhaDaCapa(op);
    return (
        <section aria-label="Capa" className="rounded-[12px] overflow-hidden border border-[#ECECEF] bg-white">
            {op.capa && !semImagem && (
                <div className="relative h-56 sm:h-72 bg-[#F2F2F4]">
                    <img src={op.capa} alt={`Imagem de destaque de ${nomeParaOInvestidor(op)}`} onError={() => setSemImagem(true)} className="w-full h-full object-cover" />
                    {linha && (
                        <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-5 pt-10 pb-4 text-sm font-medium text-white">
                            {linha}
                        </p>
                    )}
                </div>
            )}
            {(!op.capa || semImagem) && linha && <p className="px-5 pt-4 text-sm text-[#5F6573]">{linha}</p>}
            {numeros.length > 0 && (
                <dl className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-[#ECECEF]">
                    {numeros.map(n => (
                        <div key={n.rotulo} className="px-5 py-4 min-w-0">
                            <dt className="text-[13px] text-[#5F6573]">{n.rotulo}</dt>
                            <dd className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#1F2430] whitespace-nowrap">{n.valor}</dd>
                            {n.apoio && <dd className="mt-0.5 text-[12px] text-[#5F6573]">{n.apoio}</dd>}
                        </div>
                    ))}
                </dl>
            )}
        </section>
    );
};

const Titulo: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
    <div className="flex items-center gap-2 mb-3">
        <span className="text-blue-600">{icon}</span>
        <h4 className="text-sm font-semibold text-gray-700">{children}</h4>
    </div>
);

const ApresentacaoDaOportunidade: React.FC<{
    op: OportunidadeNaVitrine;
    /** Linhas da seção Produto congelada na versão (ficha técnica). */
    fichaTecnica?: [string, string][] | null;
    /** Tipologias congeladas na versão (utils/tipologiasDaVersao.ts) — item 34 do plano da captação. */
    tipologias?: TipologiaDaVersao[] | null;
    /** A obra do empreendimento ao vivo (marcos e avanço); sem obra, a seção some. */
    obra?: ObraAoVivo | null;
    /** O gestor já tem o simulador na aba Viabilidade & Investimento. */
    semSimulador?: boolean;
}> = ({ op, fichaTecnica, tipologias, obra, semSimulador }) => {
    const cap = op.captacaoReal;
    const contato = linkDoContato(op, nomeParaOInvestidor(op));
    const prazo = textoDoPrazo(op);
    // Item 34 (29/11/2026): endereço, mapa e quem constrói, do Empreendimento; sem dado, a parte some.
    const endereco = enderecoPorExtenso(op.local);
    const mapa = linkDoMapa(op.local);
    const construtores = quemConstroi(op.local);
    // Imagem ampliada (24/11/2026): clicar numa imagem do empreendimento abre o visualizador nela.
    const [ampliada, setAmpliada] = React.useState<number | null>(null);
    return (
        <div className="space-y-8">
            <CapaDaOportunidade op={op} />

            {/* Item 17 do plano 2026-11-28 (29/11/2026): aviso de risco no topo da apresentação — texto provisório,
                o final depende do jurídico (constants/avisoDeRisco.ts). A 1ª frase fica à vista; o resto, a um clique. */}
            <section aria-label={AVISO_DE_RISCO.titulo} className="rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <p className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <span><span className="font-semibold">{AVISO_DE_RISCO.titulo}.</span> {AVISO_DE_RISCO.paragrafos[0]}</span>
                </p>
                <details className="mt-1 pl-6">
                    <summary className="cursor-pointer w-fit font-medium underline underline-offset-2">Ler o aviso completo</summary>
                    <div className="mt-2 space-y-2">
                        {AVISO_DE_RISCO.paragrafos.slice(1).map(p => <p key={p}>{p}</p>)}
                    </div>
                </details>
            </section>

            {/* Item 21 (29/11/2026): contato humano da oportunidade — sem WhatsApp cadastrado, o botão não aparece. */}
            {contato && (
                <a href={contato} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 h-9 px-4 rounded-[6px] border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
                    <MessageCircle className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                    Falar no WhatsApp
                </a>
            )}

            {(cap.meta != null || prazo) && (
                <section aria-label="Captação">
                    <Titulo icon={<Building2 className="w-4 h-4" />}>Captação</Titulo>
                    {cap.meta != null && <p className="text-sm text-gray-700">Meta: <span className="font-semibold text-gray-900">{fmtBRL(cap.meta)}</span></p>}
                    {/* Item 28 (29/11/2026): prazo da captação, campo da oportunidade. */}
                    {prazo && <p className="text-sm text-gray-700 mt-1">{prazo}</p>}
                    {cap.comSpe && (
                        <div className="mt-2 space-y-1">
                            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${cap.pctIntegralizado ?? 0}%` }} />
                            </div>
                            <p className="text-xs text-gray-500">{fmtBRL(cap.integralizado)} integralizado ({fmtPct(cap.pctIntegralizado ?? 0)})</p>
                        </div>
                    )}
                </section>
            )}

            {((fichaTecnica?.length ?? 0) > 0 || op.prazo_meses) && (
                <section>
                    <Titulo icon={<Ruler className="w-4 h-4" />}>Ficha técnica</Titulo>
                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {(fichaTecnica ?? []).map(([rotulo, valor]) => (
                            <div key={rotulo} className="bg-gray-50/50 border border-gray-100 rounded-[10px] p-3">
                                <dt className="text-xs text-gray-500 mb-1">{rotulo}</dt>
                                <dd className="text-sm font-semibold text-gray-800">{valor}</dd>
                            </div>
                        ))}
                        {op.prazo_meses && (
                            <div className="bg-gray-50/50 border border-gray-100 rounded-[10px] p-3">
                                <dt className="text-xs text-gray-500 mb-1">Prazo do projeto</dt>
                                <dd className="text-sm font-semibold text-gray-800">{op.prazo_meses} meses</dd>
                            </div>
                        )}
                    </dl>
                </section>
            )}

            {(tipologias?.length ?? 0) > 0 && (
                <section aria-label="Tipologias">
                    <Titulo icon={<LayoutGrid className="w-4 h-4" />}>Tipologias</Titulo>
                    <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {tipologias!.map(t => (
                            <li key={`${t.tipologia}-${t.areaPrivativa}`} className="bg-gray-50/50 border border-gray-100 rounded-[10px] p-3">
                                <p className="text-sm font-semibold text-gray-800">{t.tipologia}</p>
                                <p className="text-sm text-gray-700">{t.areaPrivativa.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m² privativos</p>
                                <p className="text-xs text-gray-500">{t.unidades} {t.unidades === 1 ? 'unidade' : 'unidades'}</p>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {(op.fotos?.length ?? 0) > 0 && (
                <section>
                    <Titulo icon={<Building2 className="w-4 h-4" />}>Imagens do empreendimento</Titulo>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {op.fotos!.map((f, idx) => (
                            <button
                                key={`${f.url}-${idx}`}
                                type="button"
                                onClick={() => setAmpliada(idx)}
                                aria-label={`Ampliar ${f.legenda ?? `imagem ${idx + 1}`}`}
                                title="Clique para ampliar"
                                className="group relative block h-48 w-full rounded-[10px] overflow-hidden border border-gray-100 cursor-zoom-in text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                            >
                                <img src={f.url} alt={f.legenda ?? `Imagem ${idx + 1}`} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" loading="lazy" />
                                <span className="absolute top-2 right-2 w-8 h-8 inline-flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" aria-hidden="true">
                                    <ZoomIn className="w-4 h-4" />
                                </span>
                                {f.legenda && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-3 text-sm text-white">{f.legenda}</span>}
                            </button>
                        ))}
                    </div>
                    {ampliada != null && (
                        <VisualizadorDeImagens imagens={op.fotos!} inicial={ampliada} onFechar={() => setAmpliada(null)} />
                    )}
                </section>
            )}

            {(op.distances_json?.length ?? 0) > 0 && (
                <section>
                    <Titulo icon={<MapPin className="w-4 h-4" />}>Conveniências e distâncias</Titulo>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {op.distances_json!.map((item: { place?: string; distance?: string }, idx: number) => (
                            <li key={idx} className="flex items-center justify-between p-3 bg-gray-50/50 border border-gray-100 rounded-[10px] text-sm">
                                <span className="text-gray-800">{item.place}</span>
                                <span className="text-blue-700 tabular-nums">{item.distance}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {(endereco || mapa || construtores.length > 0) && (
                <section aria-label="Localização e quem constrói">
                    <Titulo icon={<MapPin className="w-4 h-4" />}>Localização e quem constrói</Titulo>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {(endereco || mapa) && (
                            <div className="p-3 bg-gray-50/50 border border-gray-100 rounded-[10px] space-y-1.5">
                                <p className="text-xs text-gray-500">Endereço</p>
                                {endereco && <p className="text-sm text-gray-800">{endereco}</p>}
                                {mapa && (
                                    <a href={mapa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline">
                                        Ver no mapa <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                    </a>
                                )}
                            </div>
                        )}
                        {construtores.length > 0 && (
                            <dl className="p-3 bg-gray-50/50 border border-gray-100 rounded-[10px] space-y-1.5">
                                {construtores.map(c => (
                                    <div key={c.papel}>
                                        <dt className="text-xs text-gray-500">{c.papel}</dt>
                                        <dd className="text-sm text-gray-800">{c.nome}</dd>
                                    </div>
                                ))}
                            </dl>
                        )}
                    </div>
                </section>
            )}

            {(op.team_json?.length ?? 0) > 0 && (
                <section>
                    <Titulo icon={<Users className="w-4 h-4" />}>Equipe de desenvolvimento e RI</Titulo>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {op.team_json!.map((m: { name?: string; role?: string; experience?: string }, idx: number) => (
                            <li key={idx} className="p-3 bg-gray-50/50 border border-gray-100 rounded-[10px]">
                                <p className="text-sm font-medium text-gray-800">{m.name}</p>
                                <p className="text-xs text-gray-500">{[m.role, m.experience].filter(Boolean).join(' · ')}</p>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {obra && (
                <section aria-label="Obra ao vivo">
                    <Titulo icon={<HardHat className="w-4 h-4" />}>Obra ao vivo — {obra.nome}</Titulo>
                    <p className="text-sm text-gray-700">
                        {obra.avanco != null ? <>Avanço: <span className="font-semibold text-gray-900">{fmtPct(obra.avanco)}</span></> : 'Avanço não informado'}
                        {obra.fase ? ` · Fase: ${obra.fase}` : ''}
                    </p>
                    {obra.marcos.length > 0 && (
                        <ul className="mt-2 divide-y divide-gray-100 border border-gray-100 rounded-[10px]">
                            {obra.marcos.map((m, i) => (
                                <li key={`${m.nome}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                                    <span className="text-gray-800">{m.nome}</span>
                                    <span className={m.concluido ? 'text-emerald-700' : 'text-gray-500'}>
                                        {m.concluido ? `Concluído em ${fmtData(m.concluido)}` : `Previsto para ${fmtData(m.previsto)}`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}

            {!semSimulador && podeSimular(op) && (
                <section aria-label="Simulador">
                    <InvestmentSimulator numeros={op} ticketMinimo={op.ticket_min ?? null} curva={op.curva_de_exposicao} />
                </section>
            )}
        </div>
    );
};

export default ApresentacaoDaOportunidade;
