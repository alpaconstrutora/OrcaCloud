/**
 * F3 do plano `2026-10-11-planta-recursos-video-synaps.md` — SEPARADOR DE AMBIENTE.
 *
 * A linha sem material (`Boundary` DIVISA) que reparte um espaço aberto: vira dois
 * ambientes no arranjo, NÃO ganha rodapé (não há parede onde pregá-lo — quant-1.27.0)
 * e sai no DXF em camada própria, tracejada.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  computeQuantities,
  comprimentoSemParedeMm,
  emptyModel,
  ladoSemParede,
  point,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';
import { sugerirRodapes } from '../utils/blueprintRodape';
import { gerarDxf } from '../utils/blueprintDxf';
import { DesenhistaDeProva, PAPEIS, desenharPlanta, enquadrar } from '../utils/blueprintExport';

const H = 2800;

/** Salão 6000 × 3000 mm. `divisao`: o que reparte em x = 2000 (entrada 2 m × sala 4 m). */
function salao(divisao: 'separador' | 'parede' | 'nada' | 'separador-sobre-parede'): BlueprintModel {
  const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: H }).model;
  const levelId = base.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({
    type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: H,
  });
  const cmds: Command[] = [w(0, 0, 6000, 0), w(6000, 0, 6000, 3000), w(6000, 3000, 0, 3000), w(0, 3000, 0, 0)];
  if (divisao === 'parede' || divisao === 'separador-sobre-parede') cmds.push(w(2000, 0, 2000, 3000));
  if (divisao === 'separador' || divisao === 'separador-sobre-parede') {
    cmds.push({ type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' });
  }
  return applyBatch(base, cmds).model;
}

const rodapeTotalM = (m: BlueprintModel) =>
  computeQuantities(m).ambientes.reduce((soma, a) => soma + a.comprimentoRodapeM, 0);

describe('separador de ambiente (F3)', () => {
  it('reparte o salão em dois ambientes que somam a área toda', () => {
    const m = salao('separador');
    expect(m.spaces).toHaveLength(2);
    const total = m.spaces.reduce((s, x) => s + x.areaMm2, 0);
    expect(total).toBeCloseTo(6000 * 3000, -3);
    expect(salao('nada').spaces).toHaveLength(1);
  });

  it('o lado comum dos dois ambientes é "sem parede"; os lados de parede não', () => {
    const m = salao('separador');
    const levelId = m.levels[0].id;
    expect(ladoSemParede(point(2000, 0), point(2000, 3000), levelId, m.walls, m.boundaries)).toBe(true);
    expect(ladoSemParede(point(0, 0), point(2000, 0), levelId, m.walls, m.boundaries)).toBe(false);
    // quant-1.34.0: o lado sem parede é o do VAZIO, de face a face: 3000 − 2 × 75 = 2850 (antes, o do eixo: 3000).
    for (const s of m.spaces) expect(comprimentoSemParedeMm(s, m.walls, m.boundaries)).toBeCloseTo(2850, 0);
  });

  it('rodapé derivado (quant-1.27.0): o separador NÃO ganha rodapé — dos dois lados', () => {
    // quant-1.32.0: rodapé pela FACE INTERNA (parede 150 → cada canto convexo tira 2 × 0,075).
    // Com PAREDE no meio, o rodapé corre dos dois lados dela: 10 m + 14 m de eixo, menos 4 cantos em cada sala
    // (4 × 0,15) → 24 − 1,2 = 22,8 m.
    expect(rodapeTotalM(salao('parede'))).toBeCloseTo(22.8, 3);
    // Com SEPARADOR, os lados do meio somem dos dois ambientes e no canto parede × separador a parede não encurta:
    // sobra a face interna do salão menos o separador, 2 × (5,85 + 2,85) = 17,4 m — como se a linha não existisse.
    expect(rodapeTotalM(salao('separador'))).toBeCloseTo(17.4, 3);
    expect(rodapeTotalM(salao('nada'))).toBeCloseTo(17.4, 3);
  });

  it('separador desenhado SOBRE uma parede não desconta — lá há parede', () => {
    expect(rodapeTotalM(salao('separador-sobre-parede'))).toBeCloseTo(22.8, 3); // = 'parede' (quant-1.32.0, face interna)
  });

  it('o gerador de trechos de rodapé não põe trecho sobre o separador', () => {
    const m = salao('separador');
    const { sugestoes } = sugerirRodapes(m, m.levels[0].id);
    expect(sugestoes.length).toBeGreaterThan(0);
    const sobreOSeparador = sugestoes.filter((s) => {
      const c = s.comando as Extract<Command, { type: 'AddRodape' }>;
      return c.pontos.every((p) => Math.abs(p.x - 2000) < 1);
    });
    expect(sobreOSeparador).toHaveLength(0);
    const metros = sugestoes.reduce((soma, s) => soma + s.comprimentoMm, 0) / 1000;
    expect(metros).toBeCloseTo(17.4, 3); // quant-1.32.0: o trecho corre na face interna — o mesmo 17,4 do derivado
  });

  it('PDF: o separador sai TRACEJADO — traços curtos ao longo da linha, não um traço contínuo', () => {
    const linhasDeLimite = (m: BlueprintModel) => {
      const d = new DesenhistaDeProva();
      const op = { denominador: 100, papel: PAPEIS[0], titulo: 't', revisao: 1, hash: 'h', data: new Date('2026-10-11T12:00:00Z') } as Parameters<typeof desenharPlanta>[2];
      desenharPlanta(d, m, op, enquadrar(m, 100, PAPEIS[0], true));
      // O cinza dos limites sem material (`blueprintExport.ts`, seção "Limites sem material").
      return d.chamadas
        .filter((c) => c.tipo === 'linha' && (c.args[4] as { cor?: string }).cor === '#888888')
        .map((c) => c.args as [number, number, number, number]);
    };
    const tracos = linhasDeLimite(salao('separador'));
    // 3000 mm a 1:100 = 30 mm de papel; passo de 3 mm (2 cheio + 1 vazio) → 10 traços.
    expect(tracos.length).toBeGreaterThanOrEqual(9);
    for (const [x1, y1, x2, y2] of tracos) {
      expect(Math.abs(x1 - x2)).toBeLessThan(1e-6); // vertical, sobre o separador
      expect(Math.hypot(x2 - x1, y2 - y1)).toBeLessThanOrEqual(2 + 1e-6);
    }
    expect(linhasDeLimite(salao('nada'))).toHaveLength(0);
  });

  it('DXF: o separador sai na camada PLANTA-SEPARADORES (tracejada); a parede não', () => {
    const dxf = gerarDxf(salao('separador'), { titulo: 't', revisao: 1, hash: 'h' });
    const blocos = dxf.split('\n0\n');
    const linhasNoSeparador = blocos.filter((b) => b.startsWith('LINE') && /\n8\nPLANTA-SEPARADORES\n/.test(b));
    expect(linhasNoSeparador).toHaveLength(1);
    expect(linhasNoSeparador[0]).toMatch(/\n10\n2000(\.0+)?\n/);
    expect(dxf).toMatch(/\nLAYER\n2\nPLANTA-SEPARADORES\n70\n0\n62\n3\n6\nTRACEJADO\n/);
  });
});
