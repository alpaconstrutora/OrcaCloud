/**
 * .skp GRANDE DEMAIS (17/12/2026): o OpenSKP monta a cena em arrays; um modelo grande demais estoura o limite do
 * JavaScript (RangeError). O usuário recebe o motivo e a saída, em português.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('openskp', async (original) => ({
  ...(await original<typeof import('openskp')>()),
  buildInstancedScene: () => {
    throw new RangeError('Invalid array length');
  },
}));

import { create } from 'openskp';
import { lerSkp } from '../utils/lerSkp';

describe('lerSkp · modelo grande demais', () => {
  it('a cena passa do limite do JavaScript: diz que o modelo é grande demais e como deixá-lo mais leve', () => {
    const skp = create();
    skp.addFace([[0, 0, 0], [100, 0, 0], [100, 100, 0]]);
    expect(() => lerSkp(skp.toBytes())).toThrow(/grande demais.*apague o que não é parede/s);
  });
});
