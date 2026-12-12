/**
 * MOBILIÁRIO MÍNIMO E CIRCULAÇÃO LIVRE (19/09/2026, roadmap E6.3).
 *
 * Para cada ambiente, pelo USO que o nome sugere (`usoDoNome`, E4.1), o kit
 * mínimo de peças com as medidas de mercado — cama de casal 1,40 × 1,90 e
 * armário 0,60 de fundo no dormitório; sofá 2,00 × 0,90 e mesa 1,40 × 0,90 na
 * sala; bancada 0,60 de fundo, geladeira e fogão na cozinha; tanque e máquina
 * no serviço; vaso, lavatório e box no banheiro; escrivaninha no escritório;
 * vagas 2,50 × 5,00 na garagem — cada uma com a FAIXA DE USO na frente (o
 * lado de uma cama, a frente de um armário, o assento da mesa) que não pode
 * ser invadida.
 *
 * COLOCAÇÃO determinística: trabalha no maior retângulo interno do ambiente
 * (face interna das paredes); as PORTAS reservam o vão + o giro (0,90 m de
 * profundidade) e as JANELAS proíbem peça alta (armário, geladeira) no lado
 * delas e o encosto da cama sob elas. Peças que encostam em parede tentam os
 * lados na ordem de preferência da peça (armário: lado sem porta nem janela;
 * cama: cabeceira no lado sem janela, oposto à porta…), da esquerda para a
 * direita, sem sobrepor peça, faixa de uso ou giro de porta. Peça que não
 * cabe é DECLARADA ("não coube").
 *
 * CIRCULAÇÃO LIVRE verificada em grade de 50 mm: transformada de distância
 * (Chebyshev) sobre as células livres e busca em largura, da porta até a
 * faixa de uso de cada peça, só por células com folga ≥ metade da largura
 * pedida — 0,90 m (mínimo) e 1,20 m (rota acessível, NBR 9050). O resultado
 * diz a maior largura que passa (busca binária) e quais peças ficam fora
 * dela. Sem porta, mede a partir do centro do ambiente e avisa.
 *
 * Tudo derivado — o mobiliário do kernel (E7.1, `Componente`) ainda não
 * existe; quando chegar, "aceitar" persiste o que hoje é sugestão. As vagas
 * da garagem vão pelo planejador da E2.5 (`planejarVagas`), que já persiste.
 */
import { anelRecuado, contornoDoComponente, pointInPolygon, wallLength, type BlueprintModel, type Command, type ObjectId, type Opening, type Point, type Space, type TipoDeComponente, type Wall } from './blueprintKernel';
import { usoDoNome, type UsoDoAmbiente } from './blueprintPrograma';
import { etiquetaDoAmbiente } from './blueprintDistribuicao';
import { applyBatch } from './blueprintKernel';
import { HIPOTESES_PONTOS_PADRAO, pontosDasLoucasCriadas, type HipotesesDePontos } from './blueprintPontosHidraulicos';

export type TipoDePeca =
  | 'CAMA_CASAL'
  | 'CAMA_SOLTEIRO'
  | 'ARMARIO'
  | 'CRIADO'
  | 'SOFA'
  | 'MESA_JANTAR'
  | 'RACK'
  | 'BANCADA'
  | 'GELADEIRA'
  | 'FOGAO'
  | 'TANQUE'
  | 'MAQUINA'
  | 'VASO'
  | 'LAVATORIO'
  | 'BOX'
  | 'ESCRIVANINHA'
  | 'CADEIRA'
  // PEÇAS OPCIONAIS (12/12/2026, os tipos novos do kernel 0.122.0 — `PECAS_OPCIONAIS`).
  | 'BANHEIRA'
  | 'BIDE'
  | 'CHURRASQUEIRA'
  /** A bancada seca com a cuba de apoio em cima — DOIS componentes (`componentesDaPeca`). */
  | 'BANCADA_CUBA_APOIO';

export interface PecaDeMobiliario {
  tipo: TipoDePeca;
  rotulo: string;
  /** Ao longo da parede em que encosta. */
  larguraMm: number;
  /** Para dentro do ambiente. */
  profundidadeMm: number;
  /** Faixa de uso na frente (mm) — não pode ser invadida por outra peça. */
  usoFrenteMm: number;
  /** Faixa de uso nos lados (cama). */
  usoLadosMm: number;
  alta: boolean;
  /** Preferência de lado: 'CEGO' (sem porta nem janela), 'QUALQUER', 'LIVRE' (não encosta). */
  encosta: 'CEGO' | 'QUALQUER' | 'LIVRE';
  prioridade: number;
  /**
   * F20 da casa automática (17/10/2026): versões menores, de mercado, tentadas EM ORDEM quando a peça não cabe — a
   * faixa de uso fica a mesma (a circulação não encolhe). A usada é declarada em `MobiliarioDoAmbiente.reduzidas`.
   */
  variantes?: PecaDeMobiliario[];
  /**
   * 12/12/2026: peça OPCIONAL — entra só se couber; não cabendo, some calada (não vai a `naoCouberam` e não faz o kit
   * mínimo encolher para caber ela). É o bônus que o espaço permite, não o mínimo do uso.
   */
  opcional?: boolean;
  /** 12/12/2026: encosta numa PAREDE de verdade — o lado do retângulo sem parede (guarda-corpo, vão aberto) não serve. */
  exigeParede?: boolean;
  /** 12/12/2026 (bidê): encosta AO LADO desta peça já colocada, no mesmo lado da parede, a `folgaMm` dela. */
  aoLadoDe?: { tipo: TipoDePeca; folgaMm: number };
  /** 12/12/2026: o nome no "não coube" quando nem a peça nem as versões menores cabem (a bancada com cuba → "Lavatório"). */
  naoCoubeComo?: string;
}

const P = (tipo: TipoDePeca, rotulo: string, larguraMm: number, profundidadeMm: number, usoFrenteMm: number, o: Partial<PecaDeMobiliario> = {}): PecaDeMobiliario => ({
  tipo,
  rotulo,
  larguraMm,
  profundidadeMm,
  usoFrenteMm,
  usoLadosMm: 0,
  alta: false,
  encosta: 'QUALQUER',
  prioridade: 5,
  ...o,
});

/** F20: as versões menores de uma peça (mesmo tipo, encosto, prioridade e faixa de uso), com o rótulo dizendo a medida. */
const menores = (base: PecaDeMobiliario, medidas: [rotulo: string, larguraMm: number, profundidadeMm: number, tipo?: TipoDePeca][]): PecaDeMobiliario => ({
  ...base,
  variantes: medidas.map(([rotulo, larguraMm, profundidadeMm, tipo]) => ({ ...base, tipo: tipo ?? base.tipo, rotulo, larguraMm, profundidadeMm, variantes: undefined })),
});

