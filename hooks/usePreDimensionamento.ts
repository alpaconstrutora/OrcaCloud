import { useEffect, useState } from 'react';
import { calcularPreDimensionamento, type PedidoDePreDimensionamento, type PreDimensionamentoDaTela } from '../utils/preDimensionamentoDaTela';
import type { RespostaDoPreDimensionamento } from '../utils/preDimensionamento.worker';

/** Espera depois da última mudança, para várias caixas marcadas em seguida virarem uma conta só. */
const RESPIRO_MS = 300;

/**
 * Pré-dimensiona no Web Worker enquanto `ativo`, e refaz quando o desenho ou as hipóteses mudam. O resultado anterior
 * fica na tela durante a conta (`calculando`), e só o da última mudança vale para aplicar.
 *
 * `pedido` tem de ter identidade estável (`useMemo`): é ela que dispara o cálculo.
 */
export function usePreDimensionamento(pedido: PedidoDePreDimensionamento | null, ativo: boolean): {
  resultado: PreDimensionamentoDaTela | null;
  /** O resultado é o do desenho e das hipóteses de agora. */
  emDia: boolean;
  calculando: boolean;
  erro: string | null;
} {
  const [feito, setFeito] = useState<{ pedido: PedidoDePreDimensionamento; resposta: RespostaDoPreDimensionamento } | null>(null);
  const emDia = feito !== null && feito.pedido === pedido;

  useEffect(() => {
    if (!ativo || !pedido || emDia) return;
    let worker: Worker | null = null;
    let vale = true;
    const receber = (resposta: RespostaDoPreDimensionamento) => {
      if (vale) setFeito({ pedido, resposta });
    };
    const noFioPrincipal = () => {
      try {
        receber({ ok: true, resultado: calcularPreDimensionamento(pedido) });
      } catch (e) {
        receber({ ok: false, mensagem: e instanceof Error ? e.message : String(e) });
      }
    };
    const espera = setTimeout(() => {
      if (typeof Worker === 'undefined') return noFioPrincipal();
      try {
        worker = new Worker(new URL('../utils/preDimensionamento.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (ev: MessageEvent<RespostaDoPreDimensionamento>) => receber(ev.data);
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
  }, [pedido, ativo, emDia]);

  return {
    resultado: feito?.resposta.ok ? feito.resposta.resultado : null,
    emDia,
    calculando: ativo && pedido !== null && !emDia,
    erro: emDia && feito && !feito.resposta.ok ? feito.resposta.mensagem : null,
  };
}
