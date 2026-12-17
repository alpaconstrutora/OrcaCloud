/**
 * IMPORTAÇÃO de pontos cotados (fase 9 da topografia) — o levantamento do
 * topógrafo entrando por arquivo, em vez de digitado.
 *
 * ─── QUATRO FORMATOS, UMA SAÍDA ─────────────────────────────────────────────
 *
 * - TEXTO (CSV/TXT de estação total ou GNSS): linhas `P,N,E,Z,D` (o PNEZD do
 *   CAD) ou `P,E,N,Z,D`, com ou sem cabeçalho, separador `;` `,` tab ou
 *   espaço, vírgula ou ponto decimal. Detecta o que dá; o resto é opção.
 * - GEOJSON e KML: pontos em latitude/longitude com elevação — entram pela
 *   georreferência do lote ("Onde fica"). Sem ela, não há onde pôr.
 * - DXF: POINT (com Z) ou POINT/CIRCLE emparelhado com o TEXT numérico mais
 *   próximo (a cota escrita ao lado da marca).
 * - SVG: `<circle>` (ou marca pequena) emparelhado com o `<text>` numérico
 *   mais próximo; o SVG não tem unidade nem norte, então escala e origem são
 *   opção do usuário e o Y é invertido (no SVG cresce para baixo).
 *
 * Tudo sai em `PontoCotado` (mm do desenho, cota em m), pronto para
 * `amostrarPontosCotados`. A classe da versão continua "Levantamento
 * importado — pendente de validação" (RF-020), e a proveniência leva o nome e
 * o hash do arquivo (RF-014: checksum do insumo).
 *
 * ─── ONDE O ARQUIVO CAI NO DESENHO ──────────────────────────────────────────
 *
 * Coordenadas locais em metros (origem arbitrária do topógrafo) não sabem
 * onde fica o lote. Ancoragem: `DIRETO` (já são coordenadas do desenho),
 * `CENTRO_DO_LOTE` (o centro dos pontos vai para o centro do lote — o mesmo
 * critério de `deslocamentoDaImportacao` do IFC), ou `GEORREFERENCIA` (UTM,
 * lat/long). `AUTO` escolhe: geográfico → georreferência; pontos já sobre o
 * lote → direto; senão → centro do lote, com aviso.
 *
 * Puro, como o resto: texto entra, pontos saem.
 */

import type { Georreferencia, Point } from './blueprintKernel';
import { pointInPolygon } from './blueprintKernel';
import { geoParaLocal, type LatLon, type LinhaDeQuebra, type PontoCotado, type TinImportada } from './blueprintTopografia';
import { lerDxfTopografia } from './blueprintTopografiaDxf';
import { aplicar, elementosDoSvg, escalaDa, verticesDoPath, type ElementoSvg } from './blueprintTopografiaSvg';
import { NOME_DE_CAMADA_DE_LOTE } from './blueprintLoteDeLinhas';

// `verticesDoPath` mora em `blueprintTopografiaSvg.ts` desde a fase 15; segue exportado daqui.
export { verticesDoPath };

/**
 * `PERFIL_SVG` e `PERFIL_CSV` (fase 10): as exportações de PERFIL do próprio
 * ÒPURA (`svgDoPerfil` / `csvDoPerfil`). O CSV traz x, y em mm e vira pontos
 * cotados direto; o SVG é um gráfico distância × cota — desde a fase 15 leva
 * os valores exatos em `<metadata>`; sem eles (arquivo antigo) precisa de uma
 * linha do desenho para os pontos se apoiarem.
 *
 * `LANDXML` (fase 15): superfície (`<Pnts>`/`<Faces>`), linhas de quebra e
 * pontos de um LandXML — o que Civil 3D, TopoGRAPH e afins exportam.
 */
export type FormatoDeImportacao = 'TEXTO' | 'GEOJSON' | 'KML' | 'DXF' | 'SVG' | 'PERFIL_SVG' | 'PERFIL_CSV' | 'CURVAS_SVG' | 'LANDXML';

export type OrdemDasColunas = 'AUTO' | 'NEZ' | 'ENZ';
export type UnidadeDoArquivo = 'AUTO' | 'M' | 'MM' | 'UTM';
/**
 * Até onde o Automático deixa as coordenadas como estão ("Direto"): o desenho aceita ±1.000.000 mm, e a mesma folga de
 * 100 m do "longe" do DXF.
 */
export const LIMITE_DO_DIRETO_MM = 900_000;

/**
 * Metro ou milímetro, quando o arquivo não diz. Quem decide primeiro é o TAMANHO do levantamento (a maior extensão):
 * - menos de 500 unidades de lado: metros — em mm seria um terreno de 50 cm;
 * - mais de 5.000: milímetros — em m seria um levantamento de 5 km (UTM já foi tratado antes);
 * - entre os dois (3 × 2 m em mm ou 3 × 2 km em m), a grandeza: coordenada local em metros raramente passa de alguns
 *   milhares (a origem do topógrafo costuma ser 1000,1000); em mm do desenho um lote já passa de 5.000.
 * Conferência na tela (14/12/2026): só pela grandeza, um sistema local em (500.100; 300.050) m era lido como mm e o lote
 * de 30 × 20 m virava 3 × 2 cm.
 */
export function pareceMilimetro(pontos: readonly { e: number; n: number }[]): boolean {
  if (pontos.length === 0) return false;
  if (pequenoDemaisParaMilimetro(pontos)) return false;
  if (pontos.length >= 3 && extensaoDoLevantamento(pontos) > 5000) return true;
  return Math.max(...pontos.map((p) => Math.max(Math.abs(p.e), Math.abs(p.n)))) > 5000;
}

/** A maior extensão do levantamento (este ou norte), na unidade do arquivo. */
function extensaoDoLevantamento(pontos: readonly { e: number; n: number }[]): number {
  const es = pontos.map((p) => p.e);
  const ns = pontos.map((p) => p.n);
  return Math.max(Math.max(...es) - Math.min(...es), Math.max(...ns) - Math.min(...ns));
}

/**
 * Menos de 500 unidades de lado (com 3 pontos ou mais): em milímetro seria um terreno de 50 cm, em centímetro de 5 m —
 * só pode ser metro. É a única conclusão do tamanho que vale CONTRA o que o arquivo declara (ver `importarPontos`).
 */
function pequenoDemaisParaMilimetro(pontos: readonly { e: number; n: number }[]): boolean {
  return pontos.length >= 3 && extensaoDoLevantamento(pontos) < 500;
}

export type AncoragemDaImportacao = 'AUTO' | 'DIRETO' | 'CENTRO_DO_LOTE' | 'GEORREFERENCIA' | 'PONTO_DE_ORIGEM' | 'CANTO_NA_ORIGEM';

export interface OpcoesDeImportacao {
  ordem?: OrdemDasColunas;
  unidade?: UnidadeDoArquivo;
  ancoragem?: AncoragemDaImportacao;
  /** SVG: quantos mm do desenho vale uma unidade do SVG (padrão 1000 = 1 unidade por metro). */
  escalaSvgMmPorUnidade?: number;
  /** UTM: zona e hemisfério; sem eles, deduzidos da georreferência. */
  zonaUtm?: number | null;
  hemisferio?: 'N' | 'S' | null;
}

export interface PontoImportado extends PontoCotado {
  nome?: string;
  codigo?: string;
  /** A2: o texto livre depois do código ("PO luz" → descrição "luz"), ou a coluna de descrição do cabeçalho. */
  descricao?: string;
  /** Fase 15: índice da linha de quebra a que o ponto pertence (vértices na ordem do arquivo). */
  quebra?: number;
  /** P2.65: índice no anel do contorno (ver `Bruto.contorno`). */
  contorno?: number;
  soContorno?: boolean;
  /** L2: vértice só de contorno com cota de verdade (ver `Bruto.zConhecida`). */
  zConhecida?: boolean;
}

/**
 * De onde saiu o contorno do lote (P2.65).
 *
 * - `POLIGONO_DO_ARQUIVO` — polilinha fechada do DXF, `Polygon` do GeoJSON/KML,
 *   `Parcel` do LandXML. É o desenho do topógrafo; entra com confiança.
 * - `CODIGO_DOS_PONTOS` — pontos com código de divisa (M1, M2…, DIV, LIM, PL)
 *   num CSV/TXT de estação total, na ordem do arquivo. É o que o topógrafo
 *   codifica em campo.
 * - `ENVOLTORIA` — ⚠️ PROPOSTA, não leitura: o menor polígono que envolve os
 *   pontos. O levantamento quase sempre passa da divisa (a rua, o vizinho, o
 *   talude), então isto costuma dar área MAIOR que a da escritura. Nunca entra
 *   sozinho; a tela oferece desmarcado.
 */
export type OrigemDoContorno = 'POLIGONO_DO_ARQUIVO' | 'CODIGO_DOS_PONTOS' | 'ENVOLTORIA';

/**
 * Um vértice do contorno do lote (L2, 14/12/2026): o ponto e o que o arquivo diz dele. *"o lote criado através de
 * topografia, pois além do contorno exato também traz a elevação exata"* — o nome (M1…), o código e a COTA não se
 * perdem mais no caminho para as divisas.
 */
export interface VerticeDoContorno extends Point {
  /** Cota do levantamento (m), no sistema do topógrafo. Ausente = o arquivo não diz. */
  cotaM?: number;
  nome?: string;
  codigo?: string;
}

export interface ContornoImportado {
  origem: OrigemDoContorno;
  /** Anel ABERTO (sem repetir o primeiro), em mm do desenho, já ancorado. Nome, código e cota quando o arquivo diz. */
  pontos: VerticeDoContorno[];
  areaM2: number;
  perimetroM: number;
  /** DXF: a camada de onde veio — é o que deixa conferir se é a divisa mesmo. */
  camada?: string;
}

export interface ResultadoDaImportacao {
  formato: FormatoDeImportacao;
  /** Em mm do desenho, já ancorados. */
  pontos: PontoImportado[];
  /** Fase 15: as linhas de quebra (já em mm do desenho) e a TIN importada (índices em `pontos`). */
  linhasDeQuebra: LinhaDeQuebra[];
  tinImportada: TinImportada | null;
  detectado: {
    separador?: string;
    cabecalho?: boolean;
    ordem: 'NEZ' | 'ENZ' | 'GEO';
    unidade: 'M' | 'MM' | 'CM' | 'UTM' | 'GEO' | 'SVG';
    ancoragem: 'DIRETO' | 'CENTRO_DO_LOTE' | 'GEORREFERENCIA' | 'PONTO_DE_ORIGEM' | 'CANTO_NA_ORIGEM';
    /**
     * L3 (14/12/2026): quanto os pontos andaram (mm) do sistema do arquivo para o desenho — coordenada local em m/mm.
     * O ponto do arquivo que foi para (0, 0) é `(−dx, −dy)`: o que a primeira importação grava como origem do projeto.
     */
    deslocamentoMm?: { dx: number; dy: number };
    zonaUtm?: number;
    linhasLidas: number;
    linhasIgnoradas: number;
    /** Fase 11: curvas de nível reconhecidas no SVG (com cota) e as que ficaram sem cota. */
    curvasLidas?: number;
    curvasSemCota?: number;
    /** Fase 15. */
    linhasDeQuebra?: number;
    faces?: number;
  };
  /** Quantos pontos caem dentro do lote (com anel) — o que a TIN vai usar de verdade. */
  dentroDoLote: number;
  /**
   * P2.65: o contorno do lote que veio no arquivo. *"o levantamento topográfico
   * já vem com o contorno do lote"* — exigir que alguém o desenhasse antes era
   * trabalho em dobro.
   */
  contorno: ContornoImportado | null;
  avisos: string[];
}

export interface ContextoDaImportacao {
  anel: Point[] | null;
  georreferencia: Georreferencia | null;
  /**
   * A linha de perfil em uso (corte ou linha desenhada), amostrada com
   * distância e posição — onde um PERFIL importado se apoia (fase 10).
   */
  linhaDoPerfil?: { distM: number; x: number; y: number }[] | null;
  /** L3: o ponto do arquivo (m) que é a origem do projeto — `origemDoProjeto.noArquivo`. */
  origemDoProjeto?: { xM: number; yM: number } | null;
}

// ── Perfil do ÒPURA (fase 10) ─────────────────────────────────────────────

