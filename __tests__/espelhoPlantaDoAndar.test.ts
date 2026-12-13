/**
 * A PLANTA DO ANDAR NO ESPELHO (P2, 12/12/2026 — docs/planos/2026-12-11-planta-inteligente-no-espelho.md).
 *
 * Do lado da Planta: o plano do envio (quais pavimentos, de que torre, com quais unidades LIGADAS) e o desenho de cada
 * pavimento com os polígonos das unidades em fração da imagem. O pavimento-tipo vai com UMA imagem para os andares
 * dele; a unidade sem ligação fica fora, com o motivo. Do lado dos portais: a leitura da coluna e o andar.
 * Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { unidadesDoPredio } from '../utils/blueprintUnidadesDoPredio';
import {
  desenharPavimentoNoEspelho,
  planoDoPredioNoEspelho,
  type LigacaoDaUnidade,
} from '../utils/espelhoPlantaDaPlanta';
import {
  MOTIVO_SEM_PLANTA_DO_PREDIO,
  estilosDoPavimento,
  motivoSemPlantaDoAndar,
  plantaDoAndar,
  plantaDoPredioDaColuna,
} from '../utils/espelhoPlantaDoAndar';
import { montarEspelhoDoEstoque, type ImovelDoEstoque, type TorreDaEstrutura } from '../utils/espelhoDoEstoque';
import { montarEspelhoDoInvestidor, type ObraDoEspelho } from '../utils/espelhoDoInvestidor';

/**
 * Térreo vazio + pavimento tipo "1º" (cota 3000) com 4 apartamentos de 6 × 6 m sobre um hall de 24 × 2 m; `copias`
 * andares copiados do tipo acima dele.
 */
function predio(copias = 0, numeros = ['101', '102', '103', '104']) {
  let m = applyBatch(emptyModel(), [
    { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 },
    { type: 'AddLevel', name: '1º', elevationMm: 3000, defaultHeightMm: 3000 },
  ]).model;
  const tipo = m.levels.find((l) => l.name === '1º')!.id;
  const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: tipo, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 3000 });
  m = applyBatch(m, [
    w(0, 0, 24000, 0, 200), w(24000, 0, 24000, 8000, 200), w(24000, 8000, 0, 8000, 200), w(0, 8000, 0, 0, 200),
    w(0, 6000, 24000, 6000, 150), w(6000, 0, 6000, 6000, 150), w(12000, 0, 12000, 6000, 150), w(18000, 0, 18000, 6000, 150),
  ]).model;
  const sala = (x: number) => m.spaces.find((s) => s.levelId === tipo && s.areaMm2 === 36_000_000 && Math.min(...s.ring.map((p) => p.x)) === x)!.id;
  const hall = m.spaces.find((s) => s.levelId === tipo && s.areaMm2 === 48_000_000)!.id;
  m = applyBatch(m, [
    ...numeros.map((n, i) => ({ type: 'NameSpace', spaceId: sala(i * 6000), name: `Sala ${n}` }) as Command),
    { type: 'NameSpace', spaceId: hall, name: 'Hall' },
  ]).model;
  m = applyBatch(m, numeros.map((n) => ({ type: 'AddUnidade', numero: n, tipologia: 'Tipo A', labelIds: [m.labels.find((l) => l.name === `Sala ${n}`)!.id] }) as Command)).model;
  if (copias > 0) {
    m = applyBatch(
      m,
      Array.from({ length: copias }, (_, i) => ({ type: 'AddLevel', name: `${i + 2}º`, elevationMm: 3000 * (i + 2), defaultHeightMm: 3000, tipoDeId: tipo }) as Command),
    ).model;
  }
  return { m, tipo };
}

/** Liga cada unidade do prédio (pelo número) a uma unidade do Empreendimento: `e-<número>`, no andar do 1º dígito. */
function ligarTodas(m: BlueprintModel, torreDe: (numero: string) => string = () => 'tA', so?: (numero: string) => boolean): Map<string, LigacaoDaUnidade> {
  const ligacoes = new Map<string, LigacaoDaUnidade>();
  for (const u of unidadesDoPredio(m).unidades) {
    if (so && !so(u.numero)) continue;
    ligacoes.set(u.chave, { unitId: `e-${u.numero}`, torreId: torreDe(u.numero), andar: Number(u.numero.slice(0, -2)) });
  }
  return ligacoes;
}

