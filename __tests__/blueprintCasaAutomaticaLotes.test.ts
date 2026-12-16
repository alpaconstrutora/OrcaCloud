/**
 * Casa automática — lotes e casos (F21 a F27): sobras, varanda, pavimentos automático, serviço, pilares, vagas, terreno inclinado, muro.
 * Parte de `blueprintCasaAutomatica.test.ts` (dividido em 16/12/2026 para a CI; o lote e a entrada comuns em
 * `casaAutomaticaComum.ts`). Plano: `docs/planos/2026-10-14-casa-automatica.md`.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, conflitosDoModelo, emptyModel, furosDaEscada, medirEscada, point, pointInPolygon, type BlueprintModel, type Command, type Point } from '../utils/blueprintKernel';
import { avaliarRegrasDaEscada, REGRAS_SEMENTE } from '../utils/blueprintRegras';
import { conferirPlanoDaCasa, problemasDoPlano, planejarCasa, type EntradaDaCasa } from '../utils/blueprintCasaAutomatica';
import { amostradorDaGrade, type GradeDeElevacao } from '../utils/blueprintTopografia';
import { PROGRAMA_CURTO_PADRAO } from '../utils/blueprintPrograma';
import { HIPOTESES_HIDRO_PADRAO } from '../utils/blueprintMemorialHidro';
import { modelosDoCatalogo } from '../utils/blueprintSelecaoClimatizacao';
import { SEMENTES_DE_TIPOS } from '../utils/blueprintCatalogoDeTipos';
import { HIPOTESES_CLIMATIZACAO_PADRAO } from '../utils/blueprintClimatizacao';
import { HIPOTESES_DO_MURO_DA_CASA_PADRAO } from '../utils/blueprintMuroDaCasa';
import { lote, entrada } from './casaAutomaticaComum';

// Cada teste aqui gera a CASA INTEIRA (arquitetura → estrutura → telhado → louças → água, esgoto e pluvial):
// ~0,5–0,8 s nesta máquina, e a CI, disputando CPU com a suíte toda, chegou a passar dos 5 s do padrão
// (15/10/2026, run 38725612771). O limite é do arquivo, não um teste lento escondido.
// 18/10/2026: com as redes, a climatização e o forro, uma dúzia de casas leva 15–30 s na CI, e um runner lento (run
// 39102863222: transform, import e setup 1,8× mais lentos que no run anterior, em código não tocado) passou o F9 de
// 30 s — antes, 15,6 s. Os mais pesados seguem com prazo próprio (240 s).
vi.setConfig({ testTimeout: 120_000 });

describe('F21 — nenhuma sobra de cômodo (lote 14 × 28, R1-A)', () => {
  it('todo cômodo do resultado tem nome', () => {
    const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = base.levels[0].id;
    const d = (a: Point, b: Point, papel: Papel): Command => ({ type: 'AddBoundary', levelId, a, b, kind: 'TERRENO', papel });
    const m = applyBatch(base, [d(point(0, 0), point(14000, 0), 'FRENTE'), d(point(14000, 0), point(14000, 28000), 'LATERAL_DIREITA'), d(point(14000, 28000), point(0, 28000), 'FUNDOS'), d(point(0, 28000), point(0, 0), 'LATERAL_ESQUERDA')]).model;
    const plano = planejarCasa(m, entrada(m, { curto: { ...PROGRAMA_CURTO_PADRAO, padrao: 'R1-A' } }));
    expect(plano.resultado.spaces.filter((s) => !(s.name ?? '').trim()).map((s) => s.ring)).toEqual([]);
    expect(plano.pendencias.filter((p) => /Ambiente \d+|menos de 0,5 m²/.test(p.texto)).map((p) => p.texto)).toEqual([]);
  });
});

/**
 * F22 (17/10/2026): com a garagem num canto da frente, a varanda de entrada é uma COLUNA na profundidade da linha da rua —
 * encosta na rua e na sala, atrás. No treemap ela ficava na 1ª linha e o serviço atrás dela: "Varanda de entrada × Sala —
 * deviam ter porta direta" em 4 das 8 casas (lote 15 × 25 entre elas).
 */