export interface PerfilLido {
  titulo: string | null;
  /** (distância, cota) ao longo da linha, em metros; com `x`, `y` (mm) quando exato. */
  pontos: { distM: number; cotaM: number; x?: number; y?: number }[];
  comprimentoM: number;
  /** Fase 15: lido dos metadados (valores exatos e posição), não do gráfico. */
  exato: boolean;
  /** Amostras sem cota (nodata) nos metadados. */
  ignoradas: number;
}

function desescaparXml(s: string): string {
  return s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/** Os metadados exatos que `svgDoPerfil` escreve desde a fase 15, ou `null` (arquivo antigo). */
function perfilDosMetadados(texto: string): PerfilLido | null {
  const meta = texto.match(/<metadata>([\s\S]*?)<\/metadata>/)?.[1];
  if (!meta) return null;
  let dados: { tipo?: string; titulo?: string | null; comprimentoM?: number; pontos?: { d: number; c: number | null; x: number; y: number }[] };
  try {
    dados = JSON.parse(desescaparXml(meta));
  } catch {
    return null;
  }
  if (dados?.tipo !== 'opura-perfil' || !Array.isArray(dados.pontos)) return null;
  const pontos: PerfilLido['pontos'] = [];
  let ignoradas = 0;
  for (const p of dados.pontos) {
    if (typeof p?.c === 'number' && Number.isFinite(p.c) && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.d)) {
      pontos.push({ distM: p.d, cotaM: p.c, x: p.x, y: p.y });
    } else {
      ignoradas++;
    }
  }
  return {
    titulo: dados.titulo ?? null,
    pontos,
    comprimentoM: Number.isFinite(dados.comprimentoM) ? (dados.comprimentoM as number) : Math.max(0, ...pontos.map((p) => p.distM)),
    exato: true,
    ignoradas,
  };
}

function ajusteLinear(pares: { px: number; valor: number }[]): ((px: number) => number) | null {
  if (pares.length < 2) return null;
  const n = pares.length;
  const mx = pares.reduce((s, p) => s + p.px, 0) / n;
  const mv = pares.reduce((s, p) => s + p.valor, 0) / n;
  const sxx = pares.reduce((s, p) => s + (p.px - mx) ** 2, 0);
  if (sxx === 0) return null;
  const b = pares.reduce((s, p) => s + (p.px - mx) * (p.valor - mv), 0) / sxx;
  return (px: number) => mv + b * (px - mx);
}

/**
 * Lê o SVG que `svgDoPerfil` escreve: os ticks dos eixos dão a escala
 * (px → m de distância, px → m de cota), a linha marrom dá os pontos. Os dois
 * círculos de início e fim, rotulados com duas casas, refinam a cota.
 */
export function lerPerfilSvgDoOpura(texto: string): PerfilLido {
  const exato = perfilDosMetadados(texto);
  if (exato) return exato;
  const textos = [...texto.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)].map((m) => ({
    x: atributo(m[1], 'x') ?? 0,
    y: atributo(m[1], 'y') ?? 0,
    ancora: m[1].match(/text-anchor="(\w+)"/)?.[1] ?? 'start',
    conteudo: m[2].replace(/<[^>]+>/g, '').trim(),
  }));
  const titulo = textos.find((t) => t.y === 14)?.conteudo ?? null;
  // Eixo X: rótulos "d m" centrados; eixo Y: rótulos com âncora "end" à esquerda.
  const ticksX = textos
    .filter((t) => t.ancora === 'middle' && /m$/.test(t.conteudo))
    .map((t) => ({ px: t.x, valor: numeroFlexivel(t.conteudo.replace(/\s*m$/, '')) }))
    .filter((t): t is { px: number; valor: number } => t.valor !== null);
  const ticksY = textos
    .filter((t) => t.ancora === 'end' && !/m$/.test(t.conteudo) && !/exagero/i.test(t.conteudo))
    .map((t) => ({ px: t.y - 3, valor: numeroFlexivel(t.conteudo) }))
    .filter((t): t is { px: number; valor: number } => t.valor !== null);
  const distDe = ajusteLinear(ticksX);
  let cotaDe = ajusteLinear(ticksY);
  if (!distDe || !cotaDe) throw new Error('Este SVG não tem os eixos do perfil do ÒPURA (ticks de distância e de cota).');
  // Círculos de início/fim com rótulo "c,cc m" 6 px acima: cota com duas casas.
  const circulos = [...texto.matchAll(/<circle\b([^>]*)\/>/gi)].map((m) => ({ cx: atributo(m[1], 'cx') ?? 0, cy: atributo(m[1], 'cy') ?? 0 }));
  const refin: { px: number; valor: number }[] = [];
  for (const c of circulos) {
    const rot = textos.find((t) => Math.abs(t.x - c.cx) < 0.6 && Math.abs(t.y - (c.cy - 6)) < 0.6 && /m$/.test(t.conteudo));
    const v = rot ? numeroFlexivel(rot.conteudo.replace(/\s*m$/, '')) : null;
    if (v !== null) refin.push({ px: c.cy, valor: v });
  }
  if (refin.length >= 2 && Math.abs(refin[0].valor - refin[1].valor) > 0.05) cotaDe = ajusteLinear(refin) ?? cotaDe;
  // A linha do perfil: os <path> sem fill (a terra sob a linha tem fill).
  const pontos: { distM: number; cotaM: number }[] = [];
  for (const m of texto.matchAll(/<path\b([^>]*)\/>/gi)) {
    if (!/fill="none"/.test(m[1])) continue;
    const d = m[1].match(/\bd="([^"]+)"/)?.[1] ?? '';
    for (const seg of d.matchAll(/[ML]\s*([\d.]+)\s+([\d.]+)/g)) {
      pontos.push({ distM: distDe(Number(seg[1])), cotaM: cotaDe(Number(seg[2])) });
    }
  }
  if (pontos.length === 0) throw new Error('Este SVG não tem a linha do perfil (path sem preenchimento).');
  const comprimentoM = Math.max(...ticksX.map((t) => t.valor));
  return {
    titulo,
    pontos: pontos.map((p) => ({ distM: Math.round(p.distM * 1000) / 1000, cotaM: Math.round(p.cotaM * 100) / 100 })),
    comprimentoM,
    exato: false,
    ignoradas: 0,
  };
}

/** Lê o CSV que `csvDoPerfil` escreve: `seq;dist_m;x_mm;y_mm;cota_m;status` — já com posição no desenho. */
export function lerPerfilCsvDoOpura(texto: string): { pontos: PontoImportado[]; ignoradas: number; titulo: string | null } {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const titulo = linhas.find((l) => l.startsWith('#'))?.replace(/^#\s*/, '') ?? null;
  const cab = linhas.find((l) => /dist_m/.test(l) && /x_mm/.test(l));
  if (!cab) throw new Error('Cabeçalho do CSV de perfil não encontrado.');
  const cols = cab.split(';').map((c) => c.trim());
  const iX = cols.indexOf('x_mm');
  const iY = cols.indexOf('y_mm');
  const iZ = cols.indexOf('cota_m');
  const pontos: PontoImportado[] = [];
  let ignoradas = 0;
  for (const l of linhas.slice(linhas.indexOf(cab) + 1)) {
    if (l.startsWith('#')) continue;
    const c = l.split(';');
    const x = numeroFlexivel(c[iX] ?? '');
    const y = numeroFlexivel(c[iY] ?? '');
    const z = numeroFlexivel(c[iZ] ?? '');
    if (x === null || y === null || z === null) {
      ignoradas++;
      continue;
    }
    pontos.push({ x, y, cotaM: z, nome: c[0] });
  }
  return { pontos, ignoradas, titulo };
}

/**
 * Apoia um perfil (distância, cota) sobre a linha amostrada: cada distância
 * vira o ponto da linha naquela distância (interpolado entre amostras). Além
 * do fim da linha, para no último ponto e avisa.
 */
export function perfilSobreLinha(
  perfil: { distM: number; cotaM: number }[],
  linha: { distM: number; x: number; y: number }[],
): { pontos: PontoImportado[]; foraDaLinha: number } {
  const pontos: PontoImportado[] = [];
  let fora = 0;
  if (linha.length < 2) return { pontos, foraDaLinha: perfil.length };
  const fim = linha[linha.length - 1].distM;
  // Os rótulos do eixo têm uma casa decimal: o último ponto do gráfico pode
  // passar do fim da linha por centímetros. Até 2 % (mín. 5 cm) encosta no
  // fim; além disso, fica de fora.
  const folga = Math.max(0.05, fim * 0.02);
  for (const ponto of perfil) {
    const p = ponto.distM > fim && ponto.distM <= fim + folga ? { ...ponto, distM: fim } : ponto;
    if (p.distM > fim + 1e-6) {
      fora++;
      continue;
    }
    let i = 0;
    while (i + 1 < linha.length && linha[i + 1].distM < p.distM) i++;
    const a = linha[i];
    const b = linha[Math.min(i + 1, linha.length - 1)];
    const t = b.distM > a.distM ? Math.max(0, Math.min(1, (p.distM - a.distM) / (b.distM - a.distM))) : 0;
    pontos.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, cotaM: p.cotaM });
  }
  return { pontos, foraDaLinha: fora };
}

/** Todos os pontos numa reta só (a menos de `tolMm`)? Aí a TIN não fecha. */
export function colineares(pontos: { x: number; y: number }[], tolMm = 50): boolean {
  if (pontos.length < 3) return true;
  const a = pontos[0];
  let b = pontos[0];
  let maior = 0;
  for (const p of pontos) {
    const d = Math.hypot(p.x - a.x, p.y - a.y);
    if (d > maior) {
      maior = d;
      b = p;
    }
  }
  if (maior === 0) return true;
  const ux = (b.x - a.x) / maior;
  const uy = (b.y - a.y) / maior;
  return pontos.every((p) => Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux) <= tolMm);
}

export function formatoPeloNome(nome: string): FormatoDeImportacao | null {
  const ext = (nome.split('.').pop() ?? '').toLowerCase();
  if (['csv', 'txt', 'pnezd', 'dat', 'pts', 'xyz'].includes(ext)) return 'TEXTO';
  if (['geojson', 'json'].includes(ext)) return 'GEOJSON';
  if (ext === 'kml') return 'KML';
  if (ext === 'dxf') return 'DXF';
  if (ext === 'svg') return 'SVG';
  if (ext === 'xml') return 'LANDXML';
  return null;
}

/**
 * Pela extensão E pelo conteúdo: o SVG e o CSV de perfil do ÒPURA têm marcas
 * próprias ("exagero vertical" na legenda; cabeçalho `seq;dist_m;x_mm;y_mm;cota_m`).
 */
