// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarChecagemEspacada } from '../lib/checagemEspacada';

/**
 * 03/12/2026 — a conta do Vercel estourou a cota de requisições. As checagens de
 * versão perguntavam ao servidor a cada volta para a aba e em aba escondida.
 * Ver lib/checagemEspacada.ts.
 */
const visibilidade = (v: 'visible' | 'hidden') =>
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });

afterEach(() => visibilidade('visible'));

describe('criarChecagemEspacada', () => {
  it('aba escondida não pergunta', () => {
    const fn = vi.fn();
    visibilidade('hidden');
    criarChecagemEspacada(fn, 1000, () => 0)();
    expect(fn).not.toHaveBeenCalled();
  });

  it('pergunta na 1ª vez e de novo só depois do intervalo mínimo', () => {
    let t = 0;
    const fn = vi.fn();
    const checar = criarChecagemEspacada(fn, 5 * 60_000, () => t);
    checar();
    t = 60_000;
    checar(); // voltou para a aba 1 min depois
    expect(fn).toHaveBeenCalledTimes(1);
    t = 5 * 60_000;
    checar();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('volta para a aba depois de escondida: pergunta, se já passou o intervalo', () => {
    let t = 0;
    const fn = vi.fn();
    const checar = criarChecagemEspacada(fn, 1000, () => t);
    visibilidade('hidden');
    t = 5000;
    checar();
    expect(fn).not.toHaveBeenCalled();
    visibilidade('visible');
    checar();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
