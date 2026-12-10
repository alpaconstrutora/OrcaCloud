/**
 * MATERIAL POR PARTE DA ESQUADRIA — kernel 0.118.0 (frente 3a, 09/12/2026).
 *
 * Pedido: "comece pelo orçamento (o código do material de cada parte)". E, sobre folha cega × vidro: "estamos criando
 * um editor de componentes … por que regra fixa?" — cada folha (e a bandeira) declara o PANO; sem declaração, o
 * padrão (correr é sempre vidro). A peça carrega `esquadria.materiais` (código por parte). Desenho sem os campos novos
 * não ganha chave nova no payload nem muda de assinatura.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  assinaturaDaEsquadria,
  computeQuantities,
  emptyModel,
  modelFromCanonicalPayload,
  panoDaBandeira,
  panoDaFolha,
  parseCanonicalPayload,
  canonicalPayload,
  payloadDoHash,
  point,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';

function parede(): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return applyCommand(n, { type: 'AddWall', levelId: n.levels[0].id, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 }).model;
}
const porta = (w: BlueprintModel, extra: Partial<Extract<Command, { type: 'AddOpening' }>> = {}): Command => ({
  type: 'AddOpening',
  wallId: w.walls[0].id,
  kind: 'door',
  offsetMm: 500,
  widthMm: 800,
  heightMm: 2100,
  sillMm: 0,
  esquadria: { nome: 'P1', itemCode: 'ESQ-1', descricao: 'Porta' },
  configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] },
  ...extra,
});

describe('material por parte — kernel', () => {
  it('o pano em vigor: o declarado; senão correr, fixa e janela são vidro, a porta de abrir é cega', () => {
    expect(panoDaFolha('door', { mecanismo: 'ABRIR' })).toBe('CEGO');
    expect(panoDaFolha('door', { mecanismo: 'FIXA' })).toBe('VIDRO');
    expect(panoDaFolha('sliding', { mecanismo: 'CORRER' })).toBe('VIDRO');
    expect(panoDaFolha('door', { mecanismo: 'CORRER' })).toBe('VIDRO');
    expect(panoDaFolha('window', { mecanismo: 'ABRIR' })).toBe('VIDRO');
    expect(panoDaFolha('window', { mecanismo: 'ABRIR', pano: 'CEGO' })).toBe('CEGO');
    expect(panoDaFolha('door', { mecanismo: 'ABRIR', pano: 'VIDRO' })).toBe('VIDRO');
    expect(panoDaBandeira({})).toBe('VIDRO');
    expect(panoDaBandeira({ pano: 'CEGO' })).toBe('CEGO');
  });

  it('a peça guarda o pano e os materiais (aparados, sem vazio), e o canônico vai e volta igual', () => {
    const w = parede();
    const m = applyBatch(w, [
      porta(w, {
        esquadria: { nome: 'P1', itemCode: 'ESQ-1', descricao: 'Porta', materiais: { VIDRO: ' VID-6 ', FOLHA: '' } },
        configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100, pano: 'VIDRO' }] },
      }),
    ]).model;
    const o = m.openings[0];
    expect(o.esquadria?.materiais).toEqual({ VIDRO: 'VID-6' });
    expect(o.configuracao?.folhas[0].pano).toBe('VIDRO');
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(m))).openings[0];
    expect(volta.esquadria?.materiais).toEqual({ VIDRO: 'VID-6' });
    expect(volta.configuracao?.folhas[0].pano).toBe('VIDRO');
  });

  it('SetOpeningEsquadria também normaliza os materiais; só espaços = sem materiais', () => {
    const w = parede();
    const m = applyBatch(w, [porta(w)]).model;
    const id = m.openings[0].id;
    const a = applyCommand(m, { type: 'SetOpeningEsquadria', openingId: id, esquadria: { nome: 'P1', itemCode: '', descricao: '', materiais: { CAIXILHO: ' PERF-AL ' } } }).model;
    expect(a.openings[0].esquadria?.materiais).toEqual({ CAIXILHO: 'PERF-AL' });
    const b = applyCommand(a, { type: 'SetOpeningEsquadria', openingId: id, esquadria: { nome: 'P1', itemCode: '', descricao: '', materiais: { CAIXILHO: '  ' } } }).model;
    expect(b.openings[0].esquadria && 'materiais' in b.openings[0].esquadria).toBe(false);
  });

  it('pano fora de cego/vidro e código com espaço são recusados', () => {
    const w = parede();
    expect(() =>
      applyBatch(w, [porta(w, { configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100, pano: 'X' as never }] } })]),
    ).toThrow(/BAD_CONFIGURACAO|pano/i);
    expect(() => applyBatch(w, [porta(w, { esquadria: { nome: 'P1', itemCode: '', descricao: '', materiais: { VIDRO: 'VID 6' } } })])).toThrow(/espaço/);
    expect(() => applyBatch(w, [porta(w, { esquadria: { nome: 'P1', itemCode: '', descricao: '', materiais: { PUXADOR: 'X' } as never } })])).toThrow(/parte/i);
  });

  it('desenho sem os campos novos: o payload não ganha chave e a assinatura é a de antes, byte a byte', () => {
    const w = parede();
    const m = applyBatch(w, [porta(w)]).model;
    expect(payloadDoHash(m)).not.toMatch(/"pano"|"materiais"/);
    // Valor gravado ANTES da mudança (kernel 0.117.0) — a assinatura é id de linha de orçamento persistida.
    expect(assinaturaDaEsquadria(m.openings[0])).toBe('door|800|2100|P1|ESQ-1|cfg:ABRIR100');
  });

  it('com pano e materiais, a assinatura separa os tipos (sufixo só quando há)', () => {
    const w = parede();
    const m = applyBatch(w, [
      porta(w, {
        esquadria: { nome: 'P1', itemCode: 'ESQ-1', descricao: 'Porta', materiais: { VIDRO: 'VID-6', CAIXILHO: 'PERF-AL' } },
        configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100, pano: 'VIDRO' }] },
      }),
    ]).model;
    expect(assinaturaDaEsquadria(m.openings[0])).toBe('door|800|2100|P1|ESQ-1|cfg:ABRIR100:V|mat:CAIXILHO=PERF-AL;VIDRO=VID-6');
  });

  it('o quadro de esquadrias leva os materiais da peça', () => {
    const w = parede();
    const m = applyBatch(w, [porta(w, { esquadria: { nome: 'P1', itemCode: 'ESQ-1', descricao: 'Porta', materiais: { CAIXILHO: 'PERF-AL' } } })]).model;
    expect(computeQuantities(m).totais.porEsquadria?.[0].materiais).toEqual({ CAIXILHO: 'PERF-AL' });
  });
});