/** O kit mínimo por uso, na ordem em que as peças disputam o espaço. */
export const KIT_POR_USO: Partial<Record<UsoDoAmbiente, PecaDeMobiliario[]>> = {
  DORMITORIO: [
    menores(P('CAMA_CASAL', 'Cama de casal', 1400, 1900, 600, { usoLadosMm: 600, encosta: 'CEGO', prioridade: 1 }), [['Cama de solteiro', 880, 1880, 'CAMA_SOLTEIRO']]),
    menores(P('ARMARIO', 'Armário', 1800, 600, 600, { alta: true, encosta: 'CEGO', prioridade: 2 }), [['Armário 1,20 m', 1200, 600], ['Armário 0,90 m', 900, 600]]),
    P('CRIADO', 'Criado-mudo', 500, 400, 0, { prioridade: 6 }),
  ],
  SUITE: [
    menores(P('CAMA_CASAL', 'Cama de casal', 1600, 2000, 600, { usoLadosMm: 600, encosta: 'CEGO', prioridade: 1 }), [['Cama de casal 1,40 m', 1400, 1900]]),
    menores(P('ARMARIO', 'Armário', 2400, 600, 600, { alta: true, encosta: 'CEGO', prioridade: 2 }), [['Armário 1,80 m', 1800, 600], ['Armário 1,20 m', 1200, 600], ['Armário 0,90 m', 900, 600]]),
    P('CRIADO', 'Criado-mudo', 500, 400, 0, { prioridade: 6 }),
  ],
  SALA: [P('SOFA', 'Sofá', 2000, 900, 600, { prioridade: 1 }), P('MESA_JANTAR', 'Mesa de jantar', 1400, 900, 600, { usoLadosMm: 600, encosta: 'LIVRE', prioridade: 2 }), menores(P('RACK', 'Rack/TV', 1600, 450, 0, { prioridade: 4 }), [['Rack/TV 1,20 m', 1200, 400]])],
  COZINHA: [P('BANCADA', 'Bancada com pia', 1800, 600, 900, { prioridade: 1 }), P('GELADEIRA', 'Geladeira', 700, 700, 900, { alta: true, prioridade: 2 }), P('FOGAO', 'Fogão', 600, 600, 900, { prioridade: 3 })],
  AREA_DE_SERVICO: [P('TANQUE', 'Tanque', 600, 600, 800, { prioridade: 1 }), P('MAQUINA', 'Máquina de lavar', 600, 650, 800, { prioridade: 2 })],
  BANHEIRO: [
    menores(P('BOX', 'Box', 900, 900, 600, { prioridade: 1 }), [['Box 0,80 m', 800, 800]]),
    P('VASO', 'Vaso sanitário', 400, 650, 600, { prioridade: 2 }),
    menores(P('LAVATORIO', 'Lavatório', 500, 450, 600, { prioridade: 3 }), [['Lavatório pequeno', 400, 350]]),
  ],
  LAVABO: [P('VASO', 'Vaso sanitário', 400, 650, 600, { prioridade: 1 }), menores(P('LAVATORIO', 'Lavatório', 500, 450, 600, { prioridade: 2 }), [['Lavatório pequeno', 400, 350]])],
  ESCRITORIO: [
    menores(P('ESCRIVANINHA', 'Escrivaninha', 1200, 600, 800, { prioridade: 1 }), [['Escrivaninha 0,90 m', 900, 600]]),
    menores(P('ARMARIO', 'Estante', 900, 400, 600, { alta: true, encosta: 'CEGO', prioridade: 3 }), [['Estante 0,60 m', 600, 400]]),
  ],
};

