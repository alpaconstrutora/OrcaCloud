/**
 * ESGOTO AUTOMÁTICO (18/09/2026, F5). Casa térrea: banheiro (lavatório,
 * chuveiro, vaso, caixa sifonada), cozinha (pia + caixa de gordura) e a caixa
 * de inspeção fora da casa. Depois, um sobrado com banheiro em cima.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  conexoesDerivadas,
  emptyModel,
  point,
  type BlueprintModel,
  type Command,
  type TipoDePontoHidraulico,
} from '../utils/blueprintKernel';
import { HIPOTESES_ESGOTO_PADRAO, arvoreComJuncoes45, caimentoPct, dnPorUhc, planejarEsgoto, relancarEsgoto } from '../utils/blueprintEsgotoAutomatico';

type Trecho = Extract<Command, { type: 'AddTrecho' }>;

function nivel(): { m: BlueprintModel; t: string } {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return { m, t: m.levels[0].id };
}
const w = (levelId: string, ax: number, ay: number, bx: number, by: number): Command => ({
  type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800,
});
const esg = (levelId: string, tipo: TipoDePontoHidraulico, x: number, y: number, cota: number): Command => ({
  type: 'AddTerminal', levelId, disciplina: 'ESGOTO', tipo, at: point(x, y), cotaMm: cota, tipoHidraulico: tipo,
});

/** Banheiro 0–2000 × 0–3000 e cozinha 2000–5000 × 0–3000, CI fora (6000, −1500), CG fora (5500, −800). */
function casa(): { m: BlueprintModel; t: string } {
  const { m, t } = nivel();
  return {
    m: applyBatch(m, [
      w(t, 0, 0, 5000, 0), w(t, 5000, 0, 5000, 3000), w(t, 5000, 3000, 0, 3000), w(t, 0, 3000, 0, 0), w(t, 2000, 0, 2000, 3000),
      esg(t, 'LAVATORIO', 600, 2500, 500),
      esg(t, 'CHUVEIRO', 1500, 2500, 0),
      esg(t, 'CAIXA_SIFONADA', 1200, 2100, 0),
      esg(t, 'VASO_SANITARIO', 600, 800, 0),
      esg(t, 'PIA_COZINHA', 3500, 2600, 500),
      esg(t, 'CAIXA_GORDURA', 5500, -800, -400),
      esg(t, 'CAIXA_INSPECAO', 6000, -1500, -700),
    ]).model,
    t,
  };
}
const novos = (p: ReturnType<typeof planejarEsgoto>) => p.comandos.filter((c): c is Trecho => c.type === 'AddTrecho');
const em = (c: Trecho, x: number, y: number) => c.a.x === x && c.a.y === y;
const horizontal = (c: Trecho) => c.a.x !== c.b.x || c.a.y !== c.b.y;

describe('tabelas', () => {
  it('DN por UHC (NBR 8160) e caimento por DN', () => {
    expect([dnPorUhc(1), dnPorUhc(3), dnPorUhc(4), dnPorUhc(6), dnPorUhc(12), dnPorUhc(21)]).toEqual([40, 40, 50, 50, 75, 100]);
    expect(caimentoPct(50, HIPOTESES_ESGOTO_PADRAO)).toBe(2);
    expect(caimentoPct(100, HIPOTESES_ESGOTO_PADRAO)).toBe(1);
  });
});

