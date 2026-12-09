/**
 * ESQUADREJAR NA IMPORTAÇÃO DXF/DWG (09/12/2026). Sala 4 × 3 m desenhada em CAD com a parede da direita 2° torta e
 * uma porta de 80 cm nela. Com "Esquadrejar", as quatro paredes saem no esquadro, os cantos fecham e a porta continua
 * na parede; com "Manter como no arquivo", o resultado é o de sempre. DXF sintético (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import { lerDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, paredesDasCamadas, tirarDuplicadas } from '../utils/dxfParaKernel';

type Par = [string, string];
type P = { x: number; y: number };
const LINE = (a: P, b: P, camada = 'PAREDE'): Par[] => [['0', 'LINE'], ['8', camada], ['10', String(a.x)], ['20', String(a.y)], ['11', String(b.x)], ['21', String(b.y)]];
const ARC = (c: P, r: number, a0: number, a1: number): Par[] => [['0', 'ARC'], ['8', 'PORTAS'], ['10', String(c.x)], ['20', String(c.y)], ['40', String(r)], ['50', String(a0)], ['51', String(a1)]];
const dxfTexto = (entidades: Par[]) =>
  ([['0', 'SECTION'], ['2', 'HEADER'], ['9', '$INSUNITS'], ['70', '4'], ['0', 'ENDSEC'], ['0', 'SECTION'], ['2', 'ENTITIES'], ...entidades, ['0', 'ENDSEC'], ['0', 'EOF']] as Par[])
    .flatMap(([c, v]) => [c, v])
    .join('\n');

/** As duas faces de uma parede de eixo a→b, interrompidas no vão [s0, s1] (distância ao longo do eixo), com os batentes. */
function faces(a: P, b: P, esp: number, vao?: [number, number]): Par[] {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const n = { x: -u.y, y: u.x };
  const em = (s: number, lado: number): P => ({ x: a.x + u.x * s + n.x * lado * (esp / 2), y: a.y + u.y * s + n.y * lado * (esp / 2) });
  const trechos: [number, number][] = vao ? [[0, vao[0]], [vao[1], L]] : [[0, L]];
  const pares: Par[] = trechos.flatMap(([s0, s1]) => [...LINE(em(s0, 1), em(s1, 1)), ...LINE(em(s0, -1), em(s1, -1))]);
  if (vao) for (const s of vao) pares.push(...LINE(em(s, 1), em(s, -1)));
  return pares;
}

const DX = Math.round(3000 * Math.tan((2 * Math.PI) / 180)); // 105 mm: a ponta de cima da parede da direita
function salaComPortaNaParedeTorta(): string {
  const A = { x: 4000, y: 0 };
  const B = { x: 4000 + DX, y: 3000 };
  const L = Math.hypot(B.x - A.x, B.y - A.y);
  const u = { x: (B.x - A.x) / L, y: (B.y - A.y) / L };
  const n = { x: -u.y, y: u.x }; // aponta para dentro da sala
  // Dobradiça na face de dentro, no começo do vão; a folha abre para dentro e o arco varre até a outra ombreira.
  const dobradica = { x: A.x + u.x * 1000 + n.x * 75, y: A.y + u.y * 1000 + n.y * 75 };
  const angU = (Math.atan2(u.y, u.x) * 180) / Math.PI;
  return dxfTexto([
    ...faces({ x: 0, y: 0 }, A, 150),
    ...faces(A, B, 150, [1000, 1800]),
    ...faces(B, { x: 0, y: 3000 }, 150),
    ...faces({ x: 0, y: 3000 }, { x: 0, y: 0 }, 150),
    ...ARC(dobradica, 800, angU, angU + 90),
  ]);
}

function importar(esquadrejarGraus?: number) {
  const leitura = lerDxf(salaComPortaNaParedeTorta());
  const paredes = tirarDuplicadas(paredesDasCamadas(leitura.segmentos, ['PAREDE'], 1)).paredes;
  return aberturasDoDxf(paredes, leitura, 1, ['PAREDE'], 2800, undefined, { janela: [], porta: ['PORTAS'] }, esquadrejarGraus ? { esquadrejarGraus } : undefined);
}
const daDireita = (ps: ReturnType<typeof importar>['paredes']) => ps.filter((p) => Math.min(p.a.x, p.b.x) > 3000);

describe('importar DXF · esquadrejar (09/12/2026)', () => {
  it('sem esquadrejar: a parede da direita entra torta, como no arquivo, e com a porta', () => {
    const r = importar();
    const [dir] = daDireita(r.paredes);
    expect(Math.abs(dir.b.x - dir.a.x)).toBeGreaterThan(90);
    expect(dir.aberturas.filter((ab) => ab.kind === 'door')).toHaveLength(1);
    expect(r.esquadro).toBeUndefined();
  });

  it('esquadrejando: as quatro paredes no esquadro, cantos fechados e a porta de 80 cm continua na parede', () => {
    const r = importar(3);
    expect(r.esquadro).toEqual({ esquadrejadas: 1, foraDoLimite: 0 });
    for (const p of r.paredes) expect(Math.min(Math.abs(p.b.x - p.a.x), Math.abs(p.b.y - p.a.y))).toBeLessThanOrEqual(1);
    expect(r.resumo.pontasSoltas).toBe(0);
    const [dir] = daDireita(r.paredes);
    const portas = dir.aberturas.filter((ab) => ab.kind === 'door');
    expect(portas).toHaveLength(1);
    expect(Math.abs(portas[0].widthMm - 800)).toBeLessThanOrEqual(5);
    expect(portas[0].offsetMm + portas[0].widthMm).toBeLessThanOrEqual(dir.comprimentoMm);
  });

  it('limite menor que a torção: nada muda e a parede é contada como fora do limite', () => {
    const r = importar(1);
    expect(r.esquadro).toEqual({ esquadrejadas: 0, foraDoLimite: 1 });
    expect(r.paredes).toEqual(importar().paredes);
  });
});
