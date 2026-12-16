/**
 * C3 de `docs/planos/2026-12-16-materiais-em-composicoes.md` (16/12/2026): a composição de orçamento de cada camada
 * mora no MODELO (`composicoesDasCamadas`), alinhada às camadas — lida com tolerância, gravada só quando existe e fora
 * da assinatura (a peça desenhada não a tem).
 */
import { describe, expect, it } from 'vitest';
import {
  composicoesDoModelo,
  medidaDaUnidade,
  propriedadesDasVariacoesDeComposicao,
  unidadeDiferenteDaComposicao,
  type ComumDaComposicao,
} from '../utils/blueprintModelosDeComposicao';
import { assinaturaDoTipo, type ComposicaoDaCamada, type PropriedadesDoTipo } from '../utils/blueprintTipos';
import type { CamadaParede } from '../utils/blueprintKernel';

const camada = (descricao: string, espessuraMm: number): CamadaParede => ({ espessuraMm, itemCode: '', descricao, funcao: 'REVESTIMENTO' });
const reboco: ComposicaoDaCamada = { codigo: 'C-REBOCO', descricao: 'Reboco sintético', unidade: 'M2', medirEm: 'AREA' };

describe('composição da camada — unidade e grandeza', () => {
  it('a unidade da composição escolhe a grandeza: M3 volume, M/ML comprimento, o resto área', () => {
    expect(medidaDaUnidade('M3')).toBe('VOLUME');
    expect(medidaDaUnidade('m³')).toBe('VOLUME');
    expect(medidaDaUnidade('m')).toBe('COMPRIMENTO');
    expect(medidaDaUnidade('ML')).toBe('COMPRIMENTO');
    expect(medidaDaUnidade('m²')).toBe('AREA');
    expect(medidaDaUnidade('UN')).toBe('AREA');
  });

  it('unidade diferente = a Planta mede numa unidade e a composição está em outra', () => {
    expect(unidadeDiferenteDaComposicao(reboco)).toBe(false);
    expect(unidadeDiferenteDaComposicao({ ...reboco, medirEm: 'VOLUME' })).toBe(true);
    expect(unidadeDiferenteDaComposicao({ ...reboco, unidade: 'ML', medirEm: 'COMPRIMENTO' })).toBe(false);
    expect(unidadeDiferenteDaComposicao({ ...reboco, unidade: 'UN' })).toBe(true);
  });
});

describe('composição da camada — no modelo', () => {
  const comum = (composicoes?: (ComposicaoDaCamada | null)[]): ComumDaComposicao => ({
    camadas: [camada('Bloco', 140), camada('Reboco', 20)],
    camadaQueVaria: null,
    funcaoDaParede: 'INTERNA',
    ...(composicoes ? { composicoes } : {}),
  });

  it('grava alinhada às camadas e só quando alguma camada tem composição', () => {
    const [com] = propriedadesDasVariacoesDeComposicao('PAREDE', 'Interna', comum([null, reboco]), [{ id: null, nome: 'Interna' }]);
    expect(com.propriedades).toMatchObject({ composicoesDasCamadas: [null, reboco] });
    const [sem] = propriedadesDasVariacoesDeComposicao('PAREDE', 'Interna', comum([null, null]), [{ id: null, nome: 'Interna' }]);
    expect('composicoesDasCamadas' in sem.propriedades).toBe(false);
  });

  it('fica fora da assinatura: a peça desenhada (sem composição) continua "deste modelo"', () => {
    const [com] = propriedadesDasVariacoesDeComposicao('PAREDE', 'Interna', comum([null, reboco]), [{ id: null, nome: 'Interna' }]);
    const [sem] = propriedadesDasVariacoesDeComposicao('PAREDE', 'Interna', comum(), [{ id: null, nome: 'Interna' }]);
    expect(assinaturaDoTipo(com.propriedades)).toBe(assinaturaDoTipo(sem.propriedades));
  });

  it('leitura tolerante: alinha ao número de camadas e descarta o que vier malformado do banco', () => {
    const p = {
      familia: 'PAREDE',
      funcaoDaParede: 'INTERNA',
      camadas: [camada('Bloco', 140), camada('Reboco', 20), camada('Pintura', 1)],
      composicoesDasCamadas: [{ codigo: '' }, { ...reboco, medirEm: 'XYZ' }, 'lixo', reboco],
    } as unknown as PropriedadesDoTipo;
    // medirEm inválido volta à grandeza da unidade; a 4ª entrada (sem camada) some.
    expect(composicoesDoModelo(p, 3)).toEqual([null, reboco, null]);
    expect(composicoesDoModelo(null, 2)).toEqual([null, null]);
  });
});
