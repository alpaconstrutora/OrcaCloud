/**
 * GERADOR DE ESCADAS (F2, 16/12/2026 — docs/planos/2026-12-16-gerador-de-escadas.md): dado um retângulo livre e o
 * pavimento, devolve as escadas que cabem, cada uma já conferida pelo MESMO motor de regras da Legislação (IT 08 do
 * CBMMG, NBR 9050, município e organização). ERRO descarta; AVISO só rebaixa. Nada é gravado: o candidato traz o
 * comando `AddEscada` para quem aplicar.
 *
 * ⚠️ Valores calculados à mão no comentário de cada caso.
 */
import { describe, expect, it, vi } from 'vitest';
import { applyBatch, applyCommand, emptyModel, medirEscada, point, pointInPolygon, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { areaDaCaixa, areaDoAmbiente, caixaDoAmbienteNoPonto, copiaDaEscada, escadaNaCaixa, gerarEscadas, type AreaDaEscada } from '../utils/blueprintGeradorDeEscada';
import { avaliarRegrasDaEscada, regrasDoLugar } from '../utils/blueprintRegras';

/** F5 (16/12/2026): o exemplo do plano é uma planta de Minas — IT 08 + NBR 9050 (sem lugar, só a semente). */
const REGRAS_MG = regrasDoLugar({ cidade: null, uf: 'MG' });

// Cada `gerarEscadas` percorre larguras × formas × espelhos × pisadas e confere as regras de cada desenho: 0,2–0,3 s por
// chamada nesta máquina (medido 16/12/2026). A CI, com 4 partes de testes disputando a CPU, roda 5–8× mais devagar —
// "1,20 m em BH e em Cambuí" (3 gerações completas, nada cabe) levou 4,0 s no PR #1156 e 6,2 s no main, passando dos 5 s
// do padrão. O prazo é do arquivo, não um teste lento escondido (o mesmo de `blueprintCasaAutomatica*.test.ts`).
vi.setConfig({ testTimeout: 30_000 });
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
  const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(3500, 2500), protecao: 'NE' });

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
    // A menor largura que as regras aceitam: 1,20 m (NBR 9050 6.8.3 — a IT 08 aceitaria 1,10). O U: 1,20 + 0,10 + 1,20.
    expect(melhor.larguraMm).toBe(1200);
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
      expect(avaliarRegrasDaEscada(m, e, REGRAS_MG).filter((x) => x.estado === 'VIOLADA' && x.regra.severidade === 'ERRO')).toEqual([]);
    }
  });

  it('pisadas iguais nos lances (o gerador monta o eixo com elas)', () => {
    const m = applyCommand(model, r.candidatos[0].comando).model;
    const pisos = medirEscada(m, m.stairs[0]).lances.map((l) => l.pisoMm);
    expect(pisos[0]).toBeCloseTo(pisos[1], 9);
    expect(pisos[0]).toBeCloseTo(r.candidatos[0].pisoMm, 9);
  });
});

