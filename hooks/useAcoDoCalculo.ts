import { useMemo } from 'react';
import type { AcoCalculado } from '../utils/acoDoCalculo';
import type { HipotesesDeArmadura } from '../utils/blueprintArmadura';
import type { BlueprintModel } from '../utils/blueprintKernel';
import { acoDoPreDimensionamento, type OpcoesDoPreDimensionamento } from '../utils/preDimensionamento';
import { useContaNoWorker } from './useContaNoWorker';

export type PedidoDoAco = OpcoesDoPreDimensionamento & { model: BlueprintModel };

const CONTA = {
  criar: () => new Worker(new URL('../utils/acoDoCalculo.worker.ts', import.meta.url), { type: 'module' }),
  calcular: ({ model, ...opcoes }: PedidoDoAco): Map<string, AcoCalculado> => acoDoPreDimensionamento(model, opcoes),
};
const VAZIO: ReadonlyMap<string, AcoCalculado> = new Map();

/** O aço do pré-dimensionamento, por peça, sempre do desenho atual. Não calcula nada no estudo que não o usa. */
export function useAcoDoCalculo(model: BlueprintModel, { fckMpa, caa, preDimensionamento: guardado }: HipotesesDeArmadura): {
  aco: ReadonlyMap<string, AcoCalculado>;
  calculando: boolean;
  erro: string | null;
} {
  const usa = guardado?.usarAco === true;
  const pedido = useMemo<PedidoDoAco | null>(() => (usa ? { model, fckMpa, caa, guardado } : null), [usa, model, fckMpa, caa, guardado]);
  const { resultado, calculando, erro } = useContaNoWorker(CONTA, pedido, usa);
  return { aco: (usa && resultado) || VAZIO, calculando, erro };
}
