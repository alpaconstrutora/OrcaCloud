/**
 * VARIAÇÕES DE UM MODELO DE ESQUADRIA — 3b (09/12/2026). Como família e tipos do Revit: "P1" agrupa "P1 · 70",
 * "P1 · 80"… O COMUM (tipo, peitoril, embutida, folhas, vidro, item de orçamento) vale para todas; a largura e a altura
 * são de cada variação. Cada variação vira uma linha completa com o `grupo` — é o nome dela que vai para a peça.
 */
import { describe, expect, it } from 'vitest';
import {
  comumDoTipo,
  dadosDasVariacoes,
  nomeDaVariacao,
  validarGrupo,
  variacoesDoGrupo,
  type ComumDoGrupo,
  type Variacao,
} from '../utils/blueprintVariacoesDeEsquadria';
import type { TipoDeEsquadria } from '../services/blueprintOpeningTypeService';

const tipo = (id: string, nome: string, widthMm: number, grupo: string | null, heightMm = 2100): TipoDeEsquadria => ({
  id, organizationId: 'o1', nome, kind: 'door', widthMm, heightMm, sillMm: 0, embutida: false, itemCode: 'ESQ-1', descricao: 'Porta', vidro: null,
  configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] }, materiais: {}, grupo, active: true, createdAt: '', updatedAt: '',
});
const COMUM: ComumDoGrupo = { kind: 'door', sillMm: 0, embutida: false, itemCode: 'ESQ-2', descricao: 'Porta lisa', vidro: null, configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] }, materiais: {} };
const V = (nome: string, widthMm: number, heightMm = 2100, id: string | null = null): Variacao => ({ id, nome, widthMm, heightMm });

describe('variações de esquadria', () => {
  it('as variações do grupo, pela largura', () => {
    const tipos = [tipo('a', 'P1 · 90', 900, 'P1'), tipo('b', 'J1', 1200, null), tipo('c', 'P1 · 70', 700, 'P1')];
    expect(variacoesDoGrupo(tipos, 'P1').map((v) => v.nome)).toEqual(['P1 · 70', 'P1 · 90']);
  });

  it('o nome sugerido: a largura em cm; com a altura quando difere da do grupo', () => {
    expect(nomeDaVariacao('P1', 800)).toBe('P1 · 80');
    expect(nomeDaVariacao('J2', 1000, 1500)).toBe('J2 · 100 × 150');
    expect(nomeDaVariacao('P1', 825)).toBe('P1 · 82,5');
  });

  it('o comum vai para TODAS; largura, altura e nome ficam os de cada uma; o grupo vai junto', () => {
    const dados = dadosDasVariacoes('P1', COMUM, [V('P1 · 70', 700), V('P1 · 80', 800, 2150)]);
    expect(dados).toEqual([
      { ...COMUM, nome: 'P1 · 70', widthMm: 700, heightMm: 2100, grupo: 'P1' },
      { ...COMUM, nome: 'P1 · 80', widthMm: 800, heightMm: 2150, grupo: 'P1' },
    ]);
  });

  it('o comum de um tipo existente (o editor abre por ele)', () => {
    expect(comumDoTipo(tipo('a', 'P1', 800, null))).toEqual({ kind: 'door', sillMm: 0, embutida: false, itemCode: 'ESQ-1', descricao: 'Porta', vidro: null, configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] }, materiais: {} });
  });

  describe('validarGrupo — o motivo do Gravar desligado', () => {
    const outros = [tipo('x', 'J1', 1200, null), tipo('p', 'P1 · 80', 800, 'P1')];
    it('tudo certo: null (o próprio nome da variação, pelo id, não conta como repetido)', () => {
      expect(validarGrupo('P1', COMUM, [V('P1 · 80', 800, 2100, 'p'), V('P1 · 90', 900)], outros)).toBeNull();
    });
    it('grupo vazio, sem variação, nome vazio ou repetido', () => {
      expect(validarGrupo(' ', COMUM, [V('a', 800)], outros)).toBe('Dê um nome ao modelo');
      expect(validarGrupo('P1', COMUM, [], outros)).toBe('O modelo precisa de pelo menos uma variação');
      expect(validarGrupo('P1', COMUM, [V(' ', 800)], outros)).toBe('Dê um nome a cada variação');
      expect(validarGrupo('P1', COMUM, [V('P1 · 90', 900), V('P1 · 90', 900)], outros)).toBe("Duas variações com o nome 'P1 · 90'");
      expect(validarGrupo('P1', COMUM, [V('J1', 900)], outros)).toBe("Já existe um modelo 'J1' na organização");
    });
    it('medida fora do plausível', () => {
      expect(validarGrupo('P1', COMUM, [V('P1 · 20', 200)], outros)).toBe("'P1 · 20': largura entre 30 e 600 cm");
      expect(validarGrupo('P1', COMUM, [V('P1 · 80', 800, 9000, 'p')], outros)).toBe("'P1 · 80': altura entre 30 e 600 cm");
    });
    it('folhas que o kernel recusaria: o motivo dele', () => {
      const ruim: ComumDoGrupo = { ...COMUM, configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 60 }] } };
      expect(validarGrupo('P1', ruim, [V('P1 · 80', 800, 2100, 'p')], outros)).toMatch(/^Folhas: /);
    });
  });
});

describe('material por parte nas variações (frente 3a)', () => {
  it('o comum leva os materiais, e cada variação gravada também', () => {
    const comum = { ...COMUM, materiais: { VIDRO: 'VID-6' } };
    expect(comumDoTipo(comum).materiais).toEqual({ VIDRO: 'VID-6' });
    expect(dadosDasVariacoes('P1', comum, [V('P1 · 80', 800)])[0].materiais).toEqual({ VIDRO: 'VID-6' });
  });

  it('material por parte sem folhas desenhadas: o Gravar diz para configurar as folhas', () => {
    expect(validarGrupo('P1', { ...COMUM, configuracao: null, materiais: { VIDRO: 'VID-6' } }, [V('P1 · 80', 800)], [])).toBe('Configure as folhas para orçar as partes');
    expect(validarGrupo('P1', { ...COMUM, configuracao: null, materiais: {} }, [V('P1 · 80', 800)], [])).toBeNull();
  });
});
