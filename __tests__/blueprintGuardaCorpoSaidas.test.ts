/**
 * Guarda-corpo por peças — entrega 2 (10/12/2026): o guarda-corpo nas SAÍDAS — PDF (planta, fachada e corte) e DXF.
 * Hoje nenhuma das três folhas o desenhava. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command, type GuardaCorpo, type MaterialDeGuardaCorpo, type PecaDoGuardaCorpo, type Point } from '../utils/blueprintKernel';
import { pecasPadrao, tracosSimplesDoGuardaCorpo } from '../utils/blueprintGuardaCorpoPecas';
import { projetarElevacao } from '../utils/blueprintElevation';
import { projetarCorte } from '../utils/blueprintCorte';
import { DesenhistaDeProva, PAPEIS, boundingBox, desenharElevacao, desenharPlanta, enquadrar, enquadrarElevacao } from '../utils/blueprintExport';
import { indicePorCodigo, type Material } from '../utils/blueprintMateriais';
import { gerarDxf } from '../utils/blueprintDxf';

/** Pavimento a 3000; parede de fundo de (0, 4000) a (6000, 4000); um guarda-corpo pelos pontos dados. */
function cenario(opts: { pontos?: Point[]; vedacao?: MaterialDeGuardaCorpo; pecas?: PecaDoGuardaCorpo[] | null; corte?: boolean } = {}): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'P', elevationMm: 3000, defaultHeightMm: 2800 }).model;
  const lv = n.levels[0].id;
  const vedacao = opts.vedacao ?? 'VIDRO';
  const pecas = opts.pecas === null ? undefined : (opts.pecas ?? pecasPadrao('GUARDA_CORPO', vedacao, 1100));
  const cmds: Command[] = [
    { type: 'AddWall', levelId: lv, a: point(0, 4000), b: point(6000, 4000), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddGuardaCorpo', levelId: lv, tipo: 'GUARDA_CORPO', pontos: opts.pontos ?? [point(1000, 0), point(4000, 0)], alturaMm: 1100, material: vedacao, ...(pecas ? { pecas } : {}) },
  ];
  if (opts.corte) cmds.push({ type: 'AddCorte', a: point(-1000, 1500), b: point(7000, 1500) });
  return applyBatch(n, cmds).model;
}

const verde = indicePorCodigo([
  {
    id: 'm', organizationId: 'org', codigo: 'V-1', nome: 'Vidro', fonte: 'INTERNA', unidade: 'm²', custo: 0, fabricante: null,
    densidadeKgM3: null, condutividadeWmK: null, cor: '#00ff00', funcao: null, espessuraPadraoMm: null, propriedades: {},
    active: true, createdAt: '', updatedAt: '',
  },
]);
const comVidroVerde = () => pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100).map((p) => (p.nome === 'Vidro' ? { ...p, material: 'V-1' } : p));

const A3 = PAPEIS[0];
function planta(m: BlueprintModel, mapa?: ReadonlyMap<string, Material>) {
  const d = new DesenhistaDeProva();
  const opcoes = { denominador: 100, papel: A3, titulo: 'T', revisao: 1, hash: 'h', aviso: '', cotas: false, ...(mapa ? { materiaisPorCodigo: mapa } : {}) } as unknown as Parameters<typeof desenharPlanta>[2];
  desenharPlanta(d, m, opcoes, enquadrar(m, 100, A3, false));
  return d.chamadas;
}
function vista(proj: Parameters<typeof desenharElevacao>[1], mapa?: ReadonlyMap<string, Material>) {
  const d = new DesenhistaDeProva();
  desenharElevacao(d, proj, { denominador: 50, papel: A3, titulo: 't', revisao: 1, hash: 'h', ...(mapa ? { materiaisPorCodigo: mapa } : {}) }, enquadrarElevacao(proj, 50, A3));
  return d.chamadas;
}
type Chamadas = ReturnType<typeof planta>;
const poligonoDaCor = (ch: Chamadas, cor: string) => ch.findIndex((c) => c.tipo === 'poligono' && c.args[1] === cor);
const preenchimentoDaCor = (ch: Chamadas, cor: string) =>
  ch.findIndex((c) => c.tipo === 'retangulo' && (c.args[4] as { espessuraMm: number; cor: string }).espessuraMm === 0 && (c.args[4] as { cor: string }).cor === cor);

