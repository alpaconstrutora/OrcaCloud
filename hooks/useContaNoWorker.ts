import { useEffect, useState } from 'react';
import type { RespostaDaConta } from '../utils/contaNoWorker';

/** Espera depois da última mudança, para várias seguidas virarem uma conta só. */
const RESPIRO_MS = 300;

/**
 * Faz a conta no Web Worker enquanto `ativo`, e refaz quando o pedido muda. O resultado anterior fica durante a conta
 * (`calculando`). Sem Worker (jsdom), roda no fio principal.
 *
 * `pedido` tem de ter identidade estável (`useMemo`): é ela que dispara o cálculo. `conta` é uma constante do módulo.
 */
export function useContaNoWorker<P, R>(conta: { criar: () => Worker; calcular: (pedido: P) => R }, pedido: P | null, ativo: boolean): {
  resultado: R | null;
  /** O resultado é o do pedido de agora. */
  emDia: boolean;
  calculando: boolean;
  erro: string | null;
} {
  const [feito, setFeito] = useState<{ pedido: P; resposta: RespostaDaConta<R> } | null>(null);
  const emDia = feito !== null && feito.pedido === pedido;

  useEffect(() => {
    if (!ativo || !pedido || emDia) return;
    let worker: Worker | null = null;
    let vale = true;
    const receber = (resposta: RespostaDaConta<R>) => {
      if (vale) setFeito({ pedido, resposta });
    };
    const noFioPrincipal = () => {
      try {
        receber({ ok: true, resultado: conta.calcular(pedido) });
      } catch (e) {
        receber({ ok: false, mensagem: e instanceof Error ? e.message : String(e) });
      }
    };
    const espera = setTimeout(() => {
      if (typeof Worker === 'undefined') return noFioPrincipal();
      try {
        worker = conta.criar();
        worker.onmessage = (ev: MessageEvent<RespostaDaConta<R>>) => receber(ev.data);
        worker.onerror = (ev) => receber({ ok: false, mensagem: ev.message || 'o cálculo não respondeu' });
        worker.postMessage(pedido);
      } catch {
        noFioPrincipal();
      }
    }, RESPIRO_MS);
    return () => {
      vale = false;
      clearTimeout(espera);
      worker?.terminate();
    };
  }, [conta, pedido, ativo, emDia]);

  return {
    resultado: feito?.resposta.ok ? feito.resposta.resultado : null,
    emDia,
    calculando: ativo && pedido !== null && !emDia,
    erro: emDia && feito && !feito.resposta.ok ? feito.resposta.mensagem : null,
  };
}
