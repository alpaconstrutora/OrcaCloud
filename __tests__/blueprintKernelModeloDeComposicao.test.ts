/**
 * MODELOS DE PAREDE E DE TODA COMPOSIÇÃO EM CAMADAS (13/12/2026,
 * `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`) — o kernel.
 *
 * A peça guarda o NOME do modelo (como guarda-corpo, muro, escada e componente): parede, peça estrutural (e o material
 * do pilar/viga/fundação), água de cobertura, piso e forro do ambiente. O acabamento de parede é POR AMBIENTE (decisão
 * do usuário): declarado na etiqueta (`acabamentos.parede`) e, quando se quer recortar, em TRECHOS
 * (`TrechoDeRevestimento`). Sem nada disso, o hash é o de antes.
 */
import { describe, expect, it } from 'vitest';
import { POLITICA_PADRAO, applyBatch, applyCommand, computeQuantities, emptyModel, point, type AcabamentosDoAmbiente, type BlueprintModel, type CamadaParede, type Command } from '../utils/blueprintKernel';
import { canonicalPayload, modelFromCanonicalPayload, parseCanonicalPayload, snapshotHash } from '../utils/blueprintKernel/canonical';

const relido = (m: BlueprintModel) => modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(m)));

const CAMADAS: CamadaParede[] = [
  { espessuraMm: 25, itemCode: 'REB', descricao: 'Reboco', funcao: 'REVESTIMENTO' },
  { espessuraMm: 140, itemCode: 'BLC14', descricao: 'Bloco cerâmico 14', funcao: 'VEDACAO' },
  { espessuraMm: 5, itemCode: 'CHP', descricao: 'Chapisco', funcao: 'REVESTIMENTO' },
];
const PINTURA: CamadaParede[] = [{ espessuraMm: 1, itemCode: 'PINT', descricao: 'Pintura acrílica', funcao: 'ACABAMENTO' }];
const CERAMICA: CamadaParede[] = [
  { espessuraMm: 5, itemCode: 'ARG', descricao: 'Argamassa colante', funcao: 'REVESTIMENTO' },
  { espessuraMm: 8, itemCode: 'CER', descricao: 'Cerâmica', funcao: 'ACABAMENTO' },
];

/** O `code` do KernelError lançado (a mensagem é para gente; o código é o contrato). */
function codigoDoErro(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return undefined;
}

function nivel() {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return { m, t: m.levels[0].id };
}

