/**
 * DWG → DXF NO NAVEGADOR (16/12/2026; antes, Edge Function `dwg-converter` com libredwg, 20/09/2026, roadmap E9.1).
 *
 * O arquivo é lido aqui mesmo, num Web Worker (`utils/dwgLeitura.worker.ts`), pelo leitor de DWG copiado em
 * `vendor/cadcraft-dwg/` (Apache-2.0); o DXF em texto entra no MESMO pipeline do DXF (`prepararDxf` →
 * `PainelImportarDxf`, ou a Topografia). O arquivo não sai do computador. A versão do DWG (cabeçalho "AC1032" →
 * "AutoCAD 2018+") é mostrada na tela: a pessoa confere com o "salvar como" do CAD dela.
 *
 * Prova da troca: os 11 DWG reais lidos pelos dois conversores dão o mesmo resultado no `lerDxf` e no
 * `lerDxfTopografia`, e os acentos que o libredwg estragava agora chegam certos (plano
 * docs/planos/2026-12-16-cadcraft-copiar-e-bibliotecas.md, A1a).
 */
import type { DwgLido } from '../utils/dwgLeitura';

export interface DxfConvertido {
  /** O DXF em texto, pronto para `prepararDxf`. */
  dxf: string;
  /** Cabeçalho do DWG: "AC1032". */
  versao: string;
  /** "AutoCAD 2018+". */
  release: string;
  /** Tamanho do DWG lido. */
  bytes: number;
  /**
   * Avisos do leitor, nas frases dele (em inglês): mapa de objetos incompleto, objeto que não decodificou… O desenho
   * sai assim mesmo (o maior DWG real conferido tem 2 avisos e sai igual ao do libredwg). Vazio no arquivo sem nada.
   */
  avisos: string[];
}

/**
 * O limite era o da Edge Function e ficou: a leitura agora gasta a memória do computador da pessoa, e o maior DWG real
 * conferido tem 5,8 MB (29.460 entidades, 1,7 s). Subir o limite pede antes a prova com um arquivo desse tamanho.
 */
export const MAX_DWG_BYTES = 30 * 1024 * 1024;

/** Antes de ler: tamanho e cabeçalho. O arquivo errado é recusado sem carregar o leitor. */
export async function conferirDwg(arquivo: File): Promise<string | null> {
  if (arquivo.size === 0) return 'O arquivo está vazio.';
  if (arquivo.size > MAX_DWG_BYTES) return `O DWG tem ${(arquivo.size / 1024 / 1024).toFixed(1)} MB; o limite é ${MAX_DWG_BYTES / 1024 / 1024} MB.`;
  const cabeca = new Uint8Array(await arquivo.slice(0, 6).arrayBuffer());
  const s = String.fromCharCode(...cabeca);
  if (!/^AC10\d\d$/.test(s)) return 'Isto não é um DWG (o cabeçalho não começa com AC10xx). Se for DXF, importe direto.';
  return null;
}

/** Nome da versão pelo cabeçalho do DWG ("AC1032" → "AutoCAD 2018+"). */
export function releaseDoCabecalho(versao: string): string {
  const R: Record<string, string> = {
    AC1006: 'AutoCAD R10',
    AC1009: 'AutoCAD R11/R12',
    AC1012: 'AutoCAD R13',
    AC1014: 'AutoCAD R14',
    AC1015: 'AutoCAD 2000/2002',
    AC1018: 'AutoCAD 2004/2006',
    AC1021: 'AutoCAD 2007/2009',
    AC1024: 'AutoCAD 2010/2012',
    AC1027: 'AutoCAD 2013/2017',
    AC1032: 'AutoCAD 2018+',
  };
  return R[versao] ?? 'desconhecido';
}

/** Lê no worker; sem Worker (jsdom) ou se ele não sobe, no fio principal, carregando o leitor só agora. */
function lerNoWorker(bytes: Uint8Array): Promise<DwgLido> {
  return new Promise((resolve) => {
    let w: Worker | null = null;
    if (typeof Worker !== 'undefined') {
      try {
        w = new Worker(new URL('../utils/dwgLeitura.worker.ts', import.meta.url), { type: 'module' });
      } catch {
        w = null;
      }
    }
    if (!w) {
      import('../utils/dwgLeitura').then(
        ({ lerDwgComoDxf }) => {
          try {
            resolve(lerDwgComoDxf(bytes));
          } catch (e) {
            resolve({ tipo: 'erro', mensagem: e instanceof Error ? e.message : String(e) });
          }
        },
        (e: unknown) => resolve({ tipo: 'erro', mensagem: e instanceof Error ? e.message : String(e) }),
      );
      return;
    }
    const fim = (r: DwgLido) => {
      w?.terminate();
      resolve(r);
    };
    w.onmessage = (ev: MessageEvent<DwgLido>) => fim(ev.data);
    w.onerror = (ev) => fim({ tipo: 'erro', mensagem: ev.message || 'o leitor de DWG parou' });
    // Os bytes passam ao worker sem cópia: este array não é mais usado aqui.
    w.postMessage(bytes, [bytes.buffer]);
  });
}

export async function converterDwgParaDxf(arquivo: File): Promise<DxfConvertido> {
  const recusa = await conferirDwg(arquivo);
  if (recusa) throw new Error(recusa);
  const lido = await lerNoWorker(new Uint8Array(await arquivo.arrayBuffer()));
  if (lido.tipo === 'erro') throw new Error(`Não foi possível ler este DWG: ${lido.mensagem}`);
  return { dxf: lido.dxf, versao: lido.versao, release: releaseDoCabecalho(lido.versao), bytes: arquivo.size, avisos: lido.avisos };
}
