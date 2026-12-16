/**
 * F2 (14/12/2026) — a tela "Levantamento da Planta": linhas por nível, situação de cada linha no orçamento aberto e
 * pendências. F3 (15/12): a situação é por LINHA (id por nível × local). Levantamento SINTÉTICO montado à mão (o
 * repositório é público); o levantamento em si tem a suíte dele (blueprintLevantamento.test.ts) e o envio por nível a
 * dele (blueprintEnvioPorNivel.test.ts).
 */
import { describe, it, expect } from 'vitest';
import type { BudgetEntry, SinapiItem } from '../types';
import type { Levantamento, LinhaDoLevantamento, NivelDoLevantamento } from '../utils/blueprintLevantamento';
import { NIVEIS_DO_LEVANTAMENTO } from '../utils/blueprintLevantamento';
import type { Cobertura, LinhaDeCobertura } from '../utils/blueprintCoberturaOrcamento';
import {
  deParaDasMedidas,
  formatarQuantidade,
  linhasDaTela,
  pendenciasDoLevantamento,
  planilhaDoLevantamento,
  type DeParaDaMedida,
} from '../utils/blueprintLevantamentoNaTela';
import { indiceDoOrcamento, situacaoDaLinha, type ContextoDoEnvio, type MapeamentoDoEnvio } from '../utils/blueprintEnvioPorNivel';

const linha = (x: Partial<LinhaDoLevantamento> & Pick<LinhaDoLevantamento, 'medida' | 'ref' | 'valor'>): LinhaDoLevantamento => ({
  rotulo: x.ref,
  formula: 'L × A',
  variaveis: { L: 1 },
  pavimento: null,
  torres: [],
  motivoDaTorre: 'SEM_TORRE',
  unidade: null,
  ambiente: null,
  ...x,
});

/** Térreo (Torre A) listado DEPOIS do Pavimento 1 (sem ligação): a tela ordena pela elevação. */
const LEV: Levantamento = {
  versao: 'levantamento-4',
  pavimentos: [
    { uid: 'p1', nome: 'Pavimento 1', elevacaoMm: 3000, situacao: { tipo: 'SEM_TORRE' } },
    { uid: 'p0', nome: 'Térreo', elevacaoMm: 0, situacao: { tipo: 'TORRE', torreId: 'tA', torre: 'Torre A', andares: [] } },
  ],
  torres: [
    { id: 'tA', nome: 'Torre A' },
    { id: 'tB', nome: 'Torre B' },
  ],
  unidades: [
    { chave: 'u305', numero: '305', pavimento: 'p0' },
    { chave: 'u101', numero: '101', pavimento: 'p0' },
  ],
  motivoSemTorre: null,
  medidas: [
    { medida: 'PISO', rotulo: 'Área de piso', dimensao: 'M2', total: 50, nivel: 'AMBIENTE', motivo: null },
    { medida: 'PAREDE', rotulo: 'Área de parede', dimensao: 'M2', total: 20, nivel: 'PAVIMENTO', motivo: 'A peça não é de um ambiente só: chega ao pavimento e à torre.' },
    { medida: 'TERRA', rotulo: 'Escavação', dimensao: 'M3', total: 100, nivel: 'GLOBAL', motivo: 'É do terreno ou da obra inteira: a soma dos pavimentos não dá o total.' },
    { medida: 'NADA', rotulo: 'Rodapé', dimensao: 'M', total: 0, nivel: 'GLOBAL', motivo: 'Nada desta medida no desenho.' },
  ],
  linhas: [
    linha({ medida: 'PISO', ref: 's1', rotulo: 'Sala 101', valor: 20, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 1 }], unidade: 'u101', ambiente: 's1' }),
    linha({ medida: 'PISO', ref: 's2', rotulo: 'Sala 305', valor: 18, pavimento: 'p0', torres: [{ torreId: 'tB', fracao: 1 }], unidade: 'u305', ambiente: 's2' }),
    linha({ medida: 'PISO', ref: 's3', rotulo: 'Hall', valor: 12, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 0.5 }, { torreId: 'tB', fracao: 0.5 }], ambiente: 's3' }),
    linha({ medida: 'PAREDE', ref: 'w1', rotulo: 'Parede da divisa', valor: 8, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 0.5 }, { torreId: 'tB', fracao: 0.5 }] }),
    linha({ medida: 'PAREDE', ref: 'w2', rotulo: 'Parede solta', valor: 12, pavimento: 'p1' }),
    linha({ medida: 'TERRA', ref: 'terreno', rotulo: 'Terraplenagem', valor: 100 }),
  ],
};

