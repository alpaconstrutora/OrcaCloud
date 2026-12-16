/**
 * REGRAS DE ESCADA no motor de Legislação (F0 do gerador de escadas, 16/12/2026 —
 * docs/planos/2026-12-16-gerador-de-escadas.md). A escada deixa de se julgar no kernel
 * (as constantes de aviso saíram de `escada.ts`): os limites são regras declarativas do
 * escopo ESCADA — IT 08 do CBMMG e NBR 9050 na semente, município e organização em
 * `blueprint_rule_sets` —, e o painel da escada mostra o resultado delas.
 *
 * ⚠️ Valores calculados à mão no comentário de cada caso.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { alvosDoEscopo, avaliarRegras, avaliarRegrasDaEscada, ESCOPOS_DA_REGRA, problemasDaRegra, REGRAS_SEMENTE, regrasDoLugar } from '../utils/blueprintRegras';

/** F5 (16/12/2026): a IT 08 é lei de Minas — estes casos são de uma planta de MG (sem lugar, só a semente). */
const REGRAS_MG = regrasDoLugar({ cidade: null, uf: 'MG' });

/** Térreo em 0 e Pavimento 1 em 2920 (pé-direito 2800 + laje 120). */
function doisPavimentos(): { model: BlueprintModel; terreo: string } {
  const a = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const b = applyCommand(a.model, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2920, defaultHeightMm: 2800 });
  return { model: b.model, terreo: b.model.levels[0].id };
}

function comEscada(campos: Partial<Extract<Command, { type: 'AddEscada' }>>): BlueprintModel {
  const { model, terreo } = doisPavimentos();
  return applyCommand(model, { type: 'AddEscada', levelId: terreo, pontos: [point(0, 0), point(4600, 0)], larguraMm: 1200, ...campos } as Command).model;
}

/** Escada que parte de um ambiente da unidade 101 (duplex): acesso restrito pela IT 08, 5.7.5. */
function emUnidade(campos: Partial<Extract<Command, { type: 'AddEscada' }>>): BlueprintModel {
  const { model, terreo } = doisPavimentos();
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: terreo, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  let m = applyBatch(model, [w(-1000, -1500, 6000, -1500), w(6000, -1500, 6000, 1500), w(6000, 1500, -1000, 1500), w(-1000, 1500, -1000, -1500)]).model;
  m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Estar 101', tipoDeAmbiente: 'SALA_DORMITORIO' }).model;
  m = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [m.labels.find((l) => l.name === 'Estar 101')!.id] }).model;
  return applyCommand(m, { type: 'AddEscada', levelId: terreo, pontos: [point(0, 0), point(3500, 0)], larguraMm: 1200, ...campos } as Command).model;
}

const violadas = (m: BlueprintModel) =>
  avaliarRegras(m, REGRAS_MG).filter((r) => r.regra.escopo === 'ESCADA' && r.estado === 'VIOLADA').map((r) => `${r.regra.fonte} ${r.regra.artigo ?? ''}`.trim());

