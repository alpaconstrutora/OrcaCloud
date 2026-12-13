/**
 * Aparência da CAMADA (13/12/2026, modelos de parede): a ordem é a hachura própria da camada → a cor e a hachura do
 * material da biblioteca → a cor por função de hoje. Sem material, o desenho fica exatamente como era.
 */
import { describe, expect, it } from 'vitest';
import type { CamadaParede } from '../utils/blueprintKernel';
import { COR_DA_FUNCAO_DE_CAMADA, aparenciaDaCamada } from '../utils/blueprintAparenciaDaParte';
import { hachuraDeSuperficieDoMaterial, validarMaterial, type Material } from '../utils/blueprintMateriais';

const BLOCO: CamadaParede = { espessuraMm: 140, itemCode: 'BLC', descricao: 'Bloco', funcao: 'VEDACAO' };
const TIJOLO = { padrao: 'TIJOLO', escalaPct: 100, rotacaoGraus: 0 } as const;
const AREIA = { padrao: 'CONCRETO', escalaPct: 100, rotacaoGraus: 0 } as const;

function mat(p: Partial<Material>): Material {
  return { id: 'm', organizationId: 'o', codigo: 'BLC', nome: 'Bloco', fonte: 'INTERNA', unidade: 'm²', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: null, funcao: null, espessuraPadraoMm: null, propriedades: {}, active: true, createdAt: '', updatedAt: '', ...p };
}

describe('aparenciaDaCamada', () => {
  it('sem material (ou sem biblioteca): a cor da função e a hachura própria — o desenho de hoje', () => {
    expect(aparenciaDaCamada(BLOCO, undefined)).toEqual({ cor: COR_DA_FUNCAO_DE_CAMADA.VEDACAO, hachura: null, superficie: null, opacidade: null, doMaterial: false });
    expect(aparenciaDaCamada({ ...BLOCO, hachura: TIJOLO }, new Map()).hachura).toEqual(TIJOLO);
  });

  it('com material: a cor e a hachura dele; a hachura própria da camada vence a do material', () => {
    const m = mat({ cor: '#c4a484', propriedades: { hachura: AREIA, hachuraSuperficie: TIJOLO, opacidadePct: 80 } });
    const porCodigo = new Map([['BLC', m]]);
    expect(aparenciaDaCamada(BLOCO, porCodigo)).toEqual({ cor: '#c4a484', hachura: AREIA, superficie: TIJOLO, opacidade: 0.8, doMaterial: true });
    expect(aparenciaDaCamada({ ...BLOCO, hachura: TIJOLO }, porCodigo).hachura).toEqual(TIJOLO);
    // Material sem cor: a da função continua.
    expect(aparenciaDaCamada(BLOCO, new Map([['BLC', mat({})]])).cor).toBe(COR_DA_FUNCAO_DE_CAMADA.VEDACAO);
  });

  it('padrão de superfície do material: leitura tolerante e validação ao gravar', () => {
    expect(hachuraDeSuperficieDoMaterial(mat({ propriedades: { hachuraSuperficie: 'x' } }))).toBeNull();
    expect(validarMaterial({ codigo: 'A', nome: 'A', unidade: 'm²', custo: 0, propriedades: { hachuraSuperficie: { padrao: 'NADA' } } })).toContain('padrão de superfície inválido');
    expect(validarMaterial({ codigo: 'A', nome: 'A', unidade: 'm²', custo: 0, propriedades: { hachuraSuperficie: TIJOLO } })).toEqual([]);
  });
});
