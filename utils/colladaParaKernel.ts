/**
 * IMPORTAR DO SKETCHUP — COLLADA (.dae) → PAREDES (21/09/2026, backlog P2,
 * "importação DAE/SKP" registrada na P2.23).
 *
 * ─── POR QUE COLLADA E NÃO .SKP ─────────────────────────────────────────────
 *
 * O `.skp` é binário fechado; o caminho é o mesmo da exportação: no SketchUp,
 * Arquivo › Exportar › Modelo 3D › COLLADA (.dae). O arquivo traz malhas
 * (triângulos ou polígonos), agrupadas por nó/componente, com unidade e eixo
 * vertical declarados. Não traz "parede" nenhuma — só faces. Este módulo
 * RECONHECE paredes nas faces, e diz o que ignorou.
 *
 * ─── COMO SE RECONHECE UMA PAREDE NUMA MALHA ────────────────────────────────
 *
 * 1. Toda face VERTICAL (normal sem componente Z) entra; piso, laje e telhado
 *    saem já aqui.
 * 2. As faces verticais são agrupadas por PLANO (direção em planta quantizada
 *    a 0,5°, afastamento a 5 mm); em cada plano, os trechos ocupados ao longo
 *    do plano (união das projeções, com emendas de até 20 mm) e a faixa de Z.
 * 3. Dois planos PARALELOS a uma distância entre `espessuraMinMm` e
 *    `espessuraMaxMm`, cujos trechos se sobrepõem por ao menos
 *    `comprimentoMinMm`, são as duas faces de UMA parede: eixo na linha média,
 *    espessura = distância, altura = faixa de Z, base = Z mínimo. Para cada
 *    trecho, só o plano MAIS PRÓXIMO de cada lado conta (senão a face de uma
 *    parede parearia também com a face de trás da parede vizinha).
 * 4. Fora: par mais baixo que `alturaMinMm` (viga, borda de laje, mureta),
 *    par mais curto que 2× a espessura (pilar), planos sem par (painel de
 *    porta/janela, mobiliário, vidro solto).
 *
 * Aberturas NÃO são reconhecidas nesta fase (o vão numa malha é só ausência de
 * faces entre verga e peitoril): fica registrado. As paredes saem com as
 * pontas na FACE da parede vizinha; `encostarNasFaces` (o mesmo do IFC) leva
 * as pontas ao eixo.
 *
 * ─── EIXOS E UNIDADES ───────────────────────────────────────────────────────
 *
 * `<unit meter="…">` dá a escala; `<up_axis>` diz qual eixo é o vertical.
 * Z_UP (SketchUp): kernel x = X, y = −Y (o Y do SketchUp aponta para o norte,
 * o do kernel para baixo na tela), z = Z. Y_UP: (X, Y, Z) → (X, −(−Z), Y) =
 * x = X, y = Z, z = Y. Tudo em mm inteiros no fim.
 */
import type { Point } from './blueprintKernel';
import { emendarColineares, type AberturaLida } from './emendaDeParedes';
import { descendentes, filho, filhos, lerXml, nomeLocal, type ElementoXml } from './xmlLeve';

export interface OpcoesDeReconhecimento {
  espessuraMinMm: number;
  espessuraMaxMm: number;
  comprimentoMinMm: number;
  alturaMinMm: number;
  /** ABERTURAS (P2.29): menor vão reconhecido (largura e altura). */
  vaoMinMm: number;
  /**
   * Duas paredes colineares, iguais, separadas por um buraco de piso a teto até
   * esta distância viram UMA parede com `passage`. 0 = nunca emendar (o buraco
   * fica sendo dois trechos de parede — e os ambientes dos dois lados, um só).
   */
  vaoLivreMaxMm: number;
  /**
   * Nós (grupos/componentes) ignorados pelo NOME — móveis, instalações,
   * luminárias, entorno. Um armário de 2 m tem duas faces paralelas a 600 mm e viraria
   * parede; o nome do grupo é a única pista que a malha dá. `null` = nada.
   * Entorno (18/12/2026): na FACHADA NOVA, 2.140 de 2.285 paredes eram do prédio
   * vizinho, no grupo "Vizinhanca do barulho pro entorno".
   */
  ignorarNos: RegExp | null;
}
export const IGNORAR_NOS_PADRAO = /mobili|m[oó]vel|furniture|instala|el[eé]tric|hidr|tubo|pipe|duto|duct|lumin|\bponto\b|\bquadro\b|\btrecho\b|entorno|vizinh/i;
export const OPCOES_PADRAO: OpcoesDeReconhecimento = { espessuraMinMm: 50, espessuraMaxMm: 600, comprimentoMinMm: 300, alturaMinMm: 1000, vaoMinMm: 300, vaoLivreMaxMm: 1500, ignorarNos: IGNORAR_NOS_PADRAO };

/** ABERTURAS (P2.29): o vão reconhecido numa parede — o retângulo onde as DUAS faces não têm triângulo. O tipo mora em `emendaDeParedes` (P2.33: o DXF usa o mesmo). */
export type { AberturaLida } from './emendaDeParedes';

export interface ParedeLida {
  a: Point;
  b: Point;
  espessuraMm: number;
  alturaMm: number;
  baseMm: number;
  comprimentoMm: number;
  /** Nome do nó (grupo/componente) que mais contribuiu com faces. */
  origem: string | null;
  /** ABERTURAS (P2.29), ordenadas por `offsetMm`. */
  aberturas: AberturaLida[];
}

export interface PavimentoLido {
  /** Cota da base das paredes deste grupo (mm). */
  elevationMm: number;
  alturaMm: number;
  paredes: ParedeLida[];
}

export interface ResumoCollada {
  unidadeM: number;
  upAxis: 'Z_UP' | 'Y_UP' | 'X_UP';
  geometrias: number;
  instancias: number;
  triangulos: number;
  verticais: number;
  planos: number;
  /** Planos verticais sem par (painéis, mobiliário, vidro solto). */
  planosSemPar: number;
  /** Pares recusados por altura/comprimento. */
  paresRecusados: { baixos: number; curtos: number };
  /** ABERTURAS (P2.29): quantas de cada tipo, no total das paredes. */
  aberturas: { portas: number; janelas: number; vaos: number };
  /** Triângulos deixados de fora por `ignorarNos` (nome do nó). */
  triangulosIgnoradosPorNome: number;
}

