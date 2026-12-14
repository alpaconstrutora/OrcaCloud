/**
 * UM LOTE POR ESTUDO (L1, 14/12/2026) — `utils/blueprintSubstituirLote.ts`.
 *
 * Pedido do usuário: *"Quando ja existir um lote criado e o usuário importe ou crie outro de alguma [maneira] o app deve
 * perguntar se ele quer substituir o lote existente."* Os muros saem só se ele escolher ("Pergunta junto").
 *
 * O que estes casos guardam:
 * - o lote é do ESTUDO: o de outro pavimento conta (antes DXF, Collada, PDF e Linha olhavam só o pavimento ativo);
 * - apagar tira divisas TERRENO de todos os pavimentos e os vértices nomeados; muros só com a escolha;
 * - a pergunta diz onde está o lote, oferece a opção dos muros só quando há muro e "Juntar" só onde faz sentido;
 * - sem quem pergunte, nunca substitui calado ('MANTER').
 */
import { describe, expect, it, vi } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { comandosParaApagarLote, decidirSobreOLote, loteDoEstudo, perguntaDeSubstituirLote } from '../utils/blueprintSubstituirLote';
import { comandosDoTerreno } from '../utils/blueprintLoteDeLinhas';

const anel = [point(0, 0), point(12000, 0), point(12000, 30000), point(0, 30000)];
const lados = (levelId: string): Command[] =>
  anel.map((a, i) => ({ type: 'AddBoundary' as const, levelId, a, b: anel[(i + 1) % anel.length], kind: 'TERRENO' as const }));

/** Térreo (sem lote) e Pavimento 1 com o lote, um vértice nomeado e dois muros; uma divisa DIVISA no Térreo. */
function estudo(): { m: BlueprintModel; terreo: string; pav1: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 3000, defaultHeightMm: 2800 }).model;
  const [terreo, pav1] = m.levels.map((l) => l.id);
  m = applyBatch(m, [
    ...lados(pav1),
    { type: 'SetVerticeDoTerreno', ponto: point(0, 0), nome: 'M1', tipo: 'M' },
    { type: 'AddMuro', levelId: pav1, tipo: 'ALVENARIA', pontos: [point(0, 0), point(12000, 0)], alturaMm: 2000, espessuraMm: 150 },
    { type: 'AddMuro', levelId: pav1, tipo: 'ALVENARIA', pontos: [point(12000, 0), point(12000, 30000)], alturaMm: 2000, espessuraMm: 150 },
    { type: 'AddBoundary', levelId: terreo, a: point(6000, 0), b: point(6000, 30000), kind: 'DIVISA' },
  ]).model;
  return { m, terreo, pav1 };
}

describe('loteDoEstudo', () => {
  it('sem divisa TERRENO não há lote', () => {
    expect(loteDoEstudo(emptyModel())).toBeNull();
  });

  it('acha o lote em outro pavimento, com os muros e os vértices nomeados dele', () => {
    const { m, pav1 } = estudo();
    const lote = loteDoEstudo(m)!;
    expect(lote.levelId).toBe(pav1);
    expect(lote.nomeDoPavimento).toBe('Pavimento 1');
    expect(lote.divisas).toBe(4);
    expect(lote.muroIds).toHaveLength(2);
    expect(lote.verticesNomeados).toBe(1);
  });
});

describe('comandosParaApagarLote', () => {
  it('tira as divisas do lote e os vértices; os muros e a DIVISA ficam', () => {
    const { m } = estudo();
    const depois = applyBatch(m, comandosParaApagarLote(m)).model;
    expect(depois.boundaries.filter((b) => b.kind === 'TERRENO')).toHaveLength(0);
    expect(depois.boundaries.filter((b) => b.kind === 'DIVISA')).toHaveLength(1);
    expect(depois.verticesDoTerreno ?? []).toHaveLength(0);
    expect(depois.muros ?? []).toHaveLength(2);
  });

  it('com muros, os muros do pavimento do lote saem junto', () => {
    const { m } = estudo();
    const depois = applyBatch(m, comandosParaApagarLote(m, { muros: true })).model;
    expect(depois.muros ?? []).toHaveLength(0);
  });

  it('lote novo no Térreo substitui o do Pavimento 1: fica UM lote no estudo, no pavimento novo', () => {
    const { m, terreo } = estudo();
    const depois = applyBatch(m, comandosDoTerreno(m, terreo, anel, { substituir: true })).model;
    const terrenos = depois.boundaries.filter((b) => b.kind === 'TERRENO');
    expect(terrenos).toHaveLength(4);
    expect(new Set(terrenos.map((b) => b.levelId))).toEqual(new Set([terreo]));
  });
});

