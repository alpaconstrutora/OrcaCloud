/**
 * MOBILIÁRIO AUTOMÁTICO COM OS TIPOS NOVOS (12/12/2026 — `docs/planos/2026-12-12-agua-quente-e-mobiliario-tipos-novos.md`).
 *
 * "Mobiliário automático: ele ainda não propõe nenhum dos quatro tipos novos. Deve propor?" — "Sim". As peças novas
 * entram como OPCIONAIS — só quando cabem, sem tomar o lugar do kit mínimo, e desligáveis pela hipótese
 * `pecasOpcionais`: banheira (banheiro com espaço, soma ao box), bidê (ao lado do vaso, com folga), cuba de apoio (no
 * lavabo, sobre uma bancada, no lugar do lavatório quando cabe) e churrasqueira (varanda gourmet ou com área, contra
 * parede). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import {
  comandosDeMobiliario,
  comandosDeMobiliarioComPontos,
  HIPOTESES_MOBILIARIO_PADRAO,
  mobiliarDoAmbiente,
  resumirMobiliario,
  type MobiliarioDoAmbiente,
  type Retangulo,
} from '../utils/blueprintMobiliario';

/** Um cômodo isolado `w × d` (eixo), paredes de 150, porta na parede sul e janela opcional na norte (o molde de `blueprintMobiliario.test`). */
function comodo(nome: string, w: number, d: number, porta = true, janelaNorte = true): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const wall = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [wall(0, 0, w, 0), wall(w, 0, w, d), wall(w, d, 0, d), wall(0, d, 0, 0)]).model;
  const s = m.spaces[0];
  const sul = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
  const norte = m.walls.find((x) => x.a.y === d && x.b.y === d)!;
  const cmds: Command[] = [{ type: 'NameSpace', spaceId: s.id, name: nome }];
  if (porta) cmds.push({ type: 'AddOpening', wallId: sul.id, kind: 'door', offsetMm: 200, widthMm: 800, heightMm: 2100, sillMm: 0 });
  if (janelaNorte) cmds.push({ type: 'AddOpening', wallId: norte.id, kind: 'window', offsetMm: Math.round(w / 2) - 600, widthMm: 1200, heightMm: 1200, sillMm: 1000 });
  return applyBatch(m, cmds).model;
}

const sobrepoe = (a: Retangulo, b: Retangulo) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
const tipos = (r: MobiliarioDoAmbiente) => r.pecas.map((p) => p.peca.tipo);
const mobiliar = (m: BlueprintModel, hip = HIPOTESES_MOBILIARIO_PADRAO) => mobiliarDoAmbiente(m, m.spaces[0], hip);
const SEM_OPCIONAIS = { ...HIPOTESES_MOBILIARIO_PADRAO, pecasOpcionais: false };

/** Nenhuma peça sobre outra nem sobre a faixa de uso alheia; todas dentro do retângulo interno. */
function semConflito(r: MobiliarioDoAmbiente) {
  for (const p of r.pecas) {
    expect(p.ret.x0).toBeGreaterThanOrEqual(r.interno!.x0 - 1);
    expect(p.ret.x1).toBeLessThanOrEqual(r.interno!.x1 + 1);
    expect(p.ret.y0).toBeGreaterThanOrEqual(r.interno!.y0 - 1);
    expect(p.ret.y1).toBeLessThanOrEqual(r.interno!.y1 + 1);
    for (const q of r.pecas) if (q !== p) expect(sobrepoe(p.ret, q.comUso), `${p.peca.rotulo} × ${q.peca.rotulo}`).toBe(false);
  }
}

describe('mobiliário — a hipótese das peças opcionais', () => {
  it('ligada por padrão; ausente (gaveta gravada antes) vale ligada', () => {
    expect(HIPOTESES_MOBILIARIO_PADRAO.pecasOpcionais).toBe(true);
    const m = comodo('Banheiro', 3000, 3000, true, false);
    expect(tipos(mobiliar(m, { acessivel: false, giroDaPortaMm: 900 }))).toContain('BANHEIRA');
  });
});

describe('mobiliário — banheira', () => {
  it('banheiro com espaço (≥ 6 m², menor lado ≥ 2,00 m): soma a banheira ao box, ao vaso e ao lavatório, encostada, sem conflito', () => {
    const r = mobiliar(comodo('Banheiro da suíte', 3000, 3000, true, false));
    expect(tipos(r)).toEqual(expect.arrayContaining(['BOX', 'VASO', 'LAVATORIO', 'BANHEIRA']));
    expect(r.naoCouberam).toEqual([]);
    semConflito(r);
    const banheira = r.pecas.find((p) => p.peca.tipo === 'BANHEIRA')!;
    expect(banheira.lado).not.toBe('CENTRO');
    // Não fica na frente da porta (giro de 0,90 m na parede sul, x 200..1000).
    expect(sobrepoe(banheira.ret, { x0: 200, y0: 75, x1: 1000, y1: 975 })).toBe(false);
  });

  it('banheiro comum (1,60 × 2,60): sem banheira nem bidê, e nada declarado "não coube" — o kit de antes', () => {
    const r = mobiliar(comodo('Banho', 1600, 2600, true, false));
    expect(tipos(r).sort()).toEqual(['BOX', 'LAVATORIO', 'VASO']);
    expect(r.naoCouberam).toEqual([]);
  });

  it('área sem o lado mínimo (comprido e estreito): sem banheira', () => {
    const r = mobiliar(comodo('Banheiro', 4200, 1900, true, false));
    expect(tipos(r)).not.toContain('BANHEIRA');
  });

  it('desligada a hipótese, o banheiro grande fica com o kit de antes', () => {
    const r = mobiliar(comodo('Banheiro da suíte', 3000, 3000, true, false), SEM_OPCIONAIS);
    expect(tipos(r).sort()).toEqual(['BOX', 'LAVATORIO', 'VASO']);
  });
});