export interface Retangulo {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PecaColocada {
  peca: PecaDeMobiliario;
  /** A peça, em mm — no referencial do cômodo (`MobiliarioDoAmbiente.giro`); sem giro, é o do mundo. */
  ret: Retangulo;
  /** Peça + faixas de uso (no mesmo referencial). */
  comUso: Retangulo;
  lado: 'S' | 'N' | 'O' | 'L' | 'CENTRO';
  /** F16 da casa automática: os 4 cantos da peça no MUNDO (o que a prévia desenha). */
  contorno: Point[];
}

export interface CirculacaoDoAmbiente {
  /** Maior largura (mm) que passa da porta à frente de TODAS as peças. `null` sem peça. */
  larguraLivreMm: number | null;
  ok90: boolean;
  ok120: boolean;
  /** Peças cuja frente não se alcança com 0,90 m. */
  foraDaRota90: string[];
  semPorta: boolean;
}

export interface MobiliarioDoAmbiente {
  spaceId: ObjectId;
  levelId: ObjectId;
  rotulo: string;
  uso: UsoDoAmbiente | null;
  /**
   * F16 da casa automática (16/10/2026): o referencial do cômodo — o mundo girado de `−graus` em torno de `centro`
   * deixa as paredes dele nos eixos. `interno`, `ret` e `comUso` estão NESSE referencial; `null` = o do mundo.
   */
  giro: { graus: number; centro: Point } | null;
  interno: Retangulo | null;
  pecas: PecaColocada[];
  naoCouberam: string[];
  /** F20: as peças que só couberam numa versão menor — "Armário → Armário 1,20 m". */
  reduzidas: string[];
  circulacao: CirculacaoDoAmbiente;
}

export interface HipotesesDeMobiliario {
  /** Exigir 1,20 m (rota acessível) em vez de 0,90. */
  acessivel: boolean;
  /** Profundidade do giro reservado à frente da porta. */
  giroDaPortaMm: number;
  /**
   * 12/12/2026: propor as PEÇAS OPCIONAIS — banheira, bidê, cuba de apoio (lavabo) e churrasqueira — quando cabem
   * (`PECAS_OPCIONAIS`). Ausente = sim (a gaveta gravada antes). A casa e o prédio automáticos passam `false`.
   */
  pecasOpcionais?: boolean;
}
export const HIPOTESES_MOBILIARIO_PADRAO: HipotesesDeMobiliario = { acessivel: false, giroDaPortaMm: 900, pecasOpcionais: true };

/**
 * AS PEÇAS OPCIONAIS (12/12/2026 — `docs/planos/2026-12-12-agua-quente-e-mobiliario-tipos-novos.md`, "Deve propor?" —
 * "Sim"). Regras conservadoras, medidas no retângulo interno do ambiente (a face das paredes):
 *   BANHEIRA — banheiro ≥ `BANHEIRA_AREA_MINIMA_M2` com o menor lado ≥ `LADO_MINIMO_MM`; SOMA ao box (não tira nada do
 *              kit); encostada em parede, de preferência a cega; frente de 0,60 m.
 *   BIDE     — banheiro ≥ `BIDE_AREA_MINIMA_M2`, AO LADO do vaso a 0,25 m dele, frente de 0,60 m e 0,20 m livres nos lados.
 *   CUBA     — no LAVABO, a bancada (0,80 × 0,45) com a cuba de apoio em cima no lugar do lavatório; não cabendo, o
 *              lavatório (as versões menores). O banheiro fica com o lavatório.
 *   CHURRASQ — varanda pelo nome (gourmet, churrasqueira, lazer, quiosque) ou ≥ `CHURRASQUEIRA_AREA_MINIMA_M2` com o menor
 *              lado ≥ `LADO_MINIMO_MM`; e o espaço gourmet (cozinha pelo nome). Contra PAREDE, fora da janela (é alta:
 *              a coifa), frente de 1,00 m.
 * Ordem: depois do kit mínimo (prioridade alta) — a opcional nunca toma o lugar da peça do mínimo.
 */
export const BANHEIRA_AREA_MINIMA_M2 = 6;
export const BIDE_AREA_MINIMA_M2 = 5;
export const CHURRASQUEIRA_AREA_MINIMA_M2 = 10;
export const LADO_MINIMO_MM = 2000;
const NOME_GOURMET = /\b(gourmet|churrasq\w*|lazer|quiosque)\b/i;
const PECA_BANHEIRA: PecaDeMobiliario = { tipo: 'BANHEIRA', rotulo: 'Banheira', larguraMm: 1700, profundidadeMm: 750, usoFrenteMm: 600, usoLadosMm: 0, alta: false, encosta: 'CEGO', prioridade: 10, opcional: true, exigeParede: true };
const PECA_BIDE: PecaDeMobiliario = { tipo: 'BIDE', rotulo: 'Bidê', larguraMm: 360, profundidadeMm: 560, usoFrenteMm: 600, usoLadosMm: 200, alta: false, encosta: 'QUALQUER', prioridade: 2.5, opcional: true, aoLadoDe: { tipo: 'VASO', folgaMm: 250 } };
const PECA_CHURRASQUEIRA: PecaDeMobiliario = { tipo: 'CHURRASQUEIRA', rotulo: 'Churrasqueira', larguraMm: 900, profundidadeMm: 600, usoFrenteMm: 1000, usoLadosMm: 0, alta: true, encosta: 'CEGO', prioridade: 10, opcional: true, exigeParede: true };

/** O kit do ambiente: o mínimo do uso e, com a hipótese ligada, as peças opcionais que o espaço e o nome pedem. */
function kitDoAmbiente(uso: UsoDoAmbiente | null, nome: string, interno: Retangulo, hip: HipotesesDeMobiliario): PecaDeMobiliario[] | undefined {
  const minimo = uso ? KIT_POR_USO[uso] : undefined;
  if (hip.pecasOpcionais === false || !uso) return minimo;
  const w = interno.x1 - interno.x0;
  const d = interno.y1 - interno.y0;
  const areaM2 = (w * d) / 1e6;
  const menorLado = Math.min(w, d);
  const gourmet = NOME_GOURMET.test(nome);
  if (uso === 'BANHEIRO') {
    const extras = [
      ...(areaM2 >= BANHEIRA_AREA_MINIMA_M2 && menorLado >= LADO_MINIMO_MM ? [PECA_BANHEIRA] : []),
      ...(areaM2 >= BIDE_AREA_MINIMA_M2 ? [PECA_BIDE] : []),
    ];
    return [...(minimo ?? []), ...extras];
  }
  if (uso === 'LAVABO') {
    return (minimo ?? []).map((p) =>
      p.tipo === 'LAVATORIO'
        ? menores(P('BANCADA_CUBA_APOIO', 'Bancada com cuba de apoio', 800, 450, 600, { prioridade: p.prioridade, naoCoubeComo: p.rotulo }), [
            ['Lavatório', 500, 450, 'LAVATORIO'],
            ['Lavatório pequeno', 400, 350, 'LAVATORIO'],
          ])
        : p,
    );
  }
  if (uso === 'VARANDA' && (gourmet || (areaM2 >= CHURRASQUEIRA_AREA_MINIMA_M2 && menorLado >= LADO_MINIMO_MM))) return [...(minimo ?? []), PECA_CHURRASQUEIRA];
  if (uso === 'COZINHA' && gourmet) return [...(minimo ?? []), PECA_CHURRASQUEIRA];
  return minimo;
}

const MALHA = 50;
/** F16: a tolerância de ARREDONDAMENTO (não folga de projeto) para a aresta do cômodo estar na linha da parede. */
const ALINHADO_A_PAREDE_MM = 5;
/** O passo da grade do retângulo interno de cômodo não retangular (o lado dele pode ficar até 1 passo dentro da face). */
const PASSO_DO_RETANGULO_INTERNO = 100;

// ─── Geometria de apoio ──────────────────────────────────────────────────────

function caixa(ps: readonly Point[]): Retangulo {
  return { x0: Math.min(...ps.map((p) => p.x)), y0: Math.min(...ps.map((p) => p.y)), x1: Math.max(...ps.map((p) => p.x)), y1: Math.max(...ps.map((p) => p.y)) };
}
const sobrepoe = (a: Retangulo, b: Retangulo) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
const dentro = (a: Retangulo, b: Retangulo) => a.x0 >= b.x0 - 1 && a.y0 >= b.y0 - 1 && a.x1 <= b.x1 + 1 && a.y1 <= b.y1 + 1;

/** O maior retângulo de eixos alinhados dentro do anel interno (grade de 100 mm), ou a caixa quando o anel já é retângulo. */
function maiorRetanguloInterno(anel: Point[]): Retangulo | null {
  if (anel.length < 3) return null;
  const c = caixa(anel);
  const cantos = [
    { x: c.x0 + 1, y: c.y0 + 1 },
    { x: c.x1 - 1, y: c.y0 + 1 },
    { x: c.x1 - 1, y: c.y1 - 1 },
    { x: c.x0 + 1, y: c.y1 - 1 },
  ];
  if (cantos.every((p) => pointInPolygon(anel, p))) return c;
  const passo = PASSO_DO_RETANGULO_INTERNO;
  const nx = Math.max(1, Math.floor((c.x1 - c.x0) / passo));
  const ny = Math.max(1, Math.floor((c.y1 - c.y0) / passo));
  const livre: boolean[][] = [];
  for (let j = 0; j < ny; j++) {
    const l: boolean[] = [];
    for (let i = 0; i < nx; i++) {
      const cx = c.x0 + (i + 0.5) * passo;
      const cy = c.y0 + (j + 0.5) * passo;
      const d = passo / 2 - 1;
      l.push([{ x: cx - d, y: cy - d }, { x: cx + d, y: cy - d }, { x: cx + d, y: cy + d }, { x: cx - d, y: cy + d }].every((p) => pointInPolygon(anel, p)));
    }
    livre.push(l);
  }
  let melhor: { area: number; ret: Retangulo } | null = null;
  const alturas = new Array(nx).fill(0) as number[];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) alturas[i] = livre[j][i] ? alturas[i] + 1 : 0;
    const pilha: number[] = [];
    for (let i = 0; i <= nx; i++) {
      const h = i < nx ? alturas[i] : 0;
      while (pilha.length && alturas[pilha[pilha.length - 1]] >= h) {
        const topo = pilha.pop()!;
        const altura = alturas[topo];
        const esq = pilha.length ? pilha[pilha.length - 1] + 1 : 0;
        const area = altura * (i - esq);
        if (altura > 0 && (!melhor || area > melhor.area)) melhor = { area, ret: { x0: c.x0 + esq * passo, y0: c.y0 + (j - altura + 1) * passo, x1: c.x0 + i * passo, y1: c.y0 + (j + 1) * passo } };
      }
      pilha.push(i);
    }
  }
  return melhor?.ret ?? null;
}

/** Anel interno (face das paredes) do ambiente. */
export function anelInternoDoAmbiente(s: Space, paredes: readonly Wall[]): Point[] {
  const n = s.ring.length;
  const recuos = s.ring.map((a, i) => {
    const b = s.ring[(i + 1) % n];
    // F16: a DISTÂNCIA à linha da parede (até `ALINHADO_A_PAREDE_MM`), não o produto vetorial cru (< 1): no cômodo
    // girado os vértices são arredondados ao mm (até 3 mm fora da linha, numa parede de 10 m a 30°) e o produto passava
    // de mil — nenhuma parede casava e o anel não recuava a meia parede (as peças nasciam no eixo dela).
    // A aresta pode cobrir MAIS DE UMA parede alinhada (o anel passa direto pelo encontro em T): vale a colinear de maior
    // sobreposição com ela — exigir uma parede que contenha a aresta inteira deixava o lado sem recuo (a peça no eixo).
    let melhor: { w: Wall; sobrepoe: number } | null = null;
    const La = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    for (const x of paredes) {
      const L = Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y) || 1;
      const dist = (p: Point) => Math.abs((x.b.x - x.a.x) * (p.y - x.a.y) - (x.b.y - x.a.y) * (p.x - x.a.x)) / L;
      if (dist(a) > ALINHADO_A_PAREDE_MM || dist(b) > ALINHADO_A_PAREDE_MM) continue;
      const u = { x: (b.x - a.x) / La, y: (b.y - a.y) / La };
      const t = (p: Point) => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
      const sobrepoe = Math.min(La, Math.max(t(x.a), t(x.b))) - Math.max(0, Math.min(t(x.a), t(x.b)));
      if (sobrepoe > 1 && (!melhor || sobrepoe > melhor.sobrepoe)) melhor = { w: x, sobrepoe };
    }
    return melhor ? melhor.w.thicknessMm / 2 : 0;
  });
  const anel = anelRecuado(s.ring, recuos);
  return anel.length >= 3 ? anel : s.ring;
}

