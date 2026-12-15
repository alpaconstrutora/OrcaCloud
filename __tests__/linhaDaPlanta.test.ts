/**
 * F4 (13/12/2026) — o orçamento reconhece a linha que veio da Planta e de qual versão publicada.
 * Dados sintéticos — o repositório é público.
 */
import { describe, it, expect } from 'vitest';
import type { BudgetEntry } from '../types';
import {
  estudoDaLinha,
  estudosNoOrcamento,
  origemDaPlanta,
  plantaComVersaoNova,
  snapshotDasLinhasDaPlanta,
} from '../utils/linhaDaPlanta';

const linha = (id: string, snapshot?: string) =>
  ({ id, calculationMemory: snapshot ? { variables: { snapshot } } : undefined }) as unknown as BudgetEntry;

describe('origem da linha', () => {
  it('bp: = Planta; bp:…:med: = Planta · medido; o resto não é da Planta', () => {
    expect(origemDaPlanta('bp:std-1:camada:x')).toBe('PLANTA');
    expect(origemDaPlanta('bp:std-1:map-9:total')).toBe('PLANTA');
    expect(origemDaPlanta('bp:std-1:med:forma-3')).toBe('PLANTA_MEDIDO');
    expect(origemDaPlanta('a1b2c3')).toBeNull();
    expect(origemDaPlanta(42)).toBeNull();
    expect(origemDaPlanta(undefined)).toBeNull();
    // "bp" no meio não é prefixo.
    expect(origemDaPlanta('x-bp:std-1:y')).toBeNull();
  });

  it('o estudo sai do id; estudosNoOrcamento lista cada um uma vez', () => {
    expect(estudoDaLinha('bp:std-1:camada:x')).toBe('std-1');
    expect(estudoDaLinha('manual')).toBeNull();
    expect(estudosNoOrcamento([linha('bp:a:1'), linha('m'), linha('bp:b:med:2'), linha('bp:a:3')])).toEqual(['a', 'b']);
  });
});

describe('versão nova da planta', () => {
  it('o snapshot é o das linhas DERIVADAS; medida à mão e outro estudo não contam', () => {
    const b = [linha('bp:s:1', 'snap-1'), linha('bp:s:med:1', 'snap-9'), linha('bp:outro:1', 'snap-8'), linha('m', 'snap-7')];
    expect(snapshotDasLinhasDaPlanta(b, 's')).toBe('snap-1');
  });

  it('linhas misturadas: vale o snapshot da maioria', () => {
    const b = [linha('bp:s:1', 'snap-2'), linha('bp:s:2', 'snap-2'), linha('bp:s:3', 'snap-1')];
    expect(snapshotDasLinhasDaPlanta(b, 's')).toBe('snap-2');
  });

  it('só afirma versão nova quando há o que comparar', () => {
    const b = [linha('bp:s:1', 'snap-1')];
    expect(plantaComVersaoNova(b, 's', 'snap-2')).toBe(true);
    expect(plantaComVersaoNova(b, 's', 'snap-1')).toBe(false);
    // Sem versão publicada, ou sem linha derivada: nada a avisar.
    expect(plantaComVersaoNova(b, 's', null)).toBe(false);
    expect(plantaComVersaoNova([linha('bp:s:med:1', 'snap-1')], 's', 'snap-2')).toBe(false);
    expect(plantaComVersaoNova([linha('bp:s:1')], 's', 'snap-2')).toBe(false);
  });

  it('F3 dos 5 níveis: atualizada linha a linha, UMA de versão anterior basta para avisar', () => {
    const b = [linha('bp:s:m1:pav~p0', 'snap-2'), linha('bp:s:m1:pav~p1', 'snap-2'), linha('bp:s:m2:total', 'snap-1')];
    expect(plantaComVersaoNova(b, 's', 'snap-2')).toBe(true);
    expect(plantaComVersaoNova(b.slice(0, 2), 's', 'snap-2')).toBe(false);
  });
});
