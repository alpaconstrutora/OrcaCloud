import type { OpuraMarketListing, PrecoObservado, OpuraMarketRule, OpuraMarketCityConfig } from '../types';
import type { CubDoPadrao } from '../services/cubService';
import { chaveDeRepeticao, normalizarPadrao, PADROES_DO_MARKET } from '../supabase/functions/opura-market-import/logica';
import { REGRAS_PADRAO } from './opuraMarketVocacao';

/**
 * Contas do "Painel do mercado" do ÒPURA Market (plano
 * docs/planos/2026-12-13-opura-market-painel-do-mercado.md). Tudo puro: recebe
 * os anúncios já carregados pela tela e devolve números prontos para os cards.
 *
 * Regras que valem para todas as contas:
 * - preço é sempre MEDIANA, nunca média (um terreno de R$ 35 mil puxa a média);
 *   é como o FipeZap mede: mediana do R$/m² por estrato;
 * - R$/m² nunca mistura tipos de imóvel (terreno ≈ R$ 500/m², apartamento ≈ R$ 6.000/m²):
 *   quem mistura é a tela que não filtra por tipo, e aqui a comparação por bairro
 *   (viabilidade, oportunidades) agrupa por tipo sozinha;
 * - grupo com menos de AMOSTRA_MINIMA anúncios não vira número: vira "amostra pequena".
 */

/** Abaixo disto a mediana de um grupo não é publicada. */
export const AMOSTRA_MINIMA = 5;
/** Pesquisa FipeZap (3º tri/2025): oferta acima de 90 dias tende a ter desconto maior. */
export const LIMIAR_DIAS_NO_AR = 90;
/** Filtro "sem bairro" / "sem padrão" do painel. */
export const SEM_BAIRRO = '__sem_bairro__';
export const SEM_PADRAO = '__sem_padrao__';
export const TODOS = 'Todos';

const DIA_MS = 86_400_000;

// ── Estatística ──────────────────────────────────────────────────────────────

