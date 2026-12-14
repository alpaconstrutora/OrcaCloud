/**
 * COLUNETE (02/12/2026): o retângulo de uns centímetros na camada de parede entre a porta e a parede
 * que passa, fino demais para parear. Itens da lista do usuário na prancha do tipo: "colunete da PT54 e
 * PT53 não estão conectados na parede; PT51 e PT19 com colunete com dimensões erradas; PT15, PT59 e PT41
 * não foi gerado colunete" — e o toco solto da PT9.
 */
import { describe, expect, it } from 'vitest';
import { lerDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, HIPOTESES_ESQUADRIAS_PADRAO, paredesDoDxf, tirarDuplicadas, type ParedeDoDxf } from '../utils/dxfParaKernel';

type Par = [string, string];
const LINE = (x1: number, y1: number, x2: number, y2: number, camada = 'PAREDE'): Par[] => [['0', 'LINE'], ['8', camada], ['10', String(x1)], ['20', String(y1)], ['11', String(x2)], ['21', String(y2)]];
const ARC = (cx: number, cy: number, r: number, a0: number, a1: number, camada = 'PORTAS'): Par[] => [['0', 'ARC'], ['8', camada], ['10', String(cx)], ['20', String(cy)], ['40', String(r)], ['50', String(a0)], ['51', String(a1)]];
function dxfTexto(entidades: Par[]): string {
  const pares: Par[] = [['0', 'SECTION'], ['2', 'HEADER'], ['9', '$INSUNITS'], ['70', '4'], ['0', 'ENDSEC'], ['0', 'SECTION'], ['2', 'ENTITIES'], ...entidades, ['0', 'ENDSEC'], ['0', 'EOF']];
  return pares.flatMap(([c, v]) => [c, v]).join('\n');
}
function reconhecer(entidades: Par[]) {
  const leitura = lerDxf(dxfTexto(entidades));
  const paredes = tirarDuplicadas(paredesDoDxf(leitura.segmentos.filter((s) => s.camada === 'PAREDE'), 1)).paredes;
  return aberturasDoDxf(paredes, leitura, 1, 'PAREDE', 2800, HIPOTESES_ESQUADRIAS_PADRAO);
}
/** Parede horizontal de eixo y=0, 150 de espessura, de x=−2000 a 3000. */
const PASSANTE = [...LINE(-2000, -75, 3000, -75), ...LINE(-2000, 75, 3000, 75)];
/** Parede vertical de eixo x=1000, do batente da porta (y=925) para cima. */
const DA_PORTA = [...LINE(925, 925, 925, 3000), ...LINE(1075, 925, 1075, 3000)];
const vertical = (paredes: { a: { x: number; y: number }; b: { x: number; y: number } }[]) => paredes.find((p) => Math.abs(p.a.x - 1000) <= 1 && Math.abs(p.b.x - 1000) <= 1)!;
const parede = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'PAREDE',
});

describe('colunete', () => {
  it('NA PONTA: a porta encosta no colunete e a parede dela vai até o eixo da que passa (PT54, PT15, PT59, PT41)', () => {
    // Dobradiça no batente (1000, 925), folha fechando para baixo até y=125: entre ela e a face da
    // passante (y=75) fica o colunete de 5 cm, que não pareia. A porta no canto (P2.40) estica a parede
    // até a folha — e a ponta ficava ali, solta, a 12,5 cm do eixo.
    const { paredes } = reconhecer([...PASSANTE, ...DA_PORTA, ...ARC(1000, 925, 800, 270, 360)]);
    const v = vertical(paredes);
    expect(Math.min(v.a.y, v.b.y)).toBe(0);
    expect(Math.max(v.a.y, v.b.y)).toBe(3000);
    // A porta continua onde estava: de y=125 a 925 — os 12,5 cm até o eixo são o colunete.
    expect(v.aberturas).toHaveLength(1);
    const ab = v.aberturas[0];
    const ini = v.a.y < v.b.y ? v.a.y + ab.offsetMm : v.a.y - ab.offsetMm - ab.widthMm;
    expect([ab.kind, ini, ab.widthMm]).toEqual(['door', 125, 800]);
  });

  it('sem abertura encostada, a ponta solta perto da perpendicular NÃO estica', () => {
    const { paredes } = aberturasDoDxf([parede(-2000, 0, 3000, 0, 150), parede(1000, 125, 1000, 3000, 150)], { segmentos: [], arcos: [] }, 1, 'PAREDE', 2800);
    expect(Math.min(vertical(paredes).a.y, vertical(paredes).b.y)).toBe(125);
  });

  it('DENTRO DO BURACO: a porta para na tampa do colunete em vez de comê-lo (PT51, PT19)', () => {
    // Parede horizontal com buraco de x=1000 a 1850; colunete de 5 cm de 1800 a 1850; folha de 800 com
    // dobradiça em x=1000.
    const { paredes } = reconhecer([
      ...LINE(0, -75, 1000, -75), ...LINE(0, 75, 1000, 75), ...LINE(1000, -75, 1000, 75),
      ...LINE(1850, -75, 4000, -75), ...LINE(1850, 75, 4000, 75), ...LINE(1850, -75, 1850, 75),
      ...LINE(1800, -75, 1800, 75),
      ...ARC(1000, 0, 800, 0, 90),
    ]);
    const h = paredes.find((p) => Math.abs(p.a.y) <= 1 && Math.abs(p.b.y) <= 1)!;
    expect(h.comprimentoMm).toBe(4000);
    expect(h.aberturas).toHaveLength(1);
    const ab = h.aberturas[0];
    const ini = h.a.x < h.b.x ? h.a.x + ab.offsetMm : h.a.x - ab.offsetMm - ab.widthMm;
    expect([ab.kind, ini, ab.widthMm]).toEqual(['door', 1000, 800]);
  });

  it('o toco miúdo inteiro dentro do corpo de outra parede sai (PT9: 10 × 10 cm saindo 2,5 cm da face)', () => {
    const { paredes } = aberturasDoDxf([parede(0, -3000, 0, 3000, 150), parede(-100, 0, 0, 0, 100)], { segmentos: [], arcos: [] }, 1, 'PAREDE', 2800);
    expect(paredes).toHaveLength(1);
    expect(paredes[0].espessuraMm).toBe(150);
  });
});


