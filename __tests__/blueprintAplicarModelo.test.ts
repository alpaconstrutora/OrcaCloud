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

// Guarda-corpo por peças (10/12/2026): o modelo leva a lista de peças; modelo SEM lista não apaga a da peça.
import { pecasPadrao } from '../utils/blueprintGuardaCorpoPecas';
import { assinaturaDoTipo, propriedadesDoGuardaCorpo } from '../utils/blueprintTipos';
import { SEMENTES_DE_TIPOS } from '../utils/blueprintCatalogoDeTipos';

describe('modelo de guarda-corpo com peças', () => {
  const base = { familia: 'GUARDA_CORPO' as const, tipo: 'GUARDA_CORPO' as const, material: 'VIDRO' as const, alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '' };
  it('modelo com peças: o comando leva a lista e a peça fica com ela', () => {
    const m = desenho();
    const g = m.guardaCorpos![0];
    const pecas = pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100);
    const cmd = comandoDoModelo({ familia: 'GUARDA_CORPO', id: g.id }, 'GC vidro', { ...base, pecas });
    expect(cmd).toMatchObject({ pecas });
    expect(applyCommand(m, cmd).model.guardaCorpos![0].pecas).toEqual(pecas);
  });

  it('modelo sem peças: o comando não tem a chave, e a lista da peça fica', () => {
    const m = desenho();
    const g = m.guardaCorpos![0];
    const pecas = pecasPadrao('GUARDA_CORPO', 'METALICO', 900);
    const comLista = applyCommand(m, { type: 'SetGuardaCorpoProps', guardaCorpoId: g.id, pecas }).model;
    const cmd = comandoDoModelo({ familia: 'GUARDA_CORPO', id: g.id }, 'GC vidro', base);
    expect('pecas' in cmd).toBe(false);
    expect(applyCommand(comLista, cmd).model.guardaCorpos![0].pecas).toEqual(pecas);
  });

  it('propriedades da peça levam as peças; a assinatura (contagem de usos) as ignora', () => {
    const m = desenho();
    const pecas = pecasPadrao('GUARDA_CORPO', 'METALICO', 900);
    const g = applyCommand(m, { type: 'SetGuardaCorpoProps', guardaCorpoId: m.guardaCorpos![0].id, pecas }).model.guardaCorpos![0];
    expect(propriedadesDoGuardaCorpo(g).pecas).toEqual(pecas);
    expect(assinaturaDoTipo(propriedadesDoGuardaCorpo(g))).toBe(assinaturaDoTipo(propriedadesDoGuardaCorpo(m.guardaCorpos![0])));
  });

  it('as sementes de guarda-corpo já vêm com as peças padrão a 1,10 m', () => {
    const metal = SEMENTES_DE_TIPOS.find((s) => s.nome === 'Guarda-corpo metálico 1,10 m')!.propriedades;
    const vidro = SEMENTES_DE_TIPOS.find((s) => s.nome === 'Guarda-corpo de vidro 1,10 m')!.propriedades;
    expect((metal as { pecas?: unknown }).pecas).toEqual(pecasPadrao('GUARDA_CORPO', 'METALICO', 1100, 50));
    expect((vidro as { pecas?: unknown }).pecas).toEqual(pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100, 50));
  });
});

// ─── Frente 3c (11/12/2026): móvel, louça e escada com modelo; aplicar em lote pelo tipo ───────────────────────────
import { comandosParaAplicarATodas, modelosParaAPeca, quantasSemModelo } from '../utils/blueprintAplicarModelo';
import { faltamSementes } from '../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDeComponente, PropriedadesDeEscada } from '../utils/blueprintTipos';

function banheiros() {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const m1 = applyBatch(m, [
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0) },
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(2000, 0) },
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(4000, 0), modelo: 'Vaso antigo' },
    { type: 'AddComponente', levelId: t, tipoId: 'LAVATORIO', at: point(6000, 0) },
    { type: 'AddComponente', levelId: t, tipoId: 'OUTRO', at: point(8000, 0) },
    { type: 'AddConjunto', levelId: t, tipoId: 'CONJUNTO_BANHEIRO', at: point(0, 6000) },
    { type: 'AddEscada', levelId: t, pontos: [point(0, 9000), point(4000, 9000)] },
    { type: 'AddEscada', levelId: t, pontos: [point(0, 12000), point(4000, 12000)] },
    { type: 'AddEscada', levelId: t, tipo: 'RAMPA', pontos: [point(0, 15000), point(9000, 15000)] },
  ]).model;
  return m1;
}

