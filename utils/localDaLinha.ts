/**
 * Local da linha do orçamento (`BudgetEntry.location`): torre, pavimento, unidade, ambiente.
 *
 * F4 dos 5 níveis (15/12/2026): a Planta grava onde cada linha fica, e o orçamento passa a
 * mostrar (coluna Local), filtrar (Torre / Pavimento / Sem local) e agrupar dentro da etapa.
 * Um texto só para a tela e para a exportação — antes vivia solto no exportService.
 */
import type { BudgetEntry } from '../types/budget';

type Onde = NonNullable<BudgetEntry['location']>;

/** A Planta grava o nome do Empreendimento ("Torre A", "Pavimento 1"): sem o prefixo em dobro. */
const comPrefixo = (valor: string, prefixo: string, jaTem: RegExp) => (jaTem.test(valor) ? valor : `${prefixo} ${valor}`);

const torreNaTela = (t: string) => comPrefixo(t, 'Torre', /^torre\b/i);
const pavimentoNaTela = (p: string) => comPrefixo(p, 'Pav.', /^pav/i);

/** "Torre A / Pavimento 1 / Un. 101 / Amb. Sala" — vazio quando a linha não tem local. */
export function textoDoLocal(onde: Onde | undefined): string {
  if (!onde) return '';
  return [
    onde.block ? `Bloco ${onde.block}` : '',
    onde.tower ? torreNaTela(onde.tower) : '',
    onde.floor ? pavimentoNaTela(onde.floor) : '',
    onde.unit ? `Un. ${onde.unit}` : '',
    onde.room ? `Amb. ${onde.room}` : '',
  ].filter(Boolean).join(' / ');
}

export const temLocal = (linha: BudgetEntry) => textoDoLocal(linha.location) !== '';

// ── Filtro ────────────────────────────────────────────────────────────────────────────────

export const TODOS_OS_LOCAIS = '';
export const SEM_LOCAL = 'SEM';
const SEP = '\u0000';

export interface OpcaoDeLocal { valor: string; rotulo: string }

/** Opções do filtro, na ordem em que aparecem nas linhas: torres, depois pavimentos (com a torre). */
export function opcoesDoFiltroDeLocal(linhas: BudgetEntry[]): { torres: OpcaoDeLocal[]; pavimentos: OpcaoDeLocal[]; algumaSemLocal: boolean } {
  const torres = new Map<string, OpcaoDeLocal>();
  const pavimentos = new Map<string, OpcaoDeLocal>();
  let algumaSemLocal = false;
  for (const l of linhas) {
    const onde = l.location;
    if (!temLocal(l)) { algumaSemLocal = true; continue; }
    const torre = onde?.tower?.trim() ?? '';
    const pav = onde?.floor?.trim() ?? '';
    if (torre) torres.set(torre, { valor: `T${SEP}${torre}`, rotulo: torreNaTela(torre) });
    if (pav) {
      const valor = `P${SEP}${torre}${SEP}${pav}`;
      pavimentos.set(valor, { valor, rotulo: torre ? `${torreNaTela(torre)} / ${pavimentoNaTela(pav)}` : pavimentoNaTela(pav) });
    }
  }
  return { torres: [...torres.values()], pavimentos: [...pavimentos.values()], algumaSemLocal };
}

/** A linha passa no filtro? `TODOS_OS_LOCAIS` deixa tudo passar. */
export function passaNoFiltroDeLocal(linha: BudgetEntry, filtro: string): boolean {
  if (filtro === TODOS_OS_LOCAIS) return true;
  if (filtro === SEM_LOCAL) return !temLocal(linha);
  const [tipo, a, b] = filtro.split(SEP);
  const torre = linha.location?.tower?.trim() ?? '';
  if (tipo === 'T') return torre === a;
  if (tipo === 'P') return torre === a && (linha.location?.floor?.trim() ?? '') === b;
  return true;
}

// ── Agrupar dentro da etapa ───────────────────────────────────────────────────────────────

