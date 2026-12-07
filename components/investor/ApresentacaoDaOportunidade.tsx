import React from 'react';
import { Building2, CalendarClock, ChevronLeft, ChevronRight, HardHat, Landmark, LayoutGrid, MessageCircle, Pause, PiggyBank, Play, Ruler, TrendingUp, Wallet, ZoomIn } from 'lucide-react';
import VisualizadorDeImagens from '../ui/VisualizadorDeImagens';
import type { OportunidadeNaVitrine } from '../../utils/oportunidadeNumerosDaVersao';
import { nomeParaOInvestidor } from '../../utils/nomeParaOInvestidor';
import { linkDoContato, textoDoPrazo } from '../../utils/contatoEPrazoDaOportunidade';
import type { TipologiaDaVersao } from '../../utils/tipologiasDaVersao';
import { tempoNaTela, type MidiaDaCapa } from '../../utils/capaDaOportunidade';
import { chaveDaTipologia } from '../../utils/espelhoPlantaDaTipologia';
import type { FotoDaVitrine } from '../../services/empreendimentoMidiaService';
import type { MesDaCurva } from '../../utils/calendarioDeAportes';
import { OPPORTUNITY_STATUS_LABELS, OPPORTUNITY_TYPE_LABELS } from '../../services/investorPortalService';
import { FundoDeVidro, MedidorDoPortal, P, VIDRO } from '../portal/PortalKit';

/**
 * A apresentação da oportunidade — UMA para o gestor (Incorporação › Oportunidades › Apresentação) e para o
 * investidor (portal › Apresentação). Fase C8 do plano docs/planos/2026-11-21-portal-do-investidor-consolidacao.md: o
 * investidor não via captação, ficha técnica, fotos, distâncias, equipe, simulador nem a obra.
 * Tudo aqui vem da versão publicada (naVitrine) e do empreendimento — nada digitado à parte.
 *
 * Desenho (29/11/2026, pedido do usuário com a referência "Smart Construction"): capa grande com o nome sobre a imagem
 * esmaecida e a captação num cartão de vidro; ao lado, os números da versão em cartões (arco só onde há régua — TIR
 * sobre a TMA); embaixo, o caixa acumulado em colunas com a janela de exposição marcada, e a ficha técnica em grade.
 * Vocabulário do portal (§24 do guia de UI): acento coral do kit, tela clara, cartões brancos.
 */
export interface ObraAoVivo {
    nome: string;
    avanco: number | null;
    fase: string | null;
    marcos: { nome: string; previsto: string | null; concluido: string | null; status: string | null }[];
}

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const fmtBRLCompacto = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const fmtPct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const fmtData = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('pt-BR') : '—');

/** Cores de identidade dos arcos — as do kit (P.capital), uma por indicador. */
const COR_DO_ARCO = { tir: P.accent, obra: P.capital.permuta } as const;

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
        op.retorno_capital_pct != null ? { rotulo: 'Retorno sobre o capital', valor: fmtPct(op.retorno_capital_pct), apoio: op.lucro_liquido != null ? `lucro de ${fmtBRL(op.lucro_liquido)}` : null } : null,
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

/**
 * Régua do arco da TIR: vai de 0 ao dobro da TMA (ou um pouco além da TIR, se ela passar disso), com o traço na TMA.
 * Sem TMA não há régua — o cartão mostra só o número.
 */
export function reguaDaTir(tir: number | null, tma: number | null): { fracao: number; marca: number } | null {
    if (tir == null || tma == null || !Number.isFinite(tir) || !Number.isFinite(tma) || tma <= 0) return null;
    const fim = Math.max(tma * 2, tir * 1.15);
    return { fracao: Math.max(0, tir) / fim, marca: tma / fim };
}

/**
 * Leitura da curva de caixa acumulado da versão (`curva_de_exposicao`, a mesma do calendário de aportes): onde está o
 * fundo (exposição máxima), a janela em que o caixa fica negativo e o mês em que volta a ficar positivo.
 * Menos de 3 meses não é gráfico (§28.5) — devolve null.
 */
export interface LeituraDaCurva {
    meses: { rotulo: string; acc: number }[];
    /** Índice do pior mês (fundo da curva). */
    fundo: number;
    /** Valor do fundo (≤ 0). */
    pior: number;
    /** Primeiro e último mês com caixa negativo; null se nunca fica negativo. */
    exposicao: { inicio: number; fim: number } | null;
    /** Primeiro mês, depois da exposição, com caixa ≥ 0; null se não volta dentro do estudo. */
    retorno: number | null;
    final: number;
}
export function leituraDaCurva(curva: MesDaCurva[] | null | undefined): LeituraDaCurva | null {
    const meses = (curva ?? [])
        .map((m, i) => ({ rotulo: m.name || `Mês ${i + 1}`, acc: Number(m.acc) }))
        .filter(m => Number.isFinite(m.acc));
    if (meses.length < 3) return null;
    let fundo = 0;
    meses.forEach((m, i) => { if (m.acc < meses[fundo].acc) fundo = i; });
    const negativos = meses.map((m, i) => (m.acc < 0 ? i : -1)).filter(i => i >= 0);
    const exposicao = negativos.length ? { inicio: negativos[0], fim: negativos[negativos.length - 1] } : null;
    const retorno = exposicao && exposicao.fim + 1 < meses.length ? exposicao.fim + 1 : null;
    return { meses, fundo, pior: Math.min(0, meses[fundo].acc), exposicao, retorno, final: meses[meses.length - 1].acc };
}