describe('mobiliário — bidê', () => {
  it('banheiro ≥ 5 m²: o bidê AO LADO do vaso, no mesmo lado, a 0,25 m dele', () => {
    const r = mobiliar(comodo('Banheiro', 2400, 2400, true, false));
    expect(tipos(r)).toEqual(expect.arrayContaining(['VASO', 'BIDE']));
    semConflito(r);
    const vaso = r.pecas.find((p) => p.peca.tipo === 'VASO')!;
    const bide = r.pecas.find((p) => p.peca.tipo === 'BIDE')!;
    expect(bide.lado).toBe(vaso.lado);
    const horizontal = vaso.lado === 'S' || vaso.lado === 'N';
    const [a0, a1] = horizontal ? [vaso.ret.x0, vaso.ret.x1] : [vaso.ret.y0, vaso.ret.y1];
    const [b0, b1] = horizontal ? [bide.ret.x0, bide.ret.x1] : [bide.ret.y0, bide.ret.y1];
    expect(Math.min(Math.abs(b0 - a1), Math.abs(a0 - b1))).toBe(250);
  });

  it('banheiro pequeno: sem bidê', () => {
    expect(tipos(mobiliar(comodo('Banho', 1600, 2600, true, false)))).not.toContain('BIDE');
    expect(tipos(mobiliar(comodo('Banho', 2000, 2400, true, false)))).not.toContain('BIDE');
  });

  it('a folga não sai do kit mínimo: o bidê que deixaria a circulação abaixo de 0,90 m (ou o lavatório de fora) não entra', () => {
    // 3,20 × 2,80 com janela: a banheira estragaria a circulação e fica de fora; o kit mínimo fica inteiro.
    const r = mobiliar(comodo('Banheiro da suíte', 3200, 2800));
    expect(tipos(r)).toEqual(expect.arrayContaining(['BOX', 'VASO', 'LAVATORIO']));
    expect(r.naoCouberam).toEqual([]);
    expect(r.circulacao.ok90).toBe(true);
  });
});

describe('mobiliário — cuba de apoio (lavabo)', () => {
  it('lavabo com espaço: bancada com cuba de apoio no lugar do lavatório; vira bancada seca + cuba de apoio no centro dela', () => {
    const m = comodo('Lavabo', 1600, 1800, true, false);
    const r = mobiliar(m);
    expect(tipos(r).sort()).toEqual(['BANCADA_CUBA_APOIO', 'VASO']);
    semConflito(r);
    const cmds = comandosDeMobiliario([r], m.levels[0].id, m) as Extract<Command, { type: 'AddComponente' }>[];
    const bancada = cmds.find((c) => c.tipoId === 'BANCADA_SECA')!;
    const cuba = cmds.find((c) => c.tipoId === 'CUBA_APOIO')!;
    expect(bancada).toMatchObject({ larguraMm: 800, profundidadeMm: 450, sugerido: true });
    expect(cuba.at).toEqual(bancada.at);
    expect(cuba.rotacaoGraus).toBe(bancada.rotacaoGraus);
    expect(cmds.map((c) => c.tipoId)).not.toContain('LAVATORIO');
    // Aceitar com os pontos: a cuba (lavatório) lança fria, quente e esgoto; nasce no tampo (0,90 m).
    const comPontos = comandosDeMobiliarioComPontos([r], m.levels[0].id, m);
    const depois = applyBatch(m, comPontos).model;
    expect(depois.componentes!.find((c) => c.tipoId === 'CUBA_APOIO')!.cotaMm).toBe(900);
    expect(depois.terminais!.filter((t) => t.tipoHidraulico === 'LAVATORIO').map((t) => t.disciplina).sort()).toEqual(['AGUA_FRIA', 'AGUA_QUENTE', 'ESGOTO']);
    // Idempotente: aceitar de novo não duplica.
    expect(comandosDeMobiliario([mobiliar(depois)], depois.levels[0].id, depois)).toEqual([]);
  });

  it('lavabo apertado: o lavatório de antes (a bancada não cabe); nada cabendo, o "não coube" fala do lavatório', () => {
    const r = mobiliar(comodo('Lavabo', 1400, 2000, true, false));
    expect(tipos(r)).not.toContain('BANCADA_CUBA_APOIO');
    expect(tipos(r)).toContain('LAVATORIO');
    expect(r.naoCouberam).toEqual([]);
    const semLugar = mobiliar(comodo('Lavabo', 1100, 1500, true, false));
    expect(semLugar.naoCouberam).toEqual(mobiliar(comodo('Lavabo', 1100, 1500, true, false), SEM_OPCIONAIS).naoCouberam);
    expect(semLugar.naoCouberam).toEqual(['Lavatório']);
  });

  it('banheiro fica com o lavatório; desligada a hipótese, o lavabo também', () => {
    expect(tipos(mobiliar(comodo('Banheiro', 2400, 2400, true, false)))).not.toContain('BANCADA_CUBA_APOIO');
    expect(tipos(mobiliar(comodo('Lavabo', 1600, 1800, true, false), SEM_OPCIONAIS)).sort()).toEqual(['LAVATORIO', 'VASO']);
  });
});