type Lado = 'S' | 'N' | 'O' | 'L';
const LADOS: Lado[] = ['S', 'N', 'O', 'L'];

interface AberturaNoLado {
  lado: Lado;
  kind: Opening['kind'];
  /** Intervalo ao longo do lado, em coordenada do mundo (x para S/N, y para O/L). */
  ini: number;
  fim: number;
}

/** As aberturas das paredes do ambiente, projetadas nos lados do retângulo interno. */
function aberturasNosLados(model: BlueprintModel, s: Space, interno: Retangulo): AberturaNoLado[] {
  const out: AberturaNoLado[] = [];
  const paredes = model.walls.filter((w) => w.levelId === s.levelId);
  for (const o of model.openings) {
    const w = paredes.find((x) => x.id === o.wallId);
    if (!w) continue;
    const L = wallLength(w) || 1;
    const ux = (w.b.x - w.a.x) / L;
    const uy = (w.b.y - w.a.y) / L;
    const a = { x: w.a.x + ux * o.offsetMm, y: w.a.y + uy * o.offsetMm };
    const b = { x: a.x + ux * o.widthMm, y: a.y + uy * o.widthMm };
    const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // F16: + o passo da grade — no cômodo não retangular o lado do retângulo interno fica até 1 passo dentro da face,
    // e a porta a 120 mm do lado sumia (o vaso ia para a frente dela).
    const tol = w.thicknessMm / 2 + PASSO_DO_RETANGULO_INTERNO + 30;
    // F16: tolerância de ângulo (~1°) — a parede do cômodo girado, de vértices arredondados ao mm, volta aos eixos com
    // um resto de 1e-4 e a porta dela não era vista.
    const horizontal = Math.abs(uy) < 0.02;
    if (horizontal) {
      const dentroX = meio.x >= interno.x0 - 1 && meio.x <= interno.x1 + 1;
      if (!dentroX) continue;
      if (Math.abs(meio.y - interno.y0) <= tol) out.push({ lado: 'S', kind: o.kind, ini: Math.min(a.x, b.x), fim: Math.max(a.x, b.x) });
      else if (Math.abs(meio.y - interno.y1) <= tol) out.push({ lado: 'N', kind: o.kind, ini: Math.min(a.x, b.x), fim: Math.max(a.x, b.x) });
    } else if (Math.abs(ux) < 0.02) {
      const dentroY = meio.y >= interno.y0 - 1 && meio.y <= interno.y1 + 1;
      if (!dentroY) continue;
      if (Math.abs(meio.x - interno.x0) <= tol) out.push({ lado: 'O', kind: o.kind, ini: Math.min(a.y, b.y), fim: Math.max(a.y, b.y) });
      else if (Math.abs(meio.x - interno.x1) <= tol) out.push({ lado: 'L', kind: o.kind, ini: Math.min(a.y, b.y), fim: Math.max(a.y, b.y) });
    }
  }
  return out;
}

/** O retângulo de giro de uma porta (vão + profundidade para dentro). */
function giroDaPorta(ab: AberturaNoLado, interno: Retangulo, giroMm: number): Retangulo {
  switch (ab.lado) {
    case 'S':
      return { x0: ab.ini, y0: interno.y0, x1: ab.fim, y1: Math.min(interno.y1, interno.y0 + giroMm) };
    case 'N':
      return { x0: ab.ini, y0: Math.max(interno.y0, interno.y1 - giroMm), x1: ab.fim, y1: interno.y1 };
    case 'O':
      return { x0: interno.x0, y0: ab.ini, x1: Math.min(interno.x1, interno.x0 + giroMm), y1: ab.fim };
    case 'L':
      return { x0: Math.max(interno.x0, interno.x1 - giroMm), y0: ab.ini, x1: interno.x1, y1: ab.fim };
  }
}

/** A peça encostada num lado, com o canto "inicial" em `t` (coordenada ao longo do lado); devolve peça e peça+uso. */
function colocarNoLado(p: PecaDeMobiliario, lado: Lado, t: number, interno: Retangulo): { ret: Retangulo; comUso: Retangulo } {
  const ul = p.usoLadosMm;
  const uf = p.usoFrenteMm;
  switch (lado) {
    case 'S':
      return { ret: { x0: t, y0: interno.y0, x1: t + p.larguraMm, y1: interno.y0 + p.profundidadeMm }, comUso: { x0: t - ul, y0: interno.y0, x1: t + p.larguraMm + ul, y1: interno.y0 + p.profundidadeMm + uf } };
    case 'N':
      return { ret: { x0: t, y0: interno.y1 - p.profundidadeMm, x1: t + p.larguraMm, y1: interno.y1 }, comUso: { x0: t - ul, y0: interno.y1 - p.profundidadeMm - uf, x1: t + p.larguraMm + ul, y1: interno.y1 } };
    case 'O':
      return { ret: { x0: interno.x0, y0: t, x1: interno.x0 + p.profundidadeMm, y1: t + p.larguraMm }, comUso: { x0: interno.x0, y0: t - ul, x1: interno.x0 + p.profundidadeMm + uf, y1: t + p.larguraMm + ul } };
    case 'L':
      return { ret: { x0: interno.x1 - p.profundidadeMm, y0: t, x1: interno.x1, y1: t + p.larguraMm }, comUso: { x0: interno.x1 - p.profundidadeMm - uf, y0: t - ul, x1: interno.x1, y1: t + p.larguraMm + ul } };
  }
}

function comprimentoDoLado(lado: Lado, interno: Retangulo): [number, number] {
  return lado === 'S' || lado === 'N' ? [interno.x0, interno.x1] : [interno.y0, interno.y1];
}

/** Recorta a faixa de uso ao retângulo interno (a faixa pode sair pela parede — não importa). */
const recortar = (r: Retangulo, interno: Retangulo): Retangulo => ({ x0: Math.max(r.x0, interno.x0), y0: Math.max(r.y0, interno.y0), x1: Math.min(r.x1, interno.x1), y1: Math.min(r.y1, interno.y1) });

// ─── Colocação ───────────────────────────────────────────────────────────────

/** F16: o ângulo do cômodo — o da aresta mais longa do anel, reduzido a (−45°, 45°]. */
function anguloDoComodo(ring: readonly Point[]): number {
  let graus = 0;
  let maior = -1;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > maior) [maior, graus] = [L, (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI];
  });
  const g = ((graus % 90) + 90) % 90;
  return g > 45 ? g - 90 : g;
}

const girar = (p: Point, c: Point, graus: number): Point => {
  const r = (graus * Math.PI) / 180;
  const [cos, sen] = [Math.cos(r), Math.sin(r)];
  const [x, y] = [p.x - c.x, p.y - c.y];
  return { x: c.x + x * cos - y * sen, y: c.y + x * sen + y * cos };
};
const cantos = (r: Retangulo): Point[] => [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }];

