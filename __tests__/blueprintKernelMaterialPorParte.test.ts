/**
 * MATERIAL POR PARTE NO COMPONENTE E NA ESCADA (frente 3c, entrega 2, 11/12/2026). A peça guarda o código do material
 * de cada parte (copiado do modelo); o kernel valida as partes do tipo, apara os códigos e omite o objeto vazio no
 * canônico (o hash dos desenhos antigos não muda). Dados sintéticos.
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
  PARTES_DO_COMPONENTE,
  point,
  type BlueprintModel,
} from '../utils/blueprintKernel';

function nivel(): { m: BlueprintModel; t: string } {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const m2 = applyCommand(m, { type: 'AddLevel', name: 'S', elevationMm: 2800, defaultHeightMm: 2800 }).model;
  return { m: m2, t: m2.levels[0].id };
}
const semKernel = (m: BlueprintModel) => {
  const { kernel: _k, ...resto } = canonicalPayload(m) as unknown as Record<string, unknown>;
  return JSON.stringify(resto);
};

describe('material por parte no componente', () => {
  it('apara os códigos e guarda na ordem das partes do tipo', () => {
    const { m, t } = nivel();
    const r = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), materiais: { ASSENTO: 'PP-2', CORPO: ' LOU-1 ' } }).model;
    expect(r.componentes![0].materiais).toEqual({ CORPO: 'LOU-1', ASSENTO: 'PP-2' });
    expect(Object.keys(r.componentes![0].materiais!)).toEqual(['CORPO', 'ASSENTO']);
  });

  it('parte que o tipo não tem e código com espaço são recusados', () => {
    const { m, t } = nivel();
    expect(() => applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), materiais: { TAMPO: 'X' } })).toThrow(/TAMPO/);
    expect(() => applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), materiais: { CORPO: 'A B' } })).toThrow(/espaço/);
  });

  it('as partes de cada tipo começam pelo CORPO; conjunto não tem', () => {
    expect(PARTES_DO_COMPONENTE.VASO).toEqual(['CORPO', 'ASSENTO']);
    expect(PARTES_DO_COMPONENTE.BANCADA).toEqual(['CORPO', 'FRENTE', 'TAMPO', 'CUBA']);
    expect(PARTES_DO_COMPONENTE.CONJUNTO_BANHEIRO).toEqual([]);
    expect(PARTES_DO_COMPONENTE.OUTRO).toEqual(['CORPO']);
  });

  it('trocar o tipo tira os materiais; null limpa; vazio não grava', () => {
    const { m, t } = nivel();
    const a = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), materiais: { CORPO: 'LOU-1' } }).model;
    const id = a.componentes![0].id;
    expect('materiais' in applyCommand(a, { type: 'SetComponenteProps', componenteId: id, tipoId: 'LAVATORIO' }).model.componentes![0]).toBe(false);
    expect('materiais' in applyCommand(a, { type: 'SetComponenteProps', componenteId: id, materiais: null }).model.componentes![0]).toBe(false);
    expect('materiais' in applyCommand(a, { type: 'SetComponenteProps', componenteId: id, materiais: { CORPO: '  ' } }).model.componentes![0]).toBe(false);
    const trocado = applyCommand(a, { type: 'SetComponenteProps', componenteId: id, tipoId: 'LAVATORIO', materiais: { CORPO: 'LOU-9' } }).model.componentes![0];
    expect(trocado.materiais).toEqual({ CORPO: 'LOU-9' });
  });
});

describe('material por parte na escada', () => {
  it('a rampa guarda o espelho; ir e voltar de tipo não apaga', () => {
    const { m, t } = nivel();
    const a = applyCommand(m, { type: 'AddEscada', levelId: t, pontos: [point(0, 0), point(4000, 0)], larguraMm: 1200, alvoEspelhoMm: 175, tipo: 'RAMPA', materiais: { ESPELHO: 'GR', DEGRAU: 'GR' } }).model;
    expect(a.stairs[0].materiais).toEqual({ DEGRAU: 'GR', ESPELHO: 'GR' });
    const id = a.stairs[0].id;
    const ida = applyCommand(a, { type: 'SetEscadaProps', escadaId: id, tipo: 'ESCADA' }).model;
    const volta = applyCommand(ida, { type: 'SetEscadaProps', escadaId: id, tipo: 'RAMPA' }).model;
    expect(volta.stairs[0].materiais).toEqual({ DEGRAU: 'GR', ESPELHO: 'GR' });
    expect(() => applyCommand(a, { type: 'SetEscadaProps', escadaId: id, materiais: { CORRIMAO: 'X' } })).toThrow(/CORRIMAO/);
  });
});

describe('canônico', () => {
  it('sem materiais o canônico é o de antes; com materiais faz ida e volta', () => {
    const { m, t } = nivel();
    const base = applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0) },
      { type: 'AddEscada', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], larguraMm: 1200, alvoEspelhoMm: 175 },
    ]).model;
    expect(semKernel(base)).not.toMatch(/materiais/);
    const vazio = applyCommand(base, { type: 'SetComponenteProps', componenteId: base.componentes![0].id, materiais: {} }).model;
    expect(semKernel(vazio)).toBe(semKernel(base));
    const com = applyBatch(base, [
      { type: 'SetComponenteProps', componenteId: base.componentes![0].id, materiais: { CORPO: 'LOU-1' } },
      { type: 'SetEscadaProps', escadaId: base.stairs[0].id, materiais: { DEGRAU: 'GR' } },
    ]).model;
    const lido = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(com)));
    expect(lido.componentes![0].materiais).toEqual({ CORPO: 'LOU-1' });
    expect(lido.stairs[0].materiais).toEqual({ DEGRAU: 'GR' });
  });
});

describe('invariante', () => {
  it('parte fora do tipo, vazio ou código sujo na peça gravada são recusados', () => {
    const { m, t } = nivel();
    const a = applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), materiais: { CORPO: 'LOU-1' } },
      { type: 'AddEscada', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], larguraMm: 1200, alvoEspelhoMm: 175, materiais: { DEGRAU: 'GR' } },
    ]).model;
    expect(() => assertModelInvariants(a)).not.toThrow();
    const sujo = (f: (x: BlueprintModel) => void) => { const c = structuredClone(a); f(c); return () => assertModelInvariants(c); };
    expect(sujo((x) => { x.componentes![0].materiais = { TAMPO: 'X' } as never; })).toThrow(/TAMPO/);
    expect(sujo((x) => { x.componentes![0].materiais = {}; })).toThrow(/materiais/);
    expect(sujo((x) => { x.componentes![0].materiais = { CORPO: ' LOU-1' }; })).toThrow(/materiais/);
    expect(sujo((x) => { x.stairs[0].materiais = { CORRIMAO: 'X' } as never; })).toThrow(/CORRIMAO/);
  });
});

/** O que o JSONB do Postgres faz com o payload: chaves de todo objeto ordenadas por (comprimento, bytes). */
function comoJsonb(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(comoJsonb);
  if (v && typeof v === 'object') {
    const ks = Object.keys(v as Record<string, unknown>).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(ks.map((k) => [k, comoJsonb((v as Record<string, unknown>)[k])]));
  }
  return v;
}

describe('payload relido do JSONB (revisão final, achado 1)', () => {
  it('bancada com tampo e cuba: reaberta do banco, o desenho segue editável e com o mesmo hash', () => {
    const { m, t } = nivel();
    const r = applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'BANCADA', at: point(0, 0), materiais: { CORPO: 'MAD', FRENTE: 'MDF', TAMPO: 'GR', CUBA: 'INOX' } },
      { type: 'AddEscada', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], larguraMm: 1200, alvoEspelhoMm: 175, materiais: { DEGRAU: 'GR', ESPELHO: 'GR2' } },
    ]).model;
    const relido = modelFromCanonicalPayload(parseCanonicalPayload(JSON.stringify(comoJsonb(JSON.parse(canonicalPayload(r) as unknown as string)))));
    expect(() => applyCommand(relido, { type: 'AddLevel', name: 'X', elevationMm: 5600, defaultHeightMm: 2800 })).not.toThrow();
    expect(Object.keys(relido.componentes![0].materiais!)).toEqual(['CORPO', 'FRENTE', 'TAMPO', 'CUBA']);
    expect(semKernel(relido)).toBe(semKernel(r));
  });
});
