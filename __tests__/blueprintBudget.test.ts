/**
 * RF-122 — de-para entre a geometria e o orçamento.
 *
 * O caso central aqui não é "gera linha". É **RECUSAR** de-para com unidade
 * incompatível: é o único erro desta camada que não se anuncia sozinho. Uma
 * linha gerada a partir de m² num item cotado por metro sai plausível, passa
 * pela revisão e só aparece na compra do material.
 *
 * Como em `blueprintQuantities.test.ts`, os valores esperados são calculados à
 * mão no comentário de cada caso, nunca copiados da saída.
 */

import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  computeQuantities,
  emptyModel,
  point,
  type CamadaParede,
  type Command,
  type Quantitativos,
} from '../utils/blueprintKernel';
import {
  MEDIDAS,
  aplicarNoOrcamento,
  dimensaoDaUnidade,
  gerarLancamentos,
  gerarLancamentosDeCamadas,
  prefixoDoEstudo,
  resumoDasMedidas,
  type MapeamentoOrcamento,
  type MapeamentoResolvido,
} from '../utils/blueprintBudget';
import type { BudgetEntry, SinapiItem } from '../types/budget';
import { SinapiType } from '../types/budget';
import { HIPOTESES_ARMADURA_PADRAO, armaduraDoModelo } from '../utils/blueprintArmadura';

const H = 2800;
const T = 150;

const CTX = {
  studyId: 'estudo-1',
  studyName: 'Casa térrea',
  snapshotId: 'snap-1',
  snapshotHash: 'abcdef0123456789',
  revision: 3,
};

/** Sala 4 × 3 m, parede de 150 mm, sem abertura. */
function quantSala(nome = 'Sala'): Quantitativos {
  const r = applyCommand(emptyModel(), {
    type: 'AddLevel',
    name: 'Térreo',
    elevationMm: 0,
    defaultHeightMm: H,
  });
  const levelId = r.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({
    type: 'AddWall',
    levelId,
    a: point(ax, ay),
    b: point(bx, by),
    thicknessMm: T,
    heightMm: H,
  });

  const built = applyBatch(r.model, [
    w(0, 0, 4000, 0),
    w(4000, 0, 4000, 3000),
    w(4000, 3000, 0, 3000),
    w(0, 3000, 0, 0),
  ]).model;

  const comNome = applyCommand(built, {
    type: 'NameSpace',
    spaceId: built.spaces[0].id,
    name: nome,
  }).model;

  return computeQuantities(comNome);
}

function item(code: string, unit: string, price = 100): SinapiItem {
  return {
    code,
    description: `Item ${code}`,
    unit,
    price,
    type: SinapiType.COMPOSITION,
    category: 'Material',
  };
}

function mapa(over: Partial<MapeamentoOrcamento> = {}): MapeamentoOrcamento {
  return {
    id: 'm1',
    organization_id: 'org',
    medida: 'AREA_PISO',
    item_code: '87251',
    phase: 'Acabamento',
    budget_group: 'Revestimentos',
    agrupamento: 'TOTAL',
    filtro_ambiente: [],
    active: true,
    ...over,
  };
}

function resolvido(m: MapeamentoOrcamento, it: SinapiItem | null): MapeamentoResolvido[] {
  return [{ mapeamento: m, item: it }];
}

describe('de-para · a trava de unidade', () => {
  it('RECUSA área de piso apontada para item cotado por metro linear', () => {
    // É o erro que este módulo existe para impedir. A sala tem 10,97 m² de piso
    // e 14,00 m de perímetro; mandar a área para um item por metro geraria uma
    // linha com 10,97 "metros" de rodapé — 22% a menos, e nada denunciaria.
    const q = quantSala();
    const r = gerarLancamentos(q, resolvido(mapa(), item('87251', 'M')), CTX);

    expect(r.entries, 'nenhuma linha pode ser gerada').toHaveLength(0);
    expect(r.divergencias).toHaveLength(1);
    expect(r.divergencias[0].motivo).toContain('M2');
    expect(r.divergencias[0].motivo).toContain('plausível e errado');
  });

  it('aceita a mesma dimensão escrita de outro jeito', () => {
    // O SINAPI é irregular: 'M2', 'M²', 'm2'. Reprovar grafia correta empurraria
    // o usuário a desligar a trava — e trava desligada é pior que trava nenhuma,
    // porque dá a impressão de que alguém conferiu.
    for (const unidade of ['M2', 'M²', 'm2', 'M 2']) {
      const r = gerarLancamentos(quantSala(), resolvido(mapa(), item('87251', unidade)), CTX);
      expect(r.divergencias, `unidade "${unidade}" deveria passar`).toHaveLength(0);
      expect(r.entries).toHaveLength(1);
    }
  });

  it('unidade que ninguém reconhece também é recusada', () => {
    // 'VB' (verba) não tem dimensão. Deixar passar seria pior que reprovar: a
    // quantidade viraria multiplicador de um preço fechado.
    const r = gerarLancamentos(quantSala(), resolvido(mapa(), item('87251', 'VB')), CTX);
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias[0].motivo).toContain('não reconhecida');
  });

  it('normaliza unidade de forma previsível', () => {
    expect(dimensaoDaUnidade('M2')).toBe('M2');
    expect(dimensaoDaUnidade('m³')).toBe('M3');
    expect(dimensaoDaUnidade('ML')).toBe('M');
    expect(dimensaoDaUnidade('UND')).toBe('UN');
    expect(dimensaoDaUnidade('VB')).toBeNull();
    expect(dimensaoDaUnidade(undefined)).toBeNull();
  });

  it('item ausente do catálogo vira divergência, não linha vazia', () => {
    const r = gerarLancamentos(quantSala(), resolvido(mapa(), null), CTX);
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias[0].motivo).toContain('não encontrado');
  });

  it('medida que não existe no catálogo é recusada', () => {
    // Era `AREA_TELHADO` — que passou a EXISTIR em 04/09/2026 (telhado, kernel
    // 0.12.0). Piscina não é família da planta, e é improvável que venha a ser.
    const r = gerarLancamentos(
      quantSala(),
      resolvido(mapa({ medida: 'AREA_PISCINA' }), item('87251', 'M2')),
      CTX,
    );
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias[0].motivo).toContain('não existe');
  });

  it('toda medida do catálogo declara uma dimensão conhecida', () => {
    // Trava de coerência do próprio catálogo: medida sem dimensão passaria pela
    // verificação de unidade sem ser verificada.
    for (const m of MEDIDAS) {
      expect(['M2', 'M', 'M3', 'UN', 'KG'], `medida ${m.id}`).toContain(m.dimensao);
    }
  });
});