describe('planejarEsgoto — casa térrea', () => {
  it('lavatório e chuveiro → caixa sifonada (DN 40 a 2 %); vaso → CI em 100 a 1 %; caixa sifonada → CI por UHC; pia → caixa de gordura → CI', () => {
    const { m } = casa();
    const p = planejarEsgoto(m);
    expect(p.motivo).toBeNull();
    // E5.1: o que chega à CI é SUBCOLETOR (tabela 7, DN mínimo 100) — um trecho sobe de DN.
    expect(p.avisos).toEqual(['1 trecho(s) com o DN pelas tabelas da NBR 8160 (tubo de queda, subcoletor)']);
    const tr = novos(p);
    const naCI = tr.filter((c) => (c.b.x === 6000 && c.b.y === -1500) || (c.a.x === 6000 && c.a.y === -1500));
    expect(naCI.length).toBeGreaterThan(0);
    for (const c of naCI) expect(c.bitolaMm).toBeGreaterThanOrEqual(100);
    // Do lavatório (600,2500) sai um ramal horizontal DN 40 rumo à caixa sifonada.
    const doLavatorio = tr.filter((c) => horizontal(c) && em(c, 600, 2500));
    expect(doLavatorio).toHaveLength(1);
    expect(doLavatorio[0].bitolaMm).toBe(40);
    expect(doLavatorio[0].b).toEqual({ x: 1200, y: 2100 });
    expect(doLavatorio[0].cotaBMm).toBeLessThan(doLavatorio[0].cotaAMm);
    // Do vaso sai DN 100 e chega direto à CI (nunca pela caixa sifonada).
    const doVaso = tr.filter((c) => horizontal(c) && em(c, 600, 800));
    expect(doVaso).toHaveLength(1);
    expect(doVaso[0].bitolaMm).toBe(100);
    expect(doVaso[0].b).not.toEqual({ x: 1200, y: 2100 });
    // Da caixa sifonada: UHC 1 (própria) + 1 + 2 = 4 → DN 50.
    const daCaixa = tr.filter((c) => horizontal(c) && em(c, 1200, 2100));
    expect(daCaixa).toHaveLength(1);
    expect(daCaixa[0].bitolaMm).toBe(50);
    // A pia vai à caixa de gordura, e a caixa de gordura à CI.
    const daPia = tr.find((c) => horizontal(c) && em(c, 3500, 2600))!;
    expect(daPia.b).toEqual({ x: 5500, y: -800 });
    expect(tr.some((c) => horizontal(c) && em(c, 5500, -800))).toBe(true);
    expect(p.dnMaximoMm).toBe(100);
    expect(p.uhcTotal).toBe(1 + 2 + 1 + 6 + 3);
  });

  it('toda aresta horizontal DESCE, com o caimento mínimo do seu DN em mm inteiros; a prumada do aparelho chega ao ramal', () => {
    const { m } = casa();
    const p = planejarEsgoto(m);
    for (const c of novos(p).filter(horizontal)) {
      const comp = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y);
      const quedaMinima = Math.round((comp * caimentoPct(c.bitolaMm, HIPOTESES_ESGOTO_PADRAO)) / 100);
      expect(c.cotaAMm - c.cotaBMm, `${c.a.x},${c.a.y}→${c.b.x},${c.b.y}`).toBeGreaterThanOrEqual(quedaMinima);
      expect(Number.isInteger(c.cotaAMm) && Number.isInteger(c.cotaBMm)).toBe(true);
    }
    // O lavatório (cota 500) desce até o ramal sob o piso.
    const prumadaLav = novos(p).find((c) => !horizontal(c) && em(c, 600, 2500))!;
    expect(prumadaLav.cotaAMm).toBe(500);
    expect(prumadaLav.cotaBMm).toBeLessThanOrEqual(-150);
    // Aplicado: o kernel aceita e não sobra ponta aberta.
    const aplicado = applyBatch(m, p.comandos).model;
    expect(conexoesDerivadas(aplicado).pontasAbertas).toHaveLength(0);
  });

  it('a chegada na CI fica acima do fundo declarado; com a CI rasa, avisa "aprofunde"', () => {
    const { m } = casa();
    const p = planejarEsgoto(m);
    expect(p.cotaDeChegadaMm).not.toBeNull();
    expect(p.cotaDeChegadaMm!).toBeGreaterThanOrEqual(-700);
    const ci = m.terminais!.find((t) => t.tipoHidraulico === 'CAIXA_INSPECAO')!;
    const rasa = applyCommand(m, { type: 'SetTerminalProps', terminalId: ci.id, cotaMm: -200 }).model;
    const p2 = planejarEsgoto(rasa);
    expect(p2.avisos.some((a) => /aprofunde/.test(a))).toBe(true);
  });

  it('sem caixa nem aparelho: o motivo aponta os aparelhos; banheiro sem coletor: aviso e o aparelho vai direto à CI', () => {
    const { m, t } = nivel();
    // Desde 13/10/2026 a caixa nasce sozinha (docs/planos/2026-10-13-hidro-ancoras-automaticas.md):
    // sem CI, o que falta é o aparelho — não se pede mais "coloque uma caixa de inspeção".
    expect(planejarEsgoto(m).motivo).toMatch(/coloque os aparelhos/);
    const semColetor = applyBatch(m, [
      w(t, 0, 0, 2000, 0), w(t, 2000, 0, 2000, 3000), w(t, 2000, 3000, 0, 3000), w(t, 0, 3000, 0, 0),
      esg(t, 'LAVATORIO', 600, 2500, 500),
      esg(t, 'CAIXA_INSPECAO', 4000, -1000, -700),
    ]).model;
    const p = planejarEsgoto(semColetor);
    expect(p.motivo).toBeNull();
    expect(p.avisos.some((a) => /sem caixa sifonada/.test(a))).toBe(true);
    expect(novos(p).find((c) => horizontal(c) && em(c, 600, 2500))!.b).toEqual({ x: 4000, y: -1000 });
  });

  it('com CI, mas o vaso só na água fria: o motivo diz o que fazer (item "· esgoto" do menu) e não há comando', () => {
    const { m, t } = nivel();
    const soAguaFria = applyBatch(m, [
      { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'VASO_SANITARIO', at: point(600, 800), cotaMm: 300, tipoHidraulico: 'VASO_SANITARIO' },
      esg(t, 'CAIXA_INSPECAO', 4000, -1000, -700),
    ]).model;
    const p = planejarEsgoto(soAguaFria);
    expect(p.comandos).toHaveLength(0);
    expect(p.motivo).toMatch(/Vaso sanitário · esgoto/);
    expect(p.motivo).toMatch(/água fria/);
  });

  it('pequenos adiados (3c): a louça com modelo aparece pelo nome do modelo, não pelo tipo ("Outro")', () => {
    const { m, t } = nivel();
    const comModelo = applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'OUTRO', at: point(6200, 5400), modelo: 'Pia de apoio · 60', ligaAoPonto: 'TANQUE' },
      esg(t, 'CAIXA_INSPECAO', 12800, 5200, -600),
    ]).model;
    const p = planejarEsgoto(comModelo);
    expect(p.motivo).toMatch(/\(Pia de apoio · 60\) ainda sem ponto de esgoto/);
  });

  it('a planta do usuário (27/09/2026): vaso só como LOUÇA + CI → o motivo aponta a peça e o botão do painel', () => {
    const { m, t } = nivel();
    const soLouca = applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(6200, 5400) },
      esg(t, 'CAIXA_INSPECAO', 12800, 5200, -600),
    ]).model;
    const p = planejarEsgoto(soLouca);
    expect(p.comandos).toHaveLength(0);
    expect(p.motivo).toMatch(/a louça desenhada \(Vaso sanitário\) ainda sem ponto de esgoto/);
    expect(p.motivo).toMatch(/Lançar os pontos/);
  });

  it('IDEMPOTENTE e RELANÇÁVEL: aplicado, nada a fazer; relançar apaga os sugeridos e refaz', () => {
    const { m } = casa();
    const aplicado = applyBatch(m, planejarEsgoto(m).comandos).model;
    const p2 = planejarEsgoto(aplicado);
    expect(p2.comandos).toHaveLength(0);
    expect(p2.motivo).toMatch(/já estão ligados/);
    const rel = relancarEsgoto(aplicado);
    expect(rel.comandos.filter((c) => c.type === 'DeleteTrecho')).toHaveLength(aplicado.trechos!.length);
    expect(novos(rel).length).toBeGreaterThan(0);
  });
});

