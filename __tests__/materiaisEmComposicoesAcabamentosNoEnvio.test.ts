/**
 * C4b de `docs/planos/2026-12-16-materiais-em-composicoes.md` (16/12/2026): a composição de cada camada dos modelos de
 * PISO, FORRO e REVESTIMENTO vai ao orçamento por nível — uma linha por ambiente (e por trecho de revestimento), a
 * camada na ordem do modelo (sem a inversão da parede), e nada contado duas vezes (acabamento por material, de-para de
 * área de piso). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, computeQuantities, emptyModel, point, type BlueprintModel, type CamadaParede } from '../utils/blueprintKernel';
import { gerarLancamentosDeAcabamentos } from '../utils/blueprintBudget';
import { levantamentoDaVersao } from '../utils/blueprintLevantamento';
import { camadasCobertas, camadasNoEnvio, medidaDoModelo, pecasComModelo, refsCobertasDoDePara, valorDaCamada } from '../utils/blueprintCamadasNoEnvio';
import { lancamentosDaLinha, type ContextoDoEnvio, type LinhaDoEnvio } from '../utils/blueprintEnvioPorNivel';
import type { TipoDoCatalogo } from '../utils/blueprintCatalogoDeTipos';
import type { ComposicaoDaCamada } from '../utils/blueprintTipos';
import { SinapiType, type SinapiItem } from '../types/budget';

const CONTRAPISO: CamadaParede = { espessuraMm: 40, itemCode: 'I-CPISO', descricao: 'Contrapiso', funcao: 'REVESTIMENTO' };
const PORCELANATO: CamadaParede = { espessuraMm: 10, itemCode: 'I-PORC', descricao: 'Porcelanato', funcao: 'ACABAMENTO' };
const GESSO: CamadaParede = { espessuraMm: 13, itemCode: 'I-GESSO', descricao: 'Gesso', funcao: 'ACABAMENTO' };
const ARGAMASSA: CamadaParede = { espessuraMm: 5, itemCode: 'I-ACOL', descricao: 'Argamassa colante', funcao: 'REVESTIMENTO' };
const CERAMICA: CamadaParede = { espessuraMm: 8, itemCode: 'I-CER', descricao: 'Cerâmica', funcao: 'ACABAMENTO' };
const PISO = [CONTRAPISO, PORCELANATO];
const REVEST = [ARGAMASSA, CERAMICA];

const item = (code: string, unit: string, price = 10): SinapiItem => ({ code, description: `Item ${code}`, unit, price, type: SinapiType.COMPOSITION, category: 'x' });
const comp = (codigo: string, medirEm: ComposicaoDaCamada['medirEm'] = 'AREA'): ComposicaoDaCamada => ({ codigo, descricao: codigo, unidade: 'M2', medirEm });
function tipo(familia: 'PISO' | 'FORRO' | 'REVESTIMENTO', nome: string, camadas: CamadaParede[], composicoes: (ComposicaoDaCamada | null)[]): TipoDoCatalogo {
  return { id: `t-${familia}`, organizationId: 'o1', familia, nome, propriedades: { familia, camadas: camadas.map((c) => ({ ...c })), composicoesDasCamadas: composicoes } as never, active: true };
}
const itens = new Map([['C-PORC', item('C-PORC', 'M2')], ['C-GESSO', item('C-GESSO', 'M2')], ['C-CER', item('C-CER', 'M2')]]);
const TIPOS = [
  tipo('PISO', 'Piso porcelanato', PISO, [null, comp('C-PORC')]),
  tipo('FORRO', 'Forro gesso', [GESSO], [comp('C-GESSO')]),
  tipo('REVESTIMENTO', 'Cerâmica', REVEST, [null, comp('C-CER')]),
];

/** Uma cozinha de 4 × 3 m com piso, forro e revestimento de modelo. */
function cozinha(): { m: BlueprintModel; labelUid: string; levelId: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
  m = applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
  m = applyCommand(m, {
    type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Cozinha',
    acabamentos: {
      piso: PISO.map((c) => ({ ...c })), modeloDoPiso: 'Piso porcelanato',
      forro: { camadas: [{ ...GESSO }], rebaixoMm: 0 }, modeloDoForro: 'Forro gesso',
      parede: { camadas: REVEST.map((c) => ({ ...c })), baseMm: 0, topoMm: 1500, modelo: 'Cerâmica' },
    },
  } as never).model;
  return { m, labelUid: m.spaces[0].labelUid!, levelId: t };
}