/** Percentil por interpolação linear — o mesmo resultado do `percentile_cont` do Postgres. */
export function percentil(valores: readonly number[], p: number): number | null {
  const v = valores.filter(n => Number.isFinite(n)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const pos = (v.length - 1) * p;
  const base = Math.floor(pos);
  const resto = pos - base;
  return base + 1 < v.length ? v[base] + resto * (v[base + 1] - v[base]) : v[base];
}

export const mediana = (valores: readonly number[]) => percentil(valores, 0.5);

// ── Campos lidos do anúncio ──────────────────────────────────────────────────

/** R$/m² do anúncio; sem área ou sem preço não há R$/m². */
export const m2Do = (l: OpuraMarketListing): number | null => (l.pricePerM2 && l.pricePerM2 > 0 ? l.pricePerM2 : null);
/** Preço válido (o importador nunca grava zero, mas a planilha pode). */
export const precoDo = (l: OpuraMarketListing): number | null => (l.price > 0 ? l.price : null);
const positiva = (v: number | null | undefined) => (v != null && v > 0 ? v : null);
/**
 * Área do anúncio, a mesma do R$/m² gravado (`price_per_m2`): terreno = a total
 * (o terreno); demais tipos = a privativa (construída). Na falta, a outra.
 */
export const areaDo = (l: OpuraMarketListing): number | null =>
  l.propertyType === 'Terreno'
    ? positiva(l.areaTotal) ?? positiva(l.areaPrivate)
    : positiva(l.areaPrivate) ?? positiva(l.areaTotal);
/** Tamanho do terreno: a total; sem ela, a privativa (fontes antigas gravaram o terreno ali). */
const terrenoDo = (l: OpuraMarketListing): number | null => positiva(l.areaTotal) ?? positiva(l.areaPrivate);

/**
 * Dias desde a publicação NA FONTE. Só conta quem publica a data (Sul Minas): a
 * data de captura diria há quanto tempo o Market coleta, não há quanto tempo o
 * imóvel está à venda.
 */
export function diasDesdeAPublicacao(l: OpuraMarketListing, agora: Date): number | null {
  if (!l.publishedAt) return null;
  const dias = Math.floor((agora.getTime() - new Date(l.publishedAt).getTime()) / DIA_MS);
  return Number.isFinite(dias) ? Math.max(0, dias) : null;
}

const numeros = (vs: (number | null)[]) => vs.filter((v): v is number => v != null);

/** Casa em terreno acima disto é chácara, sítio ou gleba com casa: outro produto. */
export const AREA_DE_CASA_GRANDE = 1000;
export const CASA_AREA_GRANDE = 'Casa com terreno acima de 1.000 m²';

/**
 * Tipo do anúncio PARA O PAINEL. Casa em terreno acima de 1.000 m² é outro
 * produto (chácara, sítio): chácaras de 6.000 a 84.700 m² entravam na mediana da
 * casa urbana (≈ R$ 3.200/m²) e viravam "oportunidade 99,8% abaixo" (13/12/2026).
 * Um lugar só: filtro, medianas, produto por tipo, viabilidade e oportunidades
 * leem daqui.
 */
export function tipoDoPainel(l: OpuraMarketListing): string {
  if (l.propertyType === 'Casa' && (terrenoDo(l) ?? 0) > AREA_DE_CASA_GRANDE) return CASA_AREA_GRANDE;
  return l.propertyType || 'Sem tipo';
}

// ── Filtro do painel ─────────────────────────────────────────────────────────

export interface FiltrosDoPainel {
  tipo: string;
  padrao: string;
  bairroId: string;
  /** Réguas da praça: com elas, o padrão de casa e apartamento é o da faixa de preço (padraoEfetivo). */
  reguas?: readonly ReguaDoTipo[];
}

/**
 * Padrão construtivo do anúncio PARA O PAINEL: em casa e apartamento, a faixa da
 * régua da praça em que o R$/m² cai; nos outros tipos (ou sem R$/m²), o padrão
 * informado pela fonte. O informado ficou raro: o "Médio" da Conexão 381 vinha
 * da importação, não da fonte, e foi apagado (13/12/2026).
 */
export function padraoEfetivo(l: OpuraMarketListing, reguas: readonly ReguaDoTipo[] = []): string | null {
  const regua = reguas.find(r => r.tipo === tipoDoPainel(l));
  const m2 = m2Do(l);
  if (regua && m2 != null) return faixaDaRegua(m2, regua.regras).standard;
  return normalizarPadrao(l.constructionStandard);
}

export function filtrarParaPainel(ls: readonly OpuraMarketListing[], f: FiltrosDoPainel): OpuraMarketListing[] {
  return ls.filter(l =>
    (f.tipo === TODOS || tipoDoPainel(l) === f.tipo)
    && (f.padrao === TODOS || (f.padrao === SEM_PADRAO ? !padraoEfetivo(l, f.reguas) : padraoEfetivo(l, f.reguas) === f.padrao))
    && (f.bairroId === TODOS || (f.bairroId === SEM_BAIRRO ? !l.neighborhoodId : l.neighborhoodId === f.bairroId)));
}

// ── Resumo (indicadores do topo) ─────────────────────────────────────────────

export interface ResumoDoPainel {
  total: number;
  m2Mediano: number | null;
  m2P25: number | null;
  m2P75: number | null;
  /** Quantos anúncios entraram no R$/m². */
  comM2: number;
  precoMediano: number | null;
  areaMediana: number | null;
  /** Anúncios que publicam a data na fonte. */
  comData: number;
  diasMedianos: number | null;
  acimaDoLimiar: number;
  semBairro: number;
  bairros: number;
  fontes: number;
}

export function resumo(ls: readonly OpuraMarketListing[], agora: Date): ResumoDoPainel {
  const m2 = numeros(ls.map(m2Do));
  const dias = numeros(ls.map(l => diasDesdeAPublicacao(l, agora)));
  return {
    total: ls.length,
    m2Mediano: mediana(m2),
    m2P25: percentil(m2, 0.25),
    m2P75: percentil(m2, 0.75),
    comM2: m2.length,
    precoMediano: mediana(numeros(ls.map(precoDo))),
    areaMediana: mediana(numeros(ls.map(areaDo))),
    comData: dias.length,
    diasMedianos: mediana(dias),
    acimaDoLimiar: dias.filter(d => d > LIMIAR_DIAS_NO_AR).length,
    semBairro: ls.filter(l => !l.neighborhoodId).length,
    bairros: new Set(ls.map(l => l.neighborhoodId).filter(Boolean)).size,
    fontes: new Set(ls.map(l => l.source).filter(Boolean)).size,
  };
}

// ── R$/m² por bairro ─────────────────────────────────────────────────────────

export interface LinhaDeBairro {
  bairroId: string;
  nome: string;
  n: number;
  m2Mediano: number;
  p25: number;
  p75: number;
}

/**
 * R$/m² mediano por bairro, do mais caro ao mais barato. Só bairros com amostra
 * (AMOSTRA_MINIMA anúncios com R$/m²); os outros vão contados em `pequenos`.
 */
/** Quantos anúncios cada bairro tem (sem preço: serve para "Todos os tipos"). Sem bairro fica fora. */
export function ofertaPorBairro(ls: readonly OpuraMarketListing[], nomes: ReadonlyMap<string, string>): { bairroId: string; nome: string; n: number }[] {
  const n = new Map<string, number>();
  for (const l of ls) if (l.neighborhoodId) n.set(l.neighborhoodId, (n.get(l.neighborhoodId) ?? 0) + 1);
  return [...n].map(([bairroId, q]) => ({ bairroId, nome: nomes.get(bairroId) ?? 'Bairro sem nome', n: q }))
    .sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function porBairro(ls: readonly OpuraMarketListing[], nomes: ReadonlyMap<string, string>): { linhas: LinhaDeBairro[]; pequenos: number } {
  const grupos = new Map<string, number[]>();
  for (const l of ls) {
    const v = m2Do(l);
    if (!l.neighborhoodId || v == null) continue;
    grupos.set(l.neighborhoodId, [...(grupos.get(l.neighborhoodId) ?? []), v]);
  }
  const linhas: LinhaDeBairro[] = [];
  let pequenos = 0;
  for (const [bairroId, vs] of grupos) {
    if (vs.length < AMOSTRA_MINIMA) { pequenos++; continue; }
    linhas.push({
      bairroId,
      nome: nomes.get(bairroId) ?? 'Bairro sem nome',
      n: vs.length,
      m2Mediano: mediana(vs)!,
      p25: percentil(vs, 0.25)!,
      p75: percentil(vs, 0.75)!,
    });
  }
  linhas.sort((a, b) => b.m2Mediano - a.m2Mediano);
  return { linhas, pequenos };
}

// ── Faixas de preço ──────────────────────────────────────────────────────────

const LIMITES_DE_PRECO = [100_000, 200_000, 350_000, 500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000];

const milOuMi = (v: number) =>
  v >= 1_000_000 ? `${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : `${Math.round(v / 1000)} mil`;

export interface Faixa { rotulo: string; n: number }

/**
 * Quantos anúncios em cada faixa de preço. As faixas vazias das pontas saem
 * (terreno não chega a R$ 3 mi, apartamento não fica abaixo de R$ 100 mil); as do
 * meio ficam, com zero, para o eixo não pular faixa.
 */
/** Rótulos das faixas de preço, na ordem. */
export const ROTULOS_DE_PRECO: readonly string[] = [
  `até ${milOuMi(LIMITES_DE_PRECO[0])}`,
  ...LIMITES_DE_PRECO.slice(1).map((lim, i) => `${milOuMi(LIMITES_DE_PRECO[i])}–${milOuMi(lim)}`),
  `acima de ${milOuMi(LIMITES_DE_PRECO[LIMITES_DE_PRECO.length - 1])}`,
];

/** Índice da faixa de preço em ROTULOS_DE_PRECO. */
export function faixaDePreco(preco: number): number {
  const i = LIMITES_DE_PRECO.findIndex(lim => preco <= lim);
  return i === -1 ? ROTULOS_DE_PRECO.length - 1 : i;
}

export function faixasDePreco(ls: readonly OpuraMarketListing[]): Faixa[] {
  const faixas: Faixa[] = ROTULOS_DE_PRECO.map(rotulo => ({ rotulo, n: 0 }));
  for (const l of ls) {
    const p = precoDo(l);
    if (p != null) faixas[faixaDePreco(p)].n++;
  }
  const primeira = faixas.findIndex(f => f.n > 0);
  if (primeira === -1) return [];
  const ultima = faixas.length - 1 - [...faixas].reverse().findIndex(f => f.n > 0);
  return faixas.slice(primeira, ultima + 1);
}

// ── Produto típico ───────────────────────────────────────────────────────────

export interface LinhaDeProduto {
  rotulo: string;
  n: number;
  areaMediana: number | null;
  precoMediano: number | null;
  m2Mediano: number | null;
  amostraPequena: boolean;
}

function linhaDeProduto(rotulo: string, ls: readonly OpuraMarketListing[]): LinhaDeProduto {
  const pequena = ls.length < AMOSTRA_MINIMA;
  return {
    rotulo,
    n: ls.length,
    areaMediana: pequena ? null : mediana(numeros(ls.map(areaDo))),
    precoMediano: pequena ? null : mediana(numeros(ls.map(precoDo))),
    m2Mediano: pequena ? null : mediana(numeros(ls.map(m2Do))),
    amostraPequena: pequena,
  };
}

/** Por dormitórios (1, 2, 3, 4+). Quem não informa dormitório fica de fora. */
export function produtoPorDormitorios(ls: readonly OpuraMarketListing[]): LinhaDeProduto[] {
  const grupos: [string, (d: number) => boolean][] = [
    ['1 dormitório', d => d === 1],
    ['2 dormitórios', d => d === 2],
    ['3 dormitórios', d => d === 3],
    ['4 ou mais', d => d >= 4],
  ];
  return grupos
    .map(([rotulo, casa]) => linhaDeProduto(rotulo, ls.filter(l => casa(l.bedrooms))))
    .filter(g => g.n > 0);
}

/**
 * "Todos os tipos": uma linha por tipo de imóvel, do mais ofertado ao menos. É
 * assim que os tipos aparecem juntos sem misturar o R$/m² (terreno ≈ R$ 320,
 * apartamento ≈ R$ 5.700 em 12/2026).
 */
export function produtoPorTipo(ls: readonly OpuraMarketListing[]): LinhaDeProduto[] {
  const grupos = new Map<string, OpuraMarketListing[]>();
  for (const l of ls) {
    const tipo = tipoDoPainel(l);
    grupos.set(tipo, [...(grupos.get(tipo) ?? []), l]);
  }
  return [...grupos].map(([tipo, g]) => linhaDeProduto(tipo, g))
    .sort((a, b) => b.n - a.n || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}

/** Lote urbano, lote grande, chácara, gleba: o R$/m² cai muito a cada degrau. */
const FAIXAS_DE_LOTE = ['até 360 m²', '360 a 1.000 m²', '1.000 a 10.000 m²', 'acima de 10.000 m²'] as const;

/** Faixa de tamanho do lote: o R$/m² de uma gleba de 20.000 m² não se compara com o de um lote de 300 m². */
export function faixaDoLote(area: number | null): (typeof FAIXAS_DE_LOTE)[number] | null {
  if (area == null) return null;
  return area <= 360 ? FAIXAS_DE_LOTE[0] : area <= 1000 ? FAIXAS_DE_LOTE[1] : area <= 10000 ? FAIXAS_DE_LOTE[2] : FAIXAS_DE_LOTE[3];
}

/** Terrenos por tamanho do lote (FAIXAS_DE_LOTE). */
export function produtoPorAreaDeTerreno(ls: readonly OpuraMarketListing[]): LinhaDeProduto[] {
  return FAIXAS_DE_LOTE
    .map(rotulo => linhaDeProduto(rotulo, ls.filter(l => faixaDoLote(areaDo(l)) === rotulo)))
    .filter(g => g.n > 0);
}

// ── Padrão construtivo ───────────────────────────────────────────────────────

// ── Régua da praça: padrão construtivo pelo preço ───────────────────────────

/**
 * Tipos que têm régua de padrão nas Regras da Praça. O apartamento usa `rules`
 * (a mesma da Vocação do terreno) e a casa usa `rulesCasa`. O R$/m² da casa é
 * outro: em Cambuí (12/2026), a casa tem P50 de R$ 3.600/m² e o apartamento de
 * R$ 5.700/m². Terreno não tem padrão construtivo.
 */
export type TipoComRegua = 'Apartamento' | 'Casa';

export interface ReguaDoTipo {
  tipo: TipoComRegua;
  regras: OpuraMarketRule[];
  /** 'praca' = salva nas Regras da Praça; 'padrao' = a régua padrão do sistema (só apartamento). */
  origem: 'praca' | 'padrao';
}

/** A régua que vale para o tipo. Casa sem régua salva = null: a régua padrão é de apartamento. */
export function reguaDoTipo(tipo: string, config: Pick<OpuraMarketCityConfig, 'rules' | 'rulesCasa'> | null | undefined): ReguaDoTipo | null {
  if (tipo === 'Apartamento') {
    return config?.rules?.length ? { tipo, regras: config.rules, origem: 'praca' } : { tipo, regras: REGRAS_PADRAO, origem: 'padrao' };
  }
  if (tipo === 'Casa') return config?.rulesCasa?.length ? { tipo, regras: config.rulesCasa, origem: 'praca' } : null;
  return null;
}

/** A faixa da régua em que o R$/m² cai. Abaixo da primeira = a primeira; acima da última = a última. */
export function faixaDaRegua(m2: number, regras: readonly OpuraMarketRule[]): OpuraMarketRule {
  return regras.find(r => m2 >= r.minPrice && m2 < (r.maxPrice ?? Infinity))
    ?? (m2 < regras[0].minPrice ? regras[0] : regras[regras.length - 1]);
}

const milhar = (v: number) => Math.round(v).toLocaleString('pt-BR');

/** "até R$ 5.000/m²", "R$ 5.000 a 5.700/m²", "acima de R$ 7.400/m²". */
export function rotuloDaFaixa(r: OpuraMarketRule): string {
  if (!(r.minPrice > 0)) return `até R$ ${milhar(r.maxPrice ?? 0)}/m²`;
  if (r.maxPrice == null) return `acima de R$ ${milhar(r.minPrice)}/m²`;
  return `R$ ${milhar(r.minPrice)} a ${milhar(r.maxPrice)}/m²`;
}

/** Área média das tipologias da regra, ponderada pelo mix (a mesma conta da Vocação). */
export function areaPonderada(tipologias: OpuraMarketRule['tipologias']): number | null {
  const soma = tipologias.reduce((s, t) => s + t.mix, 0);
  return soma > 0 ? tipologias.reduce((s, t) => s + t.area * (t.mix / soma), 0) : null;
}

export interface LinhaDaRegua {
  padrao: string;
  faixa: string;
  n: number;
  /** Fração da oferta do tipo (com R$/m²) nesta faixa. */
  participacao: number;
  m2Mediano: number | null;
  precoMediano: number | null;
  /** Mediana dos dias no ar de quem publica a data; null se ninguém publica. */
  diasMedianos: number | null;
  comData: number;
  acimaDoLimiar: number;
  /** R$/m² mediano da faixa × área ponderada das tipologias da regra. */
  ticketSugerido: number | null;
  amostraPequena: boolean;
}

/**
 * A oferta do tipo em cada faixa da régua: quanto há, a que preço e há quanto
 * tempo está no ar. Faixa com pouca oferta e saída rápida aponta produto que
 * falta na praça. Quem não tem R$/m² não entra em faixa nenhuma (`semM2`).
 */
export function porFaixaDaRegua(ls: readonly OpuraMarketListing[], regua: ReguaDoTipo, agora: Date): { linhas: LinhaDaRegua[]; semM2: number } {
  const doTipo = ls.filter(l => tipoDoPainel(l) === regua.tipo);
  const comM2 = doTipo.filter(l => m2Do(l) != null);
  const linhas = regua.regras.map(regra => {
    const g = comM2.filter(l => faixaDaRegua(m2Do(l)!, regua.regras) === regra);
    const pequena = g.length < AMOSTRA_MINIMA;
    const dias = numeros(g.map(l => diasDesdeAPublicacao(l, agora)));
    const m2Mediano = pequena ? null : mediana(numeros(g.map(m2Do)));
    const area = areaPonderada(regra.tipologias);
    return {
      padrao: regra.standard,
      faixa: rotuloDaFaixa(regra),
      n: g.length,
      participacao: comM2.length ? g.length / comM2.length : 0,
      m2Mediano,
      precoMediano: pequena ? null : mediana(numeros(g.map(precoDo))),
      diasMedianos: dias.length >= AMOSTRA_MINIMA ? mediana(dias) : null,
      comData: dias.length,
      acimaDoLimiar: dias.filter(d => d > LIMIAR_DIAS_NO_AR).length,
      ticketSugerido: m2Mediano != null && area != null ? m2Mediano * area : null,
      amostraPequena: pequena,
    };
  });
  return { linhas, semM2: doTipo.length - comM2.length };
}

/** Mínimo de anúncios do tipo para sugerir limites pelos dados. */
export const AMOSTRA_PARA_SUGERIR = 20;
/** Percentis que viram os 4 limites da régua sugerida: Econômico | Médio | Médio-Alto | Alto Padrão | Luxo. */
export const PERCENTIS_DA_SUGESTAO = [0.25, 0.5, 0.75, 0.9] as const;

/**
 * Limites da régua pelos anúncios da praça: P25, P50, P75 e P90 do R$/m² do tipo,
 * arredondados a R$ 100. É uma hipótese (a posição do anúncio na praça), não
 * uma norma: a tela mostra os percentis e quem decide é o usuário. Com menos de
 * AMOSTRA_PARA_SUGERIR anúncios, null.
 */
export function sugerirLimites(ls: readonly OpuraMarketListing[], tipo: TipoComRegua): { limites: [number, number, number, number]; n: number } | null {
  const valores = numeros(ls.filter(l => tipoDoPainel(l) === tipo).map(m2Do));
  if (valores.length < AMOSTRA_PARA_SUGERIR) return null;
  const limites = PERCENTIS_DA_SUGESTAO.map(p => Math.round(percentil(valores, p)! / 100) * 100);
  for (let i = 1; i < limites.length; i++) if (limites[i] <= limites[i - 1]) limites[i] = limites[i - 1] + 100;
  return { limites: limites as [number, number, number, number], n: valores.length };
}

export interface PadraoForaDaFaixa {
  anuncio: OpuraMarketListing;
  informado: string;
  pelaRegua: string;
}

/**
 * Anúncios de casa e apartamento cujo padrão informado pela fonte não é o da
 * faixa de preço na régua do tipo. Não diz quem está errado: a fonte pode ter
 * classificado mal, ou o anúncio pode estar fora do preço do padrão.
 */
export function padraoForaDaFaixa(ls: readonly OpuraMarketListing[], reguas: readonly ReguaDoTipo[]): PadraoForaDaFaixa[] {
  const conhecidos = new Set<string>(PADROES_DO_MARKET);
  const fora: PadraoForaDaFaixa[] = [];
  for (const l of ls) {
    const informado = normalizarPadrao(l.constructionStandard);
    const m2 = m2Do(l);
    const regua = reguas.find(r => r.tipo === tipoDoPainel(l));
    if (!informado || !conhecidos.has(informado) || m2 == null || !regua) continue;
    const pelaRegua = faixaDaRegua(m2, regua.regras).standard;
    if (pelaRegua !== informado) fora.push({ anuncio: l, informado, pelaRegua });
  }
  return fora;
}

// ── Viabilidade por bairro ───────────────────────────────────────────────────

/**
 * Código do CUB (Sinduscon) para o padrão escolhido no painel: residencial
 * multifamiliar de 8 pavimentos, no padrão baixo/normal/alto. Sem padrão
 * escolhido, o normal.
 */
export function codigoDoCub(padrao: string): 'R8-B' | 'R8-N' | 'R8-A' {
  if (padrao === 'Econômico') return 'R8-B';
  if (padrao === 'Alto Padrão' || padrao === 'Luxo') return 'R8-A';
  return 'R8-N';
}

export interface LinhaDeViabilidade {
  bairroId: string;
  nome: string;
  terrenoM2: number | null;
  casaM2: number | null;
  apartamentoM2: number | null;
  nTerreno: number;
  nCasa: number;
  nApartamento: number;
  /** R$/m² do apartamento (ou da casa, sem apartamento) ÷ CUB/m². */
  vendaSobreCub: number | null;
  /** Código do CUB usado na linha (R8-B/N/A); null sem CUB. */
  cubCodigo: string | null;
}

/** CUB de cada bairro: pelo padrão em que o R$/m² de venda dele cai na régua da praça. */
export type CubDaVenda = (vendaM2: number, tipo: TipoComRegua) => { codigo: string; valorM2: number } | null;

/**
 * Para cada bairro, o R$/m² mediano do terreno ao lado do de casa e do de
 * apartamento, e quantas vezes o preço de venda cobre o CUB. Recebe os anúncios
 * de TODOS os tipos: a comparação é justamente entre tipos, cada um com a sua
 * mediana. Só entram bairros com amostra em ao menos um produto construído.
 */
export function viabilidadePorBairro(
  ls: readonly OpuraMarketListing[],
  nomes: ReadonlyMap<string, string>,
  /** Um CUB para todos (número), ou um por bairro conforme o padrão da venda (função). */
  cub: number | null | CubDaVenda,
): LinhaDeViabilidade[] {
  const porBairroETipo = new Map<string, Map<string, number[]>>();
  for (const l of ls) {
    const v = m2Do(l);
    if (!l.neighborhoodId || v == null) continue;
    const tipos = porBairroETipo.get(l.neighborhoodId) ?? new Map<string, number[]>();
    const tipo = tipoDoPainel(l);
    tipos.set(tipo, [...(tipos.get(tipo) ?? []), v]);
    porBairroETipo.set(l.neighborhoodId, tipos);
  }
  const medianaDe = (vs: number[] | undefined) => (vs && vs.length >= AMOSTRA_MINIMA ? mediana(vs) : null);
  const linhas: LinhaDeViabilidade[] = [];
  for (const [bairroId, tipos] of porBairroETipo) {
    const casaM2 = medianaDe(tipos.get('Casa'));
    const apartamentoM2 = medianaDe(tipos.get('Apartamento'));
    if (casaM2 == null && apartamentoM2 == null) continue;
    const venda = apartamentoM2 ?? casaM2;
    const usado = venda == null ? null
      : typeof cub === 'function' ? cub(venda, apartamentoM2 != null ? 'Apartamento' : 'Casa')
      : cub != null && cub > 0 ? { codigo: '', valorM2: cub } : null;
    linhas.push({
      bairroId,
      nome: nomes.get(bairroId) ?? 'Bairro sem nome',
      terrenoM2: medianaDe(tipos.get('Terreno')),
      casaM2,
      apartamentoM2,
      nTerreno: tipos.get('Terreno')?.length ?? 0,
      nCasa: tipos.get('Casa')?.length ?? 0,
      nApartamento: tipos.get('Apartamento')?.length ?? 0,
      vendaSobreCub: venda != null && usado && usado.valorM2 > 0 ? venda / usado.valorM2 : null,
      cubCodigo: usado?.codigo || null,
    });
  }
  return linhas.sort((a, b) => (b.apartamentoM2 ?? b.casaM2 ?? 0) - (a.apartamentoM2 ?? a.casaM2 ?? 0));
}

// ── Oportunidades ────────────────────────────────────────────────────────────

export interface Oportunidade {
  anuncio: OpuraMarketListing;
  m2: number;
  m2MedianoDoGrupo: number;
  /** 0,25 = 25% abaixo da mediana do grupo. */
  abaixo: number;
  nDoGrupo: number;
  /** Com quem foi comparado, além do bairro e do tipo: "2 dormitórios", "lote 360 a 1.000 m²" ou null. */
  comparadoCom: string | null;
}

/**
 * Acima disto abaixo da mediana do grupo, o preço é mais provável erro de
 * cadastro do que oportunidade (13/12/2026: lote de R$ 1.000 por 4.000 m² em
 * Água Comprida liderava a lista de terrenos). Vai para "conferir preço".
 */
export const LIMITE_DE_PRECO_SUSPEITO = 0.7;

const faixaDeDormitorios = (d: number) => (d >= 4 ? '4 ou mais dormitórios' : d === 1 ? '1 dormitório' : `${d} dormitórios`);

/**
 * Todo anúncio abaixo da mediana do seu grupo. O grupo é o MESMO bairro e tipo;
 * terreno, também a mesma faixa de lote. Casa e apartamento são comparados com
 * os do mesmo número de dormitórios quando esse grupo tem amostra: sem isso, o
 * de 3 dormitórios (R$/m² menor) parecia oportunidade só por ser grande. Anúncio
 * sem bairro não tem com quem comparar e fica de fora.
 */
function abaixoDaMediana(ls: readonly OpuraMarketListing[]): Oportunidade[] {
  const base = new Map<string, OpuraMarketListing[]>();
  const fino = new Map<string, OpuraMarketListing[]>();
  const chaves = new Map<OpuraMarketListing, { base: string; fino: string | null; rotulo: string | null }>();
  const juntar = (m: Map<string, OpuraMarketListing[]>, k: string, l: OpuraMarketListing) => m.set(k, [...(m.get(k) ?? []), l]);
  for (const l of ls) {
    if (!l.neighborhoodId || m2Do(l) == null) continue;
    const tipo = tipoDoPainel(l);
    const lote = l.propertyType === 'Terreno' ? faixaDoLote(areaDo(l)) : null;
    const k = `${l.neighborhoodId}|${tipo}|${lote ?? ''}`;
    juntar(base, k, l);
    const dorm = (tipo === 'Casa' || tipo === 'Apartamento') && l.bedrooms > 0 ? faixaDeDormitorios(l.bedrooms) : null;
    if (dorm) juntar(fino, `${k}|${dorm}`, l);
    chaves.set(l, { base: k, fino: dorm ? `${k}|${dorm}` : null, rotulo: dorm ?? (lote ? `lote ${lote}` : null) });
  }
  const medianas = new Map<string, number>();
  const medianaDo = (k: string, g: OpuraMarketListing[]) => {
    if (!medianas.has(k)) medianas.set(k, mediana(g.map(l => m2Do(l)!))!);
    return medianas.get(k)!;
  };
  const saida: Oportunidade[] = [];
  for (const [l, c] of chaves) {
    const gFino = c.fino ? fino.get(c.fino)! : null;
    const usarFino = gFino != null && gFino.length >= AMOSTRA_MINIMA;
    const g = usarFino ? gFino : base.get(c.base)!;
    if (g.length < AMOSTRA_MINIMA) continue;
    const med = medianaDo(usarFino ? c.fino! : c.base, g);
    const v = m2Do(l)!;
    if (v < med) {
      saida.push({
        anuncio: l, m2: v, m2MedianoDoGrupo: med, abaixo: 1 - v / med, nDoGrupo: g.length,
        comparadoCom: usarFino ? c.rotulo : l.propertyType === 'Terreno' ? c.rotulo : null,
      });
    }
  }
  return saida.sort((a, b) => b.abaixo - a.abaixo);
}

/** Os mais abaixo da mediana do grupo, até LIMITE_DE_PRECO_SUSPEITO (acima disso, `precosSuspeitos`). */
export function oportunidades(ls: readonly OpuraMarketListing[], limite = 10): Oportunidade[] {
  return abaixoDaMediana(ls).filter(o => o.abaixo <= LIMITE_DE_PRECO_SUSPEITO).slice(0, limite);
}

/** Abaixo da mediana do grupo em mais de LIMITE_DE_PRECO_SUSPEITO: conferir o preço na fonte. */
export function precosSuspeitos(ls: readonly OpuraMarketListing[]): Oportunidade[] {
  return abaixoDaMediana(ls).filter(o => o.abaixo > LIMITE_DE_PRECO_SUSPEITO);
}

// ── Tempo no ar ──────────────────────────────────────────────────────────────

export interface FaixaDeTempo extends Faixa { acimaDoLimiar: boolean }

/** Faixas de dias desde a publicação na fonte; só quem publica a data entra. */
export const FAIXAS_DE_TEMPO: readonly (readonly [string, number, number])[] = [
  ['até 30 dias', 0, 30],
  ['31 a 90 dias', 31, 90],
  ['91 a 180 dias', 91, 180],
  ['181 a 365 dias', 181, 365],
  ['mais de 1 ano', 366, Infinity],
];

export function tempoNoAr(ls: readonly OpuraMarketListing[], agora: Date): FaixaDeTempo[] {
  const faixas = FAIXAS_DE_TEMPO;
  const dias = numeros(ls.map(l => diasDesdeAPublicacao(l, agora)));
  if (dias.length === 0) return [];
  return faixas.map(([rotulo, de, ate]) => ({
    rotulo,
    n: dias.filter(d => d >= de && d <= ate).length,
    acimaDoLimiar: de > LIMIAR_DIAS_NO_AR,
  }));
}

// ── Velocidade (aproximada) ──────────────────────────────────────────────────

export interface Velocidade {
  meses: { rotulo: string; n: number }[];
  /** Média de saídas por mês nos meses medidos. */
  mediaMensal: number;
  /** Saídas do mês ÷ oferta ativa — o "VSO" aproximado. */
  vsoMensal: number | null;
  /** Oferta ativa ÷ saídas por mês. */
  mesesDeEstoque: number | null;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Saídas do ar por mês nos últimos `nMeses` (o mês corrente incluído) e a
 * velocidade que elas sugerem. "Saiu do ar" não é "vendeu": o anúncio pode ter
 * sido retirado. Sem nenhuma saída no período devolve null (não medido, não zero).
 */
export function velocidade(ativos: number, saidas: readonly OpuraMarketListing[], agora: Date, nMeses = 6): Velocidade | null {
  const meses = Array.from({ length: nMeses }, (_, i) => {
    const d = new Date(agora.getFullYear(), agora.getMonth() - (nMeses - 1 - i), 1);
    const rotulo = i === 0 || d.getMonth() === 0 ? `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}` : MESES[d.getMonth()];
    return { ano: d.getFullYear(), mes: d.getMonth(), rotulo, n: 0 };
  });
  for (const l of saidas) {
    if (!l.removedAt) continue;
    const d = new Date(l.removedAt);
    const m = meses.find(x => x.ano === d.getFullYear() && x.mes === d.getMonth());
    if (m) m.n++;
  }
  const total = meses.reduce((s, m) => s + m.n, 0);
  if (total === 0) return null;
  const mediaMensal = total / nMeses;
  return {
    meses: meses.map(({ rotulo, n }) => ({ rotulo, n })),
    mediaMensal,
    vsoMensal: ativos > 0 ? mediaMensal / ativos : null,
    mesesDeEstoque: mediaMensal > 0 ? ativos / mediaMensal : null,
  };
}

// ── Histórico de preço (opura_market_price_history) ──────────────────────────

const rotuloDoMes = (ano: number, mes: number, comAno: boolean) => (comAno ? `${MESES[mes]}/${String(ano).slice(2)}` : MESES[mes]);

/** Fotos de preço por anúncio, da mais antiga à mais nova (só dos anúncios dados). */
function fotosPorAnuncio(ls: readonly OpuraMarketListing[], fotos: readonly PrecoObservado[]): Map<string, PrecoObservado[]> {
  const ids = new Set(ls.map(l => l.id));
  const por = new Map<string, PrecoObservado[]>();
  for (const f of fotos) {
    if (!ids.has(f.listingId)) continue;
    por.set(f.listingId, [...(por.get(f.listingId) ?? []), f]);
  }
  for (const g of por.values()) g.sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt) || a.id - b.id);
  return por;
}

export interface ReducaoDePreco { anuncio: OpuraMarketListing; anterior: number; atual: number; queda: number; quando: string }
export interface Reducoes {
  /** Anúncios do recorte com ao menos uma foto de preço. */
  acompanhados: number;
  /** Anúncios cujo preço mudou desde que o histórico começou. */
  mudaram: number;
  subiram: number;
  reduziram: number;
  /** Mediana da queda (fração positiva) entre os que reduziram; null com menos de AMOSTRA_MINIMA. */
  quedaMediana: number | null;
  /** As maiores quedas, da maior para a menor. */
  maiores: ReducaoDePreco[];
}

/**
 * Redução do preço anunciado (o "desconto" que o FipeZap mede): para cada
 * anúncio, o preço atual contra o preço anterior no histórico. Só existe a
 * partir do histórico: antes dele o preço anterior não foi guardado.
 */
export function reducoesDePreco(ls: readonly OpuraMarketListing[], fotos: readonly PrecoObservado[], limite = 10): Reducoes {
  const por = fotosPorAnuncio(ls, fotos);
  const doId = new Map(ls.map(l => [l.id, l]));
  const quedas: ReducaoDePreco[] = [];
  let mudaram = 0;
  let subiram = 0;
  for (const [id, g] of por) {
    if (g.length < 2) continue;
    const anterior = g[g.length - 2].price;
    const atual = g[g.length - 1].price;
    if (!(anterior > 0) || atual === anterior) continue;
    mudaram++;
    if (atual > anterior) { subiram++; continue; }
    quedas.push({ anuncio: doId.get(id)!, anterior, atual, queda: (anterior - atual) / anterior, quando: g[g.length - 1].observedAt });
  }
  quedas.sort((a, b) => b.queda - a.queda);
  return {
    acompanhados: por.size,
    mudaram,
    subiram,
    reduziram: quedas.length,
    quedaMediana: quedas.length >= AMOSTRA_MINIMA ? mediana(quedas.map(q => q.queda)) : null,
    maiores: quedas.slice(0, limite),
  };
}

export interface MesDoHistorico { rotulo: string; n: number; m2Mediano: number | null; variacao: number | null }

/**
 * R$/m² mediano de cada mês, do primeiro mês do histórico até o atual. Em cada
 * mês entra o anúncio que já tinha sido capturado e ainda não tinha saído do ar,
 * com o último preço visto até o fim do mês. Antes da primeira foto não há
 * preço: a série começa ali, sem inventar meses. `variacao` compara com o mês
 * anterior que tem número; mês com menos de AMOSTRA_MINIMA anúncios fica sem número.
 */
export function variacaoMensal(ls: readonly OpuraMarketListing[], fotos: readonly PrecoObservado[], agora: Date): MesDoHistorico[] {
  const por = fotosPorAnuncio(ls, fotos);
  // Datas comparadas em milissegundos: o banco devolve "+00:00" e o JS ".000Z".
  const t = (iso: string) => Date.parse(iso);
  const primeira = Math.min(...[...por.values()].map(g => t(g[0].observedAt)));
  if (!Number.isFinite(primeira)) return [];
  const inicio = new Date(primeira);
  const meses: MesDoHistorico[] = [];
  let ultimo: number | null = null;
  for (let d = new Date(inicio.getFullYear(), inicio.getMonth(), 1); d <= agora; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const comeco = d.getTime();
    const fim = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    const m2: number[] = [];
    for (const l of ls) {
      if (t(l.capturedAt) >= fim || (l.removedAt && t(l.removedAt) < comeco)) continue;
      const g = por.get(l.id);
      if (!g) continue;
      let vigente: PrecoObservado | null = null;
      for (const f of g) if (t(f.observedAt) < fim) vigente = f;
      if (vigente?.pricePerM2 && vigente.pricePerM2 > 0) m2.push(vigente.pricePerM2);
    }
    const valor = m2.length >= AMOSTRA_MINIMA ? mediana(m2) : null;
    meses.push({
      rotulo: rotuloDoMes(d.getFullYear(), d.getMonth(), meses.length === 0 || d.getMonth() === 0),
      n: m2.length,
      m2Mediano: valor,
      variacao: valor != null && ultimo != null ? valor / ultimo - 1 : null,
    });
    if (valor != null) ultimo = valor;
  }
  return meses;
}

// ── Fontes e comodidades ─────────────────────────────────────────────────────

export interface LinhaDeFonte { fonte: string; n: number; m2Mediano: number | null }

export function porFonte(ls: readonly OpuraMarketListing[]): LinhaDeFonte[] {
  const grupos = new Map<string, OpuraMarketListing[]>();
  for (const l of ls) grupos.set(l.source || 'Sem fonte', [...(grupos.get(l.source || 'Sem fonte') ?? []), l]);
  return [...grupos].map(([fonte, g]) => {
    const m2 = numeros(g.map(m2Do));
    return { fonte, n: g.length, m2Mediano: m2.length >= AMOSTRA_MINIMA ? mediana(m2) : null };
  }).sort((a, b) => b.n - a.n);
}

export function comodidadesMaisFrequentes(ls: readonly OpuraMarketListing[], limite = 10): { base: number; linhas: Faixa[] } {
  const contagem = new Map<string, number>();
  let base = 0;
  for (const l of ls) {
    if (!l.amenities?.length) continue;
    base++;
    for (const c of new Set(l.amenities)) contagem.set(c, (contagem.get(c) ?? 0) + 1);
  }
  const linhas = [...contagem].map(([rotulo, n]) => ({ rotulo, n }))
    .sort((a, b) => b.n - a.n || a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
    .slice(0, limite);
  return { base, linhas };
}

// ── Qualidade dos dados ──────────────────────────────────────────────────────

export interface QualidadeDosDados {
  total: number;
  semBairro: number;
  semM2: number;
  semPadrao: number;
  /** Casa e apartamento sem dormitório informado (terreno não tem). */
  semDormitorios: number;
  semDataNaFonte: number;
  /** Preço escondido no site; o valor veio dos dados da página e entra nas contas. */
  precoOculto: number;
  /** Cópias idênticas a remover (o anúncio original de cada grupo não conta). */
  copiasRepetidas: number;
}

export function qualidadeDosDados(ls: readonly OpuraMarketListing[]): QualidadeDosDados {
  return {
    total: ls.length,
    semBairro: ls.filter(l => !l.neighborhoodId).length,
    semM2: ls.filter(l => m2Do(l) == null).length,
    semPadrao: ls.filter(l => !l.constructionStandard).length,
    semDormitorios: ls.filter(l => (l.propertyType === 'Casa' || l.propertyType === 'Apartamento') && !(l.bedrooms > 0)).length,
    semDataNaFonte: ls.filter(l => !l.publishedAt).length,
    precoOculto: ls.filter(l => l.precoOcultoNaFonte).length,
    copiasRepetidas: anunciosRepetidos(ls).reduce((s, g) => s + g.remover.length, 0),
  };
}

// ── Anúncios repetidos ───────────────────────────────────────────────────────

export interface GrupoRepetido {
  /** A cópia que fica: a que já tem bairro, depois a que tem posição, depois a mais antiga. */
  manter: OpuraMarketListing;
  remover: OpuraMarketListing[];
}

/**
 * Cópias idênticas do mesmo anúncio na mesma fonte (`chaveDeRepeticao`, a mesma
 * que a importação de planilha usa para pular a linha que já existe). Imóveis
 * parecidos com link ou descrição diferentes (unidades do mesmo prédio, lotes do
 * mesmo loteamento) NÃO são cópia.
 */
export function anunciosRepetidos(ls: readonly OpuraMarketListing[]): GrupoRepetido[] {
  const grupos = new Map<string, OpuraMarketListing[]>();
  for (const l of ls) {
    const chave = chaveDeRepeticao(l);
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  const pontos = (l: OpuraMarketListing) => (l.neighborhoodId ? 2 : 0) + (l.latitude != null ? 1 : 0);
  return [...grupos.values()]
    .filter(g => g.length > 1)
    .map(g => {
      const ordem = [...g].sort((a, b) => pontos(b) - pontos(a) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
      return { manter: ordem[0], remover: ordem.slice(1) };
    });
}

/**
 * O que apagar de cada grupo. Cópia monitorada como concorrente num estudo não
 * pode ser apagada (o banco recusa), então ela é a que fica; se houver mais de
 * uma monitorada no grupo, todas ficam.
 */
export function idsParaRemover(grupos: readonly GrupoRepetido[], monitorados: ReadonlySet<string>): string[] {
  const ids: string[] = [];
  for (const g of grupos) {
    const todos = [g.manter, ...g.remover];
    const usados = todos.filter(l => monitorados.has(l.id));
    const ficam = new Set(usados.length > 0 ? usados.map(l => l.id) : [g.manter.id]);
    for (const l of todos) if (!ficam.has(l.id)) ids.push(l.id);
  }
  return ids;
}

// ── O painel inteiro de um recorte ──────────────────────────────────────────

/** Quantos meses de saídas do ar o painel lê (o mês corrente incluído). */
export const MESES_DE_SAIDAS = 6;

/** CUB/m² dos três padrões da venda (services/cubService.ts); falta = sem CUB daquele padrão. */
export type CubsDoPainel = Partial<Record<'R8-B' | 'R8-N' | 'R8-A', Pick<CubDoPadrao, 'valorM2' | 'referencia'>>>;

/**
 * Os dados de uma praça que o Painel do mercado lê. Os mesmos alimentam as
 * leituras do estudo de viabilidade (utils/opuraMarketLeituras.ts), para os
 * números baterem nas duas telas.
 */
export interface DadosDoPainel {
  /** Anúncios ativos da praça (já recortados pela fonte, quando a tela tem esse filtro). */
  listings: readonly OpuraMarketListing[];
  nomes: ReadonlyMap<string, string>;
  /** Regras da Praça da organização (null = nenhuma salva: vale a régua padrão no apartamento). */
  cityConfig: Pick<OpuraMarketCityConfig, 'rules' | 'rulesCasa'> | null;
  /** Saídas do ar dos últimos MESES_DE_SAIDAS meses; null = ainda não lidas (a velocidade fica sem número). */
  saidas: readonly OpuraMarketListing[] | null;
  /** Histórico de preço (vazio enquanto não lido). */
  fotos: readonly PrecoObservado[];
  cubs: CubsDoPainel;
  agora: Date;
}

/** O recorte escolhido no topo do painel. */
export interface RecorteDoPainel {
  tipo: string;
  padrao: string;
  bairroId: string;
}

/**
 * Todas as séries do Painel do mercado para um recorte. Regras de recorte que
 * valem aqui e em nenhum outro lugar:
 * - "Todos os tipos": o que é R$/m² vira "por tipo" (terreno ≈ R$ 320, apartamento ≈ R$ 5.700);
 * - a régua do tipo (Padrão pela régua) não segue o filtro de padrão: o padrão ali é o do preço;
 * - a viabilidade cruza os tipos: o terreno não segue o padrão construtivo escolhido;
 * - o R$/m² mês a mês conta também quem saiu do ar depois do mês.
 */
export function calcularPainel(d: DadosDoPainel, rc: RecorteDoPainel) {
  const reguaApto = reguaDoTipo('Apartamento', d.cityConfig);
  const reguaCasa = reguaDoTipo('Casa', d.cityConfig);
  const reguas = [reguaApto, reguaCasa].filter((r): r is ReguaDoTipo => r != null);
  const filtros: FiltrosDoPainel = { ...rc, reguas };
  const recorte = filtrarParaPainel(d.listings, filtros);
  const r = resumo(recorte, d.agora);
  const todosOsTipos = rc.tipo === TODOS;
  const ehTerreno = rc.tipo === 'Terreno';

  // CUB: com um padrão escolhido, o dele; em "Todos os padrões", cada bairro usa o
  // do padrão em que o R$/m² de venda dele cai na régua da praça.
  const codigoCub = codigoDoCub(rc.padrao);
  const cub = d.cubs[codigoCub] ?? null;
  const cubDaVenda: CubDaVenda = (vendaM2, tipoDaVenda) => {
    const regua = tipoDaVenda === 'Apartamento' ? reguaApto : reguaCasa;
    const codigo = regua ? codigoDoCub(faixaDaRegua(vendaM2, regua.regras).standard) : 'R8-N';
    const c = d.cubs[codigo];
    return c ? { codigo, valorM2: c.valorM2 } : null;
  };

  const reguaDoRecorte = rc.tipo === 'Apartamento' ? reguaApto : rc.tipo === 'Casa' ? reguaCasa : null;
  const saidasDoRecorte = d.saidas ? filtrarParaPainel(d.saidas, filtros) : null;
  const produto = todosOsTipos ? produtoPorTipo(recorte) : ehTerreno ? produtoPorAreaDeTerreno(recorte) : produtoPorDormitorios(recorte);

  return {
    reguaApto, reguaCasa, reguas, reguaDoRecorte,
    recorte, r, todosOsTipos, ehTerreno, codigoCub, cub,
    bairros: porBairro(recorte, d.nomes),
    oferta: todosOsTipos ? ofertaPorBairro(recorte, d.nomes) : [],
    faixas: faixasDePreco(recorte),
    produto,
    /** Tipologias sugeridas: a regra do padrão em que cai o R$/m² mediano do apartamento. */
    regraDoProduto: rc.tipo === 'Apartamento' && reguaApto && r.m2Mediano != null ? faixaDaRegua(r.m2Mediano, reguaApto.regras) : null,
    porRegua: reguaDoRecorte ? porFaixaDaRegua(filtrarParaPainel(d.listings, { ...filtros, padrao: TODOS }), reguaDoRecorte, d.agora) : null,
    viabilidade: viabilidadePorBairro(
      d.listings.filter(l =>
        (rc.bairroId === TODOS || l.neighborhoodId === rc.bairroId)
        && (l.propertyType === 'Terreno' || rc.padrao === TODOS
          || (rc.padrao === SEM_PADRAO ? !padraoEfetivo(l, reguas) : padraoEfetivo(l, reguas) === rc.padrao))),
      d.nomes, rc.padrao === TODOS ? cubDaVenda : cub?.valorM2 ?? null,
    ),
    oportunidades: oportunidades(recorte),
    suspeitos: precosSuspeitos(recorte),
    tempo: tempoNoAr(recorte, d.agora),
    velocidade: saidasDoRecorte ? velocidade(recorte.length, saidasDoRecorte, d.agora, MESES_DE_SAIDAS) : null,
    reducoes: reducoesDePreco(recorte, d.fotos),
    meses: variacaoMensal([...recorte, ...(saidasDoRecorte ?? [])], d.fotos, d.agora),
    fontes: porFonte(recorte),
    comodidades: comodidadesMaisFrequentes(recorte),
    qualidade: qualidadeDosDados(recorte),
    foraDaFaixa: padraoForaDaFaixa(recorte, reguas),
    repetidos: anunciosRepetidos(recorte),
  };
}

export type CalculoDoPainel = ReturnType<typeof calcularPainel>;