const somaPorMedida = (nivel: NivelDoLevantamento, lev = LEV) => {
  const out = new Map<string, number>();
  for (const l of linhasDaTela(lev, nivel, new Map())) out.set(l.medida, (out.get(l.medida) ?? 0) + l.quantidade);
  return out;
};

const local = (nivel: NivelDoLevantamento, medida: string, lev = LEV) =>
  linhasDaTela(lev, nivel, new Map())
    .filter((l) => l.medida === medida)
    .map((l) => [l.local, Math.round(l.quantidade * 100) / 100]);

describe('linhasDaTela — uma linha por medida × local do nível', () => {
  it.each(NIVEIS_DO_LEVANTAMENTO)('%s: cada medida soma o Global (nada some, nada conta duas vezes)', (nivel) => {
    const soma = somaPorMedida(nivel);
    expect(soma.get('PISO')).toBeCloseTo(50);
    expect(soma.get('PAREDE')).toBeCloseTo(20);
    expect(soma.get('TERRA')).toBeCloseTo(100);
    // Medida sem nada no desenho não vira linha.
    expect(soma.has('NADA')).toBe(false);
  });

  it('Global: a obra inteira numa linha por medida', () => {
    expect(local('GLOBAL', 'PISO')).toEqual([['Toda a obra', 50]]);
  });

  it('Torre: a peça dividida entra pela fração; o que não tem torre vai para "Sem torre", por último', () => {
    expect(local('TORRE', 'PISO')).toEqual([['Torre A', 26], ['Torre B', 24]]);
    expect(local('TORRE', 'PAREDE')).toEqual([['Torre A', 4], ['Torre B', 4], ['Sem torre', 12]]);
  });

  it('Pavimento: na ordem da elevação, não na do cadastro', () => {
    expect(local('PAVIMENTO', 'PAREDE')).toEqual([['Térreo', 8], ['Pavimento 1', 12]]);
  });

  it('Unidade: na ordem natural do número, a área comum por último', () => {
    expect(local('UNIDADE', 'PISO')).toEqual([['Un. 101', 20], ['Un. 305', 18], ['Áreas comuns', 12]]);
  });

  it('Ambiente: pelo nome do ambiente, com o pavimento, a torre e a unidade ao lado', () => {
    const linhas = linhasDaTela(LEV, 'AMBIENTE', new Map()).filter((l) => l.medida === 'PISO');
    expect(linhas.map((l) => [l.local, l.pavimento, l.torre, l.unidade])).toEqual([
      ['Hall', 'Térreo', 'Torre A e Torre B', ''],
      ['Sala 101', 'Térreo', 'Torre A', 'Un. 101'],
      ['Sala 305', 'Térreo', 'Torre B', 'Un. 305'],
    ]);
  });

  it('nível mais fino que o alcance da medida: "Nível indisponível", no nível a que ela chega, com o motivo', () => {
    const parede = tela('AMBIENTE').filter((l) => l.medida === 'PAREDE');
    expect(parede.map((l) => [l.nivel, l.local, l.situacao])).toEqual([
      ['PAVIMENTO', 'Térreo', 'NIVEL_INDISPONIVEL'],
      ['PAVIMENTO', 'Pavimento 1', 'NIVEL_INDISPONIVEL'],
    ]);
    expect(parede[0].detalhe).toMatch(/^Chega até pavimento\. A peça não é de um ambiente só.* Vai ao orçamento por pavimento\.$/);
    const terra = linhasDaTela(LEV, 'TORRE', comItemEmTudo).filter((l) => l.medida === 'TERRA');
    expect(terra.map((l) => [l.nivel, l.local, l.situacao])).toEqual([['GLOBAL', 'Toda a obra', 'NIVEL_INDISPONIVEL']]);
  });

  it('estudo sem torres: o nível Torre mostra tudo no Global, com o motivo do estudo', () => {
    const semTorre = { ...LEV, motivoSemTorre: 'A planta não está ligada a um Empreendimento com torres.' };
    const linhas = linhasDaTela(semTorre, 'TORRE', comItemEmTudo);
    expect(new Set(linhas.map((l) => l.nivel))).toEqual(new Set(['GLOBAL']));
    expect(linhas.every((l) => l.situacao === 'NIVEL_INDISPONIVEL' && l.detalhe.startsWith(semTorre.motivoSemTorre))).toBe(true);
  });

  it('a memória da linha guarda os elementos e a fração de cada um', () => {
    const torreA = linhasDaTela(LEV, 'TORRE', new Map()).find((l) => l.medida === 'PISO' && l.chave === 'tA')!;
    expect(torreA.partes.map((p) => [p.linha.rotulo, p.fracao])).toEqual([['Sala 101', 1], ['Hall', 0.5]]);
  });

  it('onde a linha fica no orçamento: só o que é UM (a linha de duas torres não diz torre); nada no Global', () => {
    const onde = (nivel: NivelDoLevantamento, medida: string) => linhasDaTela(LEV, nivel, new Map()).filter((l) => l.medida === medida).map((l) => l.onde);
    expect(onde('GLOBAL', 'PISO')).toEqual([{}]);
    expect(onde('TORRE', 'PISO')).toEqual([{ tower: 'Torre A' }, { tower: 'Torre B' }]);
    expect(onde('PAVIMENTO', 'PAREDE')).toEqual([{ floor: 'Térreo' }, { floor: 'Pavimento 1' }]);
    expect(onde('UNIDADE', 'PISO')).toEqual([
      { tower: 'Torre A', floor: 'Térreo', unit: '101' },
      { tower: 'Torre B', floor: 'Térreo', unit: '305' },
      { floor: 'Térreo' },
    ]);
    expect(onde('AMBIENTE', 'PISO')[1]).toEqual({ tower: 'Torre A', floor: 'Térreo', unit: '101', room: 'Sala 101' });
  });
});

