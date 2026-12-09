/**
 * MODELO NA PEÇA (kernel 0.117.0, 09/12/2026). Pedido: "Criar Modelos de componentes … termos cadastrados os modelos
 * de todos os componentes". Guarda-corpo, muro e vaga ganham `modelo` — o NOME do modelo do cadastro, copiado para a
 * peça como `esquadria.nome` faz na esquadria — para o Quantitativo mostrar "GC vidro 1,10" em vez do rótulo genérico.
 * Ausente = sem modelo, e o campo não aparece (desenhos antigos têm o mesmo hash).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel } from '../utils/blueprintKernel';
import { snapshotHash } from '../utils/blueprintKernel/canonical';

function base(): { m: BlueprintModel; nivel: string } {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return { m, nivel: m.levels[0].id };
}

describe('modelo na peça', () => {
  it('guarda-corpo: nasce com o modelo, aparado; trocar e limpar pelo SetGuardaCorpoProps', () => {
    const { m, nivel } = base();
    let r = applyCommand(m, { type: 'AddGuardaCorpo', levelId: nivel, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(3000, 0)], modelo: '  GC vidro 1,10  ' }).model;
    const id = r.guardaCorpos![0].id;
    expect(r.guardaCorpos![0].modelo).toBe('GC vidro 1,10');
    r = applyCommand(r, { type: 'SetGuardaCorpoProps', guardaCorpoId: id, modelo: 'GC gradil' }).model;
    expect(r.guardaCorpos![0].modelo).toBe('GC gradil');
    r = applyCommand(r, { type: 'SetGuardaCorpoProps', guardaCorpoId: id, modelo: null }).model;
    expect('modelo' in r.guardaCorpos![0]).toBe(false);
  });

  it('muro e vaga: o mesmo contrato', () => {
    const { m, nivel } = base();
    let r = applyBatch(m, [
      { type: 'AddMuro', levelId: nivel, pontos: [point(0, 0), point(5000, 0)], modelo: 'Muro alvenaria 2,00' },
      { type: 'AddVaga', levelId: nivel, at: point(0, 5000), modelo: 'Vaga PCD' },
    ]).model;
    expect(r.muros![0].modelo).toBe('Muro alvenaria 2,00');
    expect(r.vagas![0].modelo).toBe('Vaga PCD');
    r = applyBatch(r, [
      { type: 'SetMuroProps', muroId: r.muros![0].id, modelo: '' },
      { type: 'SetVagaProps', vagaId: r.vagas![0].id, modelo: 'Vaga moto' },
    ]).model;
    expect('modelo' in r.muros![0]).toBe(false);
    expect(r.vagas![0].modelo).toBe('Vaga moto');
  });

  it('sem modelo, o campo não existe e o hash é o de antes', () => {
    const { m, nivel } = base();
    const sem = applyCommand(m, { type: 'AddVaga', levelId: nivel, at: point(0, 0) }).model;
    expect('modelo' in sem.vagas![0]).toBe(false);
    const limpo = applyBatch(sem, [
      { type: 'SetVagaProps', vagaId: sem.vagas![0].id, modelo: 'X' },
      { type: 'SetVagaProps', vagaId: sem.vagas![0].id, modelo: null },
    ]).model;
    expect(snapshotHash(limpo)).toBe(snapshotHash(sem));
    // Com modelo, o hash muda: trocar o modelo é uma mudança do desenho.
    const com = applyCommand(sem, { type: 'SetVagaProps', vagaId: sem.vagas![0].id, modelo: 'X' }).model;
    expect(snapshotHash(com)).not.toBe(snapshotHash(sem));
  });

  it('nome longo é cortado no limite', () => {
    const { m, nivel } = base();
    const r = applyCommand(m, { type: 'AddMuro', levelId: nivel, pontos: [point(0, 0), point(1000, 0)], modelo: 'x'.repeat(200) }).model;
    expect(r.muros![0].modelo!.length).toBe(80);
  });

  it('AddOpening aceita o vidro (a esquadria do modelo entra inteira na importação); vão livre não tem vidro', () => {
    const { m, nivel } = base();
    const w = applyCommand(m, { type: 'AddWall', levelId: nivel, a: point(0, 0), b: point(6000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    const wallId = w.walls[0].id;
    const vidro = { fatorSolar: 0.87, uWm2K: 5.7, protecao: 'SEM' as const, fatorSombreamento: null };
    const r = applyCommand(w, { type: 'AddOpening', wallId, kind: 'window', offsetMm: 1000, widthMm: 1200, heightMm: 1000, sillMm: 1100, vidro }).model;
    expect(r.openings[0].vidro).toEqual(vidro);
    expect(() => applyCommand(w, { type: 'AddOpening', wallId, kind: 'passage', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0, vidro })).toThrow(/não tem vidro/);
  });
});
