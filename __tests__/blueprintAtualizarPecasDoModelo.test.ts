/**
 * ATUALIZAR AS PEÇAS DO DESENHO AO GRAVAR O MODELO — 3b (09/12/2026). Decisão do usuário (caminho A): ao gravar, a
 * tela pergunta "N peças deste desenho usam a P1 — atualizar?". O campo que a peça tinha IGUAL ao modelo antigo segue
 * o novo; o que ela tinha DIFERENTE (a largura do vão medido na importação, a altura mexida à mão) fica — o "override"
 * do Revit. Renomear troca o nome. A peça que não cabe com a medida nova fica com a medida antiga e é contada. Tudo
 * num lote: um Ctrl+Z desfaz.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel } from '../utils/blueprintKernel';
import { comandosParaAtualizarPecas, pecasQueUsam, type ModeloParaAtualizar } from '../utils/blueprintAtualizarPecasDoModelo';

const P80: ModeloParaAtualizar = { nome: 'P1 · 80', kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, itemCode: 'ESQ-1', descricao: 'Porta lisa', vidro: null, configuracao: null };

/** Parede de 3 m com três portas "P1 · 80": uma igual ao modelo, uma com largura própria (vão de 900), uma noutra parede curta. */
function desenho(): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = n.levels[0].id;
  const w = applyBatch(n, [
    { type: 'AddWall', levelId: t, a: point(0, 0), b: point(6000, 0), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddWall', levelId: t, a: point(0, 3000), b: point(1000, 3000), thicknessMm: 150, heightMm: 2800 },
  ]).model;
  const esq = { nome: 'P1 · 80', itemCode: 'ESQ-1', descricao: 'Porta lisa' };
  return applyBatch(w, [
    { type: 'AddOpening', wallId: w.walls[0].id, kind: 'door', offsetMm: 500, widthMm: 800, heightMm: 2100, sillMm: 0, esquadria: esq },
    { type: 'AddOpening', wallId: w.walls[0].id, kind: 'door', offsetMm: 3000, widthMm: 900, heightMm: 2100, sillMm: 0, esquadria: esq },
    { type: 'AddOpening', wallId: w.walls[1].id, kind: 'door', offsetMm: 100, widthMm: 800, heightMm: 2100, sillMm: 0, esquadria: esq },
    { type: 'AddOpening', wallId: w.walls[0].id, kind: 'window', offsetMm: 4500, widthMm: 1000, heightMm: 1200, sillMm: 1000, esquadria: { nome: 'J1', itemCode: '', descricao: '' } },
  ]).model;
}

