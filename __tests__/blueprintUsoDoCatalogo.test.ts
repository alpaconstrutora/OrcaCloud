/**
 * O USO DA ORGANIZAÇÃO no ambiente (06/12/2026, kernel 0.112.0): *"posso usar outro nome entao preciso editar o
 * existente e posso ter outros uso como por exemplo, escritório ou home office, então preciso criar novo. Enfim o
 * padrão, criar, editar, excluir"*.
 *
 * O uso do kernel (`uso`, os 13 de `USOS_DO_AMBIENTE`) continua sendo o que as disciplinas leem — tomadas, água,
 * climatização, móveis. O uso que a organização criou ("Home office") mora por cima dele em `usoDoCatalogo` (o id
 * da linha em `blueprint_usos_de_ambiente`) e só vale junto com o uso de base ("se comporta como").
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  assertModelInvariants,
  canonicalPayload,
  emptyModel,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  snapshotHash,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';

const HOME_OFFICE = '7d0b6c1e-2f43-4f7a-9d55-1a2b3c4d5e6f';

/** Um cômodo de 4 × 3 m, com o nome dado. */
function comodo(nome = 'Ambiente 1'): BlueprintModel {
  const a = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = a.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  const m = applyBatch(a, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
  return applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: nome }).model;
}
const etiqueta = (m: BlueprintModel) => m.labels[0];
const comHomeOffice = () => {
  const m = comodo();
  return applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, uso: 'ESCRITORIO', usoDoCatalogo: HOME_OFFICE }).model;
};

describe('usoDoCatalogo nos comandos', () => {
  it('SetSpaceLabelProps grava o uso de base e o da organização juntos', () => {
    expect(etiqueta(comHomeOffice())).toMatchObject({ uso: 'ESCRITORIO', tipoDeAmbiente: 'SALA_DORMITORIO', usoDoCatalogo: HOME_OFFICE });
  });

  it('NameSpace (ambiente sem etiqueta) também leva o uso da organização', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    m = applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    const r = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Ambiente 1', uso: 'ESCRITORIO', usoDoCatalogo: HOME_OFFICE }).model;
    expect(etiqueta(r)).toMatchObject({ uso: 'ESCRITORIO', usoDoCatalogo: HOME_OFFICE });
  });

  it('trocar o uso de base sem dizer o da organização derruba o da organização', () => {
    const m = comHomeOffice();
    const r = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, uso: 'SALA' }).model;
    expect(etiqueta(r).uso).toBe('SALA');
    expect(etiqueta(r).usoDoCatalogo).toBeUndefined();
  });

  it('uso null ("a classificar") derruba os dois', () => {
    const m = comHomeOffice();
    const r = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, uso: null }).model;
    expect(etiqueta(r).uso).toBeUndefined();
    expect(etiqueta(r).usoDoCatalogo).toBeUndefined();
  });

  it('o mesmo uso de base pedido de novo, sem o da organização, volta ao padrão (Escritório)', () => {
    const m = comHomeOffice();
    const r = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, uso: 'ESCRITORIO' }).model;
    expect(etiqueta(r).usoDoCatalogo).toBeUndefined();
  });

  it('renomear ou só mexer no departamento não mexe no uso da organização', () => {
    const m = comHomeOffice();
    const r1 = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Escritório da Ana' }).model;
    expect(etiqueta(r1).usoDoCatalogo).toBe(HOME_OFFICE);
    const r2 = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, departamento: 'Íntimo' }).model;
    expect(etiqueta(r2).usoDoCatalogo).toBe(HOME_OFFICE);
  });

  it('só o tipo que ainda bate com o uso mantém o da organização; o que não bate derruba', () => {
    const m = comHomeOffice();
    const bate = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, tipoDeAmbiente: 'SALA_DORMITORIO' }).model;
    expect(etiqueta(bate).usoDoCatalogo).toBe(HOME_OFFICE);
    const naoBate = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, tipoDeAmbiente: 'BANHEIRO' }).model;
    expect(etiqueta(naoBate).usoDoCatalogo).toBeUndefined();
  });

  it('usoDoCatalogo null tira só o da organização (o uso de base fica)', () => {
    const m = comHomeOffice();
    const r = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, usoDoCatalogo: null }).model;
    expect(etiqueta(r).uso).toBe('ESCRITORIO');
    expect(etiqueta(r).usoDoCatalogo).toBeUndefined();
  });

  it('uso da organização sem uso de base é recusado', () => {
    const m = comodo();
    expect(() => applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, usoDoCatalogo: HOME_OFFICE })).toThrow(/uso de base/i);
  });

  it('id vazio ou longo demais é recusado', () => {
    const m = comodo();
    expect(() => applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, uso: 'SALA', usoDoCatalogo: '' })).toThrow();
    expect(() => applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, uso: 'SALA', usoDoCatalogo: 'x'.repeat(65) })).toThrow();
  });
});

describe('usoDoCatalogo: invariante e canônico', () => {
  it('a invariante recusa o da organização sem uso de base', () => {
    const m = comHomeOffice();
    expect(() => assertModelInvariants(m)).not.toThrow();
    const { uso: _u, tipoDeAmbiente: _t, ...semUso } = etiqueta(m);
    expect(() => assertModelInvariants({ ...m, labels: [{ ...semUso, tipoDeAmbiente: null }] })).toThrow(/uso de base/i);
  });

  it('vai e volta pelo canônico; sem ele a chave nem aparece (hash do desenho antigo intacto)', () => {
    const m = comodo();
    const soBase = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m).id, uso: 'ESCRITORIO' }).model;
    expect(canonicalPayload(soBase)).not.toContain('usoDoCatalogo');
    const com = comHomeOffice();
    expect(canonicalPayload(com)).toContain(`"usoDoCatalogo":"${HOME_OFFICE}"`);
    expect(snapshotHash(com)).not.toBe(snapshotHash(soBase));
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(com)));
    expect(volta.labels[0]).toMatchObject({ uso: 'ESCRITORIO', usoDoCatalogo: HOME_OFFICE });
  });
});
