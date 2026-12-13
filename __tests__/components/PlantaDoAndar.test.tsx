// @vitest-environment jsdom
/**
 * A PLANTA DO ANDAR NOS PORTAIS (P2 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md): a imagem do pavimento
 * com as unidades do andar pintadas pela situação (a paleta do 3D, só Disponível/Reservada/Vendida), o toque que abre a
 * ficha, o seletor de estilo da P1 e o Esc (o Modal escuta no `document`). E, no Espelho3D, o "Planta do andar" em cada
 * andar da lista, desligado com o motivo quando falta. Sintético.
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PlantaDoAndar from '../../components/espelho3d/PlantaDoAndar';
import { montarCenaDoEspelho, type PrismaDoEspelho, type TorreDoEspelho } from '../../utils/espelhoDeVendas3d';
import { PALETA_PADRAO_DO_ESPELHO } from '../../utils/espelhoDeVendas3dMalha';
import { MOTIVO_SEM_PLANTA_DESTE_ANDAR, MOTIVO_SEM_PLANTA_DO_PREDIO, plantaDoPredioDaColuna, type PavimentoDaPlanta } from '../../utils/espelhoPlantaDoAndar';

vi.mock('../../components/espelho3d/webglDisponivel', () => ({ webglDisponivel: () => false, reduzMovimento: () => true }));
import Espelho3D from '../../components/espelho3d/Espelho3D';

const anel = (x0: number, x1: number): [number, number][] => [[x0, 0.1], [x1, 0.1], [x1, 0.6], [x0, 0.6]];
const COLUNA = {
    versao: 1,
    pavimentos: [
        {
            andares: [1, 2],
            nome: 'Pavimento tipo',
            imagens: { humanizada: 'https://x/h.png', tecnica: 'https://x/t.png', cotas: 'https://x/c.png' },
            unidades: [
                { unit_id: 'A-1-1', andar: 1, poligonos: [anel(0.05, 0.3)] },
                { unit_id: 'A-1-2', andar: 1, poligonos: [anel(0.35, 0.6), anel(0.6, 0.7)] },
                { unit_id: 'A-1-3', andar: 1, poligonos: [anel(0.7, 0.95)] },
                { unit_id: 'A-2-1', andar: 2, poligonos: [anel(0.05, 0.3)] },
            ],
        },
    ],
};
const PAVIMENTO = plantaDoPredioDaColuna(COLUNA)!.pavimentos[0] as PavimentoDaPlanta;
const prisma = (unitId: string, rotulo: string, status: PrismaDoEspelho['status']): PrismaDoEspelho => ({
    chave: unitId, unitId, torreId: 'A', torre: 'Torre A', andar: 1, nomeDoAndar: '1º andar', rotulo, anel: [], baseMm: 0, topoMm: 1, status, abaixoDoSolo: false,
});
const PRISMAS = [prisma('A-1-1', '101', 'available'), prisma('A-1-2', '102', 'reserved'), prisma('A-1-3', '103', 'exchanged')];

const montar = (onAbrirUnidade = vi.fn(), onFechar = vi.fn()) => {
    render(
        <PlantaDoAndar
            pavimento={PAVIMENTO}
            unidades={PAVIMENTO.unidades.filter((u) => u.andar === 1)}
            prismas={PRISMAS}
            titulo="Planta do 1º andar"
            subtitulo="Torre A"
            paleta={PALETA_PADRAO_DO_ESPELHO}
            onAbrirUnidade={onAbrirUnidade}
            onFechar={onFechar}
        />,
    );
    return { dialogo: screen.getByRole('dialog'), onAbrirUnidade, onFechar };
};

describe('PlantaDoAndar', () => {
    it('a imagem do pavimento com as unidades DESTE andar pintadas pela situação (permutada conta como vendida)', () => {
        const { dialogo } = montar();
        expect(within(dialogo).getByAltText('Planta do 1º andar').getAttribute('src')).toBe('https://x/h.png');
        const formas = within(dialogo).getAllByTestId('unidade-na-planta');
        expect(formas.map((f) => f.getAttribute('data-unidade'))).toEqual(['A-1-1', 'A-1-2', 'A-1-3']);
        const cor = (id: string) => formas.find((f) => f.getAttribute('data-unidade') === id)!.querySelector('polygon')!.getAttribute('fill');
        expect(cor('A-1-1')).toBe(PALETA_PADRAO_DO_ESPELHO.available.cor);
        expect(cor('A-1-2')).toBe(PALETA_PADRAO_DO_ESPELHO.reserved.cor);
        expect(cor('A-1-3')).toBe(PALETA_PADRAO_DO_ESPELHO.sold.cor);
        // A 102 tem dois cômodos: os dois pintados.
        expect(formas[1].querySelectorAll('polygon')).toHaveLength(2);
        // A legenda: só as três situações, com a contagem do andar.
        const legenda = within(dialogo).getByTestId('legenda-da-planta-do-andar');
        expect(legenda.textContent).toContain('Disponível 1');
        expect(legenda.textContent).toContain('Em negociação 1');
        expect(legenda.textContent).toContain('Vendida 1');
        expect(within(dialogo).getByTestId('planta-selo').textContent).toBe('Gerada do projeto · imagem ilustrativa');
    });

    it('tocar na unidade (no desenho ou na lista) abre a ficha dela', () => {
        const { dialogo, onAbrirUnidade } = montar();
        fireEvent.click(within(dialogo).getAllByTestId('unidade-na-planta')[1]);
        expect(onAbrirUnidade).toHaveBeenLastCalledWith('A-1-2');
        fireEvent.click(within(dialogo).getByRole('button', { name: /Unidade 103, Vendida/ }));
        expect(onAbrirUnidade).toHaveBeenLastCalledWith('A-1-3');
    });

    it('o seletor de estilo da P1: só os que vieram; trocar troca a imagem e mantém as unidades', () => {
        const { dialogo } = montar();
        const estilos = within(dialogo).getByRole('group', { name: 'Estilo da planta' });
        expect(within(estilos).getAllByRole('button').map((b) => b.textContent)).toEqual(['Humanizada', 'Técnica', 'Com medidas']);
        expect(within(estilos).getByRole('button', { name: 'Humanizada' }).getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(within(estilos).getByRole('button', { name: 'Com medidas' }));
        expect(within(dialogo).getByAltText('Planta do 1º andar · Com medidas').getAttribute('src')).toBe('https://x/c.png');
        expect(within(dialogo).getAllByTestId('unidade-na-planta')).toHaveLength(3);
    });

    it('Esc (no document, onde o Modal escuta) e o X fecham', () => {
        const { dialogo, onFechar } = montar();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onFechar).toHaveBeenCalledTimes(1);
        fireEvent.click(within(dialogo).getByRole('button', { name: 'Fechar a planta do andar' }));
        expect(onFechar).toHaveBeenCalledTimes(2);
    });
});

describe('Espelho3D — "Planta do andar" na lista por andar', () => {
    const andar = (n: number, status: string[]) =>
        status.map((s, k) => ({ id: `A-${n}-${k + 1}`, name: `${n}0${k + 1}`, floor: n, floor_tipo: null, private_area: 80, status: s as never, sort_order: k }));
    const torre = (planta: unknown): TorreDoEspelho => ({
        id: 'A',
        name: 'Torre A',
        sort_order: 0,
        units: [...andar(1, ['DISPONIVEL', 'RESERVADO', 'VENDIDO']), ...andar(3, ['DISPONIVEL'])],
        planta: plantaDoPredioDaColuna(planta),
    });

    it('com a planta: o andar que ela cobre abre o diálogo; tocar na unidade abre a ficha', () => {
        render(<Espelho3D cena={montarCenaDoEspelho({ torres: [torre(COLUNA)] })} />);
        const botao = screen.getByRole('button', { name: 'Planta do andar: Torre A, Pavimento 1' });
        expect((botao as HTMLButtonElement).disabled).toBe(false);
        fireEvent.click(botao);
        const dialogo = screen.getByRole('dialog');
        expect(within(dialogo).getAllByTestId('unidade-na-planta')).toHaveLength(3);
        fireEvent.click(within(dialogo).getByRole('button', { name: /Unidade 102/ }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(screen.getByRole('button', { name: /Unidade 102, Torre A/ }).getAttribute('aria-pressed')).toBe('true');
    });

    it('o andar que a planta não cobre fica desligado com o motivo; sem planta nenhuma, o motivo do prédio', () => {
        render(<Espelho3D cena={montarCenaDoEspelho({ torres: [torre(COLUNA)] })} />);
        const terceiro = screen.getByRole('button', { name: 'Planta do andar: Torre A, Pavimento 3' }) as HTMLButtonElement;
        expect(terceiro.disabled).toBe(true);
        expect(terceiro.parentElement!.getAttribute('title')).toBe(MOTIVO_SEM_PLANTA_DESTE_ANDAR);
    });

    it('teclado: o botão da planta fica fora do Tab; a seta → no fim da linha chega nele, ← volta à última unidade', () => {
        render(<Espelho3D cena={montarCenaDoEspelho({ torres: [torre(COLUNA)] })} />);
        const planta = screen.getByRole('button', { name: 'Planta do andar: Torre A, Pavimento 1' });
        expect(planta.tabIndex).toBe(-1);
        const u103 = screen.getByRole('button', { name: /Unidade 103, Torre A/ });
        u103.focus();
        fireEvent.keyDown(u103, { key: 'ArrowRight' });
        expect(document.activeElement).toBe(planta);
        fireEvent.keyDown(planta, { key: 'ArrowLeft' });
        expect(document.activeElement).toBe(u103);
        // No andar sem planta (botão desligado), a seta → segue como antes.
        const u301 = screen.getByRole('button', { name: /Unidade 301, Torre A/ });
        u301.focus();
        fireEvent.keyDown(u301, { key: 'ArrowRight' });
        expect(document.activeElement).toBe(u301);
    });

    it('sem planta enviada: todos desligados, com o motivo do prédio', () => {
        render(<Espelho3D cena={montarCenaDoEspelho({ torres: [torre(null)] })} />);
        const botoes = screen.getAllByRole('button', { name: /^Planta do andar:/ }) as HTMLButtonElement[];
        expect(botoes).toHaveLength(2);
        for (const b of botoes) {
            expect(b.disabled).toBe(true);
            expect(b.parentElement!.getAttribute('title')).toBe(MOTIVO_SEM_PLANTA_DO_PREDIO);
        }
    });
});
