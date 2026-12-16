/**
 * Casa automática F3 (14/10/2026): o orquestrador `planejarCasa` — implantação → arquitetura
 * (E6.2, várias sementes) → conferência — num lote só, e a trava `conferirPlanoDaCasa`.
 * Plano: `docs/planos/2026-10-14-casa-automatica.md`.
 *
 * Desde 16/12/2026 este arquivo tem só a casa térrea, F3 a F9 (implantação, arquitetura, estrutura, telhado, peças, redes, elétrica e climatização); o sobrado em `blueprintCasaAutomaticaSobrado.test.ts`, os lotes e
 * casos em `blueprintCasaAutomaticaLotes.test.ts` e o lote/entrada comuns em `casaAutomaticaComum.ts`.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, conflitosDoModelo, point, pointInPolygon, snapshotHash, type BlueprintModel, type Point } from '../utils/blueprintKernel';
import { ROTULO_DO_ALIMENTADOR } from '../utils/blueprintAlimentador';
import { conferirPlanoDaCasa, HIPOTESES_DA_ESTRUTURA_DA_CASA_PADRAO, motivoParaNaoGerar, planejarCasa, type EntradaDaCasa } from '../utils/blueprintCasaAutomatica';
import { PROGRAMA_CURTO_PADRAO } from '../utils/blueprintPrograma';
import { HIPOTESES_DO_TELHADO_PADRAO } from '../utils/blueprintTelhadoAutomatico';
import { HIPOTESES_DAS_ANCORAS_PADRAO } from '../utils/blueprintAncorasDaCasa';
import { HIPOTESES_HIDRO_PADRAO } from '../utils/blueprintMemorialHidro';
import { planejarCalhas } from '../utils/blueprintCalhas';
import { HIPOTESES_PLUVIAIS_PADRAO } from '../utils/blueprintPluvial';
import { modelosDoCatalogo } from '../utils/blueprintSelecaoClimatizacao';
import { SEMENTES_DE_TIPOS } from '../utils/blueprintCatalogoDeTipos';
import { HIPOTESES_CLIMATIZACAO_PADRAO } from '../utils/blueprintClimatizacao';
import { HIPOTESES_CIRCUITOS_PADRAO, planejarCircuitos, pontosElegiveis } from '../utils/blueprintCircuitosAutomaticos';
import { registroDe } from '../utils/blueprintRegistroDeLancamento';
import { diferencasDoEletroduto } from '../utils/blueprintEscolhasDoEletroduto';
import { HIPOTESES_ELETRODUTO_PADRAO, planejarEletrodutos } from '../utils/blueprintEletrodutos';
import { HIPOTESES_PADRAO as HIPOTESES_ELETRICAS_PADRAO } from '../utils/blueprintEletricaDimensionamento';
import { circuitosDoPavimento, comandosDeRefazerCircuitos, diferencasDosCircuitos, escolhasDosCircuitos } from '../utils/blueprintEscolhasDosCircuitos';
import { lote, entrada, semMarcaAlemDoFuro, nomeados } from './casaAutomaticaComum';

// Cada teste aqui gera a CASA INTEIRA (arquitetura → estrutura → telhado → louças → água, esgoto e pluvial):
// ~0,5–0,8 s nesta máquina, e a CI, disputando CPU com a suíte toda, chegou a passar dos 5 s do padrão
// (15/10/2026, run 38725612771). O limite é do arquivo, não um teste lento escondido.
// 18/10/2026: com as redes, a climatização e o forro, uma dúzia de casas leva 15–30 s na CI, e um runner lento (run
// 39102863222: transform, import e setup 1,8× mais lentos que no run anterior, em código não tocado) passou o F9 de
// 30 s — antes, 15,6 s. Os mais pesados seguem com prazo próprio (240 s).
vi.setConfig({ testTimeout: 120_000 });

describe('planejarCasa — lote 12 × 30, frente ao sul', () => {
  const m = lote();
  const plano = planejarCasa(m, entrada(m));
  const L = m.levels[0].id;

  it('as etapas na ordem: implantação, arquitetura, estrutura (pilares → vigas → lajes → fundações → eixos), conferência', () => {
    expect(plano.etapas.map((e) => [e.id, e.situacao])).toEqual([
      ['IMPLANTACAO', 'CALCULOU'],
      ['ARQUITETURA', 'LANCOU'],
      ['MURO', 'LANCOU'],
      ['PILARES', 'LANCOU'],
      ['VIGAS', 'LANCOU'],
      ['LAJES', 'LANCOU'],
      ['FUNDACOES', 'LANCOU'],
      ['EIXOS', 'LANCOU'],
      ['TELHADO', 'LANCOU'],
      ['ANCORAS', 'LANCOU'],
      ['MOBILIARIO', 'LANCOU'],
      ['LOUCAS', 'LANCOU'],
      ['PONTOS_HIDRAULICOS', 'LANCOU'],
      ['AGUA', 'LANCOU'],
      ['ESGOTO', 'LANCOU'],
      ['PLUVIAL', 'NAO_RODOU'], // sem a intensidade de chuva nas premissas do estudo (a casa de 190 m² passa de 100 m²)
      ['PONTOS_ELETRICOS', 'LANCOU'],
      ['QUADRO', 'LANCOU'],
      ['CIRCUITOS', 'LANCOU'],
      ['CLIMATIZACAO', 'NAO_RODOU'], // sem o catálogo de evaporadoras na entrada
      ['DR_DPS', 'LANCOU'],
      ['ELETRODUTOS', 'LANCOU'],
      ['FORRO', 'LANCOU'],
      ['CONFERENCIA', 'CALCULOU'],
    ]);
    expect(plano.comandos.slice(0, 3).map((c) => c.type)).toEqual(['AddWalls', 'AddOpenings', 'PlaceSpaceLabels']);
    expect(plano.semente).not.toBeNull();
    expect(plano.escolha).toMatch(/semente \d+ de 8/);
  });

  it('a trava: reaplicado no original dá os mesmos ids e o mesmo modelo; o lote e as divisas ficam', () => {
    expect(conferirPlanoDaCasa(m, plano)).toEqual({ ok: true });
    const r = applyBatch(m, plano.comandos);
    expect(r.diff.created).toEqual(plano.criados);
    expect(snapshotHash(r.model)).toBe(snapshotHash(plano.resultado));
    expect(plano.resultado.boundaries).toEqual(m.boundaries);
  });

  it('a casa fica dentro do envelope dos recuos e dentro da TO', () => {
    const ws = plano.resultado.walls.filter((w) => w.levelId === L);
    const xs = ws.flatMap((w) => [w.a.x, w.b.x]);
    const ys = ws.flatMap((w) => [w.a.y, w.b.y]);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(1500);
    expect(Math.max(...xs)).toBeLessThanOrEqual(10500);
    expect(Math.min(...ys)).toBe(3000);
    expect(Math.max(...ys)).toBeLessThanOrEqual(27000);
    expect(plano.resumo.areaConstruidaM2!).toBeLessThanOrEqual(360 * 0.6);
    expect(plano.implantacao?.limitante).toBe('PROGRAMA');
  });

  it('todos os ambientes do programa nomeados no desenho; nenhuma regra de lote violada', () => {
    expect(plano.resumo.ambientesAtendidos).toBe(plano.resumo.ambientesPedidos);
    expect(nomeados(plano.resultado, L)).toBeGreaterThanOrEqual(plano.resumo.ambientesPedidos);
    expect(plano.pendencias.filter((p) => /Legislação: (Taxa de ocupação|Coeficiente)/.test(p.texto))).toEqual([]);
  });

  it('determinístico: a mesma entrada dá o mesmo lote', () => {
    expect(JSON.stringify(planejarCasa(m, entrada(m)).comandos)).toBe(JSON.stringify(plano.comandos));
  });

  it('depois de lançada, não gera de novo no mesmo pavimento — e diz por quê', () => {
    expect(motivoParaNaoGerar(plano.resultado, L)).toMatch(/já tem paredes/);
    const segundo = planejarCasa(plano.resultado, entrada(plano.resultado));
    expect(segundo.comandos).toEqual([]);
    expect(segundo.etapas.find((e) => e.id === 'ARQUITETURA')?.situacao).toBe('NAO_RODOU');
  });

  it('o desenho mudou depois da prévia: a trava recusa', () => {
    const outro = applyCommand(m, { type: 'AddWall', levelId: L, a: point(0, 31000), b: point(5000, 31000), thicknessMm: 150, heightMm: 2800 }).model;
    const r = conferirPlanoDaCasa(outro, plano);
    expect(r.ok).toBe(false);
  });
});

describe('planejarCasa — o que falta vira motivo, nunca exceção', () => {
  it('sem FRENTE: a implantação não roda e o plano sai vazio com o motivo', () => {
    const m = lote();
    const semFrente = { ...m, boundaries: m.boundaries.map((b) => ({ ...b, papel: b.papel === 'FRENTE' ? null : b.papel })) };
    const p = planejarCasa(semFrente, entrada(semFrente));
    expect(p.comandos).toEqual([]);
    expect(p.etapas[0]).toMatchObject({ id: 'IMPLANTACAO', situacao: 'NAO_RODOU' });
    expect(p.etapas[0].nota).toMatch(/FRENTE/);
    // F26: + a etapa MURO.
    expect(p.etapas.map((e) => e.situacao)).toEqual(Array(24).fill('NAO_RODOU'));
  });

  it('pavimento inexistente', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m, { levelId: 'nao-existe' }));
    expect(p.comandos).toEqual([]);
    expect(p.etapas[0].nota).toMatch(/Abra um pavimento/);
  });

  it('o formulário corrigido aparece como pendência de premissa', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m, { curto: { ...PROGRAMA_CURTO_PADRAO, banheiros: 1 } }));
    expect(p.pendencias.some((x) => x.grupo === 'PREMISSA' && /Banheiros: 1 → 2/.test(x.texto))).toBe(true);
  });
});

describe('planejarCasa — o quadro da frente', () => {
  const referencia = (() => {
    const m = lote();
    return planejarCasa(m, entrada(m));
  })();

  it('frente ao NORTE: a mesma casa girada 180° (exata), encostada no recuo de cima', () => {
    const m = lote(0, true);
    const p = planejarCasa(m, entrada(m));
    const L = m.levels[0].id;
    expect(p.etapas[1].situacao).toBe('LANCOU');
    const ys = p.resultado.walls.filter((w) => w.levelId === L).flatMap((w) => [w.a.y, w.b.y]);
    expect(Math.max(...ys)).toBe(27000);
    expect(p.resumo.ambientesAtendidos).toBe(referencia.resumo.ambientesAtendidos);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  });

  it('lote GIRADO 30°: as junções em T sobrevivem ao arredondamento e nenhuma abertura se perde', () => {
    const m = lote(30);
    const p = planejarCasa(m, entrada(m));
    const L = m.levels[0].id;
    expect(p.implantacao?.alinhadaAoDesenho).toBe(false);
    expect(p.etapas[1].situacao).toBe('LANCOU');
    // o norte do desenho cai noutro lado da casa: a semente escolhida pode mudar — os ambientes, não
    expect(nomeados(p.resultado, L)).toBe(nomeados(referencia.resultado, referencia.levelId));
    expect(p.resumo.ambientesAtendidos).toBe(referencia.resumo.ambientesAtendidos);
    const pedidas = p.comandos.flatMap((c) => (c.type === 'AddOpenings' ? c.openings : [])).length;
    expect(p.resultado.openings.length).toBe(pedidas);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  });

  it('lote GIRADO 30° com o norte girado junto: a MESMA planta da casa reta (a transformação é fiel)', () => {
    const m = lote(30);
    // norte = (sen θ, cos θ); o lote girou 30° no sentido anti-horário → o norte também: θ = −30°
    const p = planejarCasa(m, entrada(m, { rotacaoNorteDeg: -30 }), { sementes: [1] });
    const reto = (() => {
      const r = lote();
      return planejarCasa(r, entrada(r), { sementes: [1] });
    })();
    expect(p.semente).toBe(reto.semente);
    expect(p.resultado.walls.length).toBe(reto.resultado.walls.length);
    expect(p.resultado.openings.length).toBe(reto.resultado.openings.length);
    expect(p.resultado.openings.map((o) => [o.kind, o.widthMm]).sort()).toEqual(reto.resultado.openings.map((o) => [o.kind, o.widthMm]).sort());
    const L = m.levels[0].id;
    const nomes = (x: BlueprintModel, l: string) => x.spaces.filter((s) => s.levelId === l && s.name).map((s) => s.name).sort();
    expect(nomes(p.resultado, L)).toEqual(nomes(reto.resultado, reto.levelId));
    // a área de cada ambiente bate até o arredondamento ao mm (e as pontas de 3 mm)
    const areas = (x: BlueprintModel, l: string) => Object.fromEntries(x.spaces.filter((s) => s.levelId === l && s.name).map((s) => [s.name, s.areaMm2 / 1e6]));
    const ag = areas(p.resultado, L);
    for (const [nome, a] of Object.entries(areas(reto.resultado, reto.levelId))) expect(Math.abs(ag[nome] - a)).toBeLessThan(0.05);
  });

  // Sem as pontas de ALEM_MM, a sonda de 14/10 fundiu os 12 ambientes em 4 (17°), 1 (30°) e 8 (45°).
  it.each([17, 45])('lote GIRADO %i°: nenhum ambiente se funde', (graus) => {
    const m = lote(graus);
    const p = planejarCasa(m, entrada(m), { sementes: [1] });
    expect(p.etapas[1].situacao).toBe('LANCOU');
    expect(nomeados(p.resultado, m.levels[0].id)).toBe(nomeados(referencia.resultado, referencia.levelId));
    expect(p.resumo.ambientesAtendidos).toBe(p.resumo.ambientesPedidos);
  });
});

describe('planejarCasa — F4: a estrutura no mesmo lote', () => {
  const dseg = (a: Point, b: Point, q: Point) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy));
  };
  const pecas = (m: BlueprintModel, kind: string) => m.structures.filter((s) => s.kind === kind);

  it.each([0, 30])('lote a %i°: todo pilar sobre parede; um bloco e uma estaca por pilar; laje por ambiente; baldrame', (graus) => {
    const m = lote(graus);
    const L = m.levels[0].id;
    const p = planejarCasa(m, entrada(m));
    const ws = p.resultado.walls.filter((w) => w.levelId === L);
    const pilares = pecas(p.resultado, 'PILAR');
    expect(pilares.length).toBeGreaterThanOrEqual(4);
    for (const x of pilares) expect(ws.some((w) => dseg(w.a, w.b, x.pontos[0]) <= w.thicknessMm / 2 + 10)).toBe(true);
    expect(pecas(p.resultado, 'BLOCO_COROAMENTO').length).toBe(pilares.length);
    expect(pecas(p.resultado, 'ESTACA').length).toBe(pilares.length); // 1 estaca por bloco (padrão)
    expect(pecas(p.resultado, 'LAJE').length).toBe(p.resultado.spaces.filter((s) => s.levelId === L).length);
    expect(pecas(p.resultado, 'VIGA').length).toBeGreaterThan(0);
    expect(pecas(p.resultado, 'VIGA_FUNDACAO').length).toBeGreaterThan(0);
    expect(p.resumo.estrutura.pilares).toBe(pilares.length);
    // pulado (pilar quase duplicado) é VERIFICACAO; falta de solução da estrutura, nenhuma
    expect(p.pendencias.filter((x) => x.grupo === 'SEM_SOLUCAO' && /^(Pilares|Vigas|Lajes|Fundações)/.test(x.texto))).toEqual([]);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  });

  it('os eixos vêm DEPOIS dos pilares: nenhum pilar em cruzamento de eixo solto (antes: 52 pilares, 2 dentro de ambiente)', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m));
    expect(p.resumo.estrutura.eixos).toBeGreaterThan(0);
    expect(p.resumo.estrutura.pilares).toBeLessThanOrEqual(40);
  });

  it('lote girado: os eixos não rodam e dizem por quê (paredes oblíquas ao desenho)', () => {
    const m = lote(30);
    const e = planejarCasa(m, entrada(m)).etapas.find((x) => x.id === 'EIXOS')!;
    expect(e.situacao).toBe('NADA_A_FAZER');
    expect(e.nota).toMatch(/oblíqua/);
  });

  it('estrutura desligada nas hipóteses: as cinco etapas NAO_EXIGIDA e o lote é só a arquitetura', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m), { estrutura: { ...HIPOTESES_DA_ESTRUTURA_DA_CASA_PADRAO, lancar: false } });
    expect(p.etapas.filter((e) => ['PILARES', 'VIGAS', 'LAJES', 'FUNDACOES', 'EIXOS'].includes(e.id)).map((e) => e.situacao)).toEqual(Array(5).fill('NAO_EXIGIDA'));
    // F26: o muro, os portões e as calçadas entram logo depois da arquitetura — fora da conta.
    expect(p.comandos.filter((c) => c.type !== 'AddMuro' && c.type !== 'AddSubRegiao').slice(0, 4).map((c) => c.type)).toEqual(['AddWalls', 'AddOpenings', 'PlaceSpaceLabels', 'AddRoofByExtrusion']);
    expect(p.comandos.some((c) => c.type === 'AddStructural')).toBe(false);
  });
});

describe('planejarCasa — F5: o telhado', () => {
  it.each([0, 30])('lote a %i°: duas águas cobrindo a casa com beiral; a pluvial acha o beiral e lança calhas', (graus) => {
    const m = lote(graus);
    const L = m.levels[0].id;
    const p = planejarCasa(m, entrada(m));
    const aguas = (p.resultado.roofs ?? []).filter((a) => a.levelId === L);
    expect(aguas).toHaveLength(2);
    expect(p.resumo.telhado?.aguas).toBe(2);
    // toda ponta de parede da casa fica DENTRO da projeção da cobertura
    const naCobertura = (q: Point) =>
      aguas.some((a) => {
        let d = false;
        const r = a.pontos;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i].y > q.y) !== (r[j].y > q.y) && q.x < ((r[j].x - r[i].x) * (q.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) d = !d;
        return d;
      });
    for (const w of p.resultado.walls.filter((x) => x.levelId === L)) for (const q of [w.a, w.b]) expect(naCobertura(q)).toBe(true);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
    // O critério da F5: a pluvial enxerga o beiral (sem o "desenhe o telhado") e põe calha.
    const calhas = planejarCalhas(p.resultado, { ...HIPOTESES_PLUVIAIS_PADRAO, intensidadeMmH: 150 });
    expect(calhas.motivo).toBeNull();
    expect(calhas.calhas.length).toBeGreaterThan(0);
  });

  it('telhado desligado: a etapa NAO_EXIGIDA e nenhuma água', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m), { telhado: { ...HIPOTESES_DO_TELHADO_PADRAO, lancar: false } });
    expect(p.etapas.find((e) => e.id === 'TELHADO')?.situacao).toBe('NAO_EXIGIDA');
    expect(p.resultado.roofs ?? []).toHaveLength(0);
    expect(p.resumo.telhado).toBeNull();
  });
});

describe('planejarCasa — F6: as peças-âncora', () => {
  it.each([0, 30])("lote a %i°: caixa d'água sobre um banheiro, caixa de gordura fora da casa, as 2 vagas na garagem", (graus) => {
    const m = lote(graus);
    const L = m.levels[0].id;
    const p = planejarCasa(m, entrada(m));
    expect(p.etapas.find((e) => e.id === 'ANCORAS')?.situacao).toBe('LANCOU');
    const ts = p.resultado.terminais.filter((t) => t.levelId === L);
    const caixa = ts.find((t) => t.tipoHidraulico === 'RESERVATORIO')!;
    expect(caixa.volumeL).toBeGreaterThan(0);
    expect(p.resultado.spaces.some((s) => /banh/i.test(s.name ?? '') && pointInPolygon(s.ring, caixa.at))).toBe(true);
    const cg = ts.find((t) => t.tipoHidraulico === 'CAIXA_GORDURA')!;
    expect(p.resultado.spaces.filter((s) => s.levelId === L).some((s) => pointInPolygon(s.ring, cg.at))).toBe(false);
    // as vagas pedidas (2) dentro da garagem
    const garagem = p.resultado.spaces.find((s) => /garagem/i.test(s.name ?? ''))!;
    const vagas = p.resultado.vagas.filter((v) => v.levelId === L);
    expect(vagas).toHaveLength(2);
    for (const v of vagas) expect(pointInPolygon(garagem.ring, v.at)).toBe(true);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  });

  it('âncoras desligadas: a etapa NAO_EXIGIDA e nenhuma peça hidráulica nem vaga', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m), { ancoras: { ...HIPOTESES_DAS_ANCORAS_PADRAO, lancar: false } });
    expect(p.etapas.find((e) => e.id === 'ANCORAS')?.situacao).toBe('NAO_EXIGIDA');
    expect(p.resultado.terminais.filter((x) => ['RESERVATORIO', 'AQUECEDOR', 'CAIXA_GORDURA'].includes(x.tipoHidraulico ?? ''))).toHaveLength(0);
    expect(p.resultado.vagas).toHaveLength(0);
  });

  it('as premissas hidro do estudo entram: mais per capita, caixa maior', () => {
    const m = lote();
    const padrao = planejarCasa(m, entrada(m)).resumo.ancoras!.caixaDaguaL!;
    const mais = planejarCasa(m, entrada(m, { hidro: { ...HIPOTESES_HIDRO_PADRAO, reservatorio: { ...HIPOTESES_HIDRO_PADRAO.reservatorio, diasDeReserva: 2 } } })).resumo.ancoras!.caixaDaguaL!;
    expect(mais).toBeGreaterThan(padrao);
  });
});

describe('planejarCasa — F6b: cozinha com janela na casa estreita', () => {
  // Antes (F6): no lote de 12 m, com a garagem em fila tomando a lateral, a cozinha ia para o miolo — sem janela,
  // e sem parede externa para o aquecedor. Frente em colunas (o recozimento escolhe) e o peso da falta de luz
  // natural acima da preferência de a sala dar para a rua.
  it.each([0, 30])('lote a %i°: a cozinha tem parede externa e o aquecedor foi lançado', (graus) => {
    const m = lote(graus);
    const p = planejarCasa(m, entrada(m));
    expect(p.pendencias.filter((x) => /Cozinha exige/.test(x.texto))).toEqual([]);
    expect(p.resumo.ancoras?.aquecedor).toBe(true);
    expect(p.resumo.regrasVioladas).toBe(0);
  });
});

describe('planejarCasa — F7: mobiliário, louças e pontos', () => {
  const porAmbiente = (p: ReturnType<typeof planejarCasa>, L: string, re: RegExp) =>
    p.resultado.spaces
      .filter((s) => s.levelId === L && re.test(s.name ?? ''))
      .map((s) => ({ nome: s.name, chaves: p.resultado.terminais.filter((t) => t.levelId === L && t.tipoHidraulico && pointInPolygon(s.ring, t.at)).map((t) => `${t.tipoHidraulico}:${t.disciplina}`) }));

  it.each([0, 30])('lote a %i°: cada ambiente molhado com o kit completo e sem duplicata; tudo sugerido', (graus) => {
    const m = lote(graus);
    const L = m.levels[0].id;
    const p = planejarCasa(m, entrada(m));
    expect(p.resumo.mobiliario.pecas).toBeGreaterThan(10);
    for (const b of porAmbiente(p, L, /^banheiro/i)) {
      for (const k of ['VASO_SANITARIO:AGUA_FRIA', 'VASO_SANITARIO:ESGOTO', 'LAVATORIO:AGUA_FRIA', 'LAVATORIO:AGUA_QUENTE', 'LAVATORIO:ESGOTO', 'CHUVEIRO:AGUA_FRIA', 'CHUVEIRO:AGUA_QUENTE', 'CAIXA_SIFONADA:ESGOTO']) expect(b.chaves).toContain(k);
      expect(new Set(b.chaves).size).toBe(b.chaves.length); // nenhum (tipo, disciplina) duas vezes
    }
    const [coz] = porAmbiente(p, L, /^cozinha/i);
    for (const k of ['PIA_COZINHA:AGUA_FRIA', 'PIA_COZINHA:AGUA_QUENTE', 'PIA_COZINHA:ESGOTO']) expect(coz.chaves).toContain(k);
    const [serv] = porAmbiente(p, L, /servi/i);
    for (const k of ['TANQUE:AGUA_FRIA', 'TANQUE:ESGOTO', 'MAQUINA_LAVAR:AGUA_FRIA', 'MAQUINA_LAVAR:ESGOTO']) expect(serv.chaves).toContain(k);
    expect(p.resultado.terminais.filter((t) => t.tipoHidraulico).every((t) => t.sugerida)).toBe(true);
    expect(p.resultado.componentes.every((c) => c.sugerido)).toBe(true);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  });

  it('R1-B (chuveiro elétrico): nenhum ponto de água quente — não há rede para ligá-los', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m, { curto: { ...PROGRAMA_CURTO_PADRAO, padrao: 'R1-B' } }));
    expect(p.resultado.terminais.filter((t) => t.disciplina === 'AGUA_QUENTE')).toEqual([]);
    expect(p.resultado.terminais.some((t) => t.tipoHidraulico === 'CHUVEIRO' && t.disciplina === 'AGUA_FRIA')).toBe(true);
  });
});


describe('planejarCasa — F8: água, esgoto e pluvial encadeados', () => {
  const comChuva = (destino: 'REDE_PUBLICA' | 'TRATAMENTO' = 'REDE_PUBLICA') => ({
    ...HIPOTESES_HIDRO_PADRAO,
    esgoto: { ...HIPOTESES_HIDRO_PADRAO.esgoto, destino },
    pluvial: { ...HIPOTESES_HIDRO_PADRAO.pluvial, intensidadeMmH: 150 },
  });
  const situacao = (p: ReturnType<typeof planejarCasa>, id: string) => p.etapas.find((e) => e.id === id)?.situacao;
  const tipos = (p: ReturnType<typeof planejarCasa>) => new Set(p.resultado.terminais.map((t) => t.tipoHidraulico));

  it.each([0, 30])('lote a %i°, com a intensidade de chuva: as três redes lançadas, ligadas, compatíveis com a estrutura e com a trava aprovando', (graus) => {
    const m = lote(graus);
    const p = planejarCasa(m, entrada(m, { hidro: comChuva() }));
    expect([situacao(p, 'AGUA'), situacao(p, 'ESGOTO'), situacao(p, 'PLUVIAL')]).toEqual(['LANCOU', 'LANCOU', 'LANCOU']);
    const h = p.resumo.hidraulica;
    expect(h.agua.tubos).toBeGreaterThan(0);
    expect(h.esgoto.tubos).toBeGreaterThan(0);
    expect(h.pluvial.tubos).toBeGreaterThan(0);
    expect(h.esgoto.destino).toBe('REDE_PUBLICA');
    // A rede sai LIGADA e COMPATÍVEL (F8b): a verificação de rede do app sem marca — nem ponta aberta, nem trecho sem
    // destino, nem tubo atravessando pilar, nem desconector sem ventilação. F14b ("manter 2,80 m, furar vigas"): a
    // travessia de viga no forro é o único aviso aceito — FURO A APROVAR (CRUZA_VIGA), a lista da F14c.
    semMarcaAlemDoFuro(h.verificacao);
    // (F9: as redes que passam por porta ou janela são OUTRA pendência — `resumo.aberturas` —, compatibilização à parte.)
    // F14b: a travessia de viga é furo a aprovar (pendência CONFERIR que a F14c transforma na lista do calculista).
    expect(p.pendencias.filter((x) => /^Rede de /.test(x.texto) && !/porta ou janela|furo a aprovar/.test(x.texto))).toEqual([]);
    expect(tipos(p).has('HIDROMETRO')).toBe(true);
    expect(tipos(p).has('LIGACAO_ESGOTO')).toBe(true);
    // Tudo proposta do sistema — inclusive o ponto que a água encostou na parede.
    expect(p.resultado.terminais.filter((t) => t.tipoHidraulico).every((t) => t.sugerida)).toBe(true);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  });

  it('sem rede pública: tanque séptico, filtro e sumidouro no lugar da ligação', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m, { hidro: comChuva('TRATAMENTO') }));
    expect(situacao(p, 'ESGOTO')).toBe('LANCOU');
    expect(p.resumo.hidraulica.esgoto.destino).toBe('TRATAMENTO');
    for (const t of ['TANQUE_SEPTICO', 'FILTRO_ANAEROBIO', 'SUMIDOURO']) expect(tipos(p).has(t as never)).toBe(true);
    expect(tipos(p).has('LIGACAO_ESGOTO')).toBe(false);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  }, 120_000);

  it('sem a intensidade de chuva: a pluvial não roda e vira premissa — água e esgoto seguem', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m));
    expect(situacao(p, 'PLUVIAL')).toBe('NAO_RODOU');
    expect(p.pendencias.some((x) => x.grupo === 'PREMISSA' && /^Águas pluviais/.test(x.texto))).toBe(true);
    expect([situacao(p, 'AGUA'), situacao(p, 'ESGOTO')]).toEqual(['LANCOU', 'LANCOU']);
  });

  it('desligada nas hipóteses: nenhuma rede, etapas NAO_EXIGIDA', () => {
    const m = lote();
    const p = planejarCasa(m, entrada(m, { hidro: comChuva() }), { hidraulica: { lancar: false } });
    expect([situacao(p, 'AGUA'), situacao(p, 'ESGOTO'), situacao(p, 'PLUVIAL')]).toEqual(['NAO_EXIGIDA', 'NAO_EXIGIDA', 'NAO_EXIGIDA']);
    expect((p.resultado.trechos ?? []).filter((t) => ['AGUA_FRIA', 'AGUA_QUENTE', 'ESGOTO', 'PLUVIAL'].includes(t.disciplina))).toEqual([]);
  });
});

describe('planejarCasa — F8c: o alimentador enterrado fora do baldrame', () => {
  it.each([0, 30])('lote a %i°: o alimentador não entra em baldrame nem toca pilar — F17: sobe pela fachada, ao lado do baldrame', (graus) => {
    const m = lote(graus);
    const p = planejarCasa(m, entrada(m, { hidro: { ...HIPOTESES_HIDRO_PADRAO, pluvial: { ...HIPOTESES_HIDRO_PADRAO.pluvial, intensidadeMmH: 150 } } }));
    const r = p.resultado;
    const alimentador = (r.trechos ?? []).filter((t) => t.rotulo === ROTULO_DO_ALIMENTADOR);
    expect(alimentador.length).toBeGreaterThan(0);
    const peca = new Map(r.structures.map((x) => [x.id, x]));
    const encontros = conflitosDoModelo({ ...r, trechos: alimentador }).filter((c) => c.classe === 'ESTRUTURA' && c.comprimentoDentroMm > 0);
    expect(encontros.filter((c) => peca.get(c.outroId)!.kind === 'PILAR')).toEqual([]);
    // F17 ("sobe pela fachada"): enterrado só até a parede da frente — o pé fica ao lado do baldrame dela e entra na
    // parede acima dele (F8c). Antes ele corria por baixo da casa e ATRAVESSAVA o baldrame (e cruzava o esgoto).
    expect(encontros.filter((c) => peca.get(c.outroId)!.kind === 'VIGA_FUNDACAO')).toEqual([]);
    const enterrado = alimentador.filter((t) => t.cotaAMm < 0 && t.cotaBMm < 0 && (t.a.x !== t.b.x || t.a.y !== t.b.y));
    expect(enterrado.length).toBeGreaterThan(0);
    const contorno = r.spaces.filter((s) => s.levelId === r.levels[0].id).map((s) => s.ring);
    for (const t of enterrado) expect(contorno.some((g) => pointInPolygon(g, t.a) || pointInPolygon(g, t.b)), JSON.stringify(t)).toBe(false);
    semMarcaAlemDoFuro(p.resumo.hidraulica.verificacao);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  });
});

describe('planejarCasa — F9: elétrica e climatização', () => {
  // O catálogo semente (8 hi-wall, 9k–60k BTU/h) e o clima declarado — as premissas que o estudo traria.
  const modelos = modelosDoCatalogo(SEMENTES_DE_TIPOS.map((s, i) => ({ id: `t${i}`, nome: s.nome, familia: s.propriedades.familia, active: true, propriedades: s.propriedades })));
  const comAr = (m: BlueprintModel, mudanca: Partial<EntradaDaCasa> = {}) =>
    entrada(m, {
      hidro: { ...HIPOTESES_HIDRO_PADRAO, pluvial: { ...HIPOTESES_HIDRO_PADRAO.pluvial, intensidadeMmH: 150 } },
      modelosDeClimatizacao: modelos,
      climatizacao: { ...HIPOTESES_CLIMATIZACAO_PADRAO, clima: { cidade: null, tbsExternaC: 34, tbuExternaC: 25, altitudeM: 0 } },
      ...mudanca,
    });
  const ELETRICAS = ['PONTOS_ELETRICOS', 'QUADRO', 'CIRCUITOS', 'CLIMATIZACAO', 'DR_DPS', 'ELETRODUTOS'];
  const situacoes = (p: ReturnType<typeof planejarCasa>) => ELETRICAS.map((id) => p.etapas.find((e) => e.id === id)?.situacao);

  it.each([0, 30])('lote a %i°: tudo lançado, a NBR 5410 sem falta, todo ponto de carga com circuito, um split por ambiente climatizável; na estrutura, só a viga atravessada (furo a aprovar)', (graus) => {
    const m = lote(graus);
    const L = m.levels[0].id;
    const p = planejarCasa(m, comAr(m));
    const r = p.resultado;
    expect(situacoes(p)).toEqual(Array(6).fill('LANCOU'));
    const e = p.resumo.eletrica;
    expect(e.conferencia.faltas).toBe(0);
    expect(e.quadro).toBe('QDC');
    expect(e.dps).toBe(true);
    expect(e.drs).toBeGreaterThan(0);
    expect(e.entrada).not.toBeNull();
    // A entrada de serviço e o medidor, ligados ao quadro, na frente do lote.
    const qdc = (r.quadros ?? [])[0];
    expect((r.terminais ?? []).filter((t) => t.quadroId === qdc.id).map((t) => t.tipoEletrico).sort()).toEqual(['ENTRADA_SERVICO', 'MEDIDOR']);
    // Nenhum ponto que o planejador de circuitos liga ficou solto (os splits inclusive).
    expect(pontosElegiveis(r, L)).toEqual([]);
    // Sala, suíte e os 2 dormitórios.
    expect(p.resumo.climatizacao.equipamentos).toBe(4);
    semMarcaAlemDoFuro(p.resumo.climatizacao.verificacao);
    // Eletroduto, linha e dreno do ar: nenhum pilar; a viga só ATRAVESSADA (F14b: a travessia no forro e a subida do
    // quadro — furo a aprovar), nunca correndo por dentro dela. A laje é a passagem prevista.
    const peca = new Map(r.structures.map((x) => [x.id, x]));
    const novas = (r.trechos ?? []).filter((t) => ['ELETRICA', 'FRIGORIGENA', 'DRENO_AC'].includes(t.disciplina));
    const naEstrutura = conflitosDoModelo({ ...r, trechos: novas }).filter((c) => c.classe === 'ESTRUTURA' && c.comprimentoDentroMm > 0);
    expect(naEstrutura.filter((c) => peca.get(c.outroId)!.kind === 'PILAR')).toEqual([]);
    for (const c of naEstrutura.filter((x) => peca.get(x.outroId)!.kind === 'VIGA')) {
      const v = peca.get(c.outroId)!;
      // Atravessar é passar de lado a lado (a largura) ou subir por ela (a altura) — no quadro, os dois, em "L".
      expect(c.comprimentoDentroMm).toBeLessThanOrEqual((v.larguraMm + v.alturaMm) * 1.2);
    }
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });
  });

  it('sem o catálogo de evaporadoras: a climatização não roda e diz o porquê; a elétrica lança', () => {
    const m = lote();
    const p = planejarCasa(m, comAr(m, { modelosDeClimatizacao: [] }));
    expect(situacoes(p)).toEqual(['LANCOU', 'LANCOU', 'LANCOU', 'NAO_RODOU', 'LANCOU', 'LANCOU']);
    expect(p.pendencias.some((x) => x.grupo === 'PREMISSA' && /Climatização: sem catálogo de evaporadoras/.test(x.texto))).toBe(true);
    expect(p.resumo.eletrica.conferencia.faltas).toBe(0);
  });

  it('R1-B: o chuveiro elétrico é ligação direta de 5.500 W no ponto do chuveiro, com circuito próprio e DR', () => {
    const m = lote();
    const p = planejarCasa(m, comAr(m, { curto: { ...PROGRAMA_CURTO_PADRAO, padrao: 'R1-B' } }));
    const r = p.resultado;
    const chuveiros = (r.terminais ?? []).filter((t) => t.tipoHidraulico === 'CHUVEIRO' && t.disciplina === 'AGUA_FRIA');
    const diretas = (r.terminais ?? []).filter((t) => t.tipoEletrico === 'LIGACAO_DIRETA');
    expect(diretas.length).toBe(chuveiros.length);
    expect(diretas.length).toBeGreaterThan(0);
    for (const d of diretas) {
      expect(d.potenciaW).toBe(5500);
      // F18: AO LADO da saída d'água (o afastamento lateral dos pontos, 15 cm) — no mesmo ponto, a água e o eletroduto
      // desciam juntos na parede e se cruzavam.
      expect(chuveiros.some((c) => Math.hypot(c.at.x - d.at.x, c.at.y - d.at.y) <= 150 + 1), JSON.stringify(d.at)).toBe(true);
      expect(d.circuitoId).toBeTruthy();
      // Circuito só dele.
      expect((r.terminais ?? []).filter((t) => t.circuitoId === d.circuitoId)).toHaveLength(1);
      expect((r.quadros ?? [])[0].drs?.some((dr) => (dr.circuitoIds ?? []).includes(d.circuitoId!))).toBe(true);
    }
    expect(p.resumo.eletrica.conferencia.faltas).toBe(0);
  });

  // F2 do plano 2026-10-24-relancar-quando-escolha-muda.md (24/10/2026): a casa usa a preferência do usuário de caixas
  // de passagem (padrão "pela luz do teto", sem caixas) — antes forçava a hipótese do planejador, com caixas — e o lote
  // registra com que escolhas os eletrodutos foram lançados (o painel avisa quando as de lá diferem).
  it('⚠️ F2: com a preferência padrão a casa não insere caixa de passagem e registra o lançamento; com "CAIXAS", registra CAIXAS', () => {
    const m = lote();
    const p = planejarCasa(m, comAr(m));
    const r = p.resultado;
    expect(p.etapas.find((e) => e.id === 'ELETRODUTOS')?.situacao).toBe('LANCOU');
    expect((r.terminais ?? []).filter((t) => t.tipoEletrico === 'CAIXA_PASSAGEM')).toEqual([]);
    const qdc = (r.quadros ?? [])[0];
    // F3 (24/10/2026): a água e o pluvial também registram — um registro por motor; F4: o esgoto também; F5: os circuitos
    // (um por pavimento — a térrea tem um).
    expect(p.comandos.flatMap((c) => (c.type === 'RegistrarLancamento' ? [c.motor] : [])).sort()).toEqual(['AGUA', 'CIRCUITOS', 'ELETRODUTOS', 'ESGOTO', 'PLUVIAL']);
    expect(registroDe(r, 'ELETRODUTOS', qdc.id)?.escolhas).toMatchObject({ caixasDePassagem: 'PELA_LUZ', encaminhamento: 'PELA_LUZ_DO_AMBIENTE' });
    // Correção 2: com o painel dos eletrodutos no PADRÃO (o do editor: sem caixas), a casa recém-gerada não acende o aviso.
    // Painel fora do padrão (outra bitola, rota pela parede…) acende — diferença real.
    expect(diferencasDoEletroduto(r, qdc.id, { ...HIPOTESES_ELETRODUTO_PADRAO, caixas: null }, HIPOTESES_ELETRICAS_PADRAO)).toEqual([]);
    expect(diferencasDoEletroduto(r, qdc.id, { ...HIPOTESES_ELETRODUTO_PADRAO, caixas: null, bitolaMm: 32 }, HIPOTESES_ELETRICAS_PADRAO).map((d) => d.item)).toEqual(['bitolaMm']);
    expect(conferirPlanoDaCasa(m, p)).toEqual({ ok: true });

    const comCaixas = planejarCasa(m, comAr(m, { caixasDePassagem: 'CAIXAS' }));
    expect(registroDe(comCaixas.resultado, 'ELETRODUTOS', (comCaixas.resultado.quadros ?? [])[0].id)?.escolhas.caixasDePassagem).toBe('CAIXAS');
  });

  // F5 do plano 2026-10-24-relancar-quando-escolha-muda.md (24/10/2026): a casa registra os circuitos automáticos que
  // criou (os do pavimento e os do ar), e o registro sobrevive à REEXECUÇÃO do lote pelo editor (outros uids) — o painel
  // dos circuitos reconhece os circuitos da casa como do motor, e o "Relançar" refaz só eles.
  it('⚠️ F5: os circuitos da casa são do motor (inclusive reexecutado o lote); sem aviso com o padrão; refazer não deixa eletroduto órfão', () => {
    const m = lote();
    const p = planejarCasa(m, comAr(m));
    const L = p.resultado.levels.find((l) => (p.resultado.terminais ?? []).some((t) => t.levelId === l.id && t.circuitoId))!.id;
    // Reexecutar o lote (como o editor faz no "Lançar"): os uids mudam, a identificação não.
    const r = applyBatch(m, p.comandos).model;
    const cls = circuitosDoPavimento(r, L);
    expect(cls.doMotor).toHaveLength((r.circuitos ?? []).length);
    expect(cls.outros).toEqual([]);
    expect(diferencasDosCircuitos(r, L, escolhasDosCircuitos(HIPOTESES_CIRCUITOS_PADRAO, HIPOTESES_ELETRICAS_PADRAO))).toEqual([]);
    const porFuncao = { ...HIPOTESES_CIRCUITOS_PADRAO, criterio: 'funcao' as const };
    expect(diferencasDosCircuitos(r, L, escolhasDosCircuitos(porFuncao, HIPOTESES_ELETRICAS_PADRAO)).map((d) => d.item)).toEqual(['criterio']);
    // Refazer "um por função": nenhum ponto de carga solto, nenhum eletroduto órfão, e o plano dos eletrodutos mostra o que ligar.
    const q = (r.quadros ?? [])[0];
    const depois = applyBatch(r, comandosDeRefazerCircuitos(r, L, q.id, porFuncao, HIPOTESES_ELETRICAS_PADRAO).comandos).model;
    expect(planejarCircuitos(depois, L, q.id, porFuncao, HIPOTESES_ELETRICAS_PADRAO).circuitos).toEqual([]);
    expect((depois.trechos ?? []).filter((t) => t.disciplina === 'ELETRICA' && !(t.circuitoIds ?? []).length)).toEqual([]);
    expect(planejarEletrodutos(depois, (depois.quadros ?? [])[0], HIPOTESES_ELETRODUTO_PADRAO, HIPOTESES_ELETRICAS_PADRAO).aLigar).toBeGreaterThan(0);
    expect(diferencasDosCircuitos(depois, L, escolhasDosCircuitos(porFuncao, HIPOTESES_ELETRICAS_PADRAO))).toEqual([]);
  });

  it('elétrica desligada: as seis etapas NAO_EXIGIDA e nenhum ponto elétrico', () => {
    const m = lote();
    const p = planejarCasa(m, comAr(m), { eletrica: { lancar: false, areaPorLuminariaM2: null, chuveiroEletricoVA: 5500, medidor: true } });
    expect(situacoes(p)).toEqual(Array(6).fill('NAO_EXIGIDA'));
    expect((p.resultado.terminais ?? []).filter((t) => t.disciplina === 'ELETRICA')).toEqual([]);
  });
});
