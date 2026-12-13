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
  prediosDoMapaNoDesenho,
  prediosNoRaio,
  prismasDosPrediosDoMapa,
  centroDoAnel,
  corrigirAlturaDoPredio,
  type PredioDoMapa,
  type PrediosDoMapa,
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

describe('no desenho do estudo (fase 2)', () => {
  const GEO = { latitude: GARDEN.lat, longitude: GARDEN.lon };
  /** `m` metros a leste e `n` metros ao norte do ponto da georreferência. */
  const ponto = (m: number, n: number) => ({ lat: GARDEN.lat + n / 110_574, lon: GARDEN.lon + m / (111_320 * Math.cos((GARDEN.lat * Math.PI) / 180)) });
  const lista = (predios: PredioDoMapa[]): PrediosDoMapa =>
    montarPrediosDoMapa({ release: 'r', buscadoEm: '2026-12-13T00:00:00Z', centro: GARDEN, raioM: 250, predios });
  const LOTE = [{ x: -5_000, y: -5_000 }, { x: 25_000, y: -5_000 }, { x: 25_000, y: 25_000 }, { x: -5_000, y: 25_000 }];

  it('converte pela georreferência (mm), tira o prédio de DENTRO do lote e escreve o rótulo com a origem da altura', () => {
    const d = lista([
      predio('dentro', quadrado(ponto(0, 0), 10)),
      predio('vizinho', quadrado(ponto(40, 0), 10), { nome: 'Matriz', alturaM: 16, origemDaAltura: 'MAPA' }),
      predio('estimado', quadrado(ponto(0, 40), 10)),
    ]);
    const r = prediosDoMapaNoDesenho(d, GEO, LOTE);
    expect(r.map((p) => p.id)).toEqual(['vizinho', 'estimado']);
    expect(r[0].rotulo).toBe('Matriz · 16 m');
    expect(r[1].rotulo).toBe('Prédio do mapa · 6 m (estimada)');
    const c = centroDoAnel(r[0].anel);
    expect(c.x).toBeCloseTo(45_000, -2);
    expect(c.y).toBeCloseTo(5_000, -2);
    // Sem lote, nenhum sai.
    expect(prediosDoMapaNoDesenho(d, GEO)).toHaveLength(3);
  });

  it('o prédio cortado na divisa de dois ladrilhos (2 peças, mesmo id): uma chave por peça, o id do prédio nas duas', () => {
    const d = lista([predio('w1', quadrado(ponto(40, 0), 10)), predio('w1', quadrado(ponto(50, 0), 10)), predio('w2', quadrado(ponto(0, 40), 10))]);
    const r = prediosDoMapaNoDesenho(d, GEO);
    expect(r.map((p) => [p.id, p.chave])).toEqual([['w1', 'w1'], ['w1', 'w1~2'], ['w2', 'w2']]);
    expect(new Set(prismasDosPrediosDoMapa(r).map((p) => p.id)).size).toBe(3);
  });

  it('o norte girado da georreferência gira os prédios junto', () => {
    const d = lista([predio('a', quadrado(ponto(40, 0), 10))]);
    const [p] = prediosDoMapaNoDesenho(d, { ...GEO, rotacaoNorteDeg: 90 });
    const c = centroDoAnel(p.anel);
    // Desenho girado 90° anti-horário: o leste do mundo cai no −Y do desenho.
    expect(c.x).toBeCloseTo(5_000, -2);
    expect(c.y).toBeCloseTo(-45_000, -2);
  });

  it('prediosNoRaio: pelo centro do prédio, em metros, a partir do centro dado (mm)', () => {
    const d = lista([predio('perto', quadrado(ponto(50, 0), 10)), predio('longe', quadrado(ponto(150, 0), 10))]);
    const noDesenho = prediosDoMapaNoDesenho(d, GEO);
    expect(prediosNoRaio(noDesenho, { x: 0, y: 0 }, 60).map((p) => p.id)).toEqual(['perto']);
    expect(prediosNoRaio(noDesenho, { x: 0, y: 0 }, 200).map((p) => p.id)).toEqual(['perto', 'longe']);
    expect(prediosNoRaio(noDesenho, { x: 150_000, y: 0 }, 60).map((p) => p.id)).toEqual(['longe']);
  });

  it('prismasDosPrediosDoMapa: id com prefixo, anel ao mm e altura em mm', () => {
    const [p] = prismasDosPrediosDoMapa([{ id: 'x', chave: 'x', rotulo: 'r', anel: [{ x: 0.4, y: 0.6 }, { x: 10.2, y: 0 }, { x: 10, y: 9.7 }], alturaM: 6.25, origemDaAltura: 'ESTIMADA' }]);
    expect(p).toEqual({ id: 'mapa:x', rotulo: 'r', anel: [{ x: 0, y: 1 }, { x: 10, y: 0 }, { x: 10, y: 10 }], alturaMm: 6250 });
  });
});

