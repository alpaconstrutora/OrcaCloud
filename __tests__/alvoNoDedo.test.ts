import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Alvo de toque feito à mão (05/12/2026, tablet — sobras).
 *
 * A medição em tablet (toque emulado, 21 telas × 768/1024) achou o mesmo botão copiado à mão em
 * 129 arquivos, com 28 px no dedo: o ícone `p-1.5 rounded-[6px]` ("Ajustar largura das colunas",
 * grade/lista…) e a aba/segmento `px-3 h-7 rounded-[6px]`. A correção é a mesma do
 * ActionIconButton: no dedo (`pointer-coarse:`) o ícone vai a `p-2` e a aba a `h-8` (32 px); no
 * mouse nada muda. Este teste impede que a cópia antiga, sem o `pointer-coarse:`, volte.
 *
 * Rodada 2 (06/12/2026): a 2ª medição (34 telas a mais) achou a mesma cópia com as classes em
 * outra ordem ("p-1.5 text-green-600 … rounded-lg", "p-1 rounded-lg") — 337 botões em 189
 * arquivos que a regra presa a `rounded-[6px]` não via. A regra agora olha a CLASSE do botão,
 * em qualquer ordem: `p-1`/`p-1.5` exige `pointer-coarse:p-*` (ou a área de toque por `::before`).
 * Plano: docs/planos/2026-12-04-tablet-responsivo.md (Sobras, Rodada 2) · guia §15.1
 */
const RAIZ = path.resolve(__dirname, '..');

function tsx(dir: string): string[] {
    return readdirSync(dir).flatMap((nome) => {
        const p = path.join(dir, nome);
        if (statSync(p).isDirectory()) return tsx(p);
        return p.endsWith('.tsx') ? [p] : [];
    });
}

const INTERATIVO = new Set(['button', 'motion.button', 'a', 'label']);

/** className da própria tag interativa (o 1º antes de qualquer `<` seguinte). */
function classesDosBotoes(s: string): { indice: number; classe: string }[] {
    const out: { indice: number; classe: string }[] = [];
    for (const m of s.matchAll(/<(button|motion\.button|a|label)\b/g)) {
        const trecho = s.slice(m.index! + m[0].length, m.index! + m[0].length + 2500);
        const c = /className=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(trecho);
        if (!c || trecho.slice(0, c.index).includes('<')) continue;
        out.push({ indice: m.index!, classe: c[1] ?? c[2] });
    }
    return out;
}

describe('alvo de toque feito à mão', () => {
    it('botão de ícone `p-1.5 rounded-[6px]` e aba `h-7 rounded-[6px]` crescem no dedo', () => {
        const achados: string[] = [];
        for (const p of tsx(path.join(RAIZ, 'components'))) {
            const s = readFileSync(p, 'utf8');
            const linha = (i: number) => `${path.relative(RAIZ, p)}:${s.slice(0, i).split('\n').length}`;
            // classe inteira: `gap-1.5 rounded-[6px]` (botão com texto) não é o ícone
            for (const m of s.matchAll(/(?<![\w-])p-1\.5 rounded-\[6px\]/g)) {
                const tags = [...s.slice(0, m.index).matchAll(/<([A-Za-z][\w.]*)/g)];
                if (tags.length && INTERATIVO.has(tags[tags.length - 1][1])) achados.push(`${linha(m.index!)} ícone sem pointer-coarse:p-2`);
            }
            for (const m of s.matchAll(/(?<![\w-])(px-3 h-7|h-7 px-3|px-2\.5 h-7) rounded-\[6px\]/g)) achados.push(`${linha(m.index!)} aba sem pointer-coarse:h-8`);
        }
        expect(achados).toEqual([]);
    });

    it('botão com `p-1`/`p-1.5` (classes em qualquer ordem) cresce no dedo', () => {
        const achados: string[] = [];
        for (const p of tsx(path.join(RAIZ, 'components'))) {
            const s = readFileSync(p, 'utf8');
            for (const { indice, classe } of classesDosBotoes(s)) {
                const t = classe.split(/\s+/);
                if (!t.includes('p-1') && !t.includes('p-1.5')) continue;
                if (t.some(x => x.startsWith('pointer-coarse:p-') || x.startsWith('pointer-coarse:before'))) continue;
                achados.push(`${path.relative(RAIZ, p)}:${s.slice(0, indice).split('\n').length} ${classe.slice(0, 60)}`);
            }
        }
        expect(achados).toEqual([]);
    });
});
