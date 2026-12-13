/**
 * Os prédios do mapa (fase 1 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md): a regra da altura, a leitura
 * da camada `building` do Overture (recorte no ladrilho, subsolo e furo de fora), o corte pelo raio, o "buscar de
 * novo" que mantém a altura corrigida à mão e a sanitização do que vem do banco.
 */
import { describe, expect, it } from 'vitest';
import {
  alturaDoPredio,
  areaM2DoAnel,
  caixaDoRaio,
  contarPorOrigem,
  distanciaAoCentroM,
  montarPrediosDoMapa,
  prediosDaCamadaOverture,
  prediosDoMapaDaColuna,
  type PredioDoMapa,
} from '../utils/blueprintPrediosDoMapa';
import { geoDoLadrilho } from '../utils/blueprintMaqueteOsm';
import type { CamadaMvt, FeicaoMvt } from '../utils/geo/mvt';

const GARDEN = { lat: -22.613432, lon: -46.058237 };
/** Um quadrado de `lado` metros com o canto SO em `p`. */
const quadrado = (p: { lat: number; lon: number }, lado: number) => {
  const dLat = lado / 110_574;
  const dLon = lado / (111_320 * Math.cos((p.lat * Math.PI) / 180));
  return [p, { lat: p.lat, lon: p.lon + dLon }, { lat: p.lat + dLat, lon: p.lon + dLon }, { lat: p.lat + dLat, lon: p.lon }];
};
const predio = (id: string, anel = quadrado(GARDEN, 10), over: Partial<PredioDoMapa> = {}): PredioDoMapa => ({
  id,
  anel,
  alturaM: 6,
  origemDaAltura: 'ESTIMADA',
  nome: null,
  classe: null,
  ...over,
});

describe('geometria em latitude/longitude', () => {
  it('um quadrado de 10 m tem ~100 m²', () => {
    expect(areaM2DoAnel(quadrado(GARDEN, 10))).toBeCloseTo(100, 0);
  });

  it('a caixa do raio tem 2 × raio de lado; a distância ao centro do contorno é em metros', () => {
    const c = caixaDoRaio(GARDEN, 250);
    expect((c.norte - c.sul) * 110_574).toBeCloseTo(500, -1);
    const longe = quadrado({ lat: GARDEN.lat + 300 / 110_574, lon: GARDEN.lon }, 10);
    expect(distanciaAoCentroM(longe, GARDEN)).toBeGreaterThan(299);
    expect(distanciaAoCentroM(longe, GARDEN)).toBeLessThan(310);
  });
});

describe('a altura', () => {
  it('a do mapa primeiro; depois andares × 3 m', () => {
    expect(alturaDoPredio({ height: 12.5, num_floors: 2 }, 100)).toEqual({ alturaM: 12.5, origem: 'MAPA' });
    expect(alturaDoPredio({ num_floors: 4 }, 100)).toEqual({ alturaM: 12, origem: 'ANDARES' });
  });

  it('sem nada no mapa, estimada pela área: pequeno 3,5 m, comum 6 m, grande 8,5 m', () => {
    expect(alturaDoPredio({}, 40)).toEqual({ alturaM: 3.5, origem: 'ESTIMADA' });
    expect(alturaDoPredio({ height: 0, num_floors: null }, 150)).toEqual({ alturaM: 6, origem: 'ESTIMADA' });
    expect(alturaDoPredio({ height: 'alto' }, 500)).toEqual({ alturaM: 8.5, origem: 'ESTIMADA' });
  });
});

