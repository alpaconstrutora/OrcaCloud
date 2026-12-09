/**
 * O GUARDA-CORPO FECHA AMBIENTE (05/12/2026). Pedido: "verifique por que onde existe guarda corpo o ambiente
 * não está sendo criado". Causa: desde 19/09 (E7.3) o guarda-corpo ficava FORA do arranjo planar — a varanda
 * fechada por guarda-corpo ficava aberta e não virava ambiente. Decisão do usuário: "Fechar ambiente" — o
 * guarda-corpo (não o corrimão) entra no arranjo, e a ponta que encosta numa parede vai até o eixo dela.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, pontasSoltasDoNivel, point, type BlueprintModel, type Command, type TipoDeGuardaCorpo } from '../utils/blueprintKernel';

type Parede = [number, number, number, number, number?];
function cena(paredes: Parede[], guardaCorpos: [number, number][][], tipo: TipoDeGuardaCorpo = 'GUARDA_CORPO'): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  m = applyBatch(m, [
    ...paredes.map(([ax, ay, bx, by, esp]): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: esp ?? 150, heightMm: 2800 })),
    ...guardaCorpos.map((pontos): Command => ({ type: 'AddGuardaCorpo', levelId, tipo, pontos: pontos.map(([x, y]) => point(x, y)) })),
  ]).model;
  return m;
}
const areasM2 = (m: BlueprintModel) => m.spaces.map((s) => Math.round(s.areaMm2 / 1e4) / 100).sort((a, b) => a - b);
/** Varanda em U: fundo em y=0, laterais em x=0 e x=4000 até y=2000; a frente (y=2000) é aberta. */
const U: Parede[] = [[0, 0, 4000, 0], [0, 0, 0, 2000], [4000, 0, 4000, 2000]];

describe('guarda-corpo fecha ambiente', () => {
  it('sem guarda-corpo, a varanda em U não é ambiente (como sempre)', () => {
    expect(cena(U, []).spaces).toHaveLength(0);
  });

  it('guarda-corpo de face a face (pontas dentro das laterais): a varanda vira ambiente, medida pelos eixos', () => {
    const m = cena(U, [[[75, 2000], [3925, 2000]]]);
    expect(areasM2(m)).toEqual([8]);
  });

  it('ponta um pouco além da face (folga de desenho, 40 mm): ainda fecha', () => {
    expect(areasM2(cena(U, [[[115, 2000], [3885, 2000]]]))).toEqual([8]);
  });

  it('guarda-corpo em L, saindo da lateral e voltando: polilinha fecha também', () => {
    // Laterais mais curtas (até 1500); o guarda-corpo sobe da lateral esquerda, corre em y=2000 e desce à direita.
    const m = cena([[0, 0, 4000, 0], [0, 0, 0, 1500], [4000, 0, 4000, 1500]], [[[0, 1500], [0, 2000], [4000, 2000], [4000, 1500]]]);
    expect(areasM2(m)).toEqual([8]);
  });

  it('corrimão não fecha ambiente', () => {
    expect(cena(U, [[[75, 2000], [3925, 2000]]], 'CORRIMAO').spaces).toHaveLength(0);
  });

  it('ponta longe da parede (vão de 50 cm) não fecha: é passagem, não fresta', () => {
    expect(cena(U, [[[575, 2000], [3925, 2000]]]).spaces).toHaveLength(0);
  });

  it('⚠️ guarda-corpo correndo RENTE à face de uma parede não cria faixa de ambiente entre os dois', () => {
    // Sala fechada 4000 × 3000; guarda-corpo encostado na face de fora da parede sul, quase do mesmo tamanho.
    const sala: Parede[] = [[0, 0, 4000, 0], [4000, 0, 4000, 3000], [4000, 3000, 0, 3000], [0, 3000, 0, 0]];
    expect(areasM2(cena(sala, [[[100, -75], [3900, -75]]]))).toEqual([12]);
    // E sobre o eixo (guarda-corpo em cima da mureta): também só a sala.
    expect(areasM2(cena(sala, [[[0, 0], [4000, 0]]]))).toEqual([12]);
  });

  it('varanda de canto fechada por DOIS guarda-corpos separados (como vêm do DXF): fecha', () => {
    // Paredes em L (fundo y=0 e lateral x=0); a frente e o lado direito são dois guarda-corpos que se encontram no canto.
    const m = cena([[0, 0, 4000, 0], [0, 0, 0, 2000]], [[[75, 2000], [4000, 2000]], [[4000, 2000], [4000, 75]]]);
    expect(areasM2(m)).toEqual([8]);
  });

  it('guarda-corpo preso numa ponta só não muda NADA nos ambientes (nem um vértice a mais no contorno)', () => {
    const sala: Parede[] = [[0, 0, 4000, 0], [4000, 0, 4000, 3000], [4000, 3000, 0, 3000], [0, 3000, 0, 0]];
    const sem = cena(sala, []);
    // Sai da face de fora da parede sul (ponta dentro do corpo dela) e termina solto, 2 m adiante.
    const com = cena(sala, [[[2000, -75], [2000, -2075]]]);
    expect(com.spaces.map((s) => s.ring)).toEqual(sem.spaces.map((s) => s.ring));
  });

  it('a sala atrás da varanda continua um ambiente só; a varanda é outro', () => {
    // Sala 4000 × 3000 (y 0–3000) e varanda em U na frente (y 3000–5000), fechada por guarda-corpo.
    const m = cena(
      [[0, 0, 4000, 0], [4000, 0, 4000, 5000], [0, 5000, 0, 0], [0, 3000, 4000, 3000]],
      [[[75, 5000], [3925, 5000]]],
    );
    expect(areasM2(m)).toEqual([8, 12]);
  });

  it('a parede que termina no guarda-corpo que fecha o ambiente NÃO é ponta solta (09/12/2026, bolinha no print)', () => {
    const m = cena(U, [[[75, 2000], [3925, 2000]]]);
    expect(pontasSoltasDoNivel(m, m.levels[0])).toEqual([]);
  });

  it('guarda-corpo preso numa ponta só não entra no arranjo: as pontas da parede continuam soltas', () => {
    const m = cena(U, [[[575, 2000], [3925, 2000]]]);
    expect(pontasSoltasDoNivel(m, m.levels[0]).map((s) => `${s.p.x},${s.p.y}`)).toEqual(['0,2000', '4000,2000']);
  });
});
