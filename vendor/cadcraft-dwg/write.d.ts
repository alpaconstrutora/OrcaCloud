// ORCACLOUD: arquivo nosso (não vem do cc-dwg). Declara só a parte de `write.js` que o app usa (`utils/dxfParaDwg.ts`).
// Ver ORIGEM.md.
import type { ModeloDoDxf } from './dxf-model.js';

export interface RelatorioDaGravacao {
  /** "AC1032" etc. */
  version: string;
  /** O que o gravador avisa (em inglês). */
  notes: string[];
  /** Quantas entidades de cada tipo NÃO foram gravadas. Vazio = tudo gravado. */
  skipped: Record<string, number>;
  counts: Record<string, number>;
  entities: number;
}

/** Grava o modelo como DWG. `version`: 'R2018' (AC1032), 'R2013' (AC1027)… */
export function writeDwg(model: ModeloDoDxf, opts?: { version?: string; created?: Date }): { bytes: Uint8Array; report: RelatorioDaGravacao };
