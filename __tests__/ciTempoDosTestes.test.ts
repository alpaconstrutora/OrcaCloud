/**
 * TEMPO DA CI TEM DONO (REGRA OBRIGATÓRIA #10, 14/12/2026). Os testes leves rodam em partes paralelas (#1100: de um job
 * de 13–17 min para 4 de 4–5 min). Duas coisas faziam a demora voltar sem ninguém ver:
 * - o TOTAL de cada parte crescer arquivo a arquivo (a trava antiga só olhava arquivo acima de 60 s);
 * - alguém juntar as partes de novo no `ci.yml`.
 * Este arquivo prende as duas.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { avaliarTempos, TETO_DO_ARQUIVO_S, TETO_DA_PARTE_S } from '../scripts/tempoDosTestes.mjs';

const arquivo = (nome: string, inicio: number, fim: number) => ({ name: `/repo/__tests__/${nome}`, startTime: inicio, endTime: fim });

describe('avaliarTempos (o teto de cada parte dos leves)', () => {
  it('tetos padrão: 60 s por arquivo e 8 min por parte', () => {
    expect(TETO_DO_ARQUIVO_S).toBe(60);
    expect(TETO_DA_PARTE_S).toBe(480);
  });

  it('a parte dura do início do relatório ao fim do ÚLTIMO arquivo (os arquivos correm em paralelo)', () => {
    const r = avaliarTempos({ startTime: 0, testResults: [arquivo('a.test.ts', 1000, 31000), arquivo('b.test.ts', 2000, 50000)] }, { raiz: '/repo' });
    expect(r.parteS).toBe(50);
    expect(r.parteAcima).toBe(false);
    expect(r.arquivosAcima).toEqual([]);
    expect(r.maisLentos[0]).toEqual({ nome: '__tests__/b.test.ts', s: 48 });
  });

  it('parte acima de 8 min reprova, mesmo sem nenhum arquivo acima de 60 s (a demora que cresce aos poucos)', () => {
    const muitos = Array.from({ length: 300 }, (_, i) => arquivo(`f${i}.test.ts`, i * 1700, i * 1700 + 1500));
    const r = avaliarTempos({ startTime: 0, testResults: muitos }, { raiz: '/repo' });
    expect(r.arquivosAcima).toEqual([]);
    expect(r.parteS).toBeGreaterThan(480);
    expect(r.parteAcima).toBe(true);
  });

  it('arquivo acima de 60 s reprova (a trava de antes continua)', () => {
    const r = avaliarTempos({ startTime: 0, testResults: [arquivo('lento.test.ts', 0, 61000)] }, { raiz: '/repo' });
    expect(r.arquivosAcima.map((a: { nome: string }) => a.nome)).toEqual(['__tests__/lento.test.ts']);
  });

  it('tetos podem vir de fora (o CI pode apertar ou folgar sem mexer no script)', () => {
    const r = avaliarTempos({ startTime: 0, testResults: [arquivo('a.test.ts', 0, 100000)] }, { raiz: '/repo', tetoArquivoS: 120, tetoParteS: 60 });
    expect(r.arquivosAcima).toEqual([]);
    expect(r.parteAcima).toBe(true);
  });
});

describe('ci.yml: os leves continuam em partes paralelas', () => {
  const ci = readFileSync(resolve(__dirname, '../.github/workflows/ci.yml'), 'utf8');
  const inicio = ci.indexOf('\n  testes:\n');
  const fim = ci.indexOf('\n  pesados-quais:', inicio);
  const job = ci.slice(inicio, fim);

  it('o job `testes` é uma matriz de ao menos 4 partes, e o --shard usa o MESMO número', () => {
    expect(inicio).toBeGreaterThan(0);
    const partes = /parte:\s*\[([^\]]+)\]/.exec(job);
    expect(partes, 'o job `testes` perdeu a matriz `parte` — as partes foram juntadas?').not.toBeNull();
    const lista = partes![1].split(',').map((s) => Number(s.trim()));
    expect(lista.length).toBeGreaterThanOrEqual(4);
    expect(lista).toEqual(lista.map((_, i) => i + 1));
    const shard = /--shard=\$\{\{ matrix\.parte \}\}\/(\d+)/.exec(job);
    expect(shard, 'o `vitest run` dos leves perdeu o --shard').not.toBeNull();
    expect(Number(shard![1])).toBe(lista.length);
    expect(job).toMatch(/fail-fast:\s*false/);
  });

  it('cada parte confere os tetos de tempo, e a publicação espera todas', () => {
    expect(job).toMatch(/node scripts\/check-tempo-dos-testes\.mjs relatorio-testes-leves\.json/);
    expect(job).toMatch(/--project leves/);
    expect(ci).toMatch(/publicar:[\s\S]*?needs:\s*\[[^\]]*\btestes\b[^\]]*\]/);
  });
});