export interface ColladaPreparado {
  paredes: ParedeLida[];
  pavimentos: PavimentoLido[];
  resumo: ResumoCollada;
  avisos: string[];
  /** Os triângulos posicionados (mm, Z para cima), com o grupo de origem — o LOTE pelo grupo sai deles (09/12/2026). */
  triangulos: TrianguloNoMundo[];
}

type V3 = [number, number, number];
type M4 = number[]; // 16, row-major

const IDENT: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: M4, b: M4): M4 {
  const r = new Array<number>(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[i * 4 + j] += a[i * 4 + k] * b[k * 4 + j];
  return r;
}
function aplicar(m: M4, p: V3): V3 {
  const [x, y, z] = p;
  const w = m[12] * x + m[13] * y + m[14] * z + m[15] || 1;
  return [(m[0] * x + m[1] * y + m[2] * z + m[3]) / w, (m[4] * x + m[5] * y + m[6] * z + m[7]) / w, (m[8] * x + m[9] * y + m[10] * z + m[11]) / w];
}
const numeros = (t: string): number[] => t.trim().split(/\s+/).filter(Boolean).map(Number);

function matrizDoNo(no: ElementoXml): M4 {
  let m = IDENT;
  for (const f of no.filhos) {
    const nome = nomeLocal(f.nome);
    if (nome === 'matrix') {
      const v = numeros(f.texto);
      if (v.length === 16) m = mul(m, v);
    } else if (nome === 'translate') {
      const [x, y, z] = numeros(f.texto);
      m = mul(m, [1, 0, 0, x || 0, 0, 1, 0, y || 0, 0, 0, 1, z || 0, 0, 0, 0, 1]);
    } else if (nome === 'scale') {
      const [x, y, z] = numeros(f.texto);
      m = mul(m, [x ?? 1, 0, 0, 0, 0, y ?? 1, 0, 0, 0, 0, z ?? 1, 0, 0, 0, 0, 1]);
    } else if (nome === 'rotate') {
      const [x, y, z, graus] = numeros(f.texto);
      const c = Math.cos((graus * Math.PI) / 180);
      const s = Math.sin((graus * Math.PI) / 180);
      const l = Math.hypot(x, y, z) || 1;
      const [ux, uy, uz] = [x / l, y / l, z / l];
      const t = 1 - c;
      m = mul(m, [t * ux * ux + c, t * ux * uy - s * uz, t * ux * uz + s * uy, 0, t * ux * uy + s * uz, t * uy * uy + c, t * uy * uz - s * ux, 0, t * ux * uz - s * uy, t * uy * uz + s * ux, t * uz * uz + c, 0, 0, 0, 0, 1]);
    }
  }
  return m;
}

/** Os triângulos (índices em `posicoes`) de uma `<mesh>`: triangles, polylist e polygons. */
function triangulosDaMalha(mesh: ElementoXml): { posicoes: number[]; tris: number[] } | null {
  const fontes = new Map<string, number[]>();
  for (const s of filhos(mesh, 'source')) {
    const arr = filho(s, 'float_array');
    if (arr && s.atributos.id) fontes.set('#' + s.atributos.id, numeros(arr.texto));
  }
  const vertices = filho(mesh, 'vertices');
  if (!vertices) return null;
  const posInput = filhos(vertices, 'input').find((i) => i.atributos.semantic === 'POSITION');
  const posicoes = posInput ? fontes.get(posInput.atributos.source ?? '') : undefined;
  if (!posicoes) return null;
  const idVertices = '#' + (vertices.atributos.id ?? '');
  const tris: number[] = [];
  for (const prim of mesh.filhos) {
    const tipo = nomeLocal(prim.nome);
    if (tipo !== 'triangles' && tipo !== 'polylist' && tipo !== 'polygons') continue;
    const inputs = filhos(prim, 'input');
    const vtx = inputs.find((i) => i.atributos.semantic === 'VERTEX' && i.atributos.source === idVertices) ?? inputs.find((i) => i.atributos.semantic === 'VERTEX');
    if (!vtx) continue;
    const offset = Number(vtx.atributos.offset ?? 0);
    const passo = Math.max(...inputs.map((i) => Number(i.atributos.offset ?? 0))) + 1;
    const lerP = (p: ElementoXml): number[] => {
      const v = numeros(p.texto);
      const saida: number[] = [];
      for (let i = offset; i < v.length; i += passo) saida.push(v[i]);
      return saida;
    };
    if (tipo === 'triangles') {
      // Laço, nunca `push(...lerP(p))`: o SketchUp põe a malha inteira de um material num <p> só, e milhões de
      // argumentos estouram a pilha (TERRAÇO r8, 153 MB).
      for (const p of filhos(prim, 'p')) for (const i of lerP(p)) tris.push(i);
    } else if (tipo === 'polylist') {
      const vcount = numeros(filho(prim, 'vcount')?.texto ?? '');
      const idx = filhos(prim, 'p').flatMap(lerP);
      let c = 0;
      for (const k of vcount) {
        for (let j = 1; j + 1 < k; j++) tris.push(idx[c], idx[c + j], idx[c + j + 1]);
        c += k;
      }
    } else {
      for (const p of filhos(prim, 'p')) {
        const idx = lerP(p);
        for (let j = 1; j + 1 < idx.length; j++) tris.push(idx[0], idx[j], idx[j + 1]);
      }
    }
  }
  return { posicoes, tris };
}

export interface TrianguloNoMundo {
  p: [V3, V3, V3];
  origem: string | null;
}

/** Lê o COLLADA e devolve os triângulos já em mm, no referencial do kernel (x, y em planta, z para cima). */
export function trianguloesDoCollada(texto: string, ignorarNos: RegExp | null = null): { triangulos: TrianguloNoMundo[]; resumo: Pick<ResumoCollada, 'unidadeM' | 'upAxis' | 'geometrias' | 'instancias' | 'triangulos' | 'triangulosIgnoradosPorNome'>; avisos: string[] } {
  const raiz = lerXml(texto);
  if (nomeLocal(raiz.nome) !== 'COLLADA') throw new Error('Não é um arquivo COLLADA (.dae): a raiz não é <COLLADA>.');
  const avisos: string[] = [];
  const asset = filho(raiz, 'asset');
  const unidadeM = Number(filho(asset ?? raiz, 'unit')?.atributos.meter ?? 1) || 1;
  const up = (filho(asset ?? raiz, 'up_axis')?.texto.trim().toUpperCase() ?? 'Y_UP') as ResumoCollada['upAxis'];
  const geometrias = new Map<string, { posicoes: number[]; tris: number[] }>();
  for (const g of descendentes(raiz, 'geometry')) {
    const mesh = filho(g, 'mesh');
    if (!mesh || !g.atributos.id) continue;
    const t = triangulosDaMalha(mesh);
    if (t && t.tris.length) geometrias.set('#' + g.atributos.id, t);
  }
  const nosDaBiblioteca = new Map<string, ElementoXml>();
  for (const lib of descendentes(raiz, 'library_nodes')) for (const n of descendentes(lib, 'node')) if (n.atributos.id) nosDaBiblioteca.set('#' + n.atributos.id, n);

  const triangulos: TrianguloNoMundo[] = [];
  let instancias = 0;
  let ignoradosPorNome = 0;
  const paraKernel = (v: V3): V3 => {
    const [X, Y, Z] = v.map((c) => c * unidadeM * 1000) as V3;
    if (up === 'Z_UP') return [X, -Y, Z];
    if (up === 'X_UP') return [-Y, -Z, X];
    return [X, Z, Y]; // Y_UP
  };
  // `deBiblioteca`: dentro de um componente (library_nodes) o nome que vale é o da INSTÂNCIA na cena ("Parede A"), não o da definição ("Parede tipo").
  const visitar = (no: ElementoXml, acumulada: M4, nomePai: string | null, profundidade: number, deBiblioteca = false) => {
    if (profundidade > 32) return;
    const m = mul(acumulada, matrizDoNo(no));
    const nome = deBiblioteca ? (nomePai ?? no.atributos.name ?? no.atributos.id ?? null) : (no.atributos.name ?? no.atributos.id ?? nomePai);
    for (const ig of filhos(no, 'instance_geometry')) {
      const g = geometrias.get(ig.atributos.url ?? '');
      if (!g) continue;
      instancias++;
      // Ignorar por NOME: o nó (ou um ancestral) diz que é móvel/instalação — não vira parede.
      if (ignorarNos && nome && ignorarNos.test(nome)) {
        ignoradosPorNome += Math.floor(g.tris.length / 3);
        continue;
      }
      for (let i = 0; i + 2 < g.tris.length; i += 3) {
        const p = [g.tris[i], g.tris[i + 1], g.tris[i + 2]].map((k) => paraKernel(aplicar(m, [g.posicoes[3 * k], g.posicoes[3 * k + 1], g.posicoes[3 * k + 2]]))) as [V3, V3, V3];
        if (p.some((q) => q.some((c) => !Number.isFinite(c)))) continue;
        triangulos.push({ p, origem: nome ?? null });
      }
    }
    for (const inst of filhos(no, 'instance_node')) {
      const alvo = nosDaBiblioteca.get(inst.atributos.url ?? '');
      if (alvo) visitar(alvo, m, nome ?? null, profundidade + 1, true);
      else avisos.push(`instance_node ${inst.atributos.url ?? '?'} não encontrado em library_nodes`);
    }
    for (const f of filhos(no, 'node')) visitar(f, m, nome ?? null, profundidade + 1, deBiblioteca);
  };
  const cenas = descendentes(raiz, 'visual_scene');
  if (cenas.length === 0) avisos.push('Sem <visual_scene>: nenhuma instância; as geometrias não foram posicionadas.');
  for (const cena of cenas) for (const n of filhos(cena, 'node')) visitar(n, IDENT, null, 0);
  return { triangulos, resumo: { unidadeM, upAxis: up, geometrias: geometrias.size, instancias, triangulos: triangulos.length, triangulosIgnoradosPorNome: ignoradosPorNome }, avisos };
}

// ─── Reconhecimento de paredes ──────────────────────────────────────────────

interface Plano {
  /** Direção unitária em planta (normal do plano), canônica: nx > 0 ou (nx == 0 e ny > 0). */
  nx: number;
  ny: number;
  /** Afastamento da origem ao longo da normal (mm). */
  d: number;
  /** Intervalos ocupados ao longo de u = (−ny, nx), já unidos. */
  /** `origens`: nó de origem → comprimento de face que ele contribuiu (o maior dá o nome da parede). */
  trechos: { t0: number; t1: number; z0: number; z1: number; origens: Map<string, number> }[];
  /** ABERTURAS (P2.29): as projeções CRUAS das faces (sem união) — é nelas que se procura o buraco. */
  faces: { t0: number; t1: number; z0: number; z1: number }[];
}

/**
 * FOLGA NOS LIMITES (17/12/2026): medida que bate EXATAMENTE num limite — pilar de 200 × 400 contra "comprimento ≥ 2×
 * espessura", plano a 50,000 mm de outro contra "painel fino < 50 mm", faces de dois andares que se TOCAM em z = 3,00 m
 * — não pode entrar ou sair conforme um ruído de 0,001 mm na leitura (no BERNARDINO real, mudava paredes). Vale o
 * valor nominal: o que está exatamente no limite fica do lado de antes.
 */
const FOLGA_MM = 0.5;

/**
 * Une as projeções das faces de um plano em trechos. Duas faces entram no
 * mesmo trecho quando se tocam ao longo do plano (emenda ≤ 20 mm) E se
 * sobrepõem em Z: a borda da laje (2,80–2,92 m) que passa sobre a testa da
 * parede (0–2,80 m) fica em trecho próprio — senão a testa "ganharia" a altura
 * da laje e a laje a altura da parede. Repete até nada mais unir (a ordem em
 * que as faces chegam não pode mudar o resultado).
 */
function unirTrechos(itens: { t0: number; t1: number; z0: number; z1: number; origem: string | null }[], emendaMm = 20): Plano['trechos'] {
  let trechos: Plano['trechos'] = itens.map((it) => ({ t0: it.t0, t1: it.t1, z0: it.z0, z1: it.z1, origens: new Map(it.origem ? [[it.origem, it.t1 - it.t0]] : []) }));
  let mudou = true;
  while (mudou) {
    mudou = false;
    const saida: Plano['trechos'] = [];
    for (const t of trechos.sort((x, y) => x.t0 - y.t0)) {
      const alvo = saida.find((u) => t.t0 <= u.t1 + emendaMm + FOLGA_MM && t.t1 >= u.t0 - emendaMm - FOLGA_MM && Math.min(t.z1, u.z1) - Math.max(t.z0, u.z0) > FOLGA_MM);
      if (alvo) {
        alvo.t0 = Math.min(alvo.t0, t.t0);
        alvo.t1 = Math.max(alvo.t1, t.t1);
        alvo.z0 = Math.min(alvo.z0, t.z0);
        alvo.z1 = Math.max(alvo.z1, t.z1);
        for (const [o, c] of t.origens) alvo.origens.set(o, (alvo.origens.get(o) ?? 0) + c);
        mudou = true;
      } else saida.push(t);
    }
    trechos = saida;
  }
  return trechos.sort((x, y) => x.t0 - y.t0);
}

/**
 * Grupos de DIREÇÃO por pico (ver `planosVerticais`, passo 1). `faces` em ordem de ângulo (desenrolado, sem volta).
 * Rodada 1, só as faces largas: o pico é a face com mais área a até ±0,05° dela; o centro do grupo é o ângulo médio
 * (pela área) das faces largas livres nessa janela, e o grupo leva TODA face livre — larga ou estreita — a até 0,5°
 * desse centro. Depois o próximo pico entre as livres. Rodada 2: o mesmo, com as faces que sobraram (todas estreitas).
 * O `centro` devolvido — a direção da normal do grupo — é o ângulo médio das faces largas do grupo INTEIRO: com o do
 * pico, uma placa 0,3° fora dele, de 4 m, tinha os dois triângulos a 7 mm de d e se partia em dois planos.
 */
function gruposPorPico<F extends { ang: number; area: number; larga: boolean }>(faces: readonly F[]): { centro: number; faces: F[] }[] {
  const JANELA_PICO = 0.05, RAIO = 0.5;
  const n = faces.length;
  const livre = new Uint8Array(n).fill(1);
  // Próxima posição livre a partir de k (com atalho), para varrer cada janela sem repassar as já tomadas.
  const prox = Int32Array.from({ length: n + 1 }, (_, k) => k);
  const proxLivre = (k: number): number => {
    let r = k;
    while (prox[r] !== r) r = prox[r];
    while (prox[k] !== r) {
      const seg = prox[k];
      prox[k] = r;
      k = seg;
    }
    return r;
  };
  const tomar = (k: number) => {
    livre[k] = 0;
    prox[k] = k + 1;
  };
  /** Primeira posição com ângulo >= alvo. */
  const desde = (alvo: number) => {
    let lo = 0, hi = n;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (faces[m].ang < alvo) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const grupos: { centro: number; faces: F[] }[] = [];
  const rodada = (candidata: (k: number) => boolean) => {
    const cands: number[] = [];
    for (let k = 0; k < n; k++) if (livre[k] && candidata(k)) cands.push(k);
    // Densidade de cada candidata: área das candidatas a até ±JANELA_PICO (dois ponteiros).
    const dens = new Float64Array(cands.length);
    let a = 0, b = 0, soma = 0;
    for (let j = 0; j < cands.length; j++) {
      const ang = faces[cands[j]].ang;
      while (b < cands.length && faces[cands[b]].ang <= ang + JANELA_PICO) soma += faces[cands[b++]].area;
      while (faces[cands[a]].ang < ang - JANELA_PICO) soma -= faces[cands[a++]].area;
      dens[j] = soma;
    }
    const ordem = cands.map((_, j) => j).sort((x, y) => dens[y] - dens[x] || cands[x] - cands[y]);
    for (const j of ordem) {
      const k0 = cands[j];
      if (!livre[k0]) continue;
      let sa = 0, area = 0;
      for (let k = proxLivre(desde(faces[k0].ang - JANELA_PICO)); k < n && faces[k].ang <= faces[k0].ang + JANELA_PICO; k = proxLivre(k + 1)) {
        if (!candidata(k)) continue;
        sa += faces[k].ang * faces[k].area;
        area += faces[k].area;
      }
      const centro = sa / area;
      const g: F[] = [];
      let sg = 0, ag = 0;
      for (let k = proxLivre(desde(centro - RAIO)); k < n && faces[k].ang <= centro + RAIO; k = proxLivre(k + 1)) {
        g.push(faces[k]);
        tomar(k);
        if (candidata(k)) {
          sg += faces[k].ang * faces[k].area;
          ag += faces[k].area;
        }
      }
      grupos.push({ centro: sg / ag, faces: g });
    }
  };
  rodada((k) => faces[k].larga);
  rodada(() => true);
  return grupos;
}

/**
 * Agrupa as faces verticais por plano: mesma DIREÇÃO (a até 0,5°) e mesmo AFASTAMENTO.
 *
 * ⚠️ ESTÁVEL A RUÍDO (17/12/2026). Antes, cada triângulo ia para uma caixinha fixa de 0,5° × 5 mm, com o afastamento
 * calculado pela normal DELE. Longe da origem o afastamento d = n·p amplifica o erro da normal (a 150 m, 0,00001 rad
 * = 1,5 mm), e o mesmo plano físico se espalhava por caixinhas vizinhas: no BERNARDINO real, mudar os vértices em
 * 0,001 mm levava as paredes de 79 a 16–33; a mesma geometria lida por dois caminhos (COLLADA × cena instanciada do
 * OpenSKP, diferença < 1 mm) dava 79 × 83. Regra geral: nenhum corte cai onde o ruído decide. Agora:
 *   1. direção (a reta da face, 0–180°): o círculo é aberto no MAIOR vão sem faces — não em ±90°, onde fica toda
 *      parede alinhada a y e o sinal da normal virava com o ruído. Grupos POR PICO (`gruposPorPico`): a direção com mais
 *      área leva tudo a até 0,5° dela, depois a próxima. Num prédio real (predio4) as faces não formam picos
 *      isolados: há face larga em quase todo centésimo de grau de 179,2° a 0,3° — encadear (salto ≤ 0,1°, largura
 *      ≤ 0,5°) cortava esse contínuo onde o ruído mandasse, e um plano a 0,46° da parede, com d pela normal dele
 *      (a 10 m da origem, 80 mm de diferença), a tornava "painel fino". Os picos nascem só das faces com 20 mm ou mais
 *      de largura na horizontal (a direção de um filete de caixilho de 1 mm o ruído vira em 0,06°);
 *   2. a normal do grupo é a do centro dele — com o sentido dado pela abertura do círculo, o mesmo para todos;
 *   3. afastamento: com a normal DO GRUPO, cada face em ordem de d; um plano novo começa num salto > 5 mm (+ a folga
 *      de 0,5 mm). Sem limite de largura: ele cortava a pilha de faces de um caixilho onde o ruído mandasse. O salto
 *      não pode ser menor: uma face 0,3° fora do centro do grupo, de 4 m, tem os triângulos a 3,5 mm de d um do
 *      outro. (O encadeamento junta no mesmo plano coisas distantes no mesmo alinhamento — por isso "fino" é por
 *      TRECHO em `paredesDosPlanos`.)
 * A ordem dos planos é a da primeira face de cada um no arquivo (como antes: decide empates no pareamento).
 */
export function planosVerticais(triangulos: readonly TrianguloNoMundo[]): { planos: Plano[]; verticais: number } {
  type Face = { i: number; t: TrianguloNoMundo; ang: number; area: number; larga: boolean };
  let faces: Face[] = [];
  triangulos.forEach((t, i) => {
    const [a, b, c] = t.p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const comp = Math.hypot(nx, ny, nz);
    // Triângulo degenerado (altura < 0,01 mm, dez vezes a precisão da leitura): a normal é o ruído que decide. No
    // Apto 32 real, um fio horizontal de 27 mm, com 0,001 mm de ruído em z, virava "face vertical" de altura zero —
    // e a face da parede a 47 mm dele, "painel fino".
    const maiorLado = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    if (comp < 1e-6 || comp / maiorLado < 0.01) return;
    if (Math.abs(nz) / comp > 0.05) return; // não vertical
    let ang = (Math.atan2(ny, nx) * 180) / Math.PI;
    if (ang < 0) ang += 180;
    if (ang >= 180) ang -= 180;
    const largura = Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy), Math.hypot(c[0] - b[0], c[1] - b[1]));
    faces.push({ i, t, ang, area: comp / 2, larga: largura >= 20 });
  });

  // 1. Direção: abre o círculo no maior vão; daí em diante, ângulo "desenrolado" em [início, início + 180).
  faces.sort((x, y) => x.ang - y.ang || x.i - y.i);
  if (faces.length) {
    let corte = 0, maior = faces[0].ang + 180 - faces[faces.length - 1].ang;
    for (let k = 1; k < faces.length; k++) {
      if (faces[k].ang - faces[k - 1].ang > maior) {
        maior = faces[k].ang - faces[k - 1].ang;
        corte = k;
      }
    }
    for (let k = 0; k < corte; k++) faces[k].ang += 180;
    faces = faces.slice(corte).concat(faces.slice(0, corte));
  }
  const direcoes = gruposPorPico(faces);

  // 2 e 3. Normal do grupo e afastamento.
  const SALTO_D = 5 + FOLGA_MM;
  const grupos: { primeira: number; nx: number; ny: number; d: number; itens: { t0: number; t1: number; z0: number; z1: number; origem: string | null }[] }[] = [];
  for (const { centro, faces: g } of direcoes) {
    const nx = Math.cos((centro * Math.PI) / 180), ny = Math.sin((centro * Math.PI) / 180);
    const comD = g.map((f) => {
      const [a, b, c] = f.t.p;
      return { f, d: (nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1])) / 3 };
    });
    comD.sort((x, y) => x.d - y.d || x.f.i - y.f.i);
    let atual: typeof comD = [];
    const fechar = () => {
      if (!atual.length) return;
      let area = 0, sd = 0, primeira = Infinity;
      const itens = atual.map(({ f, d }) => {
        area += f.area;
        sd += d * f.area;
        primeira = Math.min(primeira, f.i);
        const ts = f.t.p.map((p) => -ny * p[0] + nx * p[1]);
        const zs = f.t.p.map((p) => p[2]);
        return { t0: Math.min(...ts), t1: Math.max(...ts), z0: Math.min(...zs), z1: Math.max(...zs), origem: f.t.origem };
      });
      grupos.push({ primeira, nx, ny, d: sd / area, itens });
      atual = [];
    };
    for (const x of comD) {
      if (atual.length && x.d - atual[atual.length - 1].d > SALTO_D) fechar();
      atual.push(x);
    }
    fechar();
  }
  grupos.sort((x, y) => x.primeira - y.primeira);
  const planos: Plano[] = grupos.map((g) => ({ nx: g.nx, ny: g.ny, d: g.d, trechos: unirTrechos(g.itens), faces: g.itens.map((it) => ({ t0: it.t0, t1: it.t1, z0: it.z0, z1: it.z1 })) }));
  return { planos, verticais: faces.length };
}