/**
 * O mobiliário do ambiente. O algoritmo trabalha em retângulos alinhados aos eixos; F16 da casa automática
 * (16/10/2026): com o cômodo GIRADO (a casa num lote a 30°), ele roda no referencial do cômodo — o cômodo, as paredes
 * e as etiquetas giram para os eixos, e as peças voltam giradas. Antes, nenhuma porta do cômodo girado era vista
 * (nenhum giro reservado: o vaso e o box nasciam na frente da porta) e as peças saíam tortas.
 */
export function mobiliarDoAmbiente(model: BlueprintModel, s: Space, hip: HipotesesDeMobiliario = HIPOTESES_MOBILIARIO_PADRAO): MobiliarioDoAmbiente {
  const graus = anguloDoComodo(s.ring);
  if (Math.abs(graus) < 0.01) {
    const r = mobiliarAlinhado(model, s, hip);
    return { ...r, pecas: r.pecas.map((p) => ({ ...p, contorno: cantos(p.ret) })) };
  }
  const centro = { x: s.ring.reduce((a, p) => a + p.x, 0) / s.ring.length, y: s.ring.reduce((a, p) => a + p.y, 0) / s.ring.length };
  const local = (p: Point) => girar(p, centro, -graus);
  const noReferencial: BlueprintModel = {
    ...model,
    walls: model.walls.map((w) => (w.levelId === s.levelId ? { ...w, a: local(w.a), b: local(w.b) } : w)),
    labels: model.labels.map((l) => (l.levelId === s.levelId ? { ...l, at: local(l.at) } : l)),
  };
  const r = mobiliarAlinhado(noReferencial, { ...s, ring: s.ring.map(local) }, hip);
  return { ...r, giro: { graus, centro }, pecas: r.pecas.map((p) => ({ ...p, contorno: cantos(p.ret).map((q) => girar(q, centro, graus)) })) };
}

