/**
 * Planilha de Unidades e de Áreas comuns (28/11/2026, docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md).
 */
import { describe, expect, it } from 'vitest';
import { gerarPlanilha, lerNumero, lerPlanilha } from '../utils/planilhaXlsx';
import {
  ABA_UNIDADES, COLUNAS_UNIDADES, INSTRUCOES_UNIDADES, linhasDaExportacaoDeUnidades, planejarUnidades,
} from '../utils/empreendimentoUnidadesPlanilha';
import { ABA_AREAS_COMUNS, COLUNAS_AREAS_COMUNS, linhasDaExportacaoDeAreasComuns, planejarAreasComuns } from '../utils/empreendimentoAreasComunsPlanilha';
import type { EmpreendimentoCommonArea, EmpreendimentoFloor, EmpreendimentoUnit } from '../types/empreendimento';
import { pisosDaTorre } from '../utils/empreendimentoElevacao';

const torres = [{ id: 'tA', name: 'Torre A' }, { id: 'tB', name: 'Torre B' }];
const pav = (id: string, tower_id: string, name: string, floor_number: number, repeat_count = 1, tipo = 'TIPO') =>
  ({ id, tower_id, name, floor_number, repeat_count, tipo, sort_order: floor_number, created_at: '', updated_at: '' }) as EmpreendimentoFloor;
const pavimentosPorTorre = { tA: [pav('terreo', 'tA', 'Térreo', 0, 1, 'TERREO'), pav('tipo', 'tA', 'Tipo', 1, 10)] };
const un = (id: string, tower_id: string, name: string, o: Partial<EmpreendimentoUnit> = {}) =>
  ({ id, tower_id, name, status: 'DISPONIVEL', rental_status: 'DISPONIVEL', sort_order: 0, created_at: '', updated_at: '', ...o }) as EmpreendimentoUnit;
const unidadesPorTorre = { tA: [un('u101', 'tA', '101', { floor: 1, floor_id: 'tipo', floor_tipo: 'TIPO', private_area: 50, common_area: 10, total_area: 60, bedrooms: 2 })], tB: [] };

describe('lerNumero', () => {
  it('aceita pt-BR, número do Excel, R$ e vazio', () => {
    expect(lerNumero('1.234,56')).toBe(1234.56);
    expect(lerNumero('62,5')).toBe(62.5);
    expect(lerNumero('62.5')).toBe(62.5);
    expect(lerNumero('R$ 350.000,00')).toBe(350000);
    expect(lerNumero('')).toBeNull();
    expect(lerNumero('abc')).toBe(false);
  });
});

