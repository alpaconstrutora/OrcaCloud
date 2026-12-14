/**
 * O LAÇO e o Ctrl+A pegam TUDO o que se seleciona com clique (14/12/2026).
 *
 * Pedido do usuário: *"Varanda, mobiliario criado não são selecionados ao clicar inteiro dentro do botão selecionar e
 * tem que selecionar 1 a 1 para excluir."* O laço só varria parede, limite, estrutura, medição e rede — o guarda-corpo
 * da varanda, o móvel e as outras peças ficavam de fora, embora o clique e a exclusão em lote já os conhecessem.
 */
import { describe, expect, it } from 'vitest';
import type { Componente, GuardaCorpo, Wall } from '../utils/blueprintKernel';
import { idsDeTodasAsPecas, idsNoLaco, type PecasDoLaco } from '../utils/blueprintLacoDeSelecao';

const parede = { id: 'w1', a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thicknessMm: 150 } as Wall;
// Varanda: guarda-corpo em L, de (0,1000) a (3000,1000) a (3000,2500).
const guardaCorpo = { id: 'grc1', pontos: [{ x: 0, y: 1000 }, { x: 3000, y: 1000 }, { x: 3000, y: 2500 }] } as GuardaCorpo;
// Sofá 2000×900 centrado em (1500, 1800).
const sofa = { id: 'cmp1', tipoId: 'SOFA', at: { x: 1500, y: 1800 }, larguraMm: 2000, profundidadeMm: 900, rotacaoGraus: 0 } as Componente;
// Mesa longe, fora de qualquer laço abaixo.
const mesa = { id: 'cmp2', tipoId: 'MESA', at: { x: 9000, y: 9000 }, larguraMm: 800, profundidadeMm: 800, rotacaoGraus: 0 } as Componente;

const pecas: PecasDoLaco = { paredes: [parede], guardaCorpos: [guardaCorpo], componentes: [sofa, mesa] };

describe('idsNoLaco — guarda-corpo e móvel', () => {
  it('esquerda → direita pega o guarda-corpo e o móvel INTEIROS dentro, junto com a parede', () => {
    const ids = idsNoLaco({ x: -500, y: 3000 }, { x: 3500, y: -500 }, pecas);
    expect(ids).toEqual(expect.arrayContaining(['w1', 'grc1', 'cmp1']));
    expect(ids).not.toContain('cmp2');
  });

  it('esquerda → direita NÃO pega o que está só em parte dentro', () => {
    // Corta o sofá ao meio (x 1500) e deixa o braço vertical do guarda-corpo de fora.
    const ids = idsNoLaco({ x: -500, y: 3000 }, { x: 1500, y: 500 }, pecas);
    expect(ids).not.toContain('cmp1');
    expect(ids).not.toContain('grc1');
  });

  it('direita → esquerda pega o que o retângulo TOCA', () => {
    const ids = idsNoLaco({ x: 1500, y: 500 }, { x: -500, y: 3000 }, pecas);
    expect(ids).toEqual(expect.arrayContaining(['grc1', 'cmp1']));
    expect(ids).not.toContain('cmp2');
  });

  it('camada em meio-tom não entra', () => {
    const ids = idsNoLaco({ x: -500, y: 3000 }, { x: 3500, y: -500 }, pecas, new Set(['grc1', 'cmp1']));
    expect(ids).toEqual(['w1']);
  });

  it('clique sem arrastar (retângulo vazio) não pega nada', () => {
    expect(idsNoLaco({ x: 10, y: 10 }, { x: 10, y: 10 }, pecas)).toEqual([]);
  });
});

describe('idsDeTodasAsPecas — o Ctrl+A', () => {
  it('leva o guarda-corpo e os móveis junto com as paredes', () => {
    expect(idsDeTodasAsPecas(pecas)).toEqual(expect.arrayContaining(['w1', 'grc1', 'cmp1', 'cmp2']));
  });
});
