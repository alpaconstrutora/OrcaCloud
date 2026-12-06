import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, MAX_NUMERO_DE_UNIDADE, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { unidadesDoPredio } from '../utils/blueprintUnidadesDoPredio';
import { andarSugerido, andaresDaTorre, comandosDasUnidades, linhasParaTrazer, numeroUnicoDaUnidade, torreSugerida } from '../utils/blueprintTrazerUnidades';
import type { EmpreendimentoFloor, EmpreendimentoTower, EmpreendimentoUnit } from '../types/empreendimento';

const unidade = (p: Partial<EmpreendimentoUnit> & { id: string; name: string }): EmpreendimentoUnit =>
  ({ tower_id: 't1', status: 'DISPONIVEL', ...p }) as EmpreendimentoUnit;
const torre = (units: EmpreendimentoUnit[]): EmpreendimentoTower => ({ id: 't1', empreendimento_id: 'e1', name: 'Torre A', units }) as EmpreendimentoTower;
const pavimento = (p: Partial<EmpreendimentoFloor> & { floor_number: number; name: string }): EmpreendimentoFloor =>
  ({ id: `f${p.floor_number}`, tower_id: 't1', tipo: 'TIPO', repeat_count: 1, sort_order: 0, ...p }) as EmpreendimentoFloor;

const comUnidades = (...numeros: string[]): BlueprintModel =>
  applyBatch(
    emptyModel(),
    numeros.map((numero): Command => ({ type: 'AddUnidade', numero })),
  ).model;

describe('numeroUnicoDaUnidade (a regra do estudo do Empreendimento, compartilhada)', () => {
  it('mantém o nome que cabe e não se repete', () => {
    expect(numeroUnicoDaUnidade('101', new Set())).toBe('101');
  });
  it('corta em 16 caracteres', () => {
    const n = numeroUnicoDaUnidade('Apartamento 1001 Bloco B', new Set());
    expect(n.length).toBeLessThanOrEqual(MAX_NUMERO_DE_UNIDADE);
    expect(n).toBe('Apartamento 1001');
  });
  it('repetido ganha -2, -3… sem passar de 16', () => {
    expect(numeroUnicoDaUnidade('101', new Set(['101']))).toBe('101-2');
    expect(numeroUnicoDaUnidade('101', new Set(['101', '101-2']))).toBe('101-3');
    const longo = numeroUnicoDaUnidade('Apartamento 1001', new Set(['Apartamento 1001']));
    expect(longo).toBe('Apartamento 10-2');
  });
});

describe('andaresDaTorre', () => {
  it('os andares das unidades, em ordem, com o nome do cadastro de pavimentos (repetição incluída)', () => {
    const t = torre([unidade({ id: 'a', name: '201', floor: 2 }), unidade({ id: 'b', name: '1', floor: 0 }), unidade({ id: 'c', name: '101', floor: 1 })]);
    const pav = [pavimento({ floor_number: 0, name: 'Térreo comercial' }), pavimento({ floor_number: 1, name: 'Tipo', repeat_count: 5 })];
    expect(andaresDaTorre(t, pav)).toEqual([
      { andar: 0, nome: 'Térreo comercial' },
      { andar: 1, nome: 'Tipo 1' },
      { andar: 2, nome: 'Tipo 2' },
    ]);
  });
  it('sem cadastro: o rótulo do andar; sem andar na unidade: "Sem andar", por último', () => {
    const t = torre([unidade({ id: 'a', name: 'Loja', floor: undefined }), unidade({ id: 'b', name: '101', floor: 1 }), unidade({ id: 'c', name: 'G1', floor: -1 })]);
    expect(andaresDaTorre(t, [])).toEqual([
      { andar: -1, nome: 'Subsolo 1' },
      { andar: 1, nome: 'Pavimento 1' },
      { andar: null, nome: 'Sem andar' },
    ]);
  });
});

