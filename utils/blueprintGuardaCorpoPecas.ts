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
import { ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM } from './blueprintKernel';
import type { AlturaDaPeca, ArranjoDePeca, GuardaCorpo, HachuraDaCamada, MaterialDeGuardaCorpo, PecaDoGuardaCorpo, Point, TipoDeGuardaCorpo } from './blueprintKernel';
import { pontosDesenhadosDoGuardaCorpo, type ParedeDaLinha } from './blueprintGuardaCorpoNaParede';
import type { Segmento } from './blueprintHumanizada';
import { hachuraDoMaterial, opacidadeDoMaterial, type Material } from './blueprintMateriais';
import { linhasDoPadrao } from './blueprintPadroes';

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

/**
 * Planta e 3D desenham o guarda-corpo POR PEÇAS? Só com ao menos uma peça com tamanho na altura atual: a lista toda sem
 * tamanho (rodapé até 150 com a altura baixada para 100) volta ao desenho simples — o guarda-corpo nunca some nem
 * deixa de ser clicável (revisão final, 10/12/2026). O orçamento por peça segue sem linha para elas.
 */
export function desenhaPorPecas(g: Pick<GuardaCorpo, 'pecas' | 'alturaMm'>): boolean {
  return !!g.pecas?.some((p) => pecaTemTamanho(p, g.alturaMm));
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

// ─── Aparência (pela biblioteca, lida na hora de desenhar) ───────────────────────────────────────────────────────────

export interface AparenciaDaPeca {
  /** A cor a usar no 3D: a do material ou o padrão. */
  cor: string;
  opacidade: number;
  hachura: HachuraDaCamada | null;
  /** O código achou um material na biblioteca. */
  doMaterial: boolean;
  /** A cor DECLARADA no material (null sem material ou sem cor) — o 2D só preenche com ela. */
  corDoMaterial: string | null;
}

/** O padrão de hoje, por tipo de vedação: o painel na cor do 3D de antes; perfis e repetidas em metal (madeira na madeira). */
function padraoDaPeca(p: Pick<PecaDoGuardaCorpo, 'arranjo'>, vedacao: MaterialDeGuardaCorpo): { cor: string; opacidade: number } {
  if (p.arranjo === 'PAINEL') {
    if (vedacao === 'VIDRO') return { cor: '#bae6fd', opacidade: 0.4 };
    if (vedacao === 'MADEIRA') return { cor: '#a16207', opacidade: 1 };
    if (vedacao === 'ALVENARIA') return { cor: '#e7e5e4', opacidade: 1 };
    return { cor: '#334155', opacidade: 1 };
  }
  return { cor: vedacao === 'MADEIRA' ? '#a16207' : '#334155', opacidade: 1 };
}

export function aparenciaDaPeca(p: Pick<PecaDoGuardaCorpo, 'arranjo' | 'material'>, vedacao: MaterialDeGuardaCorpo, porCodigo?: ReadonlyMap<string, Material>): AparenciaDaPeca {
  const padrao = padraoDaPeca(p, vedacao);
  const m = p.material && porCodigo ? porCodigo.get(p.material) : undefined;
  if (!m) return { ...padrao, hachura: null, doMaterial: false, corDoMaterial: null };
  return { cor: m.cor ?? padrao.cor, opacidade: opacidadeDoMaterial(m) ?? padrao.opacidade, hachura: hachuraDoMaterial(m), doMaterial: true, corDoMaterial: m.cor ?? null };
}

// ─── Pegadas na planta (a peça vista de cima) ─────────────────────────────────────────────────────────────────────────

export interface PegadaDaPeca {
  pecaId: string;
  /** Polígono em planta, mm. */
  contorno: Point[];
  /** A cor do material; null sem material (só contorno, como a fachada da esquadria). */
  preenchimento: string | null;
  /** A hachura do material recortada no contorno. */
  linhas: Segmento[];
  zMaxMm: number;
}

/** Abaixo disto o canto é quase uma volta: a meia-esquadria iria ao infinito, e o canto fica chanfrado. */
const COS_MINIMO_DA_MITRA = 0.1;

/** A faixa de largura `w` ao longo da polilinha, com junta em meia-esquadria nos cantos: lado esquerdo e volta pelo direito. */
function faixaDaPolilinha(pontos: readonly Point[], w: number): Point[] {
  const us: Point[] = [];
  for (let i = 1; i < pontos.length; i++) {
    const L = Math.hypot(pontos[i].x - pontos[i - 1].x, pontos[i].y - pontos[i - 1].y);
    us.push({ x: (pontos[i].x - pontos[i - 1].x) / L, y: (pontos[i].y - pontos[i - 1].y) / L });
  }
  const normal = (u: Point): Point => ({ x: -u.y, y: u.x });
  const lado = (s: number): Point[] =>
    pontos.map((p, i) => {
      const n1 = normal(us[Math.max(0, i - 1)]);
      const n2 = normal(us[Math.min(us.length - 1, i)]);
      const soma = { x: n1.x + n2.x, y: n1.y + n2.y };
      const L = Math.hypot(soma.x, soma.y);
      const m = L > 1e-9 ? { x: soma.x / L, y: soma.y / L } : n1;
      const cos = m.x * n1.x + m.y * n1.y;
      const k = (s * w) / 2 / Math.max(cos, COS_MINIMO_DA_MITRA);
      return { x: p.x + m.x * k, y: p.y + m.y * k };
    });
  return [...lado(1), ...lado(-1).reverse()];
}

/**
 * As pegadas das peças na planta, em ordem de topo crescente (a mais alta por cima, como se vê de cima). Contínua e
 * Painel: uma faixa pela polilinha inteira, com meia-esquadria; Repetida: um retângulo por peça.
 */
export function pegadasDoGuardaCorpo(g: GuardaCorpo, paredes: readonly ParedeDaLinha[], porCodigo?: ReadonlyMap<string, Material>): PegadaDaPeca[] {
  if (!g.pecas?.length) return [];
  const solidos = solidosDoGuardaCorpo(g, paredes);
  const pontos = pontosDesenhadosDoGuardaCorpo(g.pontos, paredes).filter((p, i, l) => i === 0 || Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) >= 1);
  const saida: PegadaDaPeca[] = [];
  for (const p of g.pecas) {
    const meus = solidos.filter((s) => s.pecaId === p.id);
    if (meus.length === 0) continue;
    const ap = aparenciaDaPeca(p, g.material, porCodigo);
    const pegada = (contorno: Point[]): PegadaDaPeca => ({
      pecaId: p.id,
      contorno,
      preenchimento: ap.corDoMaterial,
      linhas: ap.hachura ? linhasDoPadrao(ap.hachura, contorno, [], 0) : [],
      zMaxMm: meus[0].zMaxMm,
    });
    if (p.arranjo !== 'REPETIDA') {
      saida.push(pegada(faixaDaPolilinha(pontos, p.larguraMm)));
      continue;
    }
    for (const s of meus) {
      const u = s.direcao;
      const n = { x: -u.y, y: u.x };
      const c = s.comprimentoMm / 2;
      const l = s.larguraMm / 2;
      const canto = (a: number, b: number): Point => ({ x: s.centro.x + u.x * a + n.x * b, y: s.centro.y + u.y * a + n.y * b });
      saida.push(pegada([canto(-c, -l), canto(c, -l), canto(c, l), canto(-c, l)]));
    }
  }
  // Estável: a ordem da lista desempata.
  return saida.map((p, i) => ({ p, i })).sort((a, b) => a.p.zMaxMm - b.p.zMaxMm || a.i - b.i).map((x) => x.p);
}

/**
 * O desenho SIMPLES do guarda-corpo nas saídas (PDF e DXF, entrega 2): o guarda-corpo vira a faixa fechada da
 * espessura dele (a nominal, sem espessura — a do 3D), com meia-esquadria nos cantos; o corrimão, a polilinha aberta.
 * Pelos pontos desenhados, como a tela.
 */
export function tracosSimplesDoGuardaCorpo(g: GuardaCorpo, paredes: readonly ParedeDaLinha[]): { pontos: Point[]; fechado: boolean }[] {
  const pontos = pontosDesenhadosDoGuardaCorpo(g.pontos, paredes).filter((p, i, l) => i === 0 || Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) >= 1);
  if (pontos.length < 2) return [];
  if (g.tipo === 'CORRIMAO') return [{ pontos, fechado: false }];
  return [{ pontos: faixaDaPolilinha(pontos, g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM), fechado: true }];
}
