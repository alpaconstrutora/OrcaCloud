/**
 * PLANTA DE FUNDO NOS PAVIMENTOS (12/12/2026) — as regras puras.
 *
 * Pedido: *"cada pavimento teria sua planta de fundo, podendo ser ocultado /
 * exbido assim como é feito com a sessao camadas"*. O estado de cada prancha
 * (visível / meio-tom / oculta) é preferência de quem olha: salvo no navegador,
 * saneado como o do mapa de fundo — nunca no banco.
 *
 * Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import {
  FATOR_DO_MEIO_TOM,
  agruparPranchasPorPavimento,
  algumaPranchaAVista,
  alternarMeioTomDaPrancha,
  alternarOlhoDaPrancha,
  estadoDaPrancha,
  esquecerPrancha,
  mostrarTodasAsPranchas,
  nivelDoFundo,
  ocultarPranchas,
  opacidadeNaTela,
  pranchaTemDesenho,
  sanearEstadosDasPranchas,
} from '../utils/blueprintPranchasDeFundo';

const p = (id: string, level_id: string | null, nome_arquivo = 'planta.png') => ({ id, level_id, nome_arquivo });

describe('sanearEstadosDasPranchas', () => {
  it('lixo no navegador vira mapa vazio (todas visíveis)', () => {
    expect(sanearEstadosDasPranchas(null)).toEqual({});
    expect(sanearEstadosDasPranchas('x')).toEqual({});
    expect(sanearEstadosDasPranchas([1, 2])).toEqual({});
    expect(sanearEstadosDasPranchas(42)).toEqual({});
  });

  it('descarta valor inválido e o VISIVEL (o padrão não precisa ser guardado)', () => {
    expect(
      sanearEstadosDasPranchas({ a: 'OCULTA', b: 'ATENUADA', c: 'VISIVEL', d: 'QUALQUER', e: 3 }),
    ).toEqual({ a: 'OCULTA', b: 'ATENUADA' });
  });
});

describe('olho e meio-tom de uma prancha', () => {
  it('sem registro, a prancha é visível', () => {
    expect(estadoDaPrancha({}, 'u1')).toBe('VISIVEL');
  });

  it('o olho alterna visível ↔ oculta; a oculta volta visível', () => {
    const oculta = alternarOlhoDaPrancha({}, 'u1');
    expect(estadoDaPrancha(oculta, 'u1')).toBe('OCULTA');
    expect(estadoDaPrancha(alternarOlhoDaPrancha(oculta, 'u1'), 'u1')).toBe('VISIVEL');
    // O olho sobre o meio-tom esconde.
    expect(estadoDaPrancha(alternarOlhoDaPrancha({ u1: 'ATENUADA' }, 'u1'), 'u1')).toBe('OCULTA');
  });

  it('o meio-tom alterna; a oculta volta em meio-tom (como o mapa)', () => {
    expect(estadoDaPrancha(alternarMeioTomDaPrancha({}, 'u1'), 'u1')).toBe('ATENUADA');
    expect(estadoDaPrancha(alternarMeioTomDaPrancha({ u1: 'ATENUADA' }, 'u1'), 'u1')).toBe('VISIVEL');
    expect(estadoDaPrancha(alternarMeioTomDaPrancha({ u1: 'OCULTA' }, 'u1'), 'u1')).toBe('ATENUADA');
  });

  it('mexer numa prancha não toca as outras', () => {
    const e = alternarOlhoDaPrancha({ u2: 'ATENUADA' }, 'u1');
    expect(e).toEqual({ u1: 'OCULTA', u2: 'ATENUADA' });
  });

  it('esquecer apaga o registro de uma prancha removida', () => {
    expect(esquecerPrancha({ u1: 'OCULTA', u2: 'ATENUADA' }, 'u1')).toEqual({ u2: 'ATENUADA' });
  });
});

describe('ocultar / mostrar todas (o "Ocultar todas" de Camadas)', () => {
  it('ocultar todas esconde as pranchas dadas e preserva as de outros estudos', () => {
    expect(ocultarPranchas({ outro: 'ATENUADA' }, ['u1', 'u2'])).toEqual({ outro: 'ATENUADA', u1: 'OCULTA', u2: 'OCULTA' });
  });

  it('mostrar todas devolve as pranchas dadas ao visível (inclusive meio-tom)', () => {
    expect(mostrarTodasAsPranchas({ u1: 'OCULTA', u2: 'ATENUADA', outro: 'OCULTA' }, ['u1', 'u2'])).toEqual({ outro: 'OCULTA' });
  });

  it('alguma à vista', () => {
    expect(algumaPranchaAVista({}, [])).toBe(false);
    expect(algumaPranchaAVista({ u1: 'OCULTA' }, ['u1'])).toBe(false);
    expect(algumaPranchaAVista({ u1: 'OCULTA' }, ['u1', 'u2'])).toBe(true);
    expect(algumaPranchaAVista({ u1: 'ATENUADA' }, ['u1'])).toBe(true);
  });
});

describe('opacidadeNaTela', () => {
  it('oculta não vai à tela; meio-tom clareia sem perder a opacidade escolhida', () => {
    expect(opacidadeNaTela(0.8, 'OCULTA')).toBeNull();
    expect(opacidadeNaTela(0.8, 'VISIVEL')).toBe(0.8);
    expect(opacidadeNaTela(0.8, 'ATENUADA')).toBeCloseTo(0.8 * FATOR_DO_MEIO_TOM);
  });
});

describe('agruparPranchasPorPavimento', () => {
  const niveis = [{ id: 'L1' }, { id: 'L2' }];

  it('agrupa por pavimento, na ordem em que vieram', () => {
    const g = agruparPranchasPorPavimento([p('a', 'L1'), p('b', 'L2'), p('c', 'L1')], niveis);
    expect(g.porNivel.L1.map((x) => x.id)).toEqual(['a', 'c']);
    expect(g.porNivel.L2.map((x) => x.id)).toEqual(['b']);
    expect(g.semPavimento).toEqual([]);
  });

  it('SEM PAVIMENTO: nível nulo e nível que não existe mais (pavimento removido)', () => {
    const g = agruparPranchasPorPavimento([p('a', null), p('b', 'L9'), p('c', 'L1')], niveis);
    expect(g.semPavimento.map((x) => x.id)).toEqual(['a', 'b']);
    expect(g.porNivel.L1.map((x) => x.id)).toEqual(['c']);
  });
});

describe('nivelDoFundo — a cópia de pavimento tipo', () => {
  it('pavimento comum usa o próprio', () => {
    expect(nivelDoFundo('L1', undefined, [])).toBe('L1');
  });

  it('cópia SEM prancha própria usa as do tipo', () => {
    expect(nivelDoFundo('C1', 'T', [p('a', 'T')])).toBe('T');
  });

  it('cópia COM prancha própria (legado) usa as dela', () => {
    expect(nivelDoFundo('C1', 'T', [p('a', 'T'), p('b', 'C1')])).toBe('C1');
  });

  it('sem pavimento nenhum, nulo', () => {
    expect(nivelDoFundo(null, undefined, [])).toBeNull();
  });
});

describe('pranchaTemDesenho', () => {
  it('DXF e DWG guardam o desenho de origem; imagem e PDF não', () => {
    expect(pranchaTemDesenho({ nome_arquivo: 'casa.DXF' })).toBe(true);
    expect(pranchaTemDesenho({ nome_arquivo: 'casa.dwg' })).toBe(true);
    expect(pranchaTemDesenho({ nome_arquivo: 'casa.pdf' })).toBe(false);
    expect(pranchaTemDesenho({ nome_arquivo: 'foto.png' })).toBe(false);
  });
});