// ── Situação no orçamento ────────────────────────────────────────────────────

const cob = (medidaId: string, estado: LinhaDeCobertura['estado'], itemCode = ''): LinhaDeCobertura => ({
  medidaId,
  rotulo: medidaId,
  dimensao: 'M2',
  quantidade: 1,
  estado,
  itemCode,
  precoUnitario: null,
  valor: null,
});
const COBERTURA: Pick<Cobertura, 'linhas'> = {
  linhas: [cob('PISO', 'COM_PRECO', '87251'), cob('PAREDE', 'COM_PRECO', '87500'), cob('TERRA', 'SEM_MAPEAMENTO')],
};
const item = (code: string) => ({ code, description: `Item ${code}`, unit: 'M2', price: 1 }) as unknown as SinapiItem;
const ENVIO: MapeamentoDoEnvio[] = [
  { mapeamento: { id: 'm1', medida: 'PISO', phase: 'Pisos', budget_group: 'Acabamentos' }, item: item('87251'), conversao: { dimensao: 'M2', fator: 1 }, refs: null },
  { mapeamento: { id: 'm2', medida: 'PAREDE', phase: 'Paredes', budget_group: 'Acabamentos' }, item: item('87500'), conversao: { dimensao: 'M2', fator: 1 }, refs: null },
];
const CTX: ContextoDoEnvio = {
  studyId: 'std',
  snapshotId: 'snap-2',
  procedencia: 'Gerado da planta de teste.',
  envio: ENVIO,
  // m9: desligado — a linha antiga dele no orçamento ainda é da medida.
  mapeamentos: [{ id: 'm1', medida: 'PISO' }, { id: 'm2', medida: 'PAREDE' }, { id: 'm9', medida: 'PISO' }],
  alcance: new Map(LEV.medidas.map((m) => [m.medida, m.nivel])),
};
const DE_PARA = deParaDasMedidas({ levantamento: LEV, cobertura: COBERTURA, envio: ENVIO });
const comItemEmTudo = new Map<string, DeParaDaMedida>(LEV.medidas.map((m) => [m.medida, { estado: 'COM_ITEM', detalhe: '', itens: [] }]));
const entrada = (id: string, quantity: number, snapshot = 'snap-2') =>
  ({ id, quantity, sinapiItem: item('87251'), calculationMemory: { variables: { snapshot } } }) as unknown as BudgetEntry;