/** O algoritmo, com as paredes do cômodo nos eixos (ver `mobiliarDoAmbiente`). `contorno` sai vazio — quem chama preenche. */
function mobiliarAlinhado(model: BlueprintModel, s: Space, hip: HipotesesDeMobiliario): MobiliarioDoAmbiente {
  const paredes = model.walls.filter((w) => w.levelId === s.levelId);
  // O USO gravado na etiqueta (kernel 0.102) vale antes do nome — o mesmo critério do kit hidráulico
  // (`kitDoAmbiente`); o nome fica para o desenho antigo, sem uso na etiqueta (casa automática F7, 15/10/2026).
  const uso = etiquetaDoAmbiente(s, model.labels)?.uso ?? usoDoNome(s.name);
  const rotulo = s.name || 'Ambiente';
  const vazio = (interno: Retangulo | null): MobiliarioDoAmbiente => ({ spaceId: s.id, levelId: s.levelId, rotulo, uso, giro: null, interno, pecas: [], naoCouberam: [], reduzidas: [], circulacao: { larguraLivreMm: null, ok90: true, ok120: true, foraDaRota90: [], semPorta: false } });
  const anel = anelInternoDoAmbiente(s, paredes);
  const interno = maiorRetanguloInterno(anel);
  const kit = interno ? kitDoAmbiente(uso, s.name ?? '', interno, hip) : undefined;
  if (!kit || kit.length === 0 || !interno) return vazio(interno);
  const aberturas = aberturasNosLados(model, s, interno);
  const portas = aberturas.filter((a) => a.kind !== 'window');
  const janelas = aberturas.filter((a) => a.kind === 'window');
  const reservados: Retangulo[] = portas.map((p) => giroDaPorta(p, interno, hip.giroDaPortaMm));
  let ocupadosPecas: Retangulo[] = [];
  let ocupadosUsos: Retangulo[] = []; // as faixas de uso podem se sobrepor entre si (o pé da cama e a frente do armário dividem a mesma faixa), nunca com peça
  let pecas: PecaColocada[] = [];
  let naoCouberam: string[] = [];
  const ladoTemPorta = (l: Lado) => portas.some((p) => p.lado === l);
  const ladoTemJanela = (l: Lado) => janelas.some((p) => p.lado === l);
  const ladoOpostoAPorta = (): Lado | null => {
    const p = portas[0];
    if (!p) return null;
    return ({ S: 'N', N: 'S', O: 'L', L: 'O' } as const)[p.lado];
  };
  const ordemDosLados = (p: PecaDeMobiliario): Lado[] => {
    const nota = (l: Lado) => {
      let n = 0;
      if (ladoTemPorta(l)) n += 4;
      if (ladoTemJanela(l)) n += p.alta || p.tipo.startsWith('CAMA') ? 6 : 1;
      if (p.tipo.startsWith('CAMA') && l === ladoOpostoAPorta()) n -= 2;
      // Lados mais compridos primeiro em empate (cabem mais peças).
      const [a, b] = comprimentoDoLado(l, interno);
      n -= (b - a) / 1e6;
      return n;
    };
    return [...LADOS].sort((a, b) => nota(a) - nota(b));
  };
  // 12/12/2026: o lado do retângulo interno tem PAREDE ao longo de [ini, fim]? (a churrasqueira e a banheira encostam
  // em parede; a varanda fechada por guarda-corpo tem um lado sem.) A mesma tolerância das aberturas nos lados.
  const temParede = (lado: Lado, ini: number, fim: number): boolean =>
    paredes.some((w) => {
      const L = wallLength(w) || 1;
      const ux = (w.b.x - w.a.x) / L;
      const uy = (w.b.y - w.a.y) / L;
      const tol = w.thicknessMm / 2 + PASSO_DO_RETANGULO_INTERNO + 30;
      if (lado === 'S' || lado === 'N') {
        if (Math.abs(uy) >= 0.02) return false;
        const y = (w.a.y + w.b.y) / 2;
        if (Math.abs(y - (lado === 'S' ? interno.y0 : interno.y1)) > tol) return false;
        return Math.min(w.a.x, w.b.x) <= ini + 1 && Math.max(w.a.x, w.b.x) >= fim - 1;
      }
      if (Math.abs(ux) >= 0.02) return false;
      const x = (w.a.x + w.b.x) / 2;
      if (Math.abs(x - (lado === 'O' ? interno.x0 : interno.x1)) > tol) return false;
      return Math.min(w.a.y, w.b.y) <= ini + 1 && Math.max(w.a.y, w.b.y) >= fim - 1;
    });
  const cabe = (comUso: Retangulo, ret: Retangulo) => {
    if (!dentro(ret, interno)) return false;
    const uso = recortar(comUso, interno);
    // A peça não invade peça, faixa de uso alheia nem giro de porta; a faixa de uso não invade peça.
    return !ocupadosPecas.some((o) => sobrepoe(o, ret) || sobrepoe(o, uso)) && !ocupadosUsos.some((o) => sobrepoe(o, ret)) && !reservados.some((r) => sobrepoe(r, ret));
  };
  let reduzidas: string[] = [];
  const tentar = (p: PecaDeMobiliario): PecaColocada | null => {
    let colocada: PecaColocada | null = null;
    // 12/12/2026 (bidê): ao lado da peça de referência, no mesmo lado, a `folgaMm` dela — antes e depois; sem ela, nada.
    if (p.aoLadoDe) {
      const ref = pecas.find((x) => x.peca.tipo === p.aoLadoDe!.tipo);
      if (!ref || ref.lado === 'CENTRO') return null;
      const lado = ref.lado;
      const [r0, r1] = lado === 'S' || lado === 'N' ? [ref.ret.x0, ref.ret.x1] : [ref.ret.y0, ref.ret.y1];
      for (const t of [r1 + p.aoLadoDe.folgaMm, r0 - p.aoLadoDe.folgaMm - p.larguraMm]) {
        const { ret, comUso } = colocarNoLado(p, lado, t, interno);
        if (cabe(comUso, ret)) return { peca: p, ret, comUso: recortar(comUso, interno), lado, contorno: [] };
      }
      return null;
    }
    if (p.encosta === 'LIVRE') {
      // No centro; se não couber, encostada como as outras.
      const cx = (interno.x0 + interno.x1) / 2;
      const cy = (interno.y0 + interno.y1) / 2;
      const ret = { x0: Math.round((cx - p.larguraMm / 2) / MALHA) * MALHA, y0: Math.round((cy - p.profundidadeMm / 2) / MALHA) * MALHA, x1: 0, y1: 0 };
      ret.x1 = ret.x0 + p.larguraMm;
      ret.y1 = ret.y0 + p.profundidadeMm;
      const comUso = { x0: ret.x0 - p.usoLadosMm, y0: ret.y0 - p.usoFrenteMm, x1: ret.x1 + p.usoLadosMm, y1: ret.y1 + p.usoFrenteMm };
      if (cabe(comUso, ret)) colocada = { peca: p, ret, comUso: recortar(comUso, interno), lado: 'CENTRO', contorno: [] };
    }
    if (!colocada) {
      for (const lado of ordemDosLados(p)) {
        if (p.encosta === 'CEGO' && ladoTemPorta(lado) && LADOS.some((l) => !ladoTemPorta(l) && !ladoTemJanela(l))) continue;
        const [ini, fim] = comprimentoDoLado(lado, interno);
        for (let t = ini; t + p.larguraMm <= fim + 1; t += MALHA) {
          // F18 da casa automática: a peça ALTA (armário, geladeira) não cobre janela do lado — o armário da suíte tampava
          // a única janela (a única parede externa), e o ar-condicionado ia para a parede interna.
          if (p.alta && janelas.some((j) => j.lado === lado && j.ini < t + p.larguraMm && j.fim > t)) continue;
          if (p.exigeParede && !temParede(lado, t, t + p.larguraMm)) continue;
          const { ret, comUso } = colocarNoLado(p, lado, t, interno);
          if (cabe(comUso, ret)) {
            colocada = { peca: p, ret, comUso: recortar(comUso, interno), lado, contorno: [] };
            break;
          }
        }
        if (colocada) break;
      }
    }
    return colocada;
  };
  const arranjar = (kitDado: PecaDeMobiliario[]) => {
  ocupadosPecas = [];
  ocupadosUsos = [];
  pecas = [];
  naoCouberam = [];
  reduzidas = [];
  for (const p of [...kitDado].sort((a, b) => a.prioridade - b.prioridade)) {
    // F20: a peça; não cabendo, as versões menores dela, em ordem.
    let colocada: PecaColocada | null = null;
    for (const v of [p, ...(p.variantes ?? [])]) {
      colocada = tentar(v);
      if (colocada) {
        if (v !== p) reduzidas.push(`${p.rotulo} → ${v.rotulo}`);
        break;
      }
    }
    if (colocada) {
      pecas.push(colocada);
      ocupadosPecas.push(colocada.ret);
      ocupadosUsos.push(colocada.comUso);
    } else if (!p.opcional) naoCouberam.push(p.naoCoubeComo ?? p.rotulo);
  }
  return { pecas, naoCouberam, reduzidas };
  };
  const arranjoDe = (lista: PecaDeMobiliario[]) => {
    let melhor = arranjar(lista);
    // F20: sobrando peça de fora, refaz com UMA peça anterior já na versão menor (a cama de 1,60 m tomava a suíte de
    // 2,60 × 3,60 m e o armário ficava de fora por 10 cm) — fica o arranjo com menos peças de fora, depois menos reduções.
    if (melhor.naoCouberam.length) {
      for (const [i, p] of lista.entries()) {
        // Só a MEDIDA da anterior encolhe — o tipo fica (a cama de casal não vira de solteiro para caber o armário).
        for (const v of (p.variantes ?? []).filter((x) => x.tipo === p.tipo)) {
          const r = arranjar(lista.map((q, j) => (j === i ? { ...v, variantes: undefined } : q)));
          r.reduzidas = [`${p.rotulo} → ${v.rotulo}`, ...r.reduzidas];
          if (r.naoCouberam.length < melhor.naoCouberam.length || (r.naoCouberam.length === melhor.naoCouberam.length && r.reduzidas.length < melhor.reduzidas.length)) melhor = r;
        }
      }
    }
    return melhor;
  };
  // 12/12/2026: o kit MÍNIMO primeiro; cada peça OPCIONAL (na ordem do kit) só fica se o arranjo com ela não deixa peça
  // do mínimo de fora, não encolhe mais nenhuma e não estraga a circulação exigida — a opcional nunca toma o lugar do
  // mínimo, mesmo quando entra no meio dele (o bidê ao lado do vaso, antes do lavatório).
  // A circulação exigida: passando antes, tem de seguir passando; não passando já sem a opcional, a largura livre não
  // pode cair.
  const circulacao = (pecasDoArranjo: PecaColocada[]) => {
    const c = verificarCirculacao(interno, pecasDoArranjo, portas);
    return { ok: hip.acessivel ? c.ok120 : c.ok90, livre: c.larguraLivreMm ?? Infinity };
  };
  const naoPiora = (antes: PecaColocada[], depois: PecaColocada[]) => {
    const a = circulacao(antes);
    const d = circulacao(depois);
    return d.ok || (!a.ok && d.livre >= a.livre);
  };
  const aceitas: PecaDeMobiliario[] = kit.filter((p) => !p.opcional);
  let melhor = arranjoDe(aceitas);
  for (const o of kit.filter((p) => p.opcional)) {
    const r = arranjoDe([...aceitas, o]);
    // Ela entrou E as opcionais já aceitas continuam (o bidê no meio do kit não pode desalojar a banheira).
    const entrou = [...aceitas.filter((x) => x.opcional), o].every((x) => r.pecas.some((y) => y.peca.tipo === x.tipo));
    if (entrou && r.naoCouberam.length <= melhor.naoCouberam.length && r.reduzidas.length <= melhor.reduzidas.length && naoPiora(melhor.pecas, r.pecas)) {
      aceitas.push(o);
      melhor = r;
    }
  }
  return { spaceId: s.id, levelId: s.levelId, rotulo, uso, giro: null, interno, pecas: melhor.pecas, naoCouberam: melhor.naoCouberam, reduzidas: melhor.reduzidas, circulacao: verificarCirculacao(interno, melhor.pecas, portas) };
}

// ─── Circulação livre por grade ──────────────────────────────────────────────