describe('porta ENTRE DOIS COLUNETES, fora da linha da parede de cima (a porta de 86 cm do tipo v2, 04/12/2026)', () => {
  // As paredes que a prancha do tipo v2 produz ali (medidas no recorte, origem no meio da porta): a de 20 cm desce
  // até y=499 (um lado do colunete de cima está na camada dela), a de cima (15 cm, eixo y=574), a de baixo (15 cm,
  // eixo y=−576) e uma vertical à direita. A porta fica na linha x=−71…79 (15 cm), entre dois colunetes de 5 cm —
  // um pendurado na de cima (y=449…499), outro em pé na de baixo (y=−501…−451): vão de 90 cm. O arco do bloco tem
  // raio 858 e o centro deslocado 4 cm da quina. A ponta da de 20 cm (y=499) fica a 5 cm de onde a folha fecha
  // (y=450): a porta no canto a tomava como a parede da porta e a esticava até a de baixo.
  const camadas = ['Parede 15cm', 'Parede 20cm'];
  const pd = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
    a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: e === 200 ? 'Parede 20cm' : 'Parede 15cm',
  });
  const seg = (x1: number, y1: number, x2: number, y2: number, camada = 'Parede 15cm') => ({ camada, a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
  const importar = () =>
    aberturasDoDxf(
      [pd(179, 499, 179, 2694, 200), pd(-271, -576, 1204, -576, 150), pd(-1271, 574, 179, 574, 150), pd(1204, -576, 1204, 799, 150)],
      {
        segmentos: [
          seg(-71, 449, 79, 449), seg(-71, 449, -71, 499), seg(79, 449, 79, 499, 'Parede 20cm'),
          seg(-71, -451, 79, -451), seg(-71, -501, -71, -451), seg(79, -501, 79, -451),
        ],
        arcos: [{ camada: 'PORTAS', centro: { x: 121, y: -408 }, raio: 858, anguloInicial: 0, anguloFinal: 90 }],
      },
      1,
      camadas,
      2800,
      HIPOTESES_ESQUADRIAS_PADRAO,
    );

  it('nasce a parede de 15 cm na linha dos colunetes, com a porta de 90 cm de colunete a colunete', () => {
    const { paredes } = importar();
    const comPorta = paredes.filter((p) => p.aberturas.some((a) => a.kind === 'door'));
    expect(comPorta).toHaveLength(1);
    const w = comPorta[0];
    expect([Math.round(w.a.x), Math.round(w.b.x), w.espessuraMm]).toEqual([4, 4, 150]);
    expect([Math.min(w.a.y, w.b.y), Math.max(w.a.y, w.b.y)]).toEqual([-576, 574]);
    const ab = w.aberturas[0];
    const ini = w.a.y < w.b.y ? w.a.y + ab.offsetMm : w.a.y - ab.offsetMm - ab.widthMm;
    expect([ini, ab.widthMm]).toEqual([-451, 900]);
  });

  it('a parede de 20 cm de cima NÃO é esticada até a de baixo', () => {
    const { paredes } = importar();
    const vinte = paredes.find((p) => p.espessuraMm === 200)!;
    expect(Math.min(vinte.a.y, vinte.b.y)).toBeGreaterThanOrEqual(499);
  });
});

