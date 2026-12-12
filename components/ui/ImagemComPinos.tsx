import React from 'react';
import { fracaoNoRetangulo } from '../../utils/espelhoMapaDoLazer';

/**
 * IMAGEM COM PINOS (E5 de docs/planos/2026-12-02-espelho-publico-do-comprador.md, 05/12/2026): pinos numerados sobre
 * uma imagem, na posição em fração (0–1) da imagem INTEIRA (a imagem é desenhada sem recorte). O número do pino é a
 * posição na lista (1, 2, 3…). Serve ao mapa do lazer (E5) e à planta com pinos por cômodo (E6).
 *
 * - Só leitura (sem `edicao`): o toque no pino chama `onSelecionar`.
 * - Edição: o clique na imagem põe um pino (`onCriar`); arrastar o pino o move e solta em `onMover`; com o pino em foco,
 *   as setas o movem (Shift = passo maior) — o arraste não é o único caminho. `edicao.motivo` desliga o "pôr" (o
 *   motivo é de quem chama escrever ao lado).
 */
export interface PinoNaImagem {
    id: string;
    x: number;
    y: number;
    rotulo: string;
    /** Pino com pendência (ex.: sem área): sai em cinza. */
    pendente?: boolean;
}

type Posicao = { x: number; y: number };

interface Props {
    imagemUrl: string;
    alt: string;
    pinos: readonly PinoNaImagem[];
    selecionado?: string | null;
    onSelecionar?: (id: string) => void;
    edicao?: {
        onCriar: (pos: Posicao) => void;
        onMover: (id: string, pos: Posicao) => void;
        /** Por que não dá para pôr pino agora (null = dá). Mover continua valendo. */
        motivo?: string | null;
    };
    className?: string;
}

const PASSO = 0.01;
const PASSO_LONGO = 0.05;
const preso = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10000) / 10000));

export const ImagemComPinos: React.FC<Props> = ({ imagemUrl, alt, pinos, selecionado, onSelecionar, edicao, className = '' }) => {
    const caixa = React.useRef<HTMLDivElement>(null);
    const arraste = React.useRef<{ id: string; pointerId: number; x0: number; y0: number; moveu: boolean } | null>(null);
    // O clique que chega depois de um arraste não seleciona nem põe pino.
    const acabouDeArrastar = React.useRef(false);
    const [noArraste, setNoArraste] = React.useState<{ id: string; pos: Posicao } | null>(null);

    const posicaoDoPonteiro = (e: React.PointerEvent | React.MouseEvent) =>
        caixa.current ? fracaoNoRetangulo(caixa.current.getBoundingClientRect(), e.clientX, e.clientY) : null;

    const clicarNaImagem = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!edicao || edicao.motivo || acabouDeArrastar.current) return;
        const pos = posicaoDoPonteiro(e);
        if (pos) edicao.onCriar(pos);
    };

    const tecla = (e: React.KeyboardEvent<HTMLButtonElement>, p: PinoNaImagem) => {
        if (!edicao) return;
        const passo = e.shiftKey ? PASSO_LONGO : PASSO;
        const d = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[e.key];
        if (!d) return;
        e.preventDefault();
        edicao.onMover(p.id, { x: preso(p.x + d[0]), y: preso(p.y + d[1]) });
    };

    return (
        <div
            ref={caixa}
            data-testid="imagem-com-pinos"
            onClick={clicarNaImagem}
            className={`relative select-none ${edicao && !edicao.motivo ? 'cursor-crosshair' : ''} ${className}`}
        >
            <img src={imagemUrl} alt={alt} draggable={false} className="block w-full h-auto rounded-[6px]" />
            {/* No modo de edição o pino vai SEM transição: o index.css anima `all` em todo button, e o left/top levaria
                200 ms para seguir o ponteiro (o arraste parecia lento, 12/12/2026). */}
            {pinos.map((p, i) => {
                const pos = noArraste?.id === p.id ? noArraste.pos : p;
                const ativo = selecionado === p.id;
                const nome = `${i + 1}. ${p.rotulo}`;
                return (
                    <button
                        key={p.id}
                        type="button"
                        data-testid="pino"
                        aria-label={edicao ? `${nome} — arraste ou use as setas para mover` : nome}
                        aria-pressed={onSelecionar ? ativo : undefined}
                        title={nome}
                        style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 border-white text-[11px] font-semibold text-white tabular-nums shadow focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 ${
                            edicao ? 'touch-none transition-none cursor-grab active:cursor-grabbing' : ''
                        } ${ativo ? 'bg-blue-600 ring-4 ring-blue-300 z-10' : p.pendente ? 'bg-gray-400' : 'bg-amber-600'}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (!acabouDeArrastar.current) onSelecionar?.(p.id);
                        }}
                        onKeyDown={(e) => tecla(e, p)}
                        onPointerDown={(e) => {
                            if (!edicao || e.button > 0) return;
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture?.(e.pointerId);
                            arraste.current = { id: p.id, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, moveu: false };
                        }}
                        onPointerMove={(e) => {
                            const a = arraste.current;
                            if (!a || a.pointerId !== e.pointerId) return;
                            if (!a.moveu && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 4) return;
                            a.moveu = true;
                            const pos = posicaoDoPonteiro(e);
                            if (pos) setNoArraste({ id: a.id, pos });
                        }}
                        onPointerUp={(e) => {
                            const a = arraste.current;
                            if (!a || a.pointerId !== e.pointerId) return;
                            arraste.current = null;
                            if (!a.moveu) return;
                            // O clique do mesmo gesto chega logo depois (no toque, às vezes nem chega): a trava dura só até lá.
                            acabouDeArrastar.current = true;
                            setTimeout(() => { acabouDeArrastar.current = false; }, 0);
                            const pos = posicaoDoPonteiro(e);
                            setNoArraste(null);
                            if (pos && edicao) edicao.onMover(a.id, pos);
                        }}
                        onPointerCancel={() => {
                            arraste.current = null;
                            setNoArraste(null);
                        }}
                    >
                        {i + 1}
                    </button>
                );
            })}
        </div>
    );
};

export default ImagemComPinos;