describe('gerador de escadas · a lei do lugar (F5)', () => {
  const CAMBUI = regrasDoLugar({ cidade: 'Cambuí', uf: 'MG' });
  // Reta de 6,00 × 1,15 m, H = 3,00: a escada de uso comum pede 1,20 m em BH (NBR 9050 6.8.3; a IT 08 sozinha aceitaria
  // 1,10) e em Cambuí (LC 14/2020, Anexo VI, e a NBR) — não cabe, e o gerador diz quanto falta de largura.
  it('escada de uso comum: 1,20 m em BH e em Cambuí; na caixa estreita, diz quanto falta', () => {
    const { model, terreo } = doisPavimentos(3000);
    const bh = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(6000, 1150), protecao: 'NE' });
    expect(bh.candidatos).toEqual([]);
    expect(bh.faltando).toMatch(/faltam 5 cm de largura/);
    const cambui = gerarEscadas(model, { regras: CAMBUI, levelId: terreo, area: area(6000, 1150), protecao: 'NE' });
    expect(cambui.candidatos).toEqual([]);
    expect(cambui.faltando).toMatch(/faltam 5 cm de largura/);
    const larga = gerarEscadas(model, { regras: CAMBUI, levelId: terreo, area: area(6000, 1500), protecao: 'NE' });
    expect(larga.candidatos[0].larguraMm).toBe(1200);
  });

  it('a pisada do meio da faixa não cabe: tenta as outras pisadas aceitas, da mais perto do meio para fora', () => {
    // Sem lugar (só a NBR 9050): Blondel 63–65 com E = 176,47 → P aceito 280…297, o meio 288/289. O U 9 + 8 com P = 289
    // pede 8 × 289 + 1200 = 3,51 m (não cabe em 3,50); com P ≤ 287 cabe. Antes: nenhum candidato e "faltam ." vazio.
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { levelId: terreo, area: area(3500, 2500), protecao: 'NE' });
    expect(r.faltando).toBeNull();
    expect(r.candidatos.length).toBeGreaterThan(0);
    const melhor = r.candidatos[0];
    expect(melhor.forma).toBe('U');
    expect(melhor.larguraMm).toBe(1200);
    expect(melhor.pisoMm).toBeLessThanOrEqual(287);
    expect(melhor.pisoMm).toBeGreaterThanOrEqual(285);
  });

  it('sem lugar, a IT 08 não entra: a escada sai pela semente (NBR 9050)', () => {
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { levelId: terreo, area: area(6000, 1500), protecao: 'NE' });
    expect(r.candidatos.length).toBeGreaterThan(0);
    const e = r.candidatos[0];
    expect(e.espelhoMm * 2 + e.pisoMm).toBeLessThanOrEqual(650);
  });
});

describe('gerador de escadas · forma, largura e altura', () => {
  it('área comprida: a reta aparece e fica à frente (menos patamares)', () => {
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(6000, 1500), protecao: 'NE' });
    expect(r.candidatos[0].forma).toBe('RETA');
    expect(r.candidatos[0].lances).toEqual([17]);
  });

  it('lance acima de 3,70 m ganha patamar (IT 08 5.7.3.2)', () => {
    // H = 4,50: 26 espelhos de 173 mm — um lance só passaria dos 3,70 m. A reta sai em dois lances (13 + 13) com patamar.
    const { model, terreo } = doisPavimentos(4500);
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(10000, 1500), protecao: 'NE' });
    expect(r.candidatos.length).toBeGreaterThan(0);
    for (const c of r.candidatos) expect(c.lances.length).toBeGreaterThanOrEqual(2);
    expect(r.candidatos[0].forma).toBe('RETA');
    expect(r.candidatos[0].patamares).toBe(1);
  });

  it('nada cabe: nenhum candidato, e diz quanto falta', () => {
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(2000, 2000), protecao: 'NE' });
    expect(r.candidatos).toEqual([]);
    expect(r.faltando).toMatch(/faltam \d+ cm de comprimento/);
  });

  it('escada privativa (parte de uma unidade): aceita 80 cm (IT 08 5.7.5.1 b)', () => {
    const { model, terreo } = doisPavimentos(2920);
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: terreo, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = applyBatch(model, [w(-500, -500, 7000, -500), w(7000, -500, 7000, 4000), w(7000, 4000, -500, 4000), w(-500, 4000, -500, -500)]).model;
    m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Estar 101' }).model;
    m = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [m.labels.find((l) => l.name === 'Estar 101')!.id] }).model;
    const r = gerarEscadas(m, { regras: REGRAS_MG, levelId: terreo, area: area(6000, 3000) });
    expect(r.candidatos[0].larguraMm).toBe(800);
  });

  it('a população que pede 3 unidades de passagem alarga a escada (IT 08 5.4)', () => {
    const { model, terreo } = doisPavimentos(3000);
    const exigida = larguraExigida(100, 'A-2', 'escada').larguraMm; // 3 UP = 1650
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(8000, 4000), protecao: 'NE', populacao: { pessoas: 100, divisao: 'A-2' } });
    expect(r.candidatos.length).toBeGreaterThan(0);
    for (const c of r.candidatos) expect(c.larguraMm).toBeGreaterThanOrEqual(exigida);
  });

  it('área girada: os pontos saem no sistema do desenho', () => {
    // A mesma área 3,50 × 2,50, girada 90° com o canto em (10000, 0): o eixo x da área é o y do desenho.
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: { origem: point(10000, 0), anguloGraus: 90, comprimentoMm: 3500, larguraMm: 2500 }, protecao: 'NE' });
    expect(r.candidatos.length).toBeGreaterThan(0);
    for (const p of r.candidatos[0].comando.pontos) {
      expect(p.x).toBeLessThanOrEqual(10000);
      expect(p.x).toBeGreaterThanOrEqual(7500);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(3500);
    }
  });
});