describe('a camada building de um ladrilho do Overture', () => {
  const t = { z: 14, x: 6095, y: 9248 };
  const anel = (x0: number, y0: number, l: number) => [
    { x: x0, y: y0 },
    { x: x0 + l, y: y0 },
    { x: x0 + l, y: y0 + l },
    { x: x0, y: y0 + l },
  ]; // y para BAIXO: este sentido dá área positiva (anel externo, MVT 2.1)
  const feicao = (propriedades: FeicaoMvt['propriedades'], geometria: FeicaoMvt['geometria'], tipo = 3): FeicaoMvt => ({ id: null, tipo, propriedades, geometria });
  const camada = (feicoes: FeicaoMvt[]): CamadaMvt => ({ nome: 'building', extent: 4096, feicoes });

  it('um prédio por anel externo, com id, nome, classe e a altura do mapa', () => {
    const [p] = prediosDaCamadaOverture(camada([feicao({ id: 'abc', '@name': 'Matriz de N. Sra do Carmo', class: 'church', height: 16 }, [anel(100, 100, 40)])]), t);
    expect(p).toMatchObject({ id: 'abc', nome: 'Matriz de N. Sra do Carmo', classe: 'church', alturaM: 16, origemDaAltura: 'MAPA' });
    expect(p.anel).toHaveLength(4);
    expect(p.anel[0].lat).toBeCloseTo(geoDoLadrilho(t, 100, 100, 4096).lat, 6);
  });

  it('subsolo, furo e feição que não é polígono ficam de fora', () => {
    const furo = anel(10, 10, 5).reverse();
    const ps = prediosDaCamadaOverture(
      camada([
        feicao({ id: 'sub', is_underground: true }, [anel(0, 0, 50)]),
        feicao({ id: 'linha' }, [anel(0, 0, 50)], 2),
        feicao({ id: 'com-patio' }, [anel(0, 0, 50), furo]),
      ]),
      t,
    );
    expect(ps.map((p) => p.id)).toEqual(['com-patio']);
  });

  it('o prédio que passa da borda do ladrilho é recortado nela', () => {
    const [p] = prediosDaCamadaOverture(camada([feicao({ id: 'borda' }, [anel(4000, 100, 200)])]), t);
    const leste = geoDoLadrilho(t, 4096, 0, 4096).lon;
    expect(Math.max(...p.anel.map((q) => q.lon))).toBeCloseTo(leste, 6);
  });
});

describe('montar o que se grava', () => {
  const base = { release: '2026-11-18.0', buscadoEm: '2026-12-13T12:00:00Z', centro: GARDEN, raioM: 250 };

  it('só fica o que tem o centro dentro do raio', () => {
    const fora = predio('fora', quadrado({ lat: GARDEN.lat + 400 / 110_574, lon: GARDEN.lon }, 10));
    const d = montarPrediosDoMapa({ ...base, predios: [predio('perto'), fora] });
    expect(d.predios.map((p) => p.id)).toEqual(['perto']);
    expect(d).toMatchObject({ versao: 1, fonte: 'OVERTURE', release: '2026-11-18.0', raioM: 250 });
  });

  it('buscar de novo mantém a altura corrigida à mão (pelo id); a estimada anterior não manda', () => {
    const anteriores = montarPrediosDoMapa({
      ...base,
      predios: [predio('matriz', undefined, { alturaM: 22, origemDaAltura: 'MANUAL' }), predio('casa', undefined, { alturaM: 9, origemDaAltura: 'ESTIMADA' })],
    });
    const d = montarPrediosDoMapa({ ...base, predios: [predio('matriz'), predio('casa')], anteriores });
    expect(d.predios.find((p) => p.id === 'matriz')).toMatchObject({ alturaM: 22, origemDaAltura: 'MANUAL' });
    expect(d.predios.find((p) => p.id === 'casa')).toMatchObject({ alturaM: 6, origemDaAltura: 'ESTIMADA' });
    expect(contarPorOrigem(d)).toEqual({ MAPA: 0, ANDARES: 0, ESTIMADA: 1, MANUAL: 1 });
  });
});

describe('ler do banco', () => {
  const gravado = () => JSON.parse(JSON.stringify(montarPrediosDoMapa({ release: '2026-11-18.0', buscadoEm: '2026-12-13T12:00:00Z', centro: GARDEN, raioM: 250, predios: [predio('a')] })));

  it('ida e volta sem perda', () => {
    expect(prediosDoMapaDaColuna(gravado())).toEqual(gravado());
  });

  it('fora do formato = null; prédio torto fica de fora sozinho; origem desconhecida vira ESTIMADA', () => {
    expect(prediosDoMapaDaColuna(null)).toBeNull();
    expect(prediosDoMapaDaColuna([])).toBeNull();
    expect(prediosDoMapaDaColuna({ ...gravado(), versao: 2 })).toBeNull();
    expect(prediosDoMapaDaColuna({ ...gravado(), centro: { lat: 'x' } })).toBeNull();
    const g = gravado();
    g.predios.push({ id: 'sem-altura', anel: g.predios[0].anel, alturaM: 0 }, { id: 'anel-curto', anel: [GARDEN, GARDEN], alturaM: 5 }, { ...g.predios[0], id: 'b', origemDaAltura: 'CHUTE' });
    const lido = prediosDoMapaDaColuna(g)!;
    expect(lido.predios.map((p) => p.id)).toEqual(['a', 'b']);
    expect(lido.predios[1].origemDaAltura).toBe('ESTIMADA');
  });
});
