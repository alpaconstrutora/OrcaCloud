/**
 * GUARDA-CORPO POR PEÇAS (10/12/2026, kernel 0.119.0 — `docs/planos/2026-12-10-guarda-corpo-pecas.md`): a CONTA ÚNICA.
 *
 * A peça guarda a lista (`GuardaCorpo.pecas`); daqui sai onde cada peça está — sólidos em planta com faixa de altura —
 * e quanto ela mede. Planta, 3D e orçamento leem desta conta (e fachada, corte, PDF e DXF na entrega 2): peça nova que
 * o usuário inclua aparece em todas as vistas sem código novo.
 *
 * O percurso é o DESENHADO (`pontosDesenhadosDoGuardaCorpo`): a ponta presa no T da fachada para na face da parede, e
 * é até ali que o corrimão existe e se compra.
 */
import type { AlturaDaPeca, ArranjoDePeca, GuardaCorpo, MaterialDeGuardaCorpo, PecaDoGuardaCorpo, Point, TipoDeGuardaCorpo } from './blueprintKernel';
import { pontosDesenhadosDoGuardaCorpo, type ParedeDaLinha } from './blueprintGuardaCorpoNaParede';

/** Uma peça (ou um trecho dela) no espaço: caixa em planta com faixa de altura acima do piso do pavimento. */
export interface SolidoDaPeca {
  pecaId: string;
  arranjo: ArranjoDePeca;
  /** Trecho da polilinha desenhada (1 = primeiro). */
  trecho: number;
  /** Centro em planta, mm. */
  centro: Point;
  /** Unitário ao longo do trecho. */
  direcao: Point;
  /** Ao longo × transversal, mm. */
  comprimentoMm: number;
  larguraMm: number;
  zMinMm: number;
  zMaxMm: number;
}

/** A altura acima do piso do pavimento: PISO conta de baixo, TOPO conta para baixo a partir da altura do guarda-corpo. */
export function alturaResolvida(a: AlturaDaPeca, alturaDoGuardaCorpoMm: number): number {
  return a.ref === 'PISO' ? a.mm : alturaDoGuardaCorpoMm - a.mm;
}

/** 0 ≤ de < ate ≤ altura. Fora disso a peça não tem tamanho com a altura atual: não desenha nem orça. */
export function pecaTemTamanho(p: PecaDoGuardaCorpo, alturaMm: number): boolean {
  const de = alturaResolvida(p.de, alturaMm);
  const ate = alturaResolvida(p.ate, alturaMm);
  return de >= 0 && de < ate && ate <= alturaMm;
}

export function solidosDoGuardaCorpo(g: GuardaCorpo, paredes: readonly ParedeDaLinha[]): SolidoDaPeca[] {
  if (!g.pecas?.length) return [];
  const pontos = pontosDesenhadosDoGuardaCorpo(g.pontos, paredes);
  // Trechos de menos de 1 mm são ruído de clique duplo (como em `paineisDaPolilinha`).
  const trechos: { n: number; a: Point; b: Point; L: number; u: Point }[] = [];
  for (let i = 1; i < pontos.length; i++) {
    const a = pontos[i - 1];
    const b = pontos[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) continue;
    trechos.push({ n: i, a, b, L, u: { x: (b.x - a.x) / L, y: (b.y - a.y) / L } });
  }
  if (trechos.length === 0) return [];

  const saida: SolidoDaPeca[] = [];
  for (const p of g.pecas) {
    if (!pecaTemTamanho(p, g.alturaMm)) continue;
    const z = { zMinMm: alturaResolvida(p.de, g.alturaMm), zMaxMm: alturaResolvida(p.ate, g.alturaMm) };
    if (p.arranjo !== 'REPETIDA') {
      for (const t of trechos) {
        saida.push({ pecaId: p.id, arranjo: p.arranjo, trecho: t.n, centro: { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 }, direcao: t.u, comprimentoMm: t.L, larguraMm: p.larguraMm, ...z });
      }
      continue;
    }
    // REPETIDA: uma em cada vértice (pontas e cantos, uma vez só) e, em cada trecho, nas divisões internas de
    // n = ceil(L / espaçamento) vãos iguais. No vértice, alinhada ao trecho que chega; na primeira ponta, ao primeiro.
    const espacamento = p.espacamentoMm ?? Number.POSITIVE_INFINITY;
    const comprimentoMm = p.comprimentoMm ?? p.larguraMm;
    const una = (t: (typeof trechos)[number], centro: Point) => saida.push({ pecaId: p.id, arranjo: p.arranjo, trecho: t.n, centro, direcao: t.u, comprimentoMm, larguraMm: p.larguraMm, ...z });
    una(trechos[0], { ...trechos[0].a });
    for (const t of trechos) {
      const n = Math.max(1, Math.ceil(t.L / espacamento));
      for (let k = 1; k < n; k++) una(t, { x: t.a.x + (t.b.x - t.a.x) * (k / n), y: t.a.y + (t.b.y - t.a.y) * (k / n) });
      una(t, { ...t.b });
    }
  }
  return saida;
}