/** Os 4 cantos da área no desenho, para comparar com o anel do ambiente. */
function cantos(a: AreaDaEscada): { x: number; y: number }[] {
  const r = (a.anguloGraus * Math.PI) / 180;
  const ux = { x: Math.cos(r), y: Math.sin(r) };
  const uy = { x: -Math.sin(r), y: Math.cos(r) };
  return [
    [0, 0],
    [a.comprimentoMm, 0],
    [a.comprimentoMm, a.larguraMm],
    [0, a.larguraMm],
  ].map(([X, Y]) => ({ x: a.origem.x + X * ux.x + Y * uy.x, y: a.origem.y + X * ux.y + Y * uy.y }));
}
const mesmosCantos = (a: { x: number; y: number }[], b: { x: number; y: number }[]) =>
  a.every((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= 1.5)) && b.every((p) => a.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= 1.5));

describe('gerador de escadas · a caixa vinda da tela (F3)', () => {
  it('dois cantos em qualquer ordem: a caixa alinhada aos eixos, origem no menor canto', () => {
    expect(areaDaCaixa(point(1000, 5000), point(-1400, 1430))).toEqual({ origem: point(-1400, 1430), anguloGraus: 0, comprimentoMm: 2400, larguraMm: 3570 });
  });

  it('ambiente retangular (anti-horário, com vértice no meio de um lado): a caixa é o próprio retângulo', () => {
    const anel = [point(0, 0), point(1200, 0), point(2400, 0), point(2400, 3570), point(0, 3570)];
    const a = areaDoAmbiente(anel)!;
    expect(a).not.toBeNull();
    expect(mesmosCantos(cantos(a), [point(0, 0), point(2400, 0), point(2400, 3570), point(0, 3570)])).toBe(true);
  });

  it('anel horário dá a mesma caixa (a largura cresce para dentro do ambiente)', () => {
    const anel = [point(0, 0), point(0, 3570), point(2400, 3570), point(2400, 0)];
    const a = areaDoAmbiente(anel)!;
    expect(a.comprimentoMm * a.larguraMm).toBe(2400 * 3570);
    expect(mesmosCantos(cantos(a), anel)).toBe(true);
  });

  it('ambiente retangular girado 30°: a caixa segue o giro', () => {
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    const g = (x: number, y: number) => point(Math.round(5000 + x * c - y * s), Math.round(2000 + x * s + y * c));
    // 3,60 × 2,60: o U de uso comum (1,20 + 0,10 + 1,20, NBR 9050 6.8.3) cabe.
    const anel = [g(0, 0), g(3600, 0), g(3600, 2600), g(0, 2600)];
    const a = areaDoAmbiente(anel)!;
    expect(a).not.toBeNull();
    expect(mesmosCantos(cantos(a), anel)).toBe(true);
    // E o gerador acha escada nela, dentro do anel.
    const { model, terreo } = doisPavimentos(3000);
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: a, protecao: 'NE' });
    expect(r.candidatos.length).toBeGreaterThan(0);
  });

  it('ambiente em L ou trapézio: não é caixa (null — a tela pede os dois cantos)', () => {
    expect(areaDoAmbiente([point(0, 0), point(3000, 0), point(3000, 1000), point(1000, 1000), point(1000, 3000), point(0, 3000)])).toBeNull();
    expect(areaDoAmbiente([point(0, 0), point(3000, 0), point(2500, 2000), point(500, 2000)])).toBeNull();
  });
});