describe('escopo ESCADA: alvo e variáveis', () => {
  it('cada escada é um alvo, com as medidas de `medirEscada` em metros', () => {
    // 2920 / 175 = 16,7 → 17 espelhos de 171,76 mm; piso 4600 / 16 = 287,5; Blondel 343,53 + 287,5 = 631,03 mm.
    const m = comEscada({ protecao: 'NE' });
    expect(ESCOPOS_DA_REGRA).toContain('ESCADA');
    const [alvo] = alvosDoEscopo(m, 'ESCADA', {});
    expect(alvo.id).toBe(m.stairs[0].id);
    expect(alvo.selecionarId).toBe(m.stairs[0].id);
    expect(alvo.levelId).toBe(m.stairs[0].levelId);
    expect(alvo.vars).toMatchObject({ tipo: 'ESCADA', degraus: 17, largura: 1.2, desnivel: 2.92, protecao: 'NE', acesso_restrito: false, casa: false, veicular: false, degraus_lance_min: 17 });
    expect(alvo.vars.espelho as number).toBeCloseTo(0.17176, 5);
    expect(alvo.vars.piso as number).toBeCloseTo(0.2875, 6);
    expect(alvo.vars.blondel as number).toBeCloseTo(0.63103, 5);
    // Sem patamar real (o kernel ainda espalha os degraus no eixo inteiro), o lance é a escada toda.
    expect(alvo.vars.altura_lance_max).toBe(2.92);
  });

  it('casa (planta sem unidade, sem proteção), acesso restrito (parte de uma unidade) ou coletiva', () => {
    const vars = (m: BlueprintModel) => alvosDoEscopo(m, 'ESCADA', {})[0].vars;
    expect(vars(comEscada({}))).toMatchObject({ casa: true, acesso_restrito: false });
    expect(vars(comEscada({ protecao: 'EP' }))).toMatchObject({ casa: false, acesso_restrito: false });
    expect(vars(emUnidade({}))).toMatchObject({ casa: false, acesso_restrito: true });
    expect(vars(emUnidade({ protecao: 'NE' }))).toMatchObject({ casa: false, acesso_restrito: false });
  });

  it('rampa: inclinação em %, sem degraus', () => {
    // 2920 / 40000 = 7,3 %.
    const [alvo] = alvosDoEscopo(comEscada({ tipo: 'RAMPA', pontos: [point(0, 0), point(40000, 0)] }), 'ESCADA', {});
    expect(alvo.vars).toMatchObject({ tipo: 'RAMPA', degraus: 0 });
    expect(alvo.vars.inclinacao as number).toBeCloseTo(7.3, 6);
  });

  it('regra digitada no escopo ESCADA valida as variáveis dele', () => {
    expect(problemasDaRegra({ nome: 'x', escopo: 'ESCADA', expressao: 'espelho <= 0.18 e piso >= 0.28', quando: 'nao acesso_restrito' })).toEqual([]);
    expect(problemasDaRegra({ nome: 'x', escopo: 'ESCADA', expressao: 'area >= 1' })[0]).toMatch(/"area" não existe/);
  });
});

