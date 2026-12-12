// @vitest-environment jsdom
/**
 * O dedo sobre o desenho da Planta (tablet, 11/12/2026) — `hooks/useToqueNoDesenho.ts`.
 *
 * Medido em tablet com toque real: arrastar com 1 dedo virava `pointercancel`, a pinça dava zoom na
 * PÁGINA e não havia como mover a vista sem botão direito/roda. Aqui se prova a tradução do dedo:
 *   1. a conta da pinça mantém o ponto do mundo sob o meio dos dedos;
 *   2. um toque chega à ferramenta como apertão + soltura NO PONTO ONDE POUSOU, e a soltura já lê o
 *      estado que o apertão deixou (sem o `flushSync`, o gesto ficava preso aberto);
 *   3. arrastar com 1 dedo entrega apertão e movimentos com o deslocamento medido;
 *   4. dois dedos não chegam à ferramenta: viram zoom/mover a vista;
 *   5. mouse passa direto; 6. dois toques rápidos são um duplo clique (o `dblclick` do dedo é ignorado);
 *   7. os dois canvases ligam o hook e têm `touch-none` (catraca).
 */
import React, { useState } from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useToqueNoDesenho, vistaDaPinca, type VistaPlana } from '../hooks/useToqueNoDesenho';

describe('vistaDaPinca', () => {
    const v0: VistaPlana = { escala: 0.1, dx: 50, dy: 400 };
    const mundoSob = (v: VistaPlana, px: number, py: number) => ({ x: (px - v.dx) / v.escala, y: -(py - v.dy) / v.escala });

    it('afastar os dedos dobra a escala e mantém o ponto do mundo sob o meio', () => {
        const v = vistaDaPinca(v0, { x: 100, y: 200 }, { x: 200, y: 200 }, { x: 50, y: 200 }, { x: 250, y: 200 }, 0.001, 10);
        expect(v.escala).toBeCloseTo(0.2);
        const antes = mundoSob(v0, 150, 200);
        const depois = mundoSob(v, 150, 200);
        expect(depois.x).toBeCloseTo(antes.x);
        expect(depois.y).toBeCloseTo(antes.y);
    });

    it('andar com os dois dedos juntos só move a vista', () => {
        const v = vistaDaPinca(v0, { x: 100, y: 200 }, { x: 200, y: 200 }, { x: 130, y: 260 }, { x: 230, y: 260 }, 0.001, 10);
        expect(v.escala).toBeCloseTo(0.1);
        expect(v.dx).toBeCloseTo(80);
        expect(v.dy).toBeCloseTo(460);
    });

    it('a escala respeita os limites', () => {
        const v = vistaDaPinca(v0, { x: 100, y: 0 }, { x: 110, y: 0 }, { x: 0, y: 0 }, { x: 1000, y: 0 }, 0.001, 0.5);
        expect(v.escala).toBe(0.5);
    });
});

/** Evento de ponteiro nativo (o jsdom não tem `PointerEvent`): MouseEvent + os campos do ponteiro. */
function ponteiro(alvo: Element, tipo: string, o: { id: number; x: number; y: number; dedo?: boolean; button?: number }) {
    const ev = new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: o.x, clientY: o.y, button: o.button ?? 0 });
    Object.defineProperty(ev, 'pointerId', { value: o.id });
    Object.defineProperty(ev, 'pointerType', { value: o.dedo === false ? 'mouse' : 'touch' });
    act(() => {
        alvo.dispatchEvent(ev);
    });
}

type Registro = string[];

/** Uma "ferramenta" mínima: o apertão abre o gesto (ESTADO do React) e a soltura só fecha se o leu. */
function Canvas({ log, vistas }: { log: Registro; vistas: VistaPlana[] }) {
    const [vista, setVista] = useState<VistaPlana>({ escala: 1, dx: 0, dy: 0 });
    const [aberto, setAberto] = useState(false);
    vistas.push(vista);
    const t = useToqueNoDesenho<HTMLDivElement>({
        vista,
        setVista,
        escalaMin: 0.01,
        escalaMax: 100,
        aoApertar: (e) => {
            log.push(`apertou ${e.clientX},${e.clientY} b${e.button}`);
            setAberto(true);
        },
        aoMover: (e) => log.push(`moveu ${e.movementX},${e.movementY}${aberto ? '' : ' (gesto fechado!)'}`),
        aoSoltar: () => {
            log.push(aberto ? 'soltou' : 'soltou SEM ver o apertão');
            setAberto(false);
        },
        aoDuploClique: (e) => log.push(`duplo ${e.clientX},${e.clientY}`),
    });
    return <div data-testid="c" onPointerDown={t.onPointerDown} onPointerMove={t.onPointerMove} onPointerUp={t.onPointerUp} onPointerCancel={t.onPointerCancel} onDoubleClick={t.onDoubleClick} />;
}

function montar() {
    const log: Registro = [];
    const vistas: VistaPlana[] = [];
    const r = render(<Canvas log={log} vistas={vistas} />);
    return { log, vistas, c: r.getByTestId('c') };
}