describe('porta entre colunetes com a TAMPA de um toco em linha (tipo, 14/12/2026)', () => {
  // O recorte do `tipo-limpa.dxf` (origem no meio da porta): um toco de 15 cm em linha com a porta, de x=−924 (eixo da
  // vertical da esquerda) a −349 — a tampa dele —, e um colunete de 5 cm de 351 a 401, encostado na vertical de 20 cm
  // (eixo x=501). Vão de 70 cm de tampa a tampa. A parede ATRÁS da tampa do toco é o próprio toco, em linha com a
  // porta: a busca só aceitava parede atravessada, e a porta só nascia porque o pareamento também lia o toco "em pé"
  // (500 × 150, pelas tampas). Sem esse fantasma a porta caía na linha de soleira da camada PORTAS (−299): 65 cm.
  const camadas = ['Parede 15cm', 'Parede 20cm'];
  const pd = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
    a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: e === 200 ? 'Parede 20cm' : 'Parede 15cm',
  });
  const seg = (x1: number, y1: number, x2: number, y2: number, camada = 'Parede 15cm') => ({ camada, a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });

  it('a porta vai de tampa a tampa (70 cm) e o toco é esticado até a parede de trás do colunete', () => {
    const { paredes } = aberturasDoDxf(
      [pd(-924, -79, -924, 2591, 150), pd(-924, -4, -349, -4, 150), pd(501, -1054, 501, 2591, 200), pd(-3699, -1054, 501, -1054, 150)],
      {
        segmentos: [
          seg(-849, -79, -349, -79), seg(-849, 71, -349, 71), seg(-349, 71, -349, -79),
          seg(351, -79, 401, -79), seg(351, -79, 351, 71), seg(401, 71, 351, 71),
          seg(-299, -79, 401, -79, 'PORTAS'),
          seg(357, 871, 357, 71, 'PORTAS'), seg(357, 71, 401, 71, 'PORTAS'), seg(401, 71, 401, 871, 'PORTAS'), seg(401, 871, 357, 871, 'PORTAS'),
        ],
        arcos: [{ camada: 'PORTAS', centro: { x: 447, y: 129 }, raio: 748, anguloInicial: 96.86299018631713, anguloFinal: 184.412095582607 }],
      },
      1,
      camadas,
      2800,
      HIPOTESES_ESQUADRIAS_PADRAO,
    );
    const comPorta = paredes.filter((p) => p.aberturas.some((a) => a.kind === 'door'));
    expect(comPorta).toHaveLength(1);
    const w = comPorta[0];
    expect([Math.min(w.a.x, w.b.x), Math.max(w.a.x, w.b.x), w.a.y, w.b.y]).toEqual([-924, 501, -4, -4]);
    const ab = w.aberturas.find((a) => a.kind === 'door')!;
    const ini = Math.min(w.a.x, w.b.x) + ab.offsetMm;
    expect([ini, ab.widthMm]).toEqual([-349, 700]);
  });
});

describe('porta no canto com a FOLHA desenhada: a largura é a da folha (o vão), não a do arco (tipo v2, 04/12/2026)', () => {
  // A mesma família de bloco: folha de 90 cm desenhada aberta (retângulo de 900 × 50), arco de raio 858 com o centro
  // 4 cm fora da quina. Parede vertical (eixo x=0, 15 cm) parando no batente em y=−429; a de 20 cm passa em cima
  // (faces y=471/671): vão de 90 cm até a face. A porta no canto tirava a largura do raio (85,7).
  const pd = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
    a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: e === 200 ? 'Parede 20cm' : 'Parede 15cm',
  });
  const seg = (x1: number, y1: number, x2: number, y2: number, camada = 'PORTAS') => ({ camada, a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
  const importar = (folha: 'desta' | 'nenhuma' | 'da vizinha') =>
    aberturasDoDxf(
      [pd(0, -3999, 0, -429, 150), pd(-1150, 571, 4445, 571, 200)],
      {
        segmentos: [
          seg(75, -429, -75, -429, 'Parede 15cm'),
          ...(folha === 'desta' ? [seg(75, 421, 975, 421), seg(975, 421, 975, 471), seg(975, 471, 75, 471), seg(75, 471, 75, 421)] : []),
          // A folha de 90 de OUTRA porta, com a dobradiça a 4 cm desta, aberta para o outro lado (revisão de 04/12).
          ...(folha === 'da vizinha' ? [seg(75, 421, -825, 421), seg(-825, 421, -825, 471), seg(-825, 471, 75, 471), seg(75, 471, 75, 421)] : []),
        ],
        arcos: [{ camada: 'PORTAS', centro: { x: 117, y: 428 }, raio: 858, anguloInicial: 270, anguloFinal: 360 }],
      },
      1,
      ['Parede 15cm', 'Parede 20cm'],
      2800,
      HIPOTESES_ESQUADRIAS_PADRAO,
      { janela: [], porta: ['PORTAS'] },
    );
  const portaVertical = (r: ReturnType<typeof importar>) => r.paredes.find((p) => Math.abs(p.a.x) <= 1 && Math.abs(p.b.x) <= 1)!.aberturas.find((a) => a.kind === 'door')!;

  it('folha de 90 desenhada, vão de 90: a porta tem 90', () => {
    expect(portaVertical(importar('desta')).widthMm).toBe(900);
  });

  it('sem a folha desenhada, o arco (como sempre)', () => {
    expect(portaVertical(importar('nenhuma')).widthMm).toBe(858);
  });

  it('a folha de OUTRA porta perto da dobradiça, para o outro lado, não vale: o arco', () => {
    expect(portaVertical(importar('da vizinha')).widthMm).toBe(858);
  });
});
