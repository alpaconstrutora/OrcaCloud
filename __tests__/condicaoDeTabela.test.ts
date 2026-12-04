import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  etapaNova, problemasDaCondicao, resumoDaCondicao, somaDosPercentuais, textoDaEtapa, valoresDaCondicao,
  type CondicaoDeTabela,
} from '../utils/condicaoDeTabela';

// O exemplo do vídeo de 01/12/2026 (Atenas, unidade 801, R$ 1.403.359,64): os valores conferidos no quadro da ficha.
const DO_VIDEO: CondicaoDeTabela = {
  etapas: [
    { rotulo: 'Sinal', percentual: 13, parcelas: 1, periodicidade: 'ATO' },
    { rotulo: 'Mensais', percentual: 12, parcelas: 7, periodicidade: 'MENSAL' },
    { rotulo: 'Trimestrais', percentual: 10, parcelas: 2, periodicidade: 'TRIMESTRAL' },
    { rotulo: 'Chaves / financiamento', percentual: 65, parcelas: 1, periodicidade: 'CHAVES' },
  ],
  observacao: 'INCC até as chaves; depois IGP-M + 1% a.m.',
};
const LIMITES = { min_down_payment_pct: 10, max_installments: 60, max_intermediary_count: 4 };

describe('condição de tabela do plano de vendas', () => {
  it('valores do vídeo, ao centavo, e as etapas fecham no preço', () => {
    const v = valoresDaCondicao(DO_VIDEO, 1403359.64);
    expect(v.map((x) => x.total)).toEqual([182436.75, 168403.16, 140335.96, 912183.77]);
    expect(v.map((x) => x.porParcela)).toEqual([182436.75, 24057.59, 70167.98, 912183.77]);
    expect(Math.round(v.reduce((s, x) => s + x.total, 0) * 100)).toBe(140335964);
  });

  it('a última etapa absorve o arredondamento (3 × 33,33%)', () => {
    const terços: CondicaoDeTabela = { etapas: [
      { rotulo: 'A', percentual: 33.33, parcelas: 1, periodicidade: 'ATO' },
      { rotulo: 'B', percentual: 33.33, parcelas: 1, periodicidade: 'ANUAL' },
      { rotulo: 'C', percentual: 33.34, parcelas: 1, periodicidade: 'CHAVES' },
    ] };
    const v = valoresDaCondicao(terços, 100000.01);
    expect(Math.round(v.reduce((s, x) => s + x.total, 0) * 100)).toBe(10000001);
  });

  it('sem preço não inventa valor', () => {
    expect(valoresDaCondicao(DO_VIDEO, 0)).toEqual([]);
    expect(textoDaEtapa(DO_VIDEO.etapas[1])).toBe('Mensais · 12% · 7 mensais');
  });

  it('texto da etapa com valor', () => {
    const v = valoresDaCondicao(DO_VIDEO, 1403359.64);
    expect(textoDaEtapa(DO_VIDEO.etapas[0], v[0]).replace(/ /g, ' ')).toBe('Sinal · 13% · R$ 182.436,75');
    expect(textoDaEtapa(DO_VIDEO.etapas[1], v[1]).replace(/ /g, ' ')).toBe('Mensais · 12% · 7 × R$ 24.057,59');
  });

  it('resumo para a lista de planos', () => {
    expect(resumoDaCondicao(DO_VIDEO)).toBe('13% no ato · 7 mensais · 2 trimestrais · 65% nas chaves');
    expect(resumoDaCondicao(null)).toBeNull();
  });

  it('a condição do vídeo dentro dos limites não tem problema', () => {
    expect(problemasDaCondicao(DO_VIDEO, LIMITES)).toEqual([]);
  });

  it('soma diferente de 100 (sem erro de ponto flutuante)', () => {
    expect(somaDosPercentuais([{ ...etapaNova('ATO'), percentual: 0.1 }, { ...etapaNova('CHAVES'), percentual: 0.2 }])).toBe(0.3);
    const p = problemasDaCondicao({ etapas: DO_VIDEO.etapas.slice(0, 3) }, LIMITES);
    expect(p).toEqual(['As etapas somam 35%; têm de somar 100%.']);
  });

  it('limites do plano: entrada mínima, prazo e intermediárias', () => {
    const p = problemasDaCondicao(DO_VIDEO, { min_down_payment_pct: 20, max_installments: 6, max_intermediary_count: 0 });
    expect(p).toEqual([
      'Entrada no ato de 13%, abaixo da mínima do plano (20%).',
      '7 parcelas mensais, acima do prazo máximo do plano (6x).',
      '2 intermediárias, acima do máximo do plano (0).',
    ]);
  });

  it('forma: nome, percentual, parcelas inteiras, ato e chaves com parcela única e uma de cada', () => {
    const p = problemasDaCondicao({ etapas: [
      { rotulo: ' ', percentual: 0, parcelas: 1.5, periodicidade: 'MENSAL' },
      { rotulo: 'Sinal', percentual: 50, parcelas: 2, periodicidade: 'ATO' },
      { rotulo: 'Sinal 2', percentual: 50, parcelas: 1, periodicidade: 'ATO' },
    ] }, { min_down_payment_pct: 0, max_installments: 600, max_intermediary_count: 0 });
    expect(p).toEqual([
      'Etapa 1: dê um nome (ex.: Sinal, Mensais).',
      'Etapa 1: o percentual tem de ser maior que zero.',
      'Etapa 1: parcelas tem de ser um número inteiro de 1 a 600.',
      'Sinal: no ato e nas chaves é uma parcela só.',
      'Só uma etapa no ato (some os valores nela).',
    ]);
    expect(problemasDaCondicao({ etapas: [] }, LIMITES)).toEqual(['Inclua ao menos uma etapa.']);
  });

  it('etapa nova já vem com o nome e uma parcela', () => {
    expect(etapaNova('ATO')).toEqual({ rotulo: 'Sinal', percentual: 0, parcelas: 1, periodicidade: 'ATO' });
    expect(etapaNova('TRIMESTRAL').rotulo).toBe('Trimestral');
  });

  it('a migration trava no banco a mesma forma (periodicidades e soma)', () => {
    const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271204143726_plano_de_vendas_condicao.sql'), 'utf8');
    expect(sql).toContain("NOT IN ('ATO', 'MENSAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL', 'CHAVES')");
    expect(sql).toContain('sum(pct) = 100');
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.fn_condicao_de_tabela_valida(jsonb) FROM PUBLIC, anon;');
    expect(sql).toContain('CHECK (public.fn_condicao_de_tabela_valida(condicao_tabela))');
  });
});