describe('de-para · quantidade gerada', () => {
  it('a quantidade é a área de PISO, não a de eixo', () => {
    // Sala 4 × 3 com parede de 150 mm:
    //   eixo = 12,00 m²   piso = 3,85 × 2,85 = 10,9725 m²
    // Se a linha saísse com 12,00 estaria comprando 9,4% de piso a mais.
    const r = gerarLancamentos(quantSala(), resolvido(mapa(), item('87251', 'M2')), CTX);

    expect(r.entries[0].quantity).toBeCloseTo(10.9725, 3);
    expect(r.entries[0].quantity).not.toBeCloseTo(12, 2);
  });

  it('rodapé sai em metro, e o item por metro é aceito', () => {
    // Perímetro de eixo = 2 × (4 + 3) = 14,00 m, sem porta para descontar; quant-1.32.0: rodapé pela FACE INTERNA — 4 cantos × 0,15 = 0,60 m a menos que o eixo → 13,40.
    const r = gerarLancamentos(
      quantSala(),
      resolvido(mapa({ medida: 'COMPRIMENTO_RODAPE' }), item('88489', 'M')),
      CTX,
    );
    expect(r.entries[0].quantity).toBeCloseTo(13.4, 2);
  });

  it('parede de duas faces é o dobro de uma face', () => {
    // Face líquida total = 14,00 m × 2,80 m = 39,20 m²; duas faces = 78,40 m².
    const q = quantSala();
    const uma = gerarLancamentos(
      q,
      resolvido(mapa({ medida: 'AREA_PAREDE_UMA_FACE' }), item('X', 'M2')),
      CTX,
    );
    const duas = gerarLancamentos(
      q,
      resolvido(mapa({ medida: 'AREA_PAREDE_DUAS_FACES' }), item('X', 'M2')),
      CTX,
    );

    expect(uma.entries[0].quantity).toBeCloseTo(39.2, 2);
    expect(duas.entries[0].quantity).toBeCloseTo(78.4, 2);
  });

  it('volume de alvenaria em m³ exige item em m³', () => {
    // 39,20 m² × 0,15 m = 5,88 m³.
    const q = quantSala();
    const ok = gerarLancamentos(
      q,
      resolvido(mapa({ medida: 'VOLUME_ALVENARIA' }), item('X', 'M3')),
      CTX,
    );
    expect(ok.entries[0].quantity).toBeCloseTo(5.88, 2);

    const errado = gerarLancamentos(
      q,
      resolvido(mapa({ medida: 'VOLUME_ALVENARIA' }), item('X', 'M2')),
      CTX,
    );
    expect(errado.entries).toHaveLength(0);
  });
});

