/**
 * Guarda-corpo por peças (10/12/2026, kernel 0.119.0): a lista de peças mora na peça, o kernel valida só a FORMA
 * (o `de < ate` resolvido é do drawer — uma peça que fica sem tamanho pela altura não trava as outras). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  canonicalPayload,
  emptyModel,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  snapshotHash,
  type BlueprintModel,
  type PecaDoGuardaCorpo,
} from '../utils/blueprintKernel';

const CORRIMAO: PecaDoGuardaCorpo = { id: 'p1', nome: '  Corrimão ', arranjo: 'CONTINUA', de: { ref: 'TOPO', mm: 40 }, ate: { ref: 'TOPO', mm: 0 }, larguraMm: 50, material: 'AL-1' };
const VIDRO: PecaDoGuardaCorpo = { id: 'p2', nome: 'Vidro', arranjo: 'PAINEL', de: { ref: 'PISO', mm: 100 }, ate: { ref: 'TOPO', mm: 40 }, larguraMm: 10 };
const MONTANTE: PecaDoGuardaCorpo = { id: 'p3', nome: 'Montante', arranjo: 'REPETIDA', de: { ref: 'PISO', mm: 0 }, ate: { ref: 'TOPO', mm: 40 }, larguraMm: 40, comprimentoMm: 40, espacamentoMm: 1200 };

function base(): { m: BlueprintModel; t: string } {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return { m, t: m.levels[0].id };
}
function comPecas(pecas?: PecaDoGuardaCorpo[]) {
  const { m, t } = base();
  return applyCommand(m, { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(3000, 0)], ...(pecas ? { pecas } : {}) }).model;
}
const erroDe = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return null;
};

describe('peças do guarda-corpo no kernel', () => {
  it('AddGuardaCorpo grava as peças normalizadas; sem peças, a chave não existe', () => {
    const g = comPecas([CORRIMAO, VIDRO, MONTANTE]).guardaCorpos[0];
    expect(g.pecas).toHaveLength(3);
    expect(g.pecas![0]).toEqual({ ...CORRIMAO, nome: 'Corrimão' });
    expect(g.pecas![1].material).toBeUndefined();
    expect('pecas' in comPecas().guardaCorpos[0]).toBe(false);
  });

  it.each([
    ['13 peças', Array.from({ length: 13 }, (_, i) => ({ ...VIDRO, id: `p${i + 1}` }))],
    ['id repetido', [VIDRO, { ...CORRIMAO, id: 'p2' }]],
    ['nome vazio', [{ ...VIDRO, nome: '   ' }]],
    ['nome de 41', [{ ...VIDRO, nome: 'x'.repeat(41) }]],
    ['repetida sem espaçamento', [{ ...MONTANTE, espacamentoMm: undefined }]],
    ['espaçamento 40', [{ ...MONTANTE, espacamentoMm: 40 }]],
    ['contínua com espaçamento', [{ ...CORRIMAO, espacamentoMm: 1200 }]],
    ['largura 0', [{ ...VIDRO, larguraMm: 0 }]],
    ['mm quebrado', [{ ...VIDRO, de: { ref: 'PISO', mm: 1.5 } }]],
    ['arranjo desconhecido', [{ ...VIDRO, arranjo: 'LIVRE' as never }]],
    ['material com espaço', [{ ...VIDRO, material: 'VD 1' }]],
  ] as [string, PecaDoGuardaCorpo[]][])('recusa %s com BAD_GUARD_PART', (_n, pecas) => {
    expect(erroDe(() => comPecas(pecas))).toBe('BAD_GUARD_PART');
  });

  it('aceita peça com o início acima do fim: o kernel não resolve alturas', () => {
    const pecas = [{ ...VIDRO, de: { ref: 'PISO' as const, mm: 1000 }, ate: { ref: 'TOPO' as const, mm: 900 } }];
    expect(comPecas(pecas).guardaCorpos[0].pecas).toHaveLength(1);
  });

  it('SetGuardaCorpoProps: null tira a lista, lista troca, a altura não mexe nas peças; Move preserva', () => {
    const m = comPecas([CORRIMAO, VIDRO]);
    const id = m.guardaCorpos[0].id;
    expect('pecas' in applyCommand(m, { type: 'SetGuardaCorpoProps', guardaCorpoId: id, pecas: null }).model.guardaCorpos[0]).toBe(false);
    expect(applyCommand(m, { type: 'SetGuardaCorpoProps', guardaCorpoId: id, pecas: [MONTANTE] }).model.guardaCorpos[0].pecas!.map((p) => p.id)).toEqual(['p3']);
    const alto = applyCommand(m, { type: 'SetGuardaCorpoProps', guardaCorpoId: id, alturaMm: 1200 }).model.guardaCorpos[0];
    expect(alto.pecas).toEqual(m.guardaCorpos[0].pecas);
    const movido = applyCommand(m, { type: 'MoveGuardaCorpo', guardaCorpoId: id, dx: 100, dy: 0 }).model.guardaCorpos[0];
    expect(movido.pecas).toEqual(m.guardaCorpos[0].pecas);
    expect(erroDe(() => applyCommand(m, { type: 'SetGuardaCorpoProps', guardaCorpoId: id, pecas: [{ ...VIDRO, larguraMm: -1 }] }))).toBe('BAD_GUARD_PART');
  });

  it('canônico: sem lista, sem a chave (hash de sempre); com lista, hash diferente e ida e volta igual', () => {
    const sem = comPecas();
    expect(JSON.parse(canonicalPayload(sem)).guardaCorpos[0].pecas).toBeUndefined();
    const com = comPecas([CORRIMAO, VIDRO, MONTANTE]);
    expect(snapshotHash(com)).not.toBe(snapshotHash(sem));
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(com)));
    expect(volta.guardaCorpos[0].pecas).toEqual(com.guardaCorpos[0].pecas);
    expect(snapshotHash(volta)).toBe(snapshotHash(com));
    // A ordem é a do usuário e entra no hash.
    const invertida = applyBatch(comPecas(), [{ type: 'SetGuardaCorpoProps', guardaCorpoId: com.guardaCorpos[0].id, pecas: [MONTANTE, VIDRO, CORRIMAO] }]).model;
    expect(snapshotHash(invertida)).not.toBe(snapshotHash(com));
  });
});