const TORRES = [{ id: 'tA', nome: 'Torre A' }, { id: 'tB', nome: 'Torre B' }];

const caixaDe = (aneis: readonly (readonly [number, number])[][]) => {
  const xs = aneis.flat().map((p) => p[0]);
  const ys = aneis.flat().map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

describe('planoDoPredioNoEspelho — o que vai para cada torre', () => {
  it('um pavimento com as 4 unidades ligadas; o térreo vazio fica fora com o motivo', () => {
    const { m } = predio();
    const plano = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m), torres: TORRES });
    expect(plano.torres.map((t) => t.torreId)).toEqual(['tA']);
    const [pav] = plano.torres[0].pavimentos;
    expect(plano.torres[0].pavimentos).toHaveLength(1);
    expect(pav.nome).toBe('1º');
    expect(pav.andares).toEqual([1]);
    expect(pav.elevacaoMm).toBe(3000);
    expect(pav.alturaMm).toBe(3000);
    expect(pav.unidades.map((u) => u.unitId).sort()).toEqual(['e-101', 'e-102', 'e-103', 'e-104']);
    expect(plano.semLigacao).toEqual([]);
    // O térreo não tem unidade nenhuma: não é "sem ligação", só não tem o que mostrar.
    expect(plano.pavimentosFora).toEqual([]);
  });

  it('o pavimento-tipo vai UMA vez, com os andares das cópias e cada unidade no seu andar', () => {
    const { m, tipo } = predio(3);
    const plano = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m), torres: TORRES });
    const pavs = plano.torres[0].pavimentos;
    expect(pavs).toHaveLength(1);
    expect(pavs[0].levelId).toBe(tipo);
    expect(pavs[0].andares).toEqual([1, 2, 3, 4]);
    expect(pavs[0].pavimentosDoDesenho).toEqual(['1º', '2º', '3º', '4º']);
    expect(pavs[0].unidades).toHaveLength(16);
    expect(pavs[0].unidades.find((u) => u.unitId === 'e-301')).toMatchObject({ andar: 3, numero: '301' });
  });

  it('a unidade sem ligação fica fora, com o motivo; o andar sem nenhuma ligada também', () => {
    const { m } = predio(1);
    // Só o 1º andar ligado (como o Garden hoje): as do 2º ficam fora, e o 2º andar inteiro também.
    const plano = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m, () => 'tA', (n) => n.startsWith('1') && n !== '104'), torres: TORRES });
    expect(plano.semLigacao.map((u) => u.numero).sort()).toEqual(['104', '201', '202', '203', '204']);
    expect(plano.semLigacao[0].motivo).toMatch(/Trazer unidades do Empreendimento/);
    const [pav] = plano.torres[0].pavimentos;
    expect(pav.andares).toEqual([1]);
    expect(pav.unidades.map((u) => u.numero).sort()).toEqual(['101', '102', '103']);
    expect(plano.pavimentosFora).toEqual([{ pavimento: '2º', motivo: expect.stringMatching(/nenhuma unidade ligada/) }]);
  });

  it('a ligação a uma torre que não está na lista não vale (unidade de outro empreendimento)', () => {
    const { m } = predio();
    const plano = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m, () => 'tX'), torres: TORRES });
    expect(plano.torres).toEqual([]);
    expect(plano.semLigacao).toHaveLength(4);
  });

  it('a assinatura muda quando o desenho ou a ligação mudam, e não muda sozinha', () => {
    const { m } = predio(1);
    const lig = ligarTodas(m);
    const a = planoDoPredioNoEspelho(m, { ligacoes: lig, torres: TORRES }).torres[0].assinatura;
    expect(planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m), torres: TORRES }).torres[0].assinatura).toBe(a);
    const hall = m.spaces.find((s) => s.name === 'Hall')!.id;
    const renomeado = applyBatch(m, [{ type: 'NameSpace', spaceId: hall, name: 'Circulação' }]).model;
    expect(planoDoPredioNoEspelho(renomeado, { ligacoes: lig, torres: TORRES }).torres[0].assinatura).not.toBe(a);
    const semUma = ligarTodas(m, () => 'tA', (n) => n !== '201');
    expect(planoDoPredioNoEspelho(m, { ligacoes: semUma, torres: TORRES }).torres[0].assinatura).not.toBe(a);
  });

  it('duas torres no mesmo pavimento: cada uma com o seu recorte', () => {
    const { m } = predio();
    const plano = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m, (n) => (n <= '102' ? 'tA' : 'tB')), torres: TORRES });
    expect(plano.torres.map((t) => t.torreId)).toEqual(['tA', 'tB']);
    const recA = plano.torres[0].pavimentos[0].recorte!;
    const recB = plano.torres[1].pavimentos[0].recorte!;
    expect(recA.maxX).toBeLessThan(recB.minX + 6000);
    expect(recA.minX).toBeLessThan(0 + 1);
    expect(recB.maxX).toBeGreaterThan(24000 - 1);
  });
});