describe('Unidades', () => {
  const cab = ['Unidade *', 'Torre', 'Área privativa (m²)', 'Andar', 'Vista', 'Status de venda'];   // fora de ordem
  it('sem a coluna obrigatória, erro de cabeçalho', () => {
    expect(planejarUnidades({ linhas: [['Unidade']], torres, unidadesPorTorre, pavimentosPorTorre }).erro).toMatch(/"Torre"/);
  });

  it('atualiza só o que mudou, recalcula a área total, e ignora coluna informativa', () => {
    const { plano } = planejarUnidades({ linhas: [cab, ['101', 'torre a', '52,5', '', '', 'Vendido']], torres, unidadesPorTorre, pavimentosPorTorre });
    expect(plano[0]).toMatchObject({ acao: 'atualiza', gravar: { tipo: 'atualizar', unitId: 'u101', dados: { private_area: 52.5, total_area: 62.5 } } });
    expect((plano[0].gravar as { dados: object }).dados).not.toHaveProperty('status');
    expect(plano[0].detalhe).toMatch(/Área privativa 50 → 52,5/);
  });

  it('célula em branco não apaga; linha igual = sem mudança', () => {
    const { plano } = planejarUnidades({ linhas: [cab, ['101', 'Torre A', '50', '', '', '']], torres, unidadesPorTorre, pavimentosPorTorre });
    expect(plano[0].acao).toBe('sem-mudanca');
    expect(plano[0].gravar).toBeUndefined();
  });

  it('nova unidade: andar liga ao pavimento do cadastro; vista por rótulo', () => {
    const { plano } = planejarUnidades({ linhas: [cab, ['305', 'Torre A', '48', '3', 'plena', '']], torres, unidadesPorTorre, pavimentosPorTorre });
    expect(plano[0]).toMatchObject({ acao: 'nova', gravar: { tipo: 'criar', dados: {
      tower_id: 'tA', name: '305', floor: 3, floor_id: 'tipo', floor_tipo: 'TIPO', private_area: 48, total_area: 48, view_type: 'PLENA',
      status: 'DISPONIVEL', rental_status: 'DISPONIVEL', is_vendavel: true, sort_order: 1,
    } } });
  });

  it('mesmo andar não religa o pavimento: unidade antiga sem vínculo continua sem mudança (achado no Garden, 28/11)', () => {
    const semVinculo = { tA: [un('u9', 'tA', '009', { floor: 0, floor_id: null, floor_tipo: 'GARAGEM' })], tB: [] };
    const { plano } = planejarUnidades({ linhas: [cab, ['009', 'Torre A', '', '0', '', '']], torres, unidadesPorTorre: semVinculo, pavimentosPorTorre });
    expect(plano[0].acao).toBe('sem-mudanca');
    // mudando o andar, liga ao pavimento do andar novo
    const muda = planejarUnidades({ linhas: [cab, ['009', 'Torre A', '', '1', '', '']], torres, unidadesPorTorre: semVinculo, pavimentosPorTorre }).plano[0];
    expect(muda).toMatchObject({ acao: 'atualiza', gravar: { dados: { floor: 1, floor_id: 'tipo', floor_tipo: 'TIPO' } } });
    expect(muda.detalhe).toMatch(/Andar 0 → 1/);
  });

  it('andar fora do cadastro: grava o número, sem vínculo, com aviso', () => {
    const { plano } = planejarUnidades({ linhas: [cab, ['101', 'Torre A', '', '40', '', '']], torres, unidadesPorTorre, pavimentosPorTorre });
    expect(plano[0]).toMatchObject({ acao: 'atualiza', gravar: { dados: { floor: 40, floor_id: null } } });
    expect(plano[0].detalhe).toMatch(/fora do cadastro/);
  });

  it('erros: torre inexistente, número inválido, enum inválido, unidade repetida', () => {
    const { plano } = planejarUnidades({
      linhas: [cab, ['1', 'Torre Z', '', '', '', ''], ['2', 'Torre B', 'abc', '', '', ''], ['3', 'Torre B', '', '', 'ótima', ''], ['4', 'Torre B', '', '', '', ''], ['4', 'torre b', '', '', '', '']],
      torres, unidadesPorTorre, pavimentosPorTorre,
    });
    expect(plano.map(p => p.acao)).toEqual(['erro', 'erro', 'erro', 'nova', 'erro']);
    expect(plano[0].detalhe).toMatch(/não existe/);
    expect(plano[1].detalhe).toMatch(/não é número/);
    expect(plano[2].detalhe).toMatch(/Vista/);
    expect(plano[4].detalhe).toMatch(/repetida.*linha 5/);
  });

  it('exportação → planilha → importação = tudo sem mudança (ida e volta)', async () => {
    const linhasExp = linhasDaExportacaoDeUnidades(torres, unidadesPorTorre, pavimentosPorTorre);
    expect(linhasExp[0]).toMatchObject({ torre: 'Torre A', unidade: '101', pavimento: 'Tipo 1', total: 60 });
    const blob = await gerarPlanilha({ aba: ABA_UNIDADES, colunas: COLUNAS_UNIDADES, linhas: linhasExp, instrucoes: INSTRUCOES_UNIDADES });
    const { linhas, erro } = await lerPlanilha(await blob.arrayBuffer(), ABA_UNIDADES);
    expect(erro).toBeUndefined();
    const { plano } = planejarUnidades({ linhas, torres, unidadesPorTorre, pavimentosPorTorre });
    expect(plano.map(p => p.acao)).toEqual(['sem-mudanca']);
  });
});

