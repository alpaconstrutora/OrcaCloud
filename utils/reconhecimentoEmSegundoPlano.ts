/**
 * A SESSÃO DO RECONHECIMENTO (F3 de docs/planos/2026-12-16-skp-direto-no-importar.md, 17/12/2026): o arquivo aberto
 * no Importar do SketchUp vive numa Web Worker até o painel fechar, e a tela só pede — abrir, reconhecer com estas
 * hipóteses, contorno destes grupos. Sem Worker (testes em jsdom, navegador antigo) o mesmo motor roda aqui.
 *
 * UM pedido por vez. Um pedido novo do mesmo tipo tira o que esperava na fila — quem esperava recebe `null`: digitar
 * "150" num campo pede três reconhecimentos, e só o primeiro (já em curso) e o último rodam. O que já está em curso não
 * para (a Worker não é interrompida no meio de uma conta); a tela descarta o resultado velho.
 *
 * Decisão do usuário (16/12/2026): sem teto de tamanho. Se a Worker cair (falta de memória), todo pedido pendente
 * falha com a mensagem que manda exportar o COLLADA no SketchUp, e a sessão fica morta.
 */
import type { Point } from './blueprintKernel';
import type { OpcoesDeReconhecimento } from './colladaParaKernel';
import { criarMotorDoCollada, type PedidoAoMotor, type Reconhecido, type RespostaDoMotor } from './reconhecimentoDoCollada';

const SE_FALTAR_MEMORIA = 'Se o arquivo for grande, o navegador pode não ter memória para ele: no SketchUp, Arquivo › Exportar › Modelo 3D › COLLADA (.dae), e importe o .dae.';

export interface SessaoDoReconhecimento {
  /** Abre o arquivo (.skp ou .dae) e devolve as tags ocultas deixadas de fora. Os bytes vão transferidos. */
  abrir(nome: string, bytes: ArrayBuffer): Promise<string[] | null>;
  /** `null` = um pedido mais novo tomou o lugar deste, ou a sessão foi encerrada. */
  reconhecer(opcoes: OpcoesDeReconhecimento): Promise<Reconhecido | null>;
  /** O contorno dos grupos marcados como lote, sobre os triângulos do último reconhecimento. */
  contorno(grupos: string[]): Promise<Point[][] | null>;
  encerrar(): void;
}

interface NaFila {
  pedido: PedidoAoMotor;
  transferir: Transferable[];
  resolve: (r: RespostaDoMotor | null) => void;
  reject: (e: Error) => void;
}

function criarWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./reconhecimentoDoCollada.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

export function novaSessaoDoReconhecimento(): SessaoDoReconhecimento {
  const worker = criarWorker();
  // Sem Worker: o OpenSKP só carrega quando alguém escolhe um .skp.
  const motor = worker ? null : criarMotorDoCollada(async (bytes) => (await import('./skpParaCollada')).skpParaCollada(bytes));
  const fila: NaFila[] = [];
  let emCurso: NaFila | null = null;
  let morta: Error | null = null;
  let encerrada = false;

  const concluir = (item: NaFila, r: RespostaDoMotor | null) => {
    if (r && !r.ok) item.reject(new Error(r.erro));
    else item.resolve(r);
  };

  const proximo = () => {
    if (emCurso || encerrada || morta) return;
    const item = fila.shift();
    if (!item) return;
    emCurso = item;
    if (worker) {
      worker.postMessage(item.pedido, item.transferir);
      return;
    }
    void motor!(item.pedido).then((r) => {
      emCurso = null;
      concluir(item, encerrada ? null : r);
      proximo();
    });
  };

  if (worker) {
    worker.onmessage = (ev: MessageEvent<RespostaDoMotor>) => {
      const item = emCurso;
      emCurso = null;
      if (item) concluir(item, ev.data);
      proximo();
    };
    worker.onerror = (ev: ErrorEvent) => {
      morta = new Error(`O reconhecimento do arquivo parou${ev.message ? ` (${ev.message})` : ''}. ${SE_FALTAR_MEMORIA}`);
      worker.terminate();
      for (const item of [emCurso, ...fila.splice(0)]) item?.reject(morta);
      emCurso = null;
    };
  }

  function pedir(pedido: PedidoAoMotor, transferir: Transferable[] = []): Promise<RespostaDoMotor | null> {
    if (morta) return Promise.reject(morta);
    if (encerrada) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      // O que esperava na fila com o mesmo tipo perdeu a vez: só o pedido mais novo vale.
      for (let i = fila.length - 1; i >= 0; i--) {
        if (fila[i].pedido.tipo === pedido.tipo && pedido.tipo !== 'abrir') fila.splice(i, 1)[0].resolve(null);
      }
      fila.push({ pedido, transferir, resolve, reject });
      proximo();
    });
  }

  return {
    async abrir(nome, bytes) {
      const r = await pedir({ tipo: 'abrir', nome, bytes }, [bytes]);
      return r?.ok && r.tipo === 'abrir' ? r.tagsOcultas : null;
    },
    async reconhecer(opcoes) {
      const r = await pedir({ tipo: 'reconhecer', opcoes });
      return r?.ok && r.tipo === 'reconhecer' ? r.r : null;
    },
    async contorno(grupos) {
      const r = await pedir({ tipo: 'contorno', grupos });
      return r?.ok && r.tipo === 'contorno' ? r.aneis : null;
    },
    encerrar() {
      if (encerrada) return;
      encerrada = true;
      worker?.terminate();
      for (const item of [emCurso, ...fila.splice(0)]) item?.resolve(null);
      emCurso = null;
    },
  };
}
