import React from 'react';
import { X } from 'lucide-react';
import './paginaDeVenda.css';
import { useMovimentoReduzido } from '../landing/useMovimentoReduzido';
import { rotuloDoAndar } from '../../utils/landingFachada';
import {
    celulasNaImagem, estadoNaRolagem, plantaDaUnidade, roteiro, rotuloDaSituacao, tituloDaUnidade, vistaDaParada,
    type Camera, type CelulaNaImagem, type EstadoDaCena, type ImagemDaPagina, type PaginaFachadaQueAcende,
    type PlantaDaPagina, type UnidadeDaPagina,
} from '../../utils/paginaDeVenda/fachadaQueAcende';

const m2 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** A borda esfumada da luz, em pixels da imagem grande, para FORA da célula: vizinhas acesas se cobrem sem fresta. */
const BORDA = 10;

type Lado = 'esquerda' | 'direita';

const CartaoDaUnidade: React.FC<{
    unidade: UnidadeDaPagina;
    planta: string | null;
    lado: Lado;
    visivel: boolean;
    testid: string;
    cartaoRef?: (el: HTMLElement | null) => void;
    onFechar?: () => void;
}> = ({ unidade: u, planta, lado, visivel, testid, cartaoRef, onFechar }) => {
    const sobre = [u.andar != null ? rotuloDoAndar(u.andar) : null, u.tipologia].filter(Boolean).join(' · ');
    const quartos = u.quartos != null
        ? `${u.quartos === 1 ? 'quarto' : 'quartos'}${u.suites ? `, ${u.suites} ${u.suites === 1 ? 'suíte' : 'suítes'}` : ''}`
        : null;
    return (
        <article ref={cartaoRef} data-testid={testid} aria-hidden={!visivel}
            className={`pv-cartao pv-${lado}${visivel ? '' : ' pv-oculto'}${onFechar ? ' pv-com-fechar' : ''}`}>
            <div className="pv-cartao-topo">
                {sobre && <p className="pv-sobre">{sobre}</p>}
                <span className="pv-situacao" data-situacao={u.situacao}>{rotuloDaSituacao(u)}</span>
            </div>
            <h2 className="pv-serifa">{tituloDaUnidade(u.nome)}</h2>
            <ul className="pv-fatos">
                {u.area_privativa != null && <li><b>{m2(u.area_privativa)}</b>m² privativos</li>}
                {u.quartos != null && <li><b>{u.quartos}</b>{quartos}</li>}
                {u.vagas != null && u.vagas > 0 && <li><b>{u.vagas}</b>{u.vagas === 1 ? 'vaga' : 'vagas'}</li>}
            </ul>
            {planta && (
                <figure><img src={planta} alt={`Planta humanizada${u.tipologia ? ` do ${u.tipologia}` : ''}`} loading="lazy" decoding="async" /></figure>
            )}
            {u.situacao === 'disponivel' && (
                <p className="pv-valor">Valor<span>{u.preco != null ? reais(u.preco) : 'sob consulta'}</span></p>
            )}
            {onFechar && (
                <button type="button" className="pv-fechar" onClick={onFechar} aria-label="Fechar" tabIndex={visivel ? 0 : -1}>
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            )}
        </article>
    );
};

/** A luz de uma célula: o pedaço dela no render aceso, recortado pelo polígono, com a borda esfumada para fora. */
interface Camada { x: number; y: number; w: number; h: number; tela: HTMLCanvasElement }

