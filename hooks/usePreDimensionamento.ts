import { calcularPreDimensionamento, type PedidoDePreDimensionamento } from '../utils/preDimensionamentoDaTela';
import { useContaNoWorker } from './useContaNoWorker';

const CONTA = {
  criar: () => new Worker(new URL('../utils/preDimensionamento.worker.ts', import.meta.url), { type: 'module' }),
  calcular: calcularPreDimensionamento,
};

/** Pré-dimensiona enquanto `ativo`. Só o resultado `emDia` vale para aplicar. */
export const usePreDimensionamento = (pedido: PedidoDePreDimensionamento | null, ativo: boolean) => useContaNoWorker(CONTA, pedido, ativo);