describe('C4b — piso, forro e revestimento do ambiente', () => {
  const { m, labelUid } = cozinha();
  const quant = computeQuantities(m);
  const amb = quant.ambientes[0];
  const lev = levantamentoDaVersao(m, quant, { torres: [], torreDaUnidade: new Map() });

  it('o levantamento traz uma medida por modelo, uma linha por ambiente, no nível AMBIENTE', () => {
    expect(lev.versao).toBe('levantamento-4');
    const piso = lev.linhas.filter((l) => l.medida === medidaDoModelo('PISO', 'Piso porcelanato'));
    expect(piso).toHaveLength(1);
    expect(piso[0]).toMatchObject({ ref: labelUid, ambiente: labelUid });
    expect(piso[0].valor).toBeCloseTo(amb.areaPisoM2);
    expect(piso[0].variaveis).toMatchObject({ camadas: 2, camada1: 'I-CPISO', camada1Mm: 40, camada2: 'I-PORC', camada2Mm: 10 });
    expect(lev.medidas.find((x) => x.medida === 'PISO~Piso porcelanato')).toMatchObject({ rotulo: 'Piso · Piso porcelanato', nivel: 'AMBIENTE' });
    expect(lev.medidas.find((x) => x.medida === 'FORRO~Forro gesso')).toMatchObject({ rotulo: 'Forro · Forro gesso', nivel: 'AMBIENTE' });
    const rev = lev.linhas.find((l) => l.medida === 'REVESTIMENTO~Cerâmica')!;
    expect(rev.valor).toBeCloseTo(amb.revestimento!.areaM2);
    expect(rev.ambiente).toBe(labelUid);
  });

  it('a camada é a do modelo (sem inversão) e o volume bate com o kernel; comprimento = perímetro', () => {
    const linha = lev.linhas.find((l) => l.medida === 'PISO~Piso porcelanato')!;
    const camada = { familia: 'PISO' as const, indice: 0, medirEm: 'VOLUME' as const, camadasDoModelo: PISO.map((c) => ({ codigo: c.itemCode, mm: c.espessuraMm })) };
    expect(valorDaCamada(linha, camada)).toBeCloseTo(amb.piso!.camadas[0].volumeM3);
    // Mesmo com o lado de fora "à direita" gravado, piso não inverte.
    expect(valorDaCamada({ ...linha, variaveis: { ...linha.variaveis, externaADireita: 1 } }, camada)).toBeCloseTo(amb.piso!.camadas[0].volumeM3);
    expect(valorDaCamada(linha, { ...camada, medirEm: 'COMPRIMENTO' })).toBeCloseTo(amb.perimetroEixoM);
  });

  it('os mapeamentos: um por camada com composição, no grupo da família', () => {
    const r = camadasNoEnvio(TIPOS, itens);
    expect(r.envio.map((e) => [e.mapeamento.medida, e.mapeamento.budget_group, e.camada?.familia, e.camada?.indice])).toEqual([
      ['PISO~Piso porcelanato', 'Camadas de piso', 'PISO', 1],
      ['FORRO~Forro gesso', 'Camadas de forro', 'FORRO', 0],
      ['REVESTIMENTO~Cerâmica', 'Camadas de revestimento', 'REVESTIMENTO', 1],
    ]);
  });

  it('nada duas vezes: a camada coberta sai do acabamento por material; o ambiente sai da área de piso do de-para', () => {
    const ctx = { studyId: 'e1', studyName: 'E', snapshotId: 's1', snapshotHash: 'h'.repeat(64), revision: 1 };
    const mats = new Map([['I-CPISO', item('I-CPISO', 'M3')], ['I-PORC', item('I-PORC', 'M2')], ['I-GESSO', item('I-GESSO', 'M2')], ['I-ACOL', item('I-ACOL', 'M2')], ['I-CER', item('I-CER', 'M2')]]);
    const pecas = pecasComModelo(m, quant);
    const cob = camadasCobertas(pecas, TIPOS);
    expect([...cob].sort()).toEqual([`FORRO:${labelUid}#0`, `PISO:${labelUid}#1`, `REVESTIMENTO:${labelUid}#1`]);
    const codigos = (r: ReturnType<typeof gerarLancamentosDeAcabamentos>) => r.entries.map((e) => e.sinapiItem.code).sort();
    expect(codigos(gerarLancamentosDeAcabamentos(quant, mats, ctx))).toEqual(['I-ACOL', 'I-CER', 'I-CPISO', 'I-GESSO', 'I-PORC']);
    expect(codigos(gerarLancamentosDeAcabamentos(quant, mats, ctx, new Map(), cob))).toEqual(['I-ACOL', 'I-CPISO']);
    const dePara = refsCobertasDoDePara(pecas, camadasNoEnvio(TIPOS, itens).medidasComComposicao);
    expect([...dePara.keys()].sort()).toEqual(['AREA_PISO', 'AREA_PISO_COM_PERDA']);
    expect([...dePara.get('AREA_PISO')!]).toEqual([labelUid]);
  });

  it('a linha do orçamento diz "um ambiente · camada 2 (área)"', () => {
    const linha = lev.linhas.find((l) => l.medida === 'PISO~Piso porcelanato')!;
    const envio: LinhaDoEnvio = { medida: linha.medida, rotuloDaMedida: 'Piso · Piso porcelanato', nivel: 'GLOBAL', chave: null, local: 'Global', partes: [{ linha, fracao: 1 }], onde: {} };
    const r = camadasNoEnvio(TIPOS, itens);
    const ctx: ContextoDoEnvio = { studyId: 'e1', snapshotId: 's1', procedencia: 'p', envio: r.envio, mapeamentos: r.mapeamentos, alcance: new Map() };
    const [e] = lancamentosDaLinha(envio, ctx);
    expect(e.sinapiItem.code).toBe('C-PORC');
    expect(e.quantity).toBeCloseTo(amb.areaPisoM2);
    expect(e.calculationMemory?.formula).toMatch(/^um ambiente · camada 2 \(área\)/);
  });
});

