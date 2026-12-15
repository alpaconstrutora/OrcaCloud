// @vitest-environment jsdom
/**
 * MODELO DO MÓVEL NA IMPORTAÇÃO DXF/DWG (12/12/2026). Pedido: "Escolher o modelo do móvel ao importar DWG/DXF. Na
 * importação, o móvel vem como bloco, e o bloco não recebe modelo do cadastro." — "implementar 1, 2 e 3".
 * Plano: docs/planos/2026-12-12-modelo-do-movel-na-importacao-dxf.md.
 *
 * Uma lista dos BLOCOS do desenho (nome, quantidade) com o seletor "Modelo" (os modelos de móvel e louça, palpite pelo
 * nome). Cada INSERT de bloco pareado vira peça com o modelo, no centro da caixa do bloco e com o giro do INSERT; os
 * traços do bloco saem do reconhecimento. "—" mantém hoje. DXF sintético (o repositório é público).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PainelImportarDxf from '../../components/blueprint/PainelImportarDxf';
import { ConfirmProvider } from '../../components/ui/confirm';
import { naGaveta, parear } from '../apoio/gavetaDoPareador';
import { applyCommand, emptyModel } from '../../utils/blueprintKernel';
import type { ModeloDaImportacao } from '../../utils/dxfModeloDaCamada';
import type { DesenhoDaPrancha } from '../../services/blueprintUnderlayService';

vi.mock('../../services/blueprintDwgService', () => ({ converterDwgParaDxf: vi.fn() }));

type Par = [string, string];
const L = (x1: number, y1: number, x2: number, y2: number, camada = '0'): Par[] => [['0', 'LINE'], ['8', camada], ['10', String(x1)], ['20', String(y1)], ['11', String(x2)], ['21', String(y2)]];
const ret = (x0: number, y0: number, x1: number, y1: number): Par[] => [...L(x0, y0, x1, y0), ...L(x1, y0, x1, y1), ...L(x1, y1, x0, y1), ...L(x0, y1, x0, y0)];
const bloco = (nome: string, corpo: Par[]): Par[] => [['0', 'BLOCK'], ['8', '0'], ['2', nome], ['10', '0'], ['20', '0'], ...corpo, ['0', 'ENDBLK']];
const insert = (nome: string, x: number, y: number, camada = 'MOBILIARIO', rot = 0): Par[] => [['0', 'INSERT'], ['8', camada], ['2', nome], ['10', String(x)], ['20', String(y)], ['50', String(rot)]];

/**
 * Uma parede (faces a 150 mm) na camada PAREDE; dois vasos (um girado 90°), uma cama desenhada deitada, uma árvore, e
 * um armário de 1800 × 200 inserido NA CAMADA DE PAREDE — o par de linhas dele vira "parede" se o bloco não for pareado.
 */
function dxf(soMoveis = false): string {
  const blocos: Par[] = [
    ...bloco('VASO SANITARIO', [...ret(0, 0, 380, 600), ['0', 'CIRCLE'], ['8', '0'], ['10', '190'], ['20', '350'], ['40', '150']]),
    ...bloco('CAMA CASAL', ret(0, 0, 1900, 1400)),
    ...bloco('ARVORE', [['0', 'CIRCLE'], ['8', '0'], ['10', '0'], ['20', '0'], ['40', '500']]),
    ...bloco('ARMARIO 1', ret(0, 0, 1800, 200)),
  ];
  const entidades: Par[] = [
    ...(soMoveis ? [] : [...L(0, 0, 4000, 0, 'PAREDE'), ...L(0, 150, 4000, 150, 'PAREDE'), ...L(0, 0, 0, 150, 'PAREDE'), ...L(4000, 0, 4000, 150, 'PAREDE')]),
    ...insert('VASO SANITARIO', 1000, 1000),
    ...insert('VASO SANITARIO', 2000, 1000, 'MOBILIARIO', 90),
    ...insert('CAMA CASAL', 0, 3000),
    ...insert('ARVORE', 6000, 6000, 'PAISAGISMO'),
    ...(soMoveis ? [] : insert('ARMARIO 1', 0, -2000, 'PAREDE')),
  ];
  return [
    ['0', 'SECTION'], ['2', 'HEADER'], ['9', '$INSUNITS'], ['70', '4'], ['0', 'ENDSEC'],
    ['0', 'SECTION'], ['2', 'BLOCKS'], ...blocos, ['0', 'ENDSEC'],
    ['0', 'SECTION'], ['2', 'ENTITIES'], ...entidades, ['0', 'ENDSEC'], ['0', 'EOF'],
  ].flat().join('\n');
}