describe('gerador de escadas · a caixa pelo duplo clique no ambiente (F3)', () => {
  // Paredes de 15 cm no eixo 0…3600 × 0…2400: o anel do ambiente é o EIXO; a caixa é a FACE (75…3525 × 75…2325).
  function sala(): { model: BlueprintModel; terreo: string } {
    const { model, terreo } = doisPavimentos(2920);
    const c = [point(0, 0), point(3600, 0), point(3600, 2400), point(0, 2400)];
    let m = applyBatch(model, c.map((a, j): Command => ({ type: 'AddWall', levelId: terreo, a, b: c[(j + 1) % 4], thicknessMm: 150, heightMm: 2800 }))).model;
    const sp = m.spaces.find((s) => s.levelId === terreo)!;
    m = applyCommand(m, { type: 'NameSpace', spaceId: sp.id, name: 'Caixa da escada' }).model;
    return { model: m, terreo };
  }

  it('a caixa é a face interna das paredes, com o nome do ambiente', () => {
    const { model, terreo } = sala();
    const r = caixaDoAmbienteNoPonto(model, terreo, point(1800, 1200));
    expect('area' in r).toBe(true);
    if (!('area' in r)) return;
    expect(r.titulo).toBe('Caixa da escada');
    // A caixa é o cômodo: a escada deixa piso livre na partida e na chegada (F4a).
    expect(r.comAcesso).toBe(true);
    expect(mesmosCantos(cantos(r.area), [point(75, 75), point(3525, 75), point(3525, 2325), point(75, 2325)])).toBe(true);
  });

  it('fora de qualquer ambiente: diz o motivo', () => {
    const { model, terreo } = sala();
    const r = caixaDoAmbienteNoPonto(model, terreo, point(9000, 9000));
    expect('motivo' in r && r.motivo).toMatch(/Nenhum ambiente/);
  });
});

describe('gerador de escadas · acesso na partida e na chegada (F4a)', () => {
  // A caixa que é um AMBIENTE (ou o núcleo da casa) precisa de piso livre antes do 1º degrau e depois do último: sem
  // isso a U encostava a partida e a chegada na parede (conferência de 16/12: dava para chegar só atravessando a parede).
  const { model, terreo } = doisPavimentos(3000);
  const caixa = area(4600, 2400);
  const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: caixa, comAcesso: true });

  it('há escada, e diante da partida e depois da chegada sobra uma faixa livre da largura, dentro da caixa', () => {
    expect(r.candidatos.length).toBeGreaterThan(0);
    for (const c of r.candidatos) {
      const m = applyCommand(model, c.comando).model;
      const contorno = medirEscada(m, m.stairs[0]).contorno;
      const ps = c.comando.pontos;
      const fora = (de: { x: number; y: number }, para: { x: number; y: number }) => {
        const L = Math.hypot(para.x - de.x, para.y - de.y);
        return point(Math.round(para.x + ((para.x - de.x) / L) * (c.larguraMm - 20)), Math.round(para.y + ((para.y - de.y) / L) * (c.larguraMm - 20)));
      };
      for (const q of [fora(ps[1], ps[0]), fora(ps[ps.length - 2], ps[ps.length - 1])]) {
        expect(cabe([q], caixa), `${c.forma} ${JSON.stringify(q)} na caixa`).toBe(true);
        expect(pointInPolygon(contorno, q), `${c.forma} ${JSON.stringify(q)} fora da escada`).toBe(false);
      }
    }
  });

  it('a mesma caixa sem acesso (os dois cantos): a escada pode ocupá-la inteira, como no plano', () => {
    const sem = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(3500, 2500), protecao: 'NE' });
    const com = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(3500, 2500), protecao: 'NE', comAcesso: true });
    expect(sem.candidatos.length).toBeGreaterThan(0);
    expect(com.candidatos).toEqual([]);
    expect(com.faltando).toMatch(/faltam/);
  });
});