describe('mobiliário — churrasqueira', () => {
  it('varanda gourmet (pelo nome): churrasqueira encostada, fora da janela, sem conflito; entra no resumo como ambiente com kit', () => {
    const m = comodo('Varanda gourmet', 3200, 2600);
    const r = mobiliar(m);
    expect(tipos(r)).toEqual(['CHURRASQUEIRA']);
    semConflito(r);
    const ch = r.pecas[0];
    expect(['S', 'O', 'L']).toContain(ch.lado); // a janela está ao norte (peça alta não a cobre)
    expect(resumirMobiliario([r])).toMatchObject({ comKit: 1, pecas: 1, semUso: [] });
    const cmds = comandosDeMobiliario([r], m.levels[0].id, m) as Extract<Command, { type: 'AddComponente' }>[];
    expect(cmds).toEqual([expect.objectContaining({ tipoId: 'CHURRASQUEIRA', larguraMm: 900, profundidadeMm: 600, sugerido: true })]);
  });

  it('varanda com área (≥ 10 m², menor lado ≥ 2,00 m) também; varanda/sacada pequena não', () => {
    expect(tipos(mobiliar(comodo('Varanda', 4000, 3000)))).toEqual(['CHURRASQUEIRA']);
    expect(tipos(mobiliar(comodo('Varanda', 3000, 2000)))).toEqual([]);
    expect(tipos(mobiliar(comodo('Sacada', 2500, 1500)))).toEqual([]);
  });

  it('espaço gourmet (cozinha pelo nome): a churrasqueira soma ao kit da cozinha quando sobra lugar', () => {
    const r = mobiliar(comodo('Espaço gourmet', 4500, 3500, true, false));
    expect(tipos(r)).toEqual(expect.arrayContaining(['BANCADA', 'GELADEIRA', 'FOGAO', 'CHURRASQUEIRA']));
    expect(r.naoCouberam).toEqual([]);
    semConflito(r);
    // Cozinha comum: sem churrasqueira.
    expect(tipos(mobiliar(comodo('Cozinha', 4500, 3500, true, false)))).not.toContain('CHURRASQUEIRA');
  });

  it('contra PAREDE: na varanda fechada por guarda-corpo, a churrasqueira não encosta nele', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const wall = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    // Paredes ao norte, a oeste e a leste; o lado sul (comprido, o primeiro tentado) é guarda-corpo.
    m = applyBatch(m, [wall(0, 0, 0, 2600), wall(0, 2600, 6000, 2600), wall(6000, 2600, 6000, 0), { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(6000, 0)] }]).model;
    expect(m.spaces).toHaveLength(1);
    m = applyBatch(m, [{ type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Varanda gourmet' }]).model;
    const r = mobiliar(m);
    expect(tipos(r)).toEqual(['CHURRASQUEIRA']);
    expect(r.pecas[0].lado).not.toBe('S');
  });

  it('desligada a hipótese, a varanda não tem peça', () => {
    expect(tipos(mobiliar(comodo('Varanda gourmet', 3200, 2600), SEM_OPCIONAIS))).toEqual([]);
  });
});

describe('mobiliário — aceitar com os pontos (as louças novas lançam a água quente pelo padrão)', () => {
  it('banheiro grande: banheira e bidê nascem como componentes sugeridos e lançam fria, quente e esgoto', () => {
    const m = comodo('Banheiro da suíte', 3600, 3000, true, false);
    const r = mobiliar(m);
    expect(tipos(r)).toEqual(expect.arrayContaining(['BANHEIRA', 'BIDE']));
    const depois = applyBatch(m, comandosDeMobiliarioComPontos([r], m.levels[0].id, m)).model;
    for (const t of ['BANHEIRA', 'BIDE'] as const) {
      expect(depois.componentes!.find((c) => c.tipoId === t)?.sugerido, t).toBe(true);
      expect(depois.terminais!.filter((x) => x.tipoHidraulico === t).map((x) => x.disciplina).sort(), t).toEqual(['AGUA_FRIA', 'AGUA_QUENTE', 'ESGOTO']);
    }
  });
});