describe('F22 — a varanda de entrada encosta na sala (lote 15 × 25)', () => {
  it('relação obrigatória varanda × sala cumprida; a varanda na rua; sem pendência "sem solução"', () => {
    const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = base.levels[0].id;
    const d = (a: Point, b: Point, papel: Papel): Command => ({ type: 'AddBoundary', levelId, a, b, kind: 'TERRENO', papel });
    const m = applyBatch(base, [d(point(0, 0), point(15000, 0), 'FRENTE'), d(point(15000, 0), point(15000, 25000), 'LATERAL_DIREITA'), d(point(15000, 25000), point(0, 25000), 'FUNDOS'), d(point(0, 25000), point(0, 0), 'LATERAL_ESQUERDA')]).model;
    const plano = planejarCasa(m, entrada(m));
    expect(plano.pendencias.filter((p) => /Varanda de entrada × Sala/.test(p.texto)).map((p) => p.texto)).toEqual([]);
    expect(plano.pendencias.filter((p) => p.grupo === 'SEM_SOLUCAO').map((p) => p.texto)).toEqual([]);
    const varanda = plano.resultado.spaces.find((s) => /Varanda/.test(s.name ?? ''))!;
    expect(Math.min(...varanda.ring.map((p) => p.y))).toBeLessThanOrEqual(3100);
  });
});

/**
 * F22 (decisão do usuário, 17/10/2026: "opção Automático"): pavimentos 'AUTOMATICO' gera a térrea e, se ela não comporta o
 * programa (medida mínima de ambiente violada ou acima da TO), o sobrado — e fica com o de menos problemas. Com "Térrea"
 * escolhida, fica a térrea e a pendência diz que o sobrado resolve.
 */
describe('F22 — pavimentos automático', () => {
  const lote10x30 = () => {
    const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = base.levels[0].id;
    const d = (a: Point, b: Point, papel: Papel): Command => ({ type: 'AddBoundary', levelId, a, b, kind: 'TERRENO', papel });
    return applyBatch(base, [d(point(0, 0), point(10000, 0), 'FRENTE'), d(point(10000, 0), point(10000, 30000), 'LATERAL_DIREITA'), d(point(10000, 30000), point(0, 30000), 'FUNDOS'), d(point(0, 30000), point(0, 0), 'LATERAL_ESQUERDA')]).model;
  };
  const quatro = { ...PROGRAMA_CURTO_PADRAO, dormitorios: 4, suites: 1, banheiros: 3, vagas: 2 };

  it('4 dormitórios num lote de 10 m: a térrea não comporta → compara com o sobrado e fica com o de MENOS problemas, dito', () => {
    const m = lote10x30();
    const p = planejarCasa(m, entrada(m, { curto: quatro }), { pavimentos: 'AUTOMATICO' });
    const terrea = planejarCasa(m, entrada(m, { curto: quatro }), { pavimentos: 1 });
    const sobrado = planejarCasa(m, entrada(m, { curto: quatro }), { pavimentos: 2 });
    expect(p.pendencias.some((x) => /^Pavimentos automático: (sobrado|térrea) — /.test(x.texto) && /não compor/.test(x.texto))).toBe(true);
    const fica = problemasDoPlano(sobrado) < problemasDoPlano(terrea) ? 'sobrado' : 'térrea';
    expect(p.sobrado ? 'sobrado' : 'térrea').toBe(fica);
    // Quatro casas inteiras (a automática faz térrea e sobrado; e as duas de conferência). S1 (20/10/2026): o contorno
    // da laje rebaixada alonga a água do sobrado e a pressão simula uma vez mais (o pressurizador e a caixa subindo) —
    // 101 s no CI antes, acima de 120 depois.
  }, 240_000);

  it('F27 — o sobrado no lote de 10 m: a varanda (na rua) encosta na sala; os encontros de rede viram pendência', () => {
    // A garagem em fila toma a linha da rua (10 m de fundo): a faixa ao lado dela é a entrada — a sala logo atrás da
    // varanda. Antes, a sala ia para a linha de trás, a 2 portas da varanda (SEM_SOLUCAO).
    const m = lote10x30();
    const p = planejarCasa(m, entrada(m, { curto: quatro }), { pavimentos: 2 });
    expect(p.pendencias.filter((x) => /Varanda de entrada × Sala/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    // Todo encontro rede × rede da conferência está nas pendências (o Automático pesa só o que está nelas).
    const porId = new Map((p.resultado.trechos ?? []).map((t) => [t.id, t]));
    const encontros = conflitosDoModelo(p.resultado).filter((c) => c.classe === 'REDE' && porId.has(c.trechoId) && porId.has(c.outroId)).length;
    const ditos = p.pendencias.filter((x) => x.grupo === 'CONFLITO' && /^Redes: \d+ encontro/.test(x.texto)).reduce((n, x) => n + Number(/^Redes: (\d+)/.exec(x.texto)![1]), 0);
    expect(ditos).toBe(encontros);
  }, 240_000);

  it('item 6: o sobrado no lote de 10 m, 4 dorm. — nenhum encontro de rede (o ponto sob a laje rebaixada chega pela parede)', () => {
    const m = lote10x30();
    const p = planejarCasa(m, entrada(m, { curto: quatro }), { pavimentos: 2 });
    const porId = new Map((p.resultado.trechos ?? []).map((t) => [t.id, t]));
    const encontros = conflitosDoModelo(p.resultado)
      .filter((c) => c.classe === 'REDE' && porId.has(c.trechoId) && porId.has(c.outroId))
      .map((c) => `${porId.get(c.trechoId)!.disciplina} × ${porId.get(c.outroId)!.disciplina}`);
    expect(encontros).toEqual([]);
    // S2 (20/10/2026): nenhuma rede atravessando pilar (a quente ia em diagonal pelo pilar junto do shaft).
    const est = new Map(p.resultado.structures.map((x) => [x.id, x]));
    const noPilar = conflitosDoModelo(p.resultado).filter((c) => c.classe === 'ESTRUTURA' && porId.has(c.trechoId) && est.get(c.outroId)?.kind === 'PILAR' && ((c as { comprimentoDentroMm?: number }).comprimentoDentroMm ?? 0) > 0);
    expect(noPilar.map((c) => porId.get(c.trechoId)!.disciplina)).toEqual([]);
    // S1 (20/10/2026): nenhum tubo horizontal na faixa do forro DENTRO da laje rebaixada (a base dela abaixo do tubo).
    const sobRebaixo = (p.resultado.trechos ?? []).filter((t) => {
      if (t.a.x === t.b.x && t.a.y === t.b.y) return false;
      const nv = p.resultado.levels.find((l) => l.id === t.levelId)!;
      return p.resultado.structures.some((x) => x.kind === 'LAJE' && x.levelId === t.levelId && x.baseMm < nv.defaultHeightMm - 1 && Math.min(t.cotaAMm, t.cotaBMm) + t.bitolaMm / 2 > x.baseMm && [0.25, 0.5, 0.75].some((f) => pointInPolygon(x.pontos as Point[], { x: t.a.x + (t.b.x - t.a.x) * f, y: t.a.y + (t.b.y - t.a.y) * f } as Point)));
    });
    expect(sobRebaixo.map((t) => `${t.disciplina} ${t.a.x},${t.a.y}→${t.b.x},${t.b.y}@${t.cotaAMm}`)).toEqual([]);
  }, 240_000);

  it('a mesma casa com "Térrea" escolhida: fica térrea, e a pendência diz que o sobrado resolve', () => {
    const m = lote10x30();
    const p = planejarCasa(m, entrada(m, { curto: quatro }), { pavimentos: 1 });
    expect(p.sobrado).toBeNull();
    expect(p.pendencias.some((x) => /^Pavimentos: a térrea não comporta o programa .* "Sobrado"/.test(x.texto))).toBe(true);
  });

  it('o programa padrão no lote de 12 × 30: cabe na térrea — fica térrea', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m), { pavimentos: 'AUTOMATICO' });
    expect(p.sobrado).toBeNull();
    expect(p.decisoes).toContain('Pavimentos automático: térrea (o programa cabe nela).');
  });
});

