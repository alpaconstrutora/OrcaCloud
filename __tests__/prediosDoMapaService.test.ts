/**
 * A busca dos prédios no Overture (fase 1 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md), com a rede
 * simulada: a versão vem do catálogo e entra no endereço do PMTiles; os ladrilhos que cobrem o círculo são lidos; as
 * falhas chegam em português.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getZxy = vi.fn();
const urls: string[] = [];
vi.mock('pmtiles', () => ({
  PMTiles: class {
    constructor(url: string) {
      urls.push(url);
    }
    getZxy = getZxy;
  },
}));
vi.mock('../utils/geo/mvt', () => ({
  lerLadrilho: () => [
    {
      nome: 'building',
      extent: 4096,
      feicoes: [{ id: null, tipo: 3, propriedades: { id: 'p1' }, geometria: [[{ x: 100, y: 100 }, { x: 140, y: 100 }, { x: 140, y: 140 }, { x: 100, y: 140 }]] }],
    },
  ],
}));

import { buscarPrediosDoOverture, urlDosPrediosOverture, versaoAtualDoOverture } from '../services/prediosDoMapaService';

const GARDEN = { lat: -22.613432, lon: -46.058237 };
const catalogo = (corpo: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(corpo), { status }));

beforeEach(() => {
  urls.length = 0;
  getZxy.mockReset();
  getZxy.mockResolvedValue({ data: new ArrayBuffer(4) });
});
afterEach(() => vi.unstubAllGlobals());

describe('versão atual', () => {
  it('vem do campo latest do catálogo', async () => {
    vi.stubGlobal('fetch', catalogo({ latest: '2026-11-18.0' }));
    expect(await versaoAtualDoOverture()).toBe('2026-11-18.0');
  });

  it('catálogo fora do ar ou sem latest: erro em português', async () => {
    vi.stubGlobal('fetch', catalogo({}, 503));
    await expect(versaoAtualDoOverture()).rejects.toThrow('o catálogo do Overture Maps respondeu HTTP 503');
    vi.stubGlobal('fetch', catalogo({ latest: '<script>' }));
    await expect(versaoAtualDoOverture()).rejects.toThrow('não informou a versão atual');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(versaoAtualDoOverture()).rejects.toThrow('sem conexão com o Overture Maps');
  });
});

describe('buscar os prédios', () => {
  it('abre o PMTiles da versão do catálogo e lê os ladrilhos do círculo', async () => {
    vi.stubGlobal('fetch', catalogo({ latest: '2026-11-18.0' }));
    const r = await buscarPrediosDoOverture(GARDEN, 250);
    expect(r.release).toBe('2026-11-18.0');
    expect(urls).toEqual([urlDosPrediosOverture('2026-11-18.0')]);
    expect(urls[0]).toBe('https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-11-18.0/buildings.pmtiles');
    // O Garden cai no ladrilho 14/6095/9248 (medido na prova de 13/12); 250 m não passam da borda dele.
    expect(getZxy).toHaveBeenCalledWith(14, 6095, 9248, undefined);
    expect(r.predios.map((p) => p.id)).toEqual(Array(getZxy.mock.calls.length).fill('p1'));
  });

  it('ladrilho vazio não é erro', async () => {
    vi.stubGlobal('fetch', catalogo({ latest: '2026-11-18.0' }));
    getZxy.mockResolvedValue(undefined);
    expect((await buscarPrediosDoOverture(GARDEN, 250)).predios).toEqual([]);
  });

  it('o leitor do PMTiles falha em inglês: chega em português, com o detalhe', async () => {
    vi.stubGlobal('fetch', catalogo({ latest: '2026-11-18.0' }));
    getZxy.mockRejectedValue(new Error('Bad response code: 404'));
    await expect(buscarPrediosDoOverture(GARDEN, 250)).rejects.toThrow('os prédios do Overture Maps não vieram (Bad response code: 404)');
  });
});
