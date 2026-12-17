/**
 * C4 de `docs/planos/2026-12-16-materiais-em-composicoes.md` (16/12/2026): a composição de cada camada do modelo de
 * parede vai ao orçamento por nível — a quantidade de cada parede na grandeza da camada, a camada certa mesmo com a
 * parede invertida, a pergunta da unidade diferente, e nada contado duas vezes (de-para de parede, insumo por camada).
 * Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, computeQuantities, emptyModel, point, type CamadaParede } from '../utils/blueprintKernel';
import { gerarLancamentosDeCamadas } from '../utils/blueprintBudget';
import { levantamentoDaVersao } from '../utils/blueprintLevantamento';
import {
  camadasCobertas,
  camadasNoEnvio,
  indiceNaParede,
  medidaDoModelo,
  pecasComModelo,
  valorDaCamada,
  variaveisDasCamadas,
  type CamadaDoEnvio,
  type PecaComModelo,
} from '../utils/blueprintCamadasNoEnvio';
import { aplicarPorId, escolhasDoOrcamento, lancamentosDaLinha, unidadesAPerguntar, type ContextoDoEnvio, type LinhaDoEnvio } from '../utils/blueprintEnvioPorNivel';
import type { TipoDoCatalogo } from '../utils/blueprintCatalogoDeTipos';
import type { ComposicaoDaCamada } from '../utils/blueprintTipos';
import { SinapiType, type BudgetEntry, type SinapiItem } from '../types/budget';

const BLOCO: CamadaParede = { espessuraMm: 140, itemCode: 'I-BLOCO', descricao: 'Bloco', funcao: 'VEDACAO' };
const REBOCO_EXT: CamadaParede = { espessuraMm: 25, itemCode: 'I-ARG', descricao: 'Reboco externo', funcao: 'REVESTIMENTO' };
const REBOCO_INT: CamadaParede = { espessuraMm: 15, itemCode: 'I-ARG', descricao: 'Reboco interno', funcao: 'REVESTIMENTO' };
const MODELO = [REBOCO_EXT, BLOCO, REBOCO_INT];
const medidas = (cs: readonly CamadaParede[]) => cs.map((c) => ({ codigo: c.itemCode, mm: c.espessuraMm }));
const medidaDoModeloDeParede = (nome: string) => medidaDoModelo('PAREDE', nome);
const variaveisDaParede = variaveisDasCamadas;

const item = (code: string, unit: string, price = 10): SinapiItem => ({ code, description: `Composição ${code}`, unit, price, type: SinapiType.COMPOSITION, category: 'x' });
const comp = (codigo: string, unidade: string, medirEm: ComposicaoDaCamada['medirEm']): ComposicaoDaCamada => ({ codigo, descricao: codigo, unidade, medirEm });

function tipo(composicoes: (ComposicaoDaCamada | null)[], extra: Partial<TipoDoCatalogo> = {}): TipoDoCatalogo {
  return {
    id: 't1',
    organizationId: 'o1',
    familia: 'PAREDE',
    nome: 'Externa 14',
    propriedades: { familia: 'PAREDE', funcaoDaParede: 'EXTERNA', camadas: MODELO.map((c) => ({ ...c })), composicoesDasCamadas: composicoes },
    active: true,
    ...extra,
  };
}

describe('a camada certa da parede', () => {
  it('a sequência da parede decide direta ou invertida; simétrica ou mexida, vale o lado de fora', () => {
    const m = medidas(MODELO);
    expect(indiceNaParede(m, m, true, 0)).toBe(0); // direta, mesmo com o lado de fora à direita
    expect(indiceNaParede([...m].reverse(), m, false, 0)).toBe(2); // invertida
    const sim = medidas([REBOCO_INT, BLOCO, REBOCO_INT]);
    expect(indiceNaParede(sim, sim, false, 0)).toBe(0);
    expect(indiceNaParede(sim, sim, true, 0)).toBe(2);
  });

  it('volume = área da face × espessura DA camada; com a parede invertida o reboco externo continua o de 25 mm', () => {
    const camadaExterna: CamadaDoEnvio = { familia: 'PAREDE', indice: 0, medirEm: 'VOLUME', camadasDoModelo: medidas(MODELO) };
    const invertida = variaveisDaParede(4, [...MODELO].reverse().map((c) => ({ itemCode: c.itemCode, espessuraM: c.espessuraMm / 1000 })), false);
    expect(valorDaCamada({ valor: 10, variaveis: invertida }, camadaExterna)).toBeCloseTo(0.25);
    expect(valorDaCamada({ valor: 10, variaveis: invertida }, { ...camadaExterna, medirEm: 'AREA' })).toBe(10);
    expect(valorDaCamada({ valor: 10, variaveis: invertida }, { ...camadaExterna, medirEm: 'COMPRIMENTO' })).toBe(4);
  });
});

describe('os mapeamentos das camadas', () => {
  const itens = new Map([['C-REB', item('C-REB', 'M2')], ['C-ALV', item('C-ALV', 'M3')]]);

  it('uma camada com composição = um mapeamento da medida do modelo; unidade diferente fica marcada; fora do catálogo recusa', () => {
    const r = camadasNoEnvio([tipo([comp('C-REB', 'M2', 'AREA'), comp('C-ALV', 'M3', 'AREA'), comp('C-XXX', 'M2', 'AREA')])], itens);
    expect(r.mapeamentos.map((m) => m.id)).toEqual(['cmp~t1~0', 'cmp~t1~1', 'cmp~t1~2']);
    expect(r.envio.map((e) => [e.mapeamento.id, e.mapeamento.medida, !!e.unidadeDiferente])).toEqual([
      ['cmp~t1~0', medidaDoModeloDeParede('Externa 14'), false],
      ['cmp~t1~1', medidaDoModeloDeParede('Externa 14'), true],
    ]);
    expect(r.envio[1].unidadeDiferente).toEqual({ unidadeDaPlanta: 'M2', equivalencia: null });
    expect(r.divergencias[0].motivo).toMatch(/C-XXX da camada 3 do modelo de parede "Externa 14" não está no catálogo/);
    expect([...r.medidasComComposicao]).toEqual(['PAREDE~Externa 14']);
  });

  it('modelo sem composição, desligado ou de outra família não entra', () => {
    expect(camadasNoEnvio([tipo([null, null, null])], itens).mapeamentos).toEqual([]);
    expect(camadasNoEnvio([tipo([comp('C-REB', 'M2', 'AREA'), null, null], { active: false })], itens).mapeamentos).toEqual([]);
  });

  it('as camadas com composição saem do insumo por camada, na orientação da parede; a parede mexida sai inteira', () => {
    const t = [tipo([comp('C-REB', 'M2', 'AREA'), null, null])];
    const camadas = (cs: readonly CamadaParede[]) => cs.map((c) => ({ itemCode: c.itemCode, espessuraM: c.espessuraMm / 1000 }));
    const peca = (ref: string, modelo: string, cs: readonly CamadaParede[]): PecaComModelo => ({ familia: 'PAREDE', modelo, ref, ambienteRef: null, rotulo: ref, valor: 1, formula: '', comprimentoM: 1, camadas: camadas(cs), externaADireita: false });
    const cob = camadasCobertas(
      [peca('direta', 'Externa 14', MODELO), peca('invertida', 'Externa 14', [...MODELO].reverse()), peca('mexida', 'Externa 14', [BLOCO]), peca('outro-modelo', 'Outro', MODELO)],
      t,
    );
    expect([...cob].sort()).toEqual(['PAREDE:direta#0', 'PAREDE:invertida#2', 'PAREDE:mexida#0']);
  });
});

describe('no envio por nível', () => {
  const reb = item('C-REB', 'M3');
  const variaveis = variaveisDaParede(4, MODELO.map((c) => ({ itemCode: c.itemCode, espessuraM: c.espessuraMm / 1000 })), false);
  const linha: LinhaDoEnvio = {
    medida: medidaDoModeloDeParede('Externa 14'),
    rotuloDaMedida: 'Parede · Externa 14',
    nivel: 'GLOBAL',
    chave: null,
    local: 'Global',
    partes: [{ linha: { ref: 'w1', valor: 10, formula: null, variaveis }, fracao: 1 }],
    onde: {},
  };
  const base = (escolhas?: Map<string, 'EQUIVALENCIA' | 'PLANTA'>, equivalencia: ContextoDoEnvio['envio'][number]['conversao'] | null = null): ContextoDoEnvio => ({
    studyId: 'e1',
    snapshotId: 's1',
    procedencia: 'p',
    envio: [
      {
        mapeamento: { id: 'cmp~t1~0', medida: linha.medida, phase: '', budget_group: 'Camadas de parede' },
        item: reb,
        conversao: { dimensao: 'M2', fator: 1 },
        refs: null,
        camada: { familia: 'PAREDE', indice: 0, medirEm: 'AREA', camadasDoModelo: medidas(MODELO) },
        unidadeDiferente: { unidadeDaPlanta: 'M2', equivalencia },
      },
    ],
    mapeamentos: [{ id: 'cmp~t1~0', medida: linha.medida }],
    alcance: new Map(),
    ...(escolhas ? { escolhasDeUnidade: escolhas } : {}),
  });

  it('unidade diferente sem resposta não sai — a tela pergunta', () => {
    expect(lancamentosDaLinha(linha, base())).toEqual([]);
    expect(unidadesAPerguntar([linha], base()).map((e) => e.mapeamento.id)).toEqual(['cmp~t1~0']);
    expect(unidadesAPerguntar([linha], base(new Map([['cmp~t1~0', 'PLANTA']])))).toEqual([]);
  });

  it('"Enviar na unidade da Planta": a quantidade medida, a unidade da Planta, sem preço e marcada', () => {
    const [e] = lancamentosDaLinha(linha, base(new Map([['cmp~t1~0', 'PLANTA']])));
    expect(e).toMatchObject({ id: 'bp:e1:cmp~t1~0:total', quantity: 10, sinapiItem: { code: 'C-REB', unit: 'M2', price: 0 }, unidadeDiferenteDaComposicao: { unidade: 'M3' } });
  });

  it('"Usar a equivalência": converte como o de-para (fator do cadastro)', () => {
    const eq = { dimensao: 'M2' as const, fator: 0.025, unidadeInformada: { unidade: 'M2', unidadeBase: 'M3', fator: 0.025 } };
    const [e] = lancamentosDaLinha(linha, base(new Map([['cmp~t1~0', 'EQUIVALENCIA']]), eq));
    expect(e.sinapiItem.price).toBe(10);
    expect(e.unidadeDiferenteDaComposicao).toBeUndefined();
    expect(e.quantity).toBeCloseTo(0.25);
    expect(e.unidadeInformada).toEqual({ unidade: 'M2', unidadeBase: 'M3', fator: 0.025 });
  });

  it('o orçamento guarda a resposta; atualizar mantém o preço conferido e troca a marca quando a resposta muda', () => {
    const ctx = base(new Map([['cmp~t1~0', 'PLANTA']]));
    const [nova] = lancamentosDaLinha(linha, ctx);
    const conferida: BudgetEntry = { ...nova, sinapiItem: { ...nova.sinapiItem, price: 42, isOverride: true } };
    expect(escolhasDoOrcamento([conferida], ctx)).toEqual(new Map([['cmp~t1~0', 'PLANTA']]));
    const [regravada] = aplicarPorId([conferida], { por: [nova], tirar: [] }, 'e1').budget;
    expect(regravada.sinapiItem.price).toBe(42);
    const eq = { dimensao: 'M2' as const, fator: 0.025, unidadeInformada: { unidade: 'M2', unidadeBase: 'M3', fator: 0.025 } };
    const [convertida] = lancamentosDaLinha(linha, base(new Map([['cmp~t1~0', 'EQUIVALENCIA']]), eq));
    const [trocada] = aplicarPorId([conferida], { por: [convertida], tirar: [] }, 'e1').budget;
    expect(trocada.unidadeDiferenteDaComposicao).toBeUndefined();
    expect(trocada.sinapiItem.price).toBe(10);
  });
});

describe('do desenho ao levantamento e às linhas de insumo', () => {
  // Uma parede de 4 m × 2,80 m desenhada com o modelo "Externa 14", sem ambiente (a ordem fica a do modelo).
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyBatch(m, [{ type: 'AddWall', levelId: m.levels[0].id, a: point(0, 0), b: point(4000, 0), thicknessMm: 180, heightMm: 2800, camadas: MODELO.map((c) => ({ ...c })), modelo: 'Externa 14' }]).model;
  const quant = computeQuantities(m);
  const lev = levantamentoDaVersao(m, quant, { torres: [], torreDaUnidade: new Map() });
  const medida = medidaDoModeloDeParede('Externa 14');

  it('o levantamento traz a medida do modelo: uma linha por parede, com a área, o comprimento e as camadas', () => {
    expect(lev.versao).toBe('levantamento-5');
    expect(lev.medidas.find((x) => x.medida === medida)).toMatchObject({ rotulo: 'Parede · Externa 14', dimensao: 'M2', nivel: 'PAVIMENTO' });
    const linhas = lev.linhas.filter((l) => l.medida === medida);
    expect(linhas).toHaveLength(1);
    expect(linhas[0].valor).toBeCloseTo(quant.paredes[0].areaFaceLiquidaM2);
    expect(linhas[0].variaveis).toMatchObject({ comprimentoM: 4, camadas: 3, camada1: 'I-ARG', camada1Mm: 25, camada2: 'I-BLOCO', camada2Mm: 140 });
    // O volume do reboco externo sai da linha como o kernel mede a camada.
    const volume = valorDaCamada(linhas[0], { familia: 'PAREDE', indice: 0, medirEm: 'VOLUME', camadasDoModelo: medidas(MODELO) });
    expect(volume).toBeCloseTo(quant.paredes[0].camadas[0].volumeM3);
  });

  it('a camada coberta pela composição sai das linhas de insumo; as outras continuam', () => {
    const itens = new Map([['I-ARG', item('I-ARG', 'M3')], ['I-BLOCO', item('I-BLOCO', 'M3')]]);
    const ctx = { studyId: 'e1', studyName: 'E', snapshotId: 's1', snapshotHash: 'h'.repeat(64), revision: 1 };
    const todas = gerarLancamentosDeCamadas(quant, itens, ctx);
    const cob = camadasCobertas(pecasComModelo(m, quant), [tipo([comp('C-REB', 'M2', 'AREA'), null, null])]);
    const sem = gerarLancamentosDeCamadas(quant, itens, ctx, new Map(), cob);
    const volume = (r: typeof todas, code: string) => r.entries.filter((e) => e.sinapiItem.code === code).reduce((s, e) => s + e.quantity, 0);
    expect(volume(sem, 'I-BLOCO')).toBeCloseTo(volume(todas, 'I-BLOCO'));
    // Sai só o reboco externo (25 mm); o interno (15 mm) segue como insumo.
    expect(volume(sem, 'I-ARG')).toBeCloseTo(volume(todas, 'I-ARG') * (15 / 40));
  });
});
