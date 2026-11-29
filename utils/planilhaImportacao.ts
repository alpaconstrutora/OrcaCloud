// utils/planilhaImportacao.ts — peças puras comuns às importações por planilha de Torres & Unidades
// (28/11/2026, docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md). Sem Excel e sem banco.
//
// - Colunas achadas pelo CABEÇALHO (sem caixa/acento/asterisco), não pela posição.
// - Cada linha vira uma ação: nova / atualiza / sem mudança / erro — é o que a prévia mostra antes de gravar.
import { chaveBusca } from './catalogoNome';

export type AcaoDaLinha = 'nova' | 'atualiza' | 'sem-mudanca' | 'erro';

export const ROTULO_ACAO: Record<AcaoDaLinha, string> = {
  nova: 'Nova',
  atualiza: 'Atualiza',
  'sem-mudanca': 'Sem mudança',
  erro: 'Erro',
};

/** O que a prévia mostra de uma linha, e o que a gravação precisa (`gravar`, ausente em erro/sem mudança). */
export interface LinhaPlanejada<G> {
  /** Nº da linha na planilha (para a pessoa achar). */
  numero: number;
  /** Identificação da linha na prévia, na ordem das colunas de identificação (ex.: Torre, Unidade). */
  identificacao: string[];
  acao: AcaoDaLinha;
  detalhe: string;
  gravar?: G;
}

export const chaveCabecalho = (t: string) => chaveBusca((t ?? '').replace(/\*/g, ''));

/** Índice de cada campo no cabeçalho, pelos apelidos aceitos (já em chaveBusca). Falta obrigatório → erro. */
export function mapearCabecalho<C extends string>(
  cabecalho: string[],
  apelidos: Record<C, string[]>,
  obrigatorios: { campo: C; titulo: string }[],
): { indices: Partial<Record<C, number>>; erro?: string } {
  const indices: Partial<Record<C, number>> = {};
  cabecalho.forEach((titulo, i) => {
    const k = chaveCabecalho(titulo ?? '');
    if (!k) return;
    for (const campo of Object.keys(apelidos) as C[]) {
      if (indices[campo] === undefined && apelidos[campo].includes(k)) { indices[campo] = i; return; }
    }
  });
  const faltam = obrigatorios.filter(o => indices[o.campo] === undefined).map(o => `"${o.titulo}"`);
  if (faltam.length) {
    return { indices, erro: `A planilha não tem ${faltam.length > 1 ? 'as colunas' : 'a coluna'} ${faltam.join(' e ')} na primeira linha. Use a planilha modelo (botão "Baixar modelo").` };
  }
  return { indices };
}

/** Valor de enum pelo código OU pelo rótulo, sem caixa/acento. */
export function mapaDeEnum<E extends string>(rotulos: Record<E, string>): (texto: string) => E | undefined {
  const m = new Map<string, E>();
  (Object.keys(rotulos) as E[]).forEach(e => { m.set(chaveBusca(e), e); m.set(chaveBusca(rotulos[e]), e); m.set(chaveBusca(e.replace(/_/g, ' ')), e); });
  return (texto: string) => m.get(chaveBusca(texto));
}

export const SIM_NAO = new Map<string, boolean>([
  ['sim', true], ['s', true], ['x', true], ['true', true], ['verdadeiro', true], ['1', true],
  ['nao', false], ['n', false], ['false', false], ['falso', false], ['0', false],
]);

export function resumirPlano<G>(plano: readonly LinhaPlanejada<G>[]): Record<AcaoDaLinha, number> {
  const r: Record<AcaoDaLinha, number> = { nova: 0, atualiza: 0, 'sem-mudanca': 0, erro: 0 };
  plano.forEach(l => { r[l.acao]++; });
  return r;
}

/** Número em pt-BR para a planilha/prévia, sem separador de milhar (o Excel lê como número). */
export const numeroParaPlanilha = (n: number | null | undefined): number | '' => (n === null || n === undefined ? '' : n);
export const fmtNumero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
