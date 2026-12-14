/**
 * DE QUAL TORRE É ESTA PEÇA (14/12/2026).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md (F0.5). Decisão do usuário ("os dois"): no
 * pavimento de UMA torre, a peça é dela; no pavimento COMPARTILHADO — torres coladas desenhadas juntas, caso real
 * Garden com 0 m entre as torres — a torre sai da unidade e, para parede e área comum, do contorno de cada torre
 * (`empreendimento_towers.contorno_na_planta`, nas coordenadas do desenho).
 *
 * Ordem — a primeira que responde vale:
 *   1. PAVIMENTO  o pavimento é de uma torre só (`andares_na_planta`);
 *   2. UNIDADE    a peça está numa unidade ligada ao Comercial (`blueprint_unidade_chave` → torre);
 *   3. CONTORNO   o ponto da peça está no contorno de uma torre (ou perto da borda dela, dentro da tolerância);
 *   4. DIVISA     a peça está na borda de DUAS ou mais torres — a parede entre torres coladas: dividida em partes
 *                 iguais (cada torre leva a sua fração; a soma continua sendo a peça inteira);
 *   5. SEM_TORRE  nada disso: área comum ou externa — o levantamento a mostra como "Sem torre".
 *
 * Unidade e contorno que discordam viram PENDÊNCIA (vale a unidade: é o vínculo com o Comercial, e o contorno pode
 * estar velho — no Garden ele veio de uma massa antiga e não bate com o desenho).
 *
 * Puro: quem monta o contexto é o levantamento (F1).
 */
import { pointInPolygon, projecaoNoSegmento, type Point } from './blueprintKernel';
import { torresDaSituacao, type SituacaoDoPavimento } from './blueprintAndaresNaPlanta';

export interface ContextoDasTorres {
  /** De qual torre é o pavimento (uid). */
  situacaoDoPavimento: (levelUid: string) => SituacaoDoPavimento;
  /** A torre da unidade do prédio (chave de `unidadesDoPredio`), pela ligação com o Comercial; null = não ligada. */
  torreDaUnidade: (chaveDaUnidade: string) => string | null;
  /** O contorno de cada torre, em mm, nas coordenadas do desenho. Torre sem contorno não entra. */
  contornos: ReadonlyMap<string, readonly Point[]>;
}

export interface PecaParaTorre {
  levelUid: string;
  /** A unidade do prédio em que a peça está (ambiente da unidade); null/ausente = nenhuma. */
  unidade?: string | null;
  /** O ponto que representa a peça: o meio da parede, o ponto interno do ambiente, o centro da abertura. */
  ponto: Point;
  /**
   * Quanto o ponto pode estar fora do contorno e ainda contar como dele — para a parede, metade da espessura: o eixo
   * da parede da fachada fica a meia espessura da face que o contorno segue. Padrão 0.
   */
  toleranciaMm?: number;
}

export type MotivoDaTorre = 'PAVIMENTO' | 'UNIDADE' | 'CONTORNO' | 'DIVISA' | 'SEM_TORRE';

export interface TorreDaPeca {
  /** As torres e a fração de cada uma (soma 1). Vazio = sem torre. */
  partes: { torreId: string; fracao: number }[];
  motivo: MotivoDaTorre;
  /** Unidade e contorno discordam: a torre da unidade venceu, e a tela avisa. */
  conflito?: { torreDaUnidade: string; torresDoContorno: string[] };
}

const SEM: TorreDaPeca = { partes: [], motivo: 'SEM_TORRE' };

/** Distância do ponto à borda do anel, em mm. */
function distanciaABorda(anel: readonly Point[], p: Point): number {
  let min = Infinity;
  for (let i = 0; i < anel.length; i++) {
    const proj = projecaoNoSegmento(p, anel[i], anel[(i + 1) % anel.length]);
    if (proj) min = Math.min(min, Math.hypot(proj.ponto.x - p.x, proj.ponto.y - p.y));
  }
  return min;
}

/**
 * As torres cujo contorno pega o ponto. Dentro de duas (borda comum) ou perto da borda de duas = divisa.
 * `candidatas` restringe às torres do pavimento compartilhado (null = todas as que têm contorno).
 */
export function torresDoContorno(contornos: ReadonlyMap<string, readonly Point[]>, p: Point, toleranciaMm: number, candidatas: readonly string[] | null): string[] {
  const out: string[] = [];
  for (const [torreId, anel] of contornos) {
    if (candidatas && !candidatas.includes(torreId)) continue;
    if (anel.length < 3) continue;
    if (pointInPolygon([...anel], p) || (toleranciaMm > 0 && distanciaABorda(anel, p) <= toleranciaMm)) out.push(torreId);
  }
  return out.sort();
}

export function torreDaPeca(peca: PecaParaTorre, ctx: ContextoDasTorres): TorreDaPeca {
  const sit = ctx.situacaoDoPavimento(peca.levelUid);
  // 1. Pavimento de uma torre só.
  if (sit.tipo === 'TORRE') return { partes: [{ torreId: sit.torreId, fracao: 1 }], motivo: 'PAVIMENTO' };

  // Num pavimento compartilhado, só as torres dele concorrem; solto, qualquer torre com contorno.
  const candidatas = sit.tipo === 'COMPARTILHADO' ? torresDaSituacao(sit) : null;
  const doContorno = torresDoContorno(ctx.contornos, peca.ponto, Math.max(0, peca.toleranciaMm ?? 0), candidatas);

  // 2. A unidade ligada ao Comercial.
  const daUnidade = peca.unidade ? ctx.torreDaUnidade(peca.unidade) : null;
  if (daUnidade && (!candidatas || candidatas.includes(daUnidade))) {
    const conflito = doContorno.length > 0 && !doContorno.includes(daUnidade) ? { torreDaUnidade: daUnidade, torresDoContorno: doContorno } : undefined;
    return { partes: [{ torreId: daUnidade, fracao: 1 }], motivo: 'UNIDADE', ...(conflito ? { conflito } : {}) };
  }

  // 3 e 4. O contorno: uma torre, ou a divisa entre várias.
  if (doContorno.length === 1) return { partes: [{ torreId: doContorno[0], fracao: 1 }], motivo: 'CONTORNO' };
  if (doContorno.length > 1) return { partes: doContorno.map((torreId) => ({ torreId, fracao: 1 / doContorno.length })), motivo: 'DIVISA' };

  // 5.
  return SEM;
}