describe('semente: IT 08 do CBMMG e NBR 9050', () => {
  it('escada coletiva dentro das faixas: nenhuma regra de escada violada', () => {
    expect(violadas(comEscada({ protecao: 'NE' }))).toEqual([]);
  });

  it('percurso curto: Blondel viola a IT 08 (63–64) e a NBR 9050 (63–65), e o piso viola a NBR (28–32)', () => {
    // 17 espelhos em 1600 mm: piso 100 mm, Blondel 443,5 mm.
    const v = violadas(comEscada({ protecao: 'NE', pontos: [point(0, 0), point(1600, 0)] }));
    expect(v).toContain('IT 08 CBMMG 5.7.3.1 b');
    expect(v).toContain('NBR 9050:2020 6.8.2');
    expect(v.filter((x) => x.startsWith('NBR 9050'))).toHaveLength(2);
  });

  it('Blondel entre 64 e 65 cm: só a IT 08 reclama — a faixa dela é a mais estreita', () => {
    // 17 espelhos de 171,76 mm; piso 4900 / 16 = 306,25 → Blondel 649,8 mm.
    const v = violadas(comEscada({ protecao: 'NE', pontos: [point(0, 0), point(4900, 0)] }));
    expect(v).toEqual(['IT 08 CBMMG 5.7.3.1 b']);
  });

  it('escada coletiva estreita: 1,10 m da IT 08 (5.4.2.1) e 1,20 m da NBR 9050 (6.8.3)', () => {
    expect(violadas(comEscada({ protecao: 'NE', larguraMm: 1000 })).sort()).toEqual(['IT 08 CBMMG 5.4.2.1 a', 'NBR 9050:2020 6.8.3']);
  });

  it('acesso restrito: 80 cm e espelho até 20 cm valem; Blondel continua valendo (5.7.5.1 f)', () => {
    // Alvo 190: 2920 / 190 = 15,4 → 15 espelhos de 194,67 mm; piso 3800 / 14 = 271,4 → Blondel 660,7 mm.
    expect(violadas(emUnidade({ larguraMm: 800, alvoEspelhoMm: 190, pontos: [point(0, 0), point(3800, 0)] }))).toEqual(['IT 08 CBMMG 5.7.3.1 b']);
    // 3500 / 14 = 250 → Blondel 639,3 mm: dentro.
    expect(violadas(emUnidade({ larguraMm: 800, alvoEspelhoMm: 190, pontos: [point(0, 0), point(3500, 0)] }))).toEqual([]);
    expect(violadas(emUnidade({ larguraMm: 700, alvoEspelhoMm: 190, pontos: [point(0, 0), point(3500, 0)] }))).toEqual(['IT 08 CBMMG 5.7.5.1 b']);
  });

  it('casa: isenta da IT 08 (IT 01, A.4.1 a) — fica a faixa de conforto da semente, como aviso', () => {
    // 17 espelhos em 1600 mm: piso 100, Blondel 443,5 — só as duas regras da casa, nenhuma da IT nem da NBR 9050.
    const r = avaliarRegras(comEscada({ pontos: [point(0, 0), point(1600, 0)], larguraMm: 700 }), REGRAS_MG).filter((x) => x.regra.escopo === 'ESCADA' && x.estado === 'VIOLADA');
    expect(r.map((x) => x.regra.id).sort()).toEqual(['sem-escada-casa-blondel', 'sem-escada-casa-espelho-piso']);
    expect(r.every((x) => x.regra.severidade === 'AVISO')).toBe(true);
    expect(violadas(comEscada({}))).toEqual([]);
  });

  it('lance acima de 3,70 m sem patamar viola a IT 08 (5.7.3.2)', () => {
    const a = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3780 });
    const b = applyCommand(a.model, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 3900, defaultHeightMm: 2800 });
    const terreo = b.model.levels[0].id;
    // 3900 / 175 = 22,3 → 22 espelhos de 177,3 mm; piso 6200 / 21 = 295,2 → Blondel 649,8: a IT reclama do Blondel também.
    const m = applyCommand(b.model, { type: 'AddEscada', levelId: terreo, pontos: [point(0, 0), point(6200, 0)], larguraMm: 1200, protecao: 'NE' }).model;
    expect(violadas(m)).toContain('IT 08 CBMMG 5.7.3.2');
  });

  it('rampa acima de 8,33 % viola a NBR 9050; a de veículos não entra', () => {
    expect(violadas(comEscada({ tipo: 'RAMPA' }))).toEqual(['NBR 9050:2020 6.6.2']);
    expect(violadas(comEscada({ tipo: 'RAMPA', veicular: true }))).toEqual([]);
  });

  it('avaliarRegrasDaEscada: só as regras da escada pedida', () => {
    const m = comEscada({ protecao: 'NE', pontos: [point(0, 0), point(1600, 0)] });
    const r = avaliarRegrasDaEscada(m, m.stairs[0], REGRAS_MG);
    expect(r.every((x) => x.regra.escopo === 'ESCADA' && x.alvoId === m.stairs[0].id)).toBe(true);
    expect(r.filter((x) => x.estado === 'VIOLADA')).toHaveLength(3);
  });

  it('com patamar (0.128.0): cada lance conta — o lance mais alto, o mais curto, a menor e a maior pisada', () => {
    // Reta com patamar de 1200 no meio: lances 2320 e 2100. 17 espelhos (E = 171,76); P = 4420/15 = 294,67;
    // pedidos 8,87 e 8,13 → 8 + 8 = 16, o 17º ao maior resto: 9 e 8. Pisadas 2320/8 = 290 e 2100/7 = 300.
    // Blondel: 343,53 + 290 = 633,5 (passa) e 343,53 + 300 = 643,5 — o lance de 300 passa dos 64 cm da IT 08.
    const m = comEscada({ protecao: 'NE', comPatamares: true, pontos: [point(0, 0), point(2920, 0), point(5620, 0)] });
    const vars = alvosDoEscopo(m, 'ESCADA', {})[0].vars;
    expect(vars.piso as number).toBeCloseTo(0.29, 9);
    expect(vars.piso_max as number).toBeCloseTo(0.3, 9);
    expect(vars.blondel as number).toBeCloseTo(0.63353, 5);
    expect(vars.blondel_max as number).toBeCloseTo(0.64353, 5);
    expect(vars.altura_lance_max as number).toBeCloseTo((9 * 2.92) / 17, 9);
    expect(vars.degraus_lance_min).toBe(8);
    expect(vars.patamar_min).toBe(1.2);
    expect(violadas(m)).toContain('IT 08 CBMMG 5.7.3.1 b');
    // Sem patamar não há `patamar_min` (a regra que o usar fica não avaliada, nunca conforme em silêncio).
    expect(alvosDoEscopo(comEscada({ protecao: 'NE' }), 'ESCADA', {})[0].vars).not.toHaveProperty('patamar_min');
  });
});

