/**
 * F3b dos 5 níveis (15/12/2026) — os "Itens do desenho" (família direta) na tela do levantamento: situação de cada linha
 * no orçamento aberto, as que esta versão não gera mais e o plano de Adicionar / Atualizar / Retirar, gravado pelo MESMO
 * `aplicarPorId` do de-para. Dados SINTÉTICOS (o repositório é público).
 */
import { describe, it, expect } from 'vitest';
import type { BudgetEntry } from '../types';
import { aplicarPorId } from '../utils/blueprintEnvioPorNivel';
import { familiaDoDesenho, linhasDoDesenho, orfasDoDesenho, planoDoDesenho } from '../utils/blueprintItensDoDesenho';

const entrada = (id: string, quantity: number, snapshot = 'snap-2', code = 'IT-1', extra: Partial<BudgetEntry> = {}) =>
  ({
    id,
    quantity,
    sinapiItem: { code, description: `Item ${code}`, unit: 'M2', price: 10 },
    phase: 'Alvenaria',
    group: 'Planta Inteligente',
    calculationMemory: { variables: { snapshot } },
    ...extra,
  }) as unknown as BudgetEntry;
const ids = (b: readonly BudgetEntry[]) => b.map((e) => String(e.id));

const CAMADA = 'bp:std:camada:IT-1:REVESTIMENTO';
const ESQUADRIA = 'bp:std:esquadria:P80x210';
const PARTE = 'bp:std:esquadria-parte:VIDRO:VID-6';
const GERADAS = [entrada(CAMADA, 40), entrada(ESQUADRIA, 3, 'snap-2', 'KIT-P'), entrada(PARTE, 2.5, 'snap-2', 'VID-6'), entrada('bp:std:m1:total', 99)];

describe('linhasDoDesenho', () => {
  it('só a família direta; família pelo id; situação contra o orçamento aberto', () => {
    const orcamento = [
      entrada(CAMADA, 40, 'snap-1'), // mesma quantidade, versão anterior
      entrada(ESQUADRIA, 2, 'snap-2', 'KIT-P'), // quantidade mudou
      entrada('manual', 1),
    ];
    const l = linhasDoDesenho(GERADAS, orcamento, 'std', 'snap-2');
    expect(l.map((x) => [x.id, x.rotuloDaFamilia, x.situacao])).toEqual([
      [CAMADA, 'Camadas de parede', 'VERSAO_ANTERIOR'],
      [ESQUADRIA, 'Esquadrias', 'QUANTIDADE_MUDOU'],
      [PARTE, 'Partes da esquadria', 'FORA'],
    ]);
    expect(familiaDoDesenho(PARTE, 'std')).toBe('esquadria-parte');
  });

  it('item trocado à mão no orçamento conta como diferente (Atualizar regrava); igual e da versão = No orçamento', () => {
    const l = linhasDoDesenho(GERADAS, [entrada(CAMADA, 40, 'snap-2', 'OUTRO'), entrada(PARTE, 2.5, 'snap-2', 'VID-6')], 'std', 'snap-2');
    expect(l.find((x) => x.id === CAMADA)).toMatchObject({ situacao: 'QUANTIDADE_MUDOU', detalhe: expect.stringMatching(/do item OUTRO/) });
    expect(l.find((x) => x.id === PARTE)?.situacao).toBe('NO_ORCAMENTO');
  });
});

describe('orfasDoDesenho', () => {
  it('a linha direta desta planta que a versão não gera mais; não conta de-para, medida à mão nem outra planta', () => {
    const orcamento = [entrada('bp:std:camada:SAIU:REBOCO', 5), entrada(CAMADA, 40), entrada('bp:std:m9:total', 1), entrada('bp:std:med:f1', 1), entrada('bp:outra:camada:X:Y', 1)];
    expect(ids(orfasDoDesenho(GERADAS, orcamento, 'std'))).toEqual(['bp:std:camada:SAIU:REBOCO']);
  });
});

describe('planoDoDesenho + aplicarPorId', () => {
  const ORCAMENTO = [
    entrada('manual', 7),
    entrada('bp:std:med:forma-1', 3),
    entrada('bp:std:m1:total', 50, 'snap-1'),
    entrada(CAMADA, 30, 'snap-1', 'IT-1', { bdi: 22, costCenterId: 'cc-9' } as Partial<BudgetEntry>),
    entrada(ESQUADRIA, 3, 'snap-2', 'KIT-P'),
  ];
  const linhas = () => linhasDoDesenho(GERADAS, ORCAMENTO, 'std', 'snap-2');

  it('Adicionar só a marcada: entra a parte, nada mais muda (de-para, medida à mão, as outras diretas)', () => {
    const p = planoDoDesenho('ADICIONAR', linhas().filter((l) => l.id === PARTE));
    const r = aplicarPorId(ORCAMENTO, p, 'std');
    expect(ids(r.budget)).toEqual([...ids(ORCAMENTO), PARTE]);
    expect(r).toMatchObject({ adicionadas: 1, atualizadas: 0, removidas: 0 });
    expect(r.budget.find((e) => e.id === CAMADA)?.quantity).toBe(30);
  });

  it('Atualizar regrava no lugar (fica o BDI e o centro de custo) e ignora a que não está no orçamento', () => {
    const p = planoDoDesenho('ATUALIZAR', linhas().filter((l) => l.id === CAMADA || l.id === PARTE));
    expect(p.ignoradas).toBe(1);
    const r = aplicarPorId(ORCAMENTO, p, 'std');
    expect(ids(r.budget)).toEqual(ids(ORCAMENTO));
    expect(r.budget[3]).toMatchObject({ quantity: 40, bdi: 22, costCenterId: 'cc-9' });
    expect(r.budget[3].calculationMemory?.variables?.snapshot).toBe('snap-2');
  });

  it('Retirar tira só as marcadas que estão no orçamento', () => {
    const p = planoDoDesenho('RETIRAR', linhas());
    expect(p).toMatchObject({ tirar: [CAMADA, ESQUADRIA], ignoradas: 1 });
    expect(ids(aplicarPorId(ORCAMENTO, p, 'std').budget)).toEqual(['manual', 'bp:std:med:forma-1', 'bp:std:m1:total']);
  });
});
