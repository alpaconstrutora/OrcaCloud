/**
 * Guarda-corpo por peças — entrega 2 (10/12/2026, `docs/planos/2026-12-10-guarda-corpo-entrega2-plano.md`): o
 * guarda-corpo projetado na FACHADA e no CORTE. A geometria é a da entrega 1 (`solidosDoGuardaCorpo`). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command, type MaterialDeGuardaCorpo, type PecaDoGuardaCorpo, type Point } from '../utils/blueprintKernel';
import { pecasPadrao } from '../utils/blueprintGuardaCorpoPecas';
import { projetarElevacao } from '../utils/blueprintElevation';
import { projetarCorte } from '../utils/blueprintCorte';
import { pinturasDoGuardaCorpo, type GuardaCorpoNaVista, type PinturaDoGuardaCorpo } from '../utils/blueprintGuardaCorpoNaVista';
import { indicePorCodigo, type Material } from '../utils/blueprintMateriais';
import { bboxVisivel } from '../components/blueprint/ElevationCanvas';

const NIVEL_MM = 3000;

/** Pavimento a 3000; parede de fundo de (0, 4000) a (6000, 4000); um guarda-corpo pelos pontos dados. */
function cenario(opts: { pontos?: Point[]; vedacao?: MaterialDeGuardaCorpo; pecas?: PecaDoGuardaCorpo[] | null; alturaMm?: number; tipo?: 'GUARDA_CORPO' | 'CORRIMAO' } = {}): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'P', elevationMm: NIVEL_MM, defaultHeightMm: 2800 }).model;
  const lv = n.levels[0].id;
  const alturaMm = opts.alturaMm ?? 1100;
  const vedacao = opts.vedacao ?? 'VIDRO';
  const pecas = opts.pecas === null ? undefined : (opts.pecas ?? pecasPadrao('GUARDA_CORPO', vedacao, alturaMm));
  const cmds: Command[] = [
    { type: 'AddWall', levelId: lv, a: point(0, 4000), b: point(6000, 4000), thicknessMm: 150, heightMm: 2800 },
    {
      type: 'AddGuardaCorpo',
      levelId: lv,
      tipo: opts.tipo ?? 'GUARDA_CORPO',
      pontos: opts.pontos ?? [point(1000, 0), point(4000, 0)],
      alturaMm,
      material: vedacao,
      ...(pecas ? { pecas } : {}),
    },
  ];
  return applyBatch(n, cmds).model;
}

const fachada = (m: BlueprintModel) => projetarElevacao(m, { direcao: 'FRENTE' });
const nomeDe = (m: BlueprintModel, pecaId: string | null) => m.guardaCorpos?.[0].pecas?.find((p) => p.id === pecaId)?.nome;