/** Térreo em 0 e o pavimento de cima em `cotaMm`. */
function ateACota(cotaMm: number): { model: BlueprintModel; terreo: string } {
  const a = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: Math.max(cotaMm - 120, 300) });
  const b = applyCommand(a.model, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: cotaMm, defaultHeightMm: 2800 });
  return { model: b.model, terreo: b.model.levels[0].id };
}

/** Rampa de área COMUM de um prédio: a planta tem a unidade 101, e a rampa fica fora dela (nem casa, nem restrita). */
function rampaComum(cotaMm: number, comprimentoMm: number, larguraMm = 1200): BlueprintModel {
  const { model, terreo } = ateACota(cotaMm);
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: terreo, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  let m = applyBatch(model, [w(-1000, -1500, 6000, -1500), w(6000, -1500, 6000, 1500), w(6000, 1500, -1000, 1500), w(-1000, 1500, -1000, -1500)]).model;
  m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Estar 101', tipoDeAmbiente: 'SALA_DORMITORIO' }).model;
  m = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [m.labels.find((l) => l.name === 'Estar 101')!.id] }).model;
  return applyCommand(m, { type: 'AddEscada', levelId: terreo, tipo: 'RAMPA', pontos: [point(10000, 0), point(10000 + comprimentoMm, 0)], larguraMm } as Command).model;
}

