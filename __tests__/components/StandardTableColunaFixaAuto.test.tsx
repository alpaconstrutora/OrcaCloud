// @vitest-environment jsdom
/**
 * StandardTable — coluna fixa AUTOMÁTICA (04/12/2026, tablet).
 *
 * Medição em 768 px: tabelas de 1.250–2.450 px numa área de ~720 px; quem rolava até Status ou
 * Ações perdia o nome da linha. Sem a prop `colunaFixa`, a 1ª coluna de dado passa a ficar fixa
 * quando — e só quando — a tabela é mais larga que a área de rolagem. No computador, onde cabe,
 * a tabela continua igual (`border-collapse`, nada fixo).
 * Plano: docs/planos/2026-12-04-tablet-responsivo.md (item 6) · guia §6.13.1
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StandardTable, type StandardTableColumn } from '../../components/ui/StandardTable';

interface Linha { id: string; nome: string; valor: number }
const LINHAS: Linha[] = [{ id: '1', nome: 'Alfa', valor: 1 }, { id: '2', nome: 'Beta', valor: 2 }];
const COLUNAS: StandardTableColumn[] = [
    { key: 'nome', label: 'Nome', width: 200 },
    { key: 'valor', label: 'Valor', width: 900 },
];

// Larguras simuladas da área de rolagem (o jsdom não faz layout).
let area = { scrollWidth: 0, clientWidth: 0 };
const observadores: Array<() => void> = [];
class RO {
    private cb: () => void;
    constructor(cb: () => void) { this.cb = cb; observadores.push(() => this.cb()); }
    observe() {}
    disconnect() {}
}

function Tabela({ colunaFixa }: { colunaFixa?: boolean }) {
    return (
        <StandardTable<Linha>
            columns={COLUNAS}
            storageKey="teste:fixa-auto"
            rows={LINHAS}
            rowKey={(l) => l.id}
            renderCell={(key, l) => <span>{String(l[key as keyof Linha])}</span>}
            colunaFixa={colunaFixa}
        />
    );
}

const celulaAlfa = () => screen.getByText('Alfa').closest('td')!;
const tabela = () => document.querySelector('table')!;

beforeEach(() => {
    localStorage.clear();
    observadores.length = 0;
    vi.stubGlobal('ResizeObserver', RO);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('overflow-auto') ? area.scrollWidth : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('overflow-auto') ? area.clientWidth : 0;
    });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('StandardTable — coluna fixa automática', () => {
    it('tabela que cabe (computador): nada fixo, border-collapse', () => {
        area = { scrollWidth: 1100, clientWidth: 1200 };
        render(<Tabela />);
        expect(celulaAlfa().style.position).toBe('');
        expect(tabela().className).toContain('border-collapse');
    });

    it('tabela mais larga que a área (tablet): 1ª coluna fixa, border-separate', () => {
        area = { scrollWidth: 1100, clientWidth: 720 };
        render(<Tabela />);
        expect(celulaAlfa().style.position).toBe('sticky');
        expect(screen.getByRole('columnheader', { name: /Nome/ }).style.position).toBe('sticky');
        expect(tabela().className).toContain('border-separate');
    });

    it('célula fixa leva o tom da linha (05/12): camadas de `celula-fixa`, não fundo branco liso', () => {
        area = { scrollWidth: 1100, clientWidth: 720 };
        render(<Tabela />);
        const td = celulaAlfa();
        expect(td.className).toContain('celula-fixa');
        expect(td.className).toContain('bg-inherit');
        expect(td.className).not.toMatch(/(^|\s)bg-white(\s|$)/);
        const css = readFileSync(path.resolve(__dirname, '../../index.css'), 'utf8');
        expect(css).toContain("td.celula-fixa::before { background-color: #fff; }");
        expect(css).toContain('td.celula-fixa::after { background-color: inherit; box-shadow: var(--sombra-fixa, var(--borda-fixa, 0 0 #0000)); }');
    });

    it('acompanha a largura: girar o tablet (área cresce) solta a coluna', () => {
        area = { scrollWidth: 1100, clientWidth: 720 };
        render(<Tabela />);
        expect(celulaAlfa().style.position).toBe('sticky');
        area = { scrollWidth: 1100, clientWidth: 1200 };
        act(() => observadores.forEach((f) => f()));
        expect(celulaAlfa().style.position).toBe('');
    });

    it('colunaFixa={false} nunca fixa; colunaFixa sempre fixa', () => {
        area = { scrollWidth: 1100, clientWidth: 720 };
        const { unmount } = render(<Tabela colunaFixa={false} />);
        expect(celulaAlfa().style.position).toBe('');
        unmount();
        area = { scrollWidth: 1100, clientWidth: 1200 };
        render(<Tabela colunaFixa />);
        expect(celulaAlfa().style.position).toBe('sticky');
    });
});