describe('andarSugerido — pelo nome do pavimento ativo da Planta', () => {
  const andares = [
    { andar: 0, nome: 'Térreo' },
    { andar: 1, nome: 'Tipo 1' },
    { andar: 5, nome: 'Tipo 5' },
  ];
  it('acento não atrapalha: "TERREO" acha o Térreo mesmo quando ele não é o primeiro andar', () => {
    expect(andarSugerido('TERREO', [{ andar: -1, nome: 'Subsolo 1' }, { andar: 0, nome: 'Térreo' }])).toBe(0);
    expect(andarSugerido('Térreo comercial', [{ andar: -1, nome: 'Subsolo 1' }, { andar: 0, nome: 'Lojas' }])).toBe(0);
  });
  it('nome igual (sem caixa nem acento) primeiro', () => {
    expect(andarSugerido('tipo 5', andares)).toBe(5);
    expect(andarSugerido('TERREO', andares)).toBe(0);
  });
  it('senão, o número do nome ("5º pavimento", "Pavimento 5")', () => {
    expect(andarSugerido('5º pavimento', andares)).toBe(5);
    expect(andarSugerido('Pavimento 1', andares)).toBe(1);
  });
  it('sem casar: o primeiro andar', () => {
    expect(andarSugerido('Planta 05/12/2026', andares)).toBe(0);
    expect(andarSugerido(null, andares)).toBe(0);
    expect(andarSugerido('x', [])).toBeUndefined();
  });
});

describe('linhasParaTrazer / comandosDasUnidades', () => {
  it('nova: número único no estudo; tipologia segue', () => {
    const model = comUnidades('101');
    const linhas = linhasParaTrazer([unidade({ id: 'u1', name: '101', typology: '2 dorm.' }), unidade({ id: 'u2', name: '102', typology: 'Studio' })], model);
    expect(linhas.map((l) => [l.unitId, l.numero, l.existente?.numero ?? null])).toEqual([
      ['u1', '101', '101'],
      ['u2', '102', null],
    ]);
    expect(comandosDasUnidades(linhas)).toEqual([{ type: 'AddUnidade', numero: '102', tipologia: 'Studio' }]);
  });
  it('já ligada pela chave gravada conta como existente, mesmo com outro número', () => {
    const model = comUnidades('A-101');
    const uid = model.unidades![0].uid;
    const [l] = linhasParaTrazer([unidade({ id: 'u1', name: '101', blueprint_unidade_chave: uid })], model);
    expect(l.existente).toEqual({ chave: uid, numero: 'A-101', derivada: false });
    expect(comandosDasUnidades([l])).toEqual([]);
  });
  it('dois nomes que cortam igual não se chocam entre si', () => {
    const linhas = linhasParaTrazer(
      [unidade({ id: 'u1', name: 'Apartamento 1001 A' }), unidade({ id: 'u2', name: 'Apartamento 1001 B' })],
      emptyModel(),
    );
    expect(linhas.map((l) => l.numero)).toEqual(['Apartamento 1001', 'Apartamento 10-2']);
    // O lote inteiro passa no kernel (número único, ≤ 16).
    expect(() => applyBatch(emptyModel(), comandosDasUnidades(linhas))).not.toThrow();
  });
  it('idempotente: trazer de novo o mesmo andar não cria nada', () => {
    const unidades = [unidade({ id: 'u1', name: '101' }), unidade({ id: 'u2', name: '102' })];
    const depois = applyBatch(emptyModel(), comandosDasUnidades(linhasParaTrazer(unidades, emptyModel()))).model;
    expect(comandosDasUnidades(linhasParaTrazer(unidades, depois))).toEqual([]);
  });
  it('sem nome: "Unidade" + posição', () => {
    const [l] = linhasParaTrazer([unidade({ id: 'u1', name: '  ' })], emptyModel());
    expect(l.numero).toBe('Unidade 1');
  });
});

// ── revisão de 06/12/2026 ─────────────────────────────────────────────────────────────────────────────
/** Unidade 101 com um cômodo no "Tipo" e o pavimento "2" vinculado a ele: a 101 do 2º é DERIVADA (chave uid:levelUid). */
function predioComTipo(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const tipo = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: tipo, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
  m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
  m = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [m.labels[0].id] }).model;
  return applyCommand(m, { type: 'AddLevel', name: '2', elevationMm: 3000, defaultHeightMm: 2800, tipoDeId: tipo }).model;
}