export function detectarFormato(nome: string, texto: string): FormatoDeImportacao | null {
  const base = formatoPeloNome(nome);
  const cabeca = texto.slice(0, 4000);
  if (base === 'SVG' && (/exagero vertical/i.test(texto) || /opura-perfil/.test(cabeca))) return 'PERFIL_SVG';
  // O SVG de curvas do ÒPURA (`svgDasCurvas`): cada curva leva `data-cota`,
  // o desenho vive num grupo `scale(1,-1)` em mm do desenho e o `<metadata>`
  // cita o algoritmo — um SVG de CAD com `data-cota` e um grupo espelhado
  // não é o nosso (fase 15: sem a terceira marca ele era lido com Y cru).
  if (base === 'SVG' && /data-cota="/.test(texto) && /scale\(1,-1\)/.test(texto) && /opura-curvas-de-nivel/.test(texto)) return 'CURVAS_SVG';
  if (base === 'TEXTO' && /dist_m/.test(cabeca) && /x_mm/.test(cabeca) && /cota_m/.test(cabeca)) return 'PERFIL_CSV';
  if (base === 'LANDXML' && !/<LandXML\b/i.test(cabeca)) return null;
  return base;
}

/** Aceita "1.234,56", "1234.56", "1234,56" e "-12.3e2". */
export function numeroFlexivel(texto: string): number | null {
  let t = texto.trim().replace(/^["']|["']$/g, '');
  if (t === '' || /[a-df-zA-DF-Z]/.test(t)) return null;
  const temVirgula = t.includes(',');
  const temPonto = t.includes('.');
  if (temVirgula && temPonto) {
    // O último separador é o decimal.
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (temVirgula) {
    t = t.replace(',', '.');
  }
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

// ── UTM ───────────────────────────────────────────────────────────────────

/** Zona UTM de uma longitude (1–60). */
export function zonaUtmDe(lon: number): number {
  return Math.max(1, Math.min(60, Math.floor((lon + 180) / 6) + 1));
}

/**
 * UTM (WGS 84 / SIRGAS 2000 — o mesmo elipsoide GRS80 para o que interessa)
 * → latitude/longitude. Fórmulas de Snyder; erro abaixo de 1 mm na zona.
 */
/**
 * ⚠️ A CONTA PRÓPRIA DE UTM, MANTIDA DE PROPÓSITO (A0, 26/09/2026).
 *
 * Desde a fase A0 existe `utils/geo`, sobre proj4, que faz a mesma conversão
 * com mais sistemas e mais guardas. Esta função NÃO foi apagada nem passou a
 * delegar, e a razão é o teste: `__tests__/geo.test.ts` compara as duas em sete
 * pontos do Brasil e exige concordância abaixo do milímetro. Uma referência
 * independente é o que torna esse teste uma prova — se ela virasse um repasse
 * para o proj4, o teste passaria a comparar o proj4 com ele mesmo, e um erro de
 * parâmetro no catálogo deixaria de ser detectável.
 *
 * Ela permanece como a implementação usada na importação (nada mudou no
 * caminho do usuário) E como a testemunha do módulo novo.
 */
export function utmParaLatLon(este: number, norte: number, zona: number, hemisferio: 'N' | 'S'): LatLon {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const x = este - 500000;
  const y = hemisferio === 'S' ? norte - 10000000 : norte;
  const lon0 = ((zona - 1) * 6 - 180 + 3) * (Math.PI / 180);
  const M = y / k0;
  const mu = M / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const N1 = a / Math.sqrt(1 - e2 * sin1 * sin1);
  const T1 = tan1 * tan1;
  const C1 = ep2 * cos1 * cos1;
  const R1 = (a * (1 - e2)) / Math.pow(1 - e2 * sin1 * sin1, 1.5);
  const D = x / (N1 * k0);
  const lat =
    phi1 -
    ((N1 * tan1) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6) / 720);
  const lon =
    lon0 +
    (D - ((1 + 2 * T1 + C1) * D ** 3) / 6 + ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5) / 120) /
      cos1;
  return { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI };
}

// ── Leitura bruta por formato ─────────────────────────────────────────────

interface Bruto {
  /** Primeira e segunda coordenadas COMO ESTÃO no arquivo (ainda sem saber se N,E ou E,N). */
  a: number;
  b: number;
  z: number;
  nome?: string;
  codigo?: string;
  descricao?: string;
  /** Fase 15: a linha de quebra deste vértice (índice; ordem do arquivo dentro da linha). */
  quebra?: number;
  /**
   * P2.65: vértice do CONTORNO DO LOTE, na ordem do anel. Viaja como ponto
   * para pegar carona na mesma conversão de unidade, UTM/geo e ancoragem — e
   * é separado de volta no fim.
   */
  contorno?: number;
  /**
   * ⚠️ Vértice que é SÓ contorno (polilinha do DXF, Polygon do GeoJSON, Parcel
   * do LandXML): não é ponto cotado. A polilinha do lote quase nunca tem Z, e
   * deixá-la virar cota zero destruiria a superfície.
   */
  soContorno?: boolean;
  /**
   * L2 (14/12/2026): o vértice SÓ de contorno tem cota de verdade — polilinha 3D (ou com elevação) do DXF, `<Start>`
   * com três números no LandXML. Sem isto, o `z` dele é enchimento (0) e não vira cota do vértice.
   */
  zConhecida?: boolean;
}

/**
 * Código de ponto que marca linha de quebra num PNEZD: `LQ1`, `BL2`, `BRK 3`
 * (linha de quebra / breakline). Pontos com o mesmo número, na ordem do
 * arquivo, formam a linha.
 */
const CODIGO_DE_QUEBRA = /^(?:LQ|BL|BRK)\s*[-_]?\s*(\d+)$/i;

/**
 * Código de ponto que marca VÉRTICE DE DIVISA (P2.65): `M1`, `M-2`, `V3`,
 * `PL4`, `EST5`, ou qualquer código que diga DIV/LIM/MARCO/PERIM/CERCA.
 *
 * ⚠️ Não há norma: cada topógrafo tem o seu caderno de códigos. Estes são os
 * usuais no Brasil, e a tela mostra quantos casaram — quem vê 0 sabe que o
 * código dele é outro e desenha o lote à mão, sem ficar adivinhando.
 */
const CODIGO_DE_DIVISA = /^(?:M|V|PL|EST|P)\s*[-_]?\s*\d+$|DIV|LIM|MARCO|PERIM|CERCA/i;

/** Área (m²) e perímetro (m) de um anel em mm, aberto. */
function medirAnel(anel: Point[]): { areaM2: number; perimetroM: number } {
  let dobro = 0;
  let perim = 0;
  for (let i = 0; i < anel.length; i++) {
    const a = anel[i];
    const b = anel[(i + 1) % anel.length];
    dobro += a.x * b.y - b.x * a.y;
    perim += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { areaM2: Math.abs(dobro) / 2 / 1e6, perimetroM: perim / 1000 };
}

/** Envoltória convexa (varredura de Andrew), anel aberto em sentido anti-horário. */
function envoltoriaConvexa(ps: Point[]): Point[] {
  const pts = [...ps].sort((u, v) => (u.x === v.x ? u.y - v.y : u.x - v.x));
  if (pts.length < 3) return [];
  const cruz = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const meia = (lista: Point[]) => {
    const fora: Point[] = [];
    for (const p of lista) {
      while (fora.length >= 2 && cruz(fora[fora.length - 2], fora[fora.length - 1], p) <= 0) fora.pop();
      fora.push(p);
    }
    fora.pop();
    return fora;
  };
  return [...meia(pts), ...meia([...pts].reverse())];
}

/** Agrupa por `quebra` mantendo a ordem; linha com menos de dois vértices não é linha. */
function linhasDeQuebraDe(pontos: PontoImportado[]): LinhaDeQuebra[] {
  const grupos = new Map<number, PontoCotado[]>();
  for (const p of pontos) {
    if (p.quebra === undefined) continue;
    const g = grupos.get(p.quebra) ?? [];
    g.push({ x: p.x, y: p.y, cotaM: p.cotaM });
    grupos.set(p.quebra, g);
  }
  return [...grupos.values()].filter((g) => g.length >= 2).map((g) => ({ pontos: g }));
}

const NOMES_N = /^(n|norte|north|northing|y|lat|latitude)$/i;
const NOMES_E = /^(e|este|east|easting|x|lon|long|longitude)$/i;
const NOMES_Z = /^(z|cota|cota_m|h|alt|altitude|elev|elevation|elevacao|elevação)$/i;
const NOMES_ID = /^(p|pt|ponto|point|id|nome|name|n[ºo]|num|numero|número|est|estaca)$/i;
const NOMES_COD = /^(d|desc|descricao|descrição|cod|codigo|código|code|obs)$/i;
/** A2: coluna de DESCRIÇÃO separada do código (quando o arquivo tem as duas). */
const NOMES_DESC = /^(desc|descricao|descrição|obs|observacao|observação|observacoes|observações)$/i;

/**
 * A2: o campo D do PNEZD costuma trazer código E descrição juntos ("CE1 cerca
 * de arame", "PO luz"). O código é o primeiro token — com o número colado se
 * vier separado ("BRK 3", "cerca 2"); o resto é descrição.
 */
function separarCodigo(campo: string | undefined): { codigo: string | undefined; descricao: string } {
  const t = campo?.trim();
  if (!t) return { codigo: campo, descricao: '' };
  const m = t.match(/^(\S+(?:\s+\d+(?=\s|$))?)(?:\s+(.*))?$/);
  return m ? { codigo: m[1], descricao: (m[2] ?? '').trim() } : { codigo: t, descricao: '' };
}

function detectarSeparador(linhas: string[]): string {
  const amostra = linhas.slice(0, 20);
  const conta = (s: string) => amostra.reduce((n, l) => n + (l.split(s).length - 1), 0);
  const tab = conta('\t');
  const pv = conta(';');
  const virg = conta(',');
  if (tab > 0 && tab >= pv && tab >= virg / 2) return '\t';
  if (pv > 0) return ';';
  // Vírgula: separador OU decimal. Se há ponto decimal nas linhas, a vírgula separa.
  if (virg > 0 && amostra.some((l) => /\d\.\d/.test(l))) return ',';
  // Só vírgulas e sem ponto: se cada linha tem ≥ 3 vírgulas, separa; senão é decimal.
  if (virg > 0 && amostra.every((l) => l.split(',').length >= 4 || l.trim() === '')) return ',';
  return ' ';
}

function lerTexto(texto: string): { brutos: Bruto[]; separador: string; cabecalho: boolean; ordemPeloCabecalho: 'NEZ' | 'ENZ' | null; ignoradas: number; geo: boolean } {
  const linhas = texto
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#') && !l.startsWith('//'));
  const separador = detectarSeparador(linhas);
  const dividir = (l: string) => (separador === ' ' ? l.split(/\s+/) : l.split(separador)).map((c) => c.trim());

  let cabecalho = false;
  let ordemPeloCabecalho: 'NEZ' | 'ENZ' | null = null;
  let colunas: { a: number; b: number; z: number; nome: number | null; codigo: number | null; descricao: number | null } | null = null;
  let geo = false;
  if (linhas.length > 0) {
    const primeira = dividir(linhas[0]);
    const numericos = primeira.filter((c) => numeroFlexivel(c) !== null).length;
    if (numericos < 3 && primeira.length >= 3) {
      cabecalho = true;
      const idx = (re: RegExp) => primeira.findIndex((c) => re.test(c.replace(/\s|\(.*\)/g, '')));
      const iN = idx(NOMES_N);
      const iE = idx(NOMES_E);
      const iZ = idx(NOMES_Z);
      const iId = idx(NOMES_ID);
      const iCod = idx(NOMES_COD);
      if (iN >= 0 && iE >= 0 && iZ >= 0) {
        geo = /lat/i.test(primeira[iN]) && /lon/i.test(primeira[iE]);
        // `a` recebe sempre a coluna N (ou lat), `b` a E (ou lon): ordem já resolvida.
        const iDesc = primeira.findIndex((c, k) => k !== iCod && NOMES_DESC.test(c.replace(/\s|\(.*\)/g, '')));
        colunas = { a: iN, b: iE, z: iZ, nome: iId >= 0 ? iId : null, codigo: iCod >= 0 ? iCod : null, descricao: iDesc >= 0 ? iDesc : null };
        ordemPeloCabecalho = 'NEZ';
      }
    }
  }

  const brutos: Bruto[] = [];
  let ignoradas = 0;
  // Fase 15: códigos LQ<n>/BL<n>/BRK<n> agrupam vértices numa linha de quebra.
  const quebras = new Map<string, number>();
  const quebraDe = (codigo: string | undefined): number | undefined => {
    const m = codigo?.trim().match(CODIGO_DE_QUEBRA);
    if (!m) return undefined;
    const chave = m[1];
    if (!quebras.has(chave)) quebras.set(chave, quebras.size);
    return quebras.get(chave);
  };
  for (const linha of linhas.slice(cabecalho ? 1 : 0)) {
    const c = dividir(linha);
    if (colunas) {
      const a = numeroFlexivel(c[colunas.a] ?? '');
      const b = numeroFlexivel(c[colunas.b] ?? '');
      const z = numeroFlexivel(c[colunas.z] ?? '');
      if (a === null || b === null || z === null) {
        ignoradas++;
        continue;
      }
      const bruto = colunas.codigo !== null ? c[colunas.codigo] : undefined;
      // Com coluna de descrição própria, o código fica como veio; sem ela, separa.
      const sep = colunas.descricao !== null ? { codigo: bruto, descricao: c[colunas.descricao] ?? '' } : separarCodigo(bruto);
      const codigo = sep.codigo;
      const descricao = sep.descricao.trim() || undefined;
      brutos.push({ a, b, z, nome: colunas.nome !== null ? c[colunas.nome] : undefined, codigo, descricao, quebra: quebraDe(codigo) });
      continue;
    }
    // Sem cabeçalho: P? a b z D? — a primeira sequência de três números.
    const nums = c.map((x) => numeroFlexivel(x));
    let inicio = -1;
    for (let i = 0; i + 2 < nums.length; i++) {
      if (nums[i] !== null && nums[i + 1] !== null && nums[i + 2] !== null) {
        inicio = i;
        break;
      }
    }
    // Quatro números seguidos: o primeiro é o número do ponto (P, N, E, Z).
    // Sem olhar o VALOR da coordenada seguinte — a primeira versão exigia
    // ≥ 1 e uma linha com "0,500" virava cota 8,30 (achado em produção).
    if (inicio >= 0 && nums.length >= inicio + 4 && nums[inicio + 3] !== null) inicio += 1;
    if (inicio < 0 || nums.length < inicio + 3) {
      ignoradas++;
      continue;
    }
    const nome = inicio > 0 ? c[inicio - 1] : undefined;
    const resto = c.slice(inicio + 3).filter((x) => numeroFlexivel(x) === null);
    // A2: no PNEZD o D é o código; o que vier depois dele é descrição livre.
    const sep = separarCodigo(resto[0]);
    const descricao = [sep.descricao, ...resto.slice(1)].join(' ').trim() || undefined;
    brutos.push({ a: nums[inicio]!, b: nums[inicio + 1]!, z: nums[inicio + 2]!, nome, codigo: sep.codigo, descricao, quebra: quebraDe(sep.codigo) });
  }
  return { brutos, separador, cabecalho, ordemPeloCabecalho, ignoradas, geo };
}

function lerGeoJson(texto: string): { brutos: Bruto[]; contorno: Bruto[]; ignoradas: number; avisos: string[] } {
  let raiz: unknown;
  try {
    raiz = JSON.parse(texto);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  const brutos: Bruto[] = [];
  const contorno: Bruto[] = [];
  let ignoradas = 0;
  const avisos: string[] = [];
  const cotaDe = (props: Record<string, unknown> | null | undefined, coords: number[]): number | null => {
    if (coords.length >= 3 && Number.isFinite(coords[2])) return coords[2];
    for (const k of ['cota', 'cota_m', 'cotaM', 'z', 'Z', 'elev', 'elevation', 'altitude', 'alt', 'h', 'ele']) {
      const v = props?.[k];
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      if (typeof v === 'string') {
        const n = numeroFlexivel(v);
        if (n !== null) return n;
      }
    }
    return null;
  };
  const nomeDe = (props: Record<string, unknown> | null | undefined): string | undefined => {
    for (const k of ['nome', 'name', 'id', 'ponto', 'P']) {
      const v = props?.[k];
      if (typeof v === 'string' || typeof v === 'number') return String(v);
    }
    return undefined;
  };
  const visitar = (geom: { type?: string; coordinates?: unknown } | null, props: Record<string, unknown> | null | undefined) => {
    if (!geom) return;
    if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
      const c = geom.coordinates as number[];
      const z = cotaDe(props, c);
      if (c.length >= 2 && z !== null) brutos.push({ a: c[1], b: c[0], z, nome: nomeDe(props) });
      else ignoradas++;
    } else if (geom.type === 'MultiPoint' && Array.isArray(geom.coordinates)) {
      for (const c of geom.coordinates as number[][]) {
        const z = cotaDe(props, c);
        if (c.length >= 2 && z !== null) brutos.push({ a: c[1], b: c[0], z, nome: nomeDe(props) });
        else ignoradas++;
      }
    } else if (geom.type === 'GeometryCollection' && Array.isArray((geom as { geometries?: unknown }).geometries)) {
      for (const g of (geom as { geometries: { type?: string; coordinates?: unknown }[] }).geometries) visitar(g, props);
    } else if ((geom.type === 'Polygon' || geom.type === 'MultiPolygon') && Array.isArray(geom.coordinates)) {
      // P2.65: o LOTE. Só o anel EXTERNO do primeiro polígono — ilhas e buracos
      // não são divisa. Vem sem cota de propósito (`soContorno`).
      const primeiro = geom.type === 'Polygon' ? (geom.coordinates as number[][][]) : (geom.coordinates as number[][][][])[0];
      const anel = primeiro?.[0];
      if (Array.isArray(anel) && anel.length >= 4 && contorno.length === 0) {
        // GeoJSON fecha o anel repetindo o primeiro ponto: entra aberto.
        const fecha = anel.length > 1 && anel[0][0] === anel[anel.length - 1][0] && anel[0][1] === anel[anel.length - 1][1];
        const usar = fecha ? anel.slice(0, -1) : anel;
        for (const c of usar) contorno.push({ a: c[1], b: c[0], z: 0, soContorno: true });
      } else {
        ignoradas++;
      }
    } else {
      ignoradas++;
    }
  };
  const r = raiz as { type?: string; features?: unknown[]; geometry?: unknown; properties?: unknown };
  if (r?.type === 'FeatureCollection' && Array.isArray(r.features)) {
    for (const f of r.features as { geometry?: unknown; properties?: unknown }[]) visitar(f.geometry as never, f.properties as never);
  } else if (r?.type === 'Feature') {
    visitar(r.geometry as never, r.properties as never);
  } else if (r?.type) {
    visitar(r as never, null);
  } else {
    throw new Error('O JSON não é GeoJSON (sem type).');
  }
  if (ignoradas > 0) avisos.push(`${ignoradas} feição(ões) sem ponto ou sem cota foram ignoradas.`);
  return { brutos, contorno, ignoradas, avisos };
}

function lerKml(texto: string): { brutos: Bruto[]; contorno: Bruto[]; ignoradas: number } {
  const brutos: Bruto[] = [];
  const contorno: Bruto[] = [];
  let ignoradas = 0;
  const placemarks = texto.match(/<Placemark[\s\S]*?<\/Placemark>/gi) ?? [];
  for (const pm of placemarks) {
    const nome = pm.match(/<name>([\s\S]*?)<\/name>/i)?.[1]?.trim();
    const ponto = pm.match(/<Point>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>[\s\S]*?<\/Point>/i);
    if (!ponto) {
      // P2.65: um Polygon no KML é o LOTE, não lixo. Só o anel externo.
      const anel = pm.match(/<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>[\s\S]*?<\/outerBoundaryIs>/i);
      if (anel && contorno.length === 0) {
        const vs = anel[1]
          .trim()
          .split(/\s+/)
          .map((t) => t.split(',').map(Number))
          .filter((c) => c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]));
        const fecha = vs.length > 1 && vs[0][0] === vs[vs.length - 1][0] && vs[0][1] === vs[vs.length - 1][1];
        for (const c of fecha ? vs.slice(0, -1) : vs) contorno.push({ a: c[1], b: c[0], z: 0, soContorno: true });
        if (contorno.length >= 3) continue;
        contorno.length = 0;
      }
      ignoradas++;
      continue;
    }
    const partes = ponto[1].trim().split(/[\s]+/)[0].split(',').map((v) => Number(v));
    if (partes.length < 2 || !Number.isFinite(partes[0]) || !Number.isFinite(partes[1])) {
      ignoradas++;
      continue;
    }
    let z = partes.length >= 3 && Number.isFinite(partes[2]) ? partes[2] : null;
    if (z === null) {
      const dado = pm.match(/<Data name="(?:cota|cota_m|z|elev|elevation|altitude)">[\s\S]*?<value>([\s\S]*?)<\/value>/i);
      z = dado ? numeroFlexivel(dado[1]) : null;
    }
    if (z === null) {
      ignoradas++;
      continue;
    }
    brutos.push({ a: partes[1], b: partes[0], z, nome });
  }
  return { brutos, contorno, ignoradas };
}

/** Número dentro de um texto de cota ("101,25", "Cota 101.25", "101.25 m"). */
function numeroNoTexto(t: string): number | null {
  const limpo = t.replace(/\\P|\{|\}|\\[A-Za-z][^;]*;/g, ' ');
  const m = limpo.match(/-?\d{1,4}(?:[.,]\d{1,3})?/);
  if (!m) return null;
  const v = numeroFlexivel(m[0]);
  return v !== null && Math.abs(v) < 10000 ? v : null;
}

/** Marcas (POINT/CIRCLE sem Z) casadas com o texto numérico mais próximo. */
function emparelharMarcasComTextos(
  marcas: { x: number; y: number; z: number }[],
  textos: { x: number; y: number; valor: number; alcance: number }[],
): { brutos: Bruto[]; semTexto: number } {
  const brutos: Bruto[] = [];
  let semTexto = 0;
  const usados = new Set<number>();
  for (const m of marcas) {
    if (m.z !== 0) {
      brutos.push({ a: m.y, b: m.x, z: m.z });
      continue;
    }
    let melhor = -1;
    let menor = Infinity;
    textos.forEach((t, i) => {
      if (usados.has(i)) return;
      const d = Math.hypot(t.x - m.x, t.y - m.y);
      if (d < menor && d <= t.alcance) {
        menor = d;
        melhor = i;
      }
    });
    if (melhor < 0) {
      semTexto++;
      continue;
    }
    usados.add(melhor);
    brutos.push({ a: m.y, b: m.x, z: textos[melhor].valor });
  }
  return { brutos, semTexto };
}

/**
 * DXF (fase 15, via `lerDxfTopografia`): marcas POINT/CIRCLE casadas com o
 * texto numérico mais próximo (ATTRIB de cota primeiro), LINE com Z,
 * LWPOLYLINE com elevação e POLYLINE 3D como linhas de quebra, 3DFACE como
 * TIN importada — blocos INSERT resolvidos.
 */
function lerDxfPontos(texto: string): {
  brutos: Bruto[];
  contorno: Bruto[];
  camadaDoContorno?: string;
  faces: number[];
  ignoradas: number;
  avisos: string[];
  unidade: 'M' | 'MM' | 'CM' | null;
  quebras: number;
  polilinhasSemCota: number;
} {
  const { entidades, insunits, avisos: avisosDxf } = lerDxfTopografia(texto);
  // O que o `$INSUNITS` DECLARA (4 = mm, 5 = cm, 6 = m). `importarPontos` confere contra o tamanho do levantamento.
  const unidade: 'M' | 'MM' | 'CM' | null = insunits === 4 ? 'MM' : insunits === 6 ? 'M' : insunits === 5 ? 'CM' : null;
  const marcas = entidades.filter((e) => e.tipo === 'POINT' || e.tipo === 'CIRCLE').map((e) => ({ x: e.x, y: e.y, z: e.z }));
  const ehCota = (tag?: string) => !!tag && /ELEV|COTA|^Z$|ALT|NIVEL|NÍVEL/i.test(tag);
  const textos = entidades
    .filter((e) => (e.tipo === 'TEXT' || e.tipo === 'MTEXT' || e.tipo === 'ATTRIB') && e.texto)
    // ATTRIB de cota (tag ELEV/COTA/Z) vai na frente: com dois textos à mesma
    // distância, vence o que se declara cota.
    .sort((p, q) => Number(ehCota(q.tag)) - Number(ehCota(p.tag)))
    .map((e) => ({ x: e.x, y: e.y, valor: numeroNoTexto(e.texto!), alcance: Math.max(3, (e.altura ?? 1) * 6) * (ehCota(e.tag) ? 2 : 1) }))
    .filter((t): t is { x: number; y: number; valor: number; alcance: number } => t.valor !== null);
  const avisos: string[] = [...avisosDxf];
  const { brutos, semTexto } = emparelharMarcasComTextos(marcas, textos);
  // Linhas de quebra: LINE/polilinha com Z. Sem Z é desenho 2D — contado, não lido.
  let quebras = 0;
  let polilinhasSemCota = 0;
  for (const e of entidades) {
    if (e.tipo !== 'LINE' && e.tipo !== 'POLILINHA') continue;
    const vs = e.vertices ?? [];
    if (vs.length < 2) continue;
    if (!e.temZ) {
      polilinhasSemCota++;
      continue;
    }
    const q = quebras++;
    for (const v of vs) brutos.push({ a: v.y, b: v.x, z: v.z, codigo: `quebra ${q + 1}`, quebra: q });
  }
  /**
   * P2.65 — O CONTORNO DO LOTE. A polilinha FECHADA de maior área, com a
   * camada decidindo empates: `DIVISA`, `LIMITE`, `LOTE`, `PERIMETRO`… é como
   * o topógrafo nomeia. Sem camada reconhecível, ainda vale a maior fechada —
   * e a tela mostra de qual camada veio, para conferir antes de aceitar.
   *
   * ⚠️ Estes vértices NÃO viram pontos cotados (`soContorno`): a polilinha do
   * lote quase nunca tem Z, e cota zero no meio do levantamento afundaria a
   * superfície inteira.
   */
  // ⚠️ `quadra` NÃO entra: a quadra contém vários lotes, e ela costuma ser a
  // polilinha fechada de MAIOR área do arquivo — seria a primeira a ser escolhida
  // e lançaria o quarteirão inteiro como divisa do imóvel.
  // O mesmo nome que os importadores de Inserir › Importar reconhecem (09/12/2026): uma regra só.
  const CAMADA_DE_DIVISA = NOME_DE_CAMADA_DE_LOTE;
  const fechadas = entidades
    .filter((e) => e.tipo === 'POLILINHA' && e.fechada && (e.vertices?.length ?? 0) >= 3)
    .map((e) => {
      const vs = e.vertices!;
      let dobro = 0;
      for (let i = 0; i < vs.length; i++) {
        const a = vs[i];
        const b = vs[(i + 1) % vs.length];
        dobro += a.x * b.y - b.x * a.y;
      }
      return { camada: e.camada, vs, area: Math.abs(dobro) / 2, naCamada: CAMADA_DE_DIVISA.test(e.camada), temZ: e.temZ };
    })
    .sort((u, v) => Number(v.naCamada) - Number(u.naCamada) || v.area - u.area);
  const escolhida = fechadas[0];
  const contorno: Bruto[] = [];
  if (escolhida) {
    // O leitor repete o primeiro vértice para fechar; o anel entra aberto.
    const vs = escolhida.vs;
    const ultimo = vs[vs.length - 1];
    const fecha = vs.length > 1 && ultimo.x === vs[0].x && ultimo.y === vs[0].y;
    // L2: a polilinha com Z (3D, ou com elevação) traz a cota de cada vértice.
    for (const v of fecha ? vs.slice(0, -1) : vs) contorno.push({ a: v.y, b: v.x, z: escolhida.temZ ? v.z : 0, soContorno: true, zConhecida: !!escolhida.temZ });
  }

  // TIN importada: 3DFACE. Vértices iguais (x, y, z) viram um só ponto.
  const faces: number[] = [];
  const indiceDoVertice = new Map<string, number>();
  for (const e of entidades) {
    if (e.tipo !== 'FACE') continue;
    const idx: number[] = [];
    for (const v of e.vertices ?? []) {
      const chave = `${v.x},${v.y},${v.z}`;
      let i = indiceDoVertice.get(chave);
      if (i === undefined) {
        i = brutos.length;
        indiceDoVertice.set(chave, i);
        brutos.push({ a: v.y, b: v.x, z: v.z, codigo: 'face' });
      }
      idx.push(i);
    }
    if (idx.length === 3) faces.push(...idx);
  }
  if (semTexto > 0) avisos.push(`${semTexto} marca(s) sem cota em Z e sem texto numérico por perto foram ignoradas.`);
  if (polilinhasSemCota > 0) avisos.push(`${polilinhasSemCota} linha(s)/polilinha(s) sem Z (desenho 2D) ficaram de fora.`);
  if (marcas.length === 0 && quebras === 0 && faces.length === 0) avisos.push('O DXF não tem POINT, CIRCLE, polilinha com Z nem 3DFACE — nada para importar.');
  return { brutos, contorno, camadaDoContorno: escolhida?.camada, faces, ignoradas: semTexto, avisos, unidade, quebras, polilinhasSemCota };
}

/**
 * LandXML (fase 15): `<Surface>` com `<Pnts><P id>` (norte este cota) e
 * `<Faces><F>` (três ids), `<Breaklines><Breakline><PntList3D>`, e
 * `<CgPoints><CgPoint>`. Unidade por `<Metric linearUnit="…">`.
 */
function lerLandXml(texto: string): { brutos: Bruto[]; contorno: Bruto[]; faces: number[]; unidade: 'M' | 'MM'; avisos: string[]; quebras: number } {
  const avisos: string[] = [];
  const unidade: 'M' | 'MM' = /linearUnit\s*=\s*"millimeter"/i.test(texto) ? 'MM' : 'M';
  if (/<Imperial\b/i.test(texto)) avisos.push('LandXML em unidades imperiais: as coordenadas foram lidas como estão (sem converter pés).');
  const brutos: Bruto[] = [];
  const faces: number[] = [];
  const indicePorId = new Map<string, number>();
  const tres = (s: string): [number, number, number] | null => {
    const n = s.trim().split(/[\s,]+/).map(Number);
    return n.length >= 3 && n.slice(0, 3).every(Number.isFinite) ? [n[0], n[1], n[2]] : null;
  };
  for (const m of texto.matchAll(/<P\b([^>]*)>([^<]*)<\/P>/g)) {
    const id = m[1].match(/\bid\s*=\s*"([^"]*)"/)?.[1];
    const v = tres(m[2]);
    if (!v) continue;
    if (id !== undefined) indicePorId.set(id, brutos.length);
    brutos.push({ a: v[0], b: v[1], z: v[2], nome: id });
  }
  let facesInvalidas = 0;
  for (const m of texto.matchAll(/<F\b([^>]*)>([^<]*)<\/F>/g)) {
    if (/\bi\s*=\s*"1"/.test(m[1])) continue; // face invisível
    const ids = m[2].trim().split(/\s+/);
    const idx = ids.slice(0, 3).map((id) => indicePorId.get(id));
    if (idx.length === 3 && idx.every((i) => i !== undefined)) faces.push(...(idx as number[]));
    else facesInvalidas++;
  }
  if (facesInvalidas > 0) avisos.push(`${facesInvalidas} face(s) do LandXML apontam para pontos inexistentes e foram ignoradas.`);
  let quebras = 0;
  for (const m of texto.matchAll(/<Breakline\b[^>]*>[\s\S]*?<PntList3D>([^<]*)<\/PntList3D>[\s\S]*?<\/Breakline>/g)) {
    const n = m[1].trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
    const q = quebras;
    let vertices = 0;
    for (let i = 0; i + 2 < n.length; i += 3) {
      brutos.push({ a: n[i], b: n[i + 1], z: n[i + 2], codigo: `quebra ${q + 1}`, quebra: q });
      vertices++;
    }
    if (vertices >= 2) quebras++;
  }
  for (const m of texto.matchAll(/<CgPoint\b([^>]*)>([^<]*)<\/CgPoint>/g)) {
    const v = tres(m[2]);
    if (!v) continue;
    const nome = m[1].match(/\bname\s*=\s*"([^"]*)"/)?.[1];
    const codigo = m[1].match(/\bcode\s*=\s*"([^"]*)"/)?.[1];
    brutos.push({ a: v[0], b: v[1], z: v[2], nome, codigo });
  }
  if (brutos.length === 0) avisos.push('O LandXML não tem <Pnts>, <Breakline> nem <CgPoint> — nada para importar.');

  /**
   * P2.65: `<Parcels><Parcel><CoordGeom>` é o LOTE com valor jurídico do
   * LandXML — é para isso que a seção existe. Os vértices saem dos `<Start>`
   * das feições na ordem em que aparecem (o `<End>` de uma é o `<Start>` da
   * seguinte num contorno fechado); o último `<End>` fecha e fica de fora.
   */
  const contorno: Bruto[] = [];
  const parcel = texto.match(/<Parcel\b[\s\S]*?<CoordGeom\b[\s\S]*?<\/CoordGeom>/i)?.[0];
  if (parcel) {
    for (const m of parcel.matchAll(/<Start\b[^>]*>([^<]*)<\/Start>/g)) {
      const n = m[1].trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
      // L2: `<Start>norte este cota</Start>` — o terceiro número é a cota do vértice.
      if (n.length >= 2) contorno.push({ a: n[0], b: n[1], z: n.length >= 3 ? n[2] : 0, soContorno: true, zConhecida: n.length >= 3 });
    }
    if (contorno.length < 3) contorno.length = 0;
  }
  return { brutos, contorno, faces, unidade, avisos, quebras };
}

