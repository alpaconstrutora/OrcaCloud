/**
 * PÁGINA DE VENDA — "Prédio que gira" (docs/planos/2026-12-17-predio-que-gira.md, P0): os filtros e a lista da casca,
 * e a cena 3D pintada pela situação da página. Dados fictícios.
 */
import { describe, expect, it } from 'vitest';
import {
  FILTRO_VAZIO, foraDoFiltro, opcoesDoFiltro, passaNoFiltro, resumoDoGiro, unidadesNaOrdemDaLista,
} from '../utils/paginaDeVenda/predioQueGira';
import { cenaPelaSituacao } from '../utils/paginaDeVenda/giro3d';
import type { UnidadeDaPagina } from '../utils/paginaDeVenda/fachadaQueAcende';
import type { CenaDoEspelho, PrismaDoEspelho } from '../utils/espelhoDeVendas3d';

const u = (id: string, andar: number | null, situacao: UnidadeDaPagina['situacao'], tipologia: string | null = 'Tipo 1', quartos: number | null = 2): UnidadeDaPagina => ({
  id, nome: id, tipologia, area_privativa: 80, andar, quartos, suites: null, vagas: 1, situacao, preco: null,
});
const UNIDADES = [u('101', 1, 'disponivel'), u('102', 1, 'vendida', 'Tipo 2', 3), u('1001', 10, 'reservada'), u('201', 2, 'disponivel', 'Tipo 2', 3), u('T', null, 'indisponivel', null, null)];

describe('filtros da casca', () => {
  it('conta por situação e só oferece tipologia/quartos com mais de um valor', () => {
    const o = opcoesDoFiltro(UNIDADES);
    expect(o.contagem).toEqual({ disponivel: 2, reservada: 1, vendida: 1, indisponivel: 1 });
    expect(o.tipologias).toEqual(['Tipo 1', 'Tipo 2']);
    expect(o.quartos).toEqual([2, 3]);
    expect(opcoesDoFiltro([u('1', 1, 'disponivel')]).tipologias).toEqual([]);
  });

  it('o filtro combina situação, tipologia e quartos; fora do filtro é o que o palco esmaece', () => {
    const f = { situacao: 'disponivel' as const, tipologia: 'Tipo 2', quartos: 3 };
    expect(UNIDADES.filter(x => passaNoFiltro(x, f)).map(x => x.id)).toEqual(['201']);
    expect([...foraDoFiltro(UNIDADES, f)].sort()).toEqual(['1001', '101', '102', 'T']);
    expect(foraDoFiltro(UNIDADES, FILTRO_VAZIO).size).toBe(0);
  });

  it('a lista vai do andar de cima para o de baixo, pelo número (101 antes de 102, sem andar no fim)', () => {
    expect(unidadesNaOrdemDaLista(UNIDADES).map(x => x.id)).toEqual(['1001', '201', '101', '102', 'T']);
  });

  it('resumo', () => {
    expect(resumoDoGiro(UNIDADES)).toBe('2 disponíveis de 5');
    expect(resumoDoGiro([u('1', 1, 'disponivel')])).toBe('1 disponível de 1');
    expect(resumoDoGiro([])).toBe('Nenhuma unidade');
  });
});

describe('cenaPelaSituacao (palco 3D)', () => {
  const prisma = (unitId: string | null, status: PrismaDoEspelho['status']): PrismaDoEspelho => ({
    chave: String(unitId), unitId, torreId: 't', torre: 'A', andar: 1, nomeDoAndar: '1º', rotulo: unitId, anel: [], baseMm: 0, topoMm: 3000, status, abaixoDoSolo: false,
  });
  it('pinta pela situação da página; unidade que a página não tem vira piso neutro', () => {
    const prismas = [prisma('101', 'available'), prisma('102', 'available'), prisma('x', 'sold'), prisma(null, null)];
    const cena = { prismas, prismasSimplificados: prismas } as unknown as CenaDoEspelho;
    const r = cenaPelaSituacao(cena, UNIDADES);
    expect(r.prismas.map(p => [p.unitId, p.status])).toEqual([['101', 'available'], ['102', 'sold'], [null, null], [null, null]]);
    expect(r.prismasSimplificados).toBe(r.prismas);
  });
});
