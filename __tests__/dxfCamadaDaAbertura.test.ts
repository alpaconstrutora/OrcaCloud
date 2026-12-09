/**
 * A CAMADA DA ABERTURA (Modelos de componentes, 09/12/2026). Pedido: "… estar disponíveis na importação e podermos
 * parear camadas e modelos". Para a tela parear "Porta 80" com o modelo, cada porta e janela reconhecida tem de dizer
 * de que camada veio: `camadas` (a do arco, a dos traços do símbolo). DXF sintético (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import { lerDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, paredesDasCamadas, tirarDuplicadas } from '../utils/dxfParaKernel';

type Par = [string, string];
type P = { x: number; y: number };
const LINE = (a: P, b: P, camada = 'PAREDE'): Par[] => [['0', 'LINE'], ['8', camada], ['10', String(a.x)], ['20', String(a.y)], ['11', String(b.x)], ['21', String(b.y)]];
const ARC = (c: P, r: number, a0: number, a1: number, camada = 'PORTAS'): Par[] => [['0', 'ARC'], ['8', camada], ['10', String(c.x)], ['20', String(c.y)], ['40', String(r)], ['50', String(a0)], ['51', String(a1)]];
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

/** Sala 4 × 3 m: porta de 80 (arco na camada "Porta 80") embaixo e janela de 1,20 (dois traços na camada "Janela J1") em cima. */
function sala(): string {
  const janela: Par[] = [-25, 25].flatMap((d) => LINE({ x: 1500, y: 3000 + d }, { x: 2700, y: 3000 + d }, 'Janela J1'));
  return dxfTexto([
    ...faces({ x: 0, y: 0 }, { x: 4000, y: 0 }, 150, [1000, 1800]),
    ...faces({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 150),
    ...faces({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 150, [1300, 2500]),
    ...faces({ x: 0, y: 3000 }, { x: 0, y: 0 }, 150),
    ...ARC({ x: 1000, y: 75 }, 800, 0, 90, 'Porta 80'),
    ...janela,
  ]);
}

describe('importar DXF · a camada de cada abertura', () => {
  it('a porta diz a camada do arco e a janela a dos traços do símbolo', () => {
    const leitura = lerDxf(sala());
    const paredes = tirarDuplicadas(paredesDasCamadas(leitura.segmentos, ['PAREDE'], 1)).paredes;
    const r = aberturasDoDxf(paredes, leitura, 1, ['PAREDE'], 2800, undefined, { janela: ['Janela J1'], porta: ['Porta 80'] });
    const aberturas = r.paredes.flatMap((p) => p.aberturas);
    const porta = aberturas.find((a) => a.kind === 'door');
    const janela = aberturas.find((a) => a.kind === 'window');
    expect(porta?.camadas).toEqual(['Porta 80']);
    expect(janela?.camadas).toEqual(['Janela J1']);
  });
});
