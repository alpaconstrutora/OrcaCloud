/** "Aplicar a várias paredes" (18/12/2026): quais paredes entram, por lugar e por tipo. */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, pointInPolygon, snapshotHash, type BlueprintModel, type CamadaParede, type Command, type Wall } from '../utils/blueprintKernel';
import { comandosParaAplicarModeloDeParede, ladoExterno } from '../utils/blueprintModelosDeComposicao';
import { lerParedes, separarPeloModelo } from '../utils/blueprintParedesDoModelo';
import { pecasDoLugar } from '../utils/blueprintAplicarEmVarias';

/**
 * Sala da 101 (0..4000) com varanda na frente (y −1500..0, fechada por separador), sala da 102 (4000..8000) e corredor
 * comum atrás das duas (y 4000..5500). Um muro solto longe.
 */
function predio(): { m: BlueprintModel; t: string; w: Record<string, string>; u: string[] } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Pav 1', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const nomes: [string, number, number, number, number][] = [
    ['frente101', 0, 0, 4000, 0],
    ['frente102', 4000, 0, 8000, 0],
    ['esq', 0, 0, 0, 4000],
    ['dir', 8000, 0, 8000, 4000],
    ['divisa', 4000, 0, 4000, 4000],
    ['fundo101', 0, 4000, 4000, 4000],
    ['fundo102', 4000, 4000, 8000, 4000],
    ['quarto', 2000, 0, 2000, 4000],
    ['varEsq', 0, -1500, 0, 0],
    ['varDir', 4000, -1500, 4000, 0],
    ['corrEsq', 0, 4000, 0, 5500],
    ['corrDir', 8000, 4000, 8000, 5500],
    ['corrFundo', 0, 5500, 8000, 5500],
    ['solta', 20000, 0, 24000, 0],
  ];
  const w: Record<string, string> = {};
  for (const [nome, ax, ay, bx, by] of nomes) {
    const r = applyCommand(m, { type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: nome === 'quarto' ? 150 : 200, heightMm: 2800 });
    m = r.model;
    w[nome] = r.diff.created[0];
  }
  m = applyCommand(m, { type: 'AddBoundary', levelId: t, a: point(100, -1500), b: point(3900, -1500), kind: 'DIVISA' }).model;
  const nomear = (x: number, y: number, name: string) => {
    const s = m.spaces.find((e) => e.levelId === t && pointInPolygon(e.ring, { x, y }))!;
    m = applyCommand(m, { type: 'NameSpace', spaceId: s.id, name }).model;
    return m.labels.find((l) => l.name === name)!.id;
  };
  const a = [nomear(1000, 2000, 'Sala 1'), nomear(3000, 2000, 'Quarto 1'), nomear(2000, -700, 'Varanda')];
  const b = [nomear(6000, 2000, 'Sala 2')];
  nomear(4000, 4700, 'Corredor');
  m = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: a }).model;
  m = applyCommand(m, { type: 'AddUnidade', numero: '102', labelIds: b }).model;
  return { m, t, w, u: m.unidades!.map((x) => x.id) };
}

const CAMADAS: CamadaParede[] = [
  { espessuraMm: 30, itemCode: '', descricao: 'Reboco externo', funcao: 'REVESTIMENTO' },
  { espessuraMm: 140, itemCode: '', descricao: 'Bloco', funcao: 'VEDACAO' },
  { espessuraMm: 20, itemCode: '', descricao: 'Reboco interno', funcao: 'REVESTIMENTO' },
];
const ids = (l: readonly { wall: Wall }[]) => l.map((x) => x.wall.id).sort();

