/**
 * A busca REAL no Overture, no lote do Garden (Cambuí-MG) — fase 1 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md.
 * Usa a rede: pulada por padrão (o CI não deve depender do Overture no ar). Para rodar:
 *
 *   OVERTURE_REDE=1 npx vitest run prediosDoMapaOvertureRede
 *
 * Fase 2: mede também o que vai ao Espelho (prédios do mapa até 200 m, no formato gravado). Com
 * `SAIDA_ENTORNO=<arquivo.json>`, grava esse entorno para o harness do Espelho (`?entorno=<url>`) — fora do git.
 *
 * Referência da prova de 13/12/2026 (DuckDB no Parquet da 2026-11-18.0): 915 contornos em 300 m.
 */
import { describe, expect, it } from 'vitest';
import { buscarPrediosDoOverture } from '../services/prediosDoMapaService';
import { writeFileSync } from 'node:fs';
import {
  contarPorOrigem,
  montarPrediosDoMapa,
  prediosDoMapaNoDesenho,
  prediosNoRaio,
  prismasDosPrediosDoMapa,
  RAIO_DOS_PREDIOS_M,
  RAIO_NO_ESPELHO_M,
  RAIO_NO_SOL_DA_PLANTA_M,
} from '../utils/blueprintPrediosDoMapa';
import { entornoParaGravar } from '../utils/espelhoEntorno';

const GARDEN = { lat: -22.613432, lon: -46.058237 };

describe.skipIf(!process.env.OVERTURE_REDE)('Overture de verdade (rede)', () => {
  it('o Garden tem centenas de prédios em 250 m, quase todos com a altura estimada', async () => {
    const { release, predios } = await buscarPrediosDoOverture(GARDEN, RAIO_DOS_PREDIOS_M);
    const d = montarPrediosDoMapa({ release, buscadoEm: new Date().toISOString(), centro: GARDEN, raioM: RAIO_DOS_PREDIOS_M, predios });
    const c = contarPorOrigem(d);
    console.log(`Overture ${release}: ${predios.length} nos ladrilhos, ${d.predios.length} em ${RAIO_DOS_PREDIOS_M} m`, c, `${(JSON.stringify(d).length / 1024).toFixed(0)} KB`);
    expect(d.predios.length).toBeGreaterThan(400);
    expect(d.predios.length).toBeLessThan(1200);
    expect(c.ESTIMADA).toBeGreaterThan(d.predios.length * 0.9);
    expect(d.predios.some((p) => p.classe === 'church')).toBe(true);
  }, 60_000);

  it('o que vai ao Espelho (até 200 m) e ao sol da Planta (até 60 m): quantos e quanto pesa', async () => {
    const { release, predios } = await buscarPrediosDoOverture(GARDEN, RAIO_DOS_PREDIOS_M);
    const d = montarPrediosDoMapa({ release, buscadoEm: new Date().toISOString(), centro: GARDEN, raioM: RAIO_DOS_PREDIOS_M, predios });
    const noDesenho = prediosDoMapaNoDesenho(d, { latitude: GARDEN.lat, longitude: GARDEN.lon });
    const noSol = prediosNoRaio(noDesenho, { x: 0, y: 0 }, RAIO_NO_SOL_DA_PLANTA_M);
    const noEspelho = prismasDosPrediosDoMapa(prediosNoRaio(noDesenho, { x: 0, y: 0 }, RAIO_NO_ESPELHO_M));
    const entorno = entornoParaGravar({ latitude: GARDEN.lat, norteDeg: 0, prismas: noEspelho, atribuicao: d.atribuicao });
    const kb = JSON.stringify(entorno).length / 1024;
    console.log(`sol da Planta: ${noSol.length} prédios em ${RAIO_NO_SOL_DA_PLANTA_M} m · Espelho: ${entorno.vizinhos.length} em ${RAIO_NO_ESPELHO_M} m, ${kb.toFixed(0)} KB`);
    if (process.env.SAIDA_ENTORNO) writeFileSync(process.env.SAIDA_ENTORNO, JSON.stringify(entorno));
    expect(noSol.length).toBeGreaterThan(5);
    expect(entorno.vizinhos.length).toBeGreaterThan(noSol.length);
    expect(kb).toBeLessThan(200);
  }, 60_000);
});