function tela(nivel: NivelDoLevantamento, orcamento: BudgetEntry[] = [], dePara: ReadonlyMap<string, DeParaDaMedida> = DE_PARA) {
  const indice = indiceDoOrcamento(orcamento, CTX);
  return linhasDaTela(LEV, nivel, dePara, (l) => situacaoDaLinha(l, indice, CTX));
}
const situacaoPorMedida = (nivel: NivelDoLevantamento, orcamento: BudgetEntry[]) =>
  Object.fromEntries(tela(nivel, orcamento).map((l) => [`${l.medida}|${l.local}`, l.situacao]));

describe('deParaDasMedidas — o que o de-para diz de cada medida', () => {
  it('com mapeamento que gera linha = COM_ITEM, com os itens; sem = Sem item', () => {
    expect(Object.fromEntries([...DE_PARA].map(([k, v]) => [k, v.estado]))).toMatchObject({ PISO: 'COM_ITEM', PAREDE: 'COM_ITEM', TERRA: 'SEM_ITEM' });
    expect(DE_PARA.get('PISO')!.itens).toEqual([{ codigo: '87251', descricao: 'Item 87251' }]);
  });

  it('sem envio, a cobertura da prévia decide Sem item (sem de-para, item fora do catálogo, desligado) e Unidade incompatível', () => {
    const d = deParaDasMedidas({
      levantamento: LEV,
      cobertura: { linhas: [cob('PISO', 'UNIDADE_INCOMPATIVEL', '87251'), cob('PAREDE', 'ITEM_AUSENTE', '00000'), cob('TERRA', 'DESLIGADO', '11111')] },
      envio: [],
    });
    expect(Object.fromEntries([...d].map(([k, v]) => [k, v.estado]))).toMatchObject({ PISO: 'UNIDADE_INCOMPATIVEL', PAREDE: 'SEM_ITEM', TERRA: 'SEM_ITEM' });
    expect(d.get('PISO')!.detalhe).toMatch(/sai em m², e o item 87251/);
    expect(d.get('PAREDE')!.detalhe).toMatch(/00000 do de-para não está no catálogo/);
    expect(d.get('TERRA')!.detalhe).toMatch(/desligado/);
  });
});

