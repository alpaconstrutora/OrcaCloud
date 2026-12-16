/**
 * GERADOR DE ESCADAS (F2, 16/12/2026 — docs/planos/2026-12-16-gerador-de-escadas.md): dado um retângulo livre e o
 * pavimento, devolve as escadas que cabem, cada uma já conferida pelo MESMO motor de regras da Legislação (IT 08 do
 * CBMMG, NBR 9050, município e organização). ERRO descarta; AVISO só rebaixa. Nada é gravado: o candidato traz o
 * comando `AddEscada` para quem aplicar.
 *
 * ⚠️ Valores calculados à mão no comentário de cada caso.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, medirEscada, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { gerarEscadas, type AreaDaEscada } from '../utils/blueprintGeradorDeEscada';
import { avaliarRegrasDaEscada, REGRAS_SEMENTE } from '../utils/blueprintRegras';
import { larguraExigida } from '../utils/blueprintSaidasIncendio';

function doisPavimentos(alturaMm: number): { model: BlueprintModel; terreo: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: alturaMm - 120 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: alturaMm, defaultHeightMm: 2800 }).model;
  return { model: m, terreo: m.levels[0].id };
}

const area = (comprimentoMm: number, larguraMm: number): AreaDaEscada => ({ origem: point(0, 0), anguloGraus: 0, comprimentoMm, larguraMm });

/** O contorno REAL da escada (a pegada do kernel) dentro da área alinhada aos eixos? */
function cabe(contorno: { x: number; y: number }[], a: AreaDaEscada): boolean {
  return contorno.every((p) => p.x >= a.origem.x - 0.5 && p.y >= a.origem.y - 0.5 && p.x <= a.origem.x + a.comprimentoMm + 0.5 && p.y <= a.origem.y + a.larguraMm + 0.5);
}

describe('gerador de escadas · o exemplo do plano', () => {
  // H = 3,00 m, escada coletiva (proteção NE). Faixa de espelho IT 15,5–18,5 ∩ NBR 16–18; Blondel IT 63–64 ∩ NBR 63–65;
  // piso NBR 28–32. n = 17 → E = 176,47; P válido = 280…287 (Blondel 632,9…639,9): o centro é 283 ou 284.
  // 3,50 × 2,50 só comporta o U: a reta pede 16 × 283 = 4,53 m; o L, 11 pisadas num dos lados (> 3,50 com o patamar).
  const { model, terreo } = doisPavimentos(3000);
  const r = gerarEscadas(model, { levelId: terreo, area: area(3500, 2500), protecao: 'NE' });

  it('o retângulo curto só comporta o U, e o melhor é conforme', () => {
    expect(r.alturaMm).toBe(3000);
    expect(r.candidatos.length).toBeGreaterThan(0);
    expect(new Set(r.candidatos.map((c) => c.forma))).toEqual(new Set(['U']));
    const melhor = r.candidatos[0];
    expect(melhor.conforme).toBe(true);
    expect(melhor.espelhos).toBe(17);
    expect(melhor.lances.reduce((t, k) => t + k, 0)).toBe(17);
    expect(melhor.lances).toHaveLength(2);
    expect(melhor.pisoMm).toBeGreaterThanOrEqual(280);
    expect(melhor.pisoMm).toBeLessThanOrEqual(287);
    expect(Math.abs(melhor.blondelMm - 635)).toBeLessThan(3);
    // A menor largura que as regras aceitam: 1,10 m (IT 08 5.4.2.1 a). A NBR 9050 de 1,20 m está pendente (sem o texto).
    expect(melhor.larguraMm).toBe(1100);
    expect(r.faltando).toBeNull();
  });

  it('todo candidato cabe na área e, aplicado, é a escada que ele promete (regras de novo, pelo modelo gravado)', () => {
    for (const c of r.candidatos) {
      const m = applyCommand(model, c.comando).model;
      const e = m.stairs[0];
      const med = medirEscada(m, e);
      expect(cabe(med.contorno, area(3500, 2500))).toBe(true);
      expect(med.degraus).toBe(c.espelhos);
      expect(med.lances.map((l) => l.degraus)).toEqual(c.lances);
      expect(avaliarRegrasDaEscada(m, e, REGRAS_SEMENTE).filter((x) => x.estado === 'VIOLADA' && x.regra.severidade === 'ERRO')).toEqual([]);
    }
  });

  it('pisadas iguais nos lances (o gerador monta o eixo com elas)', () => {
    const m = applyCommand(model, r.candidatos[0].comando).model;
    const pisos = medirEscada(m, m.stairs[0]).lances.map((l) => l.pisoMm);
    expect(pisos[0]).toBeCloseTo(pisos[1], 9);
    expect(pisos[0]).toBeCloseTo(r.candidatos[0].pisoMm, 9);
  });
});

