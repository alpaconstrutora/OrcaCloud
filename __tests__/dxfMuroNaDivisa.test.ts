/**
 * MURO ENCOSTADO NA DIVISA (14/12/2026, print do usuário: "a linha pontilhada [do terreno] está sendo criada
 * deslocada?"). Na planta da prefeitura o muro do lote vem como UMA linha a 150 mm da linha da divisa (48 de 48
 * traços de `TOP - MURO` que acompanham `TOP - DIVISA`): a divisa é a face de fora e a linha, a de dentro. O
 * importador tomava a linha solta como EIXO — o muro escorregava meia espessura para dentro e ficava um vão de 75 mm
 * entre a divisa e a face dele. A linha sem par, paralela a uma divisa e a uma distância de espessura de muro, vira a
 * FAIXA entre as duas: eixo no meio, espessura medida.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lerDxf } from '../utils/dxfLeitor';
import { encostarMuroNaDivisa, trechosDasCamadas, type TrechoDaCamada } from '../utils/dxfParaKernel';

const FAIXA = { espessuraMinMm: 50, espessuraMaxMm: 500 };
const t = (ax: number, ay: number, bx: number, by: number, espessuraMm: number | null = null): TrechoDaCamada => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm, camada: 'TOP - MURO' });
const d = (ax: number, ay: number, bx: number, by: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });

describe('encostarMuroNaDivisa', () => {
  it('linha solta a 150 da divisa: o muro é a faixa entre as duas (eixo a 75, espessura 150)', () => {
    expect(encostarMuroNaDivisa([t(0, 150, 10000, 150)], [d(-500, 0, 12000, 0)], FAIXA)).toEqual([t(0, 75, 10000, 75, 150)]);
  });

  it('do outro lado da divisa também (a faixa é entre as linhas, não "para dentro")', () => {
    expect(encostarMuroNaDivisa([t(0, -150, 10000, -150)], [d(0, 0, 10000, 0)], FAIXA)).toEqual([t(0, -75, 10000, -75, 150)]);
  });

  it('divisa inclinada (o lote do Garden gira 2°): a faixa segue a perpendicular dela', () => {
    const ang = (2 * Math.PI) / 180;
    const u = { x: Math.cos(ang), y: Math.sin(ang) };
    const n = { x: -u.y, y: u.x };
    const p = (s: number, o: number) => ({ x: Math.round(u.x * s + n.x * o), y: Math.round(u.y * s + n.y * o) });
    const linha = { a: p(0, 150), b: p(8000, 150) };
    const [r] = encostarMuroNaDivisa([t(linha.a.x, linha.a.y, linha.b.x, linha.b.y)], [{ a: p(-100, 0), b: p(9000, 0) }], FAIXA);
    expect(r.espessuraMm).toBe(150);
    expect(Math.abs((r.a.x * n.x + r.a.y * n.y) - 75)).toBeLessThanOrEqual(1);
    expect(Math.abs((r.b.x * n.x + r.b.y * n.y) - 75)).toBeLessThanOrEqual(1);
  });

  it('a divisa mais próxima manda (a de 150, não a de 350)', () => {
    expect(encostarMuroNaDivisa([t(0, 150, 4000, 150)], [d(0, 500, 4000, 500), d(0, 0, 4000, 0)], FAIXA)).toEqual([t(0, 75, 4000, 75, 150)]);
  });

  it('não mexe: muro que já veio em par, linha longe da divisa, divisa perpendicular, divisa que só encosta na ponta', () => {
    const par = t(0, 75, 10000, 75, 150);
    expect(encostarMuroNaDivisa([par], [d(0, 0, 10000, 0)], FAIXA)).toEqual([par]);
    const longe = t(0, 2000, 10000, 2000);
    expect(encostarMuroNaDivisa([longe], [d(0, 0, 10000, 0)], FAIXA)).toEqual([longe]);
    const solta = t(0, 150, 10000, 150);
    expect(encostarMuroNaDivisa([solta], [d(0, 0, 0, 10000)], FAIXA)).toEqual([solta]);
    expect(encostarMuroNaDivisa([solta], [d(9800, 0, 20000, 0)], FAIXA)).toEqual([solta]);
    expect(encostarMuroNaDivisa([solta], [], FAIXA)).toEqual([solta]);
  });

  it('CANTO: as duas linhas que se encontravam vão ao cruzamento dos novos eixos e avançam meia espessura (quina fechada)', () => {
    const r = encostarMuroNaDivisa([t(150, 150, 10000, 150), t(150, 150, 150, 10000)], [d(0, 0, 12000, 0), d(0, 0, 0, 12000)], FAIXA);
    expect(r).toEqual([t(0, 75, 10000, 75, 150), t(75, 0, 75, 10000, 150)]);
  });

  it('emenda quase reta (o lote do Garden dobra poucos graus): as pontas continuam juntas, sem avançar', () => {
    const r = encostarMuroNaDivisa([t(0, 150, 5000, 150), t(5000, 150, 10000, 150)], [d(-100, 0, 11000, 0)], FAIXA);
    expect(r).toEqual([t(0, 75, 5000, 75, 150), t(5000, 75, 10000, 75, 150)]);
  });

  it('a ponta solta (sem vizinho) não avança', () => {
    const [r] = encostarMuroNaDivisa([t(150, 150, 10000, 150)], [d(0, 0, 12000, 0)], FAIXA);
    expect(r).toEqual(t(150, 75, 10000, 75, 150));
  });

  it('linha EM CIMA da divisa (abaixo da espessura mínima) fica como está', () => {
    const sobre = t(0, 10, 10000, 10);
    expect(encostarMuroNaDivisa([sobre], [d(0, 0, 10000, 0)], FAIXA)).toEqual([sobre]);
  });
});

const PREFEITURA = 'C:/D/ORÇACLOUD/referencias-dxf/prefeitura-r15-comunicado09.dxf';
describe.skipIf(!existsSync(PREFEITURA))('planta real da prefeitura (só nesta máquina)', () => {
  it('todo muro que acompanha TOP - DIVISA sai com 150 e a face de fora NA divisa', () => {
    const l = lerDxf(readFileSync(PREFEITURA, 'utf8'));
    const divisas = l.segmentos.filter((s) => s.camada === 'TOP - DIVISA').map((s) => ({ a: { x: s.a.x * 1000, y: s.a.y * 1000 }, b: { x: s.b.x * 1000, y: s.b.y * 1000 } }));
    const muros = encostarMuroNaDivisa(trechosDasCamadas(l.segmentos, ['TOP - MURO'], 1000, FAIXA), divisas, FAIXA);
    const naDivisa = muros.filter((m) =>
      divisas.some((v) => {
        const L = Math.hypot(v.b.x - v.a.x, v.b.y - v.a.y);
        const ux = (v.b.x - v.a.x) / L;
        const uy = (v.b.y - v.a.y) / L;
        const Lm = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y);
        if (Math.abs((ux * (m.b.x - m.a.x) + uy * (m.b.y - m.a.y)) / Lm) < 0.999) return false;
        const dist = (q: { x: number; y: number }) => Math.abs((q.x - v.a.x) * -uy + (q.y - v.a.y) * ux);
        return Math.abs(dist(m.a) - 75) <= 2 && Math.abs(dist(m.b) - 75) <= 2;
      }),
    );
    expect(naDivisa.length).toBeGreaterThanOrEqual(40);
    for (const m of naDivisa) expect(m.espessuraMm).toBe(150);
  });
});

describe('PainelImportarDxf: os muros passam pela divisa do lote antes de entrar', () => {
  it('as linhas das camadas do LOTE são as divisas do encosto', () => {
    const fonte = readFileSync(`${__dirname}/../components/blueprint/PainelImportarDxf.tsx`, 'utf8');
    expect(fonte).toMatch(/const muros = [^;]*encostarMuroNaDivisa\(trechosDasCamadas\([^;]*camadasDoPapel\('MURO'\)[^;]*segmentosDoLote/);
    expect(fonte).toMatch(/const segmentosDoLote = useMemo\(/);
  });
});