const movel = (id: string, nome: string, tipoId: string, l: number, p: number, h: number, extra: Record<string, unknown> = {}): ModeloDaImportacao =>
  ({ id, nome, categoria: 'COMPONENTE', propriedades: { familia: 'COMPONENTE', tipoId, familiaDoComponente: 'MOBILIARIO', larguraMm: l, profundidadeMm: p, alturaMm: h, ...extra } }) as ModeloDaImportacao;
const MODELOS: ModeloDaImportacao[] = [
  movel('armario', 'Armário 180', 'ARMARIO', 1800, 600, 2200),
  movel('cama-queen', 'Cama queen', 'CAMA_CASAL', 1400, 1900, 500),
  movel('vaso-ravena', 'Vaso Ravena', 'VASO', 400, 650, 400, { itemCode: 'LOU-01', descricao: 'Bacia', materiais: { CORPO: 'LOU-BR' } }),
  { id: 'p80', nome: 'Porta 80', categoria: 'PORTA', larguraMm: 800, esquadria: { kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null } },
];

function nivel() {
  return applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
}

async function abrir(opcoes: { modelos?: ModeloDaImportacao[]; soMoveis?: boolean } = {}) {
  const onImportar = vi.fn();
  const model = nivel();
  const { container } = render(
    <ConfirmProvider>
      <PainelImportarDxf model={model} levelIdAtivo={model.levels[0].id} onImportar={onImportar} {...(opcoes.modelos ? { modelos: opcoes.modelos } : {})} />
    </ConfirmProvider>,
  );
  const input = container.querySelector('#importar-dxf-arquivo') as HTMLInputElement;
  const texto = dxf(opcoes.soMoveis);
  const arquivo = new File([texto], 'planta.dxf', { type: 'application/dxf' });
  Object.defineProperty(arquivo, 'text', { value: async () => texto });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByText('planta.dxf')).toBeTruthy());
  fireEvent.change(screen.getByRole('combobox', { name: 'Onde ancorar o desenho importado' }), { target: { value: 'ARQUIVO' } });
  return { onImportar };
}
/** O grupo "Móveis e louças" da gaveta (pareador, 15/12/2026): os nomes dos modelos, ou o texto de vazio. */
function moveisNaGaveta(): string[] {
  fireEvent.click(screen.getByRole('button', { name: /Parear camadas e blocos/ }));
  const grupo = screen.getByRole('group', { name: 'Móveis e louças' });
  const itens = within(grupo).queryAllByRole('button').map((b) => b.querySelector('span span')?.textContent ?? '');
  const texto = itens.length > 0 ? itens : [grupo.textContent ?? ''];
  fireEvent.click(screen.getByRole('button', { name: 'Fechar painel' }));
  return texto;
}
function importar(onImportar: ReturnType<typeof vi.fn>) {
  const esquadro = screen.queryByRole('radio', { name: 'Manter como no arquivo' });
  if (esquadro) fireEvent.click(esquadro);
  fireEvent.click(screen.getByRole('button', { name: /^Importar/ }));
  return onImportar.mock.calls[0][0] as Array<Record<string, unknown>>;
}
const pecas = (comandos: Array<Record<string, unknown>>) => comandos.filter((c) => c.type === 'AddComponente');

