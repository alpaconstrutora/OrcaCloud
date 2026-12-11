/**
 * MÓVEIS, LOUÇAS E ESCADAS COM MODELO (frente 3c, kernel 0.120.0, 11/12/2026 —
 * `docs/planos/2026-12-11-componentes-com-modelo.md`). O componente guarda o NOME do modelo e o item de orçamento; o tipo
 * `OUTRO` (genérico) declara na peça o ponto que pede; a escada guarda o nome do modelo. Ausentes = o hash de antes.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, fichaDaPeca, point, pontoHidraulicoDoComponente, CATALOGO_DE_COMPONENTES, type BlueprintModel } from '../utils/blueprintKernel';
import { canonicalPayload, modelFromCanonicalPayload, parseCanonicalPayload, snapshotHash } from '../utils/blueprintKernel/canonical';

function base(): { m: BlueprintModel; t: string; s: string } {
  const m = applyBatch(emptyModel(), [
    { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 },
    { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 },
  ]).model;
  return { m, t: m.levels[0].id, s: m.levels[1].id };
}

const relido = (m: BlueprintModel) => modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(m)));

describe('componente com modelo e item (0.120.0)', () => {
  it('nasce com modelo, item e descrição aparados; sem eles, as chaves não existem', () => {
    const { m, t } = base();
    const r = applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), modelo: '  Vaso Ravena · 40 ', itemCode: ' 86888 ', descricao: ' Bacia ' },
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(2000, 0) },
    ]).model;
    const [a, b] = r.componentes!;
    expect(a.modelo).toBe('Vaso Ravena · 40');
    expect(a.itemCode).toBe('86888');
    expect(a.descricao).toBe('Bacia');
    for (const k of ['modelo', 'itemCode', 'descricao', 'ligaAoPonto', 'ligaAoPontoEletrico']) expect(k in b).toBe(false);
  });

  it('sem os campos novos, o hash é o de antes', () => {
    const { m, t } = base();
    const com = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), modelo: 'Vaso R', itemCode: 'X' }).model;
    const sem = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0) }).model;
    const limpo = applyCommand(com, { type: 'SetComponenteProps', componenteId: com.componentes![0].id, modelo: null, itemCode: '', descricao: null }).model;
    expect(snapshotHash(limpo)).toBe(snapshotHash(sem));
    expect(snapshotHash(com)).not.toBe(snapshotHash(sem));
    for (const k of ['modelo', 'itemCode', 'descricao']) expect(k in limpo.componentes![0]).toBe(false);
  });

  it('OUTRO aceita o ponto que pede; outro tipo recusa (BAD_COMPONENT)', () => {
    const { m, t } = base();
    const r = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'OUTRO', at: point(0, 0), ligaAoPonto: 'CHUVEIRO', ligaAoPontoEletrico: 'TUE' }).model;
    expect(r.componentes![0].ligaAoPonto).toBe('CHUVEIRO');
    expect(r.componentes![0].ligaAoPontoEletrico).toBe('TUE');
    expect(CATALOGO_DE_COMPONENTES.OUTRO).toMatchObject({ rotulo: 'Outro', familia: 'MOBILIARIO', larguraMm: 600, profundidadeMm: 600, alturaMm: 900, simbolo: 'CAIXA' });
    expect(() => applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), ligaAoPonto: 'CHUVEIRO' })).toThrow(/BAD_COMPONENT|Outro/);
    const vaso = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0) }).model;
    expect(() => applyCommand(vaso, { type: 'SetComponenteProps', componenteId: vaso.componentes![0].id, ligaAoPonto: 'CHUVEIRO' })).toThrow(/BAD_COMPONENT|Outro/);
  });

  it('OUTRO com ponto trocado para VASO perde os pontos — a peça nunca fica inválida (Review Focus 1)', () => {
    const { m, t } = base();
    const r = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'OUTRO', at: point(0, 0), ligaAoPonto: 'CHUVEIRO', ligaAoPontoEletrico: 'TUE' }).model;
    const v = applyCommand(r, { type: 'SetComponenteProps', componenteId: r.componentes![0].id, tipoId: 'VASO' }).model;
    expect(v.componentes![0].tipoId).toBe('VASO');
    expect('ligaAoPonto' in v.componentes![0]).toBe(false);
    expect('ligaAoPontoEletrico' in v.componentes![0]).toBe(false);
  });

  it('revisão final, I-1: trocar o tipo da peça tira modelo, item e descrição do tipo anterior (salvo se o comando os trouxer)', () => {
    const { m, t } = base();
    const r = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), modelo: 'Vaso Ravena · 40', itemCode: '86888', descricao: 'Bacia' }).model;
    const id = r.componentes![0].id;
    const lav = applyCommand(r, { type: 'SetComponenteProps', componenteId: id, tipoId: 'LAVATORIO' }).model.componentes![0];
    for (const k of ['modelo', 'itemCode', 'descricao']) expect(k in lav).toBe(false);
    const comNovo = applyCommand(r, { type: 'SetComponenteProps', componenteId: id, tipoId: 'LAVATORIO', modelo: 'Lavatório L', itemCode: 'L1' }).model.componentes![0];
    expect(comNovo).toMatchObject({ modelo: 'Lavatório L', itemCode: 'L1' });
    expect('descricao' in comNovo).toBe(false);
    const mesmoTipo = applyCommand(r, { type: 'SetComponenteProps', componenteId: id, tipoId: 'VASO', larguraMm: 420 }).model.componentes![0];
    expect(mesmoTipo).toMatchObject({ modelo: 'Vaso Ravena · 40', itemCode: '86888' });
  });

  it('fichaDaPeca: a do catálogo, com o ponto declarado do OUTRO', () => {
    expect(fichaDaPeca({ tipoId: 'VASO' })).toEqual(CATALOGO_DE_COMPONENTES.VASO);
    expect(fichaDaPeca({ tipoId: 'OUTRO', ligaAoPonto: 'CHUVEIRO' })).toEqual({ ...CATALOGO_DE_COMPONENTES.OUTRO, ligaAoPonto: 'CHUVEIRO' });
    expect(fichaDaPeca({ tipoId: 'OUTRO' })).toEqual(CATALOGO_DE_COMPONENTES.OUTRO);
  });

  it('o ponto hidráulico do OUTRO é achado pelo tipo que ele declara', () => {
    const { m, t } = base();
    const r = applyBatch(m, [
      { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'Chuveiro', at: point(300, 0), cotaMm: 2100, tipoHidraulico: 'CHUVEIRO' },
      { type: 'AddComponente', levelId: t, tipoId: 'OUTRO', at: point(0, 0), ligaAoPonto: 'CHUVEIRO' },
    ]).model;
    expect(pontoHidraulicoDoComponente(r, r.componentes![0])?.tipoHidraulico).toBe('CHUVEIRO');
  });

  it('ida e volta canônica preserva modelo, item e pontos', () => {
    const { m, t } = base();
    const r = applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), modelo: 'Vaso R', itemCode: 'X', descricao: 'Bacia' },
      { type: 'AddComponente', levelId: t, tipoId: 'OUTRO', at: point(2000, 0), modelo: 'Banheira', ligaAoPonto: 'CHUVEIRO' },
    ]).model;
    const v = relido(r);
    expect(v.componentes!.map((c) => [c.modelo, c.itemCode, c.descricao, c.ligaAoPonto])).toEqual(r.componentes!.map((c) => [c.modelo, c.itemCode, c.descricao, c.ligaAoPonto]));
    expect(snapshotHash(v)).toBe(snapshotHash(r));
  });
});

describe('escada com modelo (0.120.0)', () => {
  it('nasce com o modelo, troca e limpa; sem modelo a chave não existe', () => {
    const { m, t } = base();
    let r = applyBatch(m, [
      { type: 'AddEscada', levelId: t, pontos: [point(0, 0), point(4000, 0)], modelo: ' Escada E1 · 120 ' },
      { type: 'AddEscada', levelId: t, pontos: [point(0, 3000), point(4000, 3000)] },
    ]).model;
    expect(r.stairs![0].modelo).toBe('Escada E1 · 120');
    expect('modelo' in r.stairs![1]).toBe(false);
    r = applyCommand(r, { type: 'SetEscadaProps', escadaId: r.stairs![0].id, modelo: 'Escada E2' }).model;
    expect(r.stairs![0].modelo).toBe('Escada E2');
    expect(relido(r).stairs!.find((e) => e.modelo)?.modelo).toBe('Escada E2');
    r = applyCommand(r, { type: 'SetEscadaProps', escadaId: r.stairs![0].id, modelo: null }).model;
    expect(r.stairs!.some((e) => 'modelo' in e)).toBe(false);
  });

  it('revisão final, I-1: escada virando rampa perde o modelo de escada; o mesmo tipo o mantém', () => {
    const { m, t } = base();
    const r = applyCommand(m, { type: 'AddEscada', levelId: t, pontos: [point(0, 0), point(4000, 0)], modelo: 'E1 · 120' }).model;
    const id = r.stairs![0].id;
    expect('modelo' in applyCommand(r, { type: 'SetEscadaProps', escadaId: id, tipo: 'RAMPA' }).model.stairs![0]).toBe(false);
    expect(applyCommand(r, { type: 'SetEscadaProps', escadaId: id, tipo: 'ESCADA', larguraMm: 1300 }).model.stairs![0].modelo).toBe('E1 · 120');
  });
});

describe('modelo de guarda-corpo, muro e vaga na ida e volta canônica (achado na 3c)', () => {
  it('o nome do modelo volta do payload', () => {
    const { m, t } = base();
    const r = applyBatch(m, [
      { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(3000, 0)], modelo: 'GC vidro' },
      { type: 'AddMuro', levelId: t, pontos: [point(0, 5000), point(5000, 5000)], modelo: 'Muro 2,00' },
      { type: 'AddVaga', levelId: t, at: point(0, 9000), modelo: 'Vaga PCD' },
    ]).model;
    const v = relido(r);
    expect(v.guardaCorpos![0].modelo).toBe('GC vidro');
    expect(v.muros![0].modelo).toBe('Muro 2,00');
    expect(v.vagas![0].modelo).toBe('Vaga PCD');
  });
});
