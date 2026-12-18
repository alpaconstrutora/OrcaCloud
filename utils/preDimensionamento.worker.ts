/**
 * Web Worker do pré-dimensionamento: num prédio de 12 andares a conta leva alguns segundos, e a tela não pode travar.
 * O cálculo é puro; aqui só há a ponte de mensagens. Sem Worker (jsdom), `hooks/usePreDimensionamento.ts` roda o mesmo
 * `calcularPreDimensionamento` no fio principal.
 */
import { calcularPreDimensionamento, type PedidoDePreDimensionamento, type PreDimensionamentoDaTela } from './preDimensionamentoDaTela';

export type RespostaDoPreDimensionamento = { ok: true; resultado: PreDimensionamentoDaTela } | { ok: false; mensagem: string };

const enviar = (r: RespostaDoPreDimensionamento) => (self as unknown as Worker).postMessage(r);

self.onmessage = (ev: MessageEvent<PedidoDePreDimensionamento>) => {
  try {
    enviar({ ok: true, resultado: calcularPreDimensionamento(ev.data) });
  } catch (e) {
    enviar({ ok: false, mensagem: e instanceof Error ? e.message : String(e) });
  }
};