describe('PDF · planta', () => {
  it('com o material na biblioteca, o vidro sai na cor dele; sem biblioteca, sem a cor e sem quebrar — Review Focus 4', () => {
    const m = cenario({ pecas: comVidroVerde() });
    expect(poligonoDaCor(planta(m, verde), '#00ff00')).toBeGreaterThanOrEqual(0);
    expect(poligonoDaCor(planta(m), '#00ff00')).toBe(-1);
  });

  it('sem lista: o traço simples aparece (mais linhas que a mesma planta sem guarda-corpo)', () => {
    const linhas = (ch: Chamadas) => ch.filter((c) => c.tipo === 'linha').length;
    const semGc = cenario({ pecas: null });
    const vazio = { ...semGc, guardaCorpos: [] };
    expect(linhas(planta(semGc))).toBeGreaterThan(linhas(planta(vazio)));
  });
});

describe('tracosSimplesDoGuardaCorpo', () => {
  const g = (over: Partial<GuardaCorpo>): GuardaCorpo => ({
    id: 'grc_1', uid: 'u' as GuardaCorpo['uid'], levelId: 'lvl_1', tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(3000, 0)],
    alturaMm: 1100, material: 'VIDRO', itemCode: '', descricao: '', ...over,
  });

  it('guarda-corpo sem espessura: uma faixa fechada de 50 mm', () => {
    const t = tracosSimplesDoGuardaCorpo(g({}), []);
    expect(t).toHaveLength(1);
    expect(t[0].fechado).toBe(true);
    expect(t[0].pontos).toHaveLength(4);
    const ys = t[0].pontos.map((p) => p.y);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([-25, 25]);
  });

  it('corrimão: a polilinha aberta dos pontos desenhados', () => {
    expect(tracosSimplesDoGuardaCorpo(g({ tipo: 'CORRIMAO' }), [])).toEqual([{ pontos: [point(0, 0), point(3000, 0)], fechado: false }]);
  });
});

describe('PDF · fachada e corte', () => {
  it('fachada: o vidro verde é pintado DEPOIS da parede do fundo — o guarda-corpo está à frente', () => {
    const ch = vista(projetarElevacao(cenario({ pecas: comVidroVerde() }), { direcao: 'FRENTE' }), verde);
    const parede = poligonoDaCor(ch, '#e8e8e8');
    const vidro = preenchimentoDaCor(ch, '#00ff00');
    expect(parede).toBeGreaterThanOrEqual(0);
    expect(vidro).toBeGreaterThan(parede);
  });

  it('corte sem biblioteca: a seção do vidro e do corrimão, na cor padrão, por cima da parede de trás', () => {
    const m = cenario({ pontos: [point(1000, 0), point(1000, 3000)], corte: true });
    const ch = vista(projetarCorte(m, { corte: m.sections[0] }));
    const parede = poligonoDaCor(ch, '#e8e8e8');
    expect(parede).toBeGreaterThanOrEqual(0);
    expect(preenchimentoDaCor(ch, '#bae6fd')).toBeGreaterThan(parede);
    expect(preenchimentoDaCor(ch, '#334155')).toBeGreaterThan(parede);
  });
});

