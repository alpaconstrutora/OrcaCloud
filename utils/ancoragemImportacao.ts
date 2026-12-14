// utils/ancoragemImportacao.ts
//
// ONDE o que vem de fora cai no desenho.
//
// ─── POR QUE ISTO É UM MÓDULO PRÓPRIO ────────────────────────────────────────
//
// Nasceu dentro de `ifcParaKernel`, e saiu de lá em 07/09/2026 quando a
// importação de DXF precisou exatamente do mesmo: os dois formatos trazem
// coordenadas que não são as do desenho, e a pergunta "onde isso cai" é a
// mesma nos dois. Deixar a resposta com nome de IFC faria a importação de DXF
// depender de um módulo cujo nome mente sobre o que ela usa.
//
// ⚠️ E não é enfeite. O kernel limita coordenada a ±1.000.000 mm; medido no
// projeto arquitetônico real da empresa, o desenho está a **3.976.897 mm da
// origem** do DXF. Sem ancorar, a importação inteira é recusada com
// "x deve ser milímetro inteiro dentro de ±1000000" — e essa foi a primeira
// coisa que o harness encontrou.

import { contornoEmPlanta, type BlueprintModel, type Command } from './blueprintKernel';

export interface CaixaPlana {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const caixaDePontos = (pontos: { x: number; y: number }[]): CaixaPlana | null => {
  if (pontos.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pontos) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
};

/**
 * A pegada em planta do que JÁ EXISTE no desenho.
 *
 * Paredes e estrutura entram; o lote não. O lote costuma ser bem maior que a
 * construção, e centrar a importação nele jogaria o modelo para o meio do
 * terreno em vez de para cima do desenho.
 */
export function caixaDoDesenho(model: BlueprintModel): CaixaPlana | null {
  const pontos: { x: number; y: number }[] = [];
  for (const w of model.walls) pontos.push(w.a, w.b);
  for (const e of model.structures ?? []) pontos.push(...contornoEmPlanta(e));
  return caixaDePontos(pontos);
}

/** Onde ancorar o que vem do IFC. */
export type AncoragemIfc = 'ARQUIVO' | 'ORIGEM' | 'DESENHO' | 'PONTO_DE_ORIGEM' | 'POR_UM_PONTO';

/**
 * "POR UM PONTO" (L3b): um ponto do arquivo (mm do arquivo, já na escala) e o ponto do desenho (mm do modelo) onde ele
 * deve cair. Serve para arquivos de sistemas diferentes — o DWG do arquiteto × a UTM do topógrafo —, que a origem do
 * projeto não alinha.
 */
export interface ParDePontos {
  noArquivo: { x: number; y: number } | null;
  noDesenho: { x: number; y: number } | null;
}

/**
 * Quanto transladar as peças, em mm.
 *
 * - `ARQUIVO`: nada. É o padrão, e é o certo quando as duas origens coincidem.
 * - `ORIGEM`: encosta o canto da pegada em (0, 0).
 * - `DESENHO`: faz o CENTRO da pegada coincidir com o centro do que já está
 *   desenhado. Centro, e não canto, porque estrutura e arquitetura raramente
 *   têm o mesmo contorno — alinhar cantos encaixaria dois retângulos de
 *   tamanhos diferentes por um vértice arbitrário.
 *
 * Sem desenho existente, `DESENHO` não tem em que se apoiar e não desloca nada:
 * inventar um alvo seria pior que não mexer.
 *
 * - `PONTO_DE_ORIGEM` (L3, 14/12/2026): o ponto do arquivo gravado como origem do projeto
 *   (`origemDoProjeto.noArquivo`, em m) vai para (0, 0). *"um ponto de origem ou um ponto que o usuário
 *   escolher para que uma importação caia na mesma coordenada que a outra"* — dois arquivos do mesmo
 *   sistema (o mesmo CAD, a mesma UTM) caem um sobre o outro, sem depender do que cada um traz. Sem origem
 *   gravada, não desloca.
 * - `POR_UM_PONTO` (L3b): o ponto do arquivo (`par.noArquivo`) cai no ponto do desenho (`par.noDesenho`) — para
 *   arquivos de sistemas diferentes. Enquanto falta um dos dois, encosta na origem como `ORIGEM` (a prévia em que se
 *   aponta o ponto do arquivo).
 */
export function deslocamentoDaImportacao(
  ancoragem: AncoragemIfc,
  pecas: CaixaPlana | null,
  desenho: CaixaPlana | null,
  origem: { xM: number; yM: number } | null = null,
  par: ParDePontos | null = null,
): { dx: number; dy: number } {
  if (ancoragem === 'POR_UM_PONTO') {
    if (par?.noArquivo && par.noDesenho) {
      return { dx: Math.round(par.noDesenho.x - par.noArquivo.x), dy: Math.round(par.noDesenho.y - par.noArquivo.y) };
    }
    // Enquanto falta um dos pontos, a prévia fica encostada na origem: é nela que se aponta o ponto do arquivo.
    return pecas ? { dx: -pecas.minX, dy: -pecas.minY } : { dx: 0, dy: 0 };
  }
  if (ancoragem === 'PONTO_DE_ORIGEM') return origem ? { dx: -Math.round(origem.xM * 1000), dy: -Math.round(origem.yM * 1000) } : { dx: 0, dy: 0 };
  if (!pecas || ancoragem === 'ARQUIVO') return { dx: 0, dy: 0 };
  if (ancoragem === 'ORIGEM') return { dx: -pecas.minX, dy: -pecas.minY };
  if (!desenho) return { dx: 0, dy: 0 };
  return {
    dx: (desenho.minX + desenho.maxX) / 2 - (pecas.minX + pecas.maxX) / 2,
    dy: (desenho.minY + desenho.maxY) / 2 - (pecas.minY + pecas.maxY) / 2,
  };
}

/**
 * O canto do arquivo mais perto do clique (até `toleranciaMm`), para "Por um ponto": a prévia não tem ímã, e um
 * clique solto erraria o canto por centímetros — o arquivo inteiro cairia deslocado por eles. Sem canto perto, `null`.
 */
export function verticeMaisPerto(
  vertices: readonly { x: number; y: number }[],
  p: { x: number; y: number },
  toleranciaMm: number,
): { x: number; y: number } | null {
  let melhor: { x: number; y: number } | null = null;
  let dMelhor = toleranciaMm;
  for (const v of vertices) {
    const d = Math.hypot(v.x - p.x, v.y - p.y);
    if (d <= dMelhor) {
      melhor = v;
      dMelhor = d;
    }
  }
  return melhor ? { x: melhor.x, y: melhor.y } : null;
}

/** Com origem do projeto gravada, a importação cai nela; sem, vale o padrão de cada painel. */
export function ancoragemPadrao(model: BlueprintModel, semOrigem: AncoragemIfc): AncoragemIfc {
  return model.origemDoProjeto?.noArquivo ? 'PONTO_DE_ORIGEM' : semOrigem;
}

/**
 * A PRIMEIRA IMPORTAÇÃO DEFINE A ORIGEM (L3): o ponto do arquivo que foi para (0, 0) — `(−dx, −dy)`, em mm do
 * arquivo — vira `origemDoProjeto.noArquivo` (em m). A cota do zero que já houver fica.
 */
export function comandoDeDefinirOrigem(model: BlueprintModel, desloc: { dx: number; dy: number }, definidaPor: string): Command {
  return {
    type: 'SetOrigemDoProjeto',
    origem: {
      ...(model.origemDoProjeto ?? {}),
      noArquivo: { xM: (0 - desloc.dx) / 1000, yM: (0 - desloc.dy) / 1000, sistema: 'LOCAL' }, // 0 − dx: nunca −0
      definidaPor,
    },
  };
}

/**
 * As paredes do IFC viradas comandos do kernel.
 *
 * ─── AS TRÊS CONTAS, E POR QUE CADA UMA ERRA EM SILÊNCIO ────────────────────
 *
 * 1. **A unidade.** O eixo vem em unidade de ARQUIVO — a cadeia de placement
 *    não converte nada, ao contrário da matriz do corpo. Sem `fatorParaMm`
 *    ninguém adivinha: as paredes são RECUSADAS, e a tela diz por quê.
 *
 * 2. **O eixo verdadeiro.** A linha que o arquivo desenha pode ser uma FACE, e
 *    não o centro (ver `ParedeParametrica.deslocamentoDoCentro`). O kernel
 *    guarda o EIXO em `a`/`b` e a face só como memória em `alinhamento` — então
 *    a correção é aplicada AQUI, no ponto. Sem ela, cada parede entra meia
 *    espessura fora, todas para o mesmo lado: o desenho fecha, com os ambientes
 *    errados.
 *
 * 3. **A altura.** Corpo recortado pelo telhado não tem altura de extrusão, e
 *    ela sai do pé-direito do nível — decisão de quem importa, não daqui.
 *    `null` diz "não sei", que é diferente de zero.
 *
 * ⚠️ A FUNÇÃO DA CAMADA É DECLARADA, NÃO LIDA. `IfcMaterialLayer` tem um campo
 * `Category`, e medido nos dois arquivos reais ele vem `$` num e `'Generisch'`
 * no outro — nenhum diz se a camada é estrutural, vedação ou revestimento.
 * Deduzi-la da espessura ou do nome do material seria adivinhar num campo que o
 * 3D e o `LoadBearing` do IFC leem. Toda camada entra como `VEDACAO`, e quem
 * quiser corrigir corrige no painel.
 */