// ── Peças da tela ─────────────────────────────────────────────────────────────

const Cartao: React.FC<React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' }> = ({ as: Tag = 'div', className = '', children, ...rest }) => (
    <Tag {...rest} className={`rounded-2xl bg-white border border-[#ECECEF] shadow-[0_1px_2px_rgba(16,24,40,0.04)] ${className}`}>
        {children}
    </Tag>
);

const BolhaDoIcone: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <span className="w-8 h-8 shrink-0 inline-flex items-center justify-center rounded-full bg-[#F2F2F4] text-[#1F2430]" aria-hidden="true">{children}</span>
);

const Titulo: React.FC<{ icon: React.ReactNode; children: React.ReactNode; apoio?: string | null }> = ({ icon, children, apoio }) => (
    <div className="flex items-center gap-2.5 mb-4">
        <BolhaDoIcone>{icon}</BolhaDoIcone>
        <div className="min-w-0">
            <h4 className="text-[15px] font-semibold text-[#1F2430] tracking-tight">{children}</h4>
            {apoio && <p className="text-[12px] text-[#5F6573]">{apoio}</p>}
        </div>
    </div>
);

const ICONE_DO_NUMERO: Record<string, React.ReactNode> = {
    VGV: <Landmark className="w-4 h-4" />,
    TIR: <TrendingUp className="w-4 h-4" />,
    'Retorno sobre o capital': <PiggyBank className="w-4 h-4" />,
    Prazo: <CalendarClock className="w-4 h-4" />,
};

/** Um número da versão em cartão — com arco quando o número tem régua. */
const CartaoDoNumero: React.FC<{ n: NumeroDaCapa; op: OportunidadeNaVitrine; ordem?: number }> = ({ n, op, ordem = 0 }) => {
    const regua = n.rotulo === 'TIR' ? reguaDaTir(op.tir_pct, op.tma) : null;
    const apoio = regua && op.tma != null ? `TMA de ${fmtPct(op.tma)} a.a. (traço no arco)` : n.apoio;
    return (
        <div className="portal-foco rounded-2xl bg-white border border-[#ECECEF] shadow-[0_1px_2px_rgba(16,24,40,0.04)] px-4 py-3.5 flex flex-col gap-2 min-w-0"
            style={{ '--atraso': `${ordem * 70}ms` } as React.CSSProperties}>
            <div className="flex items-center gap-2.5">
                <BolhaDoIcone>{ICONE_DO_NUMERO[n.rotulo] ?? <Wallet className="w-4 h-4" />}</BolhaDoIcone>
                <span className="text-[13px] font-medium text-[#1F2430]">{n.rotulo}</span>
            </div>
            <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#1F2430] whitespace-nowrap">{n.valor}</p>
                    {apoio && <p className="mt-0.5 text-[12px] text-[#5F6573]">{apoio}</p>}
                </div>
                {regua && (
                    <MedidorDoPortal
                        fracao={regua.fracao}
                        marca={regua.marca}
                        cor={COR_DO_ARCO.tir}
                        rotulo={`TIR de ${fmtPct(op.tir_pct!)} ao ano; a TMA do estudo é ${fmtPct(op.tma!)} ao ano`}
                        className="w-24 shrink-0"
                        animar
                        atrasoMs={ordem * 70 + 260}
                    />
                )}
            </div>
        </div>
    );
};

