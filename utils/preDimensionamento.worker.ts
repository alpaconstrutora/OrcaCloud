/** Web Worker do pré-dimensionamento: num prédio de 12 andares a conta leva alguns segundos, e a tela não pode travar. */
import { atenderNoWorker } from './contaNoWorker';
import { calcularPreDimensionamento } from './preDimensionamentoDaTela';

atenderNoWorker(calcularPreDimensionamento);