describe('importar DXF · modelo do móvel por bloco', () => {
  beforeEach(() => localStorage.clear());

  it('sem a lista de modelos, o bloco fica no automático (o desenho) — a importação de sempre', async () => {
    const { onImportar } = await abrir();
    expect(naGaveta('VASO SANITARIO')).toMatch(/Automático: desenho do bloco$/);
    expect(pecas(importar(onImportar))).toEqual([]);
  });

  it('a gaveta: nome e quantidade de cada bloco; o palpite pelo nome; só modelos de móvel e louça', async () => {
    await abrir({ modelos: MODELOS });
    expect(naGaveta('VASO SANITARIO')).toMatch(/bloco · 2 no desenho \| Automático: Vaso Ravena$/);
    expect(naGaveta('CAMA CASAL')).toMatch(/Automático: Cama queen$/);
    expect(naGaveta('ARMARIO 1')).toMatch(/Automático: Armário 180$/);
    expect(naGaveta('ARVORE')).toMatch(/Automático: desenho do bloco$/);
    expect(moveisNaGaveta()).toEqual(['Armário 180', 'Cama queen', 'Vaso Ravena']);
  });

  it('cada INSERT pareado vira peça com o modelo, no centro do bloco e com o giro; o resumo conta', async () => {
    const { onImportar } = await abrir({ modelos: MODELOS });
    expect(screen.getByTestId('resumo-outros-elementos').textContent).toContain('4 peça(s) de móvel e louça por modelo');
    const p = pecas(importar(onImportar));
    expect(p.map((c) => [c.modelo, c.at, c.rotacaoGraus])).toEqual([
      ['Vaso Ravena', { x: 1190, y: 1300 }, 0],
      ['Vaso Ravena', { x: 1700, y: 1190 }, 90],
      ['Cama queen', { x: 950, y: 3700 }, 90],
      ['Armário 180', { x: 900, y: -1900 }, 0],
    ]);
    expect(p[0]).toMatchObject({ tipoId: 'VASO', larguraMm: 400, profundidadeMm: 650, itemCode: 'LOU-01', materiais: { CORPO: 'LOU-BR' } });
  });

  it('a medida é a do modelo; a caixa do bloco diferente (> 10 cm) é apontada', async () => {
    await abrir({ modelos: MODELOS });
    expect(screen.getByTestId('resumo-medida-do-bloco').textContent).toBe(
      "1 peça com a medida do modelo diferente da do bloco (mais de 10 cm) — ficou a do modelo: 'Armário 180': bloco de 180 × 20 cm",
    );
  });

  it('a peça substitui o desenho: o armário na camada de parede deixa de virar parede', async () => {
    const com = await abrir({ modelos: MODELOS });
    expect(importar(com.onImportar).filter((c) => c.type === 'AddWall')).toHaveLength(1);
  });

  it('"Só fundo" no bloco (pareador, 15/12/2026): não vira peça e o traço sai do reconhecimento (o armário não vira parede)', async () => {
    const { onImportar } = await abrir({ modelos: MODELOS });
    parear('bloco', 'ARMARIO 1', /^Só fundo/);
    parear('bloco', 'VASO SANITARIO', /^Só fundo/);
    const comandos = importar(onImportar);
    expect(comandos.filter((c) => c.type === 'AddWall')).toHaveLength(1);
    expect(pecas(comandos).map((c) => c.modelo)).toEqual(['Cama queen']);
  });

  it('trocar o modelo vale na hora', async () => {
    const { onImportar } = await abrir({ modelos: MODELOS });
    parear('bloco', 'ARVORE', /^Armário 180/);
    expect(pecas(importar(onImportar)).filter((c) => c.modelo === 'Armário 180')).toHaveLength(2);
  });

  it('só móveis, sem parede: o Importar já vale', async () => {
    const { onImportar } = await abrir({ modelos: MODELOS, soMoveis: true });
    const botao = screen.getByRole('button', { name: /^Importar/ }) as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    expect(pecas(importar(onImportar))).toHaveLength(3);
  });

  it('sem modelo de móvel no cadastro: a gaveta diz por quê, sem modelo para escolher', async () => {
    await abrir({ modelos: MODELOS.filter((m) => m.categoria !== 'COMPONENTE') });
    expect(moveisNaGaveta()[0]).toContain('Nenhum modelo de móvel ou louça no cadastro');
  });
});

describe('importar DXF · móvel pelo desenho guardado da prancha (P2.38)', () => {
  beforeEach(() => localStorage.clear());
  const guardado = (): DesenhoDaPrancha => ({ v: 1, nomeArquivo: 'planta.dxf', mmPorUnidade: 1, camada: 'PAREDE', camadas: ['PAREDE'], modo: 'FACES', espessuraMm: 150, dx: 100, dy: 0, texto: dxf() });

  it('gerar de novo passa pelo mesmo caminho: palpite, peças no lugar da prancha; a peça que já está lá não entra outra vez', async () => {
    const onImportar = vi.fn();
    const base = nivel();
    const levelId = base.levels[0].id;
    // O primeiro vaso já entrou numa importação anterior (no lugar da prancha: + dx).
    const model = applyCommand(base, { type: 'AddComponente', levelId, tipoId: 'VASO', at: { x: 1290, y: 1300 }, modelo: 'Vaso Ravena' }).model;
    render(
      <ConfirmProvider>
        <PainelImportarDxf model={model} levelIdAtivo={levelId} onImportar={onImportar} onDesenhoGuardado={async () => guardado()} modelos={MODELOS} />
      </ConfirmProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Gerar de novo com este desenho/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Parear camadas e blocos/ })).toBeTruthy());
    expect(naGaveta('VASO SANITARIO')).toMatch(/Automático: Vaso Ravena$/);
    expect(screen.getByTestId('resumo-outros-elementos').textContent).toContain('3 peça(s) de móvel e louça por modelo (1 já no desenho)');
    const p = pecas(importar(onImportar));
    expect(p.map((c) => [c.modelo, c.at])).toEqual([
      ['Vaso Ravena', { x: 1800, y: 1190 }],
      ['Cama queen', { x: 1050, y: 3700 }],
      ['Armário 180', { x: 1000, y: -1900 }],
    ]);
  });
});