function atributo(tag: string, nome: string): number | null {
  const m = tag.match(new RegExp(`\\b${nome}\\s*=\\s*"([^"]*)"`, 'i')) ?? tag.match(new RegExp(`\\b${nome}\\s*=\\s*'([^']*)'`, 'i'));
  return m ? numeroFlexivel(m[1].replace(/px|pt|mm|cm/i, '')) : null;
}

// ── Curvas de nível num SVG (fase 11) ─────────────────────────────────────

interface CurvaSvg {
  /** Vértices em unidades do arquivo, como escritos. */
  pontos: { x: number; y: number }[];
  /** Cota explícita (`data-cota`, `data-elevation`, `data-z`) ou casada com um texto. */
  cotaM: number | null;
  mestra: boolean;
}

function cotaExplicita(tag: string): number | null {
  for (const nome of ['data-cota', 'data-elevation', 'data-elev', 'data-z', 'data-cota-m']) {
    const m = tag.match(new RegExp(`\\b${nome}\\s*=\\s*"([^"]*)"`, 'i'));
    if (m) {
      const v = numeroFlexivel(m[1]);
      if (v !== null) return v;
    }
  }
  return null;
}

function distanciaAPolilinhaSvg(p: { x: number; y: number }, pts: { x: number; y: number }[]): number {
  let menor = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    const d = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    if (d < menor) menor = d;
  }
  return menor;
}