function camadaDaCelula(c: CelulaNaImagem, acesa: HTMLImageElement, W: number): Camada | null {
    const e = acesa.naturalWidth / W;
    const x = c.caixa.x - BORDA, y = c.caixa.y - BORDA, w = c.caixa.w + 2 * BORDA, h = c.caixa.h + 2 * BORDA;
    const tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(w * e));
    tela.height = Math.max(1, Math.round(h * e));
    const k = tela.getContext('2d');
    if (!k) return null;
    k.scale(e, e);
    k.translate(-x, -y);
    k.beginPath();
    c.pontos.forEach((p, i) => (i ? k.lineTo(p.x, p.y) : k.moveTo(p.x, p.y)));
    k.closePath();
    k.lineJoin = 'round';
    k.strokeStyle = '#000';
    // A rampa da borda: traços do mais largo (fraco) ao mais estreito; o miolo cheio. Sem ctx.filter (Safari).
    for (let s = BORDA; s >= 1; s -= 1) {
        k.globalAlpha = 0.22;
        k.lineWidth = 2 * s;
        k.stroke();
    }
    k.globalAlpha = 1;
    k.fillStyle = '#000';
    k.fill();
    k.setTransform(1, 0, 0, 1, 0, 0);
    k.globalCompositeOperation = 'source-in';
    k.drawImage(acesa, x * e, y * e, tela.width, tela.height, 0, 0, tela.width, tela.height);
    return { x, y, w, h, tela };
}

function carregar(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`imagem não carregou: ${src}`));
        img.src = src;
    });
}

/** No celular, a imagem de até 1920 px (memória); no computador, a grande. */
function urlPelaTela(img: ImagemDaPagina): string {
    if (typeof window === 'undefined') return img.url;
    const tela = Math.min(window.screen?.width || window.innerWidth, window.innerWidth) * Math.min(window.devicePixelRatio || 1, 2);
    return tela <= 2000 && img.url_celular ? img.url_celular : img.url;
}

/**
 * PÁGINA DE VENDA — a cena "Fachada que acende" (docs/planos/2026-12-15-pagina-de-venda.md, F0). A fachada abre de
 * dia; rolar a página faz a noite cair e cada parada acender com o seu cartão; no fim todas as unidades da grade
 * acendem e qualquer uma abre o cartão ao tocar. Não lê banco: recebe a página gravada, as unidades e as plantas.
 * Com movimento reduzido, tudo troca seco (sem suavização nem pulso).
 */