describe('desenharPavimentoNoEspelho — a imagem e os polígonos em fração', () => {
  it('os polígonos das unidades em fração (0–1) da imagem, da esquerda para a direita como no desenho', () => {
    const { m } = predio();
    const plano = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m), torres: TORRES });
    const d = desenharPavimentoNoEspelho(m, plano.torres[0].pavimentos[0])!;
    expect(d).not.toBeNull();
    expect(Object.keys(d.desenhos).sort()).toEqual(['COM_MEDIDAS', 'HUMANIZADA', 'TECNICA']);
    const porId = new Map(d.unidades.map((u) => [u.unit_id, u]));
    for (const u of d.unidades) {
      expect(u.poligonos.length).toBeGreaterThan(0);
      for (const [x, y] of u.poligonos.flat()) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
      }
    }
    const c = (id: string) => caixaDe(porId.get(id)!.poligonos);
    expect(c('e-101').x1).toBeLessThanOrEqual(c('e-102').x0 + 0.001);
    expect(c('e-103').x1).toBeLessThanOrEqual(c('e-104').x0 + 0.001);
    // O hall (com nome, sem unidade) é área comum.
    expect(d.comuns.map((x) => x.nome)).toEqual(['Hall']);
  });

  it('no pavimento-tipo, a unidade de cada andar tem o MESMO polígono da do tipo (a imagem é uma só)', () => {
    const { m } = predio(2);
    const plano = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m), torres: TORRES });
    const d = desenharPavimentoNoEspelho(m, plano.torres[0].pavimentos[0])!;
    const de = (id: string) => d.unidades.find((u) => u.unit_id === id)!;
    expect(de('e-102').andar).toBe(1);
    expect(de('e-302').andar).toBe(3);
    expect(de('e-302').poligonos).toEqual(de('e-102').poligonos);
  });

  it('com recorte, a torre enche a imagem: a unidade da ponta encosta mais na borda do que no desenho inteiro', () => {
    const { m } = predio();
    const inteiro = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m), torres: TORRES });
    const dividido = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m, (n) => (n <= '102' ? 'tA' : 'tB')), torres: TORRES });
    const largura = (plano: typeof inteiro, t: number, id: string) => {
      const d = desenharPavimentoNoEspelho(m, plano.torres[t].pavimentos[0])!;
      const c = caixaDe(d.unidades.find((u) => u.unit_id === id)!.poligonos);
      return { w: c.x1 - c.x0, ids: d.unidades.map((u) => u.unit_id).sort() };
    };
    expect(largura(dividido, 0, 'e-101').ids).toEqual(['e-101', 'e-102']);
    expect(largura(dividido, 1, 'e-104').ids).toEqual(['e-103', 'e-104']);
    expect(largura(dividido, 0, 'e-101').w).toBeGreaterThan(largura(inteiro, 0, 'e-101').w * 1.4);
  });
});

