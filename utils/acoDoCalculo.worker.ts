/** Web Worker do aço calculado: refeito a cada mudança no desenho enquanto o estudo usa o pré-dimensionamento. */
import { acoDoPreDimensionamento } from './preDimensionamento';
import { atenderNoWorker } from './contaNoWorker';
import type { PedidoDoAco } from '../hooks/useAcoDoCalculo';

atenderNoWorker(({ model, ...opcoes }: PedidoDoAco) => acoDoPreDimensionamento(model, opcoes));
