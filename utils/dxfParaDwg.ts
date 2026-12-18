// utils/dxfParaDwg.ts
//
// DXF → DWG, NO NAVEGADOR (18/12/2026, plano 2026-12-16-cadcraft-copiar-e-bibliotecas, A1b). O DXF que o app exporta
// (`gerarDxf`) é lido por `readDxfModel` e gravado por `writeDwg`, os dois copiados em `vendor/cadcraft-dwg/`
// (Apache-2.0, ver ORIGEM.md). O DWG é, portanto, o MESMO desenho do DXF: mesmas camadas, mesmas entidades, milímetro.
//
// Este arquivo puxa o gravador inteiro (~800 KB): só o `import()` do serviço de exportação o carrega, no clique.
import { readDxfModel, type ModeloDoDxf } from '../vendor/cadcraft-dwg/dxf-model.js';
import { writeDwg } from '../vendor/cadcraft-dwg/write.js';

/** R2018 (AC1032) abre do AutoCAD 2018 em diante; R2013 (AC1027), do 2013. */
export type VersaoDwg = 'R2018' | 'R2013';

/**
 * Grava o DXF como DWG.
 *
 * ⚠️ O que não entraria no DWG LANÇA em vez de sair calado: um DWG sem uma camada de entidades é indistinguível de um
 * desenho sem elas. O exportador escreve só LINE, POLYLINE, CIRCLE e TEXT, e as quatro passam (testes); se um dia ele
 * escrever outra que o leitor ou o gravador não conhecem, a exportação recusa e diz qual.
 *
 * `avisos` são as notas do gravador (em inglês, como ele escreve) que não tiram nada do desenho.
 */
export function dxfParaDwg(dxf: string, versao: VersaoDwg = 'R2018'): { bytes: Uint8Array; avisos: string[] } {
  const modelo = readDxfModel(dxf);
  completarOsTracos(modelo, dxf);
  const desconhecidas = Object.entries(modelo.report.unknown ?? {});
  if (desconhecidas.length > 0) {
    throw new Error(`O DWG sairia sem ${desconhecidas.map(([nome, n]) => `${n} ${nome}`).join(', ')} — exporte o DXF.`);
  }
  const { bytes, report } = writeDwg(modelo, { version: versao });
  const puladas = Object.entries(report.skipped ?? {}).filter(([, n]) => n > 0);
  if (puladas.length > 0) {
    throw new Error(`O DWG sairia sem ${puladas.map(([tipo, n]) => `${n} ${tipo}`).join(', ')} — exporte o DXF.`);
  }
  return { bytes, avisos: [...modelo.report.notes, ...report.notes] };
}

/**
 * Os TRAÇOS de cada tipo de linha (grupo 49 do LTYPE), que `readDxfModel` não lê — ele guarda só o nome e o
 * comprimento total. Sem eles o DWG declara um padrão de 1500 mm sem traço nenhum: a linha de eixo sai contínua, e o
 * AUDIT do AutoCAD acusa "Continuous Pattern Length Not Zero" (achado no Garden, 18/12/2026). Corrigido aqui, e não no
 * arquivo copiado (que fica byte a byte, ver ORIGEM.md).
 */
function completarOsTracos(modelo: ModeloDoDxf, dxf: string): void {
  const linhas = dxf.split(/\r?\n/);
  const tracos = new Map<string, number[]>();
  let atual: { nome: string; tracos: number[] } | null = null;
  for (let i = 0; i + 1 < linhas.length; i += 2) {
    const codigo = Number(linhas[i].trim());
    const valor = linhas[i + 1].trim();
    if (codigo === 0) {
      if (atual) tracos.set(atual.nome.toUpperCase(), atual.tracos);
      atual = valor === 'LTYPE' ? { nome: '', tracos: [] } : null;
    } else if (atual && codigo === 2) atual.nome = valor;
    else if (atual && codigo === 49) atual.tracos.push(Number(valor));
  }
  for (const tipo of modelo.tables.linetypes) {
    const t = tracos.get(tipo.name.toUpperCase());
    if (tipo.elements.length === 0 && t && t.length > 0) tipo.elements = t.map((length) => ({ length, flags: 0, shape: 0 }));
  }
}