describe('guarda-corpo na fachada', () => {
  it('vidro: corrimão, vidro e perfil de base, cada um um retângulo na altura dele, à frente da parede do fundo', () => {
    const m = cenario();
    const proj = fachada(m);
    const g = proj.guardaCorpos![0];
    expect(g.simples).toBe(false);
    expect(g.vedacao).toBe('VIDRO');
    expect(g.retangulos).toHaveLength(3);
    for (const r of g.retangulos) {
      expect([r.uMin, r.uMax, r.profundidade, r.cortado]).toEqual([1000, 4000, 0, false]);
    }
    const porNome = Object.fromEntries(g.retangulos.map((r) => [nomeDe(m, r.pecaId), [r.vMin, r.vMax]]));
    expect(porNome['Corrimão']).toEqual([4060, 4100]);
    expect(porNome['Vidro']).toEqual([3100, 4060]);
    expect(porNome['Perfil de base']).toEqual([3000, 3100]);
    expect(proj.paredes[0].profundidade).toBe(4000);
  });

  it('gradil: três montantes (a cada 1500 num trecho de 3000), com a largura deles em u', () => {
    const m = cenario({ vedacao: 'METALICO' });
    const g = fachada(m).guardaCorpos![0];
    const montantes = g.retangulos.filter((r) => nomeDe(m, r.pecaId) === 'Montante');
    expect(montantes.map((r) => [r.uMin, r.uMax])).toEqual([[975, 1025], [2475, 2525], [3975, 4025]]);
  });

  it('sem lista: um retângulo só, do piso à altura, sem peça', () => {
    const g = fachada(cenario({ pecas: null })).guardaCorpos![0];
    expect(g.simples).toBe(true);
    expect(g.retangulos).toHaveLength(1);
    expect(g.retangulos[0]).toMatchObject({ pecaId: null, arranjo: null, material: null, uMin: 1000, uMax: 4000, vMin: 3000, vMax: 4100, cortado: false });
  });

  it('lista toda sem tamanho na altura atual: o desenho simples (nunca some) — Review Focus 1', () => {
    const rodape: PecaDoGuardaCorpo = { id: 'p1', nome: 'Rodapé', arranjo: 'CONTINUA', de: { ref: 'PISO', mm: 0 }, ate: { ref: 'PISO', mm: 150 }, larguraMm: 30 };
    const g = fachada(cenario({ pecas: [rodape], alturaMm: 100 })).guardaCorpos![0];
    expect(g.simples).toBe(true);
    expect(g.retangulos).toHaveLength(1);
    expect([g.retangulos[0].vMin, g.retangulos[0].vMax]).toEqual([3000, 3100]);
  });

  it('trecho visto de topo: a peça vira a faixa da largura dela; menos de 5 mm em u não vira retângulo — Review Focus 5', () => {
    const fina: PecaDoGuardaCorpo = { id: 'p9', nome: 'Fio', arranjo: 'CONTINUA', de: { ref: 'PISO', mm: 0 }, ate: { ref: 'PISO', mm: 500 }, larguraMm: 4 };
    const m = cenario({ pontos: [point(1000, 0), point(1000, 3000)], pecas: [...pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100), fina] });
    const g = fachada(m).guardaCorpos![0];
    const corrimao = g.retangulos.find((r) => nomeDe(m, r.pecaId) === 'Corrimão')!;
    expect([corrimao.uMin, corrimao.uMax]).toEqual([975, 1025]);
    expect(g.retangulos.some((r) => r.pecaId === 'p9')).toBe(false);
  });

  it('pavimento fora da vista: nada; modelo sem guarda-corpo: a projeção nem tem a chave', () => {
    const m = cenario();
    expect(projetarElevacao(m, { direcao: 'FRENTE', levelIds: ['outro'] }).guardaCorpos).toBeUndefined();
    const semGc = applyCommand(emptyModel(), { type: 'AddLevel', name: 'P', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const comParede = applyCommand(semGc, { type: 'AddWall', levelId: semGc.levels[0].id, a: point(0, 0), b: point(6000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    expect('guardaCorpos' in fachada(comParede)).toBe(false);
  });

  it('guarda-corpo que passa da silhueta das paredes entra no enquadramento — Review Focus 3', () => {
    const proj = fachada(cenario({ pontos: [point(-2000, 0), point(8000, 0)] }));
    expect([proj.bbox.uMin, proj.bbox.uMax]).toEqual([-2000, 8000]);
  });
});

describe('guarda-corpo no corte', () => {
  /** Guarda-corpo perpendicular de (1000, 0) a (1000, 3000); o plano em y = 1500, base u = (1, 0), d = (0, 1). */
  function noCorte(opts: Parameters<typeof cenario>[0] = {}) {
    const m = applyCommand(cenario({ pontos: [point(1000, 0), point(1000, 3000)], ...opts }), { type: 'AddCorte', a: point(-1000, 1500), b: point(7000, 1500) }).model;
    return { m, proj: projetarCorte(m, { corte: m.sections[0] }) };
  }

  it('vidro atravessado: corrimão e vidro viram a seção, na largura de cada um', () => {
    const { m, proj } = noCorte();
    const g = proj.guardaCorpos![0];
    const corrimao = g.retangulos.find((r) => nomeDe(m, r.pecaId) === 'Corrimão')!;
    const vidro = g.retangulos.find((r) => nomeDe(m, r.pecaId) === 'Vidro')!;
    expect(corrimao).toMatchObject({ cortado: true, uMin: 975, uMax: 1025, vMin: 4060, vMax: 4100 });
    expect(vidro).toMatchObject({ cortado: true, uMin: 995, uMax: 1005, vMin: 3100, vMax: 4060 });
  });

  it('gradil: o montante no plano é seção; o de trás fica em vista; o da frente some — Review Focus 2', () => {
    const { m, proj } = noCorte({ vedacao: 'METALICO' });
    const montantes = proj.guardaCorpos![0].retangulos.filter((r) => nomeDe(m, r.pecaId) === 'Montante');
    expect(montantes.map((r) => [r.cortado, r.profundidade])).toEqual([
      [true, 1500],
      [false, 3000],
    ]);
  });

  it('guarda-corpo todo à frente do plano: não aparece — Review Focus 2', () => {
    const m = applyCommand(cenario(), { type: 'AddCorte', a: point(-1000, 1500), b: point(7000, 1500) }).model;
    expect(projetarCorte(m, { corte: m.sections[0] }).guardaCorpos).toBeUndefined();
  });

  it('sem lista atravessado: a seção da caixa simples, 50 mm, do piso à altura', () => {
    const { proj } = noCorte({ pecas: null });
    const g = proj.guardaCorpos![0];
    expect(g.simples).toBe(true);
    expect(g.retangulos.filter((r) => r.cortado)).toEqual([
      expect.objectContaining({ pecaId: null, uMin: 975, uMax: 1025, vMin: 3000, vMax: 4100 }),
    ]);
  });

  it('o enquadramento do corte inclui o guarda-corpo que passa da parede — Review Focus 3', () => {
    const { proj } = noCorte({ pontos: [point(-2000, 1000), point(-2000, 3000)] });
    expect(proj.bbox.uMin).toBeLessThanOrEqual(-2025);
  });
});

describe('pinturas do guarda-corpo', () => {
  const material = (codigo: string, over: Partial<Material>): Material => ({
    id: codigo, organizationId: 'org', codigo, nome: codigo, fonte: 'INTERNA', unidade: 'm²', custo: 0, fabricante: null,
    densidadeKgM3: null, condutividadeWmK: null, cor: null, funcao: null, espessuraPadraoMm: null, propriedades: {},
    active: true, createdAt: '', updatedAt: '', ...over,
  });
  const biblioteca = indicePorCodigo([material('V-1', { cor: '#00ff00', propriedades: { hachura: { padrao: 'DIAGONAL', escalaPct: 100, rotacaoGraus: 0 } } })]);
  const comVidro = (codigo: string) => pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100).map((p) => (p.nome === 'Vidro' ? { ...p, material: codigo } : p));
  const pintura = (m: BlueprintModel, ps: PinturaDoGuardaCorpo[], g: GuardaCorpoNaVista, nome: string) => ps[g.retangulos.findIndex((r) => nomeDe(m, r.pecaId) === nome)];

  it('fachada com o material: o vidro na cor e na hachura dele; o corrimão sem material só no contorno', () => {
    const m = cenario({ pecas: comVidro('V-1') });
    const g = fachada(m).guardaCorpos![0];
    const ps = pinturasDoGuardaCorpo(g, biblioteca, 'FACHADA');
    expect(ps).toHaveLength(3);
    expect(pintura(m, ps, g, 'Vidro')).toMatchObject({ preenchimento: '#00ff00', contorno: true, cortado: false, profundidade: 0 });
    expect(pintura(m, ps, g, 'Vidro').linhas.length).toBeGreaterThan(0);
    expect(pintura(m, ps, g, 'Corrimão')).toMatchObject({ preenchimento: null, linhas: [], contorno: true });
  });

  it('código fora da biblioteca, ou sem biblioteca: fachada só contorno; seção na cor padrão — Review Focus 4', () => {
    const m = cenario({ pecas: comVidro('X-9') });
    const g = fachada(m).guardaCorpos![0];
    for (const mapa of [biblioteca, undefined]) {
      expect(pinturasDoGuardaCorpo(g, mapa, 'FACHADA').every((p) => p.preenchimento === null)).toBe(true);
    }
    const mc = applyCommand(cenario({ pontos: [point(1000, 0), point(1000, 3000)], pecas: comVidro('X-9') }), { type: 'AddCorte', a: point(-1000, 1500), b: point(7000, 1500) }).model;
    const gc = projetarCorte(mc, { corte: mc.sections[0] }).guardaCorpos![0];
    const ps = pinturasDoGuardaCorpo(gc, undefined, 'CORTE');
    expect(pintura(mc, ps, gc, 'Vidro')).toMatchObject({ cortado: true, preenchimento: '#bae6fd' });
    expect(pintura(mc, ps, gc, 'Corrimão')).toMatchObject({ cortado: true, preenchimento: '#334155' });
  });

  it('corte: o que está atrás do plano fica só no contorno', () => {
    const mc = applyCommand(cenario({ pontos: [point(1000, 0), point(1000, 3000)], vedacao: 'METALICO' }), { type: 'AddCorte', a: point(-1000, 1500), b: point(7000, 1500) }).model;
    const gc = projetarCorte(mc, { corte: mc.sections[0] }).guardaCorpos![0];
    const atras = pinturasDoGuardaCorpo(gc, biblioteca, 'CORTE').filter((p) => !p.cortado);
    expect(atras.length).toBeGreaterThan(0);
    expect(atras.every((p) => p.preenchimento === null && p.linhas.length === 0 && p.contorno)).toBe(true);
  });

  it('desenho simples: sem preenchimento; atravessado, na cor do painel da vedação (madeira)', () => {
    const g = fachada(cenario({ pecas: null, vedacao: 'MADEIRA' })).guardaCorpos![0];
    expect(pinturasDoGuardaCorpo(g, biblioteca, 'FACHADA')).toEqual([expect.objectContaining({ preenchimento: null, linhas: [], contorno: true })]);
    const mc = applyCommand(cenario({ pontos: [point(1000, 0), point(1000, 3000)], pecas: null, vedacao: 'MADEIRA' }), { type: 'AddCorte', a: point(-1000, 1500), b: point(7000, 1500) }).model;
    const gc = projetarCorte(mc, { corte: mc.sections[0] }).guardaCorpos![0];
    expect(pinturasDoGuardaCorpo(gc, biblioteca, 'CORTE').find((p) => p.cortado)!.preenchimento).toBe('#a16207');
  });

  it('a tela enquadra o guarda-corpo que passa da silhueta (bboxVisivel) — Review Focus 3', () => {
    const proj = fachada(cenario({ pontos: [point(-2000, 0), point(8000, 0)] }));
    const bb = bboxVisivel(proj, false);
    expect([bb.uMin, bb.uMax]).toEqual([-2000, 8000]);
  });
});

describe('revisão final — I-1', () => {
  it('desenho simples em L à frente da fachada: a profundidade é a da perna mais próxima, não a média (não some atrás da parede)', () => {
    const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'P', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const lv = n.levels[0].id;
    const m = applyBatch(n, [
      { type: 'AddWall', levelId: lv, a: point(0, 0), b: point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddGuardaCorpo', levelId: lv, tipo: 'GUARDA_CORPO', pontos: [point(0, -1500), point(7500, -1500), point(7500, 12000)], alturaMm: 1100, material: 'METALICO' },
    ]).model;
    const proj = fachada(m);
    expect(proj.guardaCorpos![0].retangulos[0].profundidade).toBe(-1500);
    expect(proj.guardaCorpos![0].retangulos[0].profundidade).toBeLessThan(proj.paredes[0].profundidade);
  });
});
