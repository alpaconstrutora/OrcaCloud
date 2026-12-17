// ORCACLOUD: arquivo nosso (não vem do cc-dwg). Declara só a parte de `read.js` que o app usa, para o TypeScript
// não inferir o JavaScript inteiro do leitor. Ver ORIGEM.md.
import type { ModeloDwg } from '../../utils/dwgParaDxf';

/** Lê o DWG. Não lança em arquivo estragado: devolve o modelo com `report.error` (a não ser com `strict`). */
export function readDwg(
  bytes: Uint8Array | ArrayBuffer,
  opts?: { strict?: boolean; raw?: boolean; recover?: boolean },
): ModeloDwg;
