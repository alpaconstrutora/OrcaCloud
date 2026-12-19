/** A ponte de mensagens de um worker que faz uma conta pura por pedido. O outro lado é `hooks/useContaNoWorker.ts`. */
export type RespostaDaConta<R> = { ok: true; resultado: R } | { ok: false; mensagem: string };

export function atenderNoWorker<P, R>(calcular: (pedido: P) => R): void {
  const enviar = (r: RespostaDaConta<R>) => (self as unknown as Worker).postMessage(r);
  self.onmessage = (ev: MessageEvent<P>) => {
    try {
      enviar({ ok: true, resultado: calcular(ev.data) });
    } catch (e) {
      enviar({ ok: false, mensagem: e instanceof Error ? e.message : String(e) });
    }
  };
}