/**
 * O ÍNDICE DOS PLANOS (17/12/2026): os candidatos a par de um plano — os paralelos (|cos| > 0,99996, ~0,51°) a até
 * `alcanceMm` de afastamento — sem comparar com todos. Antes, cada plano olhava todos os outros, duas vezes: 35 mil
 * planos no TERRAÇO real (.skp) eram ~16 s a cada hipótese mudada no painel.
 *
 * Faixas de 1° de direção (a reta, módulo 180°: a normal e a oposta caem na mesma faixa, e a faixa dá a volta);
 * dentro da faixa, os planos em ordem de `d`. Dois planos paralelos pela regra estão na
 * mesma faixa ou em faixas vizinhas. A busca devolve um SUPERCONJUNTO, em ordem de `planos` — quem chama aplica as
 * mesmas condições de antes, e a ordem (que decide empate) não muda.
 */
function indiceDosPlanos(planos: readonly Plano[]): (A: Plano, alcanceMm: number) => Plano[] {
  const FAIXAS = 180;
  const faixa = (p: Plano) => (((Math.floor((Math.atan2(p.ny, p.nx) * 180) / Math.PI + 90) % FAIXAS) + FAIXAS) % FAIXAS);
  const posicao = new Map<Plano, number>();
  const porFaixa: number[][] = Array.from({ length: FAIXAS }, () => []);
  planos.forEach((p, i) => {
    posicao.set(p, i);
    porFaixa[faixa(p)].push(i);
  });
  for (const lista of porFaixa) lista.sort((x, y) => planos[x].d - planos[y].d);
  /** Primeira posição da lista com `d >= alvo`. */
  const primeiro = (lista: number[], alvo: number) => {
    let lo = 0, hi = lista.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (planos[lista[m]].d < alvo) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  return (A, alcanceMm) => {
    const f = faixa(A);
    const achados: number[] = [];
    for (const k of new Set([(f + FAIXAS - 1) % FAIXAS, f, (f + 1) % FAIXAS])) {
      const lista = porFaixa[k];
      for (let i = primeiro(lista, A.d - alcanceMm); i < lista.length && planos[lista[i]].d <= A.d + alcanceMm; i++) achados.push(lista[i]);
    }
    const eu = posicao.get(A);
    return achados.filter((i) => i !== eu).sort((x, y) => x - y).map((i) => planos[i]);
  };
}

/** O volume de uma parede no referencial do plano dela: afastamento (d0–d1), ao longo (t0–t1) e altura (z0–z1). */
type Volume = { direcao: string; d0: number; d1: number; t0: number; t1: number; z0: number; z1: number };

/**
 * As paredes inteiras dentro de outra mais grossa (ver `paredesDosPlanos`). Só entre volumes da mesma direção — os
 * planos de um grupo de direção têm a MESMA normal (`planosVerticais`). Por direção, em ordem de d0: quem contém
 * está a até `espessuraMaxMm` antes.
 */
function dentroDeOutra(volumes: readonly Volume[], espessuraMaxMm: number): Set<number> {
  const porDirecao = new Map<string, number[]>();
  volumes.forEach((v, i) => {
    const lista = porDirecao.get(v.direcao);
    if (lista) lista.push(i);
    else porDirecao.set(v.direcao, [i]);
  });
  const dentro = new Set<number>();
  const F = FOLGA_MM;
  const contem = (w: Volume, v: Volume) =>
    w.d1 - w.d0 > v.d1 - v.d0 && w.d0 - F <= v.d0 && v.d1 <= w.d1 + F && w.t0 - F <= v.t0 && v.t1 <= w.t1 + F && w.z0 - F <= v.z0 && v.z1 <= w.z1 + F;
  for (const lista of porDirecao.values()) {
    lista.sort((x, y) => volumes[x].d0 - volumes[y].d0);
    for (let j = 0; j < lista.length; j++) {
      const v = volumes[lista[j]];
      let k = j;
      while (k > 0 && volumes[lista[k - 1]].d0 >= v.d0 - espessuraMaxMm - F) k--;
      for (; k < lista.length && volumes[lista[k]].d0 <= v.d0 + F; k++) {
        if (k !== j && contem(volumes[lista[k]], v)) {
          dentro.add(lista[j]);
          break;
        }
      }
    }
  }
  return dentro;
}

/**
 * Reconhece paredes nos planos verticais pareados.
 *
 * Duas escolhas que os casos reais forçaram:
 * - Trecho FINO (tem um paralelo a menos de `espessuraMinMm` sobreposto a ele)
 *   é painel de porta/janela ou vidro: sai do jogo — como face A e como par.
 *   Sem isso a face da porta (a 55 mm da face da parede) virava "parede".
 *   ⚠️ Por TRECHO, não pelo plano inteiro (17/12/2026): no TERRAÇO real, a
 *   platibanda e uma jardineira 2 m adiante têm a face no mesmo x; a jardineira
 *   tem a outra face a 11 mm, e o plano todo — platibanda junto — saía do jogo.
 * - Parede DENTRO de outra (mais grossa, contendo-a em planta, comprimento e
 *   altura) é peça do vão — o vidro da janela, uma face só no meio da parede,
 *   pareado com cada face dela: sai. Antes isso só não acontecia quando o vidro
 *   dividia o plano com a folha da porta (fina), e o plano todo saía.
 * - Para cada trecho de face, o par escolhido é o que mais COBRE o trecho
 *   (empate: o mais próximo), não simplesmente o mais próximo: entre as duas
 *   faces de uma parede ficam as testas das paredes perpendiculares, e a mais
 *   próxima quase nunca é a face oposta.
 */
export function paredesDosPlanos(planos: readonly Plano[], o: OpcoesDeReconhecimento = OPCOES_PADRAO): { paredes: ParedeLida[]; semPar: number; baixos: number; curtos: number } {
  const paredes: ParedeLida[] = [];
  const volumes: Volume[] = [];
  const chaves = new Set<string>();
  const usados = new Set<Plano>();
  let baixos = 0;
  let curtos = 0;
  const paralelos = (a: Plano, b: Plano) => Math.abs(a.nx * b.nx + a.ny * b.ny) > 0.99996; // ~0,5°
  const vizinhos = indiceDosPlanos(planos);
  const finos = new Set<Plano['trechos'][number]>();
  for (const A of planos) {
    for (const B of vizinhos(A, o.espessuraMinMm)) {
      if (!paralelos(A, B) || Math.abs(B.d - A.d) <= 0.5 || Math.abs(B.d - A.d) >= o.espessuraMinMm - FOLGA_MM) continue;
      for (const ta of A.trechos) if (B.trechos.some((tb) => Math.min(ta.t1, tb.t1) - Math.max(ta.t0, tb.t0) > 1)) finos.add(ta);
    }
  }
  const todoFino = (p: Plano) => p.trechos.length > 0 && p.trechos.every((t) => finos.has(t));
  for (const A of planos) {
    if (todoFino(A)) continue;
    const candidatos = vizinhos(A, o.espessuraMaxMm + FOLGA_MM).filter((B) => !todoFino(B) && paralelos(A, B) && Math.abs(B.d - A.d) >= o.espessuraMinMm - FOLGA_MM && Math.abs(B.d - A.d) <= o.espessuraMaxMm + FOLGA_MM);
    for (const lado of [1, -1] as const) {
      for (const tr of A.trechos) {
        if (finos.has(tr)) continue;
        let melhor: { B: Plano; tb: Plano['trechos'][number]; t0: number; t1: number; z0: number; z1: number; dist: number; cobertura: number } | null = null;
        let viuBaixo = false;
        for (const B of candidatos) {
          const dist = B.d - A.d;
          if (Math.sign(dist) !== lado) continue;
          for (const tb of B.trechos) {
            if (finos.has(tb)) continue;
            const t0 = Math.max(tr.t0, tb.t0);
            const t1 = Math.min(tr.t1, tb.t1);
            if (t1 - t0 < 1) continue;
            // A faixa de Z COMUM às duas faces: a borda da laje (2,80–2,92 m) sobre a face da parede (0–2,80 m) não é parede.
            const z0 = Math.max(tr.z0, tb.z0);
            const z1 = Math.min(tr.z1, tb.z1);
            if (z1 - z0 < o.alturaMinMm - FOLGA_MM) {
              viuBaixo = true;
              continue;
            }
            // A sobreposição tem de cobrir a maior parte da face MENOR do par: a testa de uma parede
            // perpendicular (150 mm) tocando 75 mm de uma face longa não é parede de 75 mm.
            if (t1 - t0 < 0.6 * Math.min(tr.t1 - tr.t0, tb.t1 - tb.t0)) continue;
            const cobertura = (t1 - t0) / Math.max(1, tr.t1 - tr.t0);
            if (!melhor || cobertura > melhor.cobertura + 1e-9 || (Math.abs(cobertura - melhor.cobertura) <= 1e-9 && Math.abs(dist) < Math.abs(melhor.dist))) melhor = { B, tb, t0, t1, z0, z1, dist, cobertura };
          }
        }
        if (!melhor) {
          if (viuBaixo) baixos++;
          continue;
        }
        const espessura = Math.abs(melhor.dist);
        const comprimento = melhor.t1 - melhor.t0;
        const { z0, z1 } = melhor;
        if (comprimento < o.comprimentoMinMm - FOLGA_MM || comprimento < 2 * espessura - FOLGA_MM) {
          curtos++;
          continue;
        }
        const dm = (A.d + melhor.B.d) / 2;
        const ponto = (t: number): Point => ({ x: Math.round(A.nx * dm - A.ny * t), y: Math.round(A.ny * dm + A.nx * t) });
        const pa = ponto(melhor.t0);
        const pb = ponto(melhor.t1);
        // A chave leva a COTA da base: um sobrado tem a mesma parede em planta em dois pavimentos (P2.32).
        const chave = [pa.x, pa.y, pb.x, pb.y, Math.round(espessura), Math.round(z0)].join('|');
        const chaveInv = [pb.x, pb.y, pa.x, pa.y, Math.round(espessura), Math.round(z0)].join('|');
        usados.add(A);
        usados.add(melhor.B);
        if (chaves.has(chave) || chaves.has(chaveInv)) continue;
        chaves.add(chave);
        const origens = new Map<string, number>();
        for (const [o, c] of [...tr.origens, ...melhor.tb.origens]) origens.set(o, (origens.get(o) ?? 0) + c);
        const origem = [...origens.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
        // A parede nasce em `pa` = t0 e cresce no sentido de u: o offset da abertura é medido a partir de t0.
        const aberturas = aberturasDaParede(A, melhor.B, melhor.t0, melhor.t1, z0, z1, o).map((ab) => ({ ...ab, offsetMm: Math.round(ab.offsetMm) }));
        paredes.push({ a: pa, b: pb, espessuraMm: Math.round(espessura), alturaMm: Math.round(z1 - z0), baseMm: Math.round(z0), comprimentoMm: Math.round(comprimento), origem, aberturas });
        volumes.push({ direcao: `${A.nx},${A.ny}`, d0: Math.min(A.d, melhor.B.d), d1: Math.max(A.d, melhor.B.d), t0: melhor.t0, t1: melhor.t1, z0, z1 });
      }
    }
  }
  const dentro = dentroDeOutra(volumes, o.espessuraMaxMm);
  return { paredes: emendarVaosLivres(paredes.filter((_, i) => !dentro.has(i)), o), semPar: planos.filter((p) => !usados.has(p) && !todoFino(p)).length, baixos, curtos };
}

/**
 * ABERTURAS (P2.29): os retângulos, na faixa da parede `[t0,t1] × [z0,z1]`,
 * onde NENHUMA das duas faces tem triângulo. Varre colunas de `PASSO_MM` ao
 * longo do plano; em cada coluna, a união das coberturas em Z das faces de A
 * e de B; o que sobra é buraco. Colunas vizinhas com o mesmo buraco (±30 mm)
 * formam um retângulo. Fora: menor que `vaoMinMm`, e o que encosta nas
 * pontas da parede (é canto/testa, não vão).
 *
 *   base do buraco ≤ 50 mm acima do piso e topo ≥ 50 mm abaixo do teto → passage
 *   base ≤ 50 mm acima do piso → door · senão → window (peitoril = base − piso)
 */
const PASSO_MM = 50;
const TOLERANCIA_Z_MM = 30;
export function aberturasDaParede(A: Plano, B: Plano, t0: number, t1: number, z0: number, z1: number, o: OpcoesDeReconhecimento = OPCOES_PADRAO): AberturaLida[] {
  const L = t1 - t0;
  if (L < 2 * PASSO_MM || z1 - z0 < o.vaoMinMm) return [];
  const faces = [...A.faces, ...B.faces].filter((f) => f.t1 > t0 && f.t0 < t1 && f.z1 > z0 && f.z0 < z1);
  /** Os buracos (intervalos de Z não cobertos) na coluna centrada em `t`. */
  const buracosEm = (t: number): [number, number][] => {
    const cobertos = faces.filter((f) => f.t0 <= t && f.t1 >= t).map((f) => [Math.max(z0, f.z0), Math.min(z1, f.z1)] as [number, number]).sort((x, y) => x[0] - y[0]);
    const saida: [number, number][] = [];
    let cursor = z0;
    for (const [a, b] of cobertos) {
      if (a - cursor > 1) saida.push([cursor, a]);
      cursor = Math.max(cursor, b);
    }
    if (z1 - cursor > 1) saida.push([cursor, z1]);
    return saida;
  };
  // Retângulos abertos: buracos iguais em colunas consecutivas.
  type Aberto = { tIni: number; tFim: number; zInf: number; zSup: number };
  const abertos: Aberto[] = [];
  const fechados: Aberto[] = [];
  const n = Math.floor(L / PASSO_MM);
  for (let k = 0; k <= n; k++) {
    const t = t0 + Math.min(L, (k + 0.5) * PASSO_MM);
    const tCol0 = t0 + k * PASSO_MM;
    const tCol1 = Math.min(t1, t0 + (k + 1) * PASSO_MM);
    const buracos = k === n && tCol1 - tCol0 < 1 ? [] : buracosEm(t);
    const continuam = new Set<Aberto>();
    for (const [bi, bs] of buracos) {
      const igual = abertos.find((ab) => Math.abs(ab.zInf - bi) <= TOLERANCIA_Z_MM && Math.abs(ab.zSup - bs) <= TOLERANCIA_Z_MM && !continuam.has(ab));
      if (igual) {
        igual.tFim = tCol1;
        continuam.add(igual);
      } else {
        const novo = { tIni: tCol0, tFim: tCol1, zInf: bi, zSup: bs };
        abertos.push(novo);
        continuam.add(novo);
      }
    }
    for (const ab of [...abertos]) {
      if (!continuam.has(ab)) {
        fechados.push(ab);
        abertos.splice(abertos.indexOf(ab), 1);
      }
    }
  }
  fechados.push(...abertos);
  const saida: AberturaLida[] = [];
  for (const ab of fechados) {
    const largura = ab.tFim - ab.tIni;
    const altura = ab.zSup - ab.zInf;
    if (largura < o.vaoMinMm || altura < o.vaoMinMm) continue;
    // Encosta na ponta da parede: canto ou testa, não vão.
    if (ab.tIni - t0 < PASSO_MM || t1 - ab.tFim < PASSO_MM) continue;
    const noPiso = ab.zInf - z0 <= 50;
    const noTeto = z1 - ab.zSup <= 50;
    const kind: AberturaLida['kind'] = noPiso && noTeto ? 'passage' : noPiso ? 'door' : 'window';
    saida.push({ kind, offsetMm: ab.tIni - t0, widthMm: Math.round(largura), heightMm: Math.round(noPiso ? altura + (ab.zInf - z0) : altura), sillMm: noPiso ? 0 : Math.round(ab.zInf - z0) });
  }
  return saida.sort((x, y) => x.offsetMm - y.offsetMm);
}

/**
 * VÃO LIVRE (P2.29): sem verga nem peitoril não há face nenhuma no vão, e o
 * reconhecimento devolve duas paredes colineares com um buraco entre elas.
 * Se são da mesma espessura, na mesma linha, na mesma faixa de Z e o buraco
 * cabe numa passagem (≥ `vaoMinMm`, ≤ `vaoLivreMaxMm`), viram UMA parede com `passage`.
 */
export function emendarVaosLivres(paredes: ParedeLida[], o: OpcoesDeReconhecimento = OPCOES_PADRAO): ParedeLida[] {
  // A geometria da emenda é compartilhada com o DXF (P2.33, `emendaDeParedes`); aqui o buraco é sempre vão livre.
  return emendarColineares(paredes, {
    vaoMinMm: o.vaoMinMm,
    vaoMaxMm: o.vaoLivreMaxMm,
    compativeis: (p, q) => Math.abs(q.baseMm - p.baseMm) <= 30 && Math.abs(q.alturaMm - p.alturaMm) <= 30,
    // Parede atravessada no buraco (o outro lado do corredor): duas paredes, não um vão.
    classificar: (v) => (v.atravessada ? null : { kind: 'passage', offsetMm: v.offsetMm, widthMm: v.larguraMm, heightMm: v.antes.alturaMm, sillMm: 0 }),
    fundir: (antes, depois) => ({ origem: antes.origem ?? depois.origem }),
  });
}

/** Agrupa as paredes por cota de base (pavimentos), a 300 mm de tolerância. */
export function pavimentosDasParedes(paredes: readonly ParedeLida[]): PavimentoLido[] {
  const ordenadas = [...paredes].sort((a, b) => a.baseMm - b.baseMm);
  const grupos: PavimentoLido[] = [];
  for (const p of ordenadas) {
    const g = grupos[grupos.length - 1];
    if (g && p.baseMm - g.elevationMm <= 300) g.paredes.push(p);
    else grupos.push({ elevationMm: p.baseMm, alturaMm: 0, paredes: [p] });
  }
  for (const g of grupos) {
    const alturas = g.paredes.map((p) => p.alturaMm).sort((a, b) => a - b);
    g.alturaMm = alturas[Math.floor(alturas.length / 2)] ?? 2800;
    g.elevationMm = Math.round(g.elevationMm / 10) * 10;
  }
  return grupos;
}

/**
 * O ARQUIVO LIDO, antes das hipóteses (17/12/2026): triângulos e planos só dependem de `ignorarNos`; o resto das
 * hipóteses entra em `reconhecerNoLido`. Quem reconhece de novo com outra hipótese (o painel do Importar do SketchUp)
 * guarda isto e não relê — ler leva 2–3 s no TERRAÇO real; achar as paredes, uma fração disso.
 */
export interface ColladaLido {
  triangulos: TrianguloNoMundo[];
  planos: ReturnType<typeof planosVerticais>['planos'];
  verticais: number;
  resumo: ReturnType<typeof trianguloesDoCollada>['resumo'];
  avisos: readonly string[];
}

/** Os triângulos de um arquivo, de qualquer leitor: o COLLADA (`trianguloesDoCollada`) ou o .skp (`utils/lerSkp.ts`). */
export type TriangulosLidos = ReturnType<typeof trianguloesDoCollada>;

export function lidoDosTriangulos({ triangulos, resumo, avisos }: TriangulosLidos): ColladaLido {
  const { planos, verticais } = planosVerticais(triangulos);
  return { triangulos, planos, verticais, resumo, avisos };
}

export function lerParaReconhecer(texto: string, ignorarNos: RegExp | null): ColladaLido {
  return lidoDosTriangulos(trianguloesDoCollada(texto, ignorarNos));
}

export function prepararCollada(texto: string, o: OpcoesDeReconhecimento = OPCOES_PADRAO): ColladaPreparado {
  return reconhecerNoLido(lerParaReconhecer(texto, o.ignorarNos), o);
}

/** As paredes do arquivo lido, com as hipóteses. Não muda `lido` (ele é reaproveitado). */
export function reconhecerNoLido(lido: ColladaLido, o: OpcoesDeReconhecimento = OPCOES_PADRAO): ColladaPreparado {
  const { triangulos, planos, verticais, resumo: r } = lido;
  const avisos = [...lido.avisos];
  const rec = paredesDosPlanos(planos, o);
  const pavimentos = pavimentosDasParedes(rec.paredes);
  if (triangulos.length === 0) avisos.push('Nenhum triângulo posicionado: o arquivo não tem malhas ou a cena está vazia.');
  if (triangulos.length > 0 && rec.paredes.length === 0) avisos.push('Nenhuma parede reconhecida: procure faces verticais paralelas entre 50 e 600 mm de distância; grupos sem espessura (faces únicas) não viram parede.');
  if (r.upAxis === 'Y_UP') avisos.push('Eixo vertical Y (padrão do COLLADA): convertido para Z para cima.');
  return {
    paredes: rec.paredes,
    pavimentos,
    resumo: {
      ...r,
      verticais,
      planos: planos.length,
      planosSemPar: rec.semPar,
      paresRecusados: { baixos: rec.baixos, curtos: rec.curtos },
      aberturas: rec.paredes.reduce(
        (acc, p) => {
          for (const ab of p.aberturas) {
            if (ab.kind === 'door') acc.portas++;
            else if (ab.kind === 'window') acc.janelas++;
            else acc.vaos++;
          }
          return acc;
        },
        { portas: 0, janelas: 0, vaos: 0 },
      ),
    },
    avisos,
    triangulos,
  };
}