describe('linhasParaTrazer — pavimento-tipo (C1): a unidade derivada já existe', () => {
  it('pelo número da derivada: não cria, e liga com a chave do prédio (uid:levelUid)', () => {
    const m = predioComTipo();
    const derivada = unidadesDoPredio(m).unidades.find((u) => u.derivada)!;
    const [l] = linhasParaTrazer([unidade({ id: 'e2', name: derivada.numero })], m);
    expect(l.existente).toEqual({ chave: derivada.chave, numero: derivada.numero, derivada: true });
    expect(comandosDasUnidades([l])).toEqual([]);
  });
  it('pela chave gravada da derivada (devolução já aprovada): continua existente, não religa', () => {
    const m = predioComTipo();
    const derivada = unidadesDoPredio(m).unidades.find((u) => u.derivada)!;
    const [l] = linhasParaTrazer([unidade({ id: 'e2', name: 'Apto 2', blueprint_unidade_chave: derivada.chave })], m);
    expect(l.existente?.chave).toBe(derivada.chave);
    expect(l.chaveGravada).toBe(derivada.chave);
  });
  it('número novo nunca repete o de uma derivada', () => {
    const m = predioComTipo();
    const derivada = unidadesDoPredio(m).unidades.find((u) => u.derivada)!;
    const todas = [unidade({ id: 'a', name: derivada.numero }), unidade({ id: 'b', name: derivada.numero, tower_id: 't2' })];
    const linhas = linhasParaTrazer([todas[1]], m, todas);
    expect(linhas[0].existente).toBeNull();
    expect(linhas[0].numero).not.toBe(derivada.numero);
  });
});

describe('linhasParaTrazer — mesmo nome em torres diferentes (I1)', () => {
  it('101 da Torre B não casa com a 101 já ligada à Torre A: entra como 101-2', () => {
    const m = comUnidades('101');
    const uid = m.unidades![0].uid;
    const a = unidade({ id: 'a101', name: '101', blueprint_unidade_chave: uid });
    const b = unidade({ id: 'b101', name: '101', tower_id: 't2' });
    const [l] = linhasParaTrazer([b], m, [a, b]);
    expect(l.existente).toBeNull();
    expect(l.numero).toBe('101-2');
  });
  it('nome repetido no Empreendimento: sem palpite pelo número, mesmo sem chave gravada', () => {
    const m = comUnidades('101');
    const a = unidade({ id: 'a101', name: '101' });
    const b = unidade({ id: 'b101', name: '101', tower_id: 't2' });
    expect(linhasParaTrazer([a], m, [a, b])[0].existente).toBeNull();
  });
  it('nome único e chave livre: casa pelo número (e será ligada)', () => {
    const m = comUnidades('101');
    const a = unidade({ id: 'a101', name: '101' });
    expect(linhasParaTrazer([a], m, [a])[0].existente?.chave).toBe(m.unidades![0].uid);
  });
  it('a unidade da Planta já é de OUTRA unidade do Empreendimento: não casa pelo número', () => {
    const m = comUnidades('101');
    const outra = unidade({ id: 'x', name: 'Loja', blueprint_unidade_chave: m.unidades![0].uid });
    const a = unidade({ id: 'a101', name: '101' });
    expect(linhasParaTrazer([a], m, [a, outra])[0].existente).toBeNull();
  });
});

