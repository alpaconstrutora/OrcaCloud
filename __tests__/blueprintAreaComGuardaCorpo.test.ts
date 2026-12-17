/**
 * ÁREA COM GUARDA-CORPO = COMO PAREDE (08/12/2026). Pedido: *"corrija a área para também se alinhar às paredes. Regra
 * geral: guarda corpo e área do guarda corpo sempre alinhado à parede"*. Antes toda conta de área só via PAREDES
 * (`espessuraDoTrecho`): o lado da varanda fechado por guarda-corpo ficava no EIXO dele — a área útil passava da face
 * interna, e a total e a privativa não chegavam à face de fora. Agora o guarda-corpo é parede para a área, com a
 * espessura dele (sem ela, a nominal do desenho — 50 mm).
 *
 * Cena (a do print de 08/12): fachada de 200 em x = 0 no quarto (y 0–3000) e o guarda-corpo de 200 na mesma linha na
 * varanda (y 3000–6000); parede de 150 entre os dois (o T) e à direita (x = 2000); 200 embaixo e em cima.
 */
import { describe, expect, it } from 'vitest';
import {
  ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM,
  applyBatch,
  applyCommand,
  areaConstruidaMm2,
  areaUtilDoAmbiente,
  computeQuantities,
  emptyModel,
  paredesDaArea,
  point,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';
import { medirUnidade } from '../utils/blueprintUnidades';

function cena(espessuraDoGuardaCorpo: number | null = 200): { m: BlueprintModel; varanda: string; quarto: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 2800 });
  m = applyBatch(m, [
    w(0, 0, 0, 3000, 200),
    w(0, 0, 2000, 0, 200),
    w(2000, 0, 2000, 6000, 150),
    w(0, 3000, 2000, 3000, 150),
    w(0, 6000, 2000, 6000, 200),
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 3000), point(0, 6000)], ...(espessuraDoGuardaCorpo ? { espessuraMm: espessuraDoGuardaCorpo } : {}) },
  ]).model;
  const [quarto, varanda] = [...m.spaces].sort((p, q) => Math.min(...p.ring.map((r) => r.y)) - Math.min(...q.ring.map((r) => r.y)));
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: quarto.id, name: 'Quarto' },
    { type: 'NameSpace', spaceId: varanda.id, name: 'Varanda' },
  ]).model;
  const id = (nome: string) => m.spaces.find((s) => s.name === nome)!.id;
  return { m, varanda: id('Varanda'), quarto: id('Quarto') };
}

describe('área com guarda-corpo como parede', () => {
  it('paredesDaArea: as paredes e cada trecho de guarda-corpo, com a espessura dele (sem ela, a nominal)', () => {
    const { m } = cena();
    const doGuardaCorpo = paredesDaArea(m).filter((p) => !m.walls.some((w) => w.id === p.id));
    expect(doGuardaCorpo).toEqual([expect.objectContaining({ a: point(0, 3000), b: point(0, 6000), thicknessMm: 200, levelId: m.levels[0].id })]);
    expect(paredesDaArea(cena(null).m).find((p) => p.a.y === 3000 && p.b.y === 6000)!.thicknessMm).toBe(ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM);
  });

  it('área útil da varanda: até a face de DENTRO do guarda-corpo (1825 × 2825), não até o eixo dele (1925 × 2825)', () => {
    const { m, varanda } = cena();
    const s = m.spaces.find((x) => x.id === varanda)!;
    // Em m² com 2 casas: o canto de espessuras diferentes (100 × 75) é aproximado em `areaRecuada` (média do recuo).
    const m2 = (mm2: number) => Math.round(mm2 / 1e4) / 100;
    expect(m2(areaUtilDoAmbiente(s, paredesDaArea(m)))).toBe(m2(1825 * 2825));
    // quant-1.34.0: a varanda tem VAZIO (o corpo do guarda-corpo entra nele), e a área útil é a dele — não depende mais
    // da lista de paredes passada. Antes, só com `m.walls`, o lado do guarda-corpo ficava no eixo (1925 × 2825 = 5,44).
    expect(m2(areaUtilDoAmbiente(s, m.walls))).toBe(m2(1825 * 2825));
    // Sem vazio (modelo montado à mão), o caminho de sempre: a lista decide.
    expect(m2(areaUtilDoAmbiente({ ...s, vazio: undefined }, m.walls))).toBe(m2(1925 * 2825));
  });

  it('área total (construída) do pavimento: até a face de FORA do guarda-corpo — 2175 × 6200 ≈ 13,49 m² (antes 13,18)', () => {
    const { m } = cena();
    expect(Math.round(areaConstruidaMm2(m, m.levels[0]) / 1e4) / 100).toBe(13.49);
  });

  it('privativa: o guarda-corpo da fachada entra inteiro, como a parede (+ 3000 × 100)', () => {
    const { m } = cena();
    const x = applyBatch(m, [{ type: 'AddUnidade', numero: '101', labelIds: m.labels.map((l) => l.id) }]).model;
    const medida = medirUnidade(x, x.unidades[0]);
    expect(medida.areaDasParedesExternasMm2).toBe(1_150_000 + 300_000);
    expect(medida.areaPrivativaMm2).toBe(12_000_000 + 1_450_000);
  });

  it('quantitativo: o piso da varanda é a área útil nova (5,16 m², não 5,44)', () => {
    const { m, varanda } = cena();
    const q = computeQuantities(m);
    expect(q.ambientes.find((a) => a.spaceId === varanda)!.areaPisoM2).toBeCloseTo((1825 * 2825) / 1e6, 2);
  });
});
