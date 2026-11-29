// A elevação da unidade e da área comum (29/11/2026, docs/planos/2026-11-29-unidades-barra-e-elevacao.md):
// a do pavimento vem sozinha; a digitada vale por cima; igual à do pavimento grava null (segue o pavimento).
import { describe, it, expect } from 'vitest';
import {
  elevacaoDoAndar, elevacaoEfetiva, elevacaoParaGravar, lerElevacao, pisosDaTorre, textoDaElevacao,
} from '../utils/empreendimentoElevacao';
import type { EmpreendimentoFloor } from '../types/empreendimento';

const pav = (id: string, n: number, reps: number, extra: Partial<EmpreendimentoFloor> = {}): EmpreendimentoFloor => ({
  id, tower_id: 't1', name: `Pav ${n}`, tipo: n === 0 ? 'TERREO' : 'TIPO', floor_number: n, repeat_count: reps,
  sort_order: n, created_at: '', updated_at: '', ...extra,
});
const TORRE = { id: 't1', name: 'Torre A', pe_direito_padrao_m: 3 };

describe('elevação do pavimento e efetiva', () => {
  const pisos = pisosDaTorre(TORRE, [pav('p0', 0, 1), pav('p1', 1, 3)]);

  it('a do pavimento: térreo +0,00 e 3,00 m por andar (calculada)', () => {
    expect(elevacaoDoAndar(pisos, 0)).toBe(0);
    expect(elevacaoDoAndar(pisos, 2)).toBe(6);
    expect(elevacaoDoAndar(pisos, 99)).toBeUndefined();
    expect(elevacaoDoAndar(pisos, null)).toBeUndefined();
  });

  it('a digitada vale por cima da do pavimento', () => {
    expect(elevacaoEfetiva(3.15, pisos, 1)).toEqual({ m: 3.15, origem: 'MANUAL' });
    expect(textoDaElevacao(elevacaoEfetiva(3.15, pisos, 1))).toBe('+3,15 m (manual)');
  });

  it('sem digitada, a do pavimento — com a faixa quando ele se repete', () => {
    expect(elevacaoEfetiva(null, pisos, 1)).toEqual({ m: 3, origem: 'CALCULADA' });
    const faixa = elevacaoEfetiva(null, pisos, 1, 3);
    expect(faixa).toEqual({ m: 3, ateM: 9, origem: 'CALCULADA' });
    expect(textoDaElevacao(faixa)).toBe('+3,00 → +9,00 m (calc.)');
    expect(textoDaElevacao(null)).toBe('—');
  });

  it('elevação digitada no pavimento: origem PAVIMENTO, sem "(calc.)"', () => {
    const comDigitada = pisosDaTorre(TORRE, [pav('p0', 0, 1, { elevacao_m: 1.2 })]);
    const e = elevacaoEfetiva(undefined, comDigitada, 0);
    expect(e).toEqual({ m: 1.2, origem: 'PAVIMENTO' });
    expect(textoDaElevacao(e)).toBe('+1,20 m');
  });
});

describe('o que gravar a partir do campo', () => {
  it('igual à do pavimento ou vazio → null (segue o pavimento)', () => {
    expect(elevacaoParaGravar('+3,00', 3)).toBeNull();
    expect(elevacaoParaGravar('3', 3)).toBeNull();
    expect(elevacaoParaGravar('', 3)).toBeNull();
  });
  it('outro valor → digitada; sem pavimento, qualquer valor é digitado', () => {
    expect(elevacaoParaGravar('3,10', 3)).toBe(3.1);
    expect(elevacaoParaGravar('-6,00', undefined)).toBe(-6);
  });
  it('inválido → false', () => {
    expect(elevacaoParaGravar('abc', 3)).toBe(false);
    expect(lerElevacao('20000')).toBe(false);
  });
});