export type AgruparPorLocal = 'NENHUM' | 'TORRE' | 'PAVIMENTO';

export const OPCOES_DE_AGRUPAR: { valor: AgruparPorLocal; rotulo: string }[] = [
  { valor: 'NENHUM', rotulo: 'Sem agrupar por local' },
  { valor: 'TORRE', rotulo: 'Agrupar por torre' },
  { valor: 'PAVIMENTO', rotulo: 'Agrupar por pavimento' },
];

export interface BlocoDeLocal { chave: string; rotulo: string; linhas: BudgetEntry[] }

/**
 * Separa as linhas de uma subetapa por torre (ou torre + pavimento), na ordem em que o bloco
 * aparece pela primeira vez; dentro do bloco, a ordem das linhas é a do orçamento. As linhas
 * sem torre (ou sem pavimento) vão para um bloco "Sem torre" / "Sem pavimento", sempre no fim.
 */
export function blocosPorLocal(linhas: BudgetEntry[], por: Exclude<AgruparPorLocal, 'NENHUM'>): BlocoDeLocal[] {
  const blocos = new Map<string, BlocoDeLocal>();
  let sem: BlocoDeLocal | null = null;
  for (const l of linhas) {
    const torre = l.location?.tower?.trim() ?? '';
    const pav = l.location?.floor?.trim() ?? '';
    if (por === 'TORRE' ? !torre : !pav) {
      sem ??= { chave: SEM_LOCAL, rotulo: por === 'TORRE' ? 'Sem torre' : 'Sem pavimento', linhas: [] };
      sem.linhas.push(l);
      continue;
    }
    const chave = por === 'TORRE' ? torre : `${torre}${SEP}${pav}`;
    const rotulo = por === 'TORRE' ? torreNaTela(torre) : (torre ? `${torreNaTela(torre)} / ${pavimentoNaTela(pav)}` : pavimentoNaTela(pav));
    const bloco = blocos.get(chave) ?? { chave, rotulo, linhas: [] };
    bloco.linhas.push(l);
    blocos.set(chave, bloco);
  }
  return sem ? [...blocos.values(), sem] : [...blocos.values()];
}

// ── Cronograma e compras (F4b) ────────────────────────────────────────────────────────────

/** O local da tarefa do cronograma (EAP física: Bloco/Torre › Pavimento › Ambiente), tirado da linha. */
export function localDaTarefa(onde: Onde | undefined): { bloco?: string; pavimento?: string; ambiente?: string } | undefined {
  if (!onde) return undefined;
  const bloco = [onde.block ? `Bloco ${onde.block}` : '', onde.tower ? torreNaTela(onde.tower) : ''].filter(Boolean).join(' / ');
  const pavimento = onde.floor?.trim() ?? '';
  const ambiente = [onde.unit ? `Un. ${onde.unit}` : '', onde.room?.trim() ?? ''].filter(Boolean).join(' / ');
  if (!bloco && !pavimento && !ambiente) return undefined;
  return { ...(bloco ? { bloco } : {}), ...(pavimento ? { pavimento } : {}), ...(ambiente ? { ambiente } : {}) };
}

/**
 * Onde a compra é entregue: torre + pavimento (a unidade e o ambiente sobem para o pavimento deles),
 * só a torre, ou `null` = a obra toda. A chave separa o mesmo insumo por local (vai no id do item do plano
 * de compras, no banco: sem o caractere nulo, que o Postgres recusa em texto); o rótulo vai à tela.
 */
export function localDaCompra(onde: Onde | undefined): { chave: string; rotulo: string } | null {
  const torre = onde?.tower?.trim() ?? '';
  const pav = onde?.floor?.trim() ?? '';
  if (!torre && !pav) return null;
  return {
    chave: `${torre}|${pav}`,
    rotulo: [torre ? torreNaTela(torre) : '', pav ? pavimentoNaTela(pav) : ''].filter(Boolean).join(' / '),
  };
}
