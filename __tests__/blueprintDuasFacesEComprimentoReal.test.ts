/**
 * Tarefa 3 do plano `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md` (17/12/2026): orçamento e IFC leem as
 * medidas do corpo da parede.
 *
 * - DUAS FACES = face esquerda + face direita, cada uma líquida. Não é 2 × "uma face": "uma face" é a área de
 *   ALVENARIA (leva o miolo das junções, coerente com o volume, é por ela que se compra bloco); o miolo não tem face
 *   para rebocar nem pintar.
 * - IFC: `Qto_WallBaseQuantities.Length` = comprimento REAL (corpo), não o eixo.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, computeQuantities, emptyModel, KERNEL_VERSION, POLITICA_PADRAO, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { medir } from '../utils/blueprintBudget';
import { gerarIfc } from '../utils/blueprintIfc';

const H = 2800;

function planta(paredes: [number, number, number, number, number][]): BlueprintModel {
  const base = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: H }]).model;
  const levelId = base.levels[0].id;
  const cmds: Command[] = paredes.map(([ax, ay, bx, by, t]) => ({ type: 'AddWall', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: t, heightMm: H }));
  return applyBatch(base, cmds).model;
}
const q = (m: BlueprintModel) => computeQuantities(m, POLITICA_PADRAO, KERNEL_VERSION);

describe('duas faces e comprimento real (quant-1.33.0)', () => {
  it('versão nova', () => {
    expect(POLITICA_PADRAO.version).toBe('quant-1.33.0');
  });

  it('T de eixo compartilhado: duas faces = esquerda + direita (sem o miolo), no orçamento e no total', () => {
    // Hospedeira 200 em dois trechos (0→3000→6000) e o ramo 150 em x = 3000.
    const m = planta([[0, 0, 3000, 0, 200], [3000, 0, 6000, 0, 200], [3000, 0, 3000, 2000, 150]]);
    const quant = q(m);
    const host = quant.paredes[0];
    const duasFaces = host.areaFaceEsquerdaLiquidaM2 + host.areaFaceDireitaLiquidaM2;
    // O miolo (200 × 150 repartido entre os dois trechos) entra em "uma face", não nas faces.
    expect(duasFaces).toBeLessThan(2 * host.areaFaceLiquidaM2 - 1e-6);
    const linha = medir(quant, 'AREA_PAREDE_DUAS_FACES', []).find((v) => v.ref === host.uid)!;
    expect(linha.valor).toBeCloseTo(duasFaces, 9);
    expect(linha.variaveis).toMatchObject({ faceEsquerdaM: host.faceEsquerdaM, faceDireitaM: host.faceDireitaM });
    const total = quant.paredes.reduce((s, p) => s + p.areaFaceEsquerdaLiquidaM2 + p.areaFaceDireitaLiquidaM2, 0);
    expect(quant.totais.areaParedeDuasFacesM2).toBeCloseTo(total, 9);
    // "Uma face" segue a área de alvenaria.
    expect(medir(quant, 'AREA_PAREDE_UMA_FACE', []).find((v) => v.ref === host.uid)!.valor).toBeCloseTo(host.areaFaceLiquidaM2, 9);
  });

  it('canto em L de espessuras iguais: duas faces = 2 × uma face (não há miolo)', () => {
    const quant = q(planta([[0, 0, 4000, 0, 150], [4000, 0, 4000, 3000, 150]]));
    const p = quant.paredes[0];
    expect(p.areaFaceEsquerdaLiquidaM2 + p.areaFaceDireitaLiquidaM2).toBeCloseTo(2 * p.areaFaceLiquidaM2, 9);
  });

  it('IFC: Length da parede é o comprimento REAL — o ramo de 150 num T de 200 sai com 1900, não 2000', () => {
    const m = planta([[0, 0, 6000, 0, 200], [3000, 0, 3000, 2000, 150]]);
    const ifc = gerarIfc(m, { titulo: 'Teste', revisao: 1, hash: 'hash-fixo', data: new Date('2026-12-17T12:00:00Z') });
    const lengths = [...ifc.matchAll(/IFCQUANTITYLENGTH\('Length',\$,\$,([0-9.E+-]+)/g)].map((x) => Number(x[1]));
    expect(lengths).toContain(1900);
    expect(lengths).toContain(6000);
    expect(lengths).not.toContain(2000);
  });
});
