import { describe, it, expect } from 'vitest';
import {
  escolherDetalhesArbo,
  novoLidoAte,
  relidosQueContinuam,
  lidoAteDaLeitura,
  VERSAO_DA_LEITURA,
  type ItemDoMapaArbo,
} from '../supabase/functions/opura-market-import/logica';

/**
 * Releitura de site com MUITOS anúncios na mesma data (Sul Minas, 12/12/2026:
 * 250 com lastmod 2026-10-23 e 233 com 2026-11-24). Até aqui o `lidoAte` ficava
 * na data do bloco e cada rodada recomeçava por ele: a fila não andava.
 * Simula as rodadas como `lerSitePorMapa` faz (25 páginas por rodada).
 */
function simular(itens: ItemDoMapaArbo[], estado: { lidoAte: string | null; relidos: Record<string, string | null> }, porRodada: number, hoje: string) {
  const jaGravados = new Set(itens.map((x) => x.url));
  const lidos = new Map<string, number>();
  const filas: number[] = [];
  let e = estado;
  for (let rodada = 0; rodada < 60; rodada++) {
    const escolha = escolherDetalhesArbo(itens, { jaGravados, lidoAte: e.lidoAte, pulados: {}, relidos: e.relidos });
    const relidos = { ...e.relidos };
    const naoLidos: ItemDoMapaArbo[] = [];
    escolha.fila.forEach((it, i) => {
      if (i < porRodada) { relidos[it.url] = it.lastmod; lidos.set(it.url, (lidos.get(it.url) ?? 0) + 1); } else naoLidos.push(it);
    });
    filas.push(naoLidos.length);
    const lidoAte = novoLidoAte(e.lidoAte, naoLidos, hoje);
    e = { lidoAte, relidos: relidosQueContinuam(relidos, lidoAte) };
    if (!naoLidos.length) break;
  }
  return { lidos, filas, estado: e };
}

const bloco = (n: number, data: string, prefixo: string): ItemDoMapaArbo[] =>
  Array.from({ length: n }, (_, i) => ({ url: `${prefixo}${i}`, lastmod: data }));

describe('releitura com muitos anúncios na mesma data', () => {
  const itens = [...bloco(20, '2025-01-10', 'a'), ...bloco(250, '2026-10-23', 'b'), ...bloco(233, '2026-11-24', 'c')];

  it('releitura completa (versão nova) lê os 503 uma vez cada, com a fila sempre diminuindo', () => {
    const r = simular(itens, { lidoAte: lidoAteDaLeitura('2026-12-12', 1), relidos: {} }, 25, '2026-12-12');
    expect(r.lidos.size).toBe(503);
    expect([...r.lidos.values()].every((n) => n === 1)).toBe(true);
    expect(r.filas.every((n, i) => i === 0 || n < r.filas[i - 1])).toBe(true);
    expect(r.estado.lidoAte).toBe('2026-12-12');
  });

  it('o estado que travou em produção (lidoAte 2026-10-23, sem relidos) também anda até o fim', () => {
    const r = simular(itens, { lidoAte: '2026-10-23', relidos: {} }, 25, '2026-12-12');
    expect(r.lidos.size).toBe(483);
    expect(r.filas.at(-1)).toBe(0);
  });

  it('depois da passada, só o que mudou volta à fila', () => {
    const r = simular(itens, { lidoAte: lidoAteDaLeitura('2026-12-12', 1), relidos: {} }, 25, '2026-12-12');
    const mudou = itens.map((x) => (x.url === 'b7' ? { ...x, lastmod: '2026-12-13' } : x));
    const e = escolherDetalhesArbo(mudou, { jaGravados: new Set(itens.map((x) => x.url)), lidoAte: r.estado.lidoAte, pulados: {}, relidos: r.estado.relidos });
    expect(e.fila.map((x) => x.url)).toEqual(['b7']);
  });

  it('relidos de data anterior ao lidoAte são descartados (o estado não cresce)', () => {
    expect(relidosQueContinuam({ x: '2026-10-23', y: '2026-12-12', z: null }, '2026-12-12')).toEqual({ y: '2026-12-12', z: null });
    expect(relidosQueContinuam({ x: '2026-10-23' }, null)).toEqual({});
    expect(VERSAO_DA_LEITURA).toBe(2);
  });
});