export interface MedidaDaPeca {
  comprimentoM: number;
  areaM2: number;
  unidades: number;
}

/**
 * Quanto cada peça mede, por `pecaId`: Contínua em m (Σ trechos), Painel em m² BRUTA (trecho × altura, sem descontar
 * montantes — como a área de hoje), Repetida em un. Toda peça também tem `unidades` (trechos, na Contínua e no Painel),
 * para item cotado por unidade. Peça sem tamanho mede zero.
 */
export function medidasDasPecas(g: GuardaCorpo, paredes: readonly ParedeDaLinha[]): Map<string, MedidaDaPeca> {
  const saida = new Map<string, MedidaDaPeca>((g.pecas ?? []).map((p) => [p.id, { comprimentoM: 0, areaM2: 0, unidades: 0 }]));
  for (const s of solidosDoGuardaCorpo(g, paredes)) {
    const m = saida.get(s.pecaId)!;
    m.unidades += 1;
    if (s.arranjo === 'REPETIDA') continue;
    m.comprimentoM += s.comprimentoMm / 1000;
    m.areaM2 += (s.comprimentoMm * (s.zMaxMm - s.zMinMm)) / 1e6;
  }
  return saida;
}

// ─── Peças padrão (valores do spec — chamada do projeto, editáveis na peça) ──────────────────────────────────────────

type Modelo = Omit<PecaDoGuardaCorpo, 'id'>;
const P = (mm: number): AlturaDaPeca => ({ ref: 'PISO', mm });
const T = (mm: number): AlturaDaPeca => ({ ref: 'TOPO', mm });
const continua = (nome: string, de: AlturaDaPeca, ate: AlturaDaPeca, larguraMm: number): Modelo => ({ nome, arranjo: 'CONTINUA', de, ate, larguraMm });
const painel = (nome: string, de: AlturaDaPeca, ate: AlturaDaPeca, larguraMm: number): Modelo => ({ nome, arranjo: 'PAINEL', de, ate, larguraMm });
const repetida = (nome: string, de: AlturaDaPeca, ate: AlturaDaPeca, larguraMm: number, comprimentoMm: number, espacamentoMm: number): Modelo => ({
  nome,
  arranjo: 'REPETIDA',
  de,
  ate,
  larguraMm,
  comprimentoMm,
  espacamentoMm,
});

/** A espessura da mureta quando a peça não tem a sua. */
const ESPESSURA_DA_MURETA_MM = 150;

/**
 * A lista padrão do tipo de vedação (tabela "Peças padrão" do spec). As peças que não cabem na altura dada ficam de
 * fora; os ids saem em sequência (`p1…pn`).
 */
export function pecasPadrao(tipo: TipoDeGuardaCorpo, vedacao: MaterialDeGuardaCorpo, alturaMm: number, espessuraMm?: number): PecaDoGuardaCorpo[] {
  let modelos: Modelo[];
  if (tipo === 'CORRIMAO') {
    modelos = [continua('Corrimão', T(40), T(0), 40), repetida('Suporte', P(0), T(40), 20, 20, 1000)];
  } else {
    switch (vedacao) {
      case 'VIDRO':
        modelos = [continua('Corrimão', T(40), T(0), 50), painel('Vidro', P(100), T(40), 10), continua('Perfil de base', P(0), P(100), 40)];
        break;
      case 'METALICO':
        modelos = [continua('Corrimão', T(50), T(0), 50), continua('Travessa inferior', P(80), P(120), 30), repetida('Montante', P(0), T(50), 50, 50, 1500), repetida('Balaústre', P(120), T(50), 20, 20, 120)];
        break;
      case 'INOX':
        modelos = [continua('Corrimão', T(50), T(0), 50), continua('Travessa', P(350), P(380), 20), continua('Travessa', P(700), P(730), 20), repetida('Montante', P(0), T(50), 40, 40, 1200)];
        break;
      case 'MADEIRA':
        modelos = [continua('Corrimão', T(60), T(0), 80), continua('Rodapé', P(0), P(150), 30), repetida('Montante', P(0), T(60), 80, 80, 1200), repetida('Balaústre', P(150), T(60), 30, 30, 120)];
        break;
      case 'ALVENARIA': {
        const e = espessuraMm ?? ESPESSURA_DA_MURETA_MM;
        modelos = [painel('Mureta', P(0), T(30), e), continua('Chapim', T(30), T(0), e + 50)];
        break;
      }
    }
  }
  return modelos
    .filter((m) => pecaTemTamanho({ ...m, id: '' }, alturaMm))
    .map((m, i) => ({ id: `p${i + 1}`, ...m }));
}
