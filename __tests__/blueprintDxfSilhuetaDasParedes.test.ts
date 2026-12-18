/**
 * Tarefa 4 do plano `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md` (17/12/2026): no DXF, as paredes saem
 * como o CONTORNO UNIDO dos corpos do pavimento (`silhuetaDasParedes`) — o ramo de um T termina na face da hospedeira,
 * o canto não tem a linha da mitra, o cruzamento em X vira uma cruz. O sólido de cada parede, recortado nas junções,
 * vai numa camada à parte (`PLANTA-PAREDES-CORPO`) que sai DESLIGADA.
 *
 * Pedido: "parede que entra na outra parede encosta na outra face e outras que param dentro da parede" (o DXF de
 * 17/12 tinha retângulos sobrepostos) e "fisicamente uma parede termina na face externa na parede que se liga".
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, silhuetaDasParedes, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { CAMADAS, COBERTURA_DXF, gerarDxf } from '../utils/blueprintDxf';

const OPC = { titulo: 'Teste', revisao: 1, hash: 'abcdef0123456789' };

function planta(paredes: [number, number, number, number, number][]): BlueprintModel {
  const base = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
  const levelId = base.levels[0].id;
  const cmds: Command[] = paredes.map(([ax, ay, bx, by, t]) => ({ type: 'AddWall', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: t, heightMm: 2800 }));
  return applyBatch(base, cmds).model;
}

type Seg = { a: { x: number; y: number }; b: { x: number; y: number } };
const comprimento = (ss: Seg[]) => ss.reduce((s, x) => s + Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y), 0);

/** As LINEs de uma camada do DXF (R12, pares código/valor em linhas alternadas). */
function linhasDaCamada(dxf: string, camada: string): Seg[] {
  const l = dxf.split('\n');
  const saida: Seg[] = [];
  for (let i = 0; i + 1 < l.length; i += 2) {
    if (l[i] !== '0' || l[i + 1] !== 'LINE') continue;
    const g: Record<string, string> = {};
    for (let j = i + 2; j + 1 < l.length && l[j] !== '0'; j += 2) g[l[j]] = l[j + 1];
    if (g['8'] === camada) saida.push({ a: { x: +g['10'], y: +g['20'] }, b: { x: +g['11'], y: +g['21'] } });
  }
  return saida;
}

describe('silhueta das paredes (contorno unido)', () => {
  it('canto em L de 150: só o contorno de fora e de dentro — sem a linha da mitra', () => {
    const m = planta([[0, 0, 4000, 0, 150], [4000, 0, 4000, 3000, 150]]);
    const s = silhuetaDasParedes(m, m.levels[0].id);
    // Fora 4075 + 3075, dentro 3925 + 2925, as duas pontas soltas 150 + 150.
    expect(comprimento(s)).toBeCloseTo(4075 + 3075 + 3925 + 2925 + 150 + 150, 6);
    // Nenhum trecho diagonal (a mitra é interna).
    expect(s.every((x) => Math.abs(x.a.x - x.b.x) < 1e-6 || Math.abs(x.a.y - x.b.y) < 1e-6)).toBe(true);
  });

  it('T de ramo MAIS GROSSO (200 num hospedeira de 150): o ramo não atravessa a face de trás', () => {
    const m = planta([[0, 0, 6000, 0, 150], [3000, 0, 3000, 2000, 200]]);
    const s = silhuetaDasParedes(m, m.levels[0].id);
    for (const x of s) for (const p of [x.a, x.b]) expect(p.y).toBeGreaterThanOrEqual(-75 - 0.5);
    // A face de trás fica inteira (6000) e a da frente é interrompida pela boca do ramo (200).
    const deTras = s.filter((x) => Math.abs(x.a.y + 75) < 0.5 && Math.abs(x.b.y + 75) < 0.5);
    expect(comprimento(deTras)).toBeCloseTo(6000, 6);
    const daFrente = s.filter((x) => Math.abs(x.a.y - 75) < 0.5 && Math.abs(x.b.y - 75) < 0.5);
    expect(comprimento(daFrente)).toBeCloseTo(6000 - 200, 6);
    // Ramo: as duas faces de 75 a 2000 e a ponta solta de 200.
    expect(comprimento(s)).toBeCloseTo(6000 + 5800 + 150 + 150 + 2 * 1925 + 200, 6);
  });

  it('cruzamento em X 200 × 150: uma cruz, nenhuma linha dentro da parede', () => {
    const m = planta([[0, 0, 6000, 0, 200], [3000, -3000, 3000, 3000, 150]]);
    const s = silhuetaDasParedes(m, m.levels[0].id);
    // Cada braço: duas faces até a face da outra + ponta solta.
    const esperado = 2 * (2 * (3000 - 75) + 200) + 2 * (2 * (3000 - 100) + 150);
    expect(comprimento(s)).toBeCloseTo(esperado, 6);
    // Nada dentro do quadrado do cruzamento (|x−3000| < 75 e |y| < 100).
    for (const x of s) {
      const mx = (x.a.x + x.b.x) / 2;
      const my = (x.a.y + x.b.y) / 2;
      expect(Math.abs(mx - 3000) < 74 && Math.abs(my) < 99).toBe(false);
    }
  });

  it('T de eixo compartilhado (hospedeira em dois trechos): sem a junta entre os trechos nem a do miolo', () => {
    const m = planta([[0, 0, 3000, 0, 200], [3000, 0, 6000, 0, 200], [3000, 0, 3000, 2000, 150]]);
    const s = silhuetaDasParedes(m, m.levels[0].id);
    expect(comprimento(s)).toBeCloseTo(6000 + 5850 + 200 + 200 + 2 * 1900 + 150, 6);
  });
});

