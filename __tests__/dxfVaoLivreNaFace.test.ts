/**
 * VÃO LIVRE ENTRE A PONTA DA PAREDE E A FACE DA QUE PASSA (04/12/2026, tipo v3 — print "Vão 1 · 2,10 m").
 * A parede de 15 cm termina, com tampa, a 95 cm de cada face da de 20 cm que passa, sem nenhum símbolo no
 * buraco. A importação deixava as duas pontas soltas e o editor sugeria um "vão" de 2,10 m atravessando a
 * parede de 20 cm. Decisão do usuário: são vãos livres. Geometria da planta real (relativa ao eixo da de 20).
 */
import { describe, expect, it } from 'vitest';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const pd = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: e === 150 ? 'Parede 15cm' : 'Parede 20cm',
});
const sg = (x1: number, y1: number, x2: number, y2: number, camada: string) => ({ camada, a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
const importar = (paredes: ParedeDoDxf[], segmentos: ReturnType<typeof sg>[]) =>
  aberturasDoDxf(paredes, { segmentos, arcos: [] }, 1, ['Parede 15cm', 'Parede 20cm'], 2800, undefined, { janela: ['JANELAS'], porta: ['PORTAS'] }).paredes;

const PAREDES = () => [pd(-3000, 0, 3000, 0, 200), pd(0, 1050, 0, 3000, 150), pd(0, -1050, 0, -3000, 150)];
const TAMPAS = [sg(-75, 1050, 75, 1050, 'Parede 15cm'), sg(75, -1050, -75, -1050, 'Parede 15cm')];
const vaos = (ps: ReturnType<typeof importar>) => ps.flatMap((p) => p.aberturas.map((a) => [a.kind, a.widthMm])).sort();

describe('vão livre entre a ponta (com tampa) e a face da parede que passa', () => {
  it('as duas aberturas de 95 cm viram vão livre, e as paredes de 15 cm chegam ao eixo da de 20', () => {
    const ps = importar(PAREDES(), TAMPAS);
    expect(vaos(ps)).toEqual([['passage', 950], ['passage', 950]]);
    const verticais = ps.filter((p) => p.espessuraMm === 150);
    for (const v of verticais) expect(Math.min(Math.abs(v.a.y), Math.abs(v.b.y))).toBeLessThanOrEqual(5);
  });

  it('sem tampa na ponta (a parede não termina ali no desenho) não inventa vão', () => {
    expect(vaos(importar(PAREDES(), []))).toEqual([]);
  });

  it('buraco maior que 1,50 m não é vão livre de ponta', () => {
    const ps = importar([pd(-3000, 0, 3000, 0, 200), pd(0, 1700, 0, 4000, 150)], [sg(-75, 1700, 75, 1700, 'Parede 15cm')]);
    expect(vaos(ps)).toEqual([]);
  });

  it('buraco menor que 60 cm (ninguém passa) não é vão livre — a peça de 255 mm da empresa deixava 47 cm', () => {
    const ps = importar([pd(-3000, 0, 3000, 0, 200), pd(0, 570, 0, 3000, 150)], [sg(-75, 570, 75, 570, 'Parede 15cm')]);
    expect(vaos(ps)).toEqual([]);
  });

  it('parede ALINHADA de outra espessura à frente também deixa vão livre (05/12, conferido na prefeitura)', () => {
    // A linha de parede que muda de 20 para 15 cm com o buraco da porta no meio: na prefeitura (sem porta
    // desenhada) são 3 vãos de 900 e 2 de 1260. Restringir à perpendicular os apagava.
    const ps = importar([pd(0, 200, 0, -3000, 200), pd(0, 1050, 0, 3000, 150)], [sg(-75, 1050, 75, 1050, 'Parede 15cm')]);
    expect(vaos(ps)).toEqual([['passage', 850]]);
  });

  it('com o símbolo de janela no buraco continua sendo janela', () => {
    const janela = [sg(-75, 100, -75, 1050, 'JANELAS'), sg(75, 100, 75, 1050, 'JANELAS'), sg(0, 100, 0, 1050, 'JANELAS')];
    const ps = importar([pd(-3000, 0, 3000, 0, 200), pd(0, 1050, 0, 3000, 150)], [sg(-75, 1050, 75, 1050, 'Parede 15cm'), ...janela]);
    expect(vaos(ps)).toEqual([['window', 950]]);
  });
});

// 15/12/2026, caso real (Garden, "tipo limpa tipos.dwg"): a lateral de 10 cm da bancada da varanda — 60 cm, com tampa,
// saindo da parede de 20 da fachada — virava parede esticada até o outro lado da varanda com um "vão livre" de 1,0 m.
// Uma ponta só vira vão livre quando a parede é MAIS COMPRIDA que o vão que ela abriria.
describe('vão livre na face: a lateral da BANCADA não é batente (15/12/2026)', () => {
  // Caso real Garden: a bancada da varanda entre duas laterais de 10 cm (70 cm de fundo, 60 de largura), a frente
  // dela na camada MOBILIARIO ligando as duas pontas; a 1,01 m, a parede da fachada. A lateral, tampada, virava
  // parede esticada até a fachada com um vão livre de 1 m atravessando a varanda.
  const dez = (ax: number, ay: number, bx: number, by: number) => ({ ...pd(ax, ay, bx, by, 100), camada: 'Parede 10 cm' });
  const paredes = () => [pd(-3000, 0, 3000, 0, 200), dez(0, 0, 0, 700), dez(600, 0, 600, 700), pd(-3000, 1811, 3000, 1811, 200)];
  const tampas = [sg(-50, 700, 50, 700, 'Parede 10 cm'), sg(550, 700, 650, 700, 'Parede 10 cm')];
  const imp = (ps: ParedeDoDxf[], extra: ReturnType<typeof sg>[]) =>
    aberturasDoDxf(ps, { segmentos: [...tampas, ...extra], arcos: [] }, 1, ['Parede 10 cm', 'Parede 15cm', 'Parede 20cm'], 2800, undefined, { janela: ['JANELAS'], porta: ['PORTAS'] }).paredes;
  const laterais = (ps: ReturnType<typeof imp>) => ps.filter((p) => p.espessuraMm === 100).map((p) => Math.max(p.a.y, p.b.y));

  it('com a frente da bancada fechando entre as duas laterais, elas ficam como estão — sem vão e sem esticar', () => {
    const ps = imp(paredes(), [sg(50, 700, 550, 700, 'MOBILIARIO')]);
    expect(vaos(ps)).toEqual([]);
    expect(laterais(ps)).toEqual([700, 700]);
  });

  it('a frente fecha no canto de FORA de um L (a caixa ao lado da bancada do Garden): também é bancada', () => {
    // A outra lateral é um L: sobe até 650 e dobra para a direita — o canto de fora fica em (550, 700).
    const ps = imp([pd(-3000, 0, 3000, 0, 200), dez(0, 0, 0, 700), dez(600, 0, 600, 650), dez(600, 650, 900, 650), pd(-3000, 1811, 3000, 1811, 200)], [sg(50, 700, 550, 700, 'MOBILIARIO')]);
    expect(vaos(ps)).toEqual([]);
    expect(Math.max(...ps.filter((p) => p.espessuraMm === 100 && p.a.x === 0).map((p) => Math.max(p.a.y, p.b.y)))).toBe(700);
  });

  it('sem a frente da bancada, cada ponta tampada segue virando vão livre até a fachada', () => {
    expect(vaos(imp(paredes(), []))).toEqual([['passage', 1011], ['passage', 1011]]);
  });

  it('a frente de um balcão comprido (3,7 m, a lavanderia do tipo) que só passa pela ponta não tira o vão', () => {
    const ps = imp([pd(-3000, 0, 3000, 0, 200), dez(0, 0, 0, 700), pd(-3000, 1811, 3000, 1811, 200)], [sg(-50, 700, -3750, 700, 'MOBILIARIO')]);
    expect(vaos(ps)).toEqual([['passage', 1011]]);
  });
});

// 15/12/2026, caso real (Garden): as 8 portas das camadas "Porta de Deslizar" e "PORTA DE CORRER" estão desenhadas
// ABERTAS — a folha de 5 cm estacionada sobre a parede, ao lado do vão, cobrindo ~20% dele. O reconhecimento pedia
// traços cobrindo ≥ 60% do vão: nenhuma virou porta. Geometria medida no DXF (folha de 70, vão de 664).
describe('porta de correr com a folha ESTACIONADA ao lado do vão (15/12/2026)', () => {
  const paredes = () => [pd(-3000, 0, 0, 0, 150), pd(764, -3000, 764, 3000, 200)];
  const tampa = sg(0, -75, 0, 75, 'Parede 15cm');
  const folha = (x0: number, x1: number, camada = 'Porta de Deslizar') => [sg(x0, -121, x1, -121, camada), sg(x1, -121, x1, -71, camada), sg(x1, -71, x0, -71, camada), sg(x0, -71, x0, -121, camada)];
  const imp = (segmentos: ReturnType<typeof sg>[]) =>
    aberturasDoDxf(paredes(), { segmentos, arcos: [] }, 1, ['Parede 15cm', 'Parede 20cm'], 2800, undefined, { janela: ['JANELAS'], porta: ['Porta de Deslizar', 'PORTA DE CORRER'] });

  it('a folha de 70 estacionada sobre a parede, saindo 14 cm no vão, vira porta de correr com a largura do vão', () => {
    const r = imp([tampa, ...folha(-556, 144)]);
    const portas = r.paredes.flatMap((p) => p.aberturas);
    expect(portas).toHaveLength(1);
    expect(portas[0]).toMatchObject({ kind: 'door', correr: true, widthMm: 664 });
    expect(r.resumo.correr).toBe(1);
  });

  it('camada "PORTA DE CORRER", folha de 90 inteira sobre a parede, encostada na ponta', () => {
    const r = imp([tampa, ...folha(-900, 0, 'PORTA DE CORRER')]);
    expect(r.paredes.flatMap((p) => p.aberturas)).toEqual([expect.objectContaining({ kind: 'door', correr: true, widthMm: 664 })]);
  });

  it('folha muito menor que o vão (metade) não é a porta dele', () => {
    const r = imp([tampa, ...folha(-300, 30)]);
    expect(r.paredes.flatMap((p) => p.aberturas).filter((a) => (a as { correr?: boolean }).correr)).toEqual([]);
  });
});

describe('porta de correr com a folha ESTACIONADA entre duas paredes alinhadas (15/12/2026)', () => {
  // O buraco de 700 entre dois trechos da mesma reta (a emenda), a folha parada sobre um deles.
  const paredes = () => [pd(-3000, 0, 0, 0, 150), pd(700, 0, 3000, 0, 150)];
  const folha = (x0: number, x1: number, camada = 'Porta de Deslizar') => [sg(x0, -121, x1, -121, camada), sg(x1, -121, x1, -71, camada), sg(x1, -71, x0, -71, camada), sg(x0, -71, x0, -121, camada)];
  const imp = (segmentos: ReturnType<typeof sg>[]) =>
    aberturasDoDxf(paredes(), { segmentos, arcos: [] }, 1, ['Parede 15cm', 'Parede 20cm'], 2800, undefined, { janela: ['JANELAS'], porta: ['Porta de Deslizar', 'PORTA DE CORRER'] });
  const correr = (r: ReturnType<typeof imp>) => r.paredes.flatMap((p) => p.aberturas).filter((a) => (a as { correr?: boolean }).correr).map((a) => a.widthMm);

  it('folha de 70 sobre o trecho da esquerda, entrando 27 cm no vão: porta de correr de 700', () => {
    expect(correr(imp(folha(-433, 267)))).toEqual([700]);
  });

  it('folha de 90 (camada PORTA DE CORRER) sobre o trecho da DIREITA, encostada na ponta: porta de correr de 700', () => {
    expect(correr(imp(folha(700, 1600, 'PORTA DE CORRER')))).toEqual([700]);
  });

  it('folha de 33 cm (metade do vão) não é a porta dele', () => {
    expect(correr(imp(folha(-300, 30)))).toEqual([]);
  });

  it('folha estacionada longe da ponta (começa 40 cm antes e para 10 cm antes) não é a porta dele', () => {
    expect(correr(imp(folha(-800, -100)))).toEqual([]);
  });
});
