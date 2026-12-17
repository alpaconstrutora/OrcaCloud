/**
 * .skp GRANDE DEMAIS PARA VIRAR UM TEXTO SÓ (17/12/2026): o COLLADA do .skp é um texto, e o JavaScript não aceita
 * texto acima de ~512 MB — o `toDAE` falha com "Invalid string length". Medido: o TERRAÇO real (106 MB de .skp) dá
 * 384 MB de COLLADA; os .skp reais de 251 e 504 MB pararam ali. O usuário recebe o motivo e a saída, em português.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('openskp', async (original) => ({
  ...(await original<typeof import('openskp')>()),
  toDAE: () => {
    throw new RangeError('Invalid string length');
  },
}));

import { create } from 'openskp';
import { skpParaCollada } from '../utils/skpParaCollada';

describe('skpParaCollada · modelo grande demais', () => {
  it('o COLLADA passa do maior texto do JavaScript: diz que o modelo é grande demais e como deixá-lo mais leve', () => {
    const skp = create();
    skp.addFace([[0, 0, 0], [100, 0, 0], [100, 100, 0]]);
    expect(() => skpParaCollada(skp.toBytes())).toThrow(/grande demais.*apague o que não é parede/s);
  });
});
