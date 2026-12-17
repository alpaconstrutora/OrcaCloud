/**
 * Web Worker da leitura de DWG: recebe os bytes, devolve o DXF em texto. A leitura é pura (`lerDwgComoDxf`); aqui só há a
 * ponte de mensagens. Sem Worker (jsdom), o serviço roda a mesma função no fio principal — ver
 * `services/blueprintDwgService.ts`.
 */
import { lerDwgComoDxf, type DwgLido } from './dwgLeitura';

self.onmessage = (ev: MessageEvent<Uint8Array>) => {
  let resposta: DwgLido;
  try {
    resposta = lerDwgComoDxf(ev.data);
  } catch (e) {
    resposta = { tipo: 'erro', mensagem: e instanceof Error ? e.message : String(e) };
  }
  (self as unknown as Worker).postMessage(resposta);
};
