import React from 'react';
import { X } from 'lucide-react';
import { pontosComArea, type AreaDeLazer, type VistaDaLanding } from '../../utils/landingDaOportunidade';
import type { UnidadeDaFachada } from '../../utils/landingFachada';
import { useMovimentoReduzido } from './useMovimentoReduzido';
import FachadaNaVista, { celulasComUnidade } from './FachadaNaVista';
import CartaoDaUnidade from './CartaoDaUnidade';

const m2 = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²`;

/** O cartão do ponto: nome, descrição e área, lidos de Empreendimento › Áreas comuns. */
const CartaoDoLazer: React.FC<{ area: AreaDeLazer; onFechar: () => void }> = ({ area, onFechar }) => (
    <div role="dialog" aria-label={area.nome}
        className="relative mt-4 border border-[color:var(--landing-linha)] bg-[color:var(--landing-fundo-2)]/95 p-6 pr-12 sm:absolute sm:bottom-5 sm:left-5 sm:mt-0 sm:max-w-sm sm:backdrop-blur">
        <h3 className="landing-serifa text-2xl">{area.nome}</h3>
        {area.descricao && <p className="mt-3 leading-relaxed text-[color:var(--landing-texto-2)]">{area.descricao}</p>}
        {area.area != null && <p className="landing-numero mt-3 text-sm text-[color:var(--landing-ouro)]">{m2(area.area)}</p>}
        <button type="button" onClick={onFechar} aria-label="Fechar"
            className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center text-[color:var(--landing-texto-2)] hover:text-[color:var(--landing-texto)]">
            <X className="h-4 w-4" aria-hidden="true" />
        </button>
    </div>
);

/**
 * LANDING DA OPORTUNIDADE E2 (docs/planos/2026-12-04-oportunidade-landing-e2-plano.md): "Escolha a vista". A vista é
 * desenhada inteira (sem recorte) para o ponto de lazer ficar sobre o mesmo lugar do render em qualquer largura; a
 * aproximação é aplicada ao quadro com os pontos dentro. Trocar de vista funde a que sai sobre a que entra. Com
 * movimento reduzido: troca seca, sem aproximação, sem vídeo, ponto sem pulso. Imagem que não carrega tira a vista.
 */
const LandingVistas: React.FC<{ vistas: VistaDaLanding[]; areas: AreaDeLazer[]; unidades?: UnidadeDaFachada[] }> = ({ vistas, areas, unidades = [] }) => {
    const reduz = useMovimentoReduzido();
    const [falhas, setFalhas] = React.useState<ReadonlySet<string>>(() => new Set());
    const validas = vistas.filter(v => !falhas.has(v.id));
    const [ativaId, setAtivaId] = React.useState<string | null>(validas[0]?.id ?? null);
    const ativa = validas.find(v => v.id === ativaId) ?? validas[0] ?? null;
    const [saindo, setSaindo] = React.useState<VistaDaLanding | null>(null);
    // Um cartão por vez: `lazer:<area_id>` ou `unidade:<unit_id>` (E3 — os ids das duas listas não colidem aqui).
    const [aberto, setAberto] = React.useState<string | null>(null);
    const quemAbriu = React.useRef<{ focus: () => void } | null>(null);
    const alternar = (chave: string, el: { focus: () => void }) => {
        quemAbriu.current = el;
        setAberto(a => (a === chave ? null : chave));
    };
    // Os pontos foram marcados sobre a IMAGEM: vídeo com outra proporção (o object-cover recorta) desloca os pontos,
    // então ele não aparece e fica a imagem (revisão final da E2).
    const [videoFora, setVideoFora] = React.useState<ReadonlySet<string>>(() => new Set());
    const imagemRef = React.useRef<HTMLImageElement | null>(null);
    const videoRef = React.useRef<HTMLVideoElement | null>(null);
    const conferirVideo = (id: string) => {
        const img = imagemRef.current;
        const video = videoRef.current;
        if (!img || !video || !(img.naturalWidth > 0) || !(img.naturalHeight > 0) || !(video.videoWidth > 0) || !(video.videoHeight > 0)) return;
        const ri = img.naturalWidth / img.naturalHeight;
        const rv = video.videoWidth / video.videoHeight;
        if (Math.abs(ri - rv) / ri > 0.01) setVideoFora(f => new Set(f).add(id));
    };

    // A fusão dura ~0,9 s; a camada de quem sai some depois disso (não depende do animationend).
    React.useEffect(() => {
        if (!saindo) return;
        const t = window.setTimeout(() => setSaindo(null), 1000);
        return () => window.clearTimeout(t);
    }, [saindo]);

    const fechar = React.useCallback(() => {
        setAberto(null);
        quemAbriu.current?.focus();
    }, []);
    React.useEffect(() => {
        if (!aberto) return;
        const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
        document.addEventListener('keydown', tecla);
        return () => document.removeEventListener('keydown', tecla);
    }, [aberto, fechar]);

    if (!ativa) return null;

    const escolher = (v: VistaDaLanding) => {
        if (v.id === ativa.id) return;
        setAberto(null);
        if (!reduz) setSaindo(ativa);
        setAtivaId(v.id);
    };
    const falhou = (v: VistaDaLanding) => {
        setFalhas(f => new Set(f).add(v.id));
        setSaindo(null);
        setAberto(null);
    };
    const pontos = pontosComArea(ativa, areas);
    const areaAberta = pontos.find(p => `lazer:${p.area.id}` === aberto)?.area ?? null;
    const unidadeAberta = unidades.find(u => `unidade:${u.id}` === aberto) ?? null;
    const temFachada = celulasComUnidade(ativa.fachadas, unidades).length > 0;
    const variasVistas = validas.length > 1;

    return (
        <section aria-label="Vistas" className="mx-auto max-w-6xl px-6 py-24 sm:px-10 sm:py-32">
            <div className={variasVistas ? 'grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start' : ''}>
                {variasVistas && (
                    <nav aria-labelledby="landing-escolha-a-vista" className="min-w-0 lg:order-2">
                        <h2 id="landing-escolha-a-vista" className="landing-serifa text-3xl sm:text-4xl">Escolha a vista</h2>
                        <div className="-mx-6 mt-6 flex gap-2 overflow-x-auto px-6 pb-2 lg:mx-0 lg:flex-col lg:gap-0 lg:overflow-visible lg:px-0">
                            {validas.map(v => {
                                const sel = v.id === ativa.id;
                                return (
                                    <button key={v.id} type="button" aria-pressed={sel} onClick={() => escolher(v)}
                                        className={`shrink-0 border px-4 py-3 text-left transition-colors lg:border-0 lg:border-l-2 lg:px-5 ${sel
                                            ? 'border-[color:var(--landing-ouro)] text-[color:var(--landing-texto)]'
                                            : 'border-[color:var(--landing-linha)] text-[color:var(--landing-texto-2)] hover:text-[color:var(--landing-texto)]'}`}>
                                        {v.nome}
                                    </button>
                                );
                            })}
                        </div>
                    </nav>
                )}

                <div className="min-w-0 lg:order-1">
                    {!variasVistas && <h2 className="landing-serifa mb-8 text-3xl sm:text-4xl">{ativa.nome}</h2>}
                    {temFachada && (
                        <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[color:var(--landing-texto-2)]">
                            <span className="landing-serifa italic text-[color:var(--landing-ouro)]">Situação de hoje</span>
                            {(['disponivel', 'reservada', 'vendida'] as const).map(s => (
                                <span key={s} className="inline-flex items-center gap-2">
                                    <span aria-hidden="true" data-situacao={s} className="landing-legenda h-3 w-3" />
                                    {s === 'disponivel' ? 'Disponível' : s === 'reservada' ? 'Reservada' : 'Vendida'}
                                </span>
                            ))}
                        </div>
                    )}
                    <div className="relative">
                        <div className="relative overflow-hidden">
                            <div key={ativa.id} data-testid="vista-ativa" className={`relative ${reduz ? '' : 'landing-vista-aproxima'}`}>
                                <img ref={imagemRef} src={ativa.imagem_url} alt={ativa.nome} className="block h-auto w-full"
                                    onLoad={() => conferirVideo(ativa.id)} onError={() => falhou(ativa)} />
                                {ativa.video_url && !reduz && !videoFora.has(ativa.id) && (
                                    <video ref={videoRef} className="absolute inset-0 h-full w-full object-cover" src={ativa.video_url} poster={ativa.imagem_url}
                                        onLoadedMetadata={() => conferirVideo(ativa.id)} autoPlay muted loop playsInline aria-hidden="true" />
                                )}
                                <FachadaNaVista fachadas={ativa.fachadas} unidades={unidades} reduz={reduz}
                                    aberta={aberto?.startsWith('unidade:') ? aberto.slice('unidade:'.length) : null}
                                    onAbrir={(id, el) => alternar(`unidade:${id}`, el)} />
                                {pontos.map(({ ponto, area }, i) => (
                                    <button key={`${area.id}-${i}`} type="button" data-ponto="" aria-label={area.nome}
                                        aria-expanded={aberto === `lazer:${area.id}`}
                                        onClick={e => alternar(`lazer:${area.id}`, e.currentTarget)}
                                        style={{ left: `${ponto.x * 100}%`, top: `${ponto.y * 100}%` }}
                                        className="group absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center">
                                        {!reduz && <span aria-hidden="true" className="landing-ponto-pulso absolute h-3.5 w-3.5 rounded-full bg-[color:var(--landing-ouro)]" />}
                                        <span aria-hidden="true" className={`relative h-3.5 w-3.5 rounded-full border-2 border-[color:var(--landing-fundo)] transition-transform group-hover:scale-125 ${aberto === `lazer:${area.id}` ? 'scale-125 bg-[color:var(--landing-texto)]' : 'bg-[color:var(--landing-ouro)]'}`} />
                                    </button>
                                ))}
                            </div>
                            {saindo && (
                                <div aria-hidden="true" className="landing-vista-sai pointer-events-none absolute inset-0">
                                    <img src={saindo.imagem_url} alt="" className="h-full w-full object-cover" />
                                </div>
                            )}
                        </div>
                        {areaAberta && <CartaoDoLazer area={areaAberta} onFechar={fechar} />}
                        {unidadeAberta && <CartaoDaUnidade unidade={unidadeAberta} onFechar={fechar} />}
                    </div>
                </div>
            </div>
        </section>
    );
};

export default LandingVistas;