/**
 * F22 (parte 3, 17/10/2026): no lote 12 × 30, com a garagem em fila, a área de serviço caía no miolo da frente em colunas
 * — sem parede externa para o aquecedor. Depois do arranjo, ela troca de caixa com o banheiro que tem a fachada e encosta
 * na cozinha (o banheiro sem janela ganha exaustor, F21).
 */
describe('F22 — a área de serviço com fachada e junto da cozinha (lote 12 × 30)', () => {
  it('nenhuma pendência de serviço sem lado externo; o serviço encosta na cozinha e numa fachada', () => {
    const m = lote();
    const plano = planejarCasa(m, entrada(m));
    expect(plano.pendencias.filter((p) => /Área de serviço exige ventilação e ficou sem lado externo/.test(p.texto)).map((p) => p.texto)).toEqual([]);
    expect(plano.pendencias.filter((p) => /Cozinha × Área de serviço/.test(p.texto)).map((p) => p.texto)).toEqual([]);
  });
});

/**
 * F23 (17/10/2026) — a estrutura das casas de referência: o nó a menos de uma seção de outro pilar é atendido por ele
 * (CONFERIR, não VERIFICACAO) e a janela grande do R1-A sai em folhas, deixando lugar ao pilar intermediário.
 */
describe('F23 — estrutura: pilar vizinho e pilar entre aberturas', () => {
  const lote = (w: number, dd: number) => {
    const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = base.levels[0].id;
    const d = (a: Point, b: Point, papel: Papel): Command => ({ type: 'AddBoundary', levelId, a, b, kind: 'TERRENO', papel });
    return applyBatch(base, [d(point(0, 0), point(w, 0), 'FRENTE'), d(point(w, 0), point(w, dd), 'LATERAL_DIREITA'), d(point(w, dd), point(0, dd), 'FUNDOS'), d(point(0, dd), point(0, 0), 'LATERAL_ESQUERDA')]).model;
  };

  it('15 × 30, 4 dormitórios: o encontro colado em outro pilar é para conferir — o vizinho atende os dois', () => {
    const m = lote(15000, 30000);
    const p = planejarCasa(m, entrada(m, { curto: { ...PROGRAMA_CURTO_PADRAO, dormitorios: 4, suites: 1, banheiros: 3, vagas: 2 } }), { pavimentos: 1 });
    const colados = p.pendencias.filter((x) => /a menos de uma seção de outro pilar/.test(x.texto));
    expect(colados.length).toBeGreaterThan(0);
    expect(colados.map((x) => x.grupo)).toEqual(colados.map(() => 'CONFERIR'));
    expect(colados.every((x) => /o pilar vizinho atende os dois encontros/.test(x.texto))).toBe(true);
  }, 120_000);

  it('14 × 28 R1-A: nenhum intermediário "sem posição livre entre aberturas" (a janela de 5 m vira folhas)', () => {
    const m = lote(14000, 28000);
    const p = planejarCasa(m, entrada(m, { curto: { ...PROGRAMA_CURTO_PADRAO, padrao: 'R1-A' } }), { pavimentos: 1 });
    expect(p.pendencias.filter((x) => /sem posição livre entre aberturas/.test(x.texto)).map((x) => x.texto)).toEqual([]);
  }, 120_000);
});

