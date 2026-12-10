/**
 * INSERIR PELO MODELO DA BARRA — revisão final da frente 3a (09/12/2026). Desenhar com um modelo escolhido na barra
 * tem de levar o modelo INTEIRO, como "aplicar o tipo": as folhas, o vidro e o material por parte. Antes, a porta e a
 * janela nasciam só com nome e item — o vidro do modelo sumia do orçamento sem aviso.
 */
import { describe, expect, it } from 'vitest';
import { camposDoTipoParaInserir } from '../utils/blueprintAplicarTipoDeEsquadria';

const FOLHAS = { folhas: [{ mecanismo: 'ABRIR' as const, larguraPct: 100 }] };
const base = { nome: 'P1', kind: 'door' as const, widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, itemCode: 'P-1', descricao: 'Porta', vidro: null, configuracao: FOLHAS, materiais: { VIDRO: 'VID-6' } };

describe('inserir pelo modelo da barra', () => {
  it('porta: medidas, folhas e esquadria com os materiais', () => {
    expect(camposDoTipoParaInserir(base)).toEqual({
      widthMm: 800,
      heightMm: 2100,
      sillMm: 0,
      configuracao: FOLHAS,
      esquadria: { nome: 'P1', itemCode: 'P-1', descricao: 'Porta', materiais: { VIDRO: 'VID-6' } },
    });
  });

  it('janela com vidro declarado leva o vidro; modelo sem materiais não cria a chave', () => {
    const vidro = { fatorSolar: 0.87, uWm2K: 5.7, protecao: 'SEM' as const, fatorSombreamento: null };
    const c = camposDoTipoParaInserir({ ...base, kind: 'window', sillMm: 1000, vidro, materiais: {} });
    expect(c.vidro).toEqual(vidro);
    expect('materiais' in c.esquadria).toBe(false);
  });

  it('porta de correr embutida: embutida, sem folhas (o kernel recusa as duas juntas)', () => {
    const c = camposDoTipoParaInserir({ ...base, kind: 'sliding', embutida: true });
    expect(c.embutida).toBe(true);
    expect('configuracao' in c).toBe(false);
  });
});
