// @vitest-environment jsdom
/**
 * Tabela escrita à mão: 1ª coluna fixa quando transborda (04/12/2026, tablet — publicação 3).
 *
 * A medição em 768 px achou Contas a Pagar/Receber, Pedidos, Boletos, Documentos, Tarefas… com
 * tabelas de 1.150–2.450 px em 710 px úteis e NENHUMA coluna fixa: são tabelas escritas à mão,
 * fora do StandardTable. `useResizableColumns` passou a medir `transborda`; a tabela troca
 * `border-collapse` por `tabela-fixa` (CSS em index.css) e diz em `data-fixas` quantas células
 * da esquerda ficam presas.
 *
 * 1. o hook mede (e acompanha a largura);
 * 2. catraca: toda tabela com `X.tableRef` + `border-collapse` liga a troca (tabela nova também);
 * 3. o CSS cobre todo `data-fixas` usado (1 a 4).
 * Plano: docs/planos/2026-12-04-tablet-responsivo.md · guia §6.13.1, §15.1
 */
import React from 'react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useResizableColumns } from '../components/ui/TableUtils';

// ── 1. o hook ────────────────────────────────────────────────────────────────
let area = { scrollWidth: 0, clientWidth: 0 };
const observadores: Array<() => void> = [];
class RO {
    private cb: () => void;
    constructor(cb: () => void) { this.cb = cb; observadores.push(() => this.cb()); }
    observe() {}
    disconnect() {}
}

function TabelaMao({ carregando = false }: { carregando?: boolean }) {
    const cols = useResizableColumns({ nome: 200, valor: 900 }, 'teste:fixa-mao');
    return (
        <div className="overflow-auto" data-testid="area">
            {carregando ? <p>Carregando…</p> : (
                <table ref={cols.tableRef} data-fixas={2} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`}>
                    <tbody><tr><td><input type="checkbox" aria-label="Selecionar" /></td><td>Alfa</td><td>1</td></tr></tbody>
                </table>
            )}
        </div>
    );
}
const tabela = () => document.querySelector('table')!;

describe('useResizableColumns — transborda', () => {
    beforeEach(() => {
        localStorage.clear();
        observadores.length = 0;
        vi.stubGlobal('ResizeObserver', RO);
        vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
            return this.dataset.testid === 'area' ? area.scrollWidth : 0;
        });
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
            return this.dataset.testid === 'area' ? area.clientWidth : 0;
        });
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    it('cabe (computador): border-collapse, nada muda', () => {
        area = { scrollWidth: 1100, clientWidth: 1200 };
        render(<TabelaMao />);
        expect(tabela().className).toContain('border-collapse');
        expect(tabela().className).not.toContain('tabela-fixa');
    });

    it('mais larga que a área (tablet): tabela-fixa', () => {
        area = { scrollWidth: 1100, clientWidth: 710 };
        render(<TabelaMao />);
        expect(tabela().className).toContain('tabela-fixa');
    });

    it('a tabela que aparece DEPOIS do carregamento também é medida', () => {
        area = { scrollWidth: 1100, clientWidth: 710 };
        const { rerender } = render(<TabelaMao carregando />);
        expect(document.querySelector('table')).toBeNull();
        rerender(<TabelaMao />);
        expect(tabela().className).toContain('tabela-fixa');
    });

    it('girar o tablet (a área cresce) solta a coluna', () => {
        area = { scrollWidth: 1100, clientWidth: 710 };
        render(<TabelaMao />);
        area = { scrollWidth: 1100, clientWidth: 1200 };
        act(() => observadores.forEach((f) => f()));
        expect(tabela().className).toContain('border-collapse');
    });
});

// ── 2 e 3. catraca e CSS ─────────────────────────────────────────────────────
const RAIZ = path.resolve(__dirname, '..');
function tsx(dir: string): string[] {
    return readdirSync(dir).flatMap((nome) => {
        const p = path.join(dir, nome);
        if (statSync(p).isDirectory()) return tsx(p);
        return p.endsWith('.tsx') ? [p] : [];
    });
}
const ARQUIVOS = tsx(path.join(RAIZ, 'components')).map((p) => ({
    rel: path.relative(RAIZ, p).split(path.sep).join('/'),
    texto: readFileSync(p, 'utf8'),
}));

/** Tabelas com coluna fixa PRÓPRIA (não passam pela classe `tabela-fixa`). */
const RECEITA_PROPRIA: Record<string, string> = {
    'components/ui/StandardTable.tsx': 'receita do §6.13.1 com foco na célula; liga por cols.transborda',
    'components/ProjectList.tsx': 'Orçamentos/Planejamento fixam até a coluna do nome (2026-11-14); Obras decidiu não fixar',
};

describe('tabela escrita à mão — catraca e CSS', () => {
    it('toda tabela com `X.tableRef` e border-collapse troca para tabela-fixa quando transborda', () => {
        const sem: string[] = [];
        for (const { rel, texto } of ARQUIVOS) {
            if (RECEITA_PROPRIA[rel]) continue;
            const linhas = texto.split(/\r?\n/);
            linhas.forEach((linha, i) => {
                // `<table ref={cols.tableRef}` ou `<table\n  ref={cols?.tableRef}` (DocumentsTable)
                const m = linha.match(/ref=\{([\w.]+?)\??\.tableRef\}/);
                if (!m || !/<table\b/.test(linhas.slice(Math.max(0, i - 1), i + 1).join(' '))) return;
                const abertura = linhas.slice(i, i + 10).join(' ');
                if (!/border-collapse/.test(abertura)) return;
                if (!abertura.includes(`${m[1]}.transborda ? 'tabela-fixa'`) || !/data-fixas=\{/.test(abertura)) sem.push(`${rel}:${i + 1}`);
            });
        }
        expect(sem, "Tabela com cols.tableRef sem a coluna fixa do tablet: className={`… ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} + data-fixas={1|2}").toEqual([]);
    });

    it('o CSS cobre todo data-fixas usado (1 a 4)', () => {
        const usados = new Set<number>();
        for (const { texto } of ARQUIVOS) {
            for (const m of texto.matchAll(/data-fixas=\{([^}]+)\}/g)) {
                for (const n of m[1].match(/\d+/g) ?? []) usados.add(Number(n));
            }
        }
        expect(usados.size).toBeGreaterThan(0);
        const css = readFileSync(path.join(RAIZ, 'index.css'), 'utf8');
        for (const n of usados) {
            expect(n, `data-fixas=${n}`).toBeGreaterThanOrEqual(1);
            expect(css, `index.css sem regra para data-fixas="${n}"`).toContain(`.tabela-fixa[data-fixas="${n}"]`);
        }
        expect(css).toMatch(/\.tabela-fixa \{ border-collapse: separate; border-spacing: 0; \}/);
    });
});
