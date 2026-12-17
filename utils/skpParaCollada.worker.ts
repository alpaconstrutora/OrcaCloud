/**
 * Web Worker do .skp: ler um modelo grande leva de segundos a ~1 min (TERRAÇO r8, 111 MB: 32–90 s) e a tela não pode
 * congelar nesse tempo. Aqui só há a ponte de mensagens; a conversão é `skpParaCollada`. Quem não tem Worker (jsdom)
 * usa a mesma função no fio principal — ver `utils/skpEmSegundoPlano.ts`.
 */
import { skpParaCollada, type SkpLido } from './skpParaCollada';

export type RespostaDoSkp = ({ ok: true } & SkpLido) | { ok: false; erro: string };

self.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
  let resposta: RespostaDoSkp;
  try {
    resposta = { ok: true, ...skpParaCollada(new Uint8Array(ev.data)) };
  } catch (e) {
    resposta = { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
  (self as unknown as Worker).postMessage(resposta);
};
