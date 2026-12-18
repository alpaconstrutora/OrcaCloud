// ORCACLOUD: arquivo nosso (não vem do cc-dwg). Declara só a parte de `dxf-model.js` que o app usa
// (`utils/dxfParaDwg.ts`). Ver ORIGEM.md.

/** O desenho lido do DXF, no formato que `writeDwg` grava. Opaco para o app, menos o relatório. */
export interface ModeloDoDxf {
  version: string;
  tables: {
    /** `elements` vem SEMPRE vazio do leitor (ele não lê o grupo 49): `utils/dxfParaDwg.ts` completa. */
    linetypes: { name: string; patternLength: number; elements: { length: number; flags: number; shape: number }[] }[];
  };
  report: {
    /** Quantas entidades de cada tipo foram lidas. */
    counts: Record<string, number>;
    notes: string[];
    /** Entidades que o leitor não conhece, por nome DXF: não vão para o DWG. */
    unknown: Record<string, number>;
  };
}

export function readDxfModel(text: string): ModeloDoDxf;
