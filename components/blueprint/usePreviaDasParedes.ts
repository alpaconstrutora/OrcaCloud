/**
 * A PRÉVIA DA IMPORTAÇÃO (09/12/2026): o painel entrega ao editor as paredes que o Importar vai trazer, já em
 * coordenada do modelo, e o canvas as desenha tracejadas (`paredesPropostas`). Pela chave (JSON), para o editor não
 * redesenhar em laço; ao fechar o painel a prévia some.
 */
import { useEffect } from 'react';
import type { Point } from '../../utils/blueprintKernel';

export interface ParedeProposta {
  a: Point;
  b: Point;
  espessuraMm: number;
}

export function usePreviaDasParedes(paredes: readonly ParedeProposta[], onPrevia?: (paredes: ParedeProposta[] | null) => void): void {
  const chave = JSON.stringify(paredes.map((p) => ({ a: { x: p.a.x, y: p.a.y }, b: { x: p.b.x, y: p.b.y }, espessuraMm: p.espessuraMm })));
  useEffect(() => {
    if (!onPrevia) return;
    const lista = JSON.parse(chave) as ParedeProposta[];
    onPrevia(lista.length > 0 ? lista : null);
  }, [chave, onPrevia]);
  useEffect(() => () => onPrevia?.(null), [onPrevia]);
}
