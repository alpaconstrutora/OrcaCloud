/**
 * Uma Web Worker de mentira para os testes do reconhecimento em segundo plano (F3, 17/12/2026). Roda o MESMO motor
 * da Worker de verdade (`utils/reconhecimentoDoCollada.ts`) e passa toda mensagem por `structuredClone`, nos dois
 * sentidos, como o navegador faz — o que não sobrevive à cópia (identidade entre objetos, RegExp) quebra aqui também.
 *
 * `segurar = true` guarda as respostas até `liberar()`: é como o teste vê a tela no meio do cálculo.
 */
import { criarMotorDoCollada, type PedidoAoMotor, type RespostaDoMotor } from '../../utils/reconhecimentoDoCollada';
import { skpParaCollada } from '../../utils/skpParaCollada';

export class WorkerDeMentira {
  static criadas: WorkerDeMentira[] = [];
  /** As próximas Workers já nascem segurando (o primeiro pedido sai antes de o teste pôr a mão nela). */
  static nascerSegurando = false;
  onmessage: ((ev: { data: RespostaDoMotor }) => void) | null = null;
  onerror: ((ev: { message: string }) => void) | null = null;
  /** O tipo de cada pedido que chegou, na ordem. */
  recebidos: PedidoAoMotor['tipo'][] = [];
  /** A lista de transferência de cada `postMessage`. */
  transferidos: Transferable[][] = [];
  encerrada = false;
  segurar = false;
  prontas: RespostaDoMotor[] = [];
  private motor = criarMotorDoCollada(skpParaCollada);

  constructor() {
    this.segurar = WorkerDeMentira.nascerSegurando;
    WorkerDeMentira.criadas.push(this);
  }

  postMessage(dado: PedidoAoMotor, transferir: Transferable[] = []): void {
    const copia = structuredClone(dado);
    this.recebidos.push(copia.tipo);
    this.transferidos.push(transferir);
    void this.motor(copia).then((r) => {
      const volta = structuredClone(r);
      if (this.segurar) this.prontas.push(volta);
      else this.entregar(volta);
    });
  }

  /** Entrega o que estava guardado. */
  liberar(): void {
    for (const r of this.prontas.splice(0)) this.entregar(r);
  }

  /** A Worker cai (falta de memória, erro fora do motor). */
  cair(mensagem: string): void {
    this.onerror?.({ message: mensagem });
  }

  terminate(): void {
    this.encerrada = true;
  }

  private entregar(r: RespostaDoMotor): void {
    if (!this.encerrada) this.onmessage?.({ data: r });
  }

  static ultima(): WorkerDeMentira {
    const w = WorkerDeMentira.criadas.at(-1);
    if (!w) throw new Error('nenhuma Worker criada');
    return w;
  }
}
