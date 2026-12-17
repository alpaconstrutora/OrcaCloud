// utils/dwgLeitura.ts
//
// DWG → DXF em texto, NO NAVEGADOR (16/12/2026, plano 2026-12-16-cadcraft-copiar-e-bibliotecas, A1a). O leitor de DWG é
// o cc-dwg copiado em `vendor/cadcraft-dwg/` (Apache-2.0, ver ORIGEM.md); o DXF sai de `dwgParaDxf` e segue pelo MESMO
// caminho do DXF importado. Roda no worker (`dwgLeitura.worker.ts`); sem Worker, o serviço chama esta função direto.
//
// Este arquivo puxa o leitor inteiro (~800 KB): só o worker e o `import()` do serviço o carregam, nunca a tela.
import { readDwg } from '../vendor/cadcraft-dwg/read.js';
import { dwgParaDxf } from './dwgParaDxf';

export type DwgLido =
  | {
      tipo: 'dxf';
      dxf: string;
      /** Cabeçalho do DWG: "AC1032". */
      versao: string;
      /** Avisos do leitor (em inglês, como ele escreve): mapa de objetos incompleto, objeto que não decodificou… */
      avisos: string[];
    }
  | { tipo: 'erro'; mensagem: string };

export function lerDwgComoDxf(bytes: Uint8Array): DwgLido {
  // O leitor não lança em arquivo estragado: devolve o modelo vazio com `report.error`.
  const modelo = readDwg(bytes);
  if (modelo.report?.error) return { tipo: 'erro', mensagem: modelo.report.error };
  const { dxf } = dwgParaDxf(modelo);
  return { tipo: 'dxf', dxf, versao: modelo.version, avisos: modelo.report?.notes ?? [] };
}