const prefereMenosMovimento = () =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * As mídias da capa (30/11/2026, pedido: "permita mais de uma imagem ou vídeo com transição automática com ajuste de
 * tempo de cada transição"): imagens e vídeos empilhados, um à vista de cada vez, trocando sozinhos pelo tempo de cada
 * um (vídeo sem tempo = até o fim). Esmaece de um para o outro. Com mais de uma: pausar e pontos. Quem pede menos
 * movimento no sistema não tem troca automática — escolhe pelos pontos. Vídeo sempre mudo (autoplay só toca mudo).
 */
const MidiasDaCapa: React.FC<{ midias: MidiaDaCapa[]; nome: string; onFalha: (url: string) => void }> = ({ midias, nome, onFalha }) => {
    const n = midias.length;
    const varias = n > 1;
    const [atual, setAtual] = React.useState(0);
    const [pausado, setPausado] = React.useState(false);
    const [reduzido] = React.useState(prefereMenosMovimento);
    const videos = React.useRef<(HTMLVideoElement | null)[]>([]);
    const i = n ? atual % n : 0;
    const m = midias[i];
    const tempo = m ? tempoNaTela(m) : null;
    const automatico = varias && !pausado && !reduzido;
    const passar = React.useCallback(() => setAtual(a => (a + 1) % Math.max(1, n)), [n]);

    React.useEffect(() => {
        if (!automatico || tempo == null) return;
        const t = window.setTimeout(passar, tempo * 1000);
        return () => window.clearTimeout(t);
    }, [i, automatico, tempo, passar]);

    // Só o vídeo à vista toca (do começo); os outros ficam parados.
    React.useEffect(() => {
        videos.current.forEach((v, k) => {
            if (!v) return;
            if (k === i && !pausado) {
                try { v.currentTime = 0; } catch { /* sem metadados ainda */ }
                v.play?.()?.catch?.(() => undefined);
            } else {
                v.pause?.();
            }
        });
    }, [i, pausado]);

    if (!m) return null;
    return (
        <>
            <div role="group" aria-roledescription="carrossel" aria-label="Mídias da capa"
                className="absolute inset-0 -z-10 bg-[#1F2430] overflow-hidden">
                {midias.map((x, k) => {
                    const ativa = k === i;
                    const rotulo = `${x.tipo === 'VIDEO' ? 'Vídeo' : 'Imagem'} de destaque de ${nome}${varias ? ` (${k + 1} de ${n})` : ''}`;
                    return (
                        <div key={`${x.url}-${k}`} aria-hidden={!ativa}
                            className={`absolute inset-0 transition-opacity duration-700 ease-out motion-reduce:transition-none ${ativa ? 'opacity-100' : 'opacity-0'}`}>
                            {/* A mídia que fica à vista chega de 104% para 100% (a classe volta a cada troca). */}
                            {x.tipo === 'VIDEO' ? (
                                <video
                                    ref={el => { videos.current[k] = el; }}
                                    src={x.url}
                                    muted
                                    playsInline
                                    autoPlay={ativa}
                                    // Com tempo próprio, o vídeo repete até a hora de passar; sem tempo, passa ao terminar.
                                    loop={!varias || tempoNaTela(x) != null}
                                    preload={ativa ? 'auto' : 'metadata'}
                                    onEnded={() => { if (ativa && automatico && tempoNaTela(x) == null) passar(); }}
                                    onError={() => onFalha(x.url)}
                                    aria-label={rotulo}
                                    className={`w-full h-full object-cover ${ativa ? 'apresentacao-midia-assenta' : ''}`}
                                />
                            ) : (
                                <img src={x.url} alt={rotulo} onError={() => onFalha(x.url)} className={`w-full h-full object-cover ${ativa ? 'apresentacao-midia-assenta' : ''}`} />
                            )}
                        </div>
                    );
                })}
            </div>
            {varias && (
                <div className="absolute top-3 right-3 lg:top-6 lg:right-6 z-10 flex items-center gap-1.5 rounded-full bg-black/40 backdrop-blur-sm px-2 py-1.5 pointer-coarse:py-0">
                    {!reduzido && (
                        <button type="button" onClick={() => setPausado(p => !p)}
                            aria-label={pausado ? 'Continuar a troca da capa' : 'Pausar a troca da capa'}
                            title={pausado ? 'Continuar a troca da capa' : 'Pausar a troca da capa'}
                            className="w-6 h-6 pointer-coarse:w-8 pointer-coarse:h-8 inline-flex items-center justify-center rounded-full text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                            {pausado ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
                        </button>
                    )}
                    {midias.map((x, k) => (
                        <button key={`ponto-${k}`} type="button" onClick={() => setAtual(k)}
                            aria-label={`Mostrar a mídia ${k + 1} de ${n}`} aria-current={k === i ? 'true' : undefined}
                            className="p-1 pointer-coarse:p-[13px] -m-0.5 pointer-coarse:m-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-full">
                            <span className="block h-1.5 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none"
                                style={{ width: k === i ? 16 : 6, background: k === i ? '#FFFFFF' : 'rgba(255,255,255,0.55)' }} />
                        </button>
                    ))}
                </div>
            )}
        </>
    );
};

const CapaDaOportunidade: React.FC<{ op: OportunidadeNaVitrine }> = ({ op }) => {
    // Mídia que não carrega some da capa, em vez de mostrar a moldura quebrada; sem nenhuma, a capa fica sem imagem.
    const [falhas, setFalhas] = React.useState<string[]>([]);
    const midias = React.useMemo(() => (op.capas ?? []).filter(m => !falhas.includes(m.url)), [op.capas, falhas]);
    const falhou = React.useCallback((url: string) => setFalhas(f => (f.includes(url) ? f : [...f, url])), []);
    const numeros = numerosDaCapa(op);
    const linha = linhaDaCapa(op);
    const nome = nomeParaOInvestidor(op);
    const comImagem = midias.length > 0;
    const cap = op.captacaoReal;
    const prazo = textoDoPrazo(op);
    // Item 21 (29/11/2026): contato humano da oportunidade — sem WhatsApp cadastrado, o botão não aparece.
    const contato = linkDoContato(op, nome);
    return (
        <section aria-label="Capa" className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className={`relative isolate overflow-hidden rounded-2xl bg-white border border-[#ECECEF] flex flex-col ${numeros.length ? 'lg:col-span-8' : 'lg:col-span-12'} ${comImagem ? 'min-h-[420px] lg:min-h-[440px]' : ''}`}>
                {!comImagem && <FundoDeVidro />}
                {/* 30/11/2026 (usuário): sem o degradê branco ("ficou péssimo") e sem a parte branca ao lado — a mídia
                    preenche o quadro inteiro, com o nome, a linha e o botão por cima. Texto branco sobre uma sombra escura
                    leve só no canto do texto, para ler em imagem clara (céu, fachada branca). */}
                {comImagem && <MidiasDaCapa midias={midias} nome={nome} onFalha={falhou} />}
                {comImagem && <div aria-hidden="true" className="absolute inset-0 -z-10 pointer-events-none bg-[radial-gradient(130%_100%_at_0%_0%,rgba(0,0,0,0.62)_0%,rgba(0,0,0,0.28)_42%,rgba(0,0,0,0)_78%)]" />}
                <div className={`p-5 sm:p-7 flex flex-col gap-3 ${comImagem ? `lg:max-w-[60%] ${midias.length > 1 ? 'pr-28 lg:pr-7' : ''}` : ''}`}>
                    <h2 className={`text-3xl sm:text-4xl lg:text-[44px] lg:leading-[1.05] font-semibold tracking-tight [text-wrap:balance] break-words ${comImagem ? 'text-white [text-shadow:0_1px_12px_rgba(0,0,0,0.35)]' : 'text-[#1F2430]'}`}>{nome}</h2>
                    {linha && <p className={`text-sm max-w-sm ${comImagem ? 'text-white font-medium [text-shadow:0_1px_6px_rgba(0,0,0,0.55)]' : 'text-[#5F6573]'}`}>{linha}</p>}
                    {contato && (
                        <a href={contato} target="_blank" rel="noopener noreferrer"
                            className={`mt-1 inline-flex w-fit items-center gap-2 h-9 px-4 rounded-full text-[13px] font-medium transition-colors ${comImagem ? 'bg-white text-[#1F2430] hover:bg-[#F2F2F4] shadow-[0_2px_10px_rgba(0,0,0,0.18)]' : 'bg-[#1F2430] text-white hover:bg-black'}`}>
                            <MessageCircle className="w-4 h-4" aria-hidden="true" />
                            Falar no WhatsApp
                        </a>
                    )}
                </div>
                {(cap.meta != null || prazo) && (
                    <div role="group" aria-label="Captação"
                        className={comImagem
                            ? 'mx-4 mb-4 mt-auto lg:mx-0 lg:mb-0 lg:absolute lg:right-6 lg:bottom-6 lg:w-80 rounded-2xl border border-white/70 bg-white/80 backdrop-blur-xl p-4 shadow-[0_1px_2px_rgba(31,36,48,0.06),0_10px_28px_-14px_rgba(31,36,48,0.22)]'
                            // Sem imagem não há o que desfocar atrás: o cartão fica no fluxo, sobre os brilhos do kit.
                            : `${VIDRO.card} mx-5 mb-5 sm:mx-7 sm:mb-7 mt-auto sm:max-w-sm p-4`}>
                        <div className="flex items-center justify-between gap-3">
                            <p className="text-[15px] font-semibold text-[#1F2430]">Captação</p>
                            {/* Item 28 (29/11/2026): prazo da captação, campo da oportunidade. */}
                            {prazo && <p className="text-[12px] text-[#5F6573]">{prazo}</p>}
                        </div>
                        {cap.meta != null && <p className="mt-1 text-[13px] text-[#5F6573]">Meta: <span className="font-semibold text-[#1F2430] tabular-nums">{fmtBRL(cap.meta)}</span></p>}
                        {cap.comSpe && (
                            <div className="mt-3">
                                <p className="text-3xl font-semibold tracking-tight tabular-nums text-[#1F2430]">{fmtPct(cap.pctIntegralizado ?? 0)}</p>
                                <div className="mt-2 h-2 rounded-full bg-[#ECECEF] overflow-hidden">
                                    <div className="portal-enche h-full rounded-full" style={{ width: `${Math.min(100, cap.pctIntegralizado ?? 0)}%`, background: P.accent, '--atraso': '240ms' } as React.CSSProperties} />
                                </div>
                                <p className="mt-1.5 text-[12px] text-[#5F6573]">{fmtBRL(cap.integralizado)} integralizado ({fmtPct(cap.pctIntegralizado ?? 0)})</p>
                            </div>
                        )}
                    </div>
                )}
            </div>
            {numeros.length > 0 && (
                <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                    {numeros.map((n, k) => <CartaoDoNumero key={n.rotulo} n={n} op={op} ordem={k} />)}
                </div>
            )}
        </section>
    );
};

/**
 * Um cartão do carrossel: a imagem, a imagem com o painel da tipologia dela ao lado, ou — tipologia sem imagem — só o
 * painel. `fotoIdx` é a posição na lista de fotos (o visualizador ampliado abre nela).
 */
export interface SlideDoCarrossel {
    foto: FotoDaVitrine | null;
    fotoIdx: number | null;
    /** Linhas da tipologia (a mesma tipologia pode ter mais de uma área privativa). */
    tipologia: { nome: string; linhas: TipologiaDaVersao[] } | null;
}

/**
 * 30/11/2026 (pedido do usuário: "mover os cards Tipologias para o carrossel Imagens do empreendimento, transformando
 * em painel lateral em seu respectivo tipo"): cada imagem de uma tipologia (planta, decorado) leva o painel dela; a
 * tipologia que ainda não tem imagem entra no fim, só com o painel. O casamento é pela chave da tipologia (sem acento,
 * caixa nem espaço — utils/espelhoPlantaDaTipologia.ts). Puro.
 */
export function slidesDoCarrossel(fotos: readonly FotoDaVitrine[] | null | undefined, tipologias: readonly TipologiaDaVersao[] | null | undefined): SlideDoCarrossel[] {
    const porChave = new Map<string, { nome: string; linhas: TipologiaDaVersao[] }>();
    for (const t of tipologias ?? []) {
        const chave = chaveDaTipologia(t.tipologia);
        const g = porChave.get(chave) ?? { nome: t.tipologia, linhas: [] };
        g.linhas.push(t);
        porChave.set(chave, g);
    }
    const usadas = new Set<string>();
    const slides: SlideDoCarrossel[] = (fotos ?? []).map((foto, fotoIdx) => {
        const chave = chaveDaTipologia(foto.tipologia);
        const tipologia = (chave && porChave.get(chave)) || null;
        if (tipologia) usadas.add(chave);
        return { foto, fotoIdx, tipologia };
    });
    for (const [chave, tipologia] of porChave) if (!usadas.has(chave)) slides.push({ foto: null, fotoIdx: null, tipologia });
    return slides;
}

const fmtArea = (a: number) => `${a.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m²`;

/** O painel lateral da tipologia: nome, área privativa e unidades (o que era o card Tipologias). */
const PainelDaTipologia: React.FC<{ tipologia: { nome: string; linhas: TipologiaDaVersao[] }; sozinho?: boolean }> = ({ tipologia, sozinho }) => {
    const unidades = tipologia.linhas.reduce((s, l) => s + l.unidades, 0);
    const areas = [...new Set(tipologia.linhas.filter(l => l.areaPrivativa != null).map(l => fmtArea(l.areaPrivativa!)))];
    return (
        <div role="group" aria-label={`Tipologia ${tipologia.nome}`}
            className={`flex flex-col justify-center gap-3 rounded-xl bg-[#F7F7F8] p-4 ${sozinho ? 'h-full' : 'sm:w-48 lg:w-52 shrink-0'}`}>
            <div className="flex items-center gap-2">
                <BolhaDoIcone><LayoutGrid className="w-4 h-4" /></BolhaDoIcone>
                <p className="text-[15px] font-semibold text-[#1F2430] tracking-tight">{tipologia.nome}</p>
            </div>
            <dl className="space-y-2.5">
                {areas.length > 0 && (
                    <div>
                        <dt className="text-[12px] text-[#5F6573]">Área privativa</dt>
                        <dd className="text-sm font-semibold text-[#1F2430] tabular-nums">{areas.join(' · ')}</dd>
                    </div>
                )}
                <div>
                    <dt className="text-[12px] text-[#5F6573]">Unidades</dt>
                    <dd className="text-sm font-semibold text-[#1F2430] tabular-nums">{unidades} {unidades === 1 ? 'unidade' : 'unidades'}</dd>
                </div>
            </dl>
        </div>
    );
};

/**
 * Carrossel das imagens do empreendimento (29/11/2026, pedido: "crie um carrossel para as imagens"). A rolagem é a
 * do navegador (scroll-snap): no celular o dedo arrasta sem código nosso; no computador, setas e pontos. Clicar numa
 * imagem continua abrindo o visualizador ampliado (24/11/2026). Um cartão só: sem setas nem pontos.
 * Desde 30/11/2026 leva também as tipologias (painel lateral na imagem dela — `slidesDoCarrossel`).
 */
const CarrosselDeImagens: React.FC<{ slides: SlideDoCarrossel[]; onAmpliar: (i: number) => void }> = ({ slides, onAmpliar }) => {
    const trilho = React.useRef<HTMLDivElement>(null);
    const [primeira, setPrimeira] = React.useState(0);
    const [noFim, setNoFim] = React.useState(slides.length <= 1);
    const varios = slides.length > 1;
    const nFotos = slides.filter(s => s.foto).length;
    const nTipologias = slides.filter(s => s.tipologia).length;

    const medir = React.useCallback(() => {
        const el = trilho.current;
        if (!el) return;
        // Cartões de larguras diferentes (imagem, imagem + painel, só painel): o atual é o primeiro que está à vista.
        const itens = [...el.children] as HTMLElement[];
        const atual = itens.findIndex(c => c.offsetLeft - el.offsetLeft + c.offsetWidth / 2 >= el.scrollLeft);
        setPrimeira(Math.max(0, atual));
        setNoFim(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
    }, []);

    React.useEffect(() => {
        medir();
        window.addEventListener('resize', medir);
        return () => window.removeEventListener('resize', medir);
    }, [medir]);

    const suave = (): ScrollBehavior =>
        (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
    const irPara = (i: number) => {
        const slide = trilho.current?.children[i] as HTMLElement | undefined;
        if (slide && trilho.current) trilho.current.scrollTo?.({ left: slide.offsetLeft - trilho.current.offsetLeft, behavior: suave() });
    };
    const passar = (sentido: 1 | -1) => {
        const el = trilho.current;
        if (el) el.scrollBy?.({ left: sentido * el.clientWidth * 0.9, behavior: suave() });
    };
    const noInicio = primeira === 0;
    const seta = 'w-9 h-9 inline-flex items-center justify-center rounded-full border border-[#ECECEF] bg-white text-[#1F2430] hover:bg-[#F7F7F8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors';
    const apoio = [
        nFotos ? `${nFotos} ${nFotos === 1 ? 'imagem' : 'imagens'}` : null,
        nTipologias ? `${nTipologias} ${nTipologias === 1 ? 'tipologia' : 'tipologias'}` : null,
        nFotos ? 'clique para ampliar' : null,
    ].filter(Boolean).join(' · ');
    const nomeDoSlide = (s: SlideDoCarrossel, idx: number) => s.foto?.legenda ?? (s.tipologia ? `Tipologia ${s.tipologia.nome}` : `a imagem ${idx + 1}`);
    // Larguras na tela larga: imagem = 1/3; imagem com o painel = 2/3; só o painel = 1/3.
    const largura = (s: SlideDoCarrossel) => !varios ? 'w-full'
        : s.foto && s.tipologia ? 'w-[85%] sm:w-full lg:w-[calc((100%-24px)*2/3+12px)]'
            : 'w-[85%] sm:w-[calc((100%-12px)/2)] lg:w-[calc((100%-24px)/3)]';
    const altura = varios ? 'h-56 sm:h-64' : 'h-64 sm:h-80';

    return (
        <div>
            <div className="flex items-start justify-between gap-3">
                <Titulo icon={<Building2 className="w-4 h-4" />} apoio={apoio}>Imagens do empreendimento</Titulo>
                {varios && (
                    <div className="flex items-center gap-2 shrink-0">
                        <button type="button" onClick={() => passar(-1)} disabled={noInicio} aria-label="Ver imagens anteriores"
                            title={noInicio ? 'Já está na primeira imagem' : 'Ver imagens anteriores'} className={seta}>
                            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button type="button" onClick={() => passar(1)} disabled={noFim} aria-label="Ver próximas imagens"
                            title={noFim ? 'Já está na última imagem' : 'Ver próximas imagens'} className={seta}>
                            <ChevronRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </div>
                )}
            </div>
            <div ref={trilho} onScroll={medir} role="list" aria-label="Carrossel de imagens"
                className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth motion-reduce:scroll-auto scrollbar-hide -mx-1 px-1 pb-1">
                {slides.map((s, idx) => {
                    const f = s.foto;
                    const comPainel = !!(f && s.tipologia);
                    return (
                        <div key={f ? `${f.url}-${s.fotoIdx}` : `tipologia-${s.tipologia!.nome}`} role="listitem" aria-label={`${idx + 1} de ${slides.length}`}
                            className={`snap-start shrink-0 ${largura(s)} ${comPainel ? 'flex flex-col sm:flex-row gap-3' : ''} ${!f ? altura : ''}`}>
                            {f && (
                                <button
                                    type="button"
                                    onClick={() => onAmpliar(s.fotoIdx!)}
                                    aria-label={`Ampliar ${f.legenda ?? `imagem ${(s.fotoIdx ?? 0) + 1}`}`}
                                    title="Clique para ampliar"
                                    className={`group relative block w-full min-w-0 rounded-xl overflow-hidden bg-[#F2F2F4] cursor-zoom-in text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E1553C]/40 ${altura} ${comPainel ? 'sm:flex-1' : ''}`}
                                >
                                    <img src={f.url} alt={f.legenda ?? `Imagem ${(s.fotoIdx ?? 0) + 1}`} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" loading="lazy" draggable={false} />
                                    <span className="absolute top-2 right-2 w-8 h-8 inline-flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" aria-hidden="true">
                                        <ZoomIn className="w-4 h-4" />
                                    </span>
                                    {f.legenda && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-3 text-sm text-white">{f.legenda}</span>}
                                </button>
                            )}
                            {s.tipologia && <PainelDaTipologia tipologia={s.tipologia} sozinho={!f} />}
                        </div>
                    );
                })}
            </div>
            {varios && (
                <div className="mt-3 flex items-center justify-center gap-1.5">
                    {slides.map((s, idx) => (
                        <button key={`ponto-${idx}`} type="button" onClick={() => irPara(idx)}
                            aria-label={`Ir para ${nomeDoSlide(s, idx)}`} aria-current={idx === primeira ? 'true' : undefined}
                            className="p-1 pointer-coarse:p-2 -m-0.5 group/ponto">
                            <span className="block h-1.5 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none"
                                style={{ width: idx === primeira ? 20 : 6, background: idx === primeira ? P.accent : P.chart.tertiary }} />
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

/** Caixa acumulado mês a mês: colunas abaixo do zero (capital exposto, coral) e acima (caixa positivo, cinza). */
const CaixaDoProjeto: React.FC<{ leitura: LeituraDaCurva; exposicaoMaxima: number | null; className?: string }> = ({ leitura, exposicaoMaxima, className = '' }) => {
    const { meses, fundo, pior, exposicao, retorno, final } = leitura;
    const maxPos = Math.max(0, ...meses.map(m => m.acc));
    const maxNeg = Math.max(0, ...meses.map(m => -m.acc));
    const total = maxPos + maxNeg || 1;
    const alturaDeCima = (maxPos / total) * 100;
    const fundoValor = exposicaoMaxima ?? -pior;
    const n = meses.length;
    // Rótulos do eixo: o primeiro, o último e uns 4 no meio — nunca todos (60 meses não cabem).
    const passo = Math.max(1, Math.round(n / 6));
    const rotulados = new Set<number>([0, n - 1, ...meses.map((_, i) => i).filter(i => i % passo === 0 && i < n - passo / 2)]);
    const resumo = [
        `Caixa acumulado do projeto em ${n} meses`,
        fundoValor > 0 ? `exposição máxima de ${fmtBRL(fundoValor)} em ${meses[fundo].rotulo}` : 'sem capital exposto',
        retorno != null ? `volta a ficar positivo em ${meses[retorno].rotulo}` : null,
        `termina em ${fmtBRL(final)}`,
    ].filter(Boolean).join('; ');
    return (
        <Cartao as="section" aria-label="Caixa acumulado" className={`p-5 ${className}`}>
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                <Titulo icon={<Wallet className="w-4 h-4" />} apoio="Mês a mês, pela versão publicada do estudo.">Caixa acumulado do projeto</Titulo>
                <div className="flex items-center gap-4 text-xs text-[#5F6573]">
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[2px]" style={{ background: P.accent }} />Capital exposto</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[2px]" style={{ background: P.chart.tertiary }} />Caixa positivo</span>
                </div>
            </div>
            {fundoValor > 0 && (
                <div className="-mt-1 mb-4 flex items-baseline gap-2 flex-wrap">
                    <span className="text-3xl font-semibold tracking-tight tabular-nums text-[#1F2430]">{fmtBRL(fundoValor)}</span>
                    <span className="text-[13px] text-[#5F6573]">exposição máxima, em {meses[fundo].rotulo}</span>
                </div>
            )}
            <div role="img" aria-label={resumo} className="flex items-stretch gap-[2px] h-44">
                {meses.map((m, i) => {
                    // O caixa se desenha no tempo: cada coluna cresce do zero na ordem dos meses (teto de ~560 ms).
                    const atraso = { '--atraso': `${Math.round((i / Math.max(1, n - 1)) * 560)}ms` } as React.CSSProperties;
                    return (
                        <div key={`${m.rotulo}-${i}`} title={`${m.rotulo}: ${fmtBRL(m.acc)}`} className="flex-1 min-w-0 flex flex-col">
                            <div className="flex items-end" style={{ height: `${alturaDeCima}%` }}>
                                {m.acc > 0 && <div className="apresentacao-coluna-cima w-full rounded-t-[3px]" style={{ height: `${(m.acc / (maxPos || 1)) * 100}%`, background: P.chart.tertiary, ...atraso }} />}
                            </div>
                            <div className="flex-1 flex items-start border-t border-[#C6CAD1]">
                                {m.acc < 0 && <div className="apresentacao-coluna-baixo w-full rounded-b-[3px]" style={{ height: `${(-m.acc / (maxNeg || 1)) * 100}%`, background: P.accent, opacity: i === fundo ? 1 : 0.78, ...atraso }} />}
                            </div>
                        </div>
                    );
                })}
            </div>
            <div aria-hidden="true" className="relative mt-2 h-4 text-[11px] text-[#5F6573] tabular-nums">
                {[...rotulados].sort((a, b) => a - b).map(i => (
                    <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full" style={{ left: `${((i + 0.5) / n) * 100}%` }}>{meses[i].rotulo}</span>
                ))}
            </div>
            {exposicao && (
                <div className="mt-4">
                    <div aria-hidden="true" className="relative h-9 rounded-full bg-[#F2F2F4] overflow-hidden">
                        {/* Depois das colunas, a faixa da exposição corre da esquerda para a direita. */}
                        <div className="apresentacao-janela absolute inset-y-1 rounded-full" style={{ left: `calc(${(exposicao.inicio / n) * 100}% + 2px)`, width: `calc(${((exposicao.fim - exposicao.inicio + 1) / n) * 100}% - 4px)`, background: P.accent, '--atraso': '640ms' } as React.CSSProperties} />
                    </div>
                    <p className="mt-2 text-[13px] text-[#5F6573]">
                        Capital exposto de <span className="font-medium text-[#1F2430]">{meses[exposicao.inicio].rotulo}</span> a <span className="font-medium text-[#1F2430]">{meses[exposicao.fim].rotulo}</span>
                        {retorno != null ? <> · volta a ficar positivo em <span className="font-medium text-[#1F2430]">{meses[retorno].rotulo}</span></> : ' · não volta a ficar positivo dentro do estudo'}
                        {' · '}termina em <span className="font-medium text-[#1F2430] tabular-nums">{fmtBRL(final)}</span>
                    </p>
                </div>
            )}
        </Cartao>
    );
};

/**
 * A obra do empreendimento ao vivo (avanço e marcos). Mora na aba Acompanhamento desde 30/11/2026 (pedido do
 * usuário: "mover card obra ao vivo para aba acompanhamento"); o tipo e o cartão ficam aqui com o resto do desenho.
 */
export const CartaoDaObraAoVivo: React.FC<{ obra: ObraAoVivo }> = ({ obra }) => (
    <Cartao as="section" aria-label="Obra ao vivo" className="p-5">
        <Titulo icon={<HardHat className="w-4 h-4" />} apoio={obra.fase ? `Fase: ${obra.fase}` : null}>Obra ao vivo — {obra.nome}</Titulo>
        <div className="flex flex-col sm:flex-row gap-5">
            <div className="flex sm:flex-col items-center sm:items-start gap-3 shrink-0">
                {obra.avanco != null && (
                    <MedidorDoPortal fracao={obra.avanco / 100} cor={COR_DO_ARCO.obra} rotulo={`Avanço da obra: ${fmtPct(obra.avanco)}`} className="w-32" animar atrasoMs={120} />
                )}
                <p className="text-sm text-[#5F6573]">
                    {obra.avanco != null ? <>Avanço: <span className="text-2xl font-semibold tracking-tight tabular-nums text-[#1F2430] align-middle">{fmtPct(obra.avanco)}</span></> : 'Avanço não informado'}
                </p>
            </div>
            {obra.marcos.length > 0 && (
                <ul className="flex-1 min-w-0 divide-y divide-[#ECECEF] rounded-xl border border-[#ECECEF]">
                    {obra.marcos.map((m, i) => (
                        <li key={`${m.nome}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                            <span className="text-[#1F2430]">{m.nome}</span>
                            <span className={m.concluido ? 'text-emerald-700' : 'text-[#5F6573]'}>
                                {m.concluido ? `Concluído em ${fmtData(m.concluido)}` : `Previsto para ${fmtData(m.previsto)}`}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    </Cartao>
);

const ApresentacaoDaOportunidade: React.FC<{
    op: OportunidadeNaVitrine;
    /** Linhas da seção Produto congelada na versão (ficha técnica). */
    fichaTecnica?: [string, string][] | null;
    /** Tipologias do empreendimento (ou, sem unidades lá, as congeladas na versão) — utils/tipologiasDaVersao.ts. */
    tipologias?: TipologiaDaVersao[] | null;
}> = ({ op, fichaTecnica, tipologias }) => {
    const slides = React.useMemo(() => slidesDoCarrossel(op.fotos, tipologias), [op.fotos, tipologias]);
    const curva = React.useMemo(() => leituraDaCurva(op.curva_de_exposicao), [op.curva_de_exposicao]);
    const ficha: [string, string][] = [
        ...(fichaTecnica ?? []),
        ...(op.prazo_meses ? [['Prazo do projeto', `${op.prazo_meses} meses`] as [string, string]] : []),
    ];
    // Imagem ampliada (24/11/2026): clicar numa imagem do empreendimento abre o visualizador nela.
    const [ampliada, setAmpliada] = React.useState<number | null>(null);
    // 30/11/2026 (pedido do usuário): sem o aviso de risco (segue no PDF do investidor), sem o simulador, sem a obra
    // (foi para a aba Acompanhamento) e sem Localização e quem constrói; as imagens vão para o fim e levam as
    // tipologias (painel lateral na imagem de cada uma).
    return (
        <div className="space-y-3 rounded-2xl bg-[#F2F2F4] p-2 sm:p-3">
            <CapaDaOportunidade op={op} />

            {(curva || ficha.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                    {curva && <CaixaDoProjeto leitura={curva} exposicaoMaxima={op.exposicao_maxima} className={ficha.length ? 'lg:col-span-8' : 'lg:col-span-12'} />}
                    {ficha.length > 0 && (
                        <Cartao as="section" aria-label="Ficha técnica" className={`p-5 ${curva ? 'lg:col-span-4' : 'lg:col-span-12'}`}>
                            <Titulo icon={<Ruler className="w-4 h-4" />}>Ficha técnica</Titulo>
                            <dl className={`grid grid-cols-2 gap-x-4 gap-y-3 ${curva ? '' : 'sm:grid-cols-4'}`}>
                                {ficha.map(([rotulo, valor]) => (
                                    <div key={rotulo} className="pb-2 border-b-2" style={{ borderColor: `${P.accent}66` }}>
                                        <dt className="text-[12px] text-[#5F6573]">{rotulo}</dt>
                                        <dd className="mt-0.5 text-sm font-semibold text-[#1F2430] tabular-nums">{valor}</dd>
                                    </div>
                                ))}
                            </dl>
                        </Cartao>
                    )}
                </div>
            )}

            {slides.length > 0 && (
                <Cartao as="section" aria-label="Imagens do empreendimento" className="p-5">
                    <CarrosselDeImagens slides={slides} onAmpliar={setAmpliada} />
                    {ampliada != null && (op.fotos?.length ?? 0) > 0 && (
                        <VisualizadorDeImagens imagens={op.fotos!} inicial={ampliada} onFechar={() => setAmpliada(null)}
                            // 30/11/2026: a imagem ampliada também mostra a área privativa e as unidades da tipologia dela.
                            lateral={i => {
                                const t = slides.find(sl => sl.fotoIdx === i)?.tipologia;
                                return t ? <PainelDaTipologia tipologia={t} sozinho /> : null;
                            }} />
                    )}
                </Cartao>
            )}
        </div>
    );
};

export default ApresentacaoDaOportunidade;