describe('DXF: paredes pelo contorno unido', () => {
  it('PLANTA-PAREDES leva a silhueta; PLANTA-PAREDES-CORPO existe e sai DESLIGADA (cor negativa)', () => {
    const m = planta([[0, 0, 6000, 0, 150], [3000, 0, 3000, 2000, 200]]);
    const dxf = gerarDxf(m, OPC);
    expect(comprimento(linhasDaCamada(dxf, CAMADAS.PAREDES))).toBeCloseTo(comprimento(silhuetaDasParedes(m, m.levels[0].id)), 3);
    expect(dxf).toMatch(new RegExp(`0\\nLAYER\\n2\\n${CAMADAS.PAREDES_CORPO}\\n70\\n0\\n62\\n-\\d+\\n`));
    // Um corpo fechado por parede, na camada desligada.
    expect(dxf.split(`0\nPOLYLINE\n8\n${CAMADAS.PAREDES_CORPO}\n`).length - 1).toBe(2);
  });

  it('as juntas das camadas morrem no corpo — não atravessam a hospedeira', () => {
    let m = planta([[0, 0, 6000, 0, 150], [3000, 0, 3000, 2000, 200]]);
    m = applyBatch(m, [{ type: 'SetWallLayers', wallId: m.walls[1].id, camadas: [
      { espessuraMm: 25, itemCode: '', descricao: 'reboco', funcao: 'REVESTIMENTO' },
      { espessuraMm: 150, itemCode: '', descricao: 'bloco', funcao: 'ESTRUTURA' },
      { espessuraMm: 25, itemCode: '', descricao: 'reboco', funcao: 'REVESTIMENTO' },
    ] }]).model;
    const juntas = linhasDaCamada(gerarDxf(m, OPC), CAMADAS.PAREDES_CAMADAS);
    expect(juntas).toHaveLength(2);
    for (const j of juntas) for (const p of [j.a, j.b]) expect(p.y).toBeGreaterThanOrEqual(75 - 0.5);
  });

  it('a cobertura declara o contorno unido e a camada desligada', () => {
    const linha = COBERTURA_DXF.find((c) => c.startsWith('Paredes:'))!;
    expect(linha).toMatch(/contorno unido/);
    expect(linha).toMatch(/PLANTA-PAREDES-CORPO/);
    expect(linha).toMatch(/desligada/i);
  });
});

describe('DXF: a parede ABRE no vão (18/12/2026)', () => {
  // Pedido (DWG aberto no AutoCAD): "nos locais aonde foram excluidos vãos foram criados paredes" — as faces passavam
  // contínuas por dentro da porta e o vão só aparecia pelas duas bordas azuis. Decidido: a parede abre em todo vão
  // (porta, passagem e janela); a janela leva o caixilho no eixo, como na tela; o contorno do ambiente fica fechado.
  function comVaos(): BlueprintModel {
    let m = planta([[0, 0, 6000, 0, 150]]);
    const wallId = m.walls[0].id;
    m = applyBatch(m, [
      { type: 'AddOpening', wallId, kind: 'door', offsetMm: 500, widthMm: 900, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId, kind: 'passage', offsetMm: 2000, widthMm: 1000, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 },
    ]).model;
    return m;
  }

  it('as duas faces param nas bordas de cada vão: nada de PLANTA-PAREDES dentro de porta, passagem ou janela', () => {
    const paredes = linhasDaCamada(gerarDxf(comVaos(), OPC), CAMADAS.PAREDES);
    // 2 faces × (6000 − 900 − 1000 − 1200) + as duas pontas soltas de 150.
    expect(comprimento(paredes)).toBeCloseTo(2 * 2900 + 2 * 150, 6);
    for (const [de, ate] of [[500, 1400], [2000, 3000], [4000, 5200]]) {
      for (const x of paredes) {
        const x0 = Math.min(x.a.x, x.b.x), x1 = Math.max(x.a.x, x.b.x);
        expect(Math.min(x1, ate) - Math.max(x0, de)).toBeLessThanOrEqual(1e-6);
      }
    }
  });

  it('a janela leva o caixilho no eixo; porta e passagem, só as bordas', () => {
    const aberturas = linhasDaCamada(gerarDxf(comVaos(), OPC), CAMADAS.ABERTURAS);
    const noEixo = aberturas.filter((x) => Math.abs(x.a.y) < 1e-6 && Math.abs(x.b.y) < 1e-6);
    expect(noEixo).toHaveLength(1);
    expect([Math.min(noEixo[0].a.x, noEixo[0].b.x), Math.max(noEixo[0].a.x, noEixo[0].b.x)]).toEqual([4000, 5200]);
    // As bordas: 2 por vão, atravessando a parede.
    expect(aberturas.filter((x) => Math.abs(x.a.x - x.b.x) < 1e-6)).toHaveLength(6);
  });

  it('as juntas das camadas também abrem no vão', () => {
    let m = comVaos();
    m = applyBatch(m, [{ type: 'SetWallLayers', wallId: m.walls[0].id, camadas: [
      { espessuraMm: 25, itemCode: '', descricao: 'reboco', funcao: 'REVESTIMENTO' },
      { espessuraMm: 100, itemCode: '', descricao: 'bloco', funcao: 'VEDACAO' },
      { espessuraMm: 25, itemCode: '', descricao: 'reboco', funcao: 'REVESTIMENTO' },
    ] }]).model;
    const juntas = linhasDaCamada(gerarDxf(m, OPC), CAMADAS.PAREDES_CAMADAS);
    expect(juntas.length).toBeGreaterThan(0);
    expect(comprimento(juntas)).toBeCloseTo(2 * 2900, 6);
  });

  it('a cobertura diz que a parede abre no vão', () => {
    expect(COBERTURA_DXF.join(' ')).toMatch(/parede abre no vão/);
  });
});