describe('a planta do andar nos portais (leitura da coluna)', () => {
  const coluna = {
    versao: 1,
    pavimentos: [
      {
        andares: [1, 2],
        nome: '1º',
        elevacaoMm: 3000,
        alturaMm: 3000,
        imagens: { humanizada: 'https://x/h.png', tecnica: 'https://x/t.png', cotas: 'https://x/c.png' },
        unidades: [
          { unit_id: 'e-101', andar: 1, poligonos: [[[0.1, 0.1], [0.4, 0.1], [0.4, 0.5]]] },
          { unit_id: 'e-201', andar: 2, poligonos: [[[0.1, 0.1], [0.4, 0.1], [0.4, 0.5]]] },
          { unit_id: 'e-torto', andar: 1, poligonos: [[[0.1, 'x'], [0.4, 0.1]]] },
        ],
        comuns: [{ nome: 'Hall', poligono: [[0, 0.8], [1, 0.8], [1, 1]] }],
      },
      { andares: [5], nome: 'sem imagem', imagens: {}, unidades: [] },
    ],
  };

  it('lê o que veio, sem o que estiver torto; sem pavimento válido = null', () => {
    const p = plantaDoPredioDaColuna(coluna)!;
    expect(p.pavimentos).toHaveLength(1);
    expect(p.pavimentos[0].unidades.map((u) => u.unitId)).toEqual(['e-101', 'e-201']);
    expect(p.pavimentos[0].comuns).toEqual([{ nome: 'Hall', poligono: [[0, 0.8], [1, 0.8], [1, 1]] }]);
    expect(plantaDoPredioDaColuna(null)).toBeNull();
    expect(plantaDoPredioDaColuna({ versao: 2, pavimentos: coluna.pavimentos })).toBeNull();
    expect(plantaDoPredioDaColuna({ versao: 1, pavimentos: [] })).toBeNull();
    expect(plantaDoPredioDaColuna('x')).toBeNull();
  });

  it('traduz o id da unidade para o do desenho; a que não se mostra (sem tradução) sai', () => {
    const p = plantaDoPredioDaColuna(coluna, (id) => (id === 'e-101' ? 'imovel-101' : null))!;
    expect(p.pavimentos[0].unidades.map((u) => u.unitId)).toEqual(['imovel-101']);
  });

  it('o andar: o pavimento que o cobre e só as unidades DAQUELE andar', () => {
    const p = plantaDoPredioDaColuna(coluna)!;
    const a2 = plantaDoAndar(p, 2)!;
    expect(a2.pavimento.nome).toBe('1º');
    expect(a2.unidades.map((u) => u.unitId)).toEqual(['e-201']);
    expect(plantaDoAndar(p, 3)).toBeNull();
    expect(plantaDoAndar(null, 1)).toBeNull();
  });

  it('o motivo quando falta: nunca enviada, ou o andar que não veio', () => {
    const p = plantaDoPredioDaColuna(coluna)!;
    expect(motivoSemPlantaDoAndar(p, 1)).toBeNull();
    expect(motivoSemPlantaDoAndar(null, 1)).toBe(MOTIVO_SEM_PLANTA_DO_PREDIO);
    expect(motivoSemPlantaDoAndar(p, 7)).toMatch(/não tem a planta deste andar/);
  });

  it('os estilos do pavimento: só os que vieram, sempre com a humanizada', () => {
    const p = plantaDoPredioDaColuna(coluna)!;
    expect(estilosDoPavimento(p.pavimentos[0])).toEqual({ HUMANIZADA: 'https://x/h.png', TECNICA: 'https://x/t.png', COM_MEDIDAS: 'https://x/c.png' });
    const so = plantaDoPredioDaColuna({ versao: 1, pavimentos: [{ ...coluna.pavimentos[0], imagens: { humanizada: 'https://x/h.png' } }] })!;
    expect(estilosDoPavimento(so.pavimentos[0])).toEqual({ HUMANIZADA: 'https://x/h.png' });
  });
});