describe('C4b — trecho de revestimento desenhado', () => {
  const { m: base, labelUid, levelId } = cozinha();
  const m = applyCommand(base, { type: 'AddRevestimento', levelId, pontos: [point(0, 2925), point(4000, 2925)], baseMm: 0, topoMm: 1500, camadas: REVEST.map((c) => ({ ...c })), modelo: 'Cerâmica', spaceUid: labelUid }).model;
  const quant = computeQuantities(m);
  const trecho = quant.revestimentos[0];

  it('o trecho é uma linha do modelo com o uid dele, que chega ao ambiente; o derivado do ambiente deixa de valer', () => {
    const lev = levantamentoDaVersao(m, quant, { torres: [], torreDaUnidade: new Map() });
    const linhas = lev.linhas.filter((l) => l.medida === 'REVESTIMENTO~Cerâmica');
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ ref: trecho.uid, ambiente: labelUid });
    expect(linhas[0].valor).toBeCloseTo(trecho.areaM2);
    expect(linhas[0].variaveis?.comprimentoM).toBeCloseTo(trecho.comprimentoM);
  });

  it('a camada coberta do trecho sai do acabamento por material', () => {
    const cob = camadasCobertas(pecasComModelo(m, quant), TIPOS);
    expect(cob.has(`REVESTIMENTO:${trecho.uid}#1`)).toBe(true);
    const ctx = { studyId: 'e1', studyName: 'E', snapshotId: 's1', snapshotHash: 'h'.repeat(64), revision: 1 };
    const mats = new Map([['I-ACOL', item('I-ACOL', 'M2')], ['I-CER', item('I-CER', 'M2')]]);
    const rev = (r: ReturnType<typeof gerarLancamentosDeAcabamentos>) => r.entries.filter((e) => e.group === 'Acabamentos — revestimento de parede').map((e) => e.sinapiItem.code);
    expect(rev(gerarLancamentosDeAcabamentos(quant, mats, ctx)).sort()).toEqual(['I-ACOL', 'I-CER']);
    expect(rev(gerarLancamentosDeAcabamentos(quant, mats, ctx, new Map(), cob))).toEqual(['I-ACOL']);
  });
});