describe('Unidades › Elevação (29/11/2026)', () => {
  // Térreo +0,00 e Tipo (andar 1 a 10) a cada 3,00 m (pé-direito do cálculo).
  const cab = ['Torre', 'Unidade', 'Andar', 'Elevação (m)'];
  const comDigitada = { tA: [un('u101', 'tA', '101', { floor: 1, floor_id: 'tipo' }), un('u201', 'tA', '201', { floor: 2, floor_id: 'tipo', elevacao_m: 6.4 })], tB: [] };

  it('exporta a que vale: a do pavimento ou a digitada', () => {
    const exp = linhasDaExportacaoDeUnidades(torres, comDigitada, pavimentosPorTorre);
    expect(exp.map(l => l.elevacao)).toEqual([3, 6.4]);
  });

  it('igual à do pavimento = segue o pavimento (null); outra = digitada; em branco não mexe', () => {
    const { plano } = planejarUnidades({ linhas: [cab, ['Torre A', '101', '', '3,25'], ['Torre A', '201', '', '+6,00'], ['Torre A', '101', '', '']], torres, unidadesPorTorre: comDigitada, pavimentosPorTorre });
    expect(plano[0]).toMatchObject({ acao: 'atualiza', gravar: { dados: { elevacao_m: 3.25 } } });
    expect(plano[0].detalhe).toMatch(/Elevação do pavimento → \+3,25 m/);
    expect(plano[1]).toMatchObject({ acao: 'atualiza', gravar: { dados: { elevacao_m: null } } });
    expect(plano[1].detalhe).toMatch(/Elevação \+6,40 m → do pavimento/);
  });

  it('mudando o andar, compara com a do pavimento novo', () => {
    const { plano } = planejarUnidades({ linhas: [cab, ['Torre A', '101', '3', '9']], torres, unidadesPorTorre: comDigitada, pavimentosPorTorre });
    expect((plano[0].gravar as { dados: object }).dados).toMatchObject({ floor: 3 });
    expect((plano[0].gravar as { dados: object }).dados).not.toHaveProperty('elevacao_m');   // 9 = a do andar 3, e já era null
  });

  it('elevação inválida é erro da linha', () => {
    const { plano } = planejarUnidades({ linhas: [cab, ['Torre A', '101', '', 'térreo']], torres, unidadesPorTorre: comDigitada, pavimentosPorTorre });
    expect(plano[0]).toMatchObject({ acao: 'erro', detalhe: expect.stringMatching(/Elevação: "térreo"/) });
  });

  it('ida e volta com elevação digitada e do pavimento: sem mudança', async () => {
    const blob = await gerarPlanilha({ aba: ABA_UNIDADES, colunas: COLUNAS_UNIDADES, linhas: linhasDaExportacaoDeUnidades(torres, comDigitada, pavimentosPorTorre), instrucoes: [] });
    const { linhas } = await lerPlanilha(await blob.arrayBuffer(), ABA_UNIDADES);
    expect(planejarUnidades({ linhas, torres, unidadesPorTorre: comDigitada, pavimentosPorTorre }).plano.map(p => p.acao)).toEqual(['sem-mudanca', 'sem-mudanca']);
  });
});