/**
 * As curvas de nível de um SVG: `<path>`, `<polyline>` e `<polygon>` com ≥ 3
 * vértices. A cota vem de `data-cota` (o SVG do ÒPURA e vários GIS escrevem
 * assim) ou do texto numérico mais próximo da linha — o rótulo que o CAD põe
 * sobre a curva. Cada texto serve a UMA curva (a mais próxima); curva sem
 * rótulo fica sem cota e não vira ponto.
 */
export function lerCurvasDoSvg(
  texto: string,
  opcoes: {
    textosParaCota?: { x: number; y: number; valor: number; alcance: number }[];
    /** Fase 15: aplicar o `transform` acumulado de cada elemento (o SVG do ÒPURA NÃO: o Y dele entra cru). */
    transform?: 'APLICAR' | 'IGNORAR';
    /** Comprimento alvo dos segmentos ao achatar Bézier/arco, na unidade do arquivo. */
    passo?: number;
    /** Os elementos já tokenizados, quando quem chama já os tem. */
    elementos?: ElementoSvg[];
  } = {},
): { curvas: CurvaSvg[]; temBezier: boolean } {
  const curvas: CurvaSvg[] = [];
  let temBezier = false;
  const aplicarT = opcoes.transform === 'APLICAR';
  const elementos = opcoes.elementos ?? elementosDoSvg(texto, { aplicarTransform: aplicarT }).elementos;
  const noDesenho = (el: ElementoSvg, p: { x: number; y: number }) => (aplicarT ? aplicar(el.ctm, p) : p);
  for (const el of elementos) {
    const tag = el.atributos;
    if (el.tag === 'path') {
      const d = tag.match(/\bd\s*=\s*"([^"]+)"/)?.[1] ?? tag.match(/\bd\s*=\s*'([^']+)'/)?.[1];
      if (!d) continue;
      const cota = cotaExplicita(tag);
      const mestra = /\bclass\s*=\s*"[^"]*mestra/.test(tag);
      // O achatamento é no espaço do elemento; a afim comuta com ele.
      const passoLocal = opcoes.passo !== undefined && aplicarT ? opcoes.passo / escalaDa(el.ctm) : opcoes.passo;
      for (const s of verticesDoPath(d, { passo: passoLocal })) {
        if (s.pontos.length < 3) continue;
        if (s.temCurvasBezier) temBezier = true;
        curvas.push({ pontos: s.pontos.map((p) => noDesenho(el, p)), cotaM: cota, mestra });
      }
    } else if (el.tag === 'polyline' || el.tag === 'polygon') {
      const pts = tag.match(/\bpoints\s*=\s*"([^"]+)"/)?.[1];
      if (!pts) continue;
      const nums = pts.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/g)?.map(Number) ?? [];
      const pontos: { x: number; y: number }[] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) pontos.push(noDesenho(el, { x: nums[i], y: nums[i + 1] }));
      if (el.tag === 'polygon' && pontos.length > 0) pontos.push(pontos[0]);
      if (pontos.length < 3) continue;
      curvas.push({ pontos, cotaM: cotaExplicita(tag), mestra: false });
    }
  }
  // Textos → curvas sem cota explícita: cada texto vai para a curva mais
  // próxima dele, desde que a distância caiba no alcance do texto.
  const textos = opcoes.textosParaCota ?? [];
  const usados = new Set<number>();
  for (const [ti, t] of textos.entries()) {
    let melhor = -1;
    let menor = Infinity;
    curvas.forEach((c, ci) => {
      if (c.cotaM !== null) return;
      const d = distanciaAPolilinhaSvg(t, c.pontos);
      if (d < menor && d <= t.alcance) {
        menor = d;
        melhor = ci;
      }
    });
    if (melhor >= 0) {
      curvas[melhor].cotaM = t.valor;
      usados.add(ti);
    }
  }
  return { curvas, temBezier };
}