describe('gerador de escadas · só as formas pedidas (F4b)', () => {
  it('formas: [U] devolve só escadas em U, mesmo onde a reta e a L caberiam', () => {
    const { model, terreo } = doisPavimentos(2900);
    const todas = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(8000, 3000), larguraMinMm: 1000 });
    expect(new Set(todas.candidatos.map((c) => c.forma)).size).toBeGreaterThan(1);
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area: area(8000, 3000), larguraMinMm: 1000, formas: ['U'] });
    expect(r.candidatos.length).toBeGreaterThan(0);
    expect(r.candidatos.every((c) => c.forma === 'U')).toBe(true);
  });
});

describe('copiaDaEscada (F4c-2b): a mesma escada noutro pavimento, com TODOS os campos', () => {
  it('leva pontos, largura, espelho, rótulo, proteção, patamares, modelo e materiais; não leva destino nem acesso', () => {
    const { model, terreo } = doisPavimentos(3000);
    const m = applyCommand(model, {
      type: 'AddEscada', levelId: terreo, pontos: [point(0, 0), point(3000, 0), point(3000, 2300)], larguraMm: 1100, alvoEspelhoMm: 170,
      rotulo: 'E1', protecao: 'EP', comPatamares: true, patamarMm: 1300, modelo: 'Concreto', materiais: { DEGRAU: 'GRANITO' },
    } as Command).model;
    const e = m.stairs![0];
    const c = copiaDaEscada(e, 'lvl_x');
    expect(c).toEqual({
      type: 'AddEscada', levelId: 'lvl_x', tipo: e.tipo, pontos: e.pontos, larguraMm: 1100, alvoEspelhoMm: 170, rotulo: 'E1',
      protecao: 'EP', comPatamares: true, patamarMm: 1300, modelo: 'Concreto', materiais: { DEGRAU: 'GRANITO' },
    });
    expect(c.pontos).not.toBe(e.pontos);
  });
});

describe('escadaNaCaixa (F4c-2b): a melhor escada do gerador num anel de 4 cantos, girado ou não', () => {
  it('cabe: devolve o AddEscada do 1º candidato, com o rótulo pedido, dentro da caixa', () => {
    const { model, terreo } = doisPavimentos(3000);
    // Caixa girada 90°: 2,0 m × 7,5 m em pé.
    const anel = [point(0, 0), point(2000, 0), point(2000, 7500), point(0, 7500)];
    const r = escadaNaCaixa(model, terreo, anel, { larguraMinMm: 1200, rotulo: 'Torre · escada' });
    if (!('comando' in r)) throw new Error(r.motivo);
    expect(r.comando.rotulo).toBe('Torre · escada');
    expect(r.comando.larguraMm).toBeGreaterThanOrEqual(1200);
    expect(r.comando.pontos.every((p) => p.x >= 0 && p.x <= 2000 && p.y >= 0 && p.y <= 7500)).toBe(true);
  });

  it('não cabe: devolve o motivo do gerador', () => {
    const { model, terreo } = doisPavimentos(3000);
    const r = escadaNaCaixa(model, terreo, [point(0, 0), point(1000, 0), point(1000, 2000), point(0, 2000)], { larguraMinMm: 1200, rotulo: 'x' });
    expect('motivo' in r && r.motivo).toMatch(/falta/i);
  });
});
