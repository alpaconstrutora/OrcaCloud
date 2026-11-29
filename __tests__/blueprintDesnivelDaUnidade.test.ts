/**
 * DESNÍVEL DA UNIDADE NA MASSA (29/11/2026, docs/planos/2026-11-29-massa-desnivel-da-unidade.md): *"Desenhar aquela
 * unidade deslocada na altura, como um desnível"*. A unidade com elevação digitada (`elevacao_m`) diferente da do piso sai
 * subida/descida dessa diferença, com a altura do piso — na estrutura, nas vistas (corte/fachada, prancha, DXF) e no
 * Espelho de Vendas 3D (app e portais).
 */
import { describe, expect, it } from 'vitest';
import { avisosDeDesnivel, estruturaDaTorre, type TorreParaEstrutura } from '../utils/blueprintEstruturaDaTorre';
import { applyCommand, emptyModel, type Command } from '../utils/blueprintKernel';
import { baseDoCorte, projetarCorte } from '../utils/blueprintCorte';
import { comMassa, massaNaVista, unidadesNaVista, type FatiaDoPiso, type PisosDaMassa } from '../utils/blueprintMassaNaVista';
import { montarCenaDoEspelho, type TorreDoEspelho } from '../utils/espelhoDeVendas3d';

const un = (name: string, floor: number, elevacao_m?: number | null) => ({ id: name, name, floor, floor_tipo: null, private_area: 60, elevacao_m });
// Térreo 0,00 e andar 1 em +3,00 (pé-direito padrão de 3 m).
const TORRE: TorreParaEstrutura = {
  id: 't', name: 'Torre', pe_direito_padrao_m: 3,
  units: [un('001', 0), un('101', 1, 3.4), un('102', 1, 3), un('103', 1, null)],
};

describe('estrutura: o desnível de cada unidade', () => {
  it('digitada − elevação do piso; igual ou sem digitada = sem desnível', () => {
    const e = estruturaDaTorre(TORRE, []);
    const andar1 = e.acima.find((p) => p.numero === 1)!;
    expect(andar1.elevacaoMm).toBe(3000);
    expect(andar1.unidades.map((u) => [u.nome, u.desnivelMm])).toEqual([['101', 400], ['102', undefined], ['103', undefined]]);
  });

  it('avisos: diz quanto e se sai do bloco (acima do topo no último piso, abaixo da base no primeiro)', () => {
    const e = estruturaDaTorre({ ...TORRE, units: [un('001', 0, -0.5), un('101', 1, 3.4)] }, []);
    const avisos = avisosDeDesnivel(e.acima);
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toMatch(/^001 \(Térreo\): desenhada 0,50 m abaixo do pavimento.*abaixo da base do bloco\.$/);
    expect(avisos[1]).toMatch(/^101 \(.+\): desenhada 0,40 m acima do pavimento.*passa do topo do bloco\.$/);
    expect(avisosDeDesnivel(estruturaDaTorre({ ...TORRE, units: [un('101', 1)] }, []).acima)).toEqual([]);
  });
});

// Um bloco de 4 pavimentos de 3 m, 10 × 20 m, na origem.
const ret = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
function modeloComBloco() {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddBloco', levelId: m.levels[0].id, nome: 'Torre', pontos: ret(0, 0, 10000, 20000), cotaBaseMm: 0, pavimentos: 4, peDireitoMm: 3000, uso: 'RESIDENCIAL' } as Command).model;
  return { m, id: m.blocos![0].id };
}
const FATIAS: FatiaDoPiso[] = [
  { nome: '101', posicao: 'FRENTE', anel: ret(0, 0, 5000, 20000) },
  { nome: '102', posicao: 'FUNDOS', anel: ret(5000, 0, 10000, 20000), desnivelMm: 500 },
];

