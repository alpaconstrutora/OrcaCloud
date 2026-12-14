// @vitest-environment jsdom
/**
 * PAREAR CAMADA × MODELO NA IMPORTAÇÃO (Modelos de componentes, 09/12/2026). Pedido: "… estar disponíveis na
 * importação e podermos parear camadas e modelos". Decisão do usuário: um seletor "Modelo" por camada (Janela, Porta,
 * Guarda-corpo, Muro), com palpite pelo nome e sem memória entre importações. A largura da esquadria continua a do
 * VÃO medido; o modelo dá nome, item, altura e peitoril, e o resumo aponta quando o modelo difere do vão (> 5 cm).
 * DXF sintético (o repositório é público).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PainelImportarDxf from '../../components/blueprint/PainelImportarDxf';
import { applyCommand, emptyModel } from '../../utils/blueprintKernel';
import { modeloDeParedeDaImportacao, type ModeloDaImportacao } from '../../utils/dxfModeloDaCamada';
import type { CamadaParede } from '../../utils/blueprintKernel';

vi.mock('../../services/blueprintDwgService', () => ({ converterDwgParaDxf: vi.fn() }));

const VIDRO = { fatorSolar: 0.87, uWm2K: 5.7, protecao: 'SEM' as const, fatorSombreamento: null };
const esq = (kind: 'door' | 'window', widthMm: number, heightMm: number, sillMm: number, itemCode: string) => ({ kind, widthMm, heightMm, sillMm, embutida: false, itemCode, descricao: `Descrição ${itemCode}`, vidro: kind === 'window' ? VIDRO : null, configuracao: null });
const MODELOS: ModeloDaImportacao[] = [
  { id: 'p80', nome: 'Porta 80 × 210', categoria: 'PORTA', larguraMm: 800, esquadria: esq('door', 800, 2100, 0, 'ESQ-80') },
  { id: 'p90', nome: 'Porta 90 × 215', categoria: 'PORTA', larguraMm: 900, esquadria: esq('door', 900, 2150, 0, 'ESQ-90') },
  { id: 'j1', nome: 'J1', categoria: 'JANELA', larguraMm: 1200, esquadria: esq('window', 1200, 1000, 1100, 'ESQ-J1') },
  { id: 'gc', nome: 'Guarda-corpo de vidro 1,10 m', categoria: 'GUARDA_CORPO', propriedades: { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: 'GC-V', descricao: 'Vidro temperado' } },
  { id: 'mu', nome: 'Muro de alvenaria 2,00 m', categoria: 'MURO', propriedades: { familia: 'MURO', tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150 } },
];

/** Parede com um vão de 90 (porta pelo arco na camada "Porta 80") e um de 120 (janela pelos traços de JANELAS). */
function dxf(): string {
  const L = (x1: number, y1: number, x2: number, y2: number, camada = 'PAREDE'): string[] => ['0', 'LINE', '8', camada, '10', String(x1), '20', String(y1), '11', String(x2), '21', String(y2)];
  return [
    '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    ...L(0, 0, 2000, 0), ...L(0, 150, 2000, 150), ...L(2900, 0, 4000, 0), ...L(2900, 150, 4000, 150), ...L(5200, 0, 6000, 0), ...L(5200, 150, 6000, 150),
    ...L(2000, 0, 2000, 150), ...L(2900, 0, 2900, 150), ...L(4000, 0, 4000, 150), ...L(5200, 0, 5200, 150),
    '0', 'ARC', '8', 'Porta 80', '10', '2000', '20', '0', '40', '900', '50', '0', '51', '90',
    ...L(4000, 50, 5200, 50, 'JANELAS'), ...L(4000, 100, 5200, 100, 'JANELAS'),
    // Longe das paredes: o guarda-corpo em par (40 mm) e o muro numa linha só.
    ...L(0, -3000, 3000, -3000, 'GUARDA-CORPO VIDRO'), ...L(0, -2960, 3000, -2960, 'GUARDA-CORPO VIDRO'),
    ...L(0, -6000, 6000, -6000, 'MURO'),
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');
}

async function abrir(modelos?: ModeloDaImportacao[]) {
  const onImportar = vi.fn();
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const { container } = render(<PainelImportarDxf model={nivel.model} levelIdAtivo={nivel.model.levels[0].id} onImportar={onImportar} {...(modelos ? { modelos } : {})} />);
  const input = container.querySelector('#importar-dxf-arquivo') as HTMLInputElement;
  const texto = dxf();
  const arquivo = new File([texto], 'planta.dxf', { type: 'application/dxf' });
  Object.defineProperty(arquivo, 'text', { value: async () => texto });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByText('planta.dxf')).toBeTruthy());
  return { onImportar };
}
const seletor = (camada: string) => screen.queryByRole('combobox', { name: `Modelo da camada ${camada}` }) as HTMLSelectElement | null;
function importar(onImportar: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
  fireEvent.click(screen.getByRole('button', { name: /^Importar/ }));
  return onImportar.mock.calls[0][0] as Array<Record<string, unknown>>;
}

