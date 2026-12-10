// @vitest-environment jsdom
/**
 * PRÉVIA DA ESQUADRIA NO EDITOR DE MODELOS — 3b (09/12/2026): planta (o desenho das pranchas), elevação (as folhas da
 * fachada) e 3D pequeno, da variação selecionada, atualizando enquanto se edita.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const webgl = vi.hoisted(() => ({ ok: true }));
vi.mock('../../components/espelho3d/webglDisponivel', () => ({ webglDisponivel: () => webgl.ok }));
const vistos = vi.hoisted(() => [] as unknown[]);
vi.mock('../../components/blueprint/Blueprint3DViewer', () => ({
  default: (p: { model: unknown }) => {
    vistos.push(p.model);
    return <div data-testid="viewer-3d" />;
  },
}));

import PreviaDaEsquadria from '../../components/blueprint/PreviaDaEsquadria';
import { desenhoDaEsquadria, type EsquadriaDaPrevia } from '../../utils/blueprintPreviaDaEsquadria';
import type { Material } from '../../utils/blueprintMateriais';

const P80: EsquadriaDaPrevia = { nome: 'P1 · 80', kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, vidro: null, configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] } };

beforeEach(() => {
  webgl.ok = true;
  vistos.length = 0;
});

describe('PreviaDaEsquadria', () => {
  it('planta e elevação da variação, com o desenho de verdade dentro', async () => {
    render(<PreviaDaEsquadria esquadria={P80} />);
    const planta = screen.getByRole('img', { name: 'Planta de P1 · 80' });
    const elevacao = screen.getByRole('img', { name: 'Elevação de P1 · 80' });
    expect(planta.querySelectorAll('line, path, polyline, polygon, rect').length).toBeGreaterThan(3);
    // O vão e o "V" tracejado da folha de abrir.
    expect(elevacao.querySelectorAll('line').length).toBeGreaterThanOrEqual(2);
    expect(await screen.findByTestId('viewer-3d')).toBeTruthy();
    const m = vistos.at(-1) as { openings: { widthMm: number }[] };
    expect(m.openings[0].widthMm).toBe(800);
  });

  it('medida incompleta: diz o porquê em vez de desenhar', () => {
    render(<PreviaDaEsquadria esquadria={{ ...P80, widthMm: 0 }} />);
    expect(screen.getByText('Complete largura e altura para ver a prévia.')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /Planta/ })).toBeNull();
  });

  it('sem WebGL: a planta e a elevação ficam, e o 3D diz que não dá', () => {
    webgl.ok = false;
    render(<PreviaDaEsquadria esquadria={P80} />);
    expect(screen.getByRole('img', { name: 'Planta de P1 · 80' })).toBeTruthy();
    expect(screen.getByText('O 3D não abre neste navegador (sem WebGL).')).toBeTruthy();
  });
});

describe('PreviaDaEsquadria — aparência do material (frente 3a, 10/12/2026)', () => {
  const J: EsquadriaDaPrevia = { nome: 'J1', kind: 'window', widthMm: 1200, heightMm: 1200, sillMm: 1000, embutida: false, vidro: null, configuracao: { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] }, materiais: { VIDRO: 'V-1' } };
  const verde: Material = {
    id: 'm', organizationId: 'org', codigo: 'V-1', nome: 'Vidro', fonte: 'INTERNA', unidade: 'm²', custo: 0, fabricante: null,
    densidadeKgM3: null, condutividadeWmK: null, cor: '#00ff00', funcao: null, espessuraPadraoMm: null, propriedades: {},
    active: true, createdAt: '', updatedAt: '',
  };

  it('a elevação pinta o vidro na cor do material escolhido', () => {
    render(<PreviaDaEsquadria esquadria={J} materiais={[verde]} />);
    const elevacao = screen.getByRole('img', { name: 'Elevação de J1' });
    expect(elevacao.querySelectorAll('rect[fill="#00ff00"]').length).toBe(2);
  });

  it('sem biblioteca: só o vão branco, como antes', () => {
    render(<PreviaDaEsquadria esquadria={J} />);
    const elevacao = screen.getByRole('img', { name: 'Elevação de J1' });
    expect([...elevacao.querySelectorAll('rect')].map((r) => r.getAttribute('fill'))).toEqual(['#ffffff']);
  });

  it('o desenho da prévia leva os códigos de material da esquadria', () => {
    const m = desenhoDaEsquadria(J)!;
    expect(m.openings[0].esquadria?.materiais).toEqual({ VIDRO: 'V-1' });
  });
});