describe('de-para · vão livre não é esquadria', () => {
  /** Sala 4 × 3 com uma abertura de 900 mm na parede de baixo. */
  function salaComPeitoril(
    kind: 'door' | 'window' | 'passage',
    sillMm: number,
  ): Quantitativos {
    const r = applyCommand(emptyModel(), {
      type: 'AddLevel',
      name: 'Térreo',
      elevationMm: 0,
      defaultHeightMm: H,
    });
    const levelId = r.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({
      type: 'AddWall',
      levelId,
      a: point(ax, ay),
      b: point(bx, by),
      thicknessMm: T,
      heightMm: H,
    });
    const built = applyBatch(r.model, [
      w(0, 0, 4000, 0),
      w(4000, 0, 4000, 3000),
      w(4000, 3000, 0, 3000),
      w(0, 3000, 0, 0),
    ]).model;

    const comAbertura = applyCommand(built, {
      type: 'AddOpening',
      wallId: built.walls[0].id,
      kind,
      offsetMm: 1000,
      widthMm: 900,
      // A altura acompanha o peitoril: o kernel recusa `peitoril + altura`
      // maior que o pé-direito de 2800.
      heightMm: sillMm > 0 ? 1200 : 2100,
      sillMm,
    }).model;

    return computeQuantities(comAbertura);
  }

  /** Atalho para os casos que só olham o tipo — abertura rasteira. */
  const salaCom = (kind: 'door' | 'window' | 'passage') => salaComPeitoril(kind, 0);

  it('ÁREA DE ESQUADRIAS ignora o vão livre — não há caixilho para comprar', () => {
    const comVao = gerarLancamentos(
      salaCom('passage'),
      resolvido(mapa({ medida: 'AREA_ESQUADRIAS' }), item('X', 'M2')),
      CTX,
    );
    expect(comVao.entries).toHaveLength(0);

    // A mesma abertura, agora como porta, entra normalmente: o que muda é o
    // TIPO, não a geometria.
    const comPorta = gerarLancamentos(
      salaCom('door'),
      resolvido(mapa({ medida: 'AREA_ESQUADRIAS' }), item('X', 'M2')),
      CTX,
    );
    expect(comPorta.entries).toHaveLength(1);
    expect(comPorta.entries[0].quantity).toBeCloseTo(0.9 * 2.1, 4);
  });

  it('não entra nem em contagem de portas nem na de janelas', () => {
    const q = salaCom('passage');
    for (const medida of ['CONTAGEM_PORTAS', 'CONTAGEM_JANELAS'] as const) {
      const r = gerarLancamentos(q, resolvido(mapa({ medida }), item('X', 'UN')), CTX);
      expect(r.entries, `${medida} contou um vão livre`).toHaveLength(0);
    }
  });

  it('mas DESCONTA área de parede, como qualquer buraco', () => {
    // Face líquida de uma face: 14,00 × 2,80 − (0,90 × 2,10) = 37,31 m².
    const r = gerarLancamentos(
      salaCom('passage'),
      resolvido(mapa({ medida: 'AREA_PAREDE_UMA_FACE' }), item('X', 'M2')),
      CTX,
    );
    expect(r.entries[0].quantity).toBeCloseTo(39.2 - 1.89, 2);
  });

  it('PORTA-JANELA também interrompe o rodapé — correção de 15/08/2026', () => {
    // Janela de peitoril zero é porta-janela: atravessa-se a pé, e não há
    // parede onde pregar rodapé. Antes ela era tratada como janela comum e o
    // lançamento saía com 14,00 m em vez de 13,10 — 90 cm de rodapé a mais,
    // comprados sem que nada na tela indicasse o erro.
    const r = gerarLancamentos(
      salaComPeitoril('window', 0),
      resolvido(mapa({ medida: 'COMPRIMENTO_RODAPE' }), item('88489', 'M')),
      CTX,
    );
    expect(r.entries[0].quantity).toBeCloseTo(12.5, 2); // 14 − 0,60 (face interna, quant-1.32.0) − 0,90
  });

  it('janela comum segue sem interromper — o rodapé passa por baixo', () => {
    const r = gerarLancamentos(
      salaComPeitoril('window', 900),
      resolvido(mapa({ medida: 'COMPRIMENTO_RODAPE' }), item('88489', 'M')),
      CTX,
    );
    expect(r.entries[0].quantity).toBeCloseTo(13.4, 2); // 14 − 0,60 (face interna, quant-1.32.0)
  });

  it('e INTERROMPE o rodapé, como porta', () => {
    // Perímetro de eixo 14,00 m − 0,60 (face interna, quant-1.32.0) − os 0,90 m do vão.
    const r = gerarLancamentos(
      salaCom('passage'),
      resolvido(mapa({ medida: 'COMPRIMENTO_RODAPE' }), item('88489', 'M')),
      CTX,
    );
    expect(r.entries[0].quantity).toBeCloseTo(12.5, 2);
  });
});

describe('de-para · agrupamento e filtro', () => {
  function duasSalas(): Quantitativos {
    const r = applyCommand(emptyModel(), {
      type: 'AddLevel',
      name: 'Térreo',
      elevationMm: 0,
      defaultHeightMm: H,
    });
    const levelId = r.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({
      type: 'AddWall',
      levelId,
      a: point(ax, ay),
      b: point(bx, by),
      thicknessMm: T,
      heightMm: H,
    });

    let m = applyBatch(r.model, [
      w(0, 0, 6000, 0),
      w(6000, 0, 6000, 3000),
      w(6000, 3000, 0, 3000),
      w(0, 3000, 0, 0),
      w(3000, 0, 3000, 3000),
    ]).model;

    // Nomes escolhidos para exercitar o filtro por área molhada.
    m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Banheiro' }).model;
    m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[1].id, name: 'Quarto' }).model;
    return computeQuantities(m);
  }

  it('POR_ELEMENTO gera uma linha por ambiente, com o nome na localização', () => {
    // Perder qual ambiente é qual inviabiliza a medição depois — por isso
    // `location.room` viaja junto.
    const r = gerarLancamentos(
      duasSalas(),
      resolvido(mapa({ agrupamento: 'POR_ELEMENTO' }), item('87251', 'M2')),
      CTX,
    );

    expect(r.entries).toHaveLength(2);
    expect(r.entries.map((e) => e.location?.room).sort()).toEqual(['Banheiro', 'Quarto']);
  });

  it('TOTAL soma os ambientes numa linha só', () => {
    const q = duasSalas();
    const total = gerarLancamentos(q, resolvido(mapa(), item('87251', 'M2')), CTX);
    const porAmbiente = gerarLancamentos(
      q,
      resolvido(mapa({ agrupamento: 'POR_ELEMENTO' }), item('87251', 'M2')),
      CTX,
    );

    expect(total.entries).toHaveLength(1);
    expect(total.entries[0].quantity).toBeCloseTo(
      porAmbiente.entries.reduce((s, e) => s + e.quantity, 0),
      6,
    );
  });

  it('o filtro por ambiente existe porque revestimento é de área molhada', () => {
    // Sem filtro, azulejo de banheiro seria orçado para a casa inteira.
    const r = gerarLancamentos(
      duasSalas(),
      resolvido(
        mapa({ agrupamento: 'POR_ELEMENTO', filtro_ambiente: ['banh'] }),
        item('87251', 'M2'),
      ),
      CTX,
    );

    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].location?.room).toBe('Banheiro');
  });

  it('mapeamento desligado não gera nada e não vira divergência', () => {
    const r = gerarLancamentos(
      quantSala(),
      resolvido(mapa({ active: false }), item('87251', 'M')),
      CTX,
    );
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias, 'desligado não é erro').toHaveLength(0);
  });
});