/**
 * Pontos cotados a partir das curvas: cada curva reamostrada ao longo do
 * comprimento a um passo tal que o total fique perto de `alvo` pontos (a TIN
 * de milhares de vértices por curva só deixa a versão pesada sem melhorar
 * nada). Os vértices originais entram quando o passo é maior que o trecho.
 */
export function pontosDasCurvas(
  curvas: { pontos: { x: number; y: number }[]; cotaM: number }[],
  alvo = 1500,
  passoMinimo = 1,
): { x: number; y: number; z: number; curva: number }[] {
  const comprimentos = curvas.map((c) => {
    let s = 0;
    for (let i = 0; i + 1 < c.pontos.length; i++) s += Math.hypot(c.pontos[i + 1].x - c.pontos[i].x, c.pontos[i + 1].y - c.pontos[i].y);
    return s;
  });
  const total = comprimentos.reduce((a, b) => a + b, 0);
  const passo = Math.max(passoMinimo, total / Math.max(1, alvo));
  const saida: { x: number; y: number; z: number; curva: number }[] = [];
  curvas.forEach((c, ci) => {
    const pts = c.pontos;
    if (pts.length < 2) return;
    saida.push({ x: pts[0].x, y: pts[0].y, z: c.cotaM, curva: ci });
    let acumulado = 0;
    let proximo = passo;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      while (seg > 0 && proximo <= acumulado + seg) {
        const t = (proximo - acumulado) / seg;
        saida.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: c.cotaM, curva: ci });
        proximo += passo;
      }
      acumulado += seg;
    }
    const fim = pts[pts.length - 1];
    const ultimo = saida[saida.length - 1];
    if (ultimo.curva !== ci || Math.hypot(ultimo.x - fim.x, ultimo.y - fim.y) > passo * 0.25) {
      saida.push({ x: fim.x, y: fim.y, z: c.cotaM, curva: ci });
    }
  });
  return saida;
}

function lerSvgPontos(texto: string): { brutos: Bruto[]; ignoradas: number; avisos: string[]; alturaSvg: number; curvasLidas: number; curvasSemCota: number; quebras: number } {
  const avisos: string[] = [];
  let curvasLidas = 0;
  let curvasSemCota = 0;
  const viewBox = texto.match(/viewBox\s*=\s*"([^"]+)"/i)?.[1]?.trim().split(/[\s,]+/).map(Number);
  const alturaAttr = atributo(texto.match(/<svg[^>]*>/i)?.[0] ?? '', 'height');
  const alturaSvg = viewBox && viewBox.length === 4 ? viewBox[1] + viewBox[3] : (alturaAttr ?? 0);
  // Fase 15: os elementos saem com a matriz acumulada dos `transform` acima
  // deles, já aplicada às coordenadas. O que fica em <defs> não sai.
  const { elementos, transformNaRaiz, comTransform, usos, usosSemAlvo } = elementosDoSvg(texto, { aplicarTransform: true });
  if (transformNaRaiz) avisos.push('O <svg> raiz tem transform, que a especificação ignora: as coordenadas foram lidas sem ele.');
  if (comTransform > 0) avisos.push(`transform aplicado em ${comTransform} elemento(s) do SVG.`);
  // Fase 16: <use> de símbolo vira o que o símbolo desenha, na posição do use.
  if (usos > 0) avisos.push(`${usos - usosSemAlvo} <use> resolvido(s) pelo símbolo referenciado${usosSemAlvo > 0 ? `; ${usosSemAlvo} sem alvo no arquivo` : ''}.`);
  const marcas: { x: number; y: number; z: number }[] = [];
  const textos: { x: number; y: number; valor: number; alcance: number }[] = [];
  for (const el of elementos) {
    const tag = el.atributos;
    if (el.tag === 'circle' || el.tag === 'ellipse') {
      const cx = atributo(tag, 'cx');
      const cy = atributo(tag, 'cy');
      if (cx !== null && cy !== null) marcas.push({ ...aplicar(el.ctm, { x: cx, y: cy }), z: 0 });
    } else if (el.tag === 'rect') {
      const x = atributo(tag, 'x');
      const y = atributo(tag, 'y');
      const w = atributo(tag, 'width') ?? 0;
      const h = atributo(tag, 'height') ?? 0;
      const esc = escalaDa(el.ctm);
      if (x !== null && y !== null && w > 0 && w * esc <= 20 && h > 0 && h * esc <= 20) marcas.push({ ...aplicar(el.ctm, { x: x + w / 2, y: y + h / 2 }), z: 0 });
    } else if (el.tag === 'text') {
      const x = atributo(tag, 'x');
      const y = atributo(tag, 'y');
      const conteudo = (el.conteudo ?? '').replace(/<[^>]+>/g, ' ').replace(/&#?\w+;/g, ' ');
      const valor = numeroNoTexto(conteudo);
      if (x !== null && y !== null && valor !== null) {
        const tamanho = (atributo(tag, 'font-size') ?? 12) * escalaDa(el.ctm);
        textos.push({ ...aplicar(el.ctm, { x, y }), valor, alcance: Math.max(30, tamanho * 4) });
      }
    }
  }
  const { brutos, semTexto } = emparelharMarcasComTextos(marcas, textos);
  // Os textos que sobraram das marcas rotulam CURVAS (fase 11): uma polilinha
  // com um número ao lado é uma curva de nível com a cota escrita.
  const usadosPorMarca = new Set<number>();
  for (const b of brutos) {
    const i = textos.findIndex((t, k) => !usadosPorMarca.has(k) && t.valor === b.z && Math.hypot(t.x - b.b, t.y - b.a) <= t.alcance);
    if (i >= 0) usadosPorMarca.add(i);
  }
  const textosLivres = textos.filter((_, k) => !usadosPorMarca.has(k));
  // Bézier/arco achatados a ~1/400 da diagonal da caixa (16 segmentos por curva sem caixa).
  const passo = viewBox && viewBox.length === 4 ? Math.hypot(viewBox[2], viewBox[3]) / 400 : undefined;
  const { curvas, temBezier } = lerCurvasDoSvg(texto, { textosParaCota: textosLivres, transform: 'APLICAR', passo, elementos });
  const comCota = curvas.filter((c): c is CurvaSvg & { cotaM: number } => c.cotaM !== null);
  curvasLidas = comCota.length;
  curvasSemCota = curvas.length - comCota.length;
  let quebras = 0;
  if (comCota.length > 0) {
    // Reamostra em unidades do arquivo; a escala para mm vem depois. Cada
    // curva com cota é também uma linha de quebra plana (fase 15).
    for (const p of pontosDasCurvas(comCota, 1500, 0.5)) brutos.push({ a: p.y, b: p.x, z: p.z, codigo: `curva ${p.z}`, quebra: p.curva });
    quebras = comCota.length;
    if (temBezier) avisos.push('Curvas em Bézier/arco do SVG foram achatadas em segmentos ao longo do traço.');
  }
  if (curvasSemCota > 0) avisos.push(`${curvasSemCota} polilinha(s) sem cota (nem data-cota nem número ao lado) ficaram de fora.`);
  if (semTexto > 0) avisos.push(`${semTexto} marca(s) sem texto numérico por perto foram ignoradas.`);
  if (marcas.length === 0 && comCota.length === 0) avisos.push('O SVG não tem marcas de ponto nem curvas com cota — nada para importar.');
  return { brutos, ignoradas: semTexto, avisos, alturaSvg, curvasLidas, curvasSemCota, quebras };
}

/**
 * O SVG de curvas que o próprio ÒPURA exporta (`svgDasCurvas`): os `d` dos
 * paths trazem as coordenadas CRUAS do desenho, em mm — é o grupo
 * `<g transform="scale(1,-1)">` que vira a tela, não o número escrito. Então
 * o Y entra como está (nem negado, nem invertido pela viewBox). Cada curva
 * tem `data-cota`; os pontos cotados (cruz azul + texto) também entram.
 */
