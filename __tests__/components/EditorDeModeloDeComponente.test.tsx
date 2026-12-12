// @vitest-environment jsdom
/**
 * EDITOR DE MODELOS DE MÓVEL E LOUÇA (frente 3c, 11/12/2026). O comum (tipo de base, grupo, cota, item, e no Outro o
 * ponto que pede) vale para todas as variações; largura, profundidade e altura são de cada uma. O tipo de base só se
 * escolhe ao criar. A prévia desenha a peça em planta com os traços do símbolo.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import EditorDeModeloDeComponente from '../../components/blueprint/EditorDeModeloDeComponente';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';

const VASO: TipoDoCatalogo = {
  id: 'v1',
  organizationId: 'o1',
  familia: 'COMPONENTE',
  nome: 'Vaso sanitário 40×65',
  propriedades: { familia: 'COMPONENTE', tipoId: 'VASO', familiaDoComponente: 'LOUCA', larguraMm: 400, profundidadeMm: 650, alturaMm: 400 },
  active: true,
};

function montar(inicial: TipoDoCatalogo | null) {
  const onGravar = vi.fn(async (_g: GravacaoDoCatalogo) => {});
  render(
    <ConfirmProvider>
      <EditorDeModeloDeComponente tipos={[VASO]} inicial={inicial} usos={() => 0} onGravar={onGravar} onFechar={vi.fn()} />
    </ConfirmProvider>,
  );
  return { onGravar, user: userEvent.setup() };
}
const gravar = () => screen.getByTestId('gravar-modelo-de-componente') as HTMLButtonElement;

describe('EditorDeModeloDeComponente', () => {
  it('novo: o tipo de base traz as medidas do catálogo; a variação nova ganha o nome pela largura; grava 2 com o mesmo grupo', async () => {
    const { onGravar, user } = montar(null);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'VASO');
    expect(screen.getByLabelText('Largura da variação 1 (mm)')).toHaveValue('400');
    expect(screen.getByLabelText('Profundidade da variação 1 (mm)')).toHaveValue('650');
    await user.type(screen.getByLabelText('Nome do modelo'), 'Vaso R');
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('Vaso R · 40');
    await user.click(screen.getByRole('button', { name: 'Adicionar variação' }));
    const largura2 = screen.getByLabelText('Largura da variação 2 (mm)');
    await user.clear(largura2);
    await user.type(largura2, '450');
    expect(screen.getByLabelText('Nome da variação 2')).toHaveValue('Vaso R · 45');
    await user.click(gravar());
    const g = onGravar.mock.calls[0][0];
    expect(g.familia).toBe('COMPONENTE');
    expect(g.criar.map((c) => c.nome)).toEqual(['Vaso R · 40', 'Vaso R · 45']);
    expect(g.criar.every((c) => c.propriedades.familia === 'COMPONENTE' && c.propriedades.grupo === 'Vaso R' && c.propriedades.tipoId === 'VASO')).toBe(true);
  });

  it('editar: o tipo de base fica desligado e diz por quê; o modelo antigo sem grupo é a 1ª variação', () => {
    montar(VASO);
    const tipo = screen.getByLabelText('Tipo de base') as HTMLSelectElement;
    expect(tipo.disabled).toBe(true);
    expect(screen.getByText(/O tipo de base não muda/)).toBeInTheDocument();
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('Vaso sanitário 40×65');
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('Vaso sanitário 40×65');
  });

  it('Outro: os pontos aparecem; no vaso, não', async () => {
    const { user } = montar(null);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'VASO');
    expect(screen.queryByLabelText('Ponto hidráulico')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'OUTRO');
    expect(screen.getByLabelText('Ponto hidráulico')).toBeInTheDocument();
    expect(screen.getByLabelText('Ponto elétrico')).toBeInTheDocument();
    // Revisão final, I-2: o ponto vai para a peça ao aplicar; o terminal se lança pelo "Lançar ponto" (não ao inserir).
    expect(screen.getByText(/Lançar ponto/)).toBeInTheDocument();
    expect(screen.queryByText(/Ao inserir a peça/)).toBeNull();
  });

  it('pequenos adiados: com "Todas", editar só junta as variações e só confere o nome na organização do modelo', () => {
    const p = (larguraMm: number) => ({ familia: 'COMPONENTE' as const, tipoId: 'VASO' as const, familiaDoComponente: 'LOUCA' as const, larguraMm, profundidadeMm: 650, alturaMm: 400, grupo: 'Vaso R' });
    const daO1: TipoDoCatalogo = { id: 'a', organizationId: 'o1', familia: 'COMPONENTE', nome: 'Vaso R · 40', propriedades: p(400), active: true };
    const daO2: TipoDoCatalogo = { id: 'b', organizationId: 'o2', familia: 'COMPONENTE', nome: 'Vaso R · 45', propriedades: p(450), active: true };
    const mesmoNomeNaO2: TipoDoCatalogo = { id: 'c', organizationId: 'o2', familia: 'COMPONENTE', nome: 'Vaso R · 40', propriedades: p(400), active: true };
    render(
      <ConfirmProvider>
        <EditorDeModeloDeComponente tipos={[daO1, daO2, mesmoNomeNaO2]} inicial={daO1} usos={() => 0} onGravar={vi.fn(async () => {})} onFechar={vi.fn()} />
      </ConfirmProvider>,
    );
    expect(screen.queryByLabelText('Nome da variação 2')).toBeNull();
    expect(gravar().disabled).toBe(false);
  });

  it('a prévia desenha a peça em planta com traços', async () => {
    const { user } = montar(null);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'VASO');
    const planta = screen.getByRole('img', { name: /Planta de/ });
    expect(planta.querySelectorAll('polyline').length).toBeGreaterThan(0);
  });
});

describe('EditorDeModeloDeComponente · materiais das partes (entrega 2)', () => {
  const mat = (codigo: string) =>
    ({ id: codigo, organizationId: 'o1', codigo, nome: codigo, fonte: 'INTERNA', unidade: 'un', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: '#123456', funcao: null, espessuraPadraoMm: null, propriedades: {}, active: true, createdAt: '', updatedAt: '' }) as import('../../utils/blueprintMateriais').Material;
  const MATS = [mat('LOU-1'), mat('PP-2')];
  const abrir = (inicial: TipoDoCatalogo | null) => {
    const onGravar = vi.fn(async (_g: GravacaoDoCatalogo) => {});
    render(
      <ConfirmProvider>
        <EditorDeModeloDeComponente tipos={[VASO]} inicial={inicial} usos={() => 0} materiais={MATS} onGravar={onGravar} onFechar={vi.fn()} />
      </ConfirmProvider>,
    );
    return { onGravar, user: userEvent.setup() };
  };

  it('um seletor por parte do tipo de base: vaso corpo e assento; armário caixa e frente; outro só corpo', async () => {
    const { user } = abrir(null);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'VASO');
    expect(screen.getByLabelText('Material de Corpo')).toBeInTheDocument();
    expect(screen.getByLabelText('Material de Assento')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'ARMARIO');
    expect(screen.getByLabelText('Material de Caixa')).toBeInTheDocument();
    expect(screen.getByLabelText('Material de Frente')).toBeInTheDocument();
    expect(screen.queryByLabelText('Material de Assento')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'OUTRO');
    expect(screen.getByLabelText('Material de Corpo')).toBeInTheDocument();
    expect(screen.queryByLabelText('Material de Frente')).toBeNull();
  });

  it('o material escolhido vai para a gravação; trocar o tipo de base tira a parte que o novo não tem', async () => {
    const { onGravar, user } = abrir(null);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'VASO');
    await user.type(screen.getByLabelText('Nome do modelo'), 'Vaso R');
    await user.selectOptions(screen.getByLabelText('Material de Corpo'), 'LOU-1');
    await user.selectOptions(screen.getByLabelText('Material de Assento'), 'PP-2');
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'LAVATORIO');
    expect(screen.queryByLabelText('Material de Assento')).toBeNull();
    await user.click(gravar());
    expect(onGravar.mock.calls[0][0].criar[0].propriedades).toMatchObject({ tipoId: 'LAVATORIO', materiais: { CORPO: 'LOU-1' } });
  });

  it('a prévia em planta pinta a peça com a cor do material do corpo', async () => {
    const { user } = abrir(null);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'VASO');
    const planta = () => screen.getByRole('img', { name: /Planta de/ });
    expect(planta().querySelector('[data-testid="fundo-da-peca"]')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Material de Corpo'), 'LOU-1');
    expect(planta().querySelector('[data-testid="fundo-da-peca"]')!.getAttribute('fill')).toBe('#123456');
  });

  it('editar: os materiais do modelo vêm escolhidos', () => {
    abrir({ ...VASO, propriedades: { ...VASO.propriedades, materiais: { CORPO: 'LOU-1' } } as TipoDoCatalogo['propriedades'] });
    expect(screen.getByLabelText('Material de Corpo')).toHaveValue('LOU-1');
  });

  it('tipos novos (0.122.0): estão no tipo de base com as medidas da ficha; a churrasqueira tem corpo e frente, a banheira só corpo', async () => {
    const { user } = abrir(null);
    const opcoes = [...(screen.getByLabelText('Tipo de base') as HTMLSelectElement).options].map((o) => o.value);
    for (const t of ['BANHEIRA', 'BIDE', 'CUBA_APOIO', 'CHURRASQUEIRA']) expect(opcoes).toContain(t);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'CHURRASQUEIRA');
    expect(screen.getByLabelText('Largura da variação 1 (mm)')).toHaveValue('900');
    expect(screen.getByLabelText('Material de Corpo')).toBeInTheDocument();
    expect(screen.getByLabelText('Material de Frente')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'BANHEIRA');
    expect(screen.getByLabelText('Largura da variação 1 (mm)')).toHaveValue('1700');
    expect(screen.getByLabelText('Material de Corpo')).toBeInTheDocument();
    expect(screen.queryByLabelText('Material de Frente')).toBeNull();
  });
});

describe('EditorDeModeloDeComponente — água quente (12/12/2026)', () => {
  it('"Pede água quente" só na banheira e no bidê; o padrão é Sim; Não vai para a gravação; outro tipo a tira', async () => {
    const { onGravar, user } = montar(null);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'VASO');
    expect(screen.queryByLabelText('Pede água quente')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'BANHEIRA');
    const campo = screen.getByLabelText('Pede água quente') as HTMLSelectElement;
    expect(campo.value).toBe('SIM');
    expect([...campo.options].map((o) => o.text)).toEqual(['Sim', 'Não']);
    expect(campo.className).toMatch(/h-9/);
    expect(campo.className).toMatch(/bg-white/);
    expect(campo.className).toMatch(/border-gray-300/);
    await user.selectOptions(campo, 'NAO');
    await user.type(screen.getByLabelText('Nome do modelo'), 'Banheira R');
    await user.click(gravar());
    const g = onGravar.mock.calls[0][0];
    expect(g.criar[0].propriedades).toMatchObject({ tipoId: 'BANHEIRA', aguaQuente: false });
  });

  it('trocar o tipo de base tira a escolha; não mexer = o modelo não declara (a peça fica no padrão)', async () => {
    const { onGravar, user } = montar(null);
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'BIDE');
    await user.selectOptions(screen.getByLabelText('Pede água quente'), 'NAO');
    await user.selectOptions(screen.getByLabelText('Tipo de base'), 'BANHEIRA');
    expect(screen.getByLabelText('Pede água quente')).toHaveValue('SIM');
    await user.type(screen.getByLabelText('Nome do modelo'), 'Banheira S');
    await user.click(gravar());
    expect('aguaQuente' in onGravar.mock.calls[0][0].criar[0].propriedades).toBe(false);
  });

  it('editar: a escolha do modelo vem marcada', () => {
    montar({ ...VASO, nome: 'Bidê R · 36', propriedades: { familia: 'COMPONENTE', tipoId: 'BIDE', familiaDoComponente: 'LOUCA', larguraMm: 360, profundidadeMm: 560, alturaMm: 400, aguaQuente: false } });
    expect(screen.getByLabelText('Pede água quente')).toHaveValue('NAO');
  });
});