describe('a planta do andar chega à cena (Estoque do corretor e Portal do Investidor)', () => {
  const planta = (ids: string[]) => ({
    versao: 1,
    pavimentos: [{ andares: [1], nome: '1º', imagens: { humanizada: 'https://x/h.png' }, unidades: ids.map((id) => ({ unit_id: id, andar: 1, poligonos: [[[0.1, 0.1], [0.4, 0.1], [0.4, 0.5]]] })) }],
  });
  const linha = (id: string, name: string, floor: number, property_id: string | null) => ({
    id, name, floor, floor_tipo: null, private_area: 80, position_type: null, sun_orientation: null, sort_order: 0, vaga_na_planta: null, property_id,
  });
  const imovel = (id: string): ImovelDoEstoque => ({ id, name: `Apto ${id}`, number: id, type: 'APARTMENT', parent_id: 'predio', status: 'AVAILABLE' as never, block: 'A', floor: 1, private_area: 80 });
  const torre = (espelho_planta: unknown): TorreDaEstrutura => ({
    id: 'tw1', name: 'Torre Sol', commercial_building_id: 'predio', sort_order: 0, pe_direito_padrao_m: 2.9, elevacao_terreo_m: null,
    ordem_das_unidades_na_planta: 'POSICAO', floors_count: 2, units_per_floor: 2, blueprint_quadra_uid: null, distancias_entre_torres: null, floors: [],
    units: [linha('u101', '101', 1, '101'), linha('u102', '102', 1, null)],
    espelho_planta,
  });

  it('no Estoque, a unidade vira o IMÓVEL (o id do desenho); a não liberada ao corretor sai da planta', () => {
    const r = montarEspelhoDoEstoque({ imoveis: [imovel('101')], negocios: [], estrutura: [torre(planta(['u101', 'u102']))] });
    expect(r.fonte).toBe('EMPREENDIMENTO');
    const p = r.cena.torres[0].planta!;
    expect(p.pavimentos[0].unidades.map((u) => u.unitId)).toEqual(['101']);
    expect(r.cena.prismas.some((x) => x.unitId === '101' && x.andar === 1)).toBe(true);
  });

  it('sem a coluna (banco antes da migration), ou torta, a torre fica sem planta — nunca derruba o desenho', () => {
    expect(montarEspelhoDoEstoque({ imoveis: [imovel('101')], negocios: [], estrutura: [torre(undefined)] }).cena.torres[0].planta).toBeNull();
    expect(montarEspelhoDoEstoque({ imoveis: [imovel('101')], negocios: [], estrutura: [torre('x')] }).cena.torres[0].planta).toBeNull();
  });

  it('no Investidor, a unidade fica com o id do Empreendimento; a não vendável sai', () => {
    const obra: ObraDoEspelho = {
      project_id: 'p1',
      project_name: 'Obra',
      vgv_vendido: 0,
      torres: [
        {
          id: 't1', name: 'Torre', sort_order: 0, floors_count: 2, units_per_floor: 2, pe_direito_padrao_m: 3, elevacao_terreo_m: null,
          ordem_das_unidades_na_planta: 'POSICAO', blueprint_quadra_uid: null, distancias_entre_torres: null, floors: [],
          units: [
            { id: 'u101', name: '101', floor: 1, floor_tipo: null, typology: null, private_area: 80, bedrooms: 2, bathrooms: 1, parking_spaces: 1, position_type: null, sun_orientation: null, sort_order: 0, vaga_na_planta: null, is_vendavel: true, price: 1, status: 'available' },
            { id: 'u102', name: 'Zeladoria', floor: 1, floor_tipo: null, typology: null, private_area: 20, bedrooms: 0, bathrooms: 1, parking_spaces: 0, position_type: null, sun_orientation: null, sort_order: 1, vaga_na_planta: null, is_vendavel: false, price: null, status: 'available' },
          ],
          espelho_planta: planta(['u101', 'u102']),
        },
      ],
    };
    const r = montarEspelhoDoInvestidor(obra);
    expect(r.cena.torres[0].planta!.pavimentos[0].unidades.map((u) => u.unitId)).toEqual(['u101']);
  });
});
