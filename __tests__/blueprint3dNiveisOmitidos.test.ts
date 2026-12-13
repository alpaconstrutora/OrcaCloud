/**
 * "NÍVEIS OMITIDOS = TODOS" NO 3D (12/12/2026).
 *
 * A prop `levelIds` do `Blueprint3DViewer` diz: "Omitido = todos". As paredes respeitavam (`idsVisiveis`), mas
 * componentes, guarda-corpos, muros e aberturas faziam `if (!levelIds || !levelIds.includes(...)) continue` — sem
 * `levelIds` NÃO desenhavam nada. As prévias 3D do editor de modelos (móvel, esquadria, guarda-corpo, muro) não
 * passam `levelIds`, e mostravam só o chão. O viewer está sob `@ts-nocheck` e o WebGL não roda no jsdom: a guarda
 * é no texto, e a conferência no navegador conta os pixels da peça no canvas.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const fonte = readFileSync(join(__dirname, '..', 'components', 'blueprint', 'Blueprint3DViewer.tsx'), 'utf8');

describe('3D · níveis omitidos valem todos', () => {
  it('nenhuma família pula a peça quando `levelIds` não veio', () => {
    const pulaSemNiveis = fonte.split('\n').filter((l) => /!levelIds\s*\|\|\s*!levelIds\.includes/.test(l));
    expect(pulaSemNiveis).toEqual([]);
  });
});
