/**
 * APLICAR O MODELO NA PEÇA (Modelos de componentes, 09/12/2026). Escolher um modelo no painel da peça copia as
 * propriedades dele e grava o NOME em `modelo` (kernel 0.117.0) — um comando, um Ctrl+Z. O percurso, os portões e o
 * número da vaga são da peça e não mudam.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point } from '../utils/blueprintKernel';
import { comandoDoModelo } from '../utils/blueprintAplicarModelo';

function desenho() {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  return applyBatch(m, [
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(3000, 0)], material: 'METALICO', alturaMm: 900 },
    { type: 'AddMuro', levelId: t, pontos: [point(0, 5000), point(9000, 5000)], portoes: [{ tipo: 'PEDESTRE', offsetMm: 1000, larguraMm: 1000 }] },
    { type: 'AddVaga', levelId: t, at: point(0, 9000), numero: '12' },
  ]).model;
}

describe('comandoDoModelo', () => {
  it('guarda-corpo: copia material, altura e espessura, e grava o nome', () => {
    const m = desenho();
    const g = m.guardaCorpos![0];
    const r = applyCommand(m, comandoDoModelo({ familia: 'GUARDA_CORPO', id: g.id }, 'GC vidro 1,10', { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 60, itemCode: 'X1', descricao: 'Vidro temperado' })).model;
    expect(r.guardaCorpos![0]).toMatchObject({ material: 'VIDRO', alturaMm: 1100, espessuraMm: 60, itemCode: 'X1', modelo: 'GC vidro 1,10', pontos: g.pontos });
  });

  it('muro: copia altura, espessura e tipo; os portões ficam', () => {
    const m = desenho();
    const mu = m.muros![0];
    const r = applyCommand(m, comandoDoModelo({ familia: 'MURO', id: mu.id }, 'Mureta 1,80', { familia: 'MURO', tipo: 'MURETA_COM_GRADE', alturaMm: 1800, espessuraMm: 150, alturaDaMuretaMm: 600 })).model;
    expect(r.muros![0]).toMatchObject({ tipo: 'MURETA_COM_GRADE', alturaMm: 1800, alturaDaMuretaMm: 600, modelo: 'Mureta 1,80', portoes: mu.portoes });
  });

  it('vaga: copia tipo e medidas; o número fica', () => {
    const m = desenho();
    const v = m.vagas![0];
    const r = applyCommand(m, comandoDoModelo({ familia: 'VAGA', id: v.id }, 'Vaga PCD', { familia: 'VAGA', tipo: 'PCD', larguraMm: 3700, comprimentoMm: 5000 })).model;
    expect(r.vagas![0]).toMatchObject({ tipo: 'PCD', larguraMm: 3700, comprimentoMm: 5000, numero: '12', modelo: 'Vaga PCD' });
  });
});