/** Sala 4 × 3 m (eixos), paredes de 150, porta 80 × 210 na sul e janela 120 × 100 (peitoril 100) na norte. */
function sala() {
  const { m: m0, t } = nivel();
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  let m = applyBatch(m0, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
  const sul = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
  const norte = m.walls.find((x) => x.a.y === 3000 && x.b.y === 3000)!;
  m = applyBatch(m, [
    { type: 'AddOpening', wallId: sul.id, kind: 'door', offsetMm: 1000, widthMm: 800, heightMm: 2100, sillMm: 0 },
    { type: 'AddOpening', wallId: norte.id, kind: 'window', offsetMm: 1400, widthMm: 1200, heightMm: 1000, sillMm: 1000 },
  ]).model;
  return { m, t, spaceId: m.spaces[0].id, sul, norte };
}

describe('parede com modelo', () => {
  it('nasce com camadas e modelo aparado; sem modelo a chave não existe e o hash é o de antes', () => {
    const { m, t } = nivel();
    const com = applyCommand(m, { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 100, heightMm: 2800, camadas: CAMADAS, modelo: '  Alvenaria 14 — externa ' }).model;
    const sem = applyCommand(m, { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 100, heightMm: 2800, camadas: CAMADAS }).model;
    expect(com.walls[0].modelo).toBe('Alvenaria 14 — externa');
    expect(com.walls[0].thicknessMm).toBe(170);
    expect('modelo' in sem.walls[0]).toBe(false);
    expect(snapshotHash(com)).not.toBe(snapshotHash(sem));
    const limpo = applyCommand(com, { type: 'SetWallLayers', wallId: com.walls[0].id, camadas: CAMADAS, modelo: null }).model;
    expect(snapshotHash(limpo)).toBe(snapshotHash(sem));
  });

  it('SetWallLayers grava camadas e modelo num comando; `modelo` ausente não mexe no nome; camadas null tira o modelo junto', () => {
    const { m, t } = nivel();
    let r = applyCommand(m, { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    const id = r.walls[0].id;
    r = applyCommand(r, { type: 'SetWallLayers', wallId: id, camadas: CAMADAS, modelo: 'Alv 14' }).model;
    expect(r.walls[0]).toMatchObject({ modelo: 'Alv 14', thicknessMm: 170 });
    r = applyCommand(r, { type: 'SetWallLayers', wallId: id, camadas: [...CAMADAS].reverse() }).model;
    expect(r.walls[0].modelo).toBe('Alv 14');
    r = applyCommand(r, { type: 'SetWallLayers', wallId: id, camadas: null }).model;
    expect('modelo' in r.walls[0]).toBe(false);
    expect(r.walls[0].thicknessMm).toBe(170);
  });

  it('modelo sem camadas é recusado (BAD_WALL_MODEL)', () => {
    const { m, t } = nivel();
    expect(() => applyCommand(m, { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800, modelo: 'Alv 14' })).toThrow(/BAD_WALL_MODEL|modelo/);
  });

  it('FlipWallLayers inverte a ordem sem mover a parede nem mudar a espessura; o modelo fica; parede homogênea recusa', () => {
    const { m, t } = nivel();
    const r = applyCommand(m, { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800, camadas: CAMADAS, modelo: 'Alv 14', alinhamento: 'ESQUERDA' }).model;
    const w0 = r.walls[0];
    const v = applyCommand(r, { type: 'FlipWallLayers', wallId: w0.id }).model.walls[0];
    expect(v.camadas!.map((c) => c.itemCode)).toEqual(['CHP', 'BLC14', 'REB']);
    expect([v.a, v.b, v.thicknessMm, v.alinhamento, v.modelo]).toEqual([w0.a, w0.b, 170, 'ESQUERDA', 'Alv 14']);
    const homog = applyCommand(m, { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    expect(() => applyCommand(homog, { type: 'FlipWallLayers', wallId: homog.walls[0].id })).toThrow(/NO_LAYERS|camadas/);
  });

  it('o modelo atravessa o canônico, a divisão e a duplicação do pavimento', () => {
    const { m, t } = nivel();
    const r = applyCommand(m, { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800, camadas: CAMADAS, modelo: 'Alv 14' }).model;
    expect(relido(r).walls[0].modelo).toBe('Alv 14');
    expect(snapshotHash(relido(r))).toBe(snapshotHash(r));
    const dividido = applyCommand(r, { type: 'SplitWall', wallId: r.walls[0].id, at: point(2000, 0) }).model;
    expect(dividido.walls.map((w) => w.modelo)).toEqual(['Alv 14', 'Alv 14']);
    const dup = applyCommand(r, { type: 'DuplicateLevel', levelId: t, novoNome: 'Superior', elevationMm: 2800 }).model;
    expect(dup.walls.map((w) => w.modelo)).toEqual(['Alv 14', 'Alv 14']);
  });
});

describe('estrutura e cobertura com modelo', () => {
  it('pilar guarda modelo e o material da peça; null/vazio limpa; o canônico leva; sem eles, o hash de antes', () => {
    const { m, t } = nivel();
    const add = (extra: Partial<Extract<Command, { type: 'AddStructural' }>>): BlueprintModel =>
      applyCommand(m, { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [point(0, 0)], larguraMm: 200, profundidadeMm: 400, alturaMm: 2800, ...extra } as Command).model;
    const com = add({ modelo: ' Pilar 20×40 ', itemCode: ' C30 ', descricao: ' Concreto fck 30 ' });
    const sem = add({});
    expect(com.structures[0]).toMatchObject({ modelo: 'Pilar 20×40', itemCode: 'C30', descricao: 'Concreto fck 30' });
    for (const k of ['modelo', 'itemCode', 'descricao']) expect(k in sem.structures[0]).toBe(false);
    expect(relido(com).structures[0]).toMatchObject({ modelo: 'Pilar 20×40', itemCode: 'C30', descricao: 'Concreto fck 30' });
    const limpo = applyCommand(com, { type: 'SetStructuralProps', structuralId: com.structures[0].id, modelo: null, itemCode: '', descricao: null }).model;
    expect(snapshotHash(limpo)).toBe(snapshotHash(sem));
  });

  it('água guarda o modelo da cobertura', () => {
    const { m, t } = nivel();
    const r = applyCommand(m, { type: 'AddAgua', levelId: t, pontos: [point(0, 0), point(4000, 0), point(4000, 3000), point(0, 3000)], inclinacaoPct: 30, modelo: 'Telha cerâmica' }).model;
    expect(r.roofs[0].modelo).toBe('Telha cerâmica');
    expect(relido(r).roofs[0].modelo).toBe('Telha cerâmica');
    const s = applyCommand(r, { type: 'SetAguaProps', aguaId: r.roofs[0].id, modelo: null }).model;
    expect('modelo' in s.roofs[0]).toBe(false);
  });
});

describe('acabamentos do ambiente: modelos e revestimento de parede', () => {
  const ACAB: AcabamentosDoAmbiente = {
    piso: [{ espessuraMm: 10, itemCode: 'PORC', descricao: 'Porcelanato', funcao: 'ACABAMENTO' }],
    modeloDoPiso: 'Porcelanato 60',
    parede: { camadas: CERAMICA, baseMm: 0, topoMm: 1500, modelo: 'Barrado cerâmico' },
  };

  it('a etiqueta guarda o modelo do piso e o revestimento de parede; o canônico leva; modelo sem a composição é recusado', () => {
    const { m, spaceId } = sala();
    const r = applyCommand(m, { type: 'NameSpace', spaceId, name: 'Banheiro', acabamentos: ACAB }).model;
    expect(r.labels[0].acabamentos).toMatchObject({ modeloDoPiso: 'Porcelanato 60', parede: { baseMm: 0, topoMm: 1500, modelo: 'Barrado cerâmico' } });
    expect(relido(r).labels[0].acabamentos).toEqual(r.labels[0].acabamentos);
    expect(codigoDoErro(() => applyCommand(m, { type: 'NameSpace', spaceId, name: 'X', acabamentos: { modeloDoPiso: 'P' } }))).toBe('BAD_FINISH');
    expect(codigoDoErro(() => applyCommand(m, { type: 'NameSpace', spaceId, name: 'X', acabamentos: { parede: { camadas: [], baseMm: 0, topoMm: null } } }))).toBe('BAD_FINISH');
    expect(codigoDoErro(() => applyCommand(m, { type: 'NameSpace', spaceId, name: 'X', acabamentos: { parede: { camadas: PINTURA, baseMm: 1500, topoMm: 1000 } } }))).toBe('BAD_FINISH');
  });

  it('revestimento declarado vira m² por material: (perímetro − sem parede) × altura − vãos que cruzam a faixa', () => {
    const { m, spaceId } = sala();
    const ateOTeto = applyCommand(m, { type: 'NameSpace', spaceId, name: 'Sala', acabamentos: { parede: { camadas: PINTURA, baseMm: 0, topoMm: null } } }).model;
    const q = computeQuantities(ateOTeto, POLITICA_PADRAO);
    const amb = q.ambientes[0];
    // quant-1.32.0: o revestimento anda pela FACE INTERNA — eixo menos 4 cantos × 0,15.
    const perimetro = amb.perimetroEixoM - 0.6;
    // Pé-direito 2,80: porta 0,80 × 2,10 e janela 1,20 × 1,00 descontadas inteiras.
    const esperado = perimetro * 2.8 - 0.8 * 2.1 - 1.2 * 1.0;
    const linha = q.totais.porAcabamento.find((x) => x.escopo === 'REVESTIMENTO' && x.itemCode === 'PINT')!;
    expect(linha.areaM2).toBeCloseTo(esperado, 3);
    expect(linha.volumeM3).toBeCloseTo(esperado * 0.001, 5);
    // Barrado de 1,50: a porta desconta 1,50 de altura, a janela (1,00–2,00) só 0,50.
    const barrado = applyCommand(m, { type: 'NameSpace', spaceId, name: 'Sala', acabamentos: { parede: { camadas: CERAMICA, baseMm: 0, topoMm: 1500 } } }).model;
    const cer = computeQuantities(barrado, POLITICA_PADRAO).totais.porAcabamento.find((x) => x.escopo === 'REVESTIMENTO' && x.itemCode === 'CER')!;
    expect(cer.areaM2).toBeCloseTo(perimetro * 1.5 - 0.8 * 1.5 - 1.2 * 0.5, 3);
  });
});

describe('trecho de revestimento', () => {
  it('Add/Set/Move/Delete; invariantes recusam polilinha curta, faixa invertida e camadas vazias; o canônico leva', () => {
    const { m, t } = sala();
    const r = applyCommand(m, { type: 'AddRevestimento', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], baseMm: 0, topoMm: 1500, camadas: CERAMICA, modelo: 'Barrado' }).model;
    const tr = r.revestimentos![0];
    expect(tr).toMatchObject({ baseMm: 0, topoMm: 1500, modelo: 'Barrado' });
    expect(relido(r).revestimentos![0]).toMatchObject({ baseMm: 0, topoMm: 1500, modelo: 'Barrado', pontos: [point(0, 3000), point(4000, 3000)] });
    const s = applyCommand(r, { type: 'SetRevestimentoProps', revestimentoId: tr.id, topoMm: null, camadas: PINTURA, modelo: null }).model.revestimentos![0];
    expect(s.topoMm).toBeNull();
    expect('modelo' in s).toBe(false);
    const mv = applyCommand(r, { type: 'MoveRevestimento', revestimentoId: tr.id, dx: 10, dy: -10 }).model.revestimentos![0];
    expect(mv.pontos[0]).toEqual(point(10, 2990));
    expect(applyCommand(r, { type: 'DeleteRevestimento', revestimentoId: tr.id }).model.revestimentos).toEqual([]);
    expect(() => applyCommand(m, { type: 'AddRevestimento', levelId: t, pontos: [point(0, 0)], camadas: PINTURA })).toThrow(/BAD_WALL_FINISH|revestimento/i);
    expect(() => applyCommand(m, { type: 'AddRevestimento', levelId: t, pontos: [point(0, 0), point(100, 0)], baseMm: 1500, topoMm: 1000, camadas: PINTURA })).toThrow(/BAD_WALL_FINISH|revestimento/i);
    expect(() => applyCommand(m, { type: 'AddRevestimento', levelId: t, pontos: [point(0, 0), point(100, 0)], camadas: [] })).toThrow(/BAD_WALL_FINISH|revestimento/i);
  });

  it('o trecho mede comprimento × faixa − o vão da parede sob ele; o ambiente com trecho deixa de usar o derivado', () => {
    const { m, t, spaceId } = sala();
    const declarado = applyCommand(m, { type: 'NameSpace', spaceId, name: 'Cozinha', acabamentos: { parede: { camadas: PINTURA, baseMm: 0, topoMm: null } } }).model;
    const uid = declarado.labels[0].uid;
    // Azulejo só na parede norte (a da janela), do piso a 1,50: 4,00 × 1,50 − 1,20 × 0,50.
    const r = applyCommand(declarado, { type: 'AddRevestimento', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], baseMm: 0, topoMm: 1500, camadas: CERAMICA, spaceUid: uid }).model;
    const q = computeQuantities(r, POLITICA_PADRAO);
    expect(q.revestimentos[0].areaM2).toBeCloseTo(4 * 1.5 - 1.2 * 0.5, 3);
    const cer = q.totais.porAcabamento.find((x) => x.escopo === 'REVESTIMENTO' && x.itemCode === 'CER')!;
    expect(cer.areaM2).toBeCloseTo(4 * 1.5 - 1.2 * 0.5, 3);
    // O ambiente tem trecho: a pintura derivada sai (o trecho é o que se desenhou).
    expect(q.totais.porAcabamento.find((x) => x.escopo === 'REVESTIMENTO' && x.itemCode === 'PINT')).toBeUndefined();
    // Até o teto (topo null): a altura da parede sob o trecho, menos nada (sem forro).
    const teto = applyCommand(r, { type: 'SetRevestimentoProps', revestimentoId: r.revestimentos![0].id, topoMm: null }).model;
    expect(computeQuantities(teto, POLITICA_PADRAO).revestimentos[0].areaM2).toBeCloseTo(4 * 2.8 - 1.2 * 1.0, 3);
  });

  it('excluir o pavimento leva os trechos; duplicar copia', () => {
    const { m, t } = sala();
    const r = applyCommand(m, { type: 'AddRevestimento', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], camadas: PINTURA }).model;
    expect(applyCommand(r, { type: 'DuplicateLevel', levelId: t, novoNome: 'Superior', elevationMm: 2800 }).model.revestimentos).toHaveLength(2);
    const outro = applyCommand(r, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    expect(applyCommand(outro, { type: 'RemoveLevel', levelId: t }).model.revestimentos).toEqual([]);
  });
});
