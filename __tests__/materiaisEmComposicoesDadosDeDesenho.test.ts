/**
 * MATERIAIS EM COMPOSIÇÕES — C1 (16/12/2026): os dados de desenho do insumo em `custom_items.propriedades_desenho`.
 * Plano: docs/planos/2026-12-16-materiais-em-composicoes.md. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import {
  DADOS_DE_DESENHO_VAZIOS,
  dadosDeDesenhoDoJson,
  jsonDosDadosDeDesenho,
  validarDadosDeDesenho,
  validarMaterial,
  type DadosDeDesenho,
} from '../utils/blueprintMateriais';

const completo: DadosDeDesenho = {
  fabricante: 'Fábrica Teste',
  densidadeKgM3: 1300,
  condutividadeWmK: 0.9,
  funcao: 'VEDACAO',
  espessuraPadraoMm: 140,
  cor: '#c4a484',
  propriedades: { hachura: { padrao: 'DIAGONAL', escalaPct: 100, rotacaoGraus: 45 }, opacidadePct: 60, outra: 'x' },
};

describe('dados de desenho do insumo (C1)', () => {
  it('ida e volta: o JSON gravado é PLANO e relido dá o mesmo', () => {
    const json = jsonDosDadosDeDesenho(completo);
    expect(json).toEqual({
      fabricante: 'Fábrica Teste',
      densidadeKgM3: 1300,
      condutividadeWmK: 0.9,
      funcao: 'VEDACAO',
      espessuraPadraoMm: 140,
      cor: '#c4a484',
      hachura: { padrao: 'DIAGONAL', escalaPct: 100, rotacaoGraus: 45 },
      opacidadePct: 60,
      outra: 'x',
    });
    expect(dadosDeDesenhoDoJson(json)).toEqual(completo);
  });

  it('nada declarado grava NULL (a coluna volta ao vazio)', () => {
    expect(jsonDosDadosDeDesenho(DADOS_DE_DESENHO_VAZIOS)).toBeNull();
    expect(jsonDosDadosDeDesenho({ ...DADOS_DE_DESENHO_VAZIOS, fabricante: '   ' })).toBeNull();
  });

  it('leitura tolerante: NULL, lista ou texto viram vazio; valor inválido some sem derrubar os outros', () => {
    for (const lixo of [null, undefined, 'texto', 42, [1, 2]]) expect(dadosDeDesenhoDoJson(lixo)).toEqual(DADOS_DE_DESENHO_VAZIOS);
    const lido = dadosDeDesenhoDoJson({
      cor: 'vermelho',
      funcao: 'INEXISTENTE',
      espessuraPadraoMm: 12.5,
      densidadeKgM3: -1,
      condutividadeWmK: 0.04,
      hachura: { padrao: 'NAO_EXISTE' },
      opacidadePct: 5,
    });
    expect(lido).toEqual({ ...DADOS_DE_DESENHO_VAZIOS, condutividadeWmK: 0.04, propriedades: {} });
  });

  it('validação: as mesmas regras e frases da biblioteca da Planta', () => {
    const ruim: DadosDeDesenho = { ...DADOS_DE_DESENHO_VAZIOS, densidadeKgM3: 0, cor: '#xyz', espessuraPadraoMm: 1.5, propriedades: { opacidadePct: 101 } };
    const erros = validarDadosDeDesenho(ruim);
    expect(erros).toEqual([
      'densidade tem de ser positiva',
      'cor tem de ser #rrggbb',
      'espessura padrão tem de ser inteira e positiva',
      'opacidade tem de ser inteira entre 10 e 100 %',
    ]);
    // `validarMaterial` usa a mesma regra para a parte de desenho.
    expect(validarMaterial({ codigo: 'INT-X', nome: 'X', unidade: 'm²', custo: 0, ...ruim })).toEqual(erros);
    expect(validarDadosDeDesenho(completo)).toEqual([]);
  });
});