describe('lerParedes', () => {
  it('o tipo sai do que há dos dois lados; a varanda aberta conta como lado de fora', () => {
    const { m, w } = predio();
    const tipo = Object.fromEntries(lerParedes(m).map((l) => [l.wall.id, l.tipo]));
    const de = (n: string) => tipo[w[n]];
    expect(de('frente102')).toBe('EXTERNA');
    expect(de('frente101'), 'sala × varanda').toBe('EXTERNA');
    expect(de('varEsq')).toBe('EXTERNA');
    expect(de('esq')).toBe('EXTERNA');
    expect(de('divisa')).toBe('ENTRE_UNIDADES');
    expect(de('fundo101')).toBe('UNIDADE_COMUM');
    expect(de('quarto')).toBe('INTERNA');
    expect(de('corrFundo')).toBe('EXTERNA');
    expect(de('solta')).toBe('SOLTA');
  });

  it('por unidade: as dela e as divididas com a vizinha, e nenhuma outra', () => {
    const { m, w, u } = predio();
    const da = ids(pecasDoLugar(lerParedes(m), { tipo: 'UNIDADE', unidadeId: u[1] }));
    expect(da).toEqual([w.frente102, w.dir, w.divisa, w.fundo102].sort());
  });

  it('por pavimento: sem as da outra torre; a cópia do pavimento tipo não entra, porque segue a origem', () => {
    const { m, t, w } = predio();
    const copia = applyCommand(m, { type: 'AddLevel', name: 'Pav 2', elevationMm: 3000, defaultHeightMm: 2800, tipoDeId: t } as Command).model;
    const lidas = lerParedes(copia);
    expect(lidas.every((l) => l.wall.levelId === t)).toBe(true);
    expect(pecasDoLugar(lidas, { tipo: 'PROJETO' })).toHaveLength(14);
    expect(ids(pecasDoLugar(lidas, { tipo: 'PAVIMENTO', levelId: t }, new Set([w.solta])))).not.toContain(w.solta);
  });

  it('parede curva não entra', () => {
    const { m, t } = predio();
    const curva = applyCommand(m, { type: 'AddCurvedWall', levelId: t, a: point(30000, 0), b: point(34000, 0), passandoPor: point(32000, 1500), thicknessMm: 150, heightMm: 2800, alinhamento: 'EIXO' } as Command).model;
    expect(curva.walls.length).toBeGreaterThan(m.walls.length);
    expect(lerParedes(curva)).toHaveLength(14);
  });
});

describe('separarPeloModelo', () => {
  it('prontas, com outra composição e livres', () => {
    const { m, w } = predio();
    let n = applyBatch(m, comandosParaAplicarModeloDeParede(m, [w.esq, w.dir], 'Externa 19', CAMADAS)).model;
    n = applyBatch(n, comandosParaAplicarModeloDeParede(n, [w.divisa], 'Outro', [CAMADAS[1]])).model;
    const r = separarPeloModelo(lerParedes(n).filter((x) => [w.esq, w.dir, w.divisa, w.quarto].includes(x.id)), 'Externa 19', CAMADAS);
    expect(r.prontas.map((x) => x.id)).toEqual([w.esq, w.dir]);
    expect(r.comOutra.map((x) => x.id)).toEqual([w.divisa]);
    expect(r.livres.map((x) => x.id)).toEqual([w.quarto]);
  });

  it('aplicado a todas: um lote, a face externa do modelo do lado da varanda', () => {
    const { m, w } = predio();
    expect(ladoExterno(m, m.walls.find((x) => x.id === w.frente101)!)).toBe('DIREITA');
    const alvo = pecasDoLugar(lerParedes(m), { tipo: 'PROJETO' }).map((l) => l.wall.id);
    const n = applyBatch(m, comandosParaAplicarModeloDeParede(m, alvo, 'Externa 19', CAMADAS)).model;
    expect(n.walls.every((x) => x.modelo === 'Externa 19' && x.thicknessMm === 190)).toBe(true);
    expect(n.spaces).toHaveLength(m.spaces.length);
    // O comando do lote dá o mesmo desenho que uma parede por vez.
    const umaAUma = alvo.reduce((x, id) => applyBatch(x, comandosParaAplicarModeloDeParede(m, [id], 'Externa 19', CAMADAS)).model, m);
    expect(snapshotHash(n)).toBe(snapshotHash(umaAUma));
    // a → b para a direita no desenho (x cresce): a esquerda é a sala, a direita a varanda — a externa é a última.
    expect(n.walls.find((x) => x.id === w.frente101)!.camadas!.map((c) => c.descricao)).toEqual(['Reboco interno', 'Bloco', 'Reboco externo']);
  });
});
