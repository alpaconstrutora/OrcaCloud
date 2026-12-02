/**
 * A HIERARQUIA DA ESQUADRIA (02/12/2026). Decisão do usuário: "considerar o nome que vem da importação.
 * Se vier escrito o motor fará uma porta. Caso não veja nada, então o motor criará" — e, para a linha
 * dupla na camada de porta sem bloco, "seguir o nome: porta de correr".
 *   1. nome do bloco → 2. papel da camada → 3. geometria (sem papéis).
 */
import { describe, expect, it } from 'vitest';
import type { SegmentoDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const parede = (ax: number, ay: number, bx: number, by: number, e = 150): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 15cm',
});
const traco = (camada: string, ax: number, ay: number, bx: number, by: number, bloco?: string) =>
  ({ camada, a: { x: ax, y: ay }, b: { x: bx, y: by }, ...(bloco ? { bloco } : {}) }) as SegmentoDxf;
const PAPEIS = { janela: ['JANELAS'], porta: ['PORTAS'] };
/** Parede de 0 a 6000 com um buraco de 2000 a 3200 (1,2 m) e os traços dados dentro dele, a ±40 do eixo. */
function noBuraco(camada: string, bloco?: string, papeis: typeof PAPEIS | 'sem' = PAPEIS) {
  const leitura = { segmentos: [traco(camada, 2000, 40, 3200, 40, bloco), traco(camada, 2000, -40, 3200, -40, bloco)], arcos: [] };
  const { paredes } = aberturasDoDxf([parede(0, 0, 2000, 0), parede(3200, 0, 6000, 0)], leitura, 1, 'Parede 15cm', 2800, undefined, papeis === 'sem' ? undefined : papeis);
  return paredes.flatMap((p) => p.aberturas.map((a) => ((a as { correr?: boolean }).correr ? 'correr' : a.kind)));
}

describe('hierarquia: 1. o nome do bloco', () => {
  it('"correr" escrito no bloco → porta de correr, qualquer que seja a camada', () => {
    expect(noBuraco('MOBILIARIO', 'PORTA DE CORRER 120')).toEqual(['correr']);
    expect(noBuraco('JANELAS', 'Correr 2 folhas')).toEqual(['correr']);
  });

  it('"janela" escrito no bloco → janela, mesmo na camada de porta', () => {
    expect(noBuraco('PORTAS', 'JANELA J4')).toEqual(['window']);
  });

  it('bloco cujo nome diz outra coisa (escada) não é esquadria, mesmo na camada de porta', () => {
    expect(noBuraco('PORTAS', 'escada2')).toEqual(['passage']);
  });

  it('bloco "porta" largo demais para uma folha (4 m), com a folha dentro da parede → porta de correr', () => {
    const leitura = { segmentos: [traco('MOBILIARIO', 1000, 30, 5000, 30, 'P12 - Porta'), traco('MOBILIARIO', 1000, -30, 5000, -30, 'P12 - Porta')], arcos: [] };
    const { paredes } = aberturasDoDxf([parede(0, 0, 1000, 0), parede(5000, 0, 6000, 0)], leitura, 1, 'Parede 15cm', 2800, undefined, PAPEIS);
    expect(paredes[0].aberturas.map((a) => [(a as { correr?: boolean }).correr ? 'correr' : a.kind, a.widthMm])).toEqual([['correr', 4000]]);
  });
});

describe('hierarquia: 2. o papel da camada', () => {
  it('camada marcada como Janela → janela', () => {
    expect(noBuraco('JANELAS')).toEqual(['window']);
  });

  it('linha dupla na camada marcada como Porta, sem bloco → porta de correr', () => {
    expect(noBuraco('PORTAS')).toEqual(['correr']);
  });

  it('⚠️ camada sem papel de esquadria (mobiliário, guarda-corpo) NÃO é janela — fica vão livre', () => {
    expect(noBuraco('MOBILIARIO')).toEqual(['passage']);
    expect(noBuraco('GUARDA CORPO')).toEqual(['passage']);
  });
});

describe('hierarquia: 3. sem papéis, a geometria de sempre', () => {
  it('qualquer linha dupla na parede conta como vidro', () => {
    expect(noBuraco('MOBILIARIO', undefined, 'sem')).toEqual(['window']);
  });
});

describe('o caixilho que virava parede ("colunetes")', () => {
  it('peça fina inteira dentro do corpo da parede emendada sai', () => {
    // A parede da janela em dois pedaços (0–300 e 1150–1450), e o caixilho de 60 mm pareado como "parede".
    const leitura = { segmentos: [traco('JANELAS', 300, 40, 1150, 40, 'JANELA J4'), traco('JANELAS', 300, -40, 1150, -40, 'JANELA J4')], arcos: [] };
    const { paredes } = aberturasDoDxf(
      [parede(0, 0, 300, 0), parede(1150, 0, 1450, 0), parede(300, 45, 1150, 45, 60)],
      leitura, 1, 'Parede 15cm', 2800, undefined, PAPEIS,
    );
    expect(paredes.map((p) => p.espessuraMm)).toEqual([150]);
    expect(paredes[0].aberturas.map((a) => a.kind)).toEqual(['window']);
  });
});

describe('hierarquia, item 18 (02/12/2026): a lista da prancha do tipo v2', () => {
  const PAPEIS_V2 = { janela: ['JANELAS'], porta: ['PORTAS', 'PORTA DE CORRER'] };
  const gerar = (segmentos: SegmentoDxf[]) => {
    const { paredes } = aberturasDoDxf([parede(0, 0, 2000, 0), parede(3200, 0, 6000, 0)], { segmentos, arcos: [] }, 1, 'Parede 15cm', 2800, undefined, PAPEIS_V2);
    return paredes.flatMap((p) => p.aberturas.map((a) => ((a as { correr?: boolean }).correr ? 'correr' : a.kind)));
  };

  it('"correr" no nome da CAMADA vence "porta" no nome do bloco ("PORTA - P1" na camada "PORTA DE CORRER")', () => {
    expect(gerar([traco('PORTA DE CORRER', 2000, 40, 3200, 40, 'PORTA - P1'), traco('PORTA DE CORRER', 2000, -40, 3200, -40, 'PORTA - P1')])).toEqual(['correr']);
  });

  it('porta de correr escrita com UMA linha só cobrindo o vão', () => {
    expect(gerar([traco('PORTA DE CORRER', 2000, 0, 3200, 0)])).toEqual(['correr']);
  });

  it('⚠️ um traço solto de bloco de janela (vizinha) não faz janela: tem de cobrir metade do vão', () => {
    expect(gerar([traco('JANELAS', 2000, 40, 2300, 40, 'JANELA J8')])).toEqual(['passage']);
  });

  it('⚠️ folha de bloco de porta encostando na ponta do vão, mas do tamanho de OUTRA porta, não faz porta', () => {
    // Perpendicular, saindo do batente (x=2000), com 400 mm — o vão tem 1200.
    expect(gerar([traco('PORTAS', 2000, 0, 2000, 400, 'PORTA - P7 (2)')])).toEqual(['passage']);
    // Com o tamanho do vão, é a folha aberta desta porta.
    expect(gerar([traco('PORTAS', 2000, 0, 2000, 1200, 'PORTA-120')])).toEqual(['door']);
  });
});
