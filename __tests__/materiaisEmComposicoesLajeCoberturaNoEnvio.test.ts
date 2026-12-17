/**
 * C4c de `docs/planos/2026-12-16-materiais-em-composicoes.md` (16/12/2026): a composição de cada camada dos modelos de
 * LAJE (família ESTRUTURA) e de COBERTURA (família TELHADO) vai ao orçamento por nível — uma linha por laje nova e por
 * água, a camada na ordem do modelo (de cima para baixo), e a peça sai do de-para que a composição cobre (volume de
 * concreto da laje; área do telhado). Sem kernel novo: as camadas vêm do desenho, a área do quantitativo. Dados
 * sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, computeQuantities, emptyModel, point, type BlueprintModel, type CamadaParede } from '../utils/blueprintKernel';
import { levantamentoDaVersao } from '../utils/blueprintLevantamento';
import { camadasNoEnvio, medidaDoModelo, pecasComModelo, refsCobertasDoDePara, valorDaCamada } from '../utils/blueprintCamadasNoEnvio';
import { lancamentosDaLinha, type ContextoDoEnvio, type LinhaDoEnvio } from '../utils/blueprintEnvioPorNivel';
import type { TipoDoCatalogo } from '../utils/blueprintCatalogoDeTipos';
import type { ComposicaoDaCamada } from '../utils/blueprintTipos';
import { SinapiType, type SinapiItem } from '../types/budget';

const IMPERMEABILIZACAO: CamadaParede = { espessuraMm: 5, itemCode: 'I-MANTA', descricao: 'Manta asfáltica', funcao: 'REVESTIMENTO' };
const CONCRETO: CamadaParede = { espessuraMm: 120, itemCode: 'I-CONC', descricao: 'Concreto', funcao: 'ESTRUTURAL' };
const TELHA: CamadaParede = { espessuraMm: 15, itemCode: 'I-TELHA', descricao: 'Telha cerâmica', funcao: 'ACABAMENTO' };
const MADEIRAMENTO: CamadaParede = { espessuraMm: 60, itemCode: 'I-MADEIRA', descricao: 'Madeiramento', funcao: 'ESTRUTURAL' };
const LAJE = [IMPERMEABILIZACAO, CONCRETO];
const COBERTURA = [TELHA, MADEIRAMENTO];

const item = (code: string, unit: string, price = 10): SinapiItem => ({ code, description: `Item ${code}`, unit, price, type: SinapiType.COMPOSITION, category: 'x' });
const comp = (codigo: string, unidade: string, medirEm: ComposicaoDaCamada['medirEm']): ComposicaoDaCamada => ({ codigo, descricao: codigo, unidade, medirEm });
function tipo(familia: 'ESTRUTURA' | 'TELHADO', nome: string, camadas: CamadaParede[], composicoes: (ComposicaoDaCamada | null)[]): TipoDoCatalogo {
  const extra = familia === 'ESTRUTURA' ? { kind: 'LAJE' } : {};
  return { id: `t-${familia}`, organizationId: 'o1', familia, nome, propriedades: { familia, ...extra, camadas: camadas.map((c) => ({ ...c })), composicoesDasCamadas: composicoes } as never, active: true };
}
const itens = new Map([['C-CONC', item('C-CONC', 'M3')], ['C-TELHA', item('C-TELHA', 'M2')], ['C-RUFO', item('C-RUFO', 'M')]]);
const TIPOS = [
  tipo('ESTRUTURA', 'Laje 12', LAJE, [null, comp('C-CONC', 'M3', 'VOLUME')]),
  tipo('TELHADO', 'Telha cerâmica', COBERTURA, [comp('C-TELHA', 'M2', 'AREA'), null]),
];

/** Uma laje de 6 × 4 m e uma água de 6 × 4 m a 30%, com os modelos; um pilar e uma laje sem modelo ao lado. */
function cena(): BlueprintModel {
  const a = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = a.levels[0].id;
  const ret = (x: number) => [point(x, 0), point(x + 6000, 0), point(x + 6000, 4000), point(x, 4000)];
  const m = applyBatch(a, [
    { type: 'AddStructural', levelId: t, kind: 'LAJE', pontos: ret(0), larguraMm: 0, profundidadeMm: 0, alturaMm: 125, baseMm: 2800, rotulo: 'L1', modelo: 'Laje 12' },
    { type: 'AddStructural', levelId: t, kind: 'LAJE', pontos: ret(10000), larguraMm: 0, profundidadeMm: 0, alturaMm: 125, baseMm: 2800, rotulo: 'L2' },
    { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [point(0, 0)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, baseMm: 0 },
    { type: 'AddAgua', levelId: t, pontos: ret(0), beiralIndex: 0, inclinacaoPct: 30, baseMm: 2925, espessuraMm: 75, modelo: 'Telha cerâmica' },
  ] as never).model;
  const l1 = m.structures!.find((s) => s.rotulo === 'L1')!;
  const l2 = m.structures!.find((s) => s.rotulo === 'L2')!;
  return applyBatch(m, [
    { type: 'SetStructuralProps', structuralId: l1.id, camadas: LAJE.map((c) => ({ ...c })) },
    // Camadas sem modelo: fica no de-para.
    { type: 'SetStructuralProps', structuralId: l2.id, camadas: LAJE.map((c) => ({ ...c })) },
    { type: 'SetAguaProps', aguaId: m.roofs![0].id, camadas: COBERTURA.map((c) => ({ ...c })) },
  ]).model;
}

describe('C4c — laje e cobertura com modelo', () => {
  const m = cena();
  const quant = computeQuantities(m);
  const laje = quant.estruturas.find((e) => e.rotulo === 'L1')!;
  const agua = quant.telhados[0];
  const lev = levantamentoDaVersao(m, quant, { torres: [], torreDaUnidade: new Map() });

  it('só a laje com modelo e a água com modelo viram peças; o pilar e a laje sem modelo não', () => {
    const pecas = pecasComModelo(m, quant);
    expect(pecas.map((p) => [p.familia, p.modelo, p.ref, p.rotulo])).toEqual([
      ['ESTRUTURA', 'Laje 12', laje.uid, 'L1 · Laje'],
      ['TELHADO', 'Telha cerâmica', agua.uid, 'Água 1 · 30%'],
    ]);
    expect(pecas[0].valor).toBeCloseTo(24);
    expect(pecas[0].comprimentoM).toBeCloseTo(20);
    expect(pecas[1].valor).toBeCloseTo(agua.areaRealM2);
    expect(pecas[1].valor).toBeGreaterThan(24);
    expect(pecas[1].comprimentoM).toBeCloseTo(agua.comprimentoBeiralM);
  });

  it('o levantamento traz uma medida por modelo, no nível PAVIMENTO', () => {
    expect(lev.versao).toBe('levantamento-5');
    const l = lev.linhas.find((x) => x.medida === medidaDoModelo('ESTRUTURA', 'Laje 12'))!;
    expect(l).toMatchObject({ ref: laje.uid, ambiente: null, pavimento: m.levels[0].uid });
    expect(l.variaveis).toMatchObject({ camadas: 2, camada1: 'I-MANTA', camada1Mm: 5, camada2: 'I-CONC', camada2Mm: 120 });
    expect(lev.medidas.find((x) => x.medida === 'ESTRUTURA~Laje 12')).toMatchObject({ rotulo: 'Laje · Laje 12', nivel: 'PAVIMENTO' });
    expect(lev.medidas.find((x) => x.medida === 'TELHADO~Telha cerâmica')).toMatchObject({ rotulo: 'Cobertura · Telha cerâmica', nivel: 'PAVIMENTO' });
  });

  it('a camada é a do modelo, de cima para baixo: o volume do concreto = área × 120 mm', () => {
    const linha = lev.linhas.find((x) => x.medida === 'ESTRUTURA~Laje 12')!;
    const camada = { familia: 'ESTRUTURA' as const, indice: 1, medirEm: 'VOLUME' as const, camadasDoModelo: LAJE.map((c) => ({ codigo: c.itemCode, mm: c.espessuraMm })) };
    expect(valorDaCamada(linha, camada)).toBeCloseTo(24 * 0.12);
    const telha = lev.linhas.find((x) => x.medida === 'TELHADO~Telha cerâmica')!;
    expect(valorDaCamada(telha, { familia: 'TELHADO', indice: 0, medirEm: 'AREA', camadasDoModelo: [] })).toBeCloseTo(agua.areaRealM2);
    expect(valorDaCamada(telha, { familia: 'TELHADO', indice: 0, medirEm: 'COMPRIMENTO', camadasDoModelo: [] })).toBeCloseTo(agua.comprimentoBeiralM);
  });

  it('os mapeamentos no grupo da família; a peça sai do volume de concreto da laje e da área do telhado do de-para', () => {
    const r = camadasNoEnvio(TIPOS, itens);
    expect(r.envio.map((e) => [e.mapeamento.medida, e.mapeamento.budget_group, e.camada?.indice])).toEqual([
      ['ESTRUTURA~Laje 12', 'Camadas de laje', 1],
      ['TELHADO~Telha cerâmica', 'Camadas de cobertura', 0],
    ]);
    const dePara = refsCobertasDoDePara(pecasComModelo(m, quant), r.medidasComComposicao);
    expect([...dePara.keys()].sort()).toEqual(['AREA_TELHADO', 'AREA_TELHADO_PROJETADA', 'VOLUME_CONCRETO_LAJE']);
    // A laje sem modelo continua no de-para.
    expect([...dePara.get('VOLUME_CONCRETO_LAJE')!]).toEqual([laje.uid]);
  });

  it('a linha do orçamento diz "uma laje · camada 2 (área × espessura)" e "uma água · camada 1 (área inclinada)"', () => {
    const r = camadasNoEnvio(TIPOS, itens);
    const ctx: ContextoDoEnvio = { studyId: 'e1', snapshotId: 's1', procedencia: 'p', envio: r.envio, mapeamentos: r.mapeamentos, alcance: new Map() };
    const doModelo = (medida: string, rotulo: string): LinhaDoEnvio => {
      const linha = lev.linhas.find((x) => x.medida === medida)!;
      return { medida, rotuloDaMedida: rotulo, nivel: 'GLOBAL', chave: null, local: 'Global', partes: [{ linha, fracao: 1 }], onde: {} };
    };
    const [concreto] = lancamentosDaLinha(doModelo('ESTRUTURA~Laje 12', 'Laje · Laje 12'), ctx);
    expect(concreto.sinapiItem.code).toBe('C-CONC');
    expect(concreto.group).toBe('Camadas de laje');
    expect(concreto.quantity).toBeCloseTo(24 * 0.12);
    expect(concreto.calculationMemory?.formula).toMatch(/^uma laje · camada 2 \(área × espessura\)/);
    const [telha] = lancamentosDaLinha(doModelo('TELHADO~Telha cerâmica', 'Cobertura · Telha cerâmica'), ctx);
    expect(telha.sinapiItem.code).toBe('C-TELHA');
    expect(telha.quantity).toBeCloseTo(agua.areaRealM2);
    expect(telha.calculationMemory?.formula).toMatch(/^uma água · camada 1 \(área inclinada\)/);
  });
});
