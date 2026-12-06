import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, MAX_NUMERO_DE_UNIDADE, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { andarSugerido, andaresDaTorre, comandosDasUnidades, linhasParaTrazer, numeroUnicoDaUnidade } from '../utils/blueprintTrazerUnidades';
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
    expect(l.existente).toEqual({ id: model.unidades![0].id, uid, numero: 'A-101' });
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
