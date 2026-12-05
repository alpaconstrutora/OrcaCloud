/**
 * O MESMO GUARDA-CORPO IMPORTADO 2–3 VEZES (05/12/2026, achado ao investigar "onde existe guarda corpo o
 * ambiente não está sendo criado"). Nas plantas reais o guarda-corpo é desenhado com 3–4 linhas (corrimão de
 * 30 mm dentro de uma faixa de 150–200 mm, ou dois perfis de 50 mm a 100 mm um do outro); a leitura por par
 * de linhas fazia um trecho de cada par e de cada linha solta — o tipo-limpa v3 tinha 27 trechos para 12
 * guarda-corpos, e o quantitativo comprava os metros 2–3 vezes.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lerDxf } from '../utils/dxfLeitor';
import { juntarTrechosParalelos, trechosDasCamadas, type TrechoDaCamada } from '../utils/dxfParaKernel';

const t = (ax: number, ay: number, bx: number, by: number, espessuraMm: number | null = null): TrechoDaCamada => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm, camada: 'GUARDA CORPO' });

describe('juntarTrechosParalelos', () => {
  it('corrimão de 30 no meio de duas linhas soltas a ±100: um guarda-corpo, no meio, com a faixa inteira', () => {
    expect(juntarTrechosParalelos([t(0, 0, 4000, 0, 30), t(0, 100, 4000, 100), t(0, -100, 4000, -100)], 200)).toEqual([t(0, 0, 4000, 0, 200)]);
  });

  it('par de 30 dentro de par de 150, no mesmo eixo: um', () => {
    expect(juntarTrechosParalelos([t(0, 0, 0, 5000, 30), t(0, 0, 0, 5000, 150)], 200)).toEqual([t(0, 0, 0, 5000, 150)]);
  });

  it('dois perfis de 50 a 100 mm um do outro: um, no meio da faixa', () => {
    expect(juntarTrechosParalelos([t(0, 0, 5750, 0, 50), t(0, 100, 5750, 100, 50)], 200)).toEqual([t(0, 50, 5750, 50, 150)]);
  });

  it('não junta: paralelos longe, em sequência (sem sobrepor) e perpendiculares', () => {
    const longe = [t(0, 0, 4000, 0, 30), t(0, 1000, 4000, 1000, 30)];
    expect(juntarTrechosParalelos(longe, 200)).toHaveLength(2);
    const emSequencia = [t(0, 0, 2000, 0, 30), t(2100, 0, 4000, 0, 30)];
    expect(juntarTrechosParalelos(emSequencia, 200)).toHaveLength(2);
    const emL = [t(0, 0, 2000, 0, 30), t(2000, 0, 2000, 2000, 30)];
    expect(juntarTrechosParalelos(emL, 200)).toHaveLength(2);
  });

  it('sobreposição parcial pequena (canto que encosta) não junta', () => {
    expect(juntarTrechosParalelos([t(0, 0, 4000, 0, 30), t(3900, 50, 8000, 50, 30)], 200)).toHaveLength(2);
  });
});

const PASTA = process.env.DXF_REFERENCIAS ?? 'C:/D/ORÇACLOUD/referencias-dxf';
const TIPO_V3 = `${PASTA}/tipo-limpa-v3-portas-de-correr.dxf`;
describe.skipIf(!existsSync(TIPO_V3))('planta real (só nesta máquina)', () => {
  it('tipo-limpa v3: os 27 trechos da camada GUARDA CORPO são 12 guarda-corpos', () => {
    const l = lerDxf(readFileSync(TIPO_V3, 'utf8'));
    const brutos = trechosDasCamadas(l.segmentos, ['GUARDA CORPO'], 1000, { espessuraMinMm: 20, espessuraMaxMm: 200 });
    expect(brutos).toHaveLength(27);
    expect(juntarTrechosParalelos(brutos, 200)).toHaveLength(12);
  });
});