describe('planejarEsgoto — sobrado', () => {
  it('o banheiro do andar desce por um TUBO DE QUEDA DN 100 (rótulo TQ) que entra na árvore do térreo; a ventilação DN 50 sobe ao teto', () => {
    let { m } = nivel();
    m = applyCommand(m, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    const [terreo, superior] = m.levels.map((l) => l.id);
    m = applyBatch(m, [
      w(superior, 0, 0, 2000, 0), w(superior, 2000, 0, 2000, 3000), w(superior, 2000, 3000, 0, 3000), w(superior, 0, 3000, 0, 0),
      esg(superior, 'LAVATORIO', 600, 2500, 500),
      esg(superior, 'CAIXA_SIFONADA', 1200, 2100, 0),
      esg(superior, 'VASO_SANITARIO', 600, 800, 0),
      esg(terreo, 'CAIXA_INSPECAO', 5000, -1500, -700),
    ]).model;
    const p = planejarEsgoto(m);
    expect(p.motivo).toBeNull();
    const tr = novos(p);
    const tq = tr.find((c) => c.rotulo === 'TQ')!;
    expect(tq).toBeTruthy();
    expect(tq.levelId).toBe(terreo);
    expect(tq.bitolaMm).toBe(100);
    expect(tq.a).toEqual({ x: 600, y: 800 }); // na posição do vaso (maior UHC)
    expect(tq.cotaAMm).toBeGreaterThan(tq.cotaBMm);
    const vent = tr.find((c) => c.rotulo === 'Ventilação')!;
    expect(vent.levelId).toBe(superior);
    expect(vent.bitolaMm).toBe(50);
    expect(vent.cotaBMm).toBe(2800);
    expect(p.pavimentos.find((x) => x.nome === 'Superior')?.tuboDeQueda).toBe(true);
    // A rede fecha: do andar à CI sem ponta aberta (a laje é o encontro).
    const aplicado = applyBatch(m, p.comandos).model;
    // A única ponta aberta é o topo da ventilação — ela termina ao ar livre mesmo.
    const abertas = conexoesDerivadas(aplicado).pontasAbertas;
    expect(abertas).toHaveLength(1);
    expect(abertas[0]).toMatchObject({ levelId: superior, cotaMm: 2800, no: { x: 600, y: 800 } });
    // No térreo, o TQ chega à CI em DN 100 (o vaso passa por ele).
    const doTq = tr.find((c) => c.levelId === terreo && horizontal(c) && em(c, 600, 800))!;
    expect(doTq.bitolaMm).toBe(100);
    expect(doTq.b).toEqual({ x: 5000, y: -1500 });
  });
});

describe('planejarEsgoto — 3 pavimentos (F27-D4 da casa automática)', () => {
  it('o banheiro do 2º: o TQ ATRAVESSA o 1º (um trecho do ramal ao piso dele) e chega à CI — sem ponta aberta além do topo da ventilação', () => {
    let { m } = nivel();
    m = applyCommand(m, { type: 'AddLevel', name: '1º', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    m = applyCommand(m, { type: 'AddLevel', name: '2º', elevationMm: 5600, defaultHeightMm: 2800 }).model;
    const [terreo, primeiro, segundo] = [...m.levels].sort((a, b) => a.elevationMm - b.elevationMm).map((l) => l.id);
    m = applyBatch(m, [
      w(segundo, 0, 0, 2000, 0), w(segundo, 2000, 0, 2000, 3000), w(segundo, 2000, 3000, 0, 3000), w(segundo, 0, 3000, 0, 0),
      esg(segundo, 'LAVATORIO', 600, 2500, 500),
      esg(segundo, 'VASO_SANITARIO', 600, 800, 0),
      esg(terreo, 'CAIXA_INSPECAO', 5000, -1500, -700),
    ]).model;
    const p = planejarEsgoto(m);
    expect(p.motivo).toBeNull();
    const tqs = novos(p).filter((c) => c.rotulo === 'TQ');
    expect(tqs.map((c) => c.levelId).sort()).toEqual([terreo, primeiro].sort());
    const doPrimeiro = tqs.find((c) => c.levelId === primeiro)!;
    expect(doPrimeiro.cotaBMm).toBe(0);
    expect(doPrimeiro.cotaAMm).toBeGreaterThan(2000);
    const aplicado = applyBatch(m, p.comandos).model;
    const abertas = conexoesDerivadas(aplicado).pontasAbertas;
    expect(abertas).toHaveLength(1);
    expect(abertas[0]).toMatchObject({ levelId: segundo, cotaMm: 2800 });
  });
});

describe('planejarEsgoto — um tubo de queda por banheiro de cima (F14c)', () => {
  it('dois banheiros vizinhos, vasos a 1,5 m: com o agrupamento por proximidade, um TQ para cada um — o grupo não passa a parede', () => {
    let { m } = nivel();
    m = applyCommand(m, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    const [terreo, superior] = m.levels.map((l) => l.id);
    m = applyBatch(m, [
      w(superior, 0, 0, 4000, 0), w(superior, 4000, 0, 4000, 3000), w(superior, 4000, 3000, 0, 3000), w(superior, 0, 3000, 0, 0), w(superior, 2000, 0, 2000, 3000),
      esg(superior, 'VASO_SANITARIO', 1300, 800, 0),
      esg(superior, 'VASO_SANITARIO', 2800, 800, 0),
      esg(terreo, 'CAIXA_INSPECAO', 5000, -1500, -700),
    ]).model;
    const tqs = (hip: Parameters<typeof planejarEsgoto>[1]) => novos(planejarEsgoto(m, hip)).filter((c) => c.rotulo === 'TQ');
    // Sem o agrupamento (o de antes): um TQ por pavimento.
    expect(tqs(HIPOTESES_ESGOTO_PADRAO)).toHaveLength(1);
    // Agrupando a 2,5 m, mas só no mesmo cômodo: um em cada banheiro.
    const doisTqs = tqs({ ...HIPOTESES_ESGOTO_PADRAO, tuboDeQuedaPorGrupoMm: 2500 });
    expect(doisTqs.map((c) => c.a).sort((a, b) => a.x - b.x)).toEqual([{ x: 1300, y: 800 }, { x: 2800, y: 800 }]);
  });
});

describe('junção 45° (27/09/2026): "os tubos e conexoes devem ser detalhados" — o Y do isométrico', () => {
  it('árvore: o tronco sai do mais distante; o outro entra nele a 45° a favor do fluxo', () => {
    const arestas = arvoreComJuncoes45({ raiz: { x: 6000, y: -1500 }, pendentes: [{ x: 3000, y: 0 }, { x: 1000, y: 0 }], limite: 1.5 });
    // Tronco V1→CI partido em Q; V2→Q.
    const doV2 = arestas.find((a) => a.para.x === 3000 && a.para.y === 0)!;
    const q = doV2.de;
    expect(arestas.some((a) => a.de.x === 6000 && a.para.x === q.x && a.para.y === q.y)).toBe(true);
    expect(arestas.some((a) => a.de.x === q.x && a.de.y === q.y && a.para.x === 1000)).toBe(true);
    // O ângulo entre o ramal (V2→Q) e o fluxo do tronco (Q→CI) é 45°.
    const ramal = { x: q.x - 3000, y: q.y - 0 };
    const fluxo = { x: 6000 - q.x, y: -1500 - q.y };
    const cos = (ramal.x * fluxo.x + ramal.y * fluxo.y) / (Math.hypot(ramal.x, ramal.y) * Math.hypot(fluxo.x, fluxo.y));
    expect(Math.round((Math.acos(cos) * 180) / Math.PI)).toBe(45);
  });

  it('aparelho EM CIMA do tronco: o tronco passa por ele — nada de tubo sobreposto', () => {
    const arestas = arvoreComJuncoes45({ raiz: { x: 6000, y: 0 }, pendentes: [{ x: 0, y: 0 }, { x: 3000, y: 0 }], limite: 1.5 });
    expect(arestas).toEqual([
      { de: { x: 6000, y: 0 }, para: { x: 3000, y: 0 } },
      { de: { x: 3000, y: 0 }, para: { x: 0, y: 0 } },
    ]);
  });

  it('dois vasos em fila até a CI: o segundo entra por uma JUNÇÃO 45°; nenhuma conexão torta; sem ponta aberta', () => {
    const { m, t } = nivel();
    const dois = applyBatch(m, [
      esg(t, 'VASO_SANITARIO', 1000, 0, 0),
      esg(t, 'VASO_SANITARIO', 3000, 0, 0),
      esg(t, 'CAIXA_INSPECAO', 6000, -1500, -700),
    ]).model;
    const aplicado = applyBatch(dois, planejarEsgoto(dois).comandos).model;
    const { conexoes, pontasAbertas } = conexoesDerivadas(aplicado);
    expect(conexoes.map((c) => c.tipo)).toContain('JUNCAO_45');
    expect(conexoes.filter((c) => c.aviso)).toEqual([]);
    expect(pontasAbertas).toHaveLength(0);
  });

  it('a casa de teste: toda conexão é 45/90 ou colinear — nenhum aviso "fora de 45/90"; a CI não conta peça', () => {
    const { m } = casa();
    const aplicado = applyBatch(m, planejarEsgoto(m).comandos).model;
    const { conexoes } = conexoesDerivadas(aplicado);
    expect(conexoes.filter((c) => c.aviso)).toEqual([]);
    expect(conexoes.some((c) => c.tipo === 'JUNCAO_45')).toBe(true);
    const ci = m.terminais!.find((x) => x.tipoHidraulico === 'CAIXA_INSPECAO')!;
    expect(conexoes.filter((c) => c.no.x === ci.at.x && c.no.y === ci.at.y)).toEqual([]);
  });
});

describe('peças novas (28/09/2026, E0.4)', () => {
  it('RALO LINEAR é coletor: o chuveiro do box entra nele, e ele segue para a CI', () => {
    const { m, t } = nivel();
    const box = applyBatch(m, [
      w(t, 0, 0, 2000, 0), w(t, 2000, 0, 2000, 3000), w(t, 2000, 3000, 0, 3000), w(t, 0, 3000, 0, 0),
      esg(t, 'CHUVEIRO', 1500, 2500, 0),
      esg(t, 'RALO_LINEAR', 1500, 2000, 0),
      esg(t, 'BANHEIRA', 600, 2500, 0),
      esg(t, 'CAIXA_INSPECAO', 4000, -1000, -700),
    ]).model;
    const p = planejarEsgoto(box);
    expect(p.motivo).toBeNull();
    const doChuveiro = novos(p).find((c) => horizontal(c) && em(c, 1500, 2500))!;
    expect(doChuveiro.b).toEqual({ x: 1500, y: 2000 });
    // A banheira também é aparelho do coletor do ambiente: vai à árvore do ralo
    // linear (pelo ramal do chuveiro — a árvore do coletor encadeia aparelhos),
    // nunca direto à caixa de inspeção.
    expect(novos(p).find((c) => horizontal(c) && em(c, 600, 2500))!.b).not.toEqual({ x: 4000, y: -1000 });
    expect(p.avisos.filter((a) => /sem caixa sifonada/.test(a))).toEqual([]);
  });
});


/**
 * F20 da casa automática (17/10/2026): o trecho que contorna o pilar é dividido nos vértices do contorno — e CADA pedaço
 * tem a declividade mínima. Com a cota interpolada e arredondada vértice a vértice, um pedaço ficava com 0,97 % ("1 % <
 * 1 %" na verificação; 12 × 30 a 0°).
 */
describe('F20 — o contorno do pilar não perde a declividade em pedaço nenhum', () => {
  it('pilares no caminho: cada pedaço horizontal do esgoto com i ≥ o caimento do DN; algum pedaço contornou', () => {
    const { m, t } = casa();
    const pilares: Command[] = [[5000, 0], [5200, -500], [5600, -1000], [3500, 1800], [1200, 1500], [2000, 1400]].map(([x, y]) => ({ type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [point(x, y)], larguraMm: 200, profundidadeMm: 300, alturaMm: 2800 }) as Command);
    const mp = applyBatch(m, pilares).model;
    const p = planejarEsgoto(mp, HIPOTESES_ESGOTO_PADRAO);
    const hs = novos(p).filter(horizontal);
    expect(hs.length).toBeGreaterThan(0);
    const fora = (x: number) => x % 50 !== 0;
    expect(hs.some((c) => fora(c.a.x) || fora(c.a.y) || fora(c.b.x) || fora(c.b.y))).toBe(true);
    for (const c of hs) {
      const L = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y);
      const i = (Math.abs(c.cotaAMm - c.cotaBMm) / L) * 100;
      expect(i, JSON.stringify(c)).toBeGreaterThanOrEqual(caimentoPct(c.bitolaMm, HIPOTESES_ESGOTO_PADRAO) - 1e-9);
    }
  });
});