describe('vistas: a fatia desnivelada', () => {
  // O plano em y = 10 m atravessa as duas fatias, olhando ao longo de y.
  const corte = { id: 'c', rotulo: 'A', a: { x: -2000, y: 10000 }, b: { x: 12000, y: 10000 }, olharPara: 'ESQUERDA' as const };

  it('no corte, a unidade com desnível sobe dele, com a altura do pavimento', () => {
    const { m, id } = modeloComBloco();
    const base = baseDoCorte(corte as never);
    const blocos = massaNaVista(m, base, corte.a);
    const r = unidadesNaVista(blocos, base, corte.a, (b, k) => (b === id && k === 2 ? FATIAS : null));
    expect(r.map((u) => [u.nome, u.vMin, u.vMax]).sort()).toEqual([['101', 3000, 6000], ['102', 3500, 6500]]);
  });

  it('na fachada, a da frente só cobre a de trás na mesma altura', () => {
    const { m, id } = modeloComBloco();
    // Olhando de y grande para y pequeno: as duas fatias estão lado a lado em x, mas sobrepostas na profundidade —
    // empilhe uma atrás da outra para testar a cobertura.
    const enfileiradas: FatiaDoPiso[] = [
      { nome: 'frente', posicao: null, anel: ret(0, 10000, 10000, 20000) },
      { nome: 'atras', posicao: null, anel: ret(0, 0, 10000, 10000) },
    ];
    const lado = { id: 'f', rotulo: 'F', a: { x: -2000, y: 30000 }, b: { x: 12000, y: 30000 }, olharPara: 'DIREITA' as const };
    const base = baseDoCorte(lado as never);
    const blocos = massaNaVista(m, base, null);
    const nomes = (fatias: FatiaDoPiso[]) => unidadesNaVista(blocos, base, null, (b, k) => (b === id && k === 2 ? fatias : null)).map((u) => u.nome).sort();
    expect(nomes(enfileiradas)).toHaveLength(1);
    // Com a de trás desnivelada, as duas aparecem.
    expect(nomes([enfileiradas[0], { ...enfileiradas[1], desnivelMm: 800 }])).toEqual(['atras', 'frente']);
  });

  it('a caixa da vista cresce quando a unidade passa do topo do bloco', () => {
    const { m, id } = modeloComBloco();
    const semDesnivel: PisosDaMassa = new Map([[id, [0, 1, 2, 3].map((i) => ({ nome: `P${i}`, elevacaoMm: i * 3000, unidades: i === 3 ? FATIAS.map(({ desnivelMm: _d, ...f }) => f) : [] }))]]);
    const comDesnivel: PisosDaMassa = new Map([[id, [0, 1, 2, 3].map((i) => ({ nome: `P${i}`, elevacaoMm: i * 3000, unidades: i === 3 ? FATIAS : [] }))]]);
    const antes = comMassa(m, projetarCorte(m, { corte: corte as never }), corte.a, undefined, semDesnivel);
    const depois = comMassa(m, projetarCorte(m, { corte: corte as never }), corte.a, undefined, comDesnivel);
    expect(antes.bbox.vMax).toBe(12000);
    expect(depois.bbox.vMax).toBe(12500);
  });
});

describe('Espelho de Vendas 3D: o prisma da unidade desnivelada', () => {
  const unidade = (name: string, floor: number, elevacao_m?: number | null) =>
    ({ id: `A-${name}`, name, floor, floor_tipo: null, private_area: 80, status: 'DISPONIVEL' as const, elevacao_m });
  it('sobe a diferença; as outras do andar ficam no piso', () => {
    const torre: TorreDoEspelho = { id: 'A', name: 'Torre A', sort_order: 0, units: [unidade('001', 0), unidade('101', 1, 3.5), unidade('102', 1)] };
    const cena = montarCenaDoEspelho({ torres: [torre] });
    expect(cena.prismas.find((p) => p.unitId === 'A-101')).toMatchObject({ baseMm: 3500, topoMm: 6500 });
    expect(cena.prismas.find((p) => p.unitId === 'A-102')).toMatchObject({ baseMm: 3000, topoMm: 6000 });
  });
});
