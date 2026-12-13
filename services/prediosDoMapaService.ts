// services/prediosDoMapaService.ts
//
// OS PRÉDIOS DO MAPA (13/12/2026, fase 1 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md): busca no Overture
// Maps, do navegador, os prédios em volta do terreno.
//
//  1. a versão atual sai do catálogo (`latest`) — o Overture guarda só as duas últimas, e o endereço muda a cada uma;
//  2. os prédios saem do PMTiles da versão (CORS `*`, leitura por faixa de bytes), nos ladrilhos do zoom 14 que cobrem
//     o círculo (≈ 2,2 km de lado; 1 a 4 ladrilhos, ~0,8 MB cada no Garden);
//  3. cada ladrilho é lido pelo decodificador do app (`utils/geo/mvt.ts`).
//
// O Overture pede para não usar esses ladrilhos como mapa de produção: por isso a busca é UMA por clique, e o
// resultado é gravado no estudo (quem lê depois lê do banco, nunca daqui).

import { PMTiles } from 'pmtiles';
import { ladrilhosDaCaixa, ZOOM_DOS_PREDIOS } from '../utils/blueprintMaqueteOsm';
import { caixaDoRaio, prediosDaCamadaOverture, type PredioDoMapa } from '../utils/blueprintPrediosDoMapa';
import type { LatLon } from '../utils/blueprintTopografia';
import { lerLadrilho } from '../utils/geo/mvt';

export const URL_DO_CATALOGO_OVERTURE = 'https://stac.overturemaps.org/catalog.json';
export const urlDosPrediosOverture = (release: string) =>
  `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/${encodeURIComponent(release)}/buildings.pmtiles`;

const SEM_CONEXAO = 'sem conexão com o Overture Maps';

/** `fetch` sem rede rejeita com TypeError ("Failed to fetch", em inglês): diz o que houve em português. */
function emPortugues(e: unknown): Error {
  if (e instanceof Error && e.name === 'AbortError') return e;
  if (e instanceof TypeError || !(e instanceof Error)) return new Error(SEM_CONEXAO);
  return e;
}

/** A versão atual do Overture (ex.: "2026-11-18.0"), pelo catálogo. */
export async function versaoAtualDoOverture(sinal?: AbortSignal): Promise<string> {
  let r: Response;
  try {
    r = await fetch(URL_DO_CATALOGO_OVERTURE, { signal: sinal });
  } catch (e) {
    throw emPortugues(e);
  }
  if (!r.ok) throw new Error(`o catálogo do Overture Maps respondeu HTTP ${r.status}`);
  const c = (await r.json()) as { latest?: unknown };
  if (typeof c.latest !== 'string' || !/^\d{4}-\d{2}-\d{2}(\.\d+)?$/.test(c.latest)) throw new Error('o catálogo do Overture Maps não informou a versão atual');
  return c.latest;
}

/** Os prédios dos ladrilhos que cobrem o círculo (ainda sem o corte pelo raio — ver `montarPrediosDoMapa`). */
export async function buscarPrediosDoOverture(centro: LatLon, raioM: number, sinal?: AbortSignal): Promise<{ release: string; predios: PredioDoMapa[] }> {
  const ladrilhos = ladrilhosDaCaixa(caixaDoRaio(centro, raioM), ZOOM_DOS_PREDIOS);
  if (!ladrilhos) throw new Error('o raio de busca é grande demais (mais de 16 ladrilhos)');
  const release = await versaoAtualDoOverture(sinal);
  const arquivo = new PMTiles(urlDosPrediosOverture(release));
  try {
    const partes = await Promise.all(
      ladrilhos.map(async (t) => {
        const r = await arquivo.getZxy(t.z, t.x, t.y, sinal);
        if (!r) return []; // ladrilho vazio (nada mapeado ali)
        const [camada] = lerLadrilho(new Uint8Array(r.data), ['building']);
        return camada ? prediosDaCamadaOverture(camada, t) : [];
      }),
    );
    return { release, predios: partes.flat() };
  } catch (e) {
    const erro = emPortugues(e);
    // O leitor do PMTiles fala inglês ("Bad response code…"): diz em português, com o detalhe técnico entre parênteses.
    throw erro === e && erro.name !== 'AbortError' ? new Error(`os prédios do Overture Maps não vieram (${erro.message})`) : erro;
  }
}