describe('altura à mão (fase 3)', () => {
  const lista = (predios: PredioDoMapa[]) => montarPrediosDoMapa({ release: 'r', buscadoEm: '2026-12-13T00:00:00Z', centro: GARDEN, raioM: 250, predios });

  it('corrige as DUAS peças do mesmo prédio, ao décimo, guardando a altura do mapa; os outros ficam', () => {
    const d = lista([predio('w', quadrado(GARDEN, 10), { alturaM: 9, origemDaAltura: 'ANDARES' }), predio('w', quadrado(GARDEN, 8)), predio('x')]);
    const r = corrigirAlturaDoPredio(d, 'w', 14.26);
    expect(r.predios.filter((p) => p.id === 'w').map((p) => [p.alturaM, p.origemDaAltura, p.alturaDoMapa])).toEqual([
      [14.3, 'MANUAL', { alturaM: 9, origem: 'ANDARES' }],
      [14.3, 'MANUAL', { alturaM: 6, origem: 'ESTIMADA' }],
    ]);
    expect(r.predios.find((p) => p.id === 'x')).toEqual(predio('x'));
    // Corrigir de novo mantém a do MAPA guardada (não a manual anterior).
    expect(corrigirAlturaDoPredio(r, 'w', 20).predios[0].alturaDoMapa).toEqual({ alturaM: 9, origem: 'ANDARES' });
  });

  it('voltar à do mapa: a guardada; sem ela, a estimada pela área; o que não é manual fica igual', () => {
    const d = lista([predio('w', quadrado(GARDEN, 10), { alturaM: 9, origemDaAltura: 'ANDARES' }), predio('sem', quadrado(GARDEN, 30), { alturaM: 15, origemDaAltura: 'MANUAL' })]);
    const corrigido = corrigirAlturaDoPredio(d, 'w', 20);
    const volta = corrigirAlturaDoPredio(corrigido, 'w', null).predios[0];
    expect(volta).toEqual(predio('w', quadrado(GARDEN, 10), { alturaM: 9, origemDaAltura: 'ANDARES' }));
    expect(volta).not.toHaveProperty('alturaDoMapa');
    // 900 m² > 350 m²: a estimada dos grandes.
    expect(corrigirAlturaDoPredio(d, 'sem', null).predios[1]).toMatchObject({ alturaM: 8.5, origemDaAltura: 'ESTIMADA' });
    expect(corrigirAlturaDoPredio(d, 'w', null)).toEqual(d);
  });

  it('fora da faixa ou prédio sumido: a frase para a tela', () => {
    const d = lista([predio('w')]);
    expect(() => corrigirAlturaDoPredio(d, 'w', 0.5)).toThrow('a altura precisa estar entre 1 e 300 m');
    expect(() => corrigirAlturaDoPredio(d, 'w', 301)).toThrow('a altura precisa estar entre 1 e 300 m');
    expect(() => corrigirAlturaDoPredio(d, 'w', Number.NaN)).toThrow('a altura precisa estar entre 1 e 300 m');
    expect(() => corrigirAlturaDoPredio(d, 'outro', 10)).toThrow('este prédio não está mais na lista gravada');
  });

  it('buscar de novo: a manual fica, e a do mapa guardada é a do mapa NOVO', () => {
    const antes = corrigirAlturaDoPredio(lista([predio('w')]), 'w', 20);
    const depois = montarPrediosDoMapa({ release: 'r2', buscadoEm: '2026-12-14T00:00:00Z', centro: GARDEN, raioM: 250, predios: [predio('w', undefined, { alturaM: 12, origemDaAltura: 'MAPA' })], anteriores: antes });
    expect(depois.predios[0]).toMatchObject({ alturaM: 20, origemDaAltura: 'MANUAL', alturaDoMapa: { alturaM: 12, origem: 'MAPA' } });
  });

  it('do banco: guarda a altura do mapa só se é manual e está no formato', () => {
    const base = lista([predio('w')]);
    const ler = (p: object) => prediosDoMapaDaColuna({ ...base, predios: [{ ...predio('w'), ...p }] })!.predios[0];
    expect(ler({ origemDaAltura: 'MANUAL', alturaM: 20, alturaDoMapa: { alturaM: 6, origem: 'ESTIMADA' } }).alturaDoMapa).toEqual({ alturaM: 6, origem: 'ESTIMADA' });
    expect(ler({ origemDaAltura: 'MANUAL', alturaM: 20, alturaDoMapa: { alturaM: 6, origem: 'MANUAL' } })).not.toHaveProperty('alturaDoMapa');
    expect(ler({ origemDaAltura: 'MANUAL', alturaM: 20, alturaDoMapa: { alturaM: -1, origem: 'MAPA' } })).not.toHaveProperty('alturaDoMapa');
    expect(ler({ alturaDoMapa: { alturaM: 6, origem: 'MAPA' } })).not.toHaveProperty('alturaDoMapa');
  });
});
