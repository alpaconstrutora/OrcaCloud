import { describe, expect, it } from 'vitest';
import {
  KernelError,
  applyCommand,
  assinaturaDaEsquadria,
  canonicalPayload,
  emptyModel,
  folhasIguais,
  modeloDeCorrer,
  nomeDaAbertura,
  nomeDaEsquadria,
  nomeDoTipoDeAbertura,
  type BlueprintModel,
  type Command,
  type ConfiguracaoDaEsquadria,
  type Point,
} from '../utils/blueprintKernel';

/**
 * OS TRÊS MODELOS DE PORTA DE CORRER (03/12/2026, kernel 0.110.0). Pedido do usuário, com a imagem de
 * um catálogo: "1. Porta de Correr de duas folhas 2. Porta de Deslizar 3. Porta de Correr embutida".
 * Os três são `sliding`; o modelo é derivado — `embutida` → embutida, `configuracao` → de correr
 * (folhas CORRER/FIXA no vão), nada → de deslizar (a folha por fora, a "corre por fora" de sempre).
 */
function comParede(): BlueprintModel {
  let m = emptyModel();
  m.levels.push({ id: 'n1', name: 'Térreo', elevationMm: 0 });
  m = applyCommand(m, { type: 'AddWall', levelId: 'n1', a: { x: 0, y: 0 } as Point, b: { x: 5000, y: 0 } as Point, thicknessMm: 150, heightMm: 2800 }).model;
  return m;
}
const abertura = (m: BlueprintModel, extra: Record<string, unknown> = {}) =>
  applyCommand(m, { type: 'AddOpening', wallId: m.walls[0].id, kind: 'sliding', offsetMm: 1000, widthMm: 1600, heightMm: 2100, sillMm: 0, ...extra } as Command).model;
const DUAS: ConfiguracaoDaEsquadria = { folhas: folhasIguais(2, 'CORRER') };
const FIXA_E_CORRER: ConfiguracaoDaEsquadria = { folhas: [{ mecanismo: 'FIXA', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] };

describe('modelos de porta de correr · nomes', () => {
  it('os três nomes, e a família sem modelo', () => {
    expect(nomeDoTipoDeAbertura('sliding', 'deslizar')).toBe('Porta de deslizar');
    expect(nomeDoTipoDeAbertura('sliding', 'embutida')).toBe('Porta de correr embutida');
    expect(nomeDoTipoDeAbertura('sliding', 'correr')).toBe('Porta de correr');
    expect(nomeDoTipoDeAbertura('sliding')).toBe('Porta de correr');
  });

  it('o modelo é derivado de embutida e configuração', () => {
    expect(modeloDeCorrer({ embutida: true })).toBe('embutida');
    expect(modeloDeCorrer({ embutida: false, configuracao: DUAS })).toBe('correr');
    expect(modeloDeCorrer({ embutida: false })).toBe('deslizar');
  });

  it('nomeDaAbertura: o nome do modelo na sliding, o do tipo nas outras', () => {
    expect(nomeDaAbertura({ kind: 'sliding', embutida: false })).toBe('Porta de deslizar');
    expect(nomeDaAbertura({ kind: 'sliding', embutida: false, configuracao: DUAS })).toBe('Porta de correr');
    expect(nomeDaAbertura({ kind: 'door', embutida: false })).toBe('Porta');
  });
});

describe('modelos de porta de correr · configuração na sliding', () => {
  it('aceita folhas CORRER e FIXA', () => {
    const m = abertura(comParede(), { configuracao: FIXA_E_CORRER });
    expect(m.openings[0].configuracao?.folhas.map((f) => f.mecanismo)).toEqual(['FIXA', 'CORRER']);
    expect(nomeDaEsquadria(m.openings[0])).toBe('Porta de correr 160×210');
  });

  it('recusa folha de abrir e só folhas fixas', () => {
    const m = comParede();
    expect(() => abertura(m, { configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] } })).toThrow(KernelError);
    expect(() => abertura(m, { configuracao: { folhas: folhasIguais(2, 'FIXA') } })).toThrow(KernelError);
  });

  it('embutida e configuração não convivem', () => {
    expect(() => abertura(comParede(), { embutida: true, configuracao: DUAS })).toThrow(KernelError);
    const correr = abertura(comParede(), { configuracao: DUAS });
    const id = correr.openings[0].id;
    const embutida = applyCommand(correr, { type: 'SetOpeningKind', openingId: id, kind: 'sliding', embutida: true }).model.openings[0];
    expect(embutida.embutida).toBe(true);
    expect(embutida.configuracao).toBeUndefined();
    const deNovo = applyCommand(abertura(comParede(), { embutida: true }), { type: 'SetOpeningConfiguracao', openingId: id, configuracao: DUAS }).model.openings[0];
    expect(deNovo.embutida).toBe(false);
    expect(deNovo.configuracao?.folhas).toHaveLength(2);
  });

  it('trocar o tipo mantém a configuração que cabe no tipo novo', () => {
    const base = comParede();
    const wallId = base.walls[0].id;
    const add = (kind: string, configuracao: ConfiguracaoDaEsquadria) =>
      applyCommand(base, { type: 'AddOpening', wallId, kind, offsetMm: 1000, widthMm: 1600, heightMm: 2100, sillMm: 0, configuracao } as Command).model;
    const virar = (m: BlueprintModel, kind: 'door' | 'window' | 'passage' | 'sliding') =>
      applyCommand(m, { type: 'SetOpeningKind', openingId: m.openings[0].id, kind }).model.openings[0];
    expect(virar(add('window', DUAS), 'sliding').configuracao?.folhas).toHaveLength(2);
    expect(virar(add('door', { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] }), 'sliding').configuracao).toBeUndefined();
    expect(virar(add('sliding', DUAS), 'door').configuracao?.folhas).toHaveLength(2);
    expect(virar(add('sliding', DUAS), 'passage').configuracao).toBeUndefined();
  });
});

describe('modelos de porta de correr · quadro e desenho antigo', () => {
  it('a assinatura separa a embutida da de deslizar; a de deslizar é a de sempre', () => {
    const o = { kind: 'sliding' as const, widthMm: 800, heightMm: 2100 };
    expect(assinaturaDaEsquadria({ ...o, embutida: false })).toBe('sliding|800|2100||');
    expect(assinaturaDaEsquadria({ ...o, embutida: true })).toBe('sliding|800|2100|||emb');
  });

  it('a porta de deslizar salva antes não muda de payload', () => {
    const m = abertura(comParede(), { widthMm: 800 });
    const o = JSON.parse(canonicalPayload(m)).openings[0];
    expect('configuracao' in o).toBe(false);
    expect(nomeDaAbertura(m.openings[0])).toBe('Porta de deslizar');
  });
});