describe('gerador de escadas · forma, largura e altura', () => {
  it('área comprida: a reta aparece e fica à frente (menos patamares)', () => {
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { levelId: terreo, area: area(6000, 1500), protecao: 'NE' });
    expect(r.candidatos[0].forma).toBe('RETA');
    expect(r.candidatos[0].lances).toEqual([17]);
  });

  it('lance acima de 3,70 m ganha patamar (IT 08 5.7.3.2)', () => {
    // H = 4,50: 26 espelhos de 173 mm — um lance só passaria dos 3,70 m. A reta sai em dois lances (13 + 13) com patamar.
    const { model, terreo } = doisPavimentos(4500);
    const r = gerarEscadas(model, { levelId: terreo, area: area(10000, 1500), protecao: 'NE' });
    expect(r.candidatos.length).toBeGreaterThan(0);
    for (const c of r.candidatos) expect(c.lances.length).toBeGreaterThanOrEqual(2);
    expect(r.candidatos[0].forma).toBe('RETA');
    expect(r.candidatos[0].patamares).toBe(1);
  });

  it('nada cabe: nenhum candidato, e diz quanto falta', () => {
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { levelId: terreo, area: area(2000, 2000), protecao: 'NE' });
    expect(r.candidatos).toEqual([]);
    expect(r.faltando).toMatch(/faltam \d+ cm de comprimento/);
  });

  it('escada privativa (parte de uma unidade): aceita 80 cm (IT 08 5.7.5.1 b)', () => {
    const { model, terreo } = doisPavimentos(2920);
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: terreo, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = applyBatch(model, [w(-500, -500, 7000, -500), w(7000, -500, 7000, 4000), w(7000, 4000, -500, 4000), w(-500, 4000, -500, -500)]).model;
    m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Estar 101' }).model;
    m = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [m.labels.find((l) => l.name === 'Estar 101')!.id] }).model;
    const r = gerarEscadas(m, { levelId: terreo, area: area(6000, 3000) });
    expect(r.candidatos[0].larguraMm).toBe(800);
  });

  it('a população que pede 3 unidades de passagem alarga a escada (IT 08 5.4)', () => {
    const { model, terreo } = doisPavimentos(3000);
    const exigida = larguraExigida(100, 'A-2', 'escada').larguraMm; // 3 UP = 1650
    const r = gerarEscadas(model, { levelId: terreo, area: area(8000, 4000), protecao: 'NE', populacao: { pessoas: 100, divisao: 'A-2' } });
    expect(r.candidatos.length).toBeGreaterThan(0);
    for (const c of r.candidatos) expect(c.larguraMm).toBeGreaterThanOrEqual(exigida);
  });

  it('área girada: os pontos saem no sistema do desenho', () => {
    // A mesma área 3,50 × 2,50, girada 90° com o canto em (10000, 0): o eixo x da área é o y do desenho.
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { levelId: terreo, area: { origem: point(10000, 0), anguloGraus: 90, comprimentoMm: 3500, larguraMm: 2500 }, protecao: 'NE' });
    expect(r.candidatos.length).toBeGreaterThan(0);
    for (const p of r.candidatos[0].comando.pontos) {
      expect(p.x).toBeLessThanOrEqual(10000);
      expect(p.x).toBeGreaterThanOrEqual(7500);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(3500);
    }
  });
});
