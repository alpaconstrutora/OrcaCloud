import { describe, expect, it } from 'vitest';
import { camposDoModeloDeCorrer, comandosDoModeloDeCorrer, pecas3dDasFolhas, simboloDasFolhas } from '../utils/blueprintFolhas';
import { projetarElevacao } from '../utils/blueprintElevation';
import { operacaoIfcDaAbertura } from '../utils/blueprintIfc';
import { comandosParaAplicarTipo } from '../utils/blueprintAplicarTipoDeEsquadria';
import { comandosParaIgualar } from '../utils/blueprintIgualar';
import {
  KernelError,
  applyBatch,
  applyCommand,
  assinaturaDaEsquadria,
  canonicalPayload,
  emptyModel,
  folhasIguais,
  modeloDeCorrer,
  nomeDaAbertura,
  nomeDaEsquadria,
  nomeDoTipoDeAbertura,
  point,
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

describe('modelos de porta de correr · saídas', () => {
  const correr = () => abertura(comParede(), { configuracao: DUAS });

  it('símbolo da de correr: duas folhas em trilhos alternados, passando da divisão', () => {
    const m = correr();
    // As folhas correm ao longo da parede (y constante); o traço que atravessa o eixo é o montante entre elas.
    const todos = simboloDasFolhas(m.openings[0], m.walls[0]);
    const segs = todos.filter((s) => Math.abs(s.a.y - s.b.y) < 1);
    expect(segs).toHaveLength(2);
    expect(todos).toHaveLength(3);
    // Trilhos a ±0,3 da meia espessura (150/2 × 0,3 = 22,5 mm), um de cada lado do eixo.
    const ys = segs.map((s) => s.a.y).sort((a, b) => a - b);
    expect(ys[0]).toBeCloseTo(-22.5);
    expect(ys[1]).toBeCloseTo(22.5);
    const xs = segs.map((s) => [Math.min(s.a.x, s.b.x), Math.max(s.a.x, s.b.x)]);
    expect(xs.some(([, b]) => b > 1800)).toBe(true);
    expect(xs.some(([a]) => a < 1800)).toBe(true);
  });

  it('deslizar e embutida não têm símbolo de folhas', () => {
    for (const extra of [{}, { embutida: true }]) {
      const m = abertura(comParede(), extra);
      expect(simboloDasFolhas(m.openings[0], m.walls[0])).toEqual([]);
    }
  });

  it('3D da de correr: as duas folhas de vidro (correr sem pano declarado é vidro — frente 3a)', () => {
    const m = correr();
    const pecas = pecas3dDasFolhas(m.openings[0], m.walls[0]);
    expect(pecas.filter((p) => p.material === 'VIDRO')).toHaveLength(2);
    expect(pecas.filter((p) => p.material === 'FOLHA')).toHaveLength(0);
  });

  it('fachada da de correr leva as duas folhas', () => {
    const [a] = projetarElevacao(correr(), { direcao: 'FRENTE' }).aberturas;
    expect(a.folhas).toHaveLength(2);
  });

  it('IFC: duas folhas de correr = DOUBLE_DOOR_SLIDING; fixa + correr e deslizar seguem SLIDING_TO_*', () => {
    expect(operacaoIfcDaAbertura(correr().openings[0])).toBe('.DOUBLE_DOOR_SLIDING.');
    expect(operacaoIfcDaAbertura(abertura(comParede(), { configuracao: FIXA_E_CORRER }).openings[0])).toMatch(/^\.SLIDING_TO_(LEFT|RIGHT)\.$/);
    expect(operacaoIfcDaAbertura(abertura(comParede()).openings[0])).toMatch(/^\.SLIDING_TO_(LEFT|RIGHT)\.$/);
  });

  it('os campos com que cada modelo nasce (barra e importação)', () => {
    expect(camposDoModeloDeCorrer('correr')).toEqual({ embutida: false, configuracao: { folhas: folhasIguais(2, 'CORRER') } });
    expect(camposDoModeloDeCorrer('deslizar')).toEqual({ embutida: false });
    expect(camposDoModeloDeCorrer('embutida')).toEqual({ embutida: true });
    for (const modelo of ['correr', 'deslizar', 'embutida'] as const) {
      const m = abertura(comParede(), camposDoModeloDeCorrer(modelo));
      expect(modeloDeCorrer(m.openings[0])).toBe(modelo);
    }
  });

  it('trocar o modelo: os comandos levam a cada um dos três', () => {
    const aplicar = (m: BlueprintModel, modelo: 'correr' | 'deslizar' | 'embutida') => applyBatch(m, comandosDoModeloDeCorrer(m.openings[0], modelo)).model;
    const deslizar = abertura(comParede());
    const virouCorrer = aplicar(deslizar, 'correr');
    expect(virouCorrer.openings[0].configuracao?.folhas.map((f) => f.mecanismo)).toEqual(['CORRER', 'CORRER']);
    const virouEmbutida = aplicar(virouCorrer, 'embutida');
    expect(virouEmbutida.openings[0].embutida).toBe(true);
    expect(virouEmbutida.openings[0].configuracao).toBeUndefined();
    const virouDeslizar = aplicar(virouEmbutida, 'deslizar');
    expect(virouDeslizar.openings[0].embutida).toBe(false);
    expect(virouDeslizar.openings[0].configuracao).toBeUndefined();
    // De correr com folha fixa: trocar para "de correr" de novo mantém as folhas dela.
    const fixa = abertura(comParede(), { configuracao: FIXA_E_CORRER });
    expect(aplicar(fixa, 'correr').openings[0].configuracao?.folhas.map((f) => f.mecanismo)).toEqual(['FIXA', 'CORRER']);
    // Uma porta de abrir que vira "de deslizar" vira sliding.
    const porta = applyCommand(comParede(), { type: 'AddOpening', wallId: comParede().walls[0].id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 } as Command).model;
    expect(aplicar(porta, 'deslizar').openings[0].kind).toBe('sliding');
  });
});

describe('modelos de porta de correr · tipo do catálogo e Igualar (revisão de 03/12/2026)', () => {
  const tipo = (extra: Record<string, unknown>) => ({
    nome: 'PC1', kind: 'sliding' as const, widthMm: 1600, heightMm: 2100, sillMm: 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null, ...extra,
  });
  const porta = () => applyCommand(comParede(), { type: 'AddOpening', wallId: comParede().walls[0].id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 } as Command).model;

  it('aplicar um tipo "de correr" leva as folhas: a porta vira de correr, com a assinatura do tipo', () => {
    const m = porta();
    const o = applyBatch(m, comandosParaAplicarTipo(m.openings[0].id, tipo({ configuracao: DUAS }))).model.openings[0];
    expect(modeloDeCorrer(o)).toBe('correr');
    expect(assinaturaDaEsquadria(o)).toBe('sliding|1600|2100|PC1||cfg:CORRER50+CORRER50');
  });

  it('aplicar um tipo de deslizar numa de correr tira as folhas; um de embutida põe no bolso', () => {
    const m = abertura(comParede(), { configuracao: DUAS });
    expect(modeloDeCorrer(applyBatch(m, comandosParaAplicarTipo(m.openings[0].id, tipo({}))).model.openings[0])).toBe('deslizar');
    expect(modeloDeCorrer(applyBatch(m, comandosParaAplicarTipo(m.openings[0].id, tipo({ embutida: true }))).model.openings[0])).toBe('embutida');
  });

  it('Igualar só o "tipo": a de deslizar vira de correr como a referência', () => {
    let m = comParede();
    m = applyBatch(m, [
      { type: 'AddOpening', wallId: m.walls[0].id, kind: 'sliding', offsetMm: 200, widthMm: 1600, heightMm: 2100, sillMm: 0, configuracao: DUAS },
      { type: 'AddOpening', wallId: m.walls[0].id, kind: 'sliding', offsetMm: 2500, widthMm: 1600, heightMm: 2100, sillMm: 0 },
    ] as Command[]).model;
    const [ref, alvo] = m.openings.map((o) => o.id);
    const r = comandosParaIgualar(m, ref, [alvo], { parede: [], abertura: ['tipo'] });
    expect(r.aplicados).toEqual([alvo]);
    expect(modeloDeCorrer(applyBatch(m, r.comandos).model.openings.find((o) => o.id === alvo)!)).toBe('correr');
    // E o contrário: a referência de deslizar tira as folhas do destino.
    const volta = comandosParaIgualar(m, alvo, [ref], { parede: [], abertura: ['tipo'] });
    expect(modeloDeCorrer(applyBatch(m, volta.comandos).model.openings.find((o) => o.id === ref)!)).toBe('deslizar');
  });
});

describe('aplicar o tipo — material por parte (frente 3a)', () => {
  it('os materiais do tipo vão para a esquadria da peça', () => {
    const m = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    const w = applyCommand(m, { type: 'AddWall', levelId: m.levels[0].id, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    const p = applyCommand(w, { type: 'AddOpening', wallId: w.walls[0].id, kind: 'door', offsetMm: 500, widthMm: 800, heightMm: 2100, sillMm: 0 }).model;
    const tipo = { nome: 'P1', kind: 'door' as const, widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, itemCode: 'P-1', descricao: 'Porta', vidro: null, configuracao: { folhas: [{ mecanismo: 'ABRIR' as const, larguraPct: 100 }] }, materiais: { FOLHA: 'FOLHA-MAD' } };
    const o = applyBatch(p, comandosParaAplicarTipo(p.openings[0].id, tipo)).model.openings[0];
    expect(o.esquadria?.materiais).toEqual({ FOLHA: 'FOLHA-MAD' });
  });
});
