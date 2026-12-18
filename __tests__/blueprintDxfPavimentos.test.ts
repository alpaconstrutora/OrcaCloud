/**
 * PAVIMENTOS NO DXF/DWG (18/12/2026). O DXF desenhava as paredes de TODOS os pavimentos nas mesmas coordenadas: na
 * "Planta 06/12/2026" (Torre A · Pavimento 1 com o desenho antigo, 7 pavimentos da Torre B sem as paredes do corredor)
 * o usuário via "parede onde nunca existiu". Decisão do usuário: as duas saídas, e quem exporta escolhe —
 * UM pavimento (o escolhido) ou TODOS no mesmo arquivo, lado a lado, com o nome do pavimento acima de cada um.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { CAMADAS, COBERTURA_DXF, gerarDxf, gerarDxfDosPavimentos } from '../utils/blueprintDxf';
import { dxfParaDwg } from '../utils/dxfParaDwg';
import { lerDwgComoDxf } from '../utils/dwgLeitura';

const OPC = { titulo: 'Teste', revisao: 1, hash: 'abcdef0123456789' };

type Seg = { a: { x: number; y: number }; b: { x: number; y: number } };

/** As entidades de uma camada: LINE como segmento; TEXT como texto e ponto. */
function daCamada(dxf: string, camada: string): { linhas: Seg[]; textos: { t: string; x: number; y: number }[] } {
  const l = dxf.split('\n');
  const linhas: Seg[] = [];
  const textos: { t: string; x: number; y: number }[] = [];
  for (let i = 0; i + 1 < l.length; i += 2) {
    if (l[i] !== '0' || (l[i + 1] !== 'LINE' && l[i + 1] !== 'TEXT')) continue;
    const g: Record<string, string> = {};
    for (let j = i + 2; j + 1 < l.length && l[j] !== '0'; j += 2) g[l[j]] = l[j + 1];
    if (g['8'] !== camada) continue;
    if (l[i + 1] === 'LINE') linhas.push({ a: { x: +g['10'], y: +g['20'] }, b: { x: +g['11'], y: +g['21'] } });
    else textos.push({ t: g['1'], x: +g['10'], y: +g['20'] });
  }
  return { linhas, textos };
}

/**
 * Dois pavimentos com a MESMA sala de 4 × 3 m no mesmo lugar. O Superior foi criado ANTES (a ordem do arquivo é a
 * da altura, não a da criação); só o Térreo tem a parede do meio (x = 2000) e só o Superior tem um separador.
 */
function doisPavimentos(): BlueprintModel {
  let m = applyBatch(emptyModel(), [
    { type: 'AddLevel', name: 'Superior', elevationMm: 3000, defaultHeightMm: 2800 },
    { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 },
  ]).model;
  const [sup, ter] = [m.levels[0].id, m.levels[1].id];
  const sala = (levelId: string): Command[] =>
    ([[0, 0, 4000, 0], [4000, 0, 4000, 3000], [4000, 3000, 0, 3000], [0, 3000, 0, 0]] as const).map(([ax, ay, bx, by]) => ({
      type: 'AddWall', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: 150, heightMm: 2800,
    }));
  m = applyBatch(m, [
    ...sala(ter),
    { type: 'AddWall', levelId: ter, a: { x: 2000, y: 0 }, b: { x: 2000, y: 3000 }, thicknessMm: 150, heightMm: 2800 },
    ...sala(sup),
    { type: 'AddBoundary', levelId: sup, a: { x: 0, y: 1500 }, b: { x: 4000, y: 1500 }, kind: 'DIVISA' },
  ]).model;
  return m;
}
const idDe = (m: BlueprintModel, nome: string) => m.levels.find((l) => l.name === nome)!.id;
const vertical = (s: Seg, x: number) => Math.abs(s.a.x - x) < 1e-6 && Math.abs(s.b.x - x) < 1e-6;