// 07/12/2026: subsolo escrito do jeito da obra ("SS1", "1º Subsolo") e prédio de várias torres.
describe('andarSugerido — subsolos', () => {
  const andares = [
    { andar: -2, nome: '2º Subsolo' },
    { andar: -1, nome: '1º Subsolo' },
    { andar: 0, nome: 'Térreo' },
    { andar: 1, nome: 'Tipo 1' },
  ];
  it('"SS1", "SS 2", "SS-1"', () => {
    expect(andarSugerido('SS1', andares)).toBe(-1);
    expect(andarSugerido('Planta SS 2', andares)).toBe(-2);
    expect(andarSugerido('ss-1 garagem', andares)).toBe(-1);
  });
  it('número antes: "1º Subsolo", "2° subsolo", "2o Subsolo"', () => {
    expect(andarSugerido('Garagem 1º Subsolo', andares)).toBe(-1);
    expect(andarSugerido('2° subsolo', andares)).toBe(-2);
    expect(andarSugerido('2o Subsolo', andares)).toBe(-2);
  });
  it('"Subsolo" sem número é o primeiro subsolo', () => {
    expect(andarSugerido('Subsolo', [{ andar: -2, nome: 'Garagem 2' }, { andar: -1, nome: 'Garagem 1' }, { andar: 0, nome: 'Térreo' }])).toBe(-1);
  });
  it('número de torre antes de "Subsolo" não é o andar: "Torre 3 Subsolo" é o 1º subsolo; "Térreo/Subsolo" é o térreo', () => {
    const comTerceiro = [{ andar: -3, nome: '3º Subsolo' }, ...andares];
    expect(andarSugerido('Torre 3 Subsolo', comTerceiro)).toBe(-1);
    expect(andarSugerido('Térreo/Subsolo', andares)).toBe(0);
  });
  it('"Subsolo 1" continua valendo', () => {
    expect(andarSugerido('Subsolo 2', andares)).toBe(-2);
  });
});

describe('torreSugerida — prédio de várias torres', () => {
  const t = (id: string, name: string, units: EmpreendimentoUnit[] = []) => ({ id, empreendimento_id: 'e1', name, units }) as EmpreendimentoTower;
  const vazio = emptyModel();

  it('a torre das unidades já ligadas a este estudo vence', () => {
    const m = comUnidades('101', '102');
    const [a, b] = unidadesDoPredio(m).unidades;
    const torres = [t('tA', 'Torre A', [unidade({ id: 'x', name: '101' })]), t('tB', 'Torre B', [unidade({ id: 'y', name: '101', blueprint_unidade_chave: a.chave }), unidade({ id: 'z', name: '102', blueprint_unidade_chave: b.chave })])];
    expect(torreSugerida(torres, 'Tipo', m)).toBe('tB');
  });
  it('sem ligação: a torre citada no nome do pavimento', () => {
    expect(torreSugerida([t('tA', 'Torre A'), t('tB', 'Torre B')], 'Tipo - Torre B', vazio)).toBe('tB');
    expect(torreSugerida([t('tA', 'Bloco 1'), t('tB', 'Bloco 2')], 'bloco 2 tipo', vazio)).toBe('tB');
  });
  it('torre de nome curto ("B") só conta com "torre"/"bloco" antes — "Planta baixa" não é a B', () => {
    expect(torreSugerida([t('tA', 'A'), t('tB', 'B')], 'Pavimento tipo torre B', vazio)).toBe('tB');
    expect(torreSugerida([t('tA', 'A'), t('tB', 'B')], 'Planta b tipo', vazio)).toBe('tA');
  });
  it('o nome do pavimento vence as ligadas: estudo com a Torre A já trazida, pavimento "Torre B · Tipo" abre na B', () => {
    const m = comUnidades('101');
    const [a] = unidadesDoPredio(m).unidades;
    const torres = [t('tA', 'Torre A', [unidade({ id: 'x', name: '101', blueprint_unidade_chave: a.chave })]), t('tB', 'Torre B')];
    expect(torreSugerida(torres, 'Torre B · Tipo', m)).toBe('tB');
    expect(torreSugerida(torres, 'Tipo', m)).toBe('tA');
  });
  it('o formato do estudo gerado pelo Empreendimento: "A · Pavimento 3" (nome curto sem "torre")', () => {
    expect(torreSugerida([t('tA', 'A'), t('tB', 'B')], 'B · Pavimento 3', vazio)).toBe('tB');
  });
  it('nada indica: a primeira; sem torres: nenhuma', () => {
    expect(torreSugerida([t('tA', 'Torre A'), t('tB', 'Torre B')], 'Tipo', vazio)).toBe('tA');
    expect(torreSugerida([], 'Tipo', vazio)).toBeUndefined();
  });
});