describe('atualizar as peças do modelo', () => {
  it('conta as peças que usam o nome (e o tipo) do modelo', () => {
    expect(pecasQueUsam(desenho(), [P80])).toBe(3);
    expect(pecasQueUsam(desenho(), [{ ...P80, kind: 'window' }])).toBe(0);
  });

  it('o que era igual ao modelo segue o novo; a largura própria fica; o nome e o item mudam em todas', () => {
    const m = desenho();
    const depois = { ...P80, nome: 'P1 · 80 madeira', heightMm: 2150, itemCode: 'ESQ-9', descricao: 'Porta de madeira' };
    const r = comandosParaAtualizarPecas(m, [{ antes: P80, depois }]);
    expect(r).toMatchObject({ pecas: 3, comMedidaAntiga: 0, naoAtualizadas: 0 });
    const novo = applyBatch(m, r.comandos).model;
    const portas = novo.openings.filter((o) => o.kind === 'door');
    expect(portas.map((o) => [o.widthMm, o.heightMm, o.esquadria?.nome, o.esquadria?.itemCode])).toEqual([
      [800, 2150, 'P1 · 80 madeira', 'ESQ-9'],
      [900, 2150, 'P1 · 80 madeira', 'ESQ-9'],
      [800, 2150, 'P1 · 80 madeira', 'ESQ-9'],
    ]);
    // A janela de outro modelo não mexe.
    expect(novo.openings.find((o) => o.kind === 'window')).toEqual(m.openings.find((o) => o.kind === 'window'));
  });

  it('as folhas e o vidro do modelo novo chegam às peças', () => {
    const m = desenho();
    const depois: ModeloParaAtualizar = { ...P80, configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] } };
    const novo = applyBatch(m, comandosParaAtualizarPecas(m, [{ antes: P80, depois }]).comandos).model;
    expect(novo.openings.filter((o) => o.kind === 'door').every((o) => o.configuracao?.folhas.length === 1)).toBe(true);
  });

  it('a peça que não cabe com a medida nova fica com a medida antiga — o resto dela atualiza — e é contada', () => {
    const m = desenho();
    const depois = { ...P80, widthMm: 1000, itemCode: 'ESQ-2' };
    const r = comandosParaAtualizarPecas(m, [{ antes: P80, depois }]);
    expect(r).toMatchObject({ pecas: 3, comMedidaAntiga: 1 });
    const novo = applyBatch(m, r.comandos).model;
    const curta = novo.openings.find((o) => o.wallId === m.walls[1].id)!;
    expect([curta.widthMm, curta.esquadria?.itemCode]).toEqual([800, 'ESQ-2']);
    // A de largura própria (900) continua 900; a igual ao modelo vai a 1000.
    expect(novo.openings.filter((o) => o.wallId === m.walls[0].id && o.kind === 'door').map((o) => o.widthMm)).toEqual([1000, 900]);
  });

  it('nada mudou no que a peça usa: nenhum comando', () => {
    const m = desenho();
    expect(comandosParaAtualizarPecas(m, [{ antes: P80, depois: { ...P80 } }]).comandos).toEqual([]);
  });
});

describe('material por parte ao atualizar as peças (frente 3a)', () => {
  it('peça com o material do modelo antigo segue o novo; peça com material próprio fica', () => {
    const FOLHAS = { folhas: [{ mecanismo: 'ABRIR' as const, larguraPct: 100 }] };
    const antes = { ...P80, configuracao: FOLHAS, materiais: { VIDRO: 'VID-6' } };
    const depois = { ...antes, materiais: { VIDRO: 'VID-8', CAIXILHO: 'PERF-AL' } };
    const m0 = desenho();
    const esq = (materiais: Record<string, string>) => ({ nome: 'P1 · 80', itemCode: 'ESQ-1', descricao: 'Porta lisa', materiais });
    const m = applyBatch(m0, [
      { type: 'SetOpeningConfiguracao', openingId: m0.openings[0].id, configuracao: FOLHAS },
      { type: 'SetOpeningConfiguracao', openingId: m0.openings[1].id, configuracao: FOLHAS },
      { type: 'SetOpeningConfiguracao', openingId: m0.openings[2].id, configuracao: FOLHAS },
      { type: 'SetOpeningEsquadria', openingId: m0.openings[0].id, esquadria: esq({ VIDRO: 'VID-6' }) },
      { type: 'SetOpeningEsquadria', openingId: m0.openings[1].id, esquadria: esq({ VIDRO: 'VID-6' }) },
      { type: 'SetOpeningEsquadria', openingId: m0.openings[2].id, esquadria: esq({ VIDRO: 'VID-PROPRIO' }) },
    ]).model;
    const novo = applyBatch(m, comandosParaAtualizarPecas(m, [{ antes, depois }]).comandos).model;
    const portas = novo.openings.filter((o) => o.kind === 'door');
    expect(portas.map((o) => o.esquadria?.materiais)).toEqual([
      { CAIXILHO: 'PERF-AL', VIDRO: 'VID-8' },
      { CAIXILHO: 'PERF-AL', VIDRO: 'VID-8' },
      { VIDRO: 'VID-PROPRIO' },
    ]);
  });
});