describe('NBR 9050:2020 — os itens conferidos no texto da norma (16/12/2026)', () => {
  const nbr = REGRAS_SEMENTE.filter((r) => r.id.startsWith('nbr9050-'));

  it('toda regra da NBR 9050 diz o item, e o item está na tabela de valores (docs/normas/nbr9050) — sem o texto da norma', () => {
    const tabela = readFileSync(join(__dirname, '..', 'docs', 'normas', 'nbr9050', 'escadas-e-rampas.md'), 'utf-8');
    expect(nbr.map((r) => [r.id, r.artigo])).toEqual([
      ['nbr9050-escada-espelho-piso', '6.8.2'],
      ['nbr9050-escada-blondel', '6.8.2'],
      ['nbr9050-escada-largura', '6.8.3'],
      ['nbr9050-escada-lance', '6.8.7'],
      ['nbr9050-escada-patamar', '6.8.8'],
      ['nbr9050-rampa-inclinacao', '6.6.2'],
      ['nbr9050-rampa-segmento', '6.6.2'],
      ['nbr9050-rampa-largura', '6.6.2.5'],
    ]);
    for (const r of nbr) expect(tabela).toContain(`| ${r.artigo} `);
  });

  it('escada de área comum com 1,10 m: a IT 08 aceita, a NBR 9050 pede 1,20 m (6.8.3, rota acessível)', () => {
    expect(violadas(comEscada({ protecao: 'NE', larguraMm: 1100 }))).toEqual(['NBR 9050:2020 6.8.3']);
  });

  it('lance de 3,40 m sem patamar: a IT 08 aceita (3,70), a NBR 9050 pede patamar a cada 3,20 m (6.8.7)', () => {
    // 3400 / 175 = 19,4 → 19 espelhos de 178,95 mm; piso 5040 / 18 = 280 → Blondel 357,9 + 280 = 637,9 mm (dentro das duas).
    const { model, terreo } = ateACota(3400);
    const m = applyCommand(model, { type: 'AddEscada', levelId: terreo, pontos: [point(0, 0), point(5040, 0)], larguraMm: 1200, protecao: 'NE' }).model;
    expect(violadas(m)).toEqual(['NBR 9050:2020 6.8.7']);
  });

  it('patamar de 1,00 m viola a NBR 9050 (6.8.8: ≥ 1,20 m); o de 1,20 m passa; sem patamar a regra não se aplica', () => {
    // A reta do teste "com patamar" acima, com o patamar alinhado de 1,00 m em vez dos 1,20 m da largura.
    const curto = comEscada({ protecao: 'NE', comPatamares: true, patamarMm: 1000, pontos: [point(0, 0), point(2920, 0), point(5620, 0)] });
    expect(alvosDoEscopo(curto, 'ESCADA', {})[0].vars).toMatchObject({ patamares: 1, patamar_min: 1 });
    expect(violadas(curto)).toContain('NBR 9050:2020 6.8.8');
    expect(violadas(comEscada({ protecao: 'NE', comPatamares: true, pontos: [point(0, 0), point(2920, 0), point(5620, 0)] }))).not.toContain('NBR 9050:2020 6.8.8');
    const reta = comEscada({ protecao: 'NE' });
    expect(alvosDoEscopo(reta, 'ESCADA', {})[0].vars).toMatchObject({ patamares: 0 });
    expect(avaliarRegras(reta, REGRAS_MG).filter((r) => r.regra.id === 'nbr9050-escada-patamar')).toEqual([]);
  });

  it('a escada da casa e a privativa não entram nos itens de área comum (largura, lance, patamar)', () => {
    const ids = (m: BlueprintModel) => avaliarRegras(m, REGRAS_MG).filter((r) => r.estado === 'VIOLADA').map((r) => r.regra.id);
    expect(ids(comEscada({ larguraMm: 900 })).filter((x) => x.startsWith('nbr9050-'))).toEqual([]);
    expect(ids(emUnidade({ larguraMm: 800, alvoEspelhoMm: 190, pontos: [point(0, 0), point(3500, 0)] })).filter((x) => x.startsWith('nbr9050-'))).toEqual([]);
  });

  it('rampa de área comum: largura ≥ 1,20 m (6.6.2.5) e o desnível de cada segmento pela inclinação (Tabela 4)', () => {
    // 750 mm em 10 m: 7,5 % e um segmento de 0,75 m (≤ 0,80 na faixa de 6,25 a 8,33 %): passa.
    expect(violadas(rampaComum(750, 10000))).toEqual([]);
    expect(violadas(rampaComum(750, 10000, 1100))).toEqual(['NBR 9050:2020 6.6.2.5']);
    // 1200 mm em 16 m: 7,5 % e um segmento de 1,20 m — passa do 0,80 m.
    expect(violadas(rampaComum(1200, 16000))).toEqual(['NBR 9050:2020 6.6.2']);
    // 1200 mm em 30 m: 4 % e 1,20 m (≤ 1,50 na faixa até 5 %): passa.
    expect(violadas(rampaComum(1200, 30000))).toEqual([]);
  });
});
