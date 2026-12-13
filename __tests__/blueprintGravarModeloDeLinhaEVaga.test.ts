/**
 * ATUALIZAR AS PEÇAS DO MODELO — guarda-corpo, muro e vaga no editor comum (12/12/2026,
 * `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`). A mesma regra do override da 3b/3c: o campo da
 * peça igual ao do modelo antigo passa ao novo; o diferente fica; o `modelo` segue o nome novo; peça sem modelo, ou de
 * outro modelo, nunca é alcançada. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { comandosParaAtualizarPecasDoCatalogo, pecasComModelo } from '../utils/blueprintGravarModeloDoCatalogo';
import { pecasPadrao } from '../utils/blueprintGuardaCorpoPecas';
import type { PropriedadesDeGuardaCorpo, PropriedadesDeMuro, PropriedadesDeVaga } from '../utils/blueprintTipos';

const gc = (alturaMm: number, extra: Partial<PropriedadesDeGuardaCorpo> = {}): PropriedadesDeGuardaCorpo => ({
  familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm, espessuraMm: 50, itemCode: 'A', descricao: 'GC A', grupo: 'GC', ...extra,
});
const muro = (alturaMm: number, extra: Partial<PropriedadesDeMuro> = {}): PropriedadesDeMuro => ({ familia: 'MURO', tipo: 'ALVENARIA', alturaMm, espessuraMm: 150, grupo: 'M', ...extra });
const vaga = (larguraMm: number, extra: Partial<PropriedadesDeVaga> = {}): PropriedadesDeVaga => ({ familia: 'VAGA', tipo: 'COMUM', larguraMm, comprimentoMm: 5000, grupo: 'V', ...extra });

function desenho(): BlueprintModel {
  const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
  const t = m0.levels[0].id;
  return applyBatch(m0, [
    // Segue o modelo (sem espessura própria: a nominal, 50, é a do modelo).
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(3000, 0)], alturaMm: 1100, material: 'VIDRO', itemCode: 'A', descricao: 'GC A', modelo: 'GC · 110', pecas: pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100, 50) },
    // Altura e item próprios.
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 1000), point(3000, 1000)], alturaMm: 1250, material: 'VIDRO', itemCode: 'PROPRIO', descricao: 'GC A', modelo: 'GC · 110' },
    // Sem modelo, mesmas medidas: nunca alcançado.
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 2000), point(3000, 2000)], alturaMm: 1100, material: 'VIDRO', itemCode: 'A', descricao: 'GC A' },
    { type: 'AddMuro', levelId: t, pontos: [point(0, 5000), point(6000, 5000)], tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150, modelo: 'M · 200' },
    { type: 'AddVaga', levelId: t, at: point(10000, 0), tipo: 'COMUM', larguraMm: 2500, comprimentoMm: 5000, modelo: 'V · 250' },
    { type: 'AddVaga', levelId: t, at: point(14000, 0), tipo: 'COMUM', larguraMm: 2500, comprimentoMm: 5000, modelo: 'Outra' },
  ]).model;
}

const rodar = (m: BlueprintModel, cmds: Command[]) => applyBatch(m, cmds).model;

describe('pecasComModelo — guarda-corpo, muro e vaga', () => {
  it('conta pelo nome, na família', () => {
    const m = desenho();
    expect(pecasComModelo(m, 'GUARDA_CORPO', ['GC · 110'])).toBe(2);
    expect(pecasComModelo(m, 'MURO', ['M · 200'])).toBe(1);
    expect(pecasComModelo(m, 'VAGA', ['V · 250'])).toBe(1);
    expect(pecasComModelo(m, 'VAGA', ['GC · 110'])).toBe(0);
  });
});

describe('atualizar as peças — guarda-corpo', () => {
  it('quem seguia o modelo recebe altura, item e peças novos; o campo próprio fica', () => {
    const m = desenho();
    const pecasNovas = pecasPadrao('GUARDA_CORPO', 'METALICO', 1200, 50);
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'GUARDA_CORPO', [
      { antes: { nome: 'GC · 110', propriedades: gc(1100, { pecas: pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100, 50) }) }, depois: { nome: 'GC · 120', propriedades: gc(1200, { itemCode: 'B', pecas: pecasNovas }) } },
    ]);
    expect(r.pecas).toBe(2);
    const [segue, proprio, semModelo] = rodar(m, r.comandos).guardaCorpos!;
    expect(segue).toMatchObject({ alturaMm: 1200, itemCode: 'B', modelo: 'GC · 120', pecas: pecasNovas });
    // Altura e item próprios ficam; a lista (a peça não tinha a do modelo antigo) fica como estava (nenhuma).
    expect(proprio).toMatchObject({ alturaMm: 1250, itemCode: 'PROPRIO', modelo: 'GC · 120' });
    expect(proprio.pecas).toBeUndefined();
    expect(semModelo).toMatchObject({ alturaMm: 1100, itemCode: 'A' });
    expect(semModelo.modelo).toBeUndefined();
  });

  it('espessura ausente na peça vale a nominal: o modelo que muda de 50 para 80 a leva', () => {
    const m = desenho();
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'GUARDA_CORPO', [{ antes: { nome: 'GC · 110', propriedades: gc(1100) }, depois: { nome: 'GC · 110', propriedades: gc(1100, { espessuraMm: 80, material: 'METALICO' }) } }]);
    const [segue] = rodar(m, r.comandos).guardaCorpos!;
    expect(segue).toMatchObject({ espessuraMm: 80, material: 'METALICO' });
  });
});

describe('atualizar as peças — muro e vaga', () => {
  it('muro que vira mureta com grade recebe a mureta do modelo', () => {
    const m = desenho();
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'MURO', [{ antes: { nome: 'M · 200', propriedades: muro(2000) }, depois: { nome: 'M · 220', propriedades: muro(2200, { tipo: 'MURETA_COM_GRADE', alturaDaMuretaMm: 800 }) } }]);
    expect(rodar(m, r.comandos).muros![0]).toMatchObject({ tipo: 'MURETA_COM_GRADE', alturaMm: 2200, alturaDaMuretaMm: 800, modelo: 'M · 220' });
  });

  it('muro: espessura própria fica', () => {
    const m0 = desenho();
    const m = rodar(m0, [{ type: 'SetMuroProps', muroId: m0.muros![0].id, espessuraMm: 190 }]);
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'MURO', [{ antes: { nome: 'M · 200', propriedades: muro(2000) }, depois: { nome: 'M · 200', propriedades: muro(2000, { espessuraMm: 140 }) } }]);
    expect(r.comandos).toHaveLength(0);
  });

  it('vaga: medidas e tipo pela mesma regra; a de outro modelo não muda', () => {
    const m = desenho();
    const r = comandosParaAtualizarPecasDoCatalogo(m, 'VAGA', [{ antes: { nome: 'V · 250', propriedades: vaga(2500) }, depois: { nome: 'V · 270', propriedades: vaga(2700, { tipo: 'IDOSO', comprimentoMm: 5500 }) } }]);
    const [v, outra] = rodar(m, r.comandos).vagas!;
    expect(v).toMatchObject({ tipo: 'IDOSO', larguraMm: 2700, comprimentoMm: 5500, modelo: 'V · 270' });
    expect(outra).toMatchObject({ tipo: 'COMUM', larguraMm: 2500, modelo: 'Outra' });
  });
});
