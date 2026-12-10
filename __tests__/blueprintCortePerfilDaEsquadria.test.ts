/**
 * Frente 3a, aparência (10/12/2026): o CORTE que atravessa uma esquadria desenha o PERFIL CORTADO — as partes que o
 * plano atravessa, na espessura da parede × altura. A geometria é `retangulosDasPartes`, a mesma do 3D: o teste amarra
 * a posição do vidro no corte à da peça do 3D. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command, type ConfiguracaoDaEsquadria } from '../utils/blueprintKernel';
import { MEDIDAS_DO_CAIXILHO, pecas3dDasFolhas, perfilDaEsquadriaNoCorte } from '../utils/blueprintFolhas';
import { projetarCorte } from '../utils/blueprintCorte';
import { NEUTRO_DE_CORTE } from '../utils/blueprintAparenciaDaParte';
import { DesenhistaDeProva, PAPEIS, desenharElevacao, enquadrarElevacao } from '../utils/blueprintExport';
import { gerarDxf } from '../utils/blueprintDxf';
import { indicePorCodigo, type Material } from '../utils/blueprintMateriais';

const H = 2800;
const T = 150;
const CORRER_2: ConfiguracaoDaEsquadria = { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] };

/** Parede em x = 6000 de y = 0 a 4000 (eixo +y), num pavimento a `elevacaoMm`; o corte é horizontal em y = 2000. */
function cenario(abertura: Partial<Extract<Command, { type: 'AddOpening' }>>, elevacaoMm = 0): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'P', elevationMm: elevacaoMm, defaultHeightMm: H }).model;
  const lv = n.levels[0].id;
  const w = applyCommand(n, { type: 'AddWall', levelId: lv, a: point(6000, 0), b: point(6000, 4000), thicknessMm: T, heightMm: H }).model;
  const comAbertura = applyCommand(w, {
    type: 'AddOpening',
    wallId: w.walls[0].id,
    kind: 'window',
    offsetMm: 1500,
    widthMm: 2000,
    heightMm: 1200,
    sillMm: 1000,
    configuracao: CORRER_2,
    ...abertura,
  } as Command).model;
  return applyBatch(comAbertura, [{ type: 'AddCorte', a: point(-1000, 2000), b: point(7000, 2000) }]).model;
}

const vaoDoCorte = (m: BlueprintModel) => {
  const proj = projetarCorte(m, { corte: m.sections[0] });
  const parede = proj.cortados.find((c) => c.familia === 'PAREDE')!;
  return { proj, parede, vao: parede.vaos[0] };
};

describe('perfilDaEsquadriaNoCorte', () => {
  it('no meio da folha 1 de uma janela de correr: marco de verga e de peitoril + o vidro no trilho, onde o 3D o põe', () => {
    const m = cenario({});
    const { parede, vao } = vaoDoCorte(m);
    const perfil = vao.perfil!;
    expect(perfil.filter((p) => p.parte === 'CAIXILHO')).toHaveLength(2);
    const vidros = perfil.filter((p) => p.parte === 'VIDRO');
    expect(vidros).toHaveLength(1);
    const [vidro] = vidros;
    expect(vidro.uMax - vidro.uMin).toBeCloseTo(MEDIDAS_DO_CAIXILHO.vidroMm, 6);
    // O mesmo vidro no 3D: a peça VIDRO da folha 1 (y entre 1500 e 2500); a base do corte tem u = (1, 0).
    const w = m.walls[0];
    const o = m.openings[0];
    const peca = pecas3dDasFolhas(o, w).find((p) => p.material === 'VIDRO' && p.centro.y < 2500)!;
    expect((vidro.uMin + vidro.uMax) / 2).toBeCloseTo(peca.centro.x, 6);
    // Dentro da parede cortada.
    const us = parede.pontos.map((q) => q.u);
    expect(vidro.uMin).toBeGreaterThanOrEqual(Math.min(...us) - 1e-6);
    expect(vidro.uMax).toBeLessThanOrEqual(Math.max(...us) + 1e-6);
    // Peitoril do quadro e verga na altura do vão.
    expect(Math.min(...perfil.map((p) => p.vMin))).toBeCloseTo(1000, 6);
    expect(Math.max(...perfil.map((p) => p.vMax))).toBeCloseTo(2200, 6);
  });

  it('o plano no MONTANTE entre as folhas: aparece o montante, nenhum vidro', () => {
    // offset 1000 → o vão vai de y 1000 a 3000 e o corte (y 2000) cai no meio, onde fica o montante.
    const { vao } = vaoDoCorte(cenario({ offsetMm: 1000 }));
    const perfil = vao.perfil!;
    expect(perfil.some((p) => p.parte === 'VIDRO')).toBe(false);
    const montante = perfil.filter((p) => p.parte === 'CAIXILHO').find((p) => p.vMax - p.vMin > 1000);
    expect(montante).toBeDefined();
  });

  it('porta de abrir cega: a folha', () => {
    const { vao } = vaoDoCorte(cenario({ kind: 'door', sillMm: 0, heightMm: 2100, widthMm: 900, offsetMm: 1600, configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] } }));
    expect(vao.perfil!.some((p) => p.parte === 'FOLHA')).toBe(true);
  });

  it('abertura sem configuração: sem perfil (o vão branco de sempre)', () => {
    const { vao } = vaoDoCorte(cenario({ configuracao: undefined }));
    expect(vao.perfil ?? []).toEqual([]);
  });

  it('pavimento elevado: o perfil soma a cota do nível', () => {
    const { vao } = vaoDoCorte(cenario({}, 3000));
    expect(Math.min(...vao.perfil!.map((p) => p.vMin))).toBeCloseTo(3000 + 1000, 6);
  });

  it('o vão do corte leva o id da abertura e os códigos de material da peça', () => {
    const m = cenario({ esquadria: { nome: 'J1', itemCode: '', descricao: '', materiais: { VIDRO: 'V-1' } } });
    const { vao } = vaoDoCorte(m);
    expect(vao.openingId).toBe(m.openings[0].id);
    expect(vao.materiais).toEqual({ VIDRO: 'V-1' });
  });

  it('chamada direta fora do vão: nada', () => {
    const m = cenario({});
    expect(perfilDaEsquadriaNoCorte(m.openings[0], m.walls[0], 100, { uMin: 5925, uMax: 6075 }, { x: 1, y: 0 }, 0)).toEqual([]);
  });
});

