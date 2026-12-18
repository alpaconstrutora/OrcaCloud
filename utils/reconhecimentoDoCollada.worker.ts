/**
 * Web Worker do Importar do SketchUp (F3, 17/12/2026): só a ponte de mensagens. O trabalho é o motor
 * (`reconhecimentoDoCollada.ts`); quem fala com ela, um pedido por vez, é `reconhecimentoEmSegundoPlano.ts`.
 */
import { criarMotorDoCollada, type PedidoAoMotor } from './reconhecimentoDoCollada';
import { lerSkp } from './lerSkp';

const motor = criarMotorDoCollada(lerSkp);

self.onmessage = async (ev: MessageEvent<PedidoAoMotor>) => {
  (self as unknown as Worker).postMessage(await motor(ev.data));
};
