import { describe, it, expect } from 'vitest';
import { dividirNaBarra, LUGARES_NA_BARRA } from '../utils/barraDoCelular';
import { abasDoCelularCliente, ORDEM_DO_CELULAR_CLIENTE, ROTULO_CURTO_CLIENTE, CLIENT_PORTAL_TAB_IDS, GRUPO_NEGOCIO } from '../utils/clientPortalTabs';

// Plano docs/planos/2026-11-29-portal-cliente-celular.md, F1.1.
describe('dividirNaBarra — régua comum dos portais no celular', () => {
  const ordem = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const;

  it('3 abas: todas na barra, sem "Mais"', () => {
    expect(dividirNaBarra(['c', 'a', 'b'], ordem)).toEqual({ barra: ['a', 'b', 'c'], mais: [] });
  });

  it('5 abas: cabem todas, sem "Mais"', () => {
    expect(LUGARES_NA_BARRA).toBe(5);
    expect(dividirNaBarra(['a', 'b', 'c', 'd', 'e'], ordem)).toEqual({ barra: ['a', 'b', 'c', 'd', 'e'], mais: [] });
  });

  it('6+ abas: 4 na barra, o resto no "Mais", na ordem do celular', () => {
    expect(dividirNaBarra(['g', 'f', 'e', 'd', 'c', 'b', 'a'], ordem)).toEqual({ barra: ['a', 'b', 'c', 'd'], mais: ['e', 'f', 'g'] });
  });

  it('id fora da ordem não entra', () => {
    expect(dividirNaBarra(['a', 'zzz'], ordem)).toEqual({ barra: ['a'], mais: [] });
  });
});

describe('Portal do Cliente no celular', () => {
  it('a ordem do celular tem todas as abas do portal, uma vez cada', () => {
    expect([...ORDEM_DO_CELULAR_CLIENTE].sort()).toEqual([...CLIENT_PORTAL_TAB_IDS].sort());
  });

  it('condômino com 3 abas (caso real de 29/11): sem "Mais"', () => {
    expect(abasDoCelularCliente(['financeiro', 'manutencao', 'condominio']))
      .toEqual({ barra: ['financeiro', 'condominio', 'manutencao'], mais: [] });
  });

  it('comprador com o preset de Vendas + condomínio (12 abas): Início, Financeiro, Condomínio, Obra + Mais', () => {
    const r = abasDoCelularCliente(['dashboard', 'unidade', 'jornada', 'obra', 'visual', 'personalizacao', 'diario', 'documentos', 'contratos', 'financeiro', 'suporte', 'condominio']);
    expect(r.barra).toEqual(['dashboard', 'financeiro', 'condominio', 'obra']);
    expect(r.mais).toEqual(['documentos', 'contratos', 'suporte', 'unidade', 'jornada', 'diario', 'visual', 'personalizacao']);
  });

  // Plano 2026-12-02-portal-cliente-minha-compra-celular, item 1.
  it('grupo "Minha compra" (caso real do José Roberto, 02/12): um item só, no lugar do Financeiro, sem "Mais"', () => {
    expect(abasDoCelularCliente(['condominio', 'financeiro', 'documentos', 'unidade', 'contratos'], ['contratos', 'financeiro']))
      .toEqual({ barra: [GRUPO_NEGOCIO, 'condominio', 'documentos', 'unidade'], mais: [] });
  });

  it('grupo com o preset de Vendas + condomínio (12 abas): Contratos e Financeiro saem soltos e o grupo entra', () => {
    const r = abasDoCelularCliente(
      ['dashboard', 'unidade', 'jornada', 'obra', 'visual', 'personalizacao', 'diario', 'documentos', 'contratos', 'financeiro', 'suporte', 'condominio'],
      ['contratos', 'financeiro']);
    expect(r.barra).toEqual(['dashboard', GRUPO_NEGOCIO, 'condominio', 'obra']);
    expect(r.mais).toEqual(['documentos', 'suporte', 'unidade', 'jornada', 'diario', 'visual', 'personalizacao']);
  });

  it('grupo cujas abas não estão liberadas não cria item', () => {
    expect(abasDoCelularCliente(['condominio', 'documentos'], ['financeiro']))
      .toEqual({ barra: ['condominio', 'documentos'], mais: [] });
  });

  it('todo rótulo curto é uma palavra, sem caixa alta', () => {
    for (const id of CLIENT_PORTAL_TAB_IDS) {
      const r = ROTULO_CURTO_CLIENTE[id];
      expect(r).toMatch(/^\S+$/);
      expect(r).not.toBe(r.toUpperCase());
    }
  });
});
