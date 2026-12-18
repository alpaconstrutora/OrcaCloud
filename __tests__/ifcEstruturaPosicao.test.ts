/**
 * A ESTRUTURA IMPORTADA DO IFC CAI NO LUGAR CERTO — passando pelo LEITOR DE VERDADE (web-ifc).
 *
 * Nasceu de um defeito medido em 18/12/2026 em dois projetos reais do Eberick: TODAS as peças importadas (3.985 de
 * 3.985) saíam deslocadas metade do próprio comprimento — pilar 1,70 m acima, viga meio vão para o lado, laje meia
 * espessura. O `web-ifc` entrega a malha CENTRADA no meio da extrusão, e o tradutor supunha que ela começava na ponta.
 * O teste antigo copiava a matriz do parser e conferia contra ela mesma: gravou o erro como certo. Aqui a referência são
 * as coordenadas de ENTRADA, escritas à mão.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, type Command } from '../utils/blueprintKernel';
import { gerarIfc } from '../utils/blueprintIfc';
import { obterApi, usarCaminhoDoWasm } from '../services/ifcViewerService';
import { lerPecasParametricas } from '../services/ifcParametricoService';
import { traduzirPecas, type PecaTraduzida } from '../utils/ifcParaKernel';

beforeAll(() => usarCaminhoDoWasm(''));
afterAll(() => usarCaminhoDoWasm(null));

async function importar(ifc: string): Promise<PecaTraduzida[]> {
  const api = await obterApi();
  const id = api.OpenModel(new TextEncoder().encode(ifc));
  try {
    const r = traduzirPecas((await lerPecasParametricas(id)).pecas);
    expect(r.recusas).toEqual([]);
    return r.pecas;
  } finally {
    api.CloseModel(id);
  }
}
const caixa = (p: PecaTraduzida) => {
  const xs = p.pontos.map((q) => q.x);
  const ys = p.pontos.map((q) => q.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

/** Como o Eberick escreve: centímetros, e o pilar extrudado PARA BAIXO a partir do piso de cima. */
const EBERICK = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('IFC4'),'2;1');
FILE_NAME('','2026-02-10T18:33:23',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.CENTI.,.METRE.);
#2=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);
#3=IFCUNITASSIGNMENT((#1,#2));
#4=IFCCARTESIANPOINT((0.,0.,0.));
#5=IFCDIRECTION((0.,0.,1.));
#6=IFCDIRECTION((1.,0.,0.));
#7=IFCAXIS2PLACEMENT3D(#4,#5,#6);
#8=IFCGEOMETRICREPRESENTATIONCONTEXT('Body','Model',3,1.E-05,#7,$);
#9=IFCPROJECT('0000000000000000000001',$,'P',$,$,$,$,(#8),#3);
#10=IFCLOCALPLACEMENT($,#7);
#11=IFCBUILDING('0000000000000000000002',$,'E',$,$,#10,$,$,.ELEMENT.,$,$,$);
#12=IFCCARTESIANPOINT((0.,0.,340.));
#13=IFCAXIS2PLACEMENT3D(#12,#5,#6);
#14=IFCLOCALPLACEMENT(#10,#13);
#15=IFCBUILDINGSTOREY('0000000000000000000003',$,'T',$,$,#14,$,$,.ELEMENT.,340.);
#16=IFCRELAGGREGATES('0000000000000000000004',$,$,$,#9,(#11));
#17=IFCRELAGGREGATES('0000000000000000000005',$,$,$,#11,(#15));
#20=IFCCARTESIANPOINT((920.,1990.,0.));
#21=IFCAXIS2PLACEMENT3D(#20,#5,#6);
#22=IFCLOCALPLACEMENT(#14,#21);
#23=IFCCARTESIANPOINT((0.,0.));
#24=IFCDIRECTION((1.,0.));
#25=IFCAXIS2PLACEMENT2D(#23,#24);
#26=IFCRECTANGLEPROFILEDEF(.AREA.,$,#25,20.,40.);
#27=IFCDIRECTION((0.,1.,0.));
#28=IFCAXIS2PLACEMENT3D(#4,#5,#27);
#29=IFCDIRECTION((0.,0.,-1.));
#30=IFCEXTRUDEDAREASOLID(#26,#28,#29,340.);
#31=IFCSHAPEREPRESENTATION(#8,'Body','SolidModel',(#30));
#32=IFCPRODUCTDEFINITIONSHAPE($,$,(#31));
#33=IFCCOLUMN('0000000000000000000006',$,'P1',$,$,#22,#32,$,$);
#40=IFCCARTESIANPOINT((200.,100.));
#41=IFCCARTESIANPOINT((500.,100.));
#42=IFCCARTESIANPOINT((500.,300.));
#43=IFCCARTESIANPOINT((350.,300.));
#44=IFCCARTESIANPOINT((200.,200.));
#45=IFCPOLYLINE((#40,#41,#42,#43,#44,#40));
#46=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#45);
#47=IFCCARTESIANPOINT((0.,0.,-12.));
#48=IFCAXIS2PLACEMENT3D(#47,#5,#6);
#49=IFCEXTRUDEDAREASOLID(#46,#48,#5,12.);
#50=IFCSHAPEREPRESENTATION(#8,'Body','SolidModel',(#49));
#51=IFCPRODUCTDEFINITIONSHAPE($,$,(#50));
#52=IFCSLAB('0000000000000000000007',$,'L1',$,$,#14,#51,$,$);
#70=IFCCARTESIANPOINT((0.,40.));
#71=IFCCARTESIANPOINT((0.,30.));
#72=IFCCARTESIANPOINT((20.,30.));
#73=IFCCARTESIANPOINT((20.,0.));
#74=IFCCARTESIANPOINT((40.,0.));
#75=IFCCARTESIANPOINT((40.,30.));
#76=IFCCARTESIANPOINT((60.,30.));
#77=IFCCARTESIANPOINT((60.,40.));
#78=IFCPOLYLINE((#70,#71,#72,#73,#74,#75,#76,#77,#70));
#79=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#78);
#80=IFCCARTESIANPOINT((100.,470.,0.));
#81=IFCDIRECTION((1.,0.,0.));
#82=IFCDIRECTION((0.,1.,0.));
#83=IFCAXIS2PLACEMENT3D(#80,#81,#82);
#84=IFCEXTRUDEDAREASOLID(#79,#83,#5,600.);
#85=IFCSHAPEREPRESENTATION(#8,'Body','SolidModel',(#84));
#86=IFCPRODUCTDEFINITIONSHAPE($,$,(#85));
#87=IFCBEAM('0000000000000000000009',$,'V1',$,$,#14,#86,$,$);
#60=IFCRELCONTAINEDINSPATIALSTRUCTURE('0000000000000000000008',$,$,$,(#33,#52,#87),#15);
ENDSEC;
END-ISO-10303-21;
`;

describe('a estrutura importada do IFC cai no lugar certo', () => {
  it('pilar do Eberick, extrudado para baixo: vai do piso de baixo ao de cima', async () => {
    const p = (await importar(EBERICK)).find((x) => x.nome === 'P1')!;
    expect(p.pontos[0]).toEqual({ x: 9200, y: 19900 });
    expect([p.cotaBaseMm, p.cotaBaseMm + p.alturaMm]).toEqual([0, 3400]);
  });

  it('laje poligonal com a origem fora do centro dela: o contorno e a cota ficam onde o arquivo diz', async () => {
    const l = (await importar(EBERICK)).find((x) => x.nome === 'L1')!;
    expect(caixa(l)).toEqual([2000, 1000, 5000, 3000]);
    expect([l.cotaBaseMm, l.alturaMm]).toEqual([3280, 120]);
    expect(l.pontos).toContainEqual({ x: 3500, y: 3000 });
  });

  it('viga T: o eixo passa no meio da mesa, de ponta a ponta', async () => {
    const v = (await importar(EBERICK)).find((x) => x.nome === 'V1')!;
    expect(v.pontos).toEqual([{ x: 1000, y: 5000 }, { x: 7000, y: 5000 }]);
    expect([v.larguraMm, v.secaoT]).toEqual([600, { mesaAlturaMm: 100, almaLarguraMm: 200 }]);
  });

  it('o nosso próprio IFC, ida e volta: pilar, laje e estaca nas coordenadas do desenho', async () => {
    const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    const L = m0.levels[0].id;
    const peca = (c: Partial<Extract<Command, { type: 'AddStructural' }>>): Command => ({ type: 'AddStructural', levelId: L, kind: 'PILAR', pontos: [], alturaMm: 100, ...c });
    const m = applyBatch(m0, [
      peca({ kind: 'PILAR', rotulo: 'P1', pontos: [{ x: 1000, y: 2000 }], larguraMm: 200, profundidadeMm: 400, alturaMm: 2800, baseMm: 0 }),
      peca({ kind: 'LAJE', rotulo: 'L1', pontos: [{ x: 1000, y: 2000 }, { x: 6000, y: 2000 }, { x: 6000, y: 6000 }, { x: 1000, y: 6000 }], alturaMm: 100, baseMm: 2800 }),
      peca({ kind: 'ESTACA', rotulo: 'E1', pontos: [{ x: 1000, y: 2000 }], larguraMm: 300, circular: true, alturaMm: 6000, baseMm: -6500 }),
    ]).model;
    const pecas = await importar(gerarIfc(m, { titulo: 'T', revisao: 1, hash: 't'.repeat(64), data: new Date('2026-12-18T12:00:00Z') }));
    for (const s of m.structures) {
      const p = pecas.find((x) => x.nome.startsWith(`${s.rotulo} `))!;
      expect([s.rotulo, p.cotaBaseMm, p.alturaMm]).toEqual([s.rotulo, s.baseMm, s.alturaMm]);
      expect(caixa(p)).toEqual(caixa(s as never));
    }
  });
});
