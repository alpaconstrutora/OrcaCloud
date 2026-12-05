/**
 * O AMBIENTE MOSTRA SÓ A ÁREA ÚTIL, EM TODA SAÍDA (05/12/2026). Pedido: "para ambientes permanece apenas face
 * interna da parede". A tela já mostrava a útil; a prancha (`desenharPlanta`) e o DXF (`gerarDxf`) escreviam a de
 * EIXO (`Space.areaMm2`) — a mesma sala saía 12,00 m² impressa e 10,97 m² na tela.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { DesenhistaDeProva, desenharPlanta, enquadrar, PAPEIS } from '../utils/blueprintExport';
import { gerarDxf } from '../utils/blueprintDxf';

/** Sala 4 × 3 m pelo eixo, paredes de 150 mm; um 2º pavimento por cima com paredes de 300 mm nos mesmos eixos. */
function sala(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
  const [t, s] = m.levels.map((l) => l.id);
  const caixa = (levelId: string, e: number): Command[] =>
    [[0, 0, 4000, 0], [4000, 0, 4000, 3000], [4000, 3000, 0, 3000], [0, 3000, 0, 0]].map(([ax, ay, bx, by]) => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 2800 }));
  m = applyBatch(m, [...caixa(t, 150), ...caixa(s, 300)]).model;
  const doTerreo = m.spaces.find((x) => x.levelId === t)!;
  return applyCommand(m, { type: 'NameSpace', spaceId: doTerreo.id, name: 'Sala' }).model;
}

describe('área do ambiente nas saídas = área útil (face interna)', () => {
  it('prancha: 10,97 m² (3,85 × 2,85), não os 12,00 do eixo; o pavimento de cima não interfere', () => {
    const m = sala();
    const A3 = PAPEIS[1];
    const opcoes = { denominador: 100, papel: A3, titulo: 'T', revisao: 1, hash: 'h', aviso: '', cotas: false } as unknown as Parameters<typeof desenharPlanta>[2];
    const d = new DesenhistaDeProva();
    desenharPlanta(d, m, opcoes, enquadrar(m, 100, A3, false));
    const textos = d.chamadas.filter((c) => c.tipo === 'texto').map((c) => c.args[2] as string);
    expect(textos).toContain('10,97 m²');
    expect(textos).not.toContain('12,00 m²');
  });

  it('DXF: 10,97 m2 no texto do ambiente', () => {
    const dxf = gerarDxf(sala(), { titulo: 'T', revisao: 1, hash: 'h' });
    expect(dxf).toContain('10,97 m2');
    expect(dxf).not.toContain('12,00 m2');
  });
});
