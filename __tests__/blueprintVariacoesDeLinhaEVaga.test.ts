/**
 * GUARDA-CORPO, MURO E VAGA NO EDITOR COMUM (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`).
 *
 * As três famílias ganham as variações da 3c: o modelo "GC vidro" agrupa "GC vidro · 110", "GC vidro · 120"… O COMUM
 * (guarda-corpo: tipo, vedação, item, peças; muro: tipo, mureta; vaga: tipo) vale para todas; as medidas próprias
 * (guarda-corpo e muro: altura e espessura; vaga: largura e comprimento) são de cada variação. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import {
  medidaPrincipal,
  nomeAutomaticoDaVariacao,
  propriedadesDasVariacoes,
  validarGrupoDoCatalogo,
  variacoesDoGrupoDoCatalogo,
  type ComumDaVaga,
  type ComumDoGuardaCorpo,
  type ComumDoMuro,
} from '../utils/blueprintVariacoesDoCatalogo';
import { pecasPadrao } from '../utils/blueprintGuardaCorpoPecas';
import type { TipoDoCatalogo } from '../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDeGuardaCorpo, PropriedadesDeMuro, PropriedadesDeVaga } from '../utils/blueprintTipos';

const pecas = pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100, 50);
const gc: ComumDoGuardaCorpo = { tipo: 'GUARDA_CORPO', material: 'VIDRO', itemCode: ' X-1 ', descricao: ' Guarda-corpo de vidro ', pecas };
const muro: ComumDoMuro = { tipo: 'MURETA_COM_GRADE', alturaDaMuretaMm: 600 };
const vaga: ComumDaVaga = { tipo: 'PCD' };

const tipo = (id: string, nome: string, propriedades: TipoDoCatalogo['propriedades']): TipoDoCatalogo => ({ id, organizationId: 'org', familia: propriedades.familia, nome, propriedades, active: true });

describe('propriedades das variações — guarda-corpo, muro e vaga', () => {
  it('guarda-corpo: tipo, vedação, item e peças comuns; altura e espessura de cada variação', () => {
    const [a, b] = propriedadesDasVariacoes('GUARDA_CORPO', ' GC vidro ', gc, [
      { id: 'a', nome: 'GC vidro · 110', alturaMm: 1100, espessuraMm: 50 },
      { id: null, nome: 'GC vidro · 120', alturaMm: 1200, espessuraMm: 60 },
    ]).map((l) => l.propriedades as PropriedadesDeGuardaCorpo);
    expect(a).toEqual({ familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: 'X-1', descricao: 'Guarda-corpo de vidro', pecas, grupo: 'GC vidro' });
    expect(b).toMatchObject({ alturaMm: 1200, espessuraMm: 60, pecas, grupo: 'GC vidro' });
  });

  it('guarda-corpo sem peças: a chave nem vai (o modelo sem lista não apaga a da peça ao aplicar)', () => {
    const [l] = propriedadesDasVariacoes('GUARDA_CORPO', 'GC', { ...gc, pecas: undefined, itemCode: '', descricao: '' }, [{ id: null, nome: 'GC · 110', alturaMm: 1100, espessuraMm: 50 }]);
    expect('pecas' in l.propriedades).toBe(false);
    expect(l.propriedades).toMatchObject({ itemCode: '', descricao: '' });
  });

  it('muro: mureta só na mureta com grade', () => {
    const [m] = propriedadesDasVariacoes('MURO', 'Divisa', muro, [{ id: null, nome: 'Divisa · 200', alturaMm: 2000, espessuraMm: 150 }]).map((l) => l.propriedades as PropriedadesDeMuro);
    expect(m).toEqual({ familia: 'MURO', tipo: 'MURETA_COM_GRADE', alturaMm: 2000, espessuraMm: 150, alturaDaMuretaMm: 600, grupo: 'Divisa' });
    const [a] = propriedadesDasVariacoes('MURO', 'Divisa', { tipo: 'ALVENARIA', alturaDaMuretaMm: 600 }, [{ id: null, nome: 'Divisa · 200', alturaMm: 2000, espessuraMm: 150 }]);
    expect('alturaDaMuretaMm' in a.propriedades).toBe(false);
  });

  it('vaga: tipo comum; largura e comprimento de cada variação', () => {
    const [v] = propriedadesDasVariacoes('VAGA', 'PCD', vaga, [{ id: 'v', nome: 'PCD · 370 × 500', larguraMm: 3700, comprimentoMm: 5000 }]);
    expect(v.propriedades as PropriedadesDeVaga).toEqual({ familia: 'VAGA', tipo: 'PCD', larguraMm: 3700, comprimentoMm: 5000, grupo: 'PCD' });
  });
});

describe('medida principal, nome automático e ordem', () => {
  it('guarda-corpo e muro: a altura; vaga, móvel e escada: a largura', () => {
    expect(medidaPrincipal('GUARDA_CORPO')).toBe('altura');
    expect(medidaPrincipal('MURO')).toBe('altura');
    expect(medidaPrincipal('VAGA')).toBe('largura');
    expect(medidaPrincipal('COMPONENTE')).toBe('largura');
    expect(medidaPrincipal('ESCADA')).toBe('largura');
  });

  it('o nome automático segue a medida da família', () => {
    expect(nomeAutomaticoDaVariacao('GUARDA_CORPO', 'GC vidro', { altura: '1100', espessura: '50' })).toBe('GC vidro · 110');
    expect(nomeAutomaticoDaVariacao('MURO', 'Divisa', { altura: '2000', espessura: '150' })).toBe('Divisa · 200');
    expect(nomeAutomaticoDaVariacao('VAGA', 'Comum', { largura: '2500', comprimento: '5000' })).toBe('Comum · 250 × 500');
    expect(nomeAutomaticoDaVariacao('COMPONENTE', 'Vaso R', { largura: '400', profundidade: '650', altura: '400' })).toBe('Vaso R · 40');
    expect(nomeAutomaticoDaVariacao('GUARDA_CORPO', 'GC', { altura: '' })).toBeNull();
    expect(nomeAutomaticoDaVariacao('GUARDA_CORPO', '  ', { altura: '1100' })).toBeNull();
  });

  it('as variações do grupo vêm pela medida principal', () => {
    const p = (alturaMm: number): PropriedadesDeGuardaCorpo => ({ familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm, espessuraMm: 50, itemCode: '', descricao: '', grupo: 'GC' });
    const tipos = [tipo('b', 'GC · 120', p(1200)), tipo('a', 'GC · 110', p(1100)), tipo('c', 'Outro', { ...p(900), grupo: 'X' })];
    expect(variacoesDoGrupoDoCatalogo(tipos, 'GUARDA_CORPO', 'GC').map((t) => t.id)).toEqual(['a', 'b']);
  });
});

describe('motivo do Gravar desligado — guarda-corpo, muro e vaga', () => {
  const todos = [tipo('x', 'GC velho', { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'METALICO', alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '' })];

  it('guarda-corpo: altura e espessura nas faixas; nome único na família', () => {
    const v = (alturaMm: number, espessuraMm = 50) => [{ id: null, nome: 'GC · x', alturaMm, espessuraMm }];
    expect(validarGrupoDoCatalogo('GUARDA_CORPO', 'GC', gc, v(1100), todos)).toBeNull();
    expect(validarGrupoDoCatalogo('GUARDA_CORPO', 'GC', gc, v(50), todos)).toBe("'GC · x': altura entre 10 e 300 cm");
    expect(validarGrupoDoCatalogo('GUARDA_CORPO', 'GC', gc, v(1100, 0), todos)).toBe("'GC · x': espessura entre 1 e 60 cm");
    expect(validarGrupoDoCatalogo('GUARDA_CORPO', 'GC', gc, [{ id: null, nome: 'gc velho', alturaMm: 1100, espessuraMm: 50 }], todos)).toBe("Já existe um modelo 'gc velho' nesta família");
  });

  it('muro: a mureta fica abaixo da altura de TODA variação', () => {
    const vs = [
      { id: null, nome: 'M · 200', alturaMm: 2000, espessuraMm: 150 },
      { id: null, nome: 'M · 50', alturaMm: 500, espessuraMm: 150 },
    ];
    expect(validarGrupoDoCatalogo('MURO', 'M', muro, vs, [])).toBe("'M · 50': a mureta (60 cm) tem de ficar abaixo da altura do muro");
    expect(validarGrupoDoCatalogo('MURO', 'M', { ...muro, alturaDaMuretaMm: 0 }, vs.slice(0, 1), [])).toBe('Mureta maior que zero');
    expect(validarGrupoDoCatalogo('MURO', 'M', { tipo: 'ALVENARIA', alturaDaMuretaMm: 0 }, vs, [])).toBeNull();
    expect(validarGrupoDoCatalogo('MURO', 'M', { tipo: 'ALVENARIA' }, [{ id: null, nome: 'M · 10', alturaMm: 100, espessuraMm: 150 }], [])).toBe("'M · 10': altura entre 30 e 600 cm");
  });

  it('vaga: largura e comprimento nas faixas', () => {
    expect(validarGrupoDoCatalogo('VAGA', 'V', vaga, [{ id: null, nome: 'V', larguraMm: 2500, comprimentoMm: 5000 }], [])).toBeNull();
    expect(validarGrupoDoCatalogo('VAGA', 'V', vaga, [{ id: null, nome: 'V', larguraMm: 500, comprimentoMm: 5000 }], [])).toBe("'V': largura entre 80 e 600 cm");
    expect(validarGrupoDoCatalogo('VAGA', 'V', vaga, [{ id: null, nome: 'V', larguraMm: 2500, comprimentoMm: NaN }], [])).toBe("'V': comprimento entre 150 e 1000 cm");
  });
});
