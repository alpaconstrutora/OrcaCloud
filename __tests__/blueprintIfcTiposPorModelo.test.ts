/**
 * MODELOS DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`): na exportação IFC, o
 * MODELO vira o TIPO, como o Revit pensa uma família — `IfcWallType` por modelo de parede, `IfcSlabType` por modelo de
 * laje, ligados às peças por `IfcRelDefinesByType`, e o `IfcMaterialLayerSet` da parede com o nome do modelo. Peça sem
 * modelo: o arquivo de sempre. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type CamadaParede } from '../utils/blueprintKernel';
import { gerarIfc, COBERTURA_IFC } from '../utils/blueprintIfc';
import { noIfc } from './apoio/textoNoIfc';

const OPCOES = { titulo: 'Casa', revisao: 1, hash: 'h', studyId: 'e1' };
const camada = (itemCode: string, espessuraMm: number, funcao: CamadaParede['funcao']): CamadaParede => ({ itemCode, espessuraMm, descricao: `Desc ${itemCode}`, funcao });
const CAMADAS = [camada('TST-REB', 20, 'REVESTIMENTO'), camada('TST-BLOCO', 140, 'VEDACAO'), camada('TST-REB', 20, 'REVESTIMENTO')];

function casa(comModelo: boolean): BlueprintModel {
  const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const levelId = base.model.levels[0].id;
  const parede = (ax: number, ay: number, bx: number, by: number, modelo?: string) => ({
    type: 'AddWall' as const,
    levelId,
    a: point(ax, ay),
    b: point(bx, by),
    thicknessMm: 180,
    heightMm: 2800,
    camadas: CAMADAS,
    ...(comModelo && modelo ? { modelo } : {}),
  });
  return applyBatch(base.model, [
    parede(0, 0, 6000, 0, 'Alvenaria 18 — externa'),
    parede(6000, 0, 6000, 4000, 'Alvenaria 18 — externa'),
    parede(6000, 4000, 0, 4000),
    {
      type: 'AddStructural',
      levelId,
      kind: 'LAJE',
      pontos: [point(0, 0), point(6000, 0), point(6000, 4000), point(0, 4000)],
      alturaMm: 100,
      baseMm: 2800,
      ...(comModelo ? { modelo: 'Laje maciça 10' } : {}),
    },
  ]).model;
}

const linhas = (ifc: string, re: RegExp) => ifc.split('\n').filter((l) => re.test(l));

describe('IFC · o modelo vira o tipo', () => {
  it('um IfcWallType por modelo de parede, ligado SÓ às paredes daquele modelo', () => {
    const ifc = gerarIfc(casa(true), OPCOES);
    const tipos = linhas(ifc, /= IFCWALLTYPE\(/);
    expect(tipos).toHaveLength(1);
    expect(tipos[0]).toContain(`'${noIfc('Alvenaria 18 — externa')}'`);
    expect(tipos[0]).toContain('.STANDARD.');
    const ref = tipos[0].split('=')[0];
    const rel = linhas(ifc, /= IFCRELDEFINESBYTYPE\(/).find((l) => l.endsWith(`,${ref});`))!;
    expect(rel).toBeDefined();
    // As duas paredes do modelo; a terceira, sem modelo, fica sem tipo.
    expect(rel.match(/\(([^()]*)\),#\d+\);$/)![1].split(',')).toHaveLength(2);
  });

  it('o IfcMaterialLayerSet da parede com modelo leva o nome do modelo; sem modelo, o rótulo de sempre', () => {
    const ifc = gerarIfc(casa(true), OPCOES);
    const conjuntos = linhas(ifc, /= IFCMATERIALLAYERSET\(/);
    expect(conjuntos.filter((l) => l.includes(`'${noIfc('Alvenaria 18 — externa')}'`))).toHaveLength(2);
    expect(conjuntos.filter((l) => l.includes("'Parede 180 mm'"))).toHaveLength(1);
  });

  it('um IfcSlabType .FLOOR. por modelo de laje', () => {
    const ifc = gerarIfc(casa(true), OPCOES);
    const tipos = linhas(ifc, /= IFCSLABTYPE\(/);
    expect(tipos).toHaveLength(1);
    expect(tipos[0]).toContain(`'${noIfc('Laje maciça 10')}'`);
    expect(tipos[0]).toContain('.FLOOR.');
  });

  it('sem modelo nenhum: nenhum tipo novo (o arquivo de sempre)', () => {
    const ifc = gerarIfc(casa(false), OPCOES);
    expect(linhas(ifc, /= IFCWALLTYPE\(|= IFCSLABTYPE\(/)).toHaveLength(0);
  });

  it('a cobertura do arquivo diz que os tipos de parede existem', () => {
    expect(COBERTURA_IFC.join(' ')).toMatch(/CONTÉM tipos de parede e de laje \(IfcWallType, IfcSlabType\)/);
    expect(COBERTURA_IFC.join(' ')).not.toMatch(/NÃO CONTÉM tipos de parede/);
  });
});
