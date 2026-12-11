/**
 * Guarda-corpo por peças — entrega 2 (10/12/2026, `docs/planos/2026-12-10-guarda-corpo-entrega2-plano.md`): o
 * guarda-corpo projetado na FACHADA e no CORTE. A geometria é a da entrega 1 (`solidosDoGuardaCorpo`). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command, type MaterialDeGuardaCorpo, type PecaDoGuardaCorpo, type Point } from '../utils/blueprintKernel';
import { pecasPadrao } from '../utils/blueprintGuardaCorpoPecas';
import { projetarElevacao } from '../utils/blueprintElevation';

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