const vaso: PropriedadesDeComponente = { familia: 'COMPONENTE', tipoId: 'VASO', familiaDoComponente: 'LOUCA', larguraMm: 380, profundidadeMm: 640, alturaMm: 400, itemCode: 'X1', descricao: 'Bacia' };

describe('modelo de componente e de escada (3c)', () => {
  it('componente: o comando não leva tipoId, leva modelo, medidas e item; ponto só na peça OUTRO', () => {
    const m = banheiros();
    const v = m.componentes!.find((c) => c.tipoId === 'VASO')!;
    const cmd = comandoDoModelo({ familia: 'COMPONENTE', id: v.id, tipoId: 'VASO' }, 'Vaso Ravena · 38', { ...vaso, ligaAoPonto: 'CHUVEIRO' });
    expect(cmd).not.toHaveProperty('tipoId');
    expect(cmd).not.toHaveProperty('ligaAoPonto');
    const r = applyCommand(m, cmd).model.componentes!.find((c) => c.id === v.id)!;
    expect(r).toMatchObject({ tipoId: 'VASO', larguraMm: 380, profundidadeMm: 640, modelo: 'Vaso Ravena · 38', itemCode: 'X1', descricao: 'Bacia' });
    const o = m.componentes!.find((c) => c.tipoId === 'OUTRO')!;
    const outro: PropriedadesDeComponente = { familia: 'COMPONENTE', tipoId: 'OUTRO', familiaDoComponente: 'LOUCA', larguraMm: 1700, profundidadeMm: 750, alturaMm: 600, ligaAoPonto: 'CHUVEIRO' };
    const ro = applyCommand(m, comandoDoModelo({ familia: 'COMPONENTE', id: o.id, tipoId: 'OUTRO' }, 'Banheira 170', outro)).model.componentes!.find((c) => c.id === o.id)!;
    expect(ro).toMatchObject({ tipoId: 'OUTRO', familia: 'LOUCA', ligaAoPonto: 'CHUVEIRO', modelo: 'Banheira 170' });
  });

  it('modelo sem altura do piso não zera a cota da peça (evaporadora)', () => {
    const m0 = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const m = applyCommand(m0, { type: 'AddComponente', levelId: m0.levels[0].id, tipoId: 'EVAPORADORA', at: point(0, 0) }).model;
    const e = m.componentes![0];
    const props: PropriedadesDeComponente = { familia: 'COMPONENTE', tipoId: 'EVAPORADORA', familiaDoComponente: 'CLIMATIZACAO', larguraMm: 1000, profundidadeMm: 220, alturaMm: 300 };
    const r = applyCommand(m, comandoDoModelo({ familia: 'COMPONENTE', id: e.id, tipoId: 'EVAPORADORA' }, 'Split 12k', props)).model.componentes![0];
    expect(r.cotaMm).toBe(2200);
  });

  it('escada: copia tipo, largura e espelho e grava o nome', () => {
    const m = banheiros();
    const e = m.stairs![0];
    const p: PropriedadesDeEscada = { familia: 'ESCADA', tipo: 'ESCADA', larguraMm: 1100, alvoEspelhoMm: 180 };
    const r = applyCommand(m, comandoDoModelo({ familia: 'ESCADA', id: e.id }, 'E1 · 110', p)).model.stairs![0];
    expect(r).toMatchObject({ larguraMm: 1100, alvoEspelhoMm: 180, modelo: 'E1 · 110', pontos: e.pontos });
  });

  it('modelosParaAPeca: só os do mesmo tipo de componente / de escada', () => {
    const m = banheiros();
    const tipos = [
      { nome: 'Vaso R', propriedades: vaso },
      { nome: 'Lav', propriedades: { ...vaso, tipoId: 'LAVATORIO' as const } },
      { nome: 'E1', propriedades: { familia: 'ESCADA' as const, tipo: 'ESCADA' as const, larguraMm: 1200, alvoEspelhoMm: 175 } },
      { nome: 'R1', propriedades: { familia: 'ESCADA' as const, tipo: 'RAMPA' as const, larguraMm: 1200, alvoEspelhoMm: 175 } },
    ];
    expect(modelosParaAPeca(tipos, m.componentes!.find((c) => c.tipoId === 'VASO')!).map((t) => t.nome)).toEqual(['Vaso R']);
    expect(modelosParaAPeca(tipos, m.stairs![2]).map((t) => t.nome)).toEqual(['R1']);
  });

  it('lote pelo tipo: os vasos sem modelo, filhos de conjunto inclusive; o pai e o que já tem modelo ficam de fora (Review Focus 2)', () => {
    const m = banheiros();
    const vasos = m.componentes!.filter((c) => c.tipoId === 'VASO');
    const origem = vasos[0];
    const filho = vasos.find((c) => c.paiUid)!;
    expect(filho).toBeDefined();
    const peca = { familia: 'COMPONENTE' as const, id: origem.id, tipoId: 'VASO' as const };
    const cmds = comandosParaAplicarATodas(m, peca, 'Vaso Ravena · 38', vaso);
    const alvos = cmds.map((c) => (c as { componenteId: string }).componenteId).sort();
    expect(alvos).toEqual([vasos[1].id, filho.id].sort());
    expect(quantasSemModelo(m, peca)).toBe(2);
    const r = applyBatch(m, cmds).model;
    expect(r.componentes!.find((c) => c.modelo === 'Vaso antigo')).toBeDefined();
    expect(r.componentes!.filter((c) => c.modelo === 'Vaso Ravena · 38')).toHaveLength(2);
  });

  it('lote de escada: as escadas sem modelo do mesmo tipo (a rampa não)', () => {
    const m = banheiros();
    const p: PropriedadesDeEscada = { familia: 'ESCADA', tipo: 'ESCADA', larguraMm: 1100, alvoEspelhoMm: 180 };
    const peca = { familia: 'ESCADA' as const, id: m.stairs![0].id };
    expect(comandosParaAplicarATodas(m, peca, 'E1', p)).toHaveLength(1);
    expect(quantasSemModelo(m, peca)).toBe(1);
  });

  it('sementes: um modelo por tipo, com as medidas do catálogo; sem conjunto nem Outro', () => {
    const nomes = faltamSementes([]).filter((s) => s.propriedades.familia === 'COMPONENTE').map((s) => s.nome);
    expect(nomes).toContain('Vaso sanitário 40×65');
    expect(nomes.some((n) => /^Conjunto|^Outro/.test(n))).toBe(false);
    const evap = faltamSementes([]).find((s) => s.nome.startsWith('Evaporadora'))!;
    expect(evap.propriedades).toMatchObject({ familia: 'COMPONENTE', tipoId: 'EVAPORADORA', cotaMm: 2200 });
  });
});