function verificarCirculacao(interno: Retangulo, pecas: readonly PecaColocada[], portas: readonly AberturaNoLado[]): CirculacaoDoAmbiente {
  if (pecas.length === 0) return { larguraLivreMm: null, ok90: true, ok120: true, foraDaRota90: [], semPorta: portas.length === 0 };
  const nx = Math.max(1, Math.round((interno.x1 - interno.x0) / MALHA));
  const ny = Math.max(1, Math.round((interno.y1 - interno.y0) / MALHA));
  const idx = (i: number, j: number) => j * nx + i;
  const livre = new Uint8Array(nx * ny).fill(1);
  const celula = (x: number, y: number) => ({ i: Math.min(nx - 1, Math.max(0, Math.floor((x - interno.x0) / MALHA))), j: Math.min(ny - 1, Math.max(0, Math.floor((y - interno.y0) / MALHA))) });
  for (const p of pecas) {
    const a = celula(p.ret.x0 + 1, p.ret.y0 + 1);
    const b = celula(p.ret.x1 - 1, p.ret.y1 - 1);
    for (let j = a.j; j <= b.j; j++) for (let i = a.i; i <= b.i; i++) livre[idx(i, j)] = 0;
  }
  // Distância de Chebyshev à peça ou parede mais próxima (em células), duas passadas.
  const INF = 1 << 20;
  const dist = new Int32Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (!livre[idx(i, j)]) {
        dist[idx(i, j)] = 0;
        continue;
      }
      let d = Math.min(i + 1, j + 1); // borda = parede
      if (i > 0) d = Math.min(d, dist[idx(i - 1, j)] + 1);
      if (j > 0) d = Math.min(d, dist[idx(i, j - 1)] + 1);
      if (i > 0 && j > 0) d = Math.min(d, dist[idx(i - 1, j - 1)] + 1);
      if (i < nx - 1 && j > 0) d = Math.min(d, dist[idx(i + 1, j - 1)] + 1);
      dist[idx(i, j)] = Math.min(d, INF);
    }
  for (let j = ny - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      if (!livre[idx(i, j)]) continue;
      let d = Math.min(dist[idx(i, j)], nx - i, ny - j);
      if (i < nx - 1) d = Math.min(d, dist[idx(i + 1, j)] + 1);
      if (j < ny - 1) d = Math.min(d, dist[idx(i, j + 1)] + 1);
      if (i < nx - 1 && j < ny - 1) d = Math.min(d, dist[idx(i + 1, j + 1)] + 1);
      if (i > 0 && j < ny - 1) d = Math.min(d, dist[idx(i - 1, j + 1)] + 1);
      dist[idx(i, j)] = d;
    }
  // Origem: TODAS as células livres do giro da porta (vão × 0,90 m para dentro —
  // reservado, logo livre); sem porta, o centro. Partir de uma célula só, colada
  // na parede, travaria a busca: a folga ali é pequena por definição.
  const origens: { i: number; j: number }[] = [];
  for (const p of portas) {
    const g = giroDaPorta(p, interno, 900);
    const a = celula(g.x0 + 1, g.y0 + 1);
    const b = celula(g.x1 - 1, g.y1 - 1);
    for (let j = a.j; j <= b.j; j++) for (let i = a.i; i <= b.i; i++) if (livre[idx(i, j)]) origens.push({ i, j });
  }
  const semPorta = origens.length === 0;
  if (semPorta) origens.push(celula((interno.x0 + interno.x1) / 2, (interno.y0 + interno.y1) / 2));
  // Alvo de cada peça: as células da faixa de uso (comUso − ret) que estão livres.
  const alvos = pecas.map((p) => {
    const cels = new Set<number>();
    const a = celula(p.comUso.x0 + 1, p.comUso.y0 + 1);
    const b = celula(p.comUso.x1 - 1, p.comUso.y1 - 1);
    for (let j = a.j; j <= b.j; j++) for (let i = a.i; i <= b.i; i++) if (livre[idx(i, j)]) cels.add(idx(i, j));
    return cels;
  });
  /** Todas as peças se alcançam com folga ≥ raio (em células, cada célula = 50 mm; largura = 2 × raio)? Devolve as que não. */
  const alcancaveis = (raioCelulas: number): boolean[] => {
    const visto = new Uint8Array(nx * ny);
    const fila: number[] = [];
    for (const o of origens) {
      const k = idx(o.i, o.j);
      if (!livre[k] || visto[k]) continue;
      visto[k] = 1;
      fila.push(k);
    }
    while (fila.length) {
      const k = fila.shift()!;
      const i = k % nx;
      const j = (k - i) / nx;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        const nk = idx(ni, nj);
        if (visto[nk] || !livre[nk] || dist[nk] < raioCelulas) continue;
        visto[nk] = 1;
        fila.push(nk);
      }
    }
    return alvos.map((cels) => {
      if (cels.size === 0) return true; // faixa de uso fora do retângulo: não há o que alcançar
      // A faixa de uso é alcançada se alguma célula dela ou vizinha imediata foi vista.
      for (const c of cels) {
        if (visto[c]) return true;
        const i = c % nx;
        const j = (c - i) / nx;
        for (const [di, dj] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const ni = i + di;
          const nj = j + dj;
          if (ni >= 0 && nj >= 0 && ni < nx && nj < ny && visto[idx(ni, nj)]) return true;
        }
      }
      return false;
    });
  };
  // Maior largura que passa a todas: busca binária no raio (células), 1..30 (0,10 m..3,00 m).
  let lo = 0;
  let hi = 30;
  while (lo < hi) {
    const meio = Math.ceil((lo + hi + 1) / 2);
    if (alcancaveis(meio).every(Boolean)) lo = meio;
    else hi = meio - 1;
  }
  const larguraLivreMm = lo * 2 * MALHA;
  const r90 = alcancaveis(9); // 0,90 m = 18 células de largura → raio 9
  const r120 = alcancaveis(12);
  return {
    larguraLivreMm,
    ok90: r90.every(Boolean),
    ok120: r120.every(Boolean),
    foraDaRota90: pecas.filter((_, k) => !r90[k]).map((p) => p.peca.rotulo),
    semPorta,
  };
}

// ─── Nível ───────────────────────────────────────────────────────────────────

export function mobiliarNivel(model: BlueprintModel, levelId: ObjectId | null, hip: HipotesesDeMobiliario = HIPOTESES_MOBILIARIO_PADRAO): MobiliarioDoAmbiente[] {
  return model.spaces.filter((s) => (!levelId || s.levelId === levelId) && s.ring.length >= 3).map((s) => mobiliarDoAmbiente(model, s, hip));
}

export interface ResumoDoMobiliario {
  ambientes: number;
  comKit: number;
  pecas: number;
  naoCouberam: number;
  /** Ambientes com kit em que a largura exigida (0,90 ou 1,20) passa. */
  circulacaoOk: number;
  circulacaoRuim: MobiliarioDoAmbiente[];
  semUso: MobiliarioDoAmbiente[];
}

export function resumirMobiliario(lista: readonly MobiliarioDoAmbiente[], hip: HipotesesDeMobiliario = HIPOTESES_MOBILIARIO_PADRAO): ResumoDoMobiliario {
  // 12/12/2026: a varanda só tem kit quando a peça opcional (churrasqueira) entrou — conta pelo que foi colocado também.
  const temKit = (m: MobiliarioDoAmbiente) => !!m.uso && (!!KIT_POR_USO[m.uso] || m.pecas.length > 0);
  const comKit = lista.filter(temKit);
  const ok = (m: MobiliarioDoAmbiente) => (hip.acessivel ? m.circulacao.ok120 : m.circulacao.ok90);
  return {
    ambientes: lista.length,
    comKit: comKit.length,
    pecas: lista.reduce((s, m) => s + m.pecas.length, 0),
    naoCouberam: lista.reduce((s, m) => s + m.naoCouberam.length, 0),
    circulacaoOk: comKit.filter((m) => m.pecas.length > 0 && ok(m)).length,
    circulacaoRuim: comKit.filter((m) => m.pecas.length > 0 && !ok(m)),
    semUso: lista.filter((m) => !temKit(m)),
  };
}

// ─── Núcleo vertical quando o programa pede (E2.4) ───────────────────────────