describe('perguntaDeSubstituirLote', () => {
  it('diz onde está o lote, o pavimento novo, e oferece apagar os muros', () => {
    const { m, terreo } = estudo();
    const p = perguntaDeSubstituirLote(loteDoEstudo(m)!, { levelIdNovo: terreo, nomeDoPavimentoNovo: 'Térreo' });
    expect(p.title).toBe('Substituir o lote atual?');
    expect(p.message).toMatch(/em Pavimento 1 \(4 divisas\)/);
    expect(p.message).toMatch(/entra em Térreo/);
    expect(p.message).toMatch(/Ctrl\+Z desfaz/);
    expect(p.opcoes.map((o) => o.valor)).toEqual(['SUBSTITUIR', 'SUBSTITUIR_E_MUROS']);
    expect(p.opcoes[1].rotulo).toBe('Substituir e apagar também os 2 muros');
  });

  it('sem muro não há a opção dos muros; "Juntar" só quando pedido', () => {
    const m = applyBatch(applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model, []).model;
    const L = m.levels[0].id;
    const comLote = applyBatch(m, lados(L)).model;
    expect(perguntaDeSubstituirLote(loteDoEstudo(comLote)!).opcoes.map((o) => o.valor)).toEqual(['SUBSTITUIR']);
    expect(perguntaDeSubstituirLote(loteDoEstudo(comLote)!, { juntar: true }).opcoes.map((o) => o.valor)).toEqual(['SUBSTITUIR', 'JUNTAR']);
  });
});

describe('decidirSobreOLote', () => {
  it('sem lote segue sem perguntar', async () => {
    const escolher = vi.fn();
    expect(await decidirSobreOLote(emptyModel(), escolher)).toEqual({ substituir: false, apagarMuros: false });
    expect(escolher).not.toHaveBeenCalled();
  });

  it('traduz a resposta; cancelar = null', async () => {
    const { m, pav1 } = estudo();
    expect(await decidirSobreOLote(m, async () => 'SUBSTITUIR')).toEqual({ substituir: true, apagarMuros: false });
    expect(await decidirSobreOLote(m, async () => 'SUBSTITUIR_E_MUROS')).toEqual({ substituir: true, apagarMuros: true });
    expect(await decidirSobreOLote(m, async () => 'JUNTAR', { juntar: true, levelIdNovo: pav1 })).toEqual({ substituir: false, apagarMuros: false });
    expect(await decidirSobreOLote(m, async () => null)).toBeNull();
  });

  it('"Juntar" só aparece com o lote no pavimento em que se está', async () => {
    const { m, terreo, pav1 } = estudo();
    const opcoesVistas: string[][] = [];
    const escolher = async (o: { opcoes: { valor: string }[] }) => {
      opcoesVistas.push(o.opcoes.map((x) => x.valor));
      return null;
    };
    await decidirSobreOLote(m, escolher, { juntar: true, levelIdNovo: terreo });
    await decidirSobreOLote(m, escolher, { juntar: true, levelIdNovo: pav1 });
    expect(opcoesVistas[0]).not.toContain('JUNTAR');
    expect(opcoesVistas[1]).toContain('JUNTAR');
  });

  it('com lote e sem quem pergunte: MANTER (nunca substitui calado)', async () => {
    const { m } = estudo();
    expect(await decidirSobreOLote(m, null)).toBe('MANTER');
  });
});
