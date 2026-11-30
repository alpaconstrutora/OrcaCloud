// @vitest-environment jsdom
/**
 * Espelho de Vendas: "filtro grupo na tabela + classificação + expandir/recolher + ajuste automatico de largura de
 * coluna" (28/11/2026, docs/planos/2026-11-28-espelho-vendas-agrupar.md).
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({ listAllUnitsForEmpreendimento: vi.fn(), updateUnit: vi.fn() }));
vi.mock('../../services/empreendimentoService', () => ({
    empreendimentoService: svc,
    buildCommercialAddressFields: () => ({}),
}));
vi.mock('../../services/commercialService', () => ({ commercialService: {} }));
vi.mock('../../lib/supabase', () => {
    const q: Record<string, unknown> = {};
    for (const m of ['from', 'select', 'eq', 'in', 'order']) q[m] = () => q;
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return { supabase: q };
});

import { EspelhoVendasTab } from '../../components/empreendimento/EspelhoVendasTab';
import { ConfirmProvider } from '../../components/ui/confirm';

const unidade = (id: string, name: string, torre: string, status: string, price: number) => ({
    id, name, tower_id: torre, _tower_name: torre, floor: 1, private_area: 70, status, price, is_vendavel: true, commercial_property_id: null,
});
const EMP = { id: 'emp-1', organization_id: 'org-1', name: 'Garden' } as never;
const montar = () => render(<ConfirmProvider><EspelhoVendasTab empreendimento={EMP} /></ConfirmProvider>);
const nomes = () => screen.getAllByRole('row').map(r => within(r).queryAllByRole('cell')[2]?.textContent ?? '').filter(t => /^(A|B)\d+$/.test(t));

beforeEach(() => {
    localStorage.clear();
    svc.listAllUnitsForEmpreendimento.mockReset().mockResolvedValue([
        unidade('u1', 'A2', 'Torre A', 'VENDIDO', 300_000), unidade('u2', 'B1', 'Torre B', 'DISPONIVEL', 200_000), unidade('u3', 'A1', 'Torre A', 'DISPONIVEL', 100_000),
    ]);
});

describe('Espelho de Vendas › Agrupar, classificar e ajustar largura', () => {
    it('uma torre por vez (30/11/2026): seletor de Torres & Unidades, tabela e cards da torre, sem coluna nem grupo Torre', async () => {
        const user = userEvent.setup();
        montar();
        await screen.findByText('A2');
        const seletor = within(screen.getByTestId('seletor-de-torre'));
        expect(seletor.getByRole('button', { name: 'Torre A · 2' })).toHaveAttribute('aria-pressed', 'true');
        expect(nomes()).toEqual(['A2', 'A1']);
        expect(screen.queryByRole('columnheader', { name: /^Torre/ })).toBeNull();
        expect(within(screen.getByRole('combobox', { name: 'Agrupar as unidades do espelho' })).queryByRole('option', { name: 'Torre' })).toBeNull();
        // O resumo em texto segue a torre (A2 vendida sem negociação fica fora do VGV).
        const resumo = () => screen.getByTestId('resumo-do-espelho');
        expect(resumo()).toHaveTextContent(/R\$\s*100\.000 de VGV\s*·\s*1 disponível\s*·\s*1 vendida/);
        // VGV do empreendimento inteiro fica no complemento da linha do seletor.
        expect(screen.getByTestId('escopo-do-espelho')).toHaveTextContent(/empreendimento R\$\s*300\.000/);
        await user.click(seletor.getByRole('button', { name: 'Torre B · 1' }));
        expect(nomes()).toEqual(['B1']);
        expect(resumo()).toHaveTextContent(/R\$\s*200\.000 de VGV\s*·\s*1 disponível/);
        expect(resumo()).not.toHaveTextContent(/vendida/);
    });

    it('agrupa (dentro da torre), recolhe/expande todos, e o total do grupo é o preço de tabela', async () => {
        const user = userEvent.setup();
        montar();
        await screen.findByText('A2');
        await user.selectOptions(screen.getByRole('combobox', { name: 'Agrupar as unidades do espelho' }), 'status');
        expect(nomes()).toEqual(['A1', 'A2']);
        expect(screen.getByRole('button', { name: /Vendid/ })).toHaveTextContent(/300\.000/);
        await user.click(screen.getByRole('button', { name: 'Recolher todos os grupos' }));
        expect(nomes()).toEqual([]);
        await user.click(screen.getByRole('button', { name: 'Expandir todos os grupos' }));
        expect(nomes()).toHaveLength(2);
    });

    it('classificação: clicar no cabeçalho ordena, de novo inverte, a 3ª volta à ordem original', async () => {
        const user = userEvent.setup();
        montar();
        await screen.findByText('A2');
        const unidadeTh = screen.getByRole('columnheader', { name: /Unidade/ });
        await user.click(unidadeTh);
        expect(nomes()).toEqual(['A1', 'A2']);
        expect(unidadeTh).toHaveAttribute('aria-sort', 'ascending');
        await user.click(unidadeTh);
        expect(nomes()).toEqual(['A2', 'A1']);
        expect(unidadeTh).toHaveAttribute('aria-sort', 'descending');
        await user.click(unidadeTh);
        expect(nomes()).toEqual(['A2', 'A1']);
        expect(unidadeTh).toHaveAttribute('aria-sort', 'none');
    });

    it('botão de ajustar largura e uma <col> por coluna, com o espaçador antes de Ações; grupo ocupa a linha inteira', async () => {
        const user = userEvent.setup();
        montar();
        await screen.findByText('A2');
        await user.click(screen.getByRole('button', { name: 'Ajustar largura das colunas ao conteúdo' }));
        const chaves = Array.from(document.querySelectorAll('colgroup col')).map(c => c.getAttribute('data-col-key'));
        expect(chaves.slice(-2)).toEqual([null, 'actions']);
        await user.selectOptions(screen.getByRole('combobox', { name: 'Agrupar as unidades do espelho' }), 'status');
        const ths = document.querySelectorAll('thead th').length;
        await waitFor(() => expect(document.querySelectorAll('tbody td[colspan]').length).toBeGreaterThan(0));
        for (const td of Array.from(document.querySelectorAll('tbody td[colspan]'))) expect(Number(td.getAttribute('colspan'))).toBe(ths);
    });

    it('status em texto na linha das torres, sem KpiCards (30/11/2026), e os botões no espaço do cabeçalho', async () => {
        const topo = document.createElement('div');
        document.body.appendChild(topo);
        render(<ConfirmProvider><EspelhoVendasTab empreendimento={EMP} acoesNoTopo={topo} /></ConfirmProvider>);
        await screen.findByText('A2');
        expect(screen.queryByTestId('kpis-espelho')).toBeNull();
        expect(within(screen.getByTestId('escopo-do-espelho')).getByTestId('resumo-vgv')).toHaveAttribute('title', expect.stringMatching(/^VGV = vendido/));
        expect(within(topo).getByRole('button', { name: /Sync do Comercial/ })).toBeInTheDocument();
        expect(within(topo).getByRole('button', { name: /Publicar/ })).toBeInTheDocument();
        topo.remove();
    });

    it('barra acoplada (30/11/2026): busca + Agrupar/ordem/recolher + ajuste de largura dentro do card da tabela', async () => {
        const user = userEvent.setup();
        montar();
        await screen.findByText('A2');
        const barra = within(screen.getByTestId('barra-do-espelho'));
        for (const nome of ['Agrupar as unidades do espelho']) expect(barra.getByRole('combobox', { name: nome })).toBeInTheDocument();
        expect(barra.getByRole('button', { name: 'Ajustar largura das colunas ao conteúdo' })).toBeInTheDocument();
        // A barra mora no MESMO card da tabela (§5.2).
        expect(screen.getByTestId('barra-do-espelho').parentElement!.querySelector('table')).not.toBeNull();
        // A linha da torre e a tabela moram no mesmo card da aba, como em Unidades (30/11/2026).
        const card = within(screen.getByTestId('card-do-espelho'));
        expect(card.getByTestId('escopo-do-espelho')).toBeInTheDocument();
        expect(card.getByTestId('barra-do-espelho')).toBeInTheDocument();
        await user.type(barra.getByRole('textbox', { name: 'Buscar unidade, pavimento, status' }), 'vendid');
        expect(nomes()).toEqual(['A2']);
        // "Vendável — todas" vale só para o que a busca mostra: desliga A2 e não toca A1.
        svc.updateUnit.mockResolvedValue({});
        await user.click(screen.getByRole('checkbox', { name: 'Vendável — todas' }));
        await user.click(await screen.findByRole('button', { name: 'Desligar' }));
        await waitFor(() => expect(svc.updateUnit).toHaveBeenCalledTimes(1));
        expect(svc.updateUnit).toHaveBeenCalledWith('u1', { is_vendavel: false });
        await user.clear(barra.getByRole('textbox', { name: 'Buscar unidade, pavimento, status' }));
        await user.type(barra.getByRole('textbox', { name: 'Buscar unidade, pavimento, status' }), 'zzz');
        expect(screen.getByText(/Nenhuma unidade encontrada/)).toBeInTheDocument();
    });

    it('sem o espaço do cabeçalho, os botões ficam no alto da aba', async () => {
        montar();
        await screen.findByText('A2');
        expect(screen.getByRole('button', { name: /Sync do Comercial/ })).toBeInTheDocument();
    });
});
