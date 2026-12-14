import type { OpuraMarketListing } from '../types';
import { PADROES_DO_MARKET } from '../supabase/functions/opura-market-import/logica';
import {
  mediana, m2Do, precoDo, areaDo, diasDesdeAPublicacao, tipoDoPainel, padraoEfetivo, faixaDoLote,
  faixaDePreco, ROTULOS_DE_PRECO, FAIXAS_DE_TEMPO, AMOSTRA_MINIMA, type ReguaDoTipo,
} from './opuraMarketPainel';

/**
 * Card "Cruzamentos" do Painel do mercado (plano
 * docs/planos/2026-12-13-opura-market-painel-do-mercado.md, Pedido posterior 7):
 * uma tabela em que o usuário escolhe a linha, a coluna e a medida. Isso troca um
 * card por combinação (bairro × padrão, ticket por padrão, área por dormitório…).
 *
 * As regras são as do painel inteiro: medida de preço e área pela MEDIANA, e
 * célula com menos de AMOSTRA_MINIMA valores não vira número.
 */

export type Dimensao = 'bairro' | 'padrao' | 'dormitorios' | 'area' | 'fonte' | 'preco' | 'tempo' | 'tipo';
export type Medida = 'n' | 'm2' | 'preco' | 'area' | 'dias';

export const DIMENSOES: readonly { valor: Dimensao; rotulo: string }[] = [
  { valor: 'bairro', rotulo: 'Bairro' },
  { valor: 'padrao', rotulo: 'Padrão' },
  { valor: 'dormitorios', rotulo: 'Dormitórios' },
  { valor: 'area', rotulo: 'Faixa de área' },
  { valor: 'preco', rotulo: 'Faixa de preço' },
  { valor: 'tempo', rotulo: 'Tempo no ar' },
  { valor: 'fonte', rotulo: 'Fonte' },
  { valor: 'tipo', rotulo: 'Tipo de imóvel' },
];

export const MEDIDAS: readonly { valor: Medida; rotulo: string }[] = [
  { valor: 'm2', rotulo: 'R$/m² (mediana)' },
  { valor: 'preco', rotulo: 'Preço (mediana)' },
  { valor: 'n', rotulo: 'Anúncios' },
  { valor: 'area', rotulo: 'Área (mediana)' },
  { valor: 'dias', rotulo: 'Dias no ar (mediana)' },
];

/** Medidas que misturariam tipos de imóvel sem sentido (R$/m² de terreno com o de apartamento). */
export const MEDIDAS_POR_TIPO: readonly Medida[] = ['m2', 'area'];

/** Faixas de área construída (casa, apartamento, comercial); o terreno usa as faixas de lote. */
const FAIXAS_DE_AREA: readonly (readonly [string, number])[] = [
  ['até 50 m²', 50], ['50 a 80 m²', 80], ['80 a 120 m²', 120], ['120 a 200 m²', 200], ['200 a 400 m²', 400], ['acima de 400 m²', Infinity],
];
const FAIXAS_DE_LOTE = ['até 360 m²', '360 a 1.000 m²', '1.000 a 10.000 m²', 'acima de 10.000 m²'];

/** Dimensões em que a ordem é a da própria faixa; nas outras, quem tem mais anúncios vem antes. */
const ORDEM_FIXA: ReadonlySet<Dimensao> = new Set(['padrao', 'dormitorios', 'area', 'preco', 'tempo']);

export interface Contexto {
  reguas: readonly ReguaDoTipo[];
  nomes: ReadonlyMap<string, string>;
  agora: Date;
}

interface Valor { chave: string; rotulo: string; ordem: number }

const SEM = 999;

function valorDe(l: OpuraMarketListing, d: Dimensao, ctx: Contexto): Valor {
  switch (d) {
    case 'bairro':
      return l.neighborhoodId
        ? { chave: l.neighborhoodId, rotulo: ctx.nomes.get(l.neighborhoodId) ?? 'Bairro sem nome', ordem: 0 }
        : { chave: '', rotulo: 'Sem bairro', ordem: SEM };
    case 'padrao': {
      const p = padraoEfetivo(l, ctx.reguas);
      const i = p ? (PADROES_DO_MARKET as readonly string[]).indexOf(p) : -1;
      return p ? { chave: p, rotulo: p, ordem: i === -1 ? 50 : i } : { chave: '', rotulo: 'Sem padrão', ordem: SEM };
    }
    case 'dormitorios': {
      const b = l.bedrooms;
      if (!(b > 0)) return { chave: '', rotulo: 'Não informado', ordem: SEM };
      const k = Math.min(b, 4);
      return { chave: String(k), rotulo: k === 4 ? '4 ou mais' : k === 1 ? '1 dormitório' : `${k} dormitórios`, ordem: k };
    }
    case 'area': {
      const a = areaDo(l);
      if (a == null) return { chave: '', rotulo: 'Sem área', ordem: SEM };
      if (l.propertyType === 'Terreno') {
        const f = faixaDoLote(a)!;
        return { chave: `lote ${f}`, rotulo: `lote ${f}`, ordem: 100 + FAIXAS_DE_LOTE.indexOf(f) };
      }
      const i = FAIXAS_DE_AREA.findIndex(([, ate]) => a <= ate);
      return { chave: FAIXAS_DE_AREA[i][0], rotulo: FAIXAS_DE_AREA[i][0], ordem: i };
    }
    case 'preco': {
      const p = precoDo(l);
      if (p == null) return { chave: '', rotulo: 'Sem preço', ordem: SEM };
      const i = faixaDePreco(p);
      return { chave: ROTULOS_DE_PRECO[i], rotulo: ROTULOS_DE_PRECO[i], ordem: i };
    }
    case 'tempo': {
      const dias = diasDesdeAPublicacao(l, ctx.agora);
      if (dias == null) return { chave: '', rotulo: 'Sem data na fonte', ordem: SEM };
      const i = FAIXAS_DE_TEMPO.findIndex(([, de, ate]) => dias >= de && dias <= ate);
      return { chave: FAIXAS_DE_TEMPO[i][0], rotulo: FAIXAS_DE_TEMPO[i][0], ordem: i };
    }
    case 'fonte':
      return { chave: l.source || '', rotulo: (l.source || 'Sem fonte').replace(/^Site\s+/i, ''), ordem: 0 };
    case 'tipo': {
      const t = tipoDoPainel(l);
      return { chave: t, rotulo: t, ordem: 0 };
    }
  }
}

