/**
 * Lê o .skp fora do fio da tela (`skpParaCollada.worker.ts`). Sem Worker (testes em jsdom, navegador antigo), roda a
 * mesma conversão aqui — importada sob demanda, para o OpenSKP não pesar no carregamento do editor.
 *
 * Decisão do usuário (16/12/2026): NÃO há teto de tamanho — tenta sempre. Acima de ~40 MB a leitura passou de 3 GB de
 * memória no Node; se o navegador não aguentar, a Worker cai e a mensagem manda exportar o COLLADA no SketchUp.
 */
import type { SkpLido } from './skpParaCollada';
import type { RespostaDoSkp } from './skpParaCollada.worker';

const SE_FALTAR_MEMORIA = 'Se o arquivo for grande, o navegador pode não ter memória para ele: no SketchUp, Arquivo › Exportar › Modelo 3D › COLLADA (.dae), e importe o .dae.';

async function noFioDaTela(bytes: ArrayBuffer): Promise<SkpLido> {
  const { skpParaCollada } = await import('./skpParaCollada');
  return skpParaCollada(new Uint8Array(bytes));
}

export function lerSkpEmSegundoPlano(bytes: ArrayBuffer): Promise<SkpLido> {
  let w: Worker | null = null;
  if (typeof Worker !== 'undefined') {
    try {
      w = new Worker(new URL('./skpParaCollada.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      w = null;
    }
  }
  if (!w) return noFioDaTela(bytes);
  const worker = w;
  return new Promise<SkpLido>((resolve, reject) => {
    worker.onmessage = (ev: MessageEvent<RespostaDoSkp>) => {
      worker.terminate();
      if (ev.data.ok) resolve({ xml: ev.data.xml, tagsOcultas: ev.data.tagsOcultas });
      else reject(new Error(ev.data.erro));
    };
    worker.onerror = (ev) => {
      worker.terminate();
      reject(new Error(`A leitura do .skp parou${ev.message ? ` (${ev.message})` : ''}. ${SE_FALTAR_MEMORIA}`));
    };
    // Transferido, não copiado: um .skp de 150 MB não pode existir duas vezes na memória.
    worker.postMessage(bytes, [bytes]);
  });
}