/**
 * F24 (decisões do usuário, 17/10/2026): a vaga descoberta no recuo curto ("Automático": a casa recua quando a
 * profundidade deixa) e a casa em L ("só quando o retângulo não comporta" — fica a de menos problemas).
 */
describe('F24 — vagas descobertas e casa em L', () => {
  const modelos = modelosDoCatalogo(SEMENTES_DE_TIPOS.map((s, i) => ({ id: `t${i}`, nome: s.nome, familia: s.propriedades.familia, active: true, propriedades: s.propriedades })));
  const comAr = (m: BlueprintModel, mudanca: Partial<EntradaDaCasa> = {}) =>
    entrada(m, {
      hidro: { ...HIPOTESES_HIDRO_PADRAO, pluvial: { ...HIPOTESES_HIDRO_PADRAO.pluvial, intensidadeMmH: 150 } },
      modelosDeClimatizacao: modelos,
      climatizacao: { ...HIPOTESES_CLIMATIZACAO_PADRAO, clima: { cidade: null, tbsExternaC: 34, tbuExternaC: 25, altitudeM: 0 } },
      ...mudanca,
    });
  const conflitos = (r: BlueprintModel, classe: string) => {
    const porId = new Map((r.trechos ?? []).map((t) => [t.id, t]));
    return conflitosDoModelo(r).filter((c) => c.classe === classe && porId.has(c.trechoId)).map((c) => `${porId.get(c.trechoId)!.disciplina} × ${c.outroId}`);
  };

  it('12 × 30 sem garagem: as 2 vagas na frente da casa (que recua); nenhum tubo em porta ou janela (o dreno com bomba passa acima delas)', () => {
    const m = lote();
    const p = planejarCasa(m, comAr(m, { curto: { ...PROGRAMA_CURTO_PADRAO, garagemCoberta: false } }), { pavimentos: 1 });
    const r = p.resultado;
    expect(r.vagas ?? []).toHaveLength(2);
    const y0 = p.implantacao!.retanguloLocal.y0;
    expect(y0).toBeGreaterThan(3000);
    for (const v of r.vagas ?? []) expect(v.at.y + 2500).toBeLessThanOrEqual(y0);
    expect(p.pendencias.filter((x) => /não couberam/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect(p.decisoes.some((d) => /^Vagas descobertas: .*a casa recua/.test(d))).toBe(true);
    expect(conflitos(r, 'ABERTURA')).toEqual([]);
    // F24 parte 2: a varanda de entrada na rua, a entrada por ela e a sala com a janela de 1/6; nenhum tubo × tubo
    expect(p.pendencias.filter((x) => /Iluminação natural.*Sala/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect(conflitos(r, 'REDE')).toEqual([]);
  }, 120_000);

  it('lote em L, 4 dormitórios R1-A: a casa sai em L e alcança o programa; o anexo coberto; nenhum equipamento dentro de parede; nenhuma calha dentro da casa', () => {
    const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = base.levels[0].id;
    const v: [number, number, Papel][] = [[0, 0, 'FRENTE'], [20000, 0, 'LATERAL_DIREITA'], [20000, 15000, 'LATERAL_DIREITA'], [10000, 15000, 'LATERAL_DIREITA'], [10000, 30000, 'FUNDOS'], [0, 30000, 'LATERAL_ESQUERDA']];
    const m = applyBatch(base, v.map(([x, y, papel], i): Command => ({ type: 'AddBoundary', levelId, a: point(x, y), b: point(v[(i + 1) % v.length][0], v[(i + 1) % v.length][1]), kind: 'TERRENO', papel }))).model;
    const p = planejarCasa(m, comAr(m, { curto: { ...PROGRAMA_CURTO_PADRAO, dormitorios: 4, suites: 1, banheiros: 3, vagas: 2, padrao: 'R1-A' } }), { pavimentos: 1 });
    expect(p.decisoes.some((d) => /^Forma da casa: em L/.test(d))).toBe(true);
    expect(p.implantacao?.contornoLocal).not.toBeNull();
    expect(p.implantacao!.medidas.projecaoM2).toBeGreaterThanOrEqual(p.implantacao!.medidas.projecaoPedidaM2 - 0.5);
    expect(p.pendencias.filter((x) => /sem cobertura/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect((p.resultado.roofs ?? []).length).toBeGreaterThanOrEqual(3); // duas águas do principal + a do anexo
    expect(p.pendencias.filter((x) => /equipamento x parede/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    const calhas = (p.resultado.trechos ?? []).filter((t) => t.rotulo === 'Calha');
    const casa = p.resultado.spaces.filter((s) => s.levelId === levelId);
    for (const c of calhas) for (const q of [c.a, c.b, { x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 }]) expect(casa.some((s) => pointInPolygon(s.ring, point(q.x, q.y))), JSON.stringify(c)).toBe(false);
    // F24 parte 2: as rotas enterradas por fora e longe dos pilares; a evaporadora fora do pilar saliente
    expect(p.pendencias.filter((x) => x.grupo === 'CONFLITO' || /atravessando pilar|rente ao esgoto/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect(conflitos(p.resultado, 'REDE')).toEqual([]);
  }, 240_000);

  it.each([
    ['L de frente larga, 3 dormitórios', [[0, 0, 'FRENTE'], [20000, 0, 'LATERAL_DIREITA'], [20000, 15000, 'LATERAL_DIREITA'], [10000, 15000, 'LATERAL_DIREITA'], [10000, 30000, 'FUNDOS'], [0, 30000, 'LATERAL_ESQUERDA']]],
    ['L de fundo largo, 3 dormitórios', [[0, 0, 'FRENTE'], [10000, 0, 'LATERAL_DIREITA'], [10000, 15000, 'LATERAL_DIREITA'], [20000, 15000, 'LATERAL_DIREITA'], [20000, 30000, 'FUNDOS'], [0, 30000, 'LATERAL_ESQUERDA']]],
  ] as [string, [number, number, Papel][]][])('%s (retângulo): o esgoto não passa por pilar; o pluvial por fora, longe do esgoto e do alimentador', (_, v) => {
    const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = base.levels[0].id;
    const m = applyBatch(base, v.map(([x, y, papel], i): Command => ({ type: 'AddBoundary', levelId, a: point(x, y), b: point(v[(i + 1) % v.length][0], v[(i + 1) % v.length][1]), kind: 'TERRENO', papel }))).model;
    const p = planejarCasa(m, comAr(m), { pavimentos: 1 });
    expect(p.pendencias.filter((x) => /atravessando pilar|rente ao esgoto|POR BAIXO de/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect(conflitos(p.resultado, 'REDE')).toEqual([]);
  }, 240_000);
});

describe('F27 — o serviço com fachada na casa larga e rasa', () => {
  it.each([
    ['L de frente larga, 3 dormitórios', [[0, 0, 'FRENTE'], [20000, 0, 'LATERAL_DIREITA'], [20000, 15000, 'LATERAL_DIREITA'], [10000, 15000, 'LATERAL_DIREITA'], [10000, 30000, 'FUNDOS'], [0, 30000, 'LATERAL_ESQUERDA']]],
    ['L de fundo largo, 3 dormitórios', [[0, 0, 'FRENTE'], [10000, 0, 'LATERAL_DIREITA'], [10000, 15000, 'LATERAL_DIREITA'], [20000, 15000, 'LATERAL_DIREITA'], [20000, 30000, 'FUNDOS'], [0, 30000, 'LATERAL_ESQUERDA']]],
  ] as [string, [number, number, Papel][]][])('%s: a área de serviço na fachada lateral, embaixo da cozinha — nenhum cômodo sem o lado externo que pede', (_, v) => {
    // Antes: a faixa ao lado da garagem em duas linhas, e o serviço no miolo da de trás (só a ponta dela tem fachada).
    const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = base.levels[0].id;
    const m = applyBatch(base, v.map(([x, y, papel], i): Command => ({ type: 'AddBoundary', levelId, a: point(x, y), b: point(v[(i + 1) % v.length][0], v[(i + 1) % v.length][1]), kind: 'TERRENO', papel }))).model;
    // Com o catálogo de climatização: o lavabo que fica no miolo ganha o exaustor (F21) — vira CONFERIR, não "sem lado".
    const modelos = modelosDoCatalogo(SEMENTES_DE_TIPOS.map((s2, i) => ({ id: `t${i}`, nome: s2.nome, familia: s2.propriedades.familia, active: true, propriedades: s2.propriedades })));
    const p = planejarCasa(
      m,
      entrada(m, { modelosDeClimatizacao: modelos, climatizacao: { ...HIPOTESES_CLIMATIZACAO_PADRAO, clima: { cidade: null, tbsExternaC: 34, tbuExternaC: 25, altitudeM: 0 } } }),
      { pavimentos: 1 },
    );
    expect(p.pendencias.filter((x) => /ficou sem lado externo/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    // E a área de serviço tem parede externa (o aquecedor a gás, a roupa).
    expect(p.pendencias.some((x) => /^Arquitetura: Área de serviço/.test(x.texto))).toBe(false);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  }, 240_000);
});

/**
 * F25 (decisão do usuário, 16/10/2026: "platô único"): no terreno inclinado a casa assenta no platô da cota de equilíbrio
 * sob a projeção — o térreo sobe (ou desce) com ele, talude ou muro nas bordas, e a entrada da calçada ao piso.
 */
describe('F25 — terreno inclinado: o platô único', () => {
  const modelos = modelosDoCatalogo(SEMENTES_DE_TIPOS.map((s, i) => ({ id: `t${i}`, nome: s.nome, familia: s.propriedades.familia, active: true, propriedades: s.propriedades })));
  /** 10 % (ou `pct`) subindo da frente (100 m) para os fundos, a grade cobrindo o lote com folga. */
  const rampa = (pct = 10): GradeDeElevacao => {
    const esp = 500;
    const origem = point(-5000, -5000);
    const colunas = 45;
    const linhas = 81;
    const cotasM: number[] = [];
    for (let l = 0; l < linhas; l++) for (let c = 0; c < colunas; c++) cotasM.push(100 + (pct / 100) * ((origem.y + l * esp) / 1000));
    return { origem, espacamentoMm: esp, colunas, linhas, cotasM };
  };
  const comTerreno = (m: BlueprintModel, pct = 10): EntradaDaCasa => {
    const grade = rampa(pct);
    return entrada(m, {
      hidro: { ...HIPOTESES_HIDRO_PADRAO, pluvial: { ...HIPOTESES_HIDRO_PADRAO.pluvial, intensidadeMmH: 150 } },
      modelosDeClimatizacao: modelos,
      climatizacao: { ...HIPOTESES_CLIMATIZACAO_PADRAO, clima: { cidade: null, tbsExternaC: 34, tbuExternaC: 25, altitudeM: 0 } },
      leitorDoTerreno: { cotaEmM: amostradorDaGrade(grade), cotaZeroM: 100 },
      gradeDoTerreno: grade,
    });
  };
  const encontrosDeRede = (r: BlueprintModel) => {
    const porId = new Map((r.trechos ?? []).map((t) => [t.id, t]));
    return conflitosDoModelo(r).filter((c) => c.classe === 'REDE' && porId.has(c.trechoId)).map((c) => `${porId.get(c.trechoId)!.disciplina} × ${c.outroId}`);
  };

  it('térrea: o térreo assenta no platô (primeiro comando do lote), volumes e bordas no resumo, a entrada dita; nenhum tubo × tubo; a trava aprova', () => {
    const m = lote();
    const p = planejarCasa(m, comTerreno(m), { pavimentos: 1 });
    const t = p.resumo.terraplenagem!;
    expect(t).not.toBeNull();
    expect(p.etapas.find((e) => e.id === 'TERRAPLENAGEM')?.situacao).toBe('LANCOU');
    expect(p.comandos[0]).toMatchObject({ type: 'SetLevelProps', elevationMm: t.elevacaoDoTerreoMm });
    expect(t.elevacaoDoTerreoMm).toBeGreaterThan(500);
    expect(p.resultado.levels[0].elevationMm).toBe(t.elevacaoDoTerreoMm);
    expect(t.corteM3).toBeGreaterThan(0);
    expect(t.aterroM3).toBeGreaterThan(0);
    expect(p.pendencias.some((x) => /^Terraplenagem: a entrada sobe .*, lançada diante da porta de entrada\.$/.test(x.texto))).toBe(true);
    // A escada de acesso (kernel 0.103.0, decisão do usuário 18/10/2026: "escada partindo do terreno"): da calçada ao
    // térreo, os degraus que o platô calculou, terminando na face da fachada; nenhum conflito dela.
    // A escada de PEDESTRE (a rampa da garagem — F26 — também parte da calçada, mas é veicular).
    const acesso = p.resultado.stairs.filter((e) => e.desdeCotaMm != null && !e.veicular);
    expect(acesso).toHaveLength(1);
    expect(acesso[0]).toMatchObject({ levelId: p.levelId, tipo: 'ESCADA', rotulo: 'Acesso', desdeCotaMm: t.entrada.cotaDaCalcadaMm });
    expect(medirEscada(p.resultado, acesso[0]).desnivelMm).toBe(t.elevacaoDoTerreoMm - t.entrada.cotaDaCalcadaMm!);
    expect(medirEscada(p.resultado, acesso[0]).degraus).toBe(t.entrada.degraus);
    expect(acesso[0].pontos[0].y).toBeLessThan(acesso[0].pontos[1].y); // da rua (frente ao sul, y baixo) para a porta
    expect(conflitosDoModelo(p.resultado).filter((c) => (c as { pecaId?: string }).pecaId === acesso[0].id || c.trechoId === acesso[0].id || c.outroId === acesso[0].id)).toEqual([]);
    expect(furosDaEscada(p.resultado).filter((f) => f.escadaId === acesso[0].id)).toEqual([]);
    expect(p.pendencias.filter((x) => /^Terraplenagem: muro/.test(x.texto)).every((x) => /na borda (da frente|dos fundos|da esquerda|da direita)/.test(x.texto))).toBe(true);
    expect(encontrosDeRede(p.resultado)).toEqual([]);
    expect(p.pendencias.filter((x) => /rente ao esgoto/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  }, 240_000);

  it('sobrado: o superior fica um andar acima do térreo NOVO', () => {
    const m = lote();
    const p = planejarCasa(m, comTerreno(m), { pavimentos: 2 });
    const [t, s] = [...p.resultado.levels].sort((a, b) => a.elevationMm - b.elevationMm);
    expect(t.elevationMm).toBe(p.resumo.terraplenagem!.elevacaoDoTerreoMm);
    expect(s.elevationMm - t.elevationMm).toBeGreaterThanOrEqual(2800);
    // A escada interna liga os dois pavimentos; a de acesso, a calçada ao térreo.
    expect(p.resultado.stairs.filter((e) => e.desdeCotaMm == null && e.levelId === t.id)).toHaveLength(1);
    expect(p.resultado.stairs.filter((e) => e.desdeCotaMm != null && !e.veicular).map((e) => e.levelId)).toEqual([t.id]);
  }, 240_000);

  it('terreno de 20 %: a escada não cabe no recuo de frente — nenhuma escada de acesso, e a pendência diz', () => {
    const m = lote();
    const p = planejarCasa(m, comTerreno(m, 20), { pavimentos: 1 });
    expect(p.resumo.terraplenagem!.entrada.cabe).toBe(false);
    expect(p.resultado.stairs.filter((e) => e.desdeCotaMm != null && !e.veicular)).toEqual([]);
    expect(p.pendencias.some((x) => x.grupo === 'VERIFICACAO' && /^Terraplenagem: a entrada sobe .*não cabe no recuo de frente; desenhe o acesso à mão\.$/.test(x.texto))).toBe(true);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  }, 240_000);

  it('sem a topografia: nenhuma etapa de terraplenagem e o térreo na cota zero (como antes)', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m), { pavimentos: 1 });
    expect(p.etapas.some((e) => e.id === 'TERRAPLENAGEM')).toBe(false);
    expect(p.resumo.terraplenagem).toBeNull();
    expect(p.resultado.levels[0].elevationMm).toBe(0);
  });

  // F26 (decisão do usuário, 18/10/2026: "Automático: rampa, recuando a casa"): a garagem no platô e a rampa de veículos.
  it('F26 — terreno de 10 %: a casa recua até a rampa da garagem caber; a rampa (veicular) sai da rua à garagem', () => {
    const m = lote();
    const p = planejarCasa(m, comTerreno(m), { pavimentos: 1 });
    const t = p.resumo.terraplenagem!;
    const rampa = p.resultado.stairs.filter((e) => e.veicular);
    expect(rampa).toHaveLength(1);
    expect(rampa[0]).toMatchObject({ tipo: 'RAMPA', rotulo: 'Rampa da garagem', levelId: p.levelId });
    const med = medirEscada(p.resultado, rampa[0]);
    expect(med.desnivelMm).toBe(t.elevacaoDoTerreoMm - rampa[0].desdeCotaMm!);
    expect(med.inclinacaoPct).toBeLessThanOrEqual(20 + 1e-6);
    expect(avaliarRegrasDaEscada(p.resultado, rampa[0], REGRAS_SEMENTE).filter((r) => r.estado === 'VIOLADA')).toEqual([]);
    // A casa saiu do recuo de 3 m da zona: a rampa pede mais de 10 m da frente à fachada.
    expect(p.implantacao!.retanguloLocal.y0).toBeGreaterThan(10000);
    expect(p.decisoes.some((d) => /^Garagem: a rampa de veículos pede .* a casa recua/.test(d))).toBe(true);
    expect(conflitosDoModelo(p.resultado).filter((c) => (c as { pecaId?: string }).pecaId === rampa[0].id)).toEqual([]);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  }, 240_000);

  it('F26 — terreno de 25 % (mais íngreme que a rampa): a casa não recua à toa; nenhuma rampa, e a pendência diz', () => {
    const m = lote();
    const p = planejarCasa(m, comTerreno(m, 25), { pavimentos: 1 });
    expect(p.implantacao!.retanguloLocal.y0).toBe(3000);
    expect(p.resultado.stairs.filter((e) => e.veicular)).toEqual([]);
    expect(p.pendencias.some((x) => x.grupo === 'VERIFICACAO' && /^Garagem: a rampa de veículos sobe .* entre o muro e a fachada/.test(x.texto))).toBe(true);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  }, 240_000);
});

/**
 * F26 (decisões do usuário, 16/10/2026: "muro + portão + calçada"; 18/10/2026: "família nova no kernel"): o muro do lote,
 * os portões e as calçadas — e o jardim, que é a permeabilidade desenhada.
 */
describe('F26 — muro, portões e calçadas', () => {
  it('o muro na divisa, os dois portões, as calçadas e o jardim; a taxa de permeabilidade desenhada passa', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m), { pavimentos: 1 });
    expect(p.etapas.find((e) => e.id === 'MURO')?.situacao).toBe('LANCOU');
    const muros = p.resultado.muros ?? [];
    expect(muros.map((x) => [x.rotulo, x.tipo])).toEqual([
      ['Muro da frente', 'MURETA_COM_GRADE'],
      ['Muro de divisa', 'ALVENARIA'],
    ]);
    expect(muros[0].portoes.map((g) => g.tipo).sort()).toEqual(['GARAGEM', 'PEDESTRE']);
    const regioes = p.resultado.subRegioes ?? [];
    expect(regioes.some((r) => r.nome === 'Acesso da garagem')).toBe(true);
    expect(regioes.some((r) => r.nome === 'Calçada da entrada')).toBe(true);
    expect(regioes.filter((r) => r.nome === 'Jardim').every((r) => r.material === 'GRAMA')).toBe(true);
    expect(p.resumo.muro!.jardimM2).toBeGreaterThan(150);
    // Sem o jardim, a permeabilidade desenhada seria só a das calçadas (zero) e a regra da zona acusaria em falso.
    expect(p.pendencias.filter((x) => /Taxa de permeabilidade|permeabilidade cai/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  }, 240_000);

  it('desligado nas hipóteses: a etapa NAO_EXIGIDA, nenhum muro nem sub-região', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m), { pavimentos: 1, muro: { ...HIPOTESES_DO_MURO_DA_CASA_PADRAO, lancar: false } });
    expect(p.etapas.find((e) => e.id === 'MURO')?.situacao).toBe('NAO_EXIGIDA');
    expect(p.resultado.muros ?? []).toEqual([]);
    expect(p.resultado.subRegioes ?? []).toEqual([]);
  }, 240_000);
});

describe('item 9 — R1-B: cozinha e serviço juntos, com os mínimos (decisões do usuário, 19/10/2026)', () => {
  it('15 × 30, 3 dorm. R1-B: o serviço fica na frente com a cozinha (porta direta) e a casa alarga só o necessário para os mínimos', () => {
    const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const L = base.levels[0].id;
    const d = (a: Point, b: Point, papel: Papel): Command => ({ type: 'AddBoundary', levelId: L, a, b, kind: 'TERRENO', papel });
    const m = applyBatch(base, [d(point(0, 0), point(15000, 0), 'FRENTE'), d(point(15000, 0), point(15000, 30000), 'LATERAL_DIREITA'), d(point(15000, 30000), point(0, 30000), 'FUNDOS'), d(point(0, 30000), point(0, 0), 'LATERAL_ESQUERDA')]).model;
    const p = planejarCasa(m, entrada(m, { curto: { ...PROGRAMA_CURTO_PADRAO, dormitorios: 3, suites: 1, banheiros: 2, vagas: 2, padrao: 'R1-B' } }), { pavimentos: 1 });
    expect(p.pendencias.filter((x) => /Cozinha × Área de serviço/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect(p.pendencias.filter((x) => /^Legislação: .*largura mínima/.test(x.texto)).map((x) => x.texto)).toEqual([]);
    expect(p.pendencias.filter((x) => x.grupo === 'SEM_SOLUCAO').map((x) => x.texto)).toEqual([]);
  }, 600_000);
});
