/**
 * SAÍDAS PELO VAZIO (17/12/2026 — Tarefa F2-3 do adendo de `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`,
 * opção B do usuário: o ambiente é o VAZIO entre os corpos).
 *
 * O IFC exporta o `IfcSpace` no limite do ambiente, como o Revit exporta o room: o sólido sai do `vazio.ring`, com os
 * furos do vazio como vazios do perfil (núcleo, parede solta). `GrossFloorArea` segue o eixo; `NetFloorArea` é a útil.
 * O DXF desenha a polilinha AMBIENTES no vazio, e um furo é outra polilinha fechada. Sem vazio, o anel de eixo.
 *
 * Sala de referência: eixos 4 × 3 m, paredes de 150 → vazio de (75, 75) a (3925, 2925).
 * Dados sintéticos (o repositório é público).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command, type Point } from '../utils/blueprintKernel';
import { gerarIfc } from '../utils/blueprintIfc';
import { gerarDxf } from '../utils/blueprintDxf';

const OPC_IFC = { titulo: 'T', revisao: 1, hash: 'a'.repeat(64), data: new Date('2026-12-17T12:00:00Z'), studyId: '11111111-2222-4333-8444-555555555555' };
const OPC_DXF = { titulo: 'T', revisao: 1, hash: 'h' };

function caixa(levelId: string, x0: number, y0: number, x1: number, y1: number): Command[] {
  return [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]].map(([ax, ay, bx, by]) => ({
    type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800,
  }));
}
function nivel(): { m: BlueprintModel; t: string } {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return { m, t: m.levels[0].id };
}
function sala(): BlueprintModel {
  const { m, t } = nivel();
  const r = applyBatch(m, caixa(t, 0, 0, 4000, 3000)).model;
  return applyCommand(r, { type: 'NameSpace', spaceId: r.spaces[0].id, name: 'Sala' }).model;
}
/** Hall 10 × 10 pelo eixo com um núcleo 2 × 2 no meio: o vazio do hall tem o furo 3925 … 6075. */
function hall(): BlueprintModel {
  const { m, t } = nivel();
  const r = applyBatch(m, [...caixa(t, 0, 0, 10000, 10000), ...caixa(t, 4000, 4000, 6000, 6000)]).model;
  const h = r.spaces.find((s) => s.holes.length === 1)!;
  return applyCommand(r, { type: 'NameSpace', spaceId: h.id, name: 'Hall' }).model;
}

const cantos = (r: readonly Point[]) => r.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).sort();
const retangulo = (x0: number, y0: number, x1: number, y1: number) => cantos([point(x0, y0), point(x1, y0), point(x1, y1), point(x0, y1)]);

// ─── leitura mínima do STEP: segue as referências do IfcSpace até o perfil ───────────────────────
function linhasDoStep(ifc: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of ifc.split('\n')) {
    const r = /^(#\d+)=\s*(.*);\s*$/.exec(l.trim());
    if (r) m.set(r[1], r[2]);
  }
  return m;
}
const refs = (txt: string) => txt.match(/#\d+/g) ?? [];
function pontosDaPolilinha(L: Map<string, string>, id: string): Point[] {
  const p = refs(L.get(id)!).map((r) => {
    const [x, y] = /\(\(([^)]*)\)\)/.exec(L.get(r)!)![1].split(',').map(Number);
    return point(x, y);
  });
  return p.slice(0, -1); // a polilinha repete o primeiro ponto no fim
}
/** O perfil do sólido do IfcSpace de nome `nome`: a classe, o anel de fora e os de dentro. */
function perfilDoEspaco(ifc: string, nome: string): { classe: string; fora: Point[]; dentro: Point[][] } {
  const L = linhasDoStep(ifc);
  const espaco = [...L.values()].find((v) => v.startsWith('IFCSPACE(') && v.includes(`'${nome}'`))!;
  const pds = refs(espaco)[2];
  const forma = refs(L.get(pds)!)[0];
  const solido = refs(L.get(forma)!)[1];
  const perfilId = refs(L.get(solido)!)[0];
  const perfil = L.get(perfilId)!;
  const [fora, ...dentro] = refs(perfil);
  return { classe: perfil.slice(0, perfil.indexOf('(')), fora: pontosDaPolilinha(L, fora), dentro: dentro.map((d) => pontosDaPolilinha(L, d)) };
}
const quantidade = (ifc: string, nome: string) => Number(new RegExp(`IFCQUANTITYAREA\\('${nome}',[^,]*,[^,]*,([0-9.]+)`).exec(ifc)![1]);

// ─── leitura mínima do DXF: as polilinhas de uma camada ─────────────────────────────────────────
function polilinhasDaCamada(dxf: string, camada: string): Point[][] {
  const t = dxf.split('\n');
  const saida: Point[][] = [];
  for (let i = 0; i < t.length - 1; i += 2) {
    if (t[i] !== '0' || t[i + 1] !== 'POLYLINE' || t[i + 3] !== camada) continue;
    const pts: Point[] = [];
    let j = i + 2;
    for (; j < t.length - 1 && !(t[j] === '0' && t[j + 1] === 'SEQEND'); j += 2) {
      if (t[j] === '10') pts.push(point(Number(t[j + 1]), Number(t[j + 3])));
    }
    saida.push(pts);
    i = j;
  }
  return saida;
}