// Frente 3c, pequenos (12/12/2026): o modelo do cadastro pode trazer uma parte que o tipo não tem (linha antiga, editada à
// mão ou de outro tipo). Aplicar ignora essa parte — antes o kernel recusava o comando inteiro ("Parte sem material").
describe('modelo com parte que o tipo não tem', () => {
  it('componente: só as partes do tipo vão para a peça, e o comando é aceito', () => {
    const m0 = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const m = applyCommand(m0, { type: 'AddComponente', levelId: m0.levels[0].id, tipoId: 'VASO', at: point(0, 0) }).model;
    const c = m.componentes![0];
    const cmd = comandoDoModelo({ familia: 'COMPONENTE', id: c.id, tipoId: 'VASO' }, 'Vaso branco', {
      familia: 'COMPONENTE',
      tipoId: 'VASO',
      familiaDoComponente: c.familia,
      larguraMm: c.larguraMm,
      profundidadeMm: c.profundidadeMm,
      alturaMm: c.alturaMm,
      materiais: { CORPO: 'LOUCA', FRENTE: 'MDF', ASSENTO: 'PLAST' } as Record<string, string>,
    });
    expect(applyCommand(m, cmd).model.componentes![0].materiais).toEqual({ CORPO: 'LOUCA', ASSENTO: 'PLAST' });
  });

  it('escada: parte de componente no modelo da escada é ignorada', () => {
    const m0 = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const m = applyCommand(m0, { type: 'AddEscada', levelId: m0.levels[0].id, tipo: 'ESCADA', pontos: [point(0, 0), point(4200, 0)], larguraMm: 1200, alvoEspelhoMm: 175 }).model;
    const e = m.stairs![0];
    const cmd = comandoDoModelo({ familia: 'ESCADA', id: e.id }, 'Escada granito', {
      familia: 'ESCADA',
      tipo: 'ESCADA',
      larguraMm: 1200,
      alvoEspelhoMm: 175,
      materiais: { DEGRAU: 'GRANITO', CORPO: 'X' } as Record<string, string>,
    });
    expect(applyCommand(m, cmd).model.stairs![0].materiais).toEqual({ DEGRAU: 'GRANITO' });
  });
});