function lerCurvasSvgDoOpura(texto: string): { pontos: PontoImportado[]; curvasLidas: number; avisos: string[] } {
  const avisos: string[] = [];
  const { curvas } = lerCurvasDoSvg(texto, { transform: 'IGNORAR', passo: 250 });
  const comCota = curvas.filter((c): c is CurvaSvg & { cotaM: number } => c.cotaM !== null);
  // Cada curva é também uma linha de quebra plana (fase 15): a triangulação
  // não atravessa a curva, que é o que uma curva de nível diz do terreno.
  const pontos: PontoImportado[] = pontosDasCurvas(comCota, 1500, 250).map((p) => ({
    x: p.x,
    y: p.y,
    cotaM: p.z,
    codigo: `curva ${p.z}`,
    quebra: p.curva,
  }));
  // Pontos cotados originais: <text ... transform="scale(1,-1)"> azul (#1d4ed8)
  // a (x + 1,5r, -(y + 1,5r)) de uma cruz; recupera pela cruz (path com dois M).
  for (const m of texto.matchAll(/<path d="M(-?[\d.]+) (-?[\d.]+) L(-?[\d.]+) (-?[\d.]+) M(-?[\d.]+) (-?[\d.]+) L(-?[\d.]+) (-?[\d.]+)" stroke="#1d4ed8"[^>]*\/>\s*<text x="(-?[\d.]+)" y="(-?[\d.]+)"[^>]*>([^<]+)<\/text>/g)) {
    const cx = (Number(m[1]) + Number(m[3])) / 2;
    const cy = (Number(m[2]) + Number(m[4])) / 2;
    const cota = numeroFlexivel(m[11]);
    if (cota !== null) pontos.push({ x: cx, y: cy, cotaM: cota, codigo: 'ponto cotado' });
  }
  if (comCota.length === 0) avisos.push('Nenhuma curva com data-cota neste SVG.');
  const meta = texto.match(/<metadata>([\s\S]*?)<\/metadata>/)?.[1];
  if (meta) {
    const eq = meta.match(/equidistanciaM&quot;:([\d.]+)/) ?? meta.match(/equidistanciaM":([\d.]+)/);
    if (eq) avisos.push(`Curvas do ÒPURA com equidistância de ${eq[1]} m — os pontos reamostrados ao longo delas reconstroem o relevo entre curvas por triangulação.`);
  }
  return { pontos, curvasLidas: comCota.length, avisos };
}

// ── Ordem, unidade e ancoragem ────────────────────────────────────────────

function pareceUtm(brutos: Bruto[]): { sim: boolean; norteEmA: boolean } {
  if (brutos.length === 0) return { sim: false, norteEmA: true };
  const med = (xs: number[]) => xs.slice().sort((p, q) => p - q)[Math.floor(xs.length / 2)];
  const a = Math.abs(med(brutos.map((b) => b.a)));
  const b = Math.abs(med(brutos.map((b) => b.b)));
  const ehNorte = (v: number) => v >= 1_000_000 && v <= 10_000_000;
  const ehEste = (v: number) => v >= 100_000 && v <= 900_000;
  if (ehNorte(a) && ehEste(b)) return { sim: true, norteEmA: true };
  if (ehNorte(b) && ehEste(a)) return { sim: true, norteEmA: false };
  return { sim: false, norteEmA: true };
}

function centro(ps: { x: number; y: number }[]): Point {
  const xs = ps.map((p) => p.x);
  const ys = ps.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/**
 * O importador. `formato` decide o leitor; as opções resolvem o que o arquivo
 * não diz (ordem N/E, unidade, onde cai no desenho, escala do SVG).
 */
export function importarPontos(
  texto: string,
  formato: FormatoDeImportacao,
  ctx: ContextoDaImportacao,
  opcoes: OpcoesDeImportacao = {},
): ResultadoDaImportacao {
  const avisos: string[] = [];
  let brutos: Bruto[] = [];
  let ignoradas = 0;
  let separador: string | undefined;
  let cabecalho: boolean | undefined;
  let ordem: 'NEZ' | 'ENZ' | 'GEO' = 'NEZ';
  let unidade: ResultadoDaImportacao['detectado']['unidade'] = 'M';
  let alturaSvg = 0;
  let unidadeDoDxf: 'M' | 'MM' | 'CM' | null = null;
  let curvasLidas: number | undefined;
  let curvasSemCota: number | undefined;
  // Fase 15: faces da TIN importada (índices em `brutos`, que a ordem preserva).
  let faces: number[] = [];
  const ordemPedida = opcoes.ordem ?? 'AUTO';
  const unidadePedida = opcoes.unidade ?? 'AUTO';

  // Curvas do próprio ÒPURA (fase 11): já em mm do desenho.
  if (formato === 'CURVAS_SVG') {
    const l = lerCurvasSvgDoOpura(texto);
    avisos.push(...l.avisos);
    let pontosC = l.pontos.map((p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));
    let ancC: ResultadoDaImportacao['detectado']['ancoragem'] = 'DIRETO';
    if (opcoes.ancoragem === 'CENTRO_DO_LOTE' && ctx.anel && ctx.anel.length >= 3 && pontosC.length > 0) {
      const cp = centro(pontosC);
      const cl = centro(ctx.anel);
      pontosC = pontosC.map((p) => ({ ...p, x: Math.round(p.x + cl.x - cp.x), y: Math.round(p.y + cl.y - cp.y) }));
      ancC = 'CENTRO_DO_LOTE';
    }
    const dentro = ctx.anel && ctx.anel.length >= 3 ? pontosC.filter((p) => pointInPolygon(ctx.anel!, p)).length : pontosC.length;
    if (pontosC.length > 0 && dentro === 0) avisos.push('Nenhum ponto cai dentro do lote: este SVG é de outro estudo? Use "Centro dos pontos no centro do lote".');
    const quebrasC = linhasDeQuebraDe(pontosC);
    return {
      formato,
      pontos: pontosC,
      linhasDeQuebra: quebrasC,
      tinImportada: null,
      detectado: { ordem: 'ENZ', unidade: 'MM', ancoragem: ancC, linhasLidas: pontosC.length, linhasIgnoradas: 0, curvasLidas: l.curvasLidas, curvasSemCota: 0, linhasDeQuebra: quebrasC.length },
      dentroDoLote: dentro,
      // Curvas e perfis do próprio ÒPURA não trazem lote (P2.65).
      contorno: null,
      avisos,
    };
  }

  // Perfis do próprio ÒPURA (fase 10): saída direta, sem passar por ordem/unidade.
  if (formato === 'PERFIL_CSV' || formato === 'PERFIL_SVG') {
    let pontosP: PontoImportado[];
    let lidas: number;
    let ignoradasP = 0;
    if (formato === 'PERFIL_CSV') {
      const l = lerPerfilCsvDoOpura(texto);
      pontosP = l.pontos;
      lidas = l.pontos.length + l.ignoradas;
      ignoradasP = l.ignoradas;
      if (l.ignoradas > 0) avisos.push(`${l.ignoradas} amostra(s) sem cota (nodata) ficaram de fora.`);
    } else {
      const perfil = lerPerfilSvgDoOpura(texto);
      lidas = perfil.pontos.length + perfil.ignoradas;
      if (perfil.exato) {
        // Fase 15: posição e cota exatas dos metadados — sem linha de apoio,
        // sem a precisão do gráfico.
        pontosP = perfil.pontos.map((p) => ({ x: p.x!, y: p.y!, cotaM: p.cotaM }));
        ignoradasP = perfil.ignoradas;
        if (perfil.ignoradas > 0) avisos.push(`${perfil.ignoradas} amostra(s) sem cota (nodata) ficaram de fora.`);
        avisos.push('Posições e cotas exatas lidas dos metadados do SVG do perfil.');
      } else {
        if (!ctx.linhaDoPerfil || ctx.linhaDoPerfil.length < 2) {
          throw new Error(
            'O SVG de perfil só tem distância e cota: escolha em "Perfil altimétrico" a linha (um corte ou a linha desenhada) sobre a qual os pontos vão se apoiar, e importe de novo.',
          );
        }
        const compLinha = ctx.linhaDoPerfil[ctx.linhaDoPerfil.length - 1].distM;
        if (Math.abs(compLinha - perfil.comprimentoM) > Math.max(0.5, perfil.comprimentoM * 0.02)) {
          avisos.push(`O perfil tem ${perfil.comprimentoM.toFixed(1)} m e a linha escolhida tem ${compLinha.toFixed(1)} m: os pontos foram apoiados pela distância, do início da linha.`);
        }
        const r = perfilSobreLinha(perfil.pontos, ctx.linhaDoPerfil);
        pontosP = r.pontos;
        ignoradasP = r.foraDaLinha;
        if (r.foraDaLinha > 0) avisos.push(`${r.foraDaLinha} ponto(s) do perfil passam do fim da linha e ficaram de fora.`);
        avisos.push('Cotas lidas do gráfico: a precisão é a da escala do desenho (≈ 1 cm); o CSV do perfil traz os valores exatos.');
      }
    }
    pontosP = pontosP.map((p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));
    if (pontosP.length >= 3 && colineares(pontosP)) {
      avisos.push('Todos os pontos estão numa reta só: sozinhos não triangulam. Acrescente aos pontos existentes ou importe outro perfil que cruze este.');
    }
    const dentro = ctx.anel && ctx.anel.length >= 3 ? pontosP.filter((p) => pointInPolygon(ctx.anel!, p)).length : pontosP.length;
    if (pontosP.length > 0 && dentro === 0) avisos.push('Nenhum ponto cai dentro do lote.');
    return {
      formato,
      pontos: pontosP,
      linhasDeQuebra: [],
      tinImportada: null,
      detectado: { ordem: 'ENZ', unidade: 'MM', ancoragem: 'DIRETO', linhasLidas: lidas, linhasIgnoradas: ignoradasP },
      dentroDoLote: dentro,
      // Curvas e perfis do próprio ÒPURA não trazem lote (P2.65).
      contorno: null,
      avisos,
    };
  }

  // P2.65: vértices do contorno do lote, na ordem do anel. Entram no FIM de
  // `brutos` — a TIN importada indexa `pontos` por posição, e acrescentar no
  // fim não mexe nos índices das faces.
  let contornoBruto: Bruto[] = [];
  let origemDoContorno: OrigemDoContorno | null = null;
  let camadaDoContorno: string | undefined;

  if (formato === 'TEXTO') {
    const l = lerTexto(texto);
    brutos = l.brutos;
    ignoradas = l.ignoradas;
    separador = l.separador === '\t' ? 'tab' : l.separador === ' ' ? 'espaço' : l.separador;
    cabecalho = l.cabecalho;
    if (l.geo) ordem = 'GEO';
    else if (l.ordemPeloCabecalho) ordem = l.ordemPeloCabecalho;
    else if (ordemPedida !== 'AUTO') ordem = ordemPedida;
    else {
      const utm = pareceUtm(brutos);
      ordem = utm.sim ? (utm.norteEmA ? 'NEZ' : 'ENZ') : 'NEZ';
      if (!utm.sim && brutos.length > 0) avisos.push('Sem cabeçalho: as colunas foram lidas como P, N, E, Z (PNEZD). Se o arquivo é P, E, N, Z, troque a ordem.');
    }
  } else if (formato === 'GEOJSON') {
    const l = lerGeoJson(texto);
    brutos = l.brutos;
    ignoradas = l.ignoradas;
    avisos.push(...l.avisos);
    contornoBruto = l.contorno;
    ordem = 'GEO';
  } else if (formato === 'KML') {
    const l = lerKml(texto);
    brutos = l.brutos;
    ignoradas = l.ignoradas;
    contornoBruto = l.contorno;
    ordem = 'GEO';
    if (ignoradas > 0) avisos.push(`${ignoradas} Placemark(s) sem Point ou sem altitude foram ignorados.`);
  } else if (formato === 'DXF') {
    const l = lerDxfPontos(texto);
    brutos = l.brutos;
    ignoradas = l.ignoradas;
    avisos.push(...l.avisos);
    unidadeDoDxf = l.unidade;
    faces = l.faces;
    contornoBruto = l.contorno;
    camadaDoContorno = l.camadaDoContorno;
    curvasSemCota = l.polilinhasSemCota > 0 ? l.polilinhasSemCota : undefined;
    ordem = 'NEZ'; // as marcas saem como a = y (N), b = x (E)
  } else if (formato === 'LANDXML') {
    const l = lerLandXml(texto);
    brutos = l.brutos;
    avisos.push(...l.avisos);
    unidadeDoDxf = l.unidade;
    faces = l.faces;
    contornoBruto = l.contorno;
    ordem = 'NEZ'; // LandXML escreve norte, este, cota
  } else {
    const l = lerSvgPontos(texto);
    brutos = l.brutos;
    ignoradas = l.ignoradas;
    avisos.push(...l.avisos);
    alturaSvg = l.alturaSvg;
    curvasLidas = l.curvasLidas;
    curvasSemCota = l.curvasSemCota;
    ordem = 'NEZ';
  }

  if (contornoBruto.length >= 3) {
    origemDoContorno = 'POLIGONO_DO_ARQUIVO';
    contornoBruto.forEach((b, i) => brutos.push({ ...b, contorno: i, soContorno: true }));
  } else {
    // Sem polígono no arquivo: os PONTOS com código de divisa (M1, M2, DIV…),
    // na ordem do arquivo. Estes continuam sendo pontos cotados — são medidas
    // de verdade, não só desenho.
    let k = 0;
    for (const b of brutos) {
      if (b.codigo && CODIGO_DE_DIVISA.test(b.codigo.trim())) b.contorno = k++;
    }
    if (k >= 3) origemDoContorno = 'CODIGO_DOS_PONTOS';
    else for (const b of brutos) delete b.contorno;
  }

  // Em (E, N) metros (ou graus quando GEO), já na ordem certa.
  let pontosEN: {
    e: number;
    n: number;
    z: number;
    nome?: string;
    codigo?: string;
    descricao?: string;
    quebra?: number;
    contorno?: number;
    soContorno?: boolean;
    zConhecida?: boolean;
  }[] = brutos.map((b) =>
    ordem === 'ENZ'
      ? { e: b.a, n: b.b, z: b.z, nome: b.nome, codigo: b.codigo, descricao: b.descricao, quebra: b.quebra, contorno: b.contorno, soContorno: b.soContorno, zConhecida: b.zConhecida }
      : { e: b.b, n: b.a, z: b.z, nome: b.nome, codigo: b.codigo, descricao: b.descricao, quebra: b.quebra, contorno: b.contorno, soContorno: b.soContorno, zConhecida: b.zConhecida },
  );

  let ancoragem: ResultadoDaImportacao['detectado']['ancoragem'] = 'DIRETO';
  let zonaUtm: number | undefined;
  let pontos: PontoImportado[] = [];

  if (formato === 'SVG') {
    unidade = 'SVG';
    const escala = opcoes.escalaSvgMmPorUnidade && opcoes.escalaSvgMmPorUnidade > 0 ? opcoes.escalaSvgMmPorUnidade : 1000;
    // Y do SVG cresce para baixo: inverte pela altura da caixa.
    pontos = pontosEN.map((p) => ({ x: p.e * escala, y: (alturaSvg - p.n) * escala, cotaM: p.z, nome: p.nome, codigo: p.codigo, descricao: p.descricao, quebra: p.quebra, contorno: p.contorno, soContorno: p.soContorno, zConhecida: p.zConhecida }));
    if (alturaSvg === 0) avisos.push('SVG sem viewBox/height: o Y foi invertido em torno de zero.');
  } else if (ordem === 'GEO') {
    unidade = 'GEO';
    if (!ctx.georreferencia) {
      throw new Error('Pontos em latitude/longitude precisam da georreferência do lote ("Onde fica") para cair no desenho.');
    }
    const geo = ctx.georreferencia;
    ancoragem = 'GEORREFERENCIA';
    pontos = pontosEN.map((p) => ({ ...geoParaLocal({ lat: p.n, lon: p.e }, geo), cotaM: p.z, nome: p.nome, codigo: p.codigo, descricao: p.descricao, quebra: p.quebra, contorno: p.contorno, soContorno: p.soContorno, zConhecida: p.zConhecida }));
  } else {
    const utm = unidadePedida === 'UTM' || (unidadePedida === 'AUTO' && pareceUtm(brutos).sim);
    if (utm) {
      unidade = 'UTM';
      if (!ctx.georreferencia && !(opcoes.zonaUtm && opcoes.hemisferio)) {
        throw new Error('Coordenadas UTM precisam da georreferência do lote ("Onde fica") ou da zona e do hemisfério.');
      }
      const zona = opcoes.zonaUtm ?? zonaUtmDe(ctx.georreferencia!.longitude);
      const hemi = opcoes.hemisferio ?? (ctx.georreferencia!.latitude < 0 ? 'S' : 'N');
      zonaUtm = zona;
      if (!ctx.georreferencia) {
        throw new Error('Sem a georreferência do lote não há como levar UTM para o desenho.');
      }
      const geo = ctx.georreferencia;
      ancoragem = 'GEORREFERENCIA';
      pontos = pontosEN.map((p) => ({ ...geoParaLocal(utmParaLatLon(p.e, p.n, zona, hemi), geo), cotaM: p.z, nome: p.nome, codigo: p.codigo, descricao: p.descricao, quebra: p.quebra, contorno: p.contorno, soContorno: p.soContorno, zConhecida: p.zConhecida }));
    } else {
      /*
       * O cabeçalho do DXF DECLARA a unidade; o tamanho do levantamento confere. Escritório copia o modelo de arquivo
       * e nunca olha o `$INSUNITS` — o projeto real da empresa declara milímetro e está em metro (`dxfParaKernel`,
       * `sugerirEscala`). Só o IMPOSSÍVEL derruba a declaração: menos de 500 unidades de lado declaradas em mm ou cm.
       * O contrário não: um levantamento de quilômetros em metros existe (estrada, adutora).
       */
      let declarada = unidadeDoDxf;
      if (unidadePedida === 'AUTO' && formato === 'DXF' && (declarada === 'MM' || declarada === 'CM') && pequenoDemaisParaMilimetro(pontosEN)) {
        const lado = Math.round(extensaoDoLevantamento(pontosEN));
        avisos.push(
          `O cabeçalho do DXF ($INSUNITS) declara ${declarada === 'MM' ? 'milímetro' : 'centímetro'}, mas o levantamento mede ${lado} unidades de lado — ` +
          `seria um terreno de ${declarada === 'MM' ? `${Math.round(lado / 10)} cm` : `${(lado / 100).toLocaleString('pt-BR')} m`}. Lido em metro; se não for, escolha a unidade.`,
        );
        declarada = 'M';
      }
      const lida: 'M' | 'MM' | 'CM' = unidadePedida === 'AUTO' ? (declarada ?? (pareceMilimetro(pontosEN) ? 'MM' : 'M')) : unidadePedida === 'MM' ? 'MM' : 'M';
      unidade = lida;
      const fator = lida === 'M' ? 1000 : lida === 'CM' ? 10 : 1;
      pontos = pontosEN.map((p) => ({ x: p.e * fator, y: p.n * fator, cotaM: p.z, nome: p.nome, codigo: p.codigo, descricao: p.descricao, quebra: p.quebra, contorno: p.contorno, soContorno: p.soContorno, zConhecida: p.zConhecida }));
    }
  }

  // Ancoragem para o que não veio pela georreferência.
  let deslocamentoMm: { dx: number; dy: number } | undefined;
  if (ancoragem !== 'GEORREFERENCIA' && pontos.length > 0) {
    const pedida = opcoes.ancoragem ?? 'AUTO';
    // L3 (14/12/2026): a origem do projeto vale para coordenada LOCAL em m/mm — a do mesmo sistema do CAD/topógrafo.
    const origem = unidade === 'M' || unidade === 'MM' || unidade === 'CM' ? (ctx.origemDoProjeto ?? null) : null;
    let escolha: 'DIRETO' | 'CENTRO_DO_LOTE' | 'PONTO_DE_ORIGEM' | 'CANTO_NA_ORIGEM' = 'DIRETO';
    if (pedida === 'PONTO_DE_ORIGEM' && origem) escolha = 'PONTO_DE_ORIGEM';
    else if (pedida === 'CENTRO_DO_LOTE') escolha = 'CENTRO_DO_LOTE';
    else if (pedida === 'CANTO_NA_ORIGEM') escolha = 'CANTO_NA_ORIGEM';
    else if (pedida === 'DIRETO' || pedida === 'GEORREFERENCIA' || pedida === 'PONTO_DE_ORIGEM') escolha = 'DIRETO';
    // Automático com origem gravada: ela manda — é o que faz este arquivo cair sobre o anterior.
    else if (origem) escolha = 'PONTO_DE_ORIGEM';
    else if (ctx.anel && ctx.anel.length >= 3) {
      const dentro = pontos.filter((p) => pointInPolygon(ctx.anel!, p)).length;
      if (dentro < Math.max(1, Math.ceil(pontos.length * 0.3))) {
        escolha = 'CENTRO_DO_LOTE';
        avisos.push('Os pontos não caem sobre o lote como estão: o centro do conjunto foi levado ao centro do lote. Se as coordenadas já são as do desenho, escolha "Direto".');
      }
    } else if (pontos.some((p) => Math.abs(p.x) > LIMITE_DO_DIRETO_MM || Math.abs(p.y) > LIMITE_DO_DIRETO_MM)) {
      // O PRIMEIRO arquivo (sem lote nem origem), longe do zero: a origem típica do topógrafo, (1.000; 1.000) m, fica a
      // 1 km — além do que o desenho aceita (±1.000.000 mm), e o lote seria recusado. Como "Encostar na origem" do DXF.
      escolha = 'CANTO_NA_ORIGEM';
      avisos.push('As coordenadas passam de 900 m do zero, além do que o desenho aceita: o canto do lote foi levado ao zero do desenho. Se este arquivo define a origem do projeto, os próximos do mesmo sistema caem no mesmo lugar.');
    }
    let dx = 0;
    let dy = 0;
    if (escolha === 'CANTO_NA_ORIGEM') {
      // O canto do LOTE (vértices do contorno) quando o arquivo o traz; senão, o dos pontos.
      const doLote = pontos.filter((p) => p.contorno !== undefined);
      const base = doLote.length >= 3 ? doLote : pontos;
      dx = -Math.min(...base.map((p) => p.x));
      dy = -Math.min(...base.map((p) => p.y));
    } else if (escolha === 'PONTO_DE_ORIGEM' && origem) {
      dx = -origem.xM * 1000;
      dy = -origem.yM * 1000;
    } else if (escolha === 'CENTRO_DO_LOTE' && ctx.anel && ctx.anel.length >= 3) {
      const cp = centro(pontos);
      const cl = centro(ctx.anel);
      dx = cl.x - cp.x;
      dy = cl.y - cp.y;
    }
    if (dx !== 0 || dy !== 0) pontos = pontos.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
    if (escolha === 'PONTO_DE_ORIGEM' && ctx.anel && ctx.anel.length >= 3) {
      const dentro = pontos.filter((p) => pointInPolygon(ctx.anel!, p)).length;
      if (dentro < Math.max(1, Math.ceil(pontos.length * 0.3))) {
        avisos.push('Pelo ponto de origem do projeto, os pontos não caem sobre o lote: o arquivo pode estar em outro sistema de coordenadas. Confira, ou escolha "Centro dos pontos no centro do lote".');
      }
    }
    if (unidade === 'M' || unidade === 'MM' || unidade === 'CM') deslocamentoMm = { dx: Math.round(dx), dy: Math.round(dy) };
    ancoragem = escolha;
  }

  pontos = pontos.map((p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));

  /**
   * P2.65 — O CONTORNO SAI DAQUI, depois de passar pela mesma conversão de
   * unidade, UTM/georreferência e ancoragem que os pontos. Foi por isso que
   * ele viajou junto: um anel convertido por outro caminho cairia noutro
   * lugar do desenho.
   *
   * Os vértices que são SÓ contorno saem de `pontos` — a polilinha do lote não
   * tem cota, e cota zero no meio do levantamento afundaria a superfície.
   */
  const doContorno = pontos
    .filter((p) => p.contorno !== undefined)
    .sort((u, v) => u.contorno! - v.contorno!)
    .map((p): VerticeDoContorno => ({
      x: p.x,
      y: p.y,
      // L2: ponto cotado de verdade (código de divisa) ou contorno com Z; o `z` de enchimento não vira cota.
      ...((!p.soContorno || p.zConhecida) && Number.isFinite(p.cotaM) ? { cotaM: p.cotaM } : {}),
      ...(p.nome ? { nome: p.nome } : {}),
      ...(p.codigo ? { codigo: p.codigo } : {}),
    }));
  pontos = pontos.filter((p) => !p.soContorno);
  // L2: o polígono do arquivo costuma não ter nome nem cota, mas o marco medido no MESMO lugar tem (o LandXML põe M1…
  // em `<CgPoints>`, o DXF põe o ponto cotado no canto da polilinha). Até 5 cm, o vértice herda o que falta.
  for (const v of doContorno) {
    if (v.nome && v.cotaM !== undefined) continue;
    let perto: PontoImportado | null = null;
    let dPerto = 50;
    for (const p of pontos) {
      const d = Math.hypot(p.x - v.x, p.y - v.y);
      if (d <= dPerto) {
        perto = p;
        dPerto = d;
      }
    }
    if (!perto) continue;
    if (v.cotaM === undefined && Number.isFinite(perto.cotaM)) v.cotaM = perto.cotaM;
    if (!v.nome && perto.nome) v.nome = perto.nome;
    if (!v.codigo && perto.codigo) v.codigo = perto.codigo;
  }

  let contorno: ContornoImportado | null = null;
  if (origemDoContorno && doContorno.length >= 3) {
    contorno = { origem: origemDoContorno, pontos: doContorno, ...medirAnel(doContorno), camada: camadaDoContorno };
  } else if (pontos.length >= 3) {
    // ⚠️ PROPOSTA, e a tela oferece desmarcada: o levantamento quase sempre
    // passa da divisa, então a envoltória costuma dar área MAIOR que a real.
    const casco = envoltoriaConvexa(pontos.map((p) => ({ x: p.x, y: p.y })));
    if (casco.length >= 3) contorno = { origem: 'ENVOLTORIA', pontos: casco, ...medirAnel(casco) };
  }
  if (contorno) {
    const quanto = `${contorno.pontos.length} lados · ${contorno.areaM2.toFixed(2).replace('.', ',')} m²`;
    if (contorno.origem === 'POLIGONO_DO_ARQUIVO') {
      avisos.push(`Contorno do lote no arquivo (${quanto}${contorno.camada ? `, camada ${contorno.camada}` : ''}): dá para lançar as divisas junto.`);
    } else if (contorno.origem === 'CODIGO_DOS_PONTOS') {
      avisos.push(`Contorno pelos pontos com código de divisa (${quanto}): dá para lançar as divisas junto.`);
    }
  }

  const dentroDoLote = ctx.anel && ctx.anel.length >= 3 ? pontos.filter((p) => pointInPolygon(ctx.anel!, p)).length : pontos.length;
  if (pontos.length > 0 && dentroDoLote === 0) avisos.push('Nenhum ponto cai dentro do lote: confira ordem N/E, unidade e ancoragem.');
  if (pontos.length > 0 && pontos.length < 3) avisos.push('Menos de três pontos: a triangulação precisa de pelo menos três, não alinhados.');
  if (pontos.length === 0 && ignoradas === 0) avisos.push('Nenhum ponto reconhecido no arquivo.');

  // Fase 15: as linhas de quebra saem dos pontos já ancorados (a ordem é a do
  // arquivo); a TIN importada indexa `pontos` na mesma ordem de `brutos`.
  const linhasDeQuebra = linhasDeQuebraDe(pontos);
  const tinImportada: TinImportada | null = faces.length >= 3 ? { faces } : null;
  if (tinImportada) avisos.push(`TIN importada com ${faces.length / 3} faces: será usada como está, sem retriangular.`);

  return {
    formato,
    pontos,
    linhasDeQuebra,
    tinImportada,
    detectado: {
      separador,
      cabecalho,
      ordem,
      unidade,
      ancoragem,
      zonaUtm,
      ...(deslocamentoMm ? { deslocamentoMm } : {}),
      linhasLidas: brutos.length,
      linhasIgnoradas: ignoradas,
      curvasLidas,
      curvasSemCota,
      linhasDeQuebra: linhasDeQuebra.length > 0 ? linhasDeQuebra.length : undefined,
      faces: tinImportada ? faces.length / 3 : undefined,
    },
    dentroDoLote,
    contorno,
    avisos,
  };
}
