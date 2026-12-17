import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { celulasDaFachada } from '../../utils/landingFachada';
import { rotuloDaSituacao, tituloDaUnidade } from '../../utils/paginaDeVenda/fachadaQueAcende';
import { nomeDaVista, vistaQueMostra, type VistaDoGiro } from '../../utils/paginaDeVenda/giroVistas';
import type { PalcoDoGiroProps } from './PredioQueGira';

const PASSO_AUTOMATICO_MS = 3500;
/** Arrasto mais curto que isto é toque (abre a unidade); mais longo troca de vista. */
const ARRASTO_MIN_PX = 40;

const reduzMovimento = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const noCelular = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 899px)').matches;

/**
 * Palco de VISTAS FIXAS do "Prédio que gira" (docs/planos/2026-12-17-predio-que-gira.md, P1): uma imagem por ângulo,
 * com as unidades pintadas pela situação por cima (SVG em fração da imagem, como a landing E3). Setas, arrasto e
 * teclado trocam de vista, com fusão; sem toque, passa sozinho até a primeira interação (nunca com movimento
 * reduzido). Escolher na lista gira até uma vista em que a unidade aparece.
 */
export const PalcoDasVistas: React.FC<PalcoDoGiroProps & { vistas: readonly VistaDoGiro[] }> = ({ vistas, unidades, selecionada, foraDoFiltro, onSelecionar }) => {
    const [atual, setAtual] = React.useState(0);
    const [girando, setGirando] = React.useState(() => vistas.length > 1 && !reduzMovimento());
    const [celular] = React.useState(noCelular);
    const porId = React.useMemo(() => new Map(unidades.map(u => [u.id, u])), [unidades]);
    const n = vistas.length;
    const ir = React.useCallback((i: number) => setAtual(((i % n) + n) % n), [n]);
    const parar = () => setGirando(false);

    React.useEffect(() => {
        if (!girando || selecionada) return;
        const t = window.setInterval(() => setAtual(a => (a + 1) % n), PASSO_AUTOMATICO_MS);
        return () => window.clearInterval(t);
    }, [girando, selecionada, n]);

    // Escolheu na lista: gira até uma vista em que a unidade aparece.
    React.useEffect(() => {
        if (!selecionada) return;
        setGirando(false);
        setAtual(a => vistaQueMostra(vistas, selecionada, a) ?? a);
    }, [selecionada, vistas]);

    const arrasto = React.useRef<{ x: number; id: number } | null>(null);
    const arrastou = React.useRef(false);
    const aoApertar = (e: React.PointerEvent) => {
        parar();
        arrasto.current = { x: e.clientX, id: e.pointerId };
        arrastou.current = false;
    };
    const aoSoltar = (e: React.PointerEvent) => {
        const a = arrasto.current;
        arrasto.current = null;
        if (!a || a.id !== e.pointerId) return;
        const dx = e.clientX - a.x;
        if (Math.abs(dx) >= ARRASTO_MIN_PX) {
            arrastou.current = true;
            ir(atual + (dx < 0 ? 1 : -1));
        }
    };
    const escolher = (id: string) => {
        if (arrastou.current) { arrastou.current = false; return; }
        onSelecionar(id === selecionada ? null : id);
    };

    if (n === 0) return <p className="pg-palco-aviso" role="status">Nenhuma vista do prédio.</p>;
    // Só a vista atual e as vizinhas ficam montadas: as outras imagens não baixam até a vez delas.
    const montadas = new Set([atual, (atual + 1) % n, (atual - 1 + n) % n]);

    return (
        <div className="pg-vistas" role="group" aria-roledescription="vistas do prédio" aria-label={`Vista ${atual + 1} de ${n}: ${nomeDaVista(vistas[atual], atual)}`}
            tabIndex={0}
            onKeyDown={e => {
                if (e.key === 'ArrowRight') { e.preventDefault(); parar(); ir(atual + 1); }
                if (e.key === 'ArrowLeft') { e.preventDefault(); parar(); ir(atual - 1); }
            }}
            onPointerDown={aoApertar} onPointerUp={aoSoltar} onPointerCancel={() => { arrasto.current = null; }}>
            {vistas.map((v, i) => {
                if (!montadas.has(i)) return null;
                const ativa = i === atual;
                const proporcao = v.largura && v.altura ? v.largura / v.altura : 16 / 9;
                return (
                    <div key={v.id} className="pg-vista" data-ativa={ativa} aria-hidden={!ativa} data-testid={`vista-${i}`}>
                        <div className="pg-quadro" style={{ '--pg-proporcao': proporcao } as React.CSSProperties}>
                            <img src={(celular && v.imagem.url_celular) || v.imagem.url} alt="" draggable={false} decoding="async" />
                            <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                                {v.fachadas.flatMap(f => celulasDaFachada(f).flatMap(c => {
                                    const u = c.unit_id ? porId.get(c.unit_id) : undefined;
                                    if (!u) return [];
                                    return [(
                                        <polygon key={`${f.id}-${c.linha}-${c.coluna}`} className="pg-celula"
                                            points={c.pontos.map(p => `${p.x},${p.y}`).join(' ')} vectorEffect="non-scaling-stroke"
                                            data-situacao={u.situacao} data-fora={foraDoFiltro.has(u.id) || undefined}
                                            data-selecionada={u.id === selecionada || undefined} data-unidade={u.id}
                                            onClick={ativa ? () => escolher(u.id) : undefined}>
                                            <title>{`${tituloDaUnidade(u.nome)} · ${rotuloDaSituacao(u)}`}</title>
                                        </polygon>
                                    )];
                                }))}
                            </svg>
                        </div>
                    </div>
                );
            })}
            {n > 1 && (
                <>
                    <button type="button" className="pg-seta" data-lado="esquerda" aria-label="Vista anterior"
                        onPointerDown={e => e.stopPropagation()} onClick={() => { parar(); ir(atual - 1); }}>
                        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button type="button" className="pg-seta" data-lado="direita" aria-label="Próxima vista"
                        onPointerDown={e => e.stopPropagation()} onClick={() => { parar(); ir(atual + 1); }}>
                        <ChevronRight className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <div className="pg-pontos" onPointerDown={e => e.stopPropagation()}>
                        {vistas.map((v, i) => (
                            <button key={v.id} type="button" aria-label={`Ir para ${nomeDaVista(v, i)}`} aria-current={i === atual || undefined}
                                onClick={() => { parar(); ir(i); }} />
                        ))}
                    </div>
                </>
            )}
            <p className="pg-dica" aria-hidden="true">{n > 1 ? 'Arraste para girar · toque numa unidade' : 'Toque numa unidade'}</p>
        </div>
    );
};

export default PalcoDasVistas;
