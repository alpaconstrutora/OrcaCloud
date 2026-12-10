// @vitest-environment jsdom
/**
 * SELETOR DE MATERIAL — unidade pela GRANDEZA (revisão final da frente 3a, 09/12/2026): o filtro comparava o texto da
 * unidade, e um perfil cotado em "ml" ou uma folha em "und" sumiam da lista do marco (m/un), embora o orçamento os aceite
 * (`dimensaoDaUnidade`). Agora vale a grandeza; unidade desconhecida segue pela comparação de texto.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SeletorDeMaterial from '../../components/blueprint/SeletorDeMaterial';
import type { Material } from '../../utils/blueprintMateriais';

const mat = (codigo: string, unidade: string) => ({ id: codigo, organizationId: 'o', codigo, nome: codigo, fonte: 'PROPRIA', unidade, custo: 0 }) as unknown as Material;

describe('SeletorDeMaterial · unidades', () => {
  it('m/un aceita ml, und, pç e cj; recusa m² e kg', () => {
    render(<SeletorDeMaterial materiais={[mat('PERFIL', 'ml'), mat('FOLHA', 'und'), mat('PUX', 'pç'), mat('KIT', 'cj'), mat('VIDRO', 'M2'), mat('ACO', 'kg')]} atual="" onEscolher={vi.fn()} ariaLabel="Material do marco" unidades={['m', 'un']} />);
    const opcoes = within(screen.getByLabelText('Material do marco')).getAllByRole('option').map((o) => (o as HTMLOptionElement).value).filter(Boolean);
    expect(opcoes).toEqual(['PERFIL', 'FOLHA', 'PUX', 'KIT']);
  });

  it('unidade que nenhuma grandeza reconhece segue pelo texto', () => {
    render(<SeletorDeMaterial materiais={[mat('A', 'vb'), mat('B', 'm')]} atual="" onEscolher={vi.fn()} ariaLabel="x" unidades={['vb']} />);
    expect(within(screen.getByLabelText('x')).getAllByRole('option').map((o) => (o as HTMLOptionElement).value).filter(Boolean)).toEqual(['A']);
  });
});