export interface Celula {
  /** Anúncios na célula. */
  n: number;
  /** A medida; null quando a amostra da medida é menor que AMOSTRA_MINIMA. */
  valor: number | null;
}

function medir(ls: readonly OpuraMarketListing[], m: Medida, agora: Date): Celula {
  if (m === 'n') return { n: ls.length, valor: ls.length };
  const valores = ls
    .map(l => (m === 'm2' ? m2Do(l) : m === 'preco' ? precoDo(l) : m === 'area' ? areaDo(l) : diasDesdeAPublicacao(l, agora)))
    .filter((v): v is number => v != null);
  return { n: ls.length, valor: valores.length >= AMOSTRA_MINIMA ? mediana(valores) : null };
}

export interface Eixo { chave: string; rotulo: string }
export interface LinhaDoCruzamento extends Eixo { celulas: Record<string, Celula>; total: Celula }

export interface Cruzamento {
  colunas: Eixo[];
  linhas: LinhaDoCruzamento[];
  totalDaColuna: Record<string, Celula>;
  total: Celula;
  /** Quantas linhas e colunas ficaram de fora pelo limite (as de menos anúncios). */
  linhasOcultas: number;
  colunasOcultas: number;
}

function eixos(ls: readonly OpuraMarketListing[], d: Dimensao, ctx: Contexto, max: number) {
  const vistos = new Map<string, Valor & { n: number }>();
  for (const l of ls) {
    const v = valorDe(l, d, ctx);
    const atual = vistos.get(v.chave);
    vistos.set(v.chave, { ...v, n: (atual?.n ?? 0) + 1 });
  }
  const todos = [...vistos.values()].sort((a, b) =>
    ORDEM_FIXA.has(d) ? a.ordem - b.ordem : (a.ordem === SEM ? 1 : 0) - (b.ordem === SEM ? 1 : 0) || b.n - a.n || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
  // O limite corta os de menos anúncios, mantendo a ordem de exibição.
  const mantidos = new Set([...todos].sort((a, b) => b.n - a.n).slice(0, max).map(v => v.chave));
  return { eixos: todos.filter(v => mantidos.has(v.chave)).map(v => ({ chave: v.chave, rotulo: v.rotulo })), ocultos: todos.length - mantidos.size };
}

/**
 * A tabela do cruzamento: uma linha por valor de `linha`, uma coluna por valor de
 * `coluna` (null = só o total), a medida em cada célula, os totais de linha e de
 * coluna e o total geral. Os totais medem o grupo inteiro (a mediana do total não
 * é a mediana das medianas).
 */
export function cruzar(
  ls: readonly OpuraMarketListing[], linha: Dimensao, coluna: Dimensao | null, medida: Medida, ctx: Contexto,
  limites: { linhas: number; colunas: number } = { linhas: 30, colunas: 10 },
): Cruzamento {
  const L = eixos(ls, linha, ctx, limites.linhas);
  const C = coluna ? eixos(ls, coluna, ctx, limites.colunas) : { eixos: [], ocultos: 0 };
  const porLinha = new Map<string, OpuraMarketListing[]>();
  const porCelula = new Map<string, OpuraMarketListing[]>();
  const porColuna = new Map<string, OpuraMarketListing[]>();
  for (const l of ls) {
    const kl = valorDe(l, linha, ctx).chave;
    porLinha.set(kl, [...(porLinha.get(kl) ?? []), l]);
    if (coluna) {
      const kc = valorDe(l, coluna, ctx).chave;
      porCelula.set(`${kl}\u0000${kc}`, [...(porCelula.get(`${kl}\u0000${kc}`) ?? []), l]);
      porColuna.set(kc, [...(porColuna.get(kc) ?? []), l]);
    }
  }
  return {
    colunas: C.eixos,
    linhas: L.eixos.map(e => ({
      ...e,
      celulas: Object.fromEntries(C.eixos.map(c => [c.chave, medir(porCelula.get(`${e.chave}\u0000${c.chave}`) ?? [], medida, ctx.agora)])),
      total: medir(porLinha.get(e.chave) ?? [], medida, ctx.agora),
    })),
    totalDaColuna: Object.fromEntries(C.eixos.map(c => [c.chave, medir(porColuna.get(c.chave) ?? [], medida, ctx.agora)])),
    total: medir(ls, medida, ctx.agora),
    linhasOcultas: L.ocultos,
    colunasOcultas: C.ocultos,
  };
}