describe('useToqueNoDesenho', () => {
    it('toque = apertão no ponto onde pousou + soltura que já vê o apertão', () => {
        const { log, c } = montar();
        ponteiro(c, 'pointerdown', { id: 1, x: 100, y: 100 });
        expect(log).toEqual([]); // pendente: ainda pode ser o 1º dedo de uma pinça
        ponteiro(c, 'pointermove', { id: 1, x: 103, y: 102 }); // tremida abaixo do limiar
        ponteiro(c, 'pointerup', { id: 1, x: 103, y: 102 });
        expect(log).toEqual(['apertou 100,100 b0', 'soltou']);
    });

    it('arrastar com 1 dedo = apertão no ponto inicial + movimentos com o deslocamento', () => {
        const { log, c } = montar();
        ponteiro(c, 'pointerdown', { id: 1, x: 100, y: 100 });
        ponteiro(c, 'pointermove', { id: 1, x: 120, y: 100 });
        ponteiro(c, 'pointermove', { id: 1, x: 130, y: 110 });
        ponteiro(c, 'pointerup', { id: 1, x: 130, y: 110 });
        expect(log).toEqual(['apertou 100,100 b0', 'moveu 20,0', 'moveu 10,10', 'soltou']);
    });

    it('dois dedos não chegam à ferramenta: pinça dá zoom na vista', () => {
        const { log, vistas, c } = montar();
        ponteiro(c, 'pointerdown', { id: 1, x: 100, y: 100 });
        ponteiro(c, 'pointerdown', { id: 2, x: 200, y: 100 });
        ponteiro(c, 'pointermove', { id: 1, x: 50, y: 100 });
        ponteiro(c, 'pointermove', { id: 2, x: 250, y: 100 });
        ponteiro(c, 'pointerup', { id: 1, x: 50, y: 100 });
        ponteiro(c, 'pointermove', { id: 2, x: 300, y: 150 }); // o dedo que fica não vira arraste
        ponteiro(c, 'pointerup', { id: 2, x: 300, y: 150 });
        expect(log).toEqual([]);
        expect(vistas[vistas.length - 1].escala).toBeCloseTo(2);
    });

    it('2º dedo no meio de um arraste de 1 dedo é ignorado (o arraste termina inteiro)', () => {
        const { log, vistas, c } = montar();
        ponteiro(c, 'pointerdown', { id: 1, x: 100, y: 100 });
        ponteiro(c, 'pointermove', { id: 1, x: 120, y: 100 });
        ponteiro(c, 'pointerdown', { id: 2, x: 300, y: 100 });
        ponteiro(c, 'pointermove', { id: 2, x: 350, y: 100 });
        ponteiro(c, 'pointerup', { id: 2, x: 350, y: 100 });
        ponteiro(c, 'pointerup', { id: 1, x: 120, y: 100 });
        expect(log).toEqual(['apertou 100,100 b0', 'moveu 20,0', 'soltou']);
        expect(vistas[vistas.length - 1].escala).toBe(1);
    });

    it('dedo cancelado pelo sistema fecha o gesto entregue', () => {
        const { log, c } = montar();
        ponteiro(c, 'pointerdown', { id: 1, x: 100, y: 100 });
        ponteiro(c, 'pointermove', { id: 1, x: 140, y: 100 });
        ponteiro(c, 'pointercancel', { id: 1, x: 140, y: 100 });
        expect(log).toEqual(['apertou 100,100 b0', 'moveu 40,0', 'soltou']);
    });

    it('mouse passa direto, sem esperar', () => {
        const { log, c } = montar();
        ponteiro(c, 'pointerdown', { id: 9, x: 10, y: 10, dedo: false });
        expect(log).toEqual(['apertou 10,10 b0']);
    });

    it('dois toques rápidos no mesmo lugar = duplo clique; o dblclick gerado do dedo é ignorado', () => {
        const { log, c } = montar();
        for (const id of [1, 2]) {
            ponteiro(c, 'pointerdown', { id, x: 100, y: 100 });
            ponteiro(c, 'pointerup', { id, x: 101, y: 100 });
        }
        act(() => {
            c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 100, clientY: 100 }));
        });
        expect(log.filter((l) => l.startsWith('duplo'))).toEqual(['duplo 100,100']);
    });
});

describe('catraca: os canvases da Planta ligam o dedo', () => {
    for (const arquivo of ['components/blueprint/BlueprintCanvas.tsx', 'components/blueprint/ElevationCanvas.tsx']) {
        it(arquivo, () => {
            const s = readFileSync(path.resolve(__dirname, '..', arquivo), 'utf8');
            const canvas = s.slice(s.indexOf('<canvas\n'), s.indexOf('/>', s.indexOf('<canvas\n')));
            expect(canvas).toMatch(/touch-none/);
            expect(canvas).toMatch(/onPointerDown=\{toque\.onPointerDown\}/);
            expect(canvas).toMatch(/onPointerCancel=\{toque\.onPointerCancel\}/);
        });
    }
});
