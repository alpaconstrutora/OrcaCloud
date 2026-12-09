// @vitest-environment jsdom
/**
 * Aviso que some sozinho: o temporizador morre com a tela (08/12/2026).
 *
 * 58 telas faziam `setTimeout(() => setNotification(null), N)` solto. Fechada a tela antes do
 * prazo, o temporizador disparava um setState sem tela — na suíte, depois do teste terminar, com o
 * jsdom já desmontado ("window is not defined"): a CI do `main` caiu sem nenhum teste falhar
 * (Assembleia no #993, Usuários da organização no #1000). Agora todas usam `useApagarAviso`.
 *
 * 1. `useApagarAviso`: apaga depois do prazo, um aviso novo reinicia a contagem, fechar a tela
 *    cancela.
 * 2. Catraca: nenhum `.tsx` volta a agendar `setNotification(null)` com setTimeout solto.
 */
import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { vi, describe, it, expect, afterEach } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { useApagarAviso } from '../hooks/useApagarAviso';

function useAvisoDeTeste() {
    const [aviso, setAviso] = React.useState<string | null>(null);
    const apagarAvisoEm = useApagarAviso(setAviso);
    return { aviso, mostrar: (texto: string, ms: number) => { setAviso(texto); apagarAvisoEm(ms); } };
}

describe('useApagarAviso', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('apaga o aviso depois do prazo', () => {
        vi.useFakeTimers();
        const { result } = renderHook(() => useAvisoDeTeste());
        act(() => result.current.mostrar('salvo', 4500));
        expect(result.current.aviso).toBe('salvo');
        act(() => { vi.advanceTimersByTime(4499); });
        expect(result.current.aviso).toBe('salvo');
        act(() => { vi.advanceTimersByTime(1); });
        expect(result.current.aviso).toBeNull();
    });

    it('um aviso novo reinicia a contagem — o prazo do anterior não o apaga antes da hora', () => {
        vi.useFakeTimers();
        const { result } = renderHook(() => useAvisoDeTeste());
        act(() => result.current.mostrar('primeiro', 4500));
        act(() => { vi.advanceTimersByTime(3000); });
        act(() => result.current.mostrar('segundo', 4500));
        act(() => { vi.advanceTimersByTime(2000); });   // 5 s do primeiro: antes, o segundo sumia aqui
        expect(result.current.aviso).toBe('segundo');
        act(() => { vi.advanceTimersByTime(2500); });
        expect(result.current.aviso).toBeNull();
    });

    it('fechar a tela cancela o temporizador pendente', () => {
        vi.useFakeTimers();
        const { result, unmount } = renderHook(() => useAvisoDeTeste());
        act(() => result.current.mostrar('salvo', 4500));
        expect(vi.getTimerCount()).toBe(1);
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    });
});

describe('catraca: nenhum aviso com temporizador solto', () => {
    const PASTAS = ['components', 'pages', 'hooks'].map(p => path.join(process.cwd(), p));
    const SOLTO = /setTimeout\(\s*\(\)\s*=>\s*setNotification\(/;

    function arquivos(dir: string): string[] {
        let lista: string[] = [];
        let nomes: string[] = [];
        try { nomes = readdirSync(dir); } catch { return lista; }
        for (const nome of nomes) {
            const p = path.join(dir, nome);
            if (statSync(p).isDirectory()) lista = lista.concat(arquivos(p));
            else if (nome.endsWith('.tsx')) lista.push(p);
        }
        return lista;
    }

    it('setNotification(null) agendado passa por useApagarAviso', () => {
        const achados = PASTAS.flatMap(arquivos).flatMap(arquivo =>
            readFileSync(arquivo, 'utf8').split(/\r?\n/)
                .map((linha, i) => ({ linha, i }))
                .filter(({ linha }) => SOLTO.test(linha))
                .map(({ linha, i }) => `${path.relative(process.cwd(), arquivo)}:${i + 1}  ${linha.trim()}`));
        expect(achados, 'use `const apagarAvisoEm = useApagarAviso(setNotification)` e `apagarAvisoEm(ms)` — hooks/useApagarAviso.ts').toEqual([]);
    });
});