describe('situação de cada LINHA no orçamento aberto', () => {
  it('igual ao que a versão gera = No orçamento; sem linha = Fora; sem de-para = Sem item', () => {
    expect(situacaoPorMedida('GLOBAL', [entrada('bp:std:m1:total', 50), entrada('manual', 7)])).toEqual({
      'PISO|Toda a obra': 'NO_ORCAMENTO',
      'PAREDE|Toda a obra': 'FORA',
      'TERRA|Toda a obra': 'SEM_ITEM',
    });
  });

  it('quantidade diferente, ou linha de um mapeamento que não gera mais = Quantidade mudou', () => {
    expect(situacaoPorMedida('GLOBAL', [entrada('bp:std:m1:total', 45)])['PISO|Toda a obra']).toBe('QUANTIDADE_MUDOU');
    expect(situacaoPorMedida('GLOBAL', [entrada('bp:std:m1:total', 50), entrada('bp:std:m9:total', 3)])['PISO|Toda a obra']).toBe('QUANTIDADE_MUDOU');
  });

  it('mesma quantidade, versão anterior = "Versão anterior"', () => {
    expect(situacaoPorMedida('GLOBAL', [entrada('bp:std:m1:total', 50, 'snap-1')])['PISO|Toda a obra']).toBe('VERSAO_ANTERIOR');
  });

  it('por linha: no nível Torre, só a Torre A está no orçamento', () => {
    const s = situacaoPorMedida('TORRE', [entrada('bp:std:m1:torre~tA', 26)]);
    expect(s).toMatchObject({ 'PISO|Torre A': 'NO_ORCAMENTO', 'PISO|Torre B': 'FORA' });
  });

  it('a medida está no orçamento por outro nível: a linha fica Fora e diz que adicionar troca o nível', () => {
    const l = tela('PAVIMENTO', [entrada('bp:std:m1:total', 50)]).find((x) => x.medida === 'PISO')!;
    expect(l.situacao).toBe('FORA');
    expect(l.detalhe).toMatch(/por global: adicionar esta linha troca o nível/);
  });

  it('a medida no orçamento num nível que ela não alcança não vira "Nível indisponível": a situação dela vale', () => {
    const parede = tela('AMBIENTE', [entrada('bp:std:m2:pav~p0', 8)]).filter((l) => l.medida === 'PAREDE');
    expect(parede.map((l) => l.situacao)).toEqual(['NO_ORCAMENTO', 'NIVEL_INDISPONIVEL']);
  });

  it('só a linha com item pode ser marcada', () => {
    expect(Object.fromEntries(tela('GLOBAL').map((l) => [l.medida, l.comItem]))).toEqual({ PISO: true, PAREDE: true, TERRA: false });
  });
});

describe('pendenciasDoLevantamento', () => {
  it('pavimento sem ligação, peças sem torre, o que se resolve no de-para e a quantidade que mudou', () => {
    const p = pendenciasDoLevantamento(LEV, DE_PARA, tela('GLOBAL', [entrada('bp:std:m1:total', 45)]));
    expect(p.map((x) => x.id)).toEqual(['pavimentos', 'pecas-sem-torre', 'sem-item', 'mudou']);
    expect(p[0].texto).toMatch(/1 pavimento\(s\) sem ligação .*: Pavimento 1\./);
    expect(p[1].texto).toMatch(/^2 peça\(s\) sem torre/);
    expect(p[2]).toMatchObject({ noDePara: true });
    expect(p[2].texto).toMatch(/Escavação/);
    expect(p[3].texto).toMatch(/Área de piso.*Atualizar para esta versão/);
  });

  it('estudo sem torres: só o motivo, sem contar peça por peça; linhas de de-para apagado oferecem a retirada', () => {
    const p = pendenciasDoLevantamento({ ...LEV, motivoSemTorre: 'Sem Empreendimento.' }, DE_PARA, tela('GLOBAL'), 2);
    expect(p.map((x) => x.id)).toEqual(['sem-torre', 'sem-item', 'orfas']);
    expect(p[2]).toMatchObject({ retirarOrfas: true });
    expect(p[2].texto).toMatch(/^2 linha\(s\) do orçamento vêm de um de-para que não existe mais/);
  });
});

describe('formatação e planilha', () => {
  it('quantidade com a unidade da medida', () => {
    expect(formatarQuantidade(1234.5, 'M2')).toBe('1.234,50 m²');
    expect(formatarQuantidade(12, 'UN')).toBe('12 un');
    expect(formatarQuantidade(2.5, 'UN')).toBe('2,50 un');
  });

  it('a planilha tem o cabeçalho e números como número', () => {
    const p = planilhaDoLevantamento(tela('TORRE'));
    expect(p[0]).toEqual(['Medida', 'Nível', 'Local', 'Torre', 'Pavimento', 'Unidade', 'Quantidade', 'Unidade de medida', 'Elementos', 'Itens do de-para', 'Situação no orçamento', 'Detalhe']);
    expect(p[1]).toEqual(['Área de piso', 'Torre', 'Torre A', 'Torre A', 'Térreo', 'Un. 101', 26, 'm²', 2, '87251', 'Fora', expect.any(String)]);
  });
});