describe('DXF/DWG: um pavimento ou todos lado a lado', () => {
  it('UM pavimento: só as paredes e o separador DELE — a parede do meio do Térreo não aparece no Superior', () => {
    const m = doisPavimentos();
    const sup = gerarDxfDosPavimentos(m, OPC, { modo: 'UM', levelId: idDe(m, 'Superior') });
    const eixos = daCamada(sup, CAMADAS.EIXOS).linhas;
    expect(eixos).toHaveLength(4);
    expect(eixos.some((s) => vertical(s, 2000))).toBe(false);
    expect(daCamada(sup, CAMADAS.SEPARADORES).linhas).toHaveLength(1);

    const ter = gerarDxfDosPavimentos(m, OPC, { modo: 'UM', levelId: idDe(m, 'Térreo') });
    expect(daCamada(ter, CAMADAS.EIXOS).linhas).toHaveLength(5);
    expect(daCamada(ter, CAMADAS.SEPARADORES).linhas).toHaveLength(0);
  });

  it('TODOS: um bloco por pavimento, na ordem da altura, sem sobrepor; o nome de cada um acima dele', () => {
    const m = doisPavimentos();
    const dxf = gerarDxfDosPavimentos(m, OPC, { modo: 'TODOS' });
    const eixos = daCamada(dxf, CAMADAS.EIXOS).linhas;
    expect(eixos).toHaveLength(5 + 4);
    // O Térreo (mais baixo) primeiro, no lugar dele; o Superior depois, inteiro à direita.
    const xs = (ss: Seg[]) => ss.flatMap((s) => [s.a.x, s.b.x]);
    const doTerreo = eixos.filter((s) => Math.max(s.a.x, s.b.x) <= 4000 + 1e-6);
    const doSuperior = eixos.filter((s) => Math.min(s.a.x, s.b.x) > 4000);
    expect(doTerreo).toHaveLength(5);
    expect(doSuperior).toHaveLength(4);
    expect(Math.min(...xs(doSuperior))).toBeGreaterThanOrEqual(Math.max(...xs(daCamada(dxf, CAMADAS.PAREDES).linhas.filter((s) => s.a.x <= 4100))) + 5000 - 1e-6);
    // A parede do meio do Térreo aparece UMA vez (no bloco dele) e o Superior continua sem ela.
    const dx = Math.min(...xs(doSuperior));
    expect(doTerreo.filter((s) => vertical(s, 2000))).toHaveLength(1);
    expect(doSuperior.some((s) => vertical(s, 2000 + dx))).toBe(false);
    // O separador só no bloco do Superior.
    const sep = daCamada(dxf, CAMADAS.SEPARADORES).linhas;
    expect(sep).toHaveLength(1);
    expect(Math.min(sep[0].a.x, sep[0].b.x)).toBeCloseTo(dx, 6);
    // Os nomes, acima do topo de cada bloco e começando na esquerda dele.
    const nomes = daCamada(dxf, CAMADAS.TEXTO).textos.filter((t) => t.t === 'Térreo' || t.t === 'Superior');
    expect(nomes.map((t) => t.t)).toEqual(['Térreo', 'Superior']);
    for (const t of nomes) expect(t.y).toBeGreaterThan(3075);
  });

  it('TODOS com um pavimento só (ou nenhum com desenho em outro): o mesmo arquivo de sempre', () => {
    let m = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    m = applyBatch(m, [{ type: 'AddWall', levelId: m.levels[0].id, a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thicknessMm: 150, heightMm: 2800 }]).model;
    m = applyBatch(m, [{ type: 'AddLevel', name: 'Cobertura vazia', elevationMm: 3000, defaultHeightMm: 2800 }]).model;
    expect(gerarDxfDosPavimentos(m, OPC, { modo: 'TODOS' })).toBe(gerarDxf(m, OPC));
  });

  it('o arquivo lado a lado vira DWG e volta com as mesmas linhas', () => {
    const dxf = gerarDxfDosPavimentos(doisPavimentos(), OPC, { modo: 'TODOS' });
    const lido = lerDwgComoDxf(dxfParaDwg(dxf).bytes);
    if (lido.tipo !== 'dxf') throw new Error(lido.mensagem);
    expect(daCamada(lido.dxf, CAMADAS.EIXOS).linhas).toHaveLength(9);
  });

  it('a cobertura diz como os pavimentos saem', () => {
    expect(COBERTURA_DXF.join(' ')).toMatch(/Pavimentos: .*lado a lado/);
  });
});