const FachadaQueAcende: React.FC<{
    pagina: PaginaFachadaQueAcende;
    unidades: readonly UnidadeDaPagina[];
    plantas: readonly PlantaDaPagina[];
    nomeDoEmpreendimento: string;
}> = ({ pagina, unidades, plantas, nomeDoEmpreendimento }) => {
    const reduz = useMovimentoReduzido();
    const W = pagina.largura ?? 1920;
    const H = pagina.altura ?? 1080;
    const porId = React.useMemo(() => new Map(unidades.map(u => [u.id, u])), [unidades]);
    const celulas = React.useMemo(() => {
        const todas = celulasNaImagem(pagina.fachadas, W, H);
        for (const id of [...todas.keys()]) if (!porId.has(id)) todas.delete(id);
        return todas;
    }, [pagina.fachadas, W, H, porId]);
    const paradas = React.useMemo(() => pagina.paradas.filter(id => celulas.has(id)), [pagina.paradas, celulas]);
    const temDia = !!pagina.imagens.dia;
    const r = React.useMemo(() => roteiro(paradas.length, temDia), [paradas.length, temDia]);
    const lado = React.useCallback((id: string): Lado => ((celulas.get(id)?.centro.x ?? 0) < W / 2 ? 'esquerda' : 'direita'), [celulas, W]);

    const [estado, setEstado] = React.useState<Omit<EstadoDaCena, 'noite'>>(() => {
        const { noite: _n, ...resto } = estadoNaRolagem(r, 0);
        return resto;
    });
    const [emPe, setEmPe] = React.useState(false);
    const [fase, setFase] = React.useState<'carregando' | 'pronta' | 'falhou'>('carregando');
    const [escolhida, setEscolhida] = React.useState<string | null>(null);

    const secaoRef = React.useRef<HTMLElement | null>(null);
    const palcoRef = React.useRef<HTMLDivElement | null>(null);
    const telaRef = React.useRef<HTMLCanvasElement | null>(null);
    const celulasRef = React.useRef<SVGSVGElement | null>(null);
    const fioRef = React.useRef<SVGLineElement | null>(null);
    const alvoRef = React.useRef<HTMLDivElement | null>(null);
    const cartoesRef = React.useRef<Map<string, HTMLElement>>(new Map());
    // O que o laço de desenho lê sem passar pelo React: o alvo da rolagem e o desenho em andamento.
    const alvo = React.useRef({ noite: estadoNaRolagem(r, 0).noite, acesas: 0, ativa: -1, fecho: false });
    const desenho = React.useRef<{
        dia: HTMLImageElement | null; noite: HTMLImageElement | null; camadas: Map<string, Camada>;
        noiteAtual: number; luz: Map<string, number>; cam: Camera | null; pw: number; ph: number; emPe: boolean;
    }>({ dia: null, noite: null, camadas: new Map(), noiteAtual: 0, luz: new Map(), cam: null, pw: 1, ph: 1, emPe: false });

    // ── Imagens: carregam uma vez por página; a luz de cada célula sai recortada do render aceso.
    React.useEffect(() => {
        const { noite, acesa, dia } = pagina.imagens;
        if (!noite || !acesa) { setFase('falhou'); return; }
        let vivo = true;
        setFase('carregando');
        Promise.all([carregar(urlPelaTela(noite)), carregar(urlPelaTela(acesa)), dia ? carregar(urlPelaTela(dia)) : Promise.resolve(null)])
            .then(([n, a, d]) => {
                if (!vivo) return;
                const camadas = new Map<string, Camada>();
                for (const c of celulas.values()) {
                    const camada = camadaDaCelula(c, a, W);
                    if (camada) camadas.set(c.unit_id, camada);
                }
                Object.assign(desenho.current, { dia: d, noite: n, camadas });
                setFase('pronta');
            })
            .catch((e) => { console.error('[FachadaQueAcende]', e); if (vivo) setFase('falhou'); });
        return () => { vivo = false; };
    }, [pagina.imagens, celulas, W]);

    // ── Tamanho da tela e rolagem.
    React.useEffect(() => {
        const medir = () => {
            const palco = palcoRef.current, tela = telaRef.current;
            if (!palco || !tela) return;
            const pe = palco.clientWidth < palco.clientHeight;
            setEmPe(pe);
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const pw = palco.clientWidth || 1, ph = (pe ? palco.clientHeight / 2 : palco.clientHeight) || 1;
            Object.assign(desenho.current, { pw, ph, emPe: pe });
            tela.width = Math.round(pw * dpr);
            tela.height = Math.round(ph * dpr);
        };
        const lerRolagem = () => {
            const secao = secaoRef.current;
            if (!secao) return;
            const caixa = secao.getBoundingClientRect();
            const p = -caixa.top / Math.max(1, caixa.height - window.innerHeight);
            const e = estadoNaRolagem(r, p);
            alvo.current = { noite: e.noite, acesas: e.acesas, ativa: e.ativa, fecho: e.fecho };
            setEstado(antes => (antes.acesas === e.acesas && antes.ativa === e.ativa && antes.abertura === e.abertura
                && antes.fecho === e.fecho && antes.indicador === e.indicador
                ? antes
                : { acesas: e.acesas, ativa: e.ativa, abertura: e.abertura, fecho: e.fecho, indicador: e.indicador }));
        };
        medir();
        lerRolagem();
        const aoMudar = () => { medir(); lerRolagem(); };
        // Captura: a cena também roda dentro de um contêiner que rola (a prévia em tela cheia), não só na janela.
        window.addEventListener('resize', aoMudar);
        window.addEventListener('scroll', lerRolagem, { passive: true, capture: true });
        return () => { window.removeEventListener('resize', aoMudar); window.removeEventListener('scroll', lerRolagem, { capture: true }); };
    }, [r]);

    // O cartão tocado no fecho fecha quando a rolagem sai do fecho.
    React.useEffect(() => { if (!estado.fecho) setEscolhida(null); }, [estado.fecho]);

    // ── O laço de desenho: o ATUAL corre atrás do ALVO no tempo (a luz acende como interruptor, não presa ao dedo).
    React.useEffect(() => {
        if (fase !== 'pronta') return;
        const tela = telaRef.current;
        const ctx = tela?.getContext('2d');
        if (!tela || !ctx) return;
        let quadro = 0, antes = 0;
        const d = desenho.current;
        const desenhar = (agora: number) => {
            quadro = requestAnimationFrame(desenhar);
            const dt = Math.min(0.1, (agora - antes) / 1000 || 0.016);
            antes = agora;
            const rumo = (tau: number) => (reduz ? 1 : 1 - Math.exp(-dt / tau));
            const a = alvo.current;
            d.noiteAtual += (a.noite - d.noiteAtual) * rumo(0.22);
            const aspecto = d.pw / d.ph;
            const ativa = a.ativa >= 0 ? paradas[a.ativa] : null;
            const v = vistaDaParada(ativa ? celulas.get(ativa)?.centro ?? null : null, W, H, aspecto, d.emPe);
            if (!d.cam) d.cam = { ...v };
            d.cam.cx += (v.cx - d.cam.cx) * rumo(0.45);
            d.cam.cy += (v.cy - d.cam.cy) * rumo(0.45);
            d.cam.w += (v.w - d.cam.w) * rumo(0.45);
            const cw = Math.min(d.cam.w, W, H * aspecto), ch = cw / aspecto;
            const ex = limitar(d.cam.cx - cw / 2, 0, W - cw), ey = limitar(d.cam.cy - ch / 2, 0, H - ch);
            const esc = tela.width / cw;
            ctx.setTransform(esc, 0, 0, esc, -ex * esc, -ey * esc);
            ctx.imageSmoothingQuality = 'high';
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            const noite = d.dia ? d.noiteAtual : 1;
            if (d.dia && noite < 0.999) ctx.drawImage(d.dia, 0, 0, W, H);
            if (d.noite && noite > 0.001) { ctx.globalAlpha = noite; ctx.drawImage(d.noite, 0, 0, W, H); }
            for (const [id, c] of d.camadas) {
                const i = paradas.indexOf(id);
                const acesa = a.fecho || (i >= 0 && i < a.acesas) ? 1 : 0;
                const luz = (d.luz.get(id) ?? 0) + (acesa - (d.luz.get(id) ?? 0)) * rumo(acesa ? 0.32 : 0.16);
                d.luz.set(id, luz);
                const alfa = luz * noite;
                if (alfa < 0.004) continue;
                ctx.globalAlpha = alfa;
                ctx.drawImage(c.tela, c.x, c.y, c.w, c.h);
            }
            // As células tocáveis acompanham a câmera; o alvo e o fio seguem a janela da parada.
            celulasRef.current?.setAttribute('viewBox', `${ex} ${ey} ${cw} ${ch}`);
            const escTela = d.pw / cw;
            const centro = ativa ? celulas.get(ativa)?.centro : null;
            if (centro && alvoRef.current) {
                const sx = (centro.x - ex) * escTela, sy = (centro.y - ey) * escTela;
                alvoRef.current.style.transform = `translate(${sx}px, ${sy}px)`;
                const cartao = ativa ? cartoesRef.current.get(ativa) : null;
                const palco = palcoRef.current;
                if (cartao && palco && fioRef.current) {
                    const rc = cartao.getBoundingClientRect(), rp = palco.getBoundingClientRect();
                    const esquerda = lado(ativa!) === 'esquerda';
                    fioRef.current.setAttribute('x1', String((esquerda ? rc.right : rc.left) - rp.left));
                    fioRef.current.setAttribute('y1', String(rc.top - rp.top + 62));
                    fioRef.current.setAttribute('x2', String(sx + (esquerda ? -12 : 12)));
                    fioRef.current.setAttribute('y2', String(sy));
                }
            }
        };
        quadro = requestAnimationFrame(desenhar);
        return () => cancelAnimationFrame(quadro);
    }, [fase, reduz, paradas, celulas, W, H, lado]);

    if (fase === 'falhou' || celulas.size === 0) return null;

    const titulo = pagina.titulo || nomeDoEmpreendimento;
    const total = celulas.size;
    const disponiveis = [...celulas.keys()].filter(id => porId.get(id)?.situacao === 'disponivel').length;
    const ativaId = estado.ativa >= 0 ? paradas[estado.ativa] : null;
    const tocada = estado.fecho && escolhida ? porId.get(escolhida) ?? null : null;
    const planta = (u: UnidadeDaPagina) => plantaDaUnidade(u, plantas);

    return (
        <section ref={secaoRef} className={`pv-cena${emPe ? ' pv-empe' : ''}`} aria-label={`Fachada de ${titulo}`}
            style={{ height: `${(r.telas + 1) * 100}vh` }} data-testid="fachada-que-acende">
            <div ref={palcoRef} className="pv-palco">
                <canvas ref={telaRef} className="pv-tela" aria-hidden="true" />
                <div className="pv-borda" />
                <div className={`pv-veu${estado.abertura ? '' : ' pv-oculto'}`} />
                <svg ref={celulasRef} className={`pv-celulas${estado.fecho ? '' : ' pv-oculto'}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
                    aria-hidden={!estado.fecho}>
                    {[...celulas.values()].map(c => {
                        const u = porId.get(c.unit_id)!;
                        return (
                            <polygon key={c.unit_id} points={c.pontos.map(p => `${p.x},${p.y}`).join(' ')} vectorEffect="non-scaling-stroke"
                                role="button" tabIndex={estado.fecho ? 0 : -1} aria-expanded={escolhida === c.unit_id}
                                aria-label={`${tituloDaUnidade(u.nome)}, ${rotuloDaSituacao(u)}`}
                                onClick={() => setEscolhida(e => (e === c.unit_id ? null : c.unit_id))}
                                onKeyDown={(ev) => {
                                    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setEscolhida(e => (e === c.unit_id ? null : c.unit_id)); }
                                    if (ev.key === 'Escape') setEscolhida(null);
                                }} />
                        );
                    })}
                </svg>
                <svg className={`pv-fio${ativaId && !emPe ? '' : ' pv-oculto'}`} aria-hidden="true"><line ref={fioRef} x1="0" y1="0" x2="0" y2="0" /></svg>
                <div ref={alvoRef} className={`pv-alvo${ativaId ? '' : ' pv-oculto'}`} aria-hidden="true" />

                <header className={`pv-abertura${estado.abertura ? '' : ' pv-oculto'}`}>
                    <h1 className="pv-serifa">{titulo}</h1>
                    <p>{temDia ? 'Role a página: a noite cai e cada apartamento acende.' : 'Role a página: cada apartamento acende.'}</p>
                    <span className="pv-role"><i aria-hidden="true" />Role para começar</span>
                </header>

                {paradas.map(id => (
                    <CartaoDaUnidade key={id} unidade={porId.get(id)!} planta={planta(porId.get(id)!)} lado={lado(id)}
                        visivel={id === ativaId} testid={`cartao-${id}`}
                        cartaoRef={(el) => { if (el) cartoesRef.current.set(id, el); else cartoesRef.current.delete(id); }} />
                ))}
                {tocada && (
                    <CartaoDaUnidade key={`tocada-${tocada.id}`} unidade={tocada} planta={planta(tocada)} lado={lado(tocada.id)}
                        visivel testid={`cartao-tocado-${tocada.id}`} onFechar={() => setEscolhida(null)} />
                )}

                <ol className={`pv-luzes${estado.indicador ? '' : ' pv-oculto'}`} aria-hidden="true">
                    {paradas.map((id, i) => <li key={id} data-acesa={i < estado.acesas} />)}
                </ol>

                <footer className={`pv-fecho${estado.fecho && !tocada ? '' : ' pv-oculto'}`}>
                    <h2 className="pv-serifa">{total} {total === 1 ? 'apartamento' : 'apartamentos'}</h2>
                    <p><b>{disponiveis} {disponiveis === 1 ? 'disponível' : 'disponíveis'}</b> · toque num apartamento para ver</p>
                </footer>

                <div className={`pv-carregando${fase === 'pronta' ? ' pv-oculto' : ''}`} role="status">Preparando a fachada…</div>
            </div>
        </section>
    );
};

export default FachadaQueAcende;