describe('IFC: IfcSpace pelo vazio', () => {
  it('sala 4 × 3: o perfil do IfcSpace é o vazio 3850 × 2850; Gross 12,0 (eixo) e Net 10,9725 (útil)', () => {
    const ifc = gerarIfc(sala(), OPC_IFC);
    const p = perfilDoEspaco(ifc, 'Sala');
    expect(p.classe).toBe('IFCARBITRARYCLOSEDPROFILEDEF');
    expect(cantos(p.fora)).toEqual(retangulo(75, 75, 3925, 2925));
    expect(quantidade(ifc, 'GrossFloorArea')).toBeCloseTo(12, 6);
    expect(quantidade(ifc, 'NetFloorArea')).toBeCloseTo(10.9725, 6);
  });

  it('hall com núcleo: perfil COM VAZIO — fora 9850 × 9850, dentro o furo 2150 × 2150 do núcleo', () => {
    const p = perfilDoEspaco(gerarIfc(hall(), OPC_IFC), 'Hall');
    expect(p.classe).toBe('IFCARBITRARYPROFILEDEFWITHVOIDS');
    expect(cantos(p.fora)).toEqual(retangulo(75, 75, 9925, 9925));
    expect(p.dentro.map(cantos)).toEqual([retangulo(3925, 3925, 6075, 6075)]);
  });

  it('sem vazio (modelo montado à mão): o anel de eixo, como sempre', () => {
    const m = sala();
    const semVazio = { ...m, spaces: m.spaces.map((s) => ({ ...s, vazio: undefined })) };
    expect(cantos(perfilDoEspaco(gerarIfc(semVazio, OPC_IFC), 'Sala').fora)).toEqual(retangulo(0, 0, 4000, 3000));
  });
});

describe('IFC: o perfil com vazio abre num parser de verdade (web-ifc)', () => {
  type Api = { Init: () => Promise<void>; OpenModel: (d: Uint8Array) => number; CloseModel: (id: number) => void; GetLineIDsWithType: (id: number, t: number) => { size: () => number } };
  let api: Api | null = null;
  let tipos: Record<string, number> = {};
  beforeAll(async () => {
    try {
      const mod = (await import('web-ifc')) as Record<string, unknown> & { default?: Record<string, unknown> };
      const raiz = (mod.IfcAPI ? mod : mod.default) as Record<string, unknown>;
      const a = new (raiz.IfcAPI as new () => Api)();
      await a.Init();
      api = a;
      tipos = { IFCSPACE: raiz.IFCSPACE as number, COM_VAZIO: raiz.IFCARBITRARYPROFILEDEFWITHVOIDS as number };
    } catch (e) {
      console.warn(`[blueprintSaidasPeloVazio] web-ifc não inicializou: ${e instanceof Error ? e.message : String(e)} — caso pulado`);
    }
  }, 60000);

  it('o hall abre: 2 IfcSpace (hall e o miolo do núcleo), 1 perfil com vazio', () => {
    if (!api) return;
    const id = api.OpenModel(new TextEncoder().encode(gerarIfc(hall(), OPC_IFC)));
    try {
      expect(api.GetLineIDsWithType(id, tipos.IFCSPACE).size()).toBe(2);
      expect(api.GetLineIDsWithType(id, tipos.COM_VAZIO).size()).toBe(1);
    } finally {
      api.CloseModel(id);
    }
  });
});

describe('DXF: polilinha AMBIENTES pelo vazio', () => {
  it('sala 4 × 3: a polilinha AMBIENTES nos cantos do vazio', () => {
    const ps = polilinhasDaCamada(gerarDxf(sala(), OPC_DXF), 'PLANTA-AMBIENTES');
    expect(ps.map(cantos)).toEqual([retangulo(75, 75, 3925, 2925)]);
  });

  it('hall com núcleo: o anel do hall, o furo dele e o vazio do miolo do núcleo — cada um polilinha fechada', () => {
    const ps = polilinhasDaCamada(gerarDxf(hall(), OPC_DXF), 'PLANTA-AMBIENTES').map(cantos);
    expect(ps).toContainEqual(retangulo(75, 75, 9925, 9925));
    expect(ps).toContainEqual(retangulo(3925, 3925, 6075, 6075));
    expect(ps).toContainEqual(retangulo(4075, 4075, 5925, 5925));
    expect(ps).toHaveLength(3);
  });

  it('sem vazio: o anel de eixo, como sempre', () => {
    const m = sala();
    const semVazio = { ...m, spaces: m.spaces.map((s) => ({ ...s, vazio: undefined })) };
    expect(polilinhasDaCamada(gerarDxf(semVazio, OPC_DXF), 'PLANTA-AMBIENTES').map(cantos)).toEqual([retangulo(0, 0, 4000, 3000)]);
  });
});