describe('de-para · procedência (RF-121 → §22.1)', () => {
  it('a linha carrega a fórmula, o resultado e a versão que a originou', () => {
    const r = gerarLancamentos(quantSala(), resolvido(mapa(), item('87251', 'M2')), CTX);
    const e = r.entries[0];

    // quant-1.34.0: a sala tem vazio — a área útil é a dele, e a procedência diz isso.
    expect(e.calculationMemory?.formula).toContain('A_vazio');
    expect(e.calculationMemory?.result).toBeCloseTo(10.9725, 3);
    expect(e.calculationMemory?.justification).toContain('versão 3');
    expect(e.calculationMemory?.justification).toContain('abcdef012345');
    expect(e.calculationMemory?.variables?.snapshot).toBe('snap-1');
  });
});

describe('de-para · medições e derivado convivem (escopo)', () => {
  // Até 13/12/2026 os dois usavam o mesmo prefixo `bp:{estudo}:` e
  // `aplicarNoOrcamento` cortava o prefixo inteiro: enviar as Medições apagava
  // as linhas derivadas da geometria, e aplicar o orçamento apagava as medidas
  // à mão — que NÃO se recalculam sem retraçar.
  const derivada: BudgetEntry = {
    id: `bp:${CTX.studyId}:map-1:total`,
    sinapiItem: item('87251', 'M2'),
    quantity: 10,
    phase: '',
    group: 'Planta Inteligente',
  };
  const medida: BudgetEntry = {
    id: `bp:${CTX.studyId}:med:forma-1`,
    sinapiItem: item('REB', 'M2'),
    quantity: 3,
    phase: '',
    group: 'Medido na planta',
  };
  const manual: BudgetEntry = {
    id: 'digitado-a-mao',
    sinapiItem: item('99999', 'M2'),
    quantity: 5,
    phase: 'Fundação',
    group: 'Estrutura',
  };

  it('aplicar o derivado mantém as medições', () => {
    const r = aplicarNoOrcamento([manual, medida, derivada], [{ ...derivada, quantity: 12 }], CTX.studyId, 'DERIVADO');
    expect(r.budget.map((e) => e.id).sort()).toEqual([derivada.id, medida.id, 'digitado-a-mao'].sort());
    expect(r.budget.find((e) => e.id === medida.id)).toEqual(medida);
    expect(r.removidas).toBe(1);
  });

  it('enviar as medições mantém o derivado', () => {
    const r = aplicarNoOrcamento([manual, medida, derivada], [{ ...medida, quantity: 4 }], CTX.studyId, 'MEDIDO');
    expect(r.budget.find((e) => e.id === derivada.id)).toEqual(derivada);
    expect(r.budget.find((e) => e.id === medida.id)?.quantity).toBe(4);
    expect(r.removidas).toBe(1);
  });

  it('medição que deixou de existir sai; derivado e manual ficam', () => {
    const r = aplicarNoOrcamento([manual, medida, derivada], [], CTX.studyId, 'MEDIDO');
    expect(r.budget.map((e) => e.id).sort()).toEqual([derivada.id, 'digitado-a-mao'].sort());
  });

  it('linha nova fora do escopo é recusada — não pode escapar da substituição', () => {
    // Uma linha de medição entregue como DERIVADO nunca seria removida por um
    // reenvio de medições: duplicaria em silêncio na rodada seguinte.
    expect(() => aplicarNoOrcamento([], [medida], CTX.studyId, 'DERIVADO')).toThrow(/escopo/);
    expect(() => aplicarNoOrcamento([], [derivada], CTX.studyId, 'MEDIDO')).toThrow(/escopo/);
    expect(() => aplicarNoOrcamento([], [manual], CTX.studyId, 'DERIVADO')).toThrow(/escopo/);
  });

  it('o escopo é só desta planta: outra planta não é tocada', () => {
    const outra: BudgetEntry = { ...medida, id: 'bp:estudo-2:med:forma-9' };
    const r = aplicarNoOrcamento([outra, medida], [], CTX.studyId, 'MEDIDO');
    expect(r.budget).toEqual([outra]);
  });
});

describe('de-para · reenviar não pode duplicar', () => {
  const manual: BudgetEntry = {
    id: 'digitado-a-mao',
    sinapiItem: item('99999', 'M2'),
    quantity: 5,
    phase: 'Fundação',
    group: 'Estrutura',
  };

  it('regerar substitui as linhas da mesma planta', () => {
    // Se empilhasse, o orçamento dobraria em silêncio a cada revisão publicada —
    // o pior desfecho possível para um módulo cujo propósito é dar confiança no
    // número.
    const q = quantSala();
    const primeira = gerarLancamentos(q, resolvido(mapa(), item('87251', 'M2')), CTX).entries;

    const passo1 = aplicarNoOrcamento([manual], primeira, CTX.studyId, 'DERIVADO');
    expect(passo1.budget).toHaveLength(2);

    const segunda = gerarLancamentos(q, resolvido(mapa(), item('87251', 'M2')), CTX).entries;
    const passo2 = aplicarNoOrcamento(passo1.budget, segunda, CTX.studyId, 'DERIVADO');

    expect(passo2.budget).toHaveLength(2);
    expect(passo2.removidas).toBe(1);
    expect(passo2.adicionadas).toBe(1);
  });

  it('linha digitada à mão nunca é tocada', () => {
    const q = quantSala();
    const geradas = gerarLancamentos(q, resolvido(mapa(), item('87251', 'M2')), CTX).entries;
    const { budget } = aplicarNoOrcamento([manual], geradas, CTX.studyId, 'DERIVADO');

    expect(budget.find((e) => e.id === 'digitado-a-mao')).toEqual(manual);
  });

  it('duas plantas diferentes convivem no mesmo orçamento', () => {
    // O prefixo é por ESTUDO. Regerar a planta do térreo não pode limpar as
    // linhas da planta do pavimento tipo.
    const q = quantSala();
    const terreo = gerarLancamentos(q, resolvido(mapa(), item('87251', 'M2')), CTX).entries;
    const tipo = gerarLancamentos(
      q,
      resolvido(mapa(), item('87251', 'M2')),
      { ...CTX, studyId: 'estudo-2' },
    ).entries;

    const a = aplicarNoOrcamento([], terreo, CTX.studyId, 'DERIVADO');
    const b = aplicarNoOrcamento(a.budget, tipo, 'estudo-2', 'DERIVADO');
    expect(b.budget).toHaveLength(2);

    // Regerar só o térreo mantém o pavimento tipo.
    const c = aplicarNoOrcamento(b.budget, terreo, CTX.studyId, 'DERIVADO');
    expect(c.budget).toHaveLength(2);
    expect(c.budget.some((e) => String(e.id).startsWith('bp:estudo-2:'))).toBe(true);
  });

  it('o id é determinístico — o mesmo de-para produz o mesmo id', () => {
    const q = quantSala();
    const a = gerarLancamentos(q, resolvido(mapa(), item('87251', 'M2')), CTX).entries;
    const b = gerarLancamentos(q, resolvido(mapa(), item('87251', 'M2')), CTX).entries;
    expect(b[0].id).toBe(a[0].id);
  });
});