describe('DXF', () => {
  const dxf = (m: BlueprintModel, elevacoes: Parameters<typeof gerarDxf>[1]['elevacoes'] = []) => gerarDxf(m, { titulo: 'E', revisao: 1, hash: 'h', elevacoes });
  const conta = (s: string, t: string) => s.split(t).length - 1;
  const entidades = (camada: string) => `\n8\n${camada}\n`;

  it('planta: a camada do guarda-corpo, um polígono por peça (3 no vidro) contra um no desenho simples', () => {
    const porPecas = conta(dxf(cenario()), entidades('PLANTA-GUARDA-CORPO'));
    const simples = conta(dxf(cenario({ pecas: null })), entidades('PLANTA-GUARDA-CORPO'));
    expect(simples).toBeGreaterThan(0);
    expect(porPecas).toBe(3 * simples);
  });

  it('fachada: três retângulos na camada da elevação, nenhum na do corte', () => {
    const m = cenario();
    const s = dxf(m, [projetarElevacao(m, { direcao: 'FRENTE' })]);
    const umRetangulo = conta(dxf(cenario({ pecas: null }), [projetarElevacao(cenario({ pecas: null }), { direcao: 'FRENTE' })]), entidades('ELEVACAO-GUARDA-CORPO'));
    expect(umRetangulo).toBeGreaterThan(0);
    expect(conta(s, entidades('ELEVACAO-GUARDA-CORPO'))).toBe(3 * umRetangulo);
    expect(conta(s, entidades('CORTE-GUARDA-CORPO'))).toBe(0);
  });

  it('corte do gradil: a seção na camada do corte; só contorno (nenhum HATCH nem SOLID a mais)', () => {
    const m = cenario({ pontos: [point(1000, 0), point(1000, 3000)], vedacao: 'METALICO', corte: true });
    const sem: BlueprintModel = { ...m, guardaCorpos: [] };
    const com = dxf(m, [projetarCorte(m, { corte: m.sections[0] })]);
    const semGc = dxf(sem, [projetarCorte(sem, { corte: sem.sections[0] })]);
    expect(conta(com, entidades('CORTE-GUARDA-CORPO'))).toBeGreaterThan(0);
    expect(conta(com, 'HATCH')).toBe(conta(semGc, 'HATCH'));
    expect(conta(com, 'SOLID')).toBe(conta(semGc, 'SOLID'));
  });

  it('a tabela de camadas declara as três camadas novas', () => {
    const s = dxf(cenario());
    for (const c of ['PLANTA-GUARDA-CORPO', 'ELEVACAO-GUARDA-CORPO', 'CORTE-GUARDA-CORPO']) expect(s).toContain(`\n2\n${c}\n`);
  });
});

describe('revisão final — enquadramento da planta (I-2) e afastamento das vistas no DXF', () => {
  /** Paredes de x 0–6000 e y 0–8000; guarda-corpo de terraço de (0, −2500) a (9000, −2500). */
  function terraco(): BlueprintModel {
    const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'P', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const lv = n.levels[0].id;
    const c = [point(0, 0), point(6000, 0), point(6000, 8000), point(0, 8000)];
    return applyBatch(n, [
      ...c.map((a, i): Command => ({ type: 'AddWall', levelId: lv, a, b: c[(i + 1) % 4], thicknessMm: 150, heightMm: 2800 })),
      { type: 'AddGuardaCorpo', levelId: lv, tipo: 'GUARDA_CORPO', pontos: [point(0, -2500), point(9000, -2500)], alturaMm: 1100, material: 'METALICO' },
    ]).model;
  }

  it('a caixa da planta do PDF inclui o guarda-corpo do terraço (com a espessura)', () => {
    const bb = boundingBox(terraco())!;
    expect(bb.minY).toBeLessThanOrEqual(-2525);
    expect(bb.maxX).toBeGreaterThanOrEqual(9000);
  });

  it('DXF: a primeira vista nasce à direita do guarda-corpo da planta, não por cima dele', () => {
    const m = terraco();
    const s = gerarDxf(m, { titulo: 'E', revisao: 1, hash: 'h', elevacoes: [projetarElevacao(m, { direcao: 'FRENTE' })] });
    const xsDaCamada = (camada: string) =>
      s.split('\n0\n').filter((e) => e.startsWith('VERTEX') && e.includes(`\n8\n${camada}\n`)).map((e) => Number(e.split('\n10\n')[1].split('\n')[0]));
    const planta = xsDaCamada('PLANTA-GUARDA-CORPO');
    const fachadaXs = xsDaCamada('ELEVACAO-PAREDES');
    expect(planta.length).toBeGreaterThan(0);
    expect(fachadaXs.length).toBeGreaterThan(0);
    expect(Math.min(...fachadaXs)).toBeGreaterThan(Math.max(...planta));
  });
});