describe('perfil cortado nas saídas: PDF e DXF', () => {
  const verde = indicePorCodigo([
    {
      id: 'm', organizationId: 'org', codigo: 'V-1', nome: 'Vidro', fonte: 'INTERNA', unidade: 'm²', custo: 0, fabricante: null,
      densidadeKgM3: null, condutividadeWmK: null, cor: '#00ff00', funcao: null, espessuraPadraoMm: null, propriedades: {},
      active: true, createdAt: '', updatedAt: '',
    },
  ]);
  const comMaterial = () => cenario({ esquadria: { nome: 'J1', itemCode: '', descricao: '', materiais: { VIDRO: 'V-1' } } });
  function pdf(m: BlueprintModel, mapa?: ReadonlyMap<string, Material>) {
    const proj = projetarCorte(m, { corte: m.sections[0] });
    const enq = enquadrarElevacao(proj, 50, PAPEIS[0]);
    const d = new DesenhistaDeProva();
    desenharElevacao(d, proj, { denominador: 50, papel: PAPEIS[0], titulo: 't', revisao: 1, hash: 'h', ...(mapa ? { materiaisPorCodigo: mapa } : {}) }, enq);
    return d.chamadas;
  }
  const preenchimentos = (ch: ReturnType<typeof pdf>) =>
    ch.filter((c) => c.tipo === 'retangulo' && (c.args[4] as { espessuraMm: number }).espessuraMm === 0).map((c) => (c.args[4] as { cor: string }).cor);

  it('PDF sem biblioteca: o vão branco e, por cima, o perfil no neutro de corte', () => {
    const cores = preenchimentos(pdf(comMaterial()));
    const branco = cores.lastIndexOf('#ffffff');
    expect(branco).toBeGreaterThanOrEqual(0);
    expect(cores.slice(branco + 1)).toEqual([NEUTRO_DE_CORTE.VIDRO, NEUTRO_DE_CORTE.CAIXILHO, NEUTRO_DE_CORTE.CAIXILHO]);
  });

  it('PDF com o material: o vidro cortado na cor dele', () => {
    const cores = preenchimentos(pdf(comMaterial(), verde));
    expect(cores.slice(cores.lastIndexOf('#ffffff') + 1)).toEqual(['#00ff00', NEUTRO_DE_CORTE.CAIXILHO, NEUTRO_DE_CORTE.CAIXILHO]);
  });

  it('DXF: um contorno por parte do perfil na camada das aberturas do corte, sem preenchimento', () => {
    const dxf = (m: BlueprintModel) => gerarDxf(m, { titulo: 'E', revisao: 1, hash: 'h', elevacoes: [projetarCorte(m, { corte: m.sections[0] })] });
    const conta = (s: string, t: string) => s.split(t).length - 1;
    const com = dxf(cenario({}));
    const sem = dxf(cenario({ configuracao: undefined }));
    // `sem` tem só o contorno do vão: o quanto UM retângulo escreve da camada (a polilinha a repete nos vértices).
    const porRetangulo = conta(sem, '\n8\nCORTE-ABERTURAS\n');
    expect(porRetangulo).toBeGreaterThan(0);
    expect((conta(com, '\n8\nCORTE-ABERTURAS\n') - porRetangulo) / porRetangulo).toBe(3);
    expect(conta(com, 'HATCH')).toBe(conta(sem, 'HATCH'));
    expect(conta(com, 'SOLID')).toBe(conta(sem, 'SOLID'));
  });
});
