import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Caixa de seleção e opção no dedo (05/12/2026, tablet — sobras).
 *
 * A caixa nativa tem 16 px e só o quadrado recebe o toque. Com `pointer: coarse`, index.css a
 * desenha (20 px) com área de toque de 32 px (::before, inset -6px). Caixa desenhada não lê
 * `accent-color`: cada `accent-*` usado no app precisa estar mapeado para `--caixa-cor`, senão a
 * caixa marcada sai azul no tablet e da cor certa no computador.
 * Plano: docs/planos/2026-12-04-tablet-responsivo.md (Sobras) · guia §15.1
 */
const RAIZ = path.resolve(__dirname, '..');
const CSS = readFileSync(path.join(RAIZ, 'index.css'), 'utf8');
const bloco = (() => {
    const i = CSS.indexOf('@media (pointer: coarse) {');
    expect(i, 'bloco @media (pointer: coarse) em index.css').toBeGreaterThanOrEqual(0);
    return CSS.slice(i);
})();

function tsx(dir: string): string[] {
    return readdirSync(dir).flatMap((nome) => {
        const p = path.join(dir, nome);
        if (statSync(p).isDirectory()) return tsx(p);
        return p.endsWith('.tsx') ? [p] : [];
    });
}

describe('caixa de seleção no dedo', () => {
    it('20 px desenhada + área de toque de 32 px; leitor de tela e o mouse intocados', () => {
        expect(bloco).toMatch(/input:is\(\[type="checkbox"\], \[type="radio"\]\):not\(\.sr-only\) \{[^}]*appearance: none;[^}]*width: 1\.25rem;[^}]*height: 1\.25rem;/);
        // 20 px + 2 × 6 px = 32 px
        expect(bloco).toMatch(/:not\(\.sr-only\)::before \{ content: ''; position: absolute; inset: -6px; \}/);
        expect(bloco).toMatch(/:checked[^{]*\{ background-color: var\(--caixa-cor, var\(--color-blue-600\)\)/);
        expect(bloco).toMatch(/:indeterminate \{ background-image:/);
        expect(bloco).toMatch(/:focus-visible \{ outline:/);
    });

    it('toda cor accent-* usada nos componentes está mapeada para a caixa desenhada', () => {
        const usadas = new Set<string>();
        for (const p of tsx(path.join(RAIZ, 'components'))) {
            for (const m of readFileSync(p, 'utf8').matchAll(/accent-([a-z]+-\d{2,3})\b/g)) usadas.add(m[1]);
        }
        expect(usadas.size).toBeGreaterThan(0);
        const semMapa = [...usadas].filter((c) => !bloco.includes(`.accent-${c} { --caixa-cor: var(--color-${c}); }`));
        expect(semMapa, 'Cor accent-* sem mapa no bloco (pointer: coarse) de index.css').toEqual([]);
    });
});