/**
 * ÁREA CONSTRUÍDA no de-para (24/08/2026).
 *
 * O orçamento já recebia área de piso pela FACE INTERNA (`areaPisoM2`). O que
 * faltava era a construída — o número de laje, cobertura e da área real da NBR
 * 12721 —, que não existia em lugar nenhum do quantitativo.
 */
describe('de-para · área construída', () => {
  it('gera UMA linha, não uma por ambiente', () => {
    // O escopo é a EDIFICAÇÃO. Uma linha por cômodo repetiria o mesmo número e
    // somaria errado — foi por isso que `EDIFICACAO` virou escopo próprio em
    // vez de encaixar em `AMBIENTE`.
    const q = quantSala();
    const r = gerarLancamentos(
      q,
      resolvido(mapa({ medida: 'AREA_CONSTRUIDA' }), item('99999', 'M2')),
      CTX,
    );

    expect(r.divergencias).toHaveLength(0);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBeCloseTo(q.totais.areaConstruidaM2, 2);
  });

  it('é MAIOR que a área de piso — entre os cômodos há alvenaria', () => {
    const q = quantSala();
    expect(q.totais.areaConstruidaM2).toBeGreaterThan(q.totais.areaPisoM2);
  });

  it('a trava de unidade vale para ela também', () => {
    // Mandar m² para item por metro linear continua sendo recusado.
    const r = gerarLancamentos(
      quantSala(),
      resolvido(mapa({ medida: 'AREA_CONSTRUIDA' }), item('99999', 'M')),
      CTX,
    );
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias).toHaveLength(1);
  });
});

/**
 * ESTRUTURA — o grupo que entrou no kernel 0.9.0.
 *
 * O risco aqui é o mesmo do resto do arquivo, com um agravante: concreto se
 * compra por m³ e fôrma por m², e as duas medidas saem da MESMA peça. Trocar uma
 * pela outra gera uma linha plausível — um pilar dá 0,22 m³ e 3,36 m² de fôrma,
 * dois números pequenos que ninguém estranha — e errada por um fator de 15.
 */