describe('Áreas comuns', () => {
  const hall = { id: 'c1', empreendimento_id: 'e1', tower_id: 'tA', floor_id: 'tipo', name: 'Hall', category: 'CIRCULACAO_HORIZONTAL', area: 3, is_vendavel: false, created_at: '', updated_at: '' } as EmpreendimentoCommonArea;
  const base = { empreendimentoId: 'e1', areas: [hall], torres, pavimentosPorTorre };
  const cab = ['Nome', 'Categoria', 'Torre', 'Pavimento', 'Área por andar (m²)', 'Vendável'];

  it('reconhece por torre + pavimento + nome; atualiza a área', () => {
    const { plano } = planejarAreasComuns({ ...base, linhas: [cab, ['hall', 'Circulação horizontal', 'Torre A', 'tipo', '3,5', '']] });
    expect(plano[0]).toMatchObject({ acao: 'atualiza', gravar: { tipo: 'atualizar', areaId: 'c1', dados: { area: 3.5 } } });
  });

  it('nova área: no pavimento-modelo, com total pelas repetições; sem torre = empreendimento', () => {
    const { plano } = planejarAreasComuns({ ...base, linhas: [cab, ['Escada', 'circulacao vertical', 'Torre A', 'Tipo', '8', ''], ['Piscina', 'Lazer', '', '', '120', 'não']] });
    expect(plano[0]).toMatchObject({ acao: 'nova', gravar: { dados: { name: 'Escada', category: 'CIRCULACAO_VERTICAL', tower_id: 'tA', floor_id: 'tipo', floor: 1, area: 8 } } });
    expect(plano[0].detalhe).toMatch(/80 m² no total/);
    expect(plano[1]).toMatchObject({ acao: 'nova', gravar: { dados: { tower_id: null, floor_id: null, category: 'LAZER', is_vendavel: false } } });
  });

  it('erros: categoria, torre, pavimento, pavimento sem torre, repetida', () => {
    const { plano } = planejarAreasComuns({ ...base, linhas: [cab,
      ['A', 'Cozinha', '', '', '', ''], ['B', 'Lazer', 'Torre Z', '', '', ''], ['C', 'Lazer', 'Torre A', 'Cobertura', '', ''],
      ['D', 'Lazer', '', 'Tipo', '', ''], ['E', 'Lazer', '', '', '', ''], ['e', 'Lazer', '', '', '', '']] });
    expect(plano.map(p => p.acao)).toEqual(['erro', 'erro', 'erro', 'erro', 'nova', 'erro']);
  });

  it('ida e volta sem mudança', async () => {
    const pavimentos = new Map(pavimentosPorTorre.tA.map(f => [f.id, f] as const));
    const exp = linhasDaExportacaoDeAreasComuns([hall], torres, pavimentos);
    expect(exp[0]).toMatchObject({ pavimento: 'Tipo', andares: 10, total: 30, categoria: 'Circulação horizontal' });
    const blob = await gerarPlanilha({ aba: ABA_AREAS_COMUNS, colunas: COLUNAS_AREAS_COMUNS, linhas: exp, instrucoes: [] });
    const { linhas } = await lerPlanilha(await blob.arrayBuffer(), ABA_AREAS_COMUNS);
    expect(planejarAreasComuns({ ...base, linhas }).plano.map(p => p.acao)).toEqual(['sem-mudanca']);
  });

  it('Elevação (29/11/2026): exporta a do 1º andar do pavimento; digitada grava; igual volta a seguir; ida e volta sem mudança', async () => {
    const pisosPorTorre = new Map([['tA', pisosDaTorre({ id: 'tA', name: 'Torre A' }, pavimentosPorTorre.tA)]]);
    const pavimentos = new Map(pavimentosPorTorre.tA.map(f => [f.id, f] as const));
    const exp = linhasDaExportacaoDeAreasComuns([hall], torres, pavimentos, pisosPorTorre);
    expect(exp[0].elevacao).toBe(3);
    const cabE = ['Nome', 'Categoria', 'Torre', 'Pavimento', 'Elevação (m)'];
    const { plano } = planejarAreasComuns({ ...base, pisosPorTorre, linhas: [cabE, ['Hall', 'Circulação horizontal', 'Torre A', 'Tipo', '3,10']] });
    expect(plano[0]).toMatchObject({ acao: 'atualiza', gravar: { dados: { elevacao_m: 3.1 } } });
    const manual = { ...hall, elevacao_m: 3.1 };
    const volta = planejarAreasComuns({ ...base, areas: [manual], pisosPorTorre, linhas: [cabE, ['Hall', 'Circulação horizontal', 'Torre A', 'Tipo', '3']] });
    expect(volta.plano[0]).toMatchObject({ acao: 'atualiza', gravar: { dados: { elevacao_m: null } } });
    const blob = await gerarPlanilha({ aba: ABA_AREAS_COMUNS, colunas: COLUNAS_AREAS_COMUNS, linhas: linhasDaExportacaoDeAreasComuns([manual], torres, pavimentos, pisosPorTorre), instrucoes: [] });
    const { linhas } = await lerPlanilha(await blob.arrayBuffer(), ABA_AREAS_COMUNS);
    expect(planejarAreasComuns({ ...base, areas: [manual], pisosPorTorre, linhas }).plano.map(p => p.acao)).toEqual(['sem-mudanca']);
  });
});