/**
 * Um SHAFT de 0,60 × 0,60 no canto do ambiente molhado (banheiro, lavabo,
 * cozinha, serviço) mais perto do centro do pavimento — só quando há mais de
 * um pavimento e nenhum shaft ainda. Devolve o comando e o porquê, ou o motivo
 * de não propor. Quem aplica é o editor (Ctrl+Z desfaz).
 */
export function sugerirShaft(model: BlueprintModel, levelId: ObjectId): { comando: import('./blueprintKernel').Command | null; motivo: string } {
  if (model.levels.length < 2) return { comando: null, motivo: 'um pavimento só — prumadas não precisam de shaft' };
  if ((model.nucleos ?? []).some((n) => n.tipo === 'SHAFT')) return { comando: null, motivo: 'já existe um shaft' };
  const paredes = model.walls.filter((w) => w.levelId === levelId);
  const molhados = model.spaces.filter((s) => s.levelId === levelId && ['BANHEIRO', 'LAVABO', 'COZINHA', 'AREA_DE_SERVICO'].includes(usoDoNome(s.name) ?? ''));
  if (molhados.length === 0) return { comando: null, motivo: 'nenhum ambiente molhado reconhecido pelo nome neste pavimento' };
  const todos = model.spaces.filter((s) => s.levelId === levelId);
  const cx = todos.reduce((a, s) => a + s.ring.reduce((b, p) => b + p.x, 0) / s.ring.length, 0) / todos.length;
  const cy = todos.reduce((a, s) => a + s.ring.reduce((b, p) => b + p.y, 0) / s.ring.length, 0) / todos.length;
  let melhor: { s: Space; canto: Point; d: number } | null = null;
  for (const s of molhados) {
    const interno = maiorRetanguloInterno(anelInternoDoAmbiente(s, paredes));
    if (!interno || interno.x1 - interno.x0 < 700 || interno.y1 - interno.y0 < 700) continue;
    for (const canto of [
      { x: interno.x0, y: interno.y0 },
      { x: interno.x1 - 600, y: interno.y0 },
      { x: interno.x1 - 600, y: interno.y1 - 600 },
      { x: interno.x0, y: interno.y1 - 600 },
    ]) {
      const d = Math.hypot(canto.x + 300 - cx, canto.y + 300 - cy);
      if (!melhor || d < melhor.d) melhor = { s, canto, d };
    }
  }
  if (!melhor) return { comando: null, motivo: 'os ambientes molhados são pequenos demais para um shaft de 0,60 m' };
  const c = melhor.canto;
  const ring: Point[] = [
    { x: Math.round(c.x), y: Math.round(c.y) },
    { x: Math.round(c.x + 600), y: Math.round(c.y) },
    { x: Math.round(c.x + 600), y: Math.round(c.y + 600) },
    { x: Math.round(c.x), y: Math.round(c.y + 600) },
  ];
  return { comando: { type: 'AddNucleo', levelId, tipo: 'SHAFT', ring, rotulo: 'Shaft' }, motivo: `no canto de ${melhor.s.name} mais perto do centro do pavimento` };
}

// ─── Aceitar como componentes do kernel (E7.1) ───────────────────────────────

/** A chave do catálogo para cada peça do kit (a estante é ARMARIO com rótulo "Estante"; a bancada com cuba, a bancada seca). */
export function tipoDeComponenteDaPeca(p: PecaDeMobiliario): TipoDeComponente {
  if (p.tipo === 'ARMARIO' && p.rotulo === 'Estante') return 'ESTANTE';
  if (p.tipo === 'BANCADA_CUBA_APOIO') return 'BANCADA_SECA';
  return p.tipo as TipoDeComponente;
}

/**
 * Os componentes que a peça vira: um, com as medidas do retângulo colocado — e a bancada com cuba de apoio (12/12/2026)
 * vira dois, a bancada seca e a cuba de apoio no centro dela, com as medidas e a cota (0,90 m, o tampo) da ficha.
 */
function componentesDaPeca(p: PecaDeMobiliario): { tipoId: TipoDeComponente; medidasDoRetangulo: boolean }[] {
  if (p.tipo === 'BANCADA_CUBA_APOIO') return [{ tipoId: 'BANCADA_SECA', medidasDoRetangulo: true }, { tipoId: 'CUBA_APOIO', medidasDoRetangulo: false }];
  return [{ tipoId: tipoDeComponenteDaPeca(p), medidasDoRetangulo: true }];
}

/**
 * Os `AddComponente` (sugerido: true) das peças colocadas — no centro do
 * retângulo, giradas quando encostam em O/L (a largura da peça corre ao longo
 * do encosto). Pula a peça cujo retângulo já tem um componente do mesmo tipo
 * dentro (idempotente: aceitar duas vezes não duplica).
 */
export function comandosDeMobiliario(lista: readonly MobiliarioDoAmbiente[], levelId: ObjectId, model: BlueprintModel): Command[] {
  const out: Command[] = [];
  const existentes = (model.componentes ?? []).filter((c) => c.levelId === levelId);
  for (const a of lista) {
    for (const p of a.pecas) {
      // F16: o centro no referencial do cômodo volta ao mundo, e a peça gira com o cômodo.
      const meio = { x: (p.ret.x0 + p.ret.x1) / 2, y: (p.ret.y0 + p.ret.y1) / 2 };
      const noMundo = a.giro ? girar(meio, a.giro.centro, a.giro.graus) : meio;
      const at = { x: Math.round(noMundo.x), y: Math.round(noMundo.y) };
      const encostadaNaLateral = p.lado === 'O' || p.lado === 'L';
      // A largura do retângulo colocado já está no eixo certo; quando a peça
      // encosta em O/L o kernel gira 90° e troca largura/profundidade.
      const larguraMm = encostadaNaLateral ? p.ret.y1 - p.ret.y0 : p.ret.x1 - p.ret.x0;
      const profundidadeMm = encostadaNaLateral ? p.ret.x1 - p.ret.x0 : p.ret.y1 - p.ret.y0;
      const rotacaoGraus = ((Math.round((encostadaNaLateral ? 90 : 0) + (a.giro?.graus ?? 0)) % 360) + 360) % 360;
      for (const { tipoId, medidasDoRetangulo } of componentesDaPeca(p.peca)) {
        if (existentes.some((c) => c.tipoId === tipoId && pointInPolygon(contornoDoComponente(c), at))) continue;
        out.push({ type: 'AddComponente', levelId, tipoId, at, ...(medidasDoRetangulo ? { larguraMm, profundidadeMm } : {}), rotacaoGraus, rotulo: null, sugerido: true });
      }
    }
  }
  return out;
}

/**
 * Aceitar o mobiliário COM os pontos das louças (casa automática F7, 15/10/2026): as peças e, de cada louça
 * criada, a água e o esgoto dela (`pontosDasLoucasCriadas`), num lote só — um Ctrl+Z desfaz os dois. O
 * "Aceitar" da gaveta gravava só as peças: a louça ficava sem ponto e o esgoto/água automáticos (que só leem
 * pontos) não a viam. Os pontos nascem `sugerida`, como as peças.
 */
export function comandosDeMobiliarioComPontos(
  lista: readonly MobiliarioDoAmbiente[],
  levelId: ObjectId,
  model: BlueprintModel,
  hipPontos: HipotesesDePontos = HIPOTESES_PONTOS_PADRAO,
): Command[] {
  const pecas = comandosDeMobiliario(lista, levelId, model);
  if (!pecas.length) return [];
  const r = applyBatch(model, pecas);
  return [...pecas, ...pontosDasLoucasCriadas(r.model, r.diff.created, hipPontos, { sugerida: true })];
}