describe('de-para · estrutura', () => {
  /** Um pilar 20×40 de 2,80 m e uma laje 4×3 de 12 cm, no mesmo nível. */
  function quantEstrutural(): Quantitativos {
    const r = applyCommand(emptyModel(), {
      type: 'AddLevel',
      name: 'Térreo',
      elevationMm: 0,
      defaultHeightMm: H,
    });
    const levelId = r.model.levels[0].id;
    const built = applyBatch(r.model, [
      {
        type: 'AddStructural',
        levelId,
        kind: 'PILAR',
        pontos: [point(1000, 1000)],
        larguraMm: 200,
        profundidadeMm: 400,
        alturaMm: 2800,
        rotulo: 'P1',
      },
      {
        type: 'AddStructural',
        levelId,
        kind: 'LAJE',
        pontos: [point(0, 0), point(4000, 0), point(4000, 3000), point(0, 3000)],
        alturaMm: 120,
        baseMm: 2800,
      },
    ] as Command[]).model;
    return computeQuantities(built);
  }

  it('as dezesseis medidas de estrutura estão no catálogo, com a dimensão certa', () => {
    const porId = new Map(MEDIDAS.map((m) => [m.id, m]));
    const esperado: [string, string][] = [
      ['VOLUME_CONCRETO_PILAR', 'M3'],
      ['VOLUME_CONCRETO_VIGA', 'M3'],
      ['VOLUME_CONCRETO_LAJE', 'M3'],
      ['VOLUME_CONCRETO_FUNDACAO', 'M3'],
      ['AREA_FORMA_PILAR', 'M2'],
      ['AREA_FORMA_VIGA', 'M2'],
      ['AREA_FORMA_LAJE', 'M2'],
      ['AREA_FORMA_FUNDACAO', 'M2'],
      ['COMPRIMENTO_ESTACA', 'M'],
      ['CONTAGEM_PILARES', 'UN'],
      ['CONTAGEM_ESTACAS', 'UN'],
      ['PESO_ACO_PILAR', 'KG'],
      ['PESO_ACO_VIGA', 'KG'],
      ['PESO_ACO_LAJE', 'KG'],
      ['PESO_ACO_FUNDACAO', 'KG'],
      ['PESO_ACO_TOTAL', 'KG'],
    ];
    for (const [id, dimensao] of esperado) {
      expect(porId.get(id), `medida ${id} não está no catálogo`).toBeDefined();
      expect(porId.get(id)!.dimensao, `dimensão de ${id}`).toBe(dimensao);
      expect(porId.get(id)!.escopo).toBe('ESTRUTURA');
    }
  });

  // ── Aço — armadura esquemática (16/09/2026) ─────────────────────────────
  it('PESO_ACO_PILAR num item por kg gera o kg da armadura do P1; TOTAL soma pilar + laje; POR_ELEMENTO abre uma linha por uid', () => {
    const q = quantEstrutural();
    const modelo = (() => {
      const r = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: H });
      const levelId = r.model.levels[0].id;
      return applyBatch(r.model, [
        { type: 'AddStructural', levelId, kind: 'PILAR', pontos: [point(1000, 1000)], larguraMm: 200, profundidadeMm: 400, alturaMm: 2800, rotulo: 'P1' },
        { type: 'AddStructural', levelId, kind: 'LAJE', pontos: [point(0, 0), point(4000, 0), point(4000, 3000), point(0, 3000)], alturaMm: 120, baseMm: 2800 },
      ] as Command[]).model;
    })();
    const armadura = armaduraDoModelo(modelo, q, HIPOTESES_ARMADURA_PADRAO);
    const pilar = armadura.pecas.find((p) => p.kind === 'PILAR')!;
    expect(pilar.kg).toBeGreaterThan(0);

    const r = gerarLancamentos(q, resolvido(mapa({ medida: 'PESO_ACO_PILAR' }), item('92775', 'KG')), CTX, { armadura });
    expect(r.divergencias).toHaveLength(0);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBeCloseTo(pilar.kg, 2);
    expect(r.entries[0].calculationMemory?.formula).toMatch(/esquema mínimo NBR 6118|taxa de referência/);

    const total = gerarLancamentos(q, resolvido(mapa({ medida: 'PESO_ACO_TOTAL' }), item('92775', 'kg')), CTX, { armadura });
    expect(total.entries[0].quantity).toBeCloseTo(armadura.totais.totalKg, 2);

    const porPeca = gerarLancamentos(q, resolvido(mapa({ medida: 'PESO_ACO_TOTAL', agrupamento: 'POR_ELEMENTO' }), item('92775', 'KG')), CTX, { armadura });
    expect(porPeca.entries).toHaveLength(2);
    expect(porPeca.entries.map((e) => e.id)).toEqual(armadura.pecas.map((p) => `bp:${CTX.studyId}:m1:${p.uid}`));
  });

  it('A TRAVA vale para o aço: kg apontado para item em m³ é recusado; sem a armadura calculada, a medida não gera nada', () => {
    const q = quantEstrutural();
    const r = gerarLancamentos(q, resolvido(mapa({ medida: 'PESO_ACO_PILAR' }), item('92873', 'M3')), CTX, {});
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias).toHaveLength(1);
    expect(r.divergencias[0].motivo).toContain('produz KG');
    expect(r.divergencias[0].motivo).toContain('cotado em "M3"');
    const semArmadura = gerarLancamentos(q, resolvido(mapa({ medida: 'PESO_ACO_PILAR' }), item('92775', 'KG')), CTX);
    expect(semArmadura.entries).toHaveLength(0);
  });

  it('gera o volume de concreto do pilar num item por m³', () => {
    const q = quantEstrutural();
    const r = gerarLancamentos(
      q,
      resolvido(mapa({ medida: 'VOLUME_CONCRETO_PILAR' }), item('92873', 'M3')),
      CTX,
    );
    expect(r.divergencias).toHaveLength(0);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBeCloseTo(0.224, 3);
  });

  it('A TRAVA: volume de concreto (m³) apontado para item de fôrma (m²) é RECUSADO', () => {
    // O caso perigoso deste grupo. O pilar dá 0,224 m³ e 3,36 m² — nenhum dos
    // dois números parece absurdo sozinho, e uma linha gerada com o valor
    // trocado passaria despercebida até a compra do concreto.
    const r = gerarLancamentos(
      quantEstrutural(),
      resolvido(mapa({ medida: 'VOLUME_CONCRETO_PILAR' }), item('92873', 'M2')),
      CTX,
    );
    expect(r.entries, 'nenhuma linha pode ser gerada').toHaveLength(0);
    expect(r.divergencias).toHaveLength(1);
    expect(r.divergencias[0].motivo).toContain('M3');
  });

  it('cada família é uma medida SEPARADA — pilar não entra no total da laje', () => {
    const q = quantEstrutural();
    const pilar = gerarLancamentos(
      q,
      resolvido(mapa({ medida: 'VOLUME_CONCRETO_PILAR' }), item('92873', 'M3')),
      CTX,
    );
    const laje = gerarLancamentos(
      q,
      resolvido(mapa({ medida: 'VOLUME_CONCRETO_LAJE' }), item('92874', 'M3')),
      CTX,
    );
    expect(pilar.entries[0].quantity).toBeCloseTo(0.224, 3);
    expect(laje.entries[0].quantity).toBeCloseTo(1.44, 3);
    // Somá-los daria 1,664 m³ num item só — um número que não compra nada,
    // porque concreto de pilar e de laje são compras diferentes.
    expect(pilar.entries[0].quantity).not.toBeCloseTo(laje.entries[0].quantity, 3);
  });

  it('POR_ELEMENTO usa o rótulo da prancha na linha', () => {
    const r = gerarLancamentos(
      quantEstrutural(),
      resolvido(
        mapa({ medida: 'VOLUME_CONCRETO_PILAR', agrupamento: 'POR_ELEMENTO' }),
        item('92873', 'M3'),
      ),
      CTX,
    );
    expect(r.entries).toHaveLength(1);
    // "P1 · Pilar" — é como a prancha do calculista chama a peça, e é o que
    // permite conferir a linha do orçamento contra o projeto.
    expect(JSON.stringify(r.entries[0])).toContain('P1');
  });

  it('a contagem de pilares é UN, uma unidade por peça', () => {
    const r = gerarLancamentos(
      quantEstrutural(),
      resolvido(mapa({ medida: 'CONTAGEM_PILARES' }), item('00001', 'UN')),
      CTX,
    );
    expect(r.divergencias).toHaveLength(0);
    expect(r.entries[0].quantity).toBe(1);
  });

  it('sem estrutura no desenho, a medida não gera linha nenhuma', () => {
    // Zero é pior do que nada aqui: uma linha de 0 m³ no orçamento parece um
    // item conferido que deu zero, e não um item que não existe.
    const r = gerarLancamentos(
      quantSala(),
      resolvido(mapa({ medida: 'VOLUME_CONCRETO_PILAR' }), item('92873', 'M3')),
      CTX,
    );
    expect(r.entries).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Camadas de parede — a ponte direta
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A mesma sala 4 × 3 m, mas com as quatro paredes em composição 25+140+25.
 *
 * Área de face líquida por parede (sem abertura nenhuma):
 *   duas de 4,00 m → 4,00 × 2,80 = 11,20 m²
 *   duas de 3,00 m → 3,00 × 2,80 =  8,40 m²
 *   soma das quatro faces        = 39,20 m²
 *
 * Volumes:
 *   bloco  (0,140) = 39,20 × 0,140 = 5,488 m³
 *   reboco (0,025) = 39,20 × 0,025 = 0,980 m³ por FAIXA, e há duas faixas de
 *                    reboco por parede → 39,20 × 0,025 × 2 = 1,960 m³
 *   área de reboco = 39,20 × 2 faixas = 78,40 m²
 */
function quantSalaComCamadas(): Quantitativos {
  const r = applyCommand(emptyModel(), {
    type: 'AddLevel',
    name: 'Térreo',
    elevationMm: 0,
    defaultHeightMm: H,
  });
  const levelId = r.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({
    type: 'AddWall',
    levelId,
    a: point(ax, ay),
    b: point(bx, by),
    thicknessMm: T,
    heightMm: H,
  });

  const built = applyBatch(r.model, [
    w(0, 0, 4000, 0),
    w(4000, 0, 4000, 3000),
    w(4000, 3000, 0, 3000),
    w(0, 3000, 0, 0),
  ]).model;

  const composicao: CamadaParede[] = [
    { espessuraMm: 25, itemCode: 'REB', descricao: 'Reboco', funcao: 'REVESTIMENTO' },
    { espessuraMm: 140, itemCode: 'BLO', descricao: 'Bloco cerâmico', funcao: 'VEDACAO' },
    { espessuraMm: 25, itemCode: 'REB', descricao: 'Reboco', funcao: 'REVESTIMENTO' },
  ];

  const comCamadas = applyBatch(
    built,
    built.walls.map((parede): Command => ({
      type: 'SetWallLayers',
      wallId: parede.id,
      camadas: composicao,
    })),
  ).model;

  return computeQuantities(comCamadas);
}

describe('camadas de parede · geração direta', () => {
  it('gera uma linha por material, com a grandeza que a UNIDADE do item pede', () => {
    const quant = quantSalaComCamadas();
    const itens = new Map<string, SinapiItem>([
      ['BLO', item('BLO', 'M3')],
      ['REB', item('REB', 'M2')],
    ]);

    const r = gerarLancamentosDeCamadas(quant, itens, CTX);

    expect(r.divergencias).toHaveLength(0);
    expect(r.entries).toHaveLength(2);

    // Bloco cotado em m³ → leva o VOLUME.
    const bloco = r.entries.find((e) => e.sinapiItem.code === 'BLO')!;
    expect(bloco.quantity).toBeCloseTo(5.488, 6);

    // Reboco cotado em m² → leva a ÁREA DE FACE, não o volume. É a decisão que
    // esta ponte existe para tomar, e tomá-la ao contrário daria um número ~40×
    // menor passando despercebido.
    const reboco = r.entries.find((e) => e.sinapiItem.code === 'REB')!;
    expect(reboco.quantity).toBeCloseTo(78.4, 6);
  });

  it('RECUSA item cotado em metro linear, sem aproximar para a grandeza vizinha', () => {
    // O erro que esta camada existe para pegar: um item por metro receberia
    // volume ou área e sairia plausível.
    const quant = quantSalaComCamadas();
    const itens = new Map<string, SinapiItem>([
      ['BLO', item('BLO', 'M')],
      ['REB', item('REB', 'M2')],
    ]);

    const r = gerarLancamentosDeCamadas(quant, itens, CTX);

    expect(r.entries.map((e) => e.sinapiItem.code)).toEqual(['REB']);
    expect(r.divergencias).toHaveLength(1);
    expect(r.divergencias[0].itemCode).toBe('BLO');
    expect(r.divergencias[0].motivo).toContain('plausível e errado');
  });

  it('acusa camada sem material vinculado em vez de omiti-la calada', () => {
    // Desenhar antes de escolher o material é o fluxo normal — mas o volume
    // existe no desenho, e sumir do orçamento sem aviso é o que não pode.
    const quant = quantSalaComCamadas();
    for (const m of quant.totais.porMaterial) {
      if (m.itemCode === 'BLO') m.itemCode = '';
    }

    const r = gerarLancamentosDeCamadas(quant, new Map([['REB', item('REB', 'M2')]]), CTX);

    expect(r.entries).toHaveLength(1);
    expect(r.divergencias).toHaveLength(1);
    expect(r.divergencias[0].motivo).toContain('sem material vinculado');
    expect(r.divergencias[0].motivo).toContain('5.49');
  });

  it('acusa item que não existe no catálogo', () => {
    const quant = quantSalaComCamadas();
    const r = gerarLancamentosDeCamadas(quant, new Map([['REB', item('REB', 'M2')]]), CTX);

    expect(r.divergencias).toHaveLength(1);
    expect(r.divergencias[0].itemCode).toBe('BLO');
    expect(r.divergencias[0].motivo).toContain('não encontrado');
  });

  it('o id é determinístico e cai sob o prefixo do estudo, para SUBSTITUIR ao regerar', () => {
    // Republicar a planta não pode empilhar linha: `aplicarNoOrcamento` corta
    // pelo prefixo, e o id tem de ser o mesmo entre duas gerações.
    const itens = new Map<string, SinapiItem>([
      ['BLO', item('BLO', 'M3')],
      ['REB', item('REB', 'M2')],
    ]);
    const a = gerarLancamentosDeCamadas(quantSalaComCamadas(), itens, CTX);
    const b = gerarLancamentosDeCamadas(quantSalaComCamadas(), itens, CTX);

    expect(a.entries.map((e) => e.id)).toEqual(b.entries.map((e) => e.id));
    for (const e of a.entries) {
      expect(String(e.id).startsWith(prefixoDoEstudo(CTX.studyId))).toBe(true);
    }

    // E aplicar duas vezes não dobra o orçamento.
    const primeira = aplicarNoOrcamento([], a.entries, CTX.studyId, 'DERIVADO');
    const segunda = aplicarNoOrcamento(primeira.budget, b.entries, CTX.studyId, 'DERIVADO');
    expect(segunda.budget).toHaveLength(2);
  });

  it('planta sem camadas não gera linha nem divergência por este caminho', () => {
    const r = gerarLancamentosDeCamadas(quantSala(), new Map(), CTX);
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias).toHaveLength(0);
  });
});

/**
 * F25 da casa automática (18/10/2026): a terraplenagem do estudo no orçamento — corte, aterro e a face de cada muro de
 * arrimo, vindos pelos extras (recalculados da topografia publicada no snapshot).
 */
describe('medidas da terraplenagem (F25)', () => {
  const vazio = computeQuantities(applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model);
  const terraplenagem = {
    base: 'CASA', cotaPlatoM: 100.942, versaoDaTopografia: 3, corteM3: 59.1, aterroM3: 61.2,
    muros: [{ aresta: 1, comprimentoM: 19.05, alturaMaxM: 0.96, areaDeFaceM2: 9.4 }, { aresta: 3, comprimentoM: 19.05, alturaMaxM: 0.96, areaDeFaceM2: 9.1 }],
  };

  it('corte, aterro e muros entram no resumo das medidas; sem a terraplenagem, zero', () => {
    const com = resumoDasMedidas(vazio, { terraplenagem });
    const de = (id: string) => com.find((x) => x.medidaId === id)!;
    expect(de('VOLUME_CORTE')).toMatchObject({ dimensao: 'M3', quantidade: 59.1, elementos: 1 });
    expect(de('VOLUME_ATERRO')).toMatchObject({ dimensao: 'M3', quantidade: 61.2, elementos: 1 });
    expect(de('AREA_MURO_ARRIMO')).toMatchObject({ dimensao: 'M2', elementos: 2 });
    expect(de('AREA_MURO_ARRIMO').quantidade).toBeCloseTo(18.5, 6);
    const sem = resumoDasMedidas(vazio, {});
    for (const id of ['VOLUME_CORTE', 'VOLUME_ATERRO', 'AREA_MURO_ARRIMO']) expect(sem.find((x) => x.medidaId === id)!.quantidade).toBe(0);
    expect(MEDIDAS.filter((m) => ['VOLUME_CORTE', 'VOLUME_ATERRO', 'AREA_MURO_ARRIMO'].includes(m.id)).every((m) => m.escopo === 'TERRENO')).toBe(true);
  });
});

describe('de-para · equivalência de unidades (21/11/2026)', () => {
  // Piso cotado por CAIXA, com equivalência cadastrada: 1 M2 = 0,5 CX (caixa de 2 m²).
  const EQS = new Map([['87251', [{ itemCode: '87251', unidadeBase: 'CX', unidade: 'M2', fator: 0.5 }]]]);

  it('sem equivalência a trava recusa, como sempre, e diz onde cadastrar', () => {
    const r = gerarLancamentos(quantSala(), resolvido(mapa(), item('87251', 'CX')), CTX);
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias[0].motivo).toContain('plausível e errado');
    expect(r.divergencias[0].motivo).toContain('cadastre a equivalência');
  });

  it('com equivalência, a área vira caixas: 10,9725 M2 × 0,5 = 5,48625 CX, e a linha diz a conta', () => {
    const r = gerarLancamentos(quantSala(), resolvido(mapa(), item('87251', 'CX')), CTX, { equivalencias: EQS });
    expect(r.divergencias).toHaveLength(0);
    expect(r.entries[0].quantity).toBeCloseTo(10.9725 * 0.5, 4);
    expect(r.entries[0].unidadeInformada).toEqual({ unidade: 'M2', unidadeBase: 'CX', fator: 0.5 });
    expect(r.entries[0].calculationMemory?.variables).toMatchObject({ fator: 0.5 });
  });

  it('a equivalência gravada para outra unidade-base não vale: item hoje em UN continua recusado', () => {
    const r = gerarLancamentos(quantSala(), resolvido(mapa(), item('87251', 'PCT')), CTX, { equivalencias: EQS });
    expect(r.entries).toHaveLength(0);
    expect(r.divergencias).toHaveLength(1);
  });

  it('item já na dimensão da medida não usa o fator', () => {
    const r = gerarLancamentos(quantSala(), resolvido(mapa(), item('87251', 'M2')), CTX, { equivalencias: EQS });
    expect(r.entries[0].quantity).toBeCloseTo(10.9725, 3);
    expect(r.entries[0].unidadeInformada).toBeUndefined();
  });
});