describe('importar DXF · modelo por camada', () => {
  beforeEach(() => localStorage.clear());

  it('sem a lista de modelos, não há seletor — a importação de sempre', async () => {
    await abrir();
    expect(seletor('Porta 80')).toBeNull();
  });

  it('o seletor vem com o palpite pelo nome, e só com os modelos da categoria', async () => {
    await abrir(MODELOS);
    expect(seletor('Porta 80')!.value).toBe('p80');
    expect([...seletor('Porta 80')!.options].map((o) => o.textContent)).toEqual(['—', 'Porta 80 × 210', 'Porta 90 × 215']);
    // "JANELAS" não lembra "J1": sem palpite. "MURO" está contido em "Muro de alvenaria 2,00 m".
    expect(seletor('JANELAS')!.value).toBe('');
    expect(seletor('MURO')!.value).toBe('mu');
    // Camada de parede (13/12/2026): o seletor existe, só com modelos de parede; "PAREDE" é genérica — sem palpite.
    expect(seletor('PAREDE')!.value).toBe('');
  });

  it('a porta sai com o modelo (nome, item, altura) e a LARGURA do vão; o resumo aponta o modelo de 80 num vão de 90', async () => {
    const { onImportar } = await abrir(MODELOS);
    expect(screen.getByTestId('resumo-modelo-divergente').textContent).toBe(
      "1 esquadria com o modelo de largura diferente do vão (mais de 5 cm) — ficou o vão: 'Porta 80 × 210': vão de 90 cm",
    );
    const porta = importar(onImportar).find((c) => c.kind === 'door')!;
    expect(porta).toMatchObject({ widthMm: 900, heightMm: 2100, sillMm: 0, esquadria: { nome: 'Porta 80 × 210', itemCode: 'ESQ-80', descricao: 'Descrição ESQ-80' } });
  });

  it('trocar o modelo vale na hora; "—" volta a importar sem modelo', async () => {
    const { onImportar } = await abrir(MODELOS);
    fireEvent.change(seletor('Porta 80')!, { target: { value: 'p90' } });
    expect(screen.queryByTestId('resumo-modelo-divergente')).toBeNull();
    fireEvent.change(seletor('JANELAS')!, { target: { value: 'j1' } });
    const comandos = importar(onImportar);
    expect(comandos.find((c) => c.kind === 'door')).toMatchObject({ widthMm: 900, heightMm: 2150, esquadria: { nome: 'Porta 90 × 215' } });
    expect(comandos.find((c) => c.kind === 'window')).toMatchObject({ widthMm: 1200, heightMm: 1000, sillMm: 1100, esquadria: { nome: 'J1', itemCode: 'ESQ-J1' }, vidro: VIDRO });
  });

  it('"—" na camada: a porta entra sem modelo', async () => {
    const { onImportar } = await abrir(MODELOS);
    fireEvent.change(seletor('Porta 80')!, { target: { value: '' } });
    const porta = importar(onImportar).find((c) => c.kind === 'door')!;
    expect(porta.esquadria).toBeUndefined();
    expect(porta.heightMm).toBe(2100);
  });

  it('guarda-corpo e muro recebem as propriedades e o nome do modelo', async () => {
    const { onImportar } = await abrir(MODELOS);
    fireEvent.change(seletor('GUARDA-CORPO VIDRO')!, { target: { value: 'gc' } });
    const comandos = importar(onImportar);
    expect(comandos.find((c) => c.type === 'AddGuardaCorpo')).toMatchObject({ tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, itemCode: 'GC-V', modelo: 'Guarda-corpo de vidro 1,10 m' });
    expect(comandos.find((c) => c.type === 'AddMuro')).toMatchObject({ tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150, modelo: 'Muro de alvenaria 2,00 m' });
  });

  // ─── MODELOS DE PAREDE (13/12/2026) ────────────────────────────────────────
  const cam = (itemCode: string, espessuraMm: number, funcao: CamadaParede['funcao']): CamadaParede => ({ itemCode, espessuraMm, descricao: itemCode, funcao });
  const ALV_15 = modeloDeParedeDaImportacao('a15', 'Alvenaria 15', { familia: 'PAREDE', funcaoDaParede: 'INTERNA', camadas: [cam('TST-REB', 15, 'REVESTIMENTO'), cam('TST-BLOCO', 120, 'VEDACAO'), cam('TST-REB', 15, 'REVESTIMENTO')] });
  const DW_95 = modeloDeParedeDaImportacao('dw95', 'Drywall 95', { familia: 'PAREDE', funcaoDaParede: 'INTERNA', camadas: [cam('TST-PLACA', 13, 'ACABAMENTO'), cam('TST-MONT', 70, 'VEDACAO'), cam('TST-PLACA', 12, 'ACABAMENTO')] });

  it('camada de parede: o modelo escolhido dá as camadas e o nome; a medida igual não aponta nada', async () => {
    const { onImportar } = await abrir([...MODELOS, ALV_15, DW_95]);
    expect([...seletor('PAREDE')!.options].map((o) => o.textContent)).toEqual(['—', 'Alvenaria 15', 'Drywall 95']);
    fireEvent.change(seletor('PAREDE')!, { target: { value: 'a15' } });
    expect(screen.queryByTestId('resumo-parede-divergente')).toBeNull();
    const paredes = importar(onImportar).filter((c) => c.type === 'AddWall');
    expect(paredes.length).toBeGreaterThan(0);
    for (const w of paredes) expect(w).toMatchObject({ camadas: ALV_15.propriedades.camadas, modelo: 'Alvenaria 15' });
  });

  it('modelo de largura diferente da medida (> 5 mm): entra o modelo, e o resumo aponta', async () => {
    const { onImportar } = await abrir([...MODELOS, ALV_15, DW_95]);
    fireEvent.change(seletor('PAREDE')!, { target: { value: 'dw95' } });
    expect(screen.getByTestId('resumo-parede-divergente').textContent).toMatch(/^1 parede com o modelo de largura diferente da medida \(mais de 5 mm\) — ficou o modelo: 'Drywall 95': medida de 150 mm$/);
    const w = importar(onImportar).find((c) => c.type === 'AddWall')!;
    expect(w.modelo).toBe('Drywall 95');
  });

  it('sem escolher: a parede entra como sempre (sem camadas, sem modelo)', async () => {
    const { onImportar } = await abrir([...MODELOS, ALV_15]);
    const w = importar(onImportar).find((c) => c.type === 'AddWall')!;
    expect(w.camadas).toBeUndefined();
    expect(w.modelo).toBeUndefined();
  });

  it('padrão ÒPURA: OPURA-PAREDE-<mm> pega o modelo da mesma soma, e o seletor fica no aviso do padrão', async () => {
    const onImportar = vi.fn();
    const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const { container } = render(<PainelImportarDxf model={nivel.model} levelIdAtivo={nivel.model.levels[0].id} onImportar={onImportar} modelos={[...MODELOS, ALV_15, DW_95]} />);
    const L = (x1: number, y1: number, x2: number, y2: number, camada: string) => ['0', 'LINE', '8', camada, '10', String(x1), '20', String(y1), '11', String(x2), '21', String(y2)];
    const texto = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...L(0, 0, 4000, 0, 'OPURA-PAREDE-150'), ...L(0, 3000, 4000, 3000, 'OPURA-PAREDE-95'), '0', 'ENDSEC', '0', 'EOF'].join('\n');
    const arquivo = new File([texto], 'opura.dxf', { type: 'application/dxf' });
    Object.defineProperty(arquivo, 'text', { value: async () => texto });
    fireEvent.change(container.querySelector('#importar-dxf-arquivo') as HTMLInputElement, { target: { files: [arquivo] } });
    await waitFor(() => expect(screen.getByText('opura.dxf')).toBeTruthy());
    expect(seletor('OPURA-PAREDE-150')!.value).toBe('a15');
    expect(seletor('OPURA-PAREDE-95')!.value).toBe('dw95');
    fireEvent.change(seletor('OPURA-PAREDE-95')!, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^Importar/ }));
    const paredes = (onImportar.mock.calls[0][0] as Array<Record<string, unknown>>).filter((c) => c.type === 'AddWall');
    expect(paredes.map((w) => w.modelo ?? null).sort()).toEqual(['Alvenaria 15', null]);
  });
});
