// @vitest-environment jsdom
/**
 * Capa da oportunidade (item 6 do plano docs/planos/2026-11-28-portal-investidor-captacao.md): imagem de destaque,
 * onde e o quê, e os números principais da versão — no lugar do parágrafo "Garden 01 está em fase de viabilidade no
 * formato incorporação. Localização: …", que o investidor lia como texto de máquina.
 */
import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import ApresentacaoDaOportunidade, { numerosDaCapa, linhaDaCapa } from '../../components/investor/ApresentacaoDaOportunidade';
import { naVitrine } from '../../utils/oportunidadeNumerosDaVersao';

const garden = (extra: Record<string, unknown> = {}) => naVitrine({
    id: 'op1', organization_id: 'org', title: 'Garden 01', status: 'viabilidade', opportunity_type: 'incorporacao', is_published: true,
    indicadores_da_versao: { vgv: 11_648_000, lucroLiquido: 2_377_356.9, exposicaoMaxima: 6_059_583.32, semExposicao: false, tma: 12, vpl: 706_968, tirAnual: 19 },
    resultados_da_versao: { duracao: 36 },
    local: { cidade: 'Cambuí', uf: 'MG' },
    thumbnail_url: 'https://midia/capa.jpg',
    ...extra,
} as never);

describe('capa da oportunidade', () => {
    it('imagem, onde/o quê e os quatro números; sem o parágrafo de máquina', () => {
        const { container } = render(<ApresentacaoDaOportunidade op={garden()} semSimulador />);
        const capa = screen.getByRole('region', { name: 'Capa' });
        expect(within(capa).getByRole('img', { name: 'Imagem de destaque de Garden 01' })).toBeTruthy();
        expect(within(capa).getByText(/Cambuí, MG · Incorporação · Viabilidade/)).toBeTruthy();
        for (const r of ['VGV', 'TIR', 'Retorno sobre o capital', 'Prazo']) expect(within(capa).getByText(r)).toBeTruthy();
        expect(within(capa).getByText('36 meses')).toBeTruthy();
        expect(container.textContent).not.toMatch(/está em fase de|Localização:/);
    });

    it('só entra número que a versão tem (nenhum "—" na capa)', () => {
        const semVersao = garden({ indicadores_da_versao: null, resultados_da_versao: null });
        expect(numerosDaCapa(semVersao)).toEqual([]);
        render(<ApresentacaoDaOportunidade op={semVersao} semSimulador />);
        expect(within(screen.getByRole('region', { name: 'Capa' })).queryByText('—')).toBeNull();
    });

    it('imagem que não carrega some (o vídeo do passeio virou capa no Garden) e a linha vai para o texto', () => {
        render(<ApresentacaoDaOportunidade op={garden()} semSimulador />);
        fireEvent.error(screen.getByRole('img', { name: 'Imagem de destaque de Garden 01' }));
        const capa = screen.getByRole('region', { name: 'Capa' });
        expect(within(capa).queryByRole('img')).toBeNull();
        expect(within(capa).getByText(/Cambuí, MG/)).toBeTruthy();
    });

    it('ticket mínimo entra na linha quando existe', () => {
        expect(linhaDaCapa(garden({ ticket_min: 50_000 }))).toMatch(/Ticket mínimo R\$\s?50\.000/);
    });
});
