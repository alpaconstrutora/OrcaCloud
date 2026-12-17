// utils/dwgParaDxf.ts
//
// O desenho lido do DWG (pelo leitor copiado em `vendor/cadcraft-dwg/`) vira DXF ASCII, e daí segue pelo MESMO
// caminho de sempre: `lerDxf` (Planta) e `lerDxfTopografia` (Topografia). Nada depois desta função muda.
//
// ─── POR QUE TEXTO DXF, E NÃO UM ADAPTADOR DIRETO ───────────────────────────
//
// Até 16/12/2026 o DWG ia para a edge function `dwg-converter` (libredwg) e voltava como DXF em texto. Os dois
// leitores de DXF têm anos de casos reais embutidos (o ponto fantasma da POLYLINE, a camada 0 do bloco, os atributos
// depois do INSERT, o MTEXT em pedaços). Gerar o mesmo texto que o libredwg gerava, só com o que eles leem, troca o
// conversor sem tocar em nenhuma dessas regras. A prova é o comparador do plano (docs/planos/
// 2026-12-16-cadcraft-copiar-e-bibliotecas.md, A1a): `lerDxf` do DXF do libredwg × `lerDxf` deste, nos DWG reais.
//
// ─── O QUE SAI ──────────────────────────────────────────────────────────────
//
// HEADER: `$ACADVER` e `$INSUNITS`. TABLES: as camadas. BLOCKS: todo bloco, com as entidades dele. ENTITIES: o espaço
// do modelo e o espaço do papel ativo (`*Paper_Space`), como o DXF de R2000 em diante faz.
// Entidades: LINE, POINT, CIRCLE, ARC, LWPOLYLINE, POLYLINE (+VERTEX/SEQEND: 2D, 3D, malha e polyface), TEXT, MTEXT,
// INSERT/MINSERT (+ATTRIB/SEQEND), ATTDEF, 3DFACE, e ELLIPSE/SPLINE só com tipo e camada (os leitores as recusam
// pelo nome, e a recusa aparece na tela). Cota, hachura, sólido, imagem e o resto não são lidos por nenhum dos dois
// leitores e ficam de fora.
//
// ⚠️ O modelo guarda ângulos em RADIANOS; o DXF, em GRAUS.

/** Ponto do modelo do leitor de DWG. */
interface P3 {
  x: number;
  y: number;
  z?: number;
}

/** A parte do modelo do leitor de DWG que este arquivo usa (o tipo completo está em vendor/cadcraft-dwg/model.js). */
export interface EntidadeDwg {
  type: string;
  layer?: string;
  invisible?: boolean;
  [campo: string]: unknown;
}

export interface BlocoDwg {
  name: string;
  base?: P3;
  flags?: number;
  entities: EntidadeDwg[];
}

export interface CamadaDwg {
  name: string;
  flags?: number;
  color?: { index?: number; rgb?: number };
  linetypeName?: string;
  off?: boolean;
  frozen?: boolean;
  locked?: boolean;
}

export interface ModeloDwg {
  version: string;
  header?: Record<string, unknown>;
  tables?: { layers?: CamadaDwg[] };
  blocks: BlocoDwg[];
  /** `error`: o arquivo não abriu (o leitor não lança; devolve o modelo vazio com o motivo). */
  report?: { notes?: string[]; error?: string; unknown?: Record<string, number> };
}

const GRAUS = 180 / Math.PI;

/** Número no DXF: a representação mais curta que volta ao mesmo double. */
function num(n: unknown): string {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return Object.is(v, -0) ? '0' : String(v);
}

/** Valor de texto: o DXF é uma lista de linhas, então quebra de linha dentro do valor desmontaria o arquivo. */
function txt(s: unknown): string {
  return String(s ?? '').replace(/\r?\n/g, ' ');
}

function ponto(p: unknown): P3 {
  const q = (p ?? {}) as Partial<P3>;
  return { x: Number(q.x) || 0, y: Number(q.y) || 0, z: Number(q.z) || 0 };
}

class Saida {
  private partes: string[] = [];
  par(codigo: number, valor: string | number): void {
    this.partes.push(String(codigo), typeof valor === 'number' ? num(valor) : valor);
  }
  xyz(base: number, p: unknown): void {
    const q = ponto(p);
    this.par(base, q.x);
    this.par(base + 10, q.y);
    this.par(base + 20, q.z ?? 0);
  }
  texto(): string {
    return this.partes.join('\n') + '\n';
  }
}

/** MTEXT longo: pedaços de 250 caracteres no código 3, e o último no 1 (referência DXF do MTEXT). */
function valorEmPedacos(o: Saida, valor: string): void {
  const PEDACO = 250;
  let resto = valor;
  while (resto.length > PEDACO) {
    o.par(3, resto.slice(0, PEDACO));
    resto = resto.slice(PEDACO);
  }
  o.par(1, resto);
}

function cabecalhoDaEntidade(o: Saida, tipo: string, e: EntidadeDwg, noPapel: boolean): void {
  o.par(0, tipo);
  if (noPapel) o.par(67, 1);
  o.par(8, txt(e.layer ?? '0'));
}

function escreverAtributo(o: Saida, tipo: 'ATTRIB' | 'ATTDEF', a: EntidadeDwg, camadaPadrao: string): void {
  o.par(0, tipo);
  o.par(8, txt(a.layer ?? camadaPadrao));
  o.xyz(10, a.insert);
  o.par(40, Number(a.height) || 0);
  o.par(1, txt(a.value));
  if (tipo === 'ATTDEF') o.par(3, txt(a.prompt));
  o.par(2, txt(a.tag));
  o.par(70, Number(a.flags) || 0);
}

/** Escreve uma entidade; devolve false quando o tipo não é escrito (nenhum dos leitores o usa). */
function escreverEntidade(o: Saida, e: EntidadeDwg, noPapel: boolean): boolean {
  switch (e.type) {
    case 'LINE':
      cabecalhoDaEntidade(o, 'LINE', e, noPapel);
      o.xyz(10, e.start);
      o.xyz(11, e.end);
      return true;
    case 'POINT':
      cabecalhoDaEntidade(o, 'POINT', e, noPapel);
      o.xyz(10, e.position);
      return true;
    case 'CIRCLE':
      cabecalhoDaEntidade(o, 'CIRCLE', e, noPapel);
      o.xyz(10, e.center);
      o.par(40, Number(e.radius) || 0);
      return true;
    case 'ARC':
      cabecalhoDaEntidade(o, 'ARC', e, noPapel);
      o.xyz(10, e.center);
      o.par(40, Number(e.radius) || 0);
      o.par(50, (Number(e.startAngle) || 0) * GRAUS);
      o.par(51, (Number(e.endAngle) || 0) * GRAUS);
      return true;
    case 'ELLIPSE':
    case 'SPLINE':
      // Os leitores recusam pelo NOME (a tela mostra "N ELLIPSE na camada X"): basta o tipo e a camada.
      cabecalhoDaEntidade(o, e.type, e, noPapel);
      return true;
    case 'LWPOLYLINE': {
      const vs = (e.vertices as { x: number; y: number; bulge?: number }[] | undefined) ?? [];
      cabecalhoDaEntidade(o, 'LWPOLYLINE', e, noPapel);
      o.par(90, vs.length);
      o.par(70, (e.closed ? 1 : 0) | (e.plinegen ? 128 : 0));
      if (Number(e.elevation)) o.par(38, Number(e.elevation));
      for (const v of vs) {
        o.par(10, Number(v.x) || 0);
        o.par(20, Number(v.y) || 0);
        if (v.bulge) o.par(42, v.bulge);
      }
      return true;
    }
    case 'POLYLINE_2D':
    case 'POLYLINE_3D':
    case 'POLYLINE_MESH':
    case 'POLYLINE_PFACE': {
      const camada = txt(e.layer ?? '0');
      const vs = (e.vertices as (P3 & { flags?: number; bulge?: number })[] | undefined) ?? [];
      cabecalhoDaEntidade(o, 'POLYLINE', e, noPapel);
      o.par(66, 1);
      // Os flags do DXF 70: o modelo já os guarda como o arquivo (8 = 3D, 16 = malha, 64 = polyface, 1 = fechada).
      let flags = Number(e.flags) || 0;
      if (e.closed) flags |= 1;
      if (e.type === 'POLYLINE_3D') flags |= 8;
      if (e.type === 'POLYLINE_MESH') flags |= 16;
      if (e.type === 'POLYLINE_PFACE') flags |= 64;
      o.par(70, flags);
      if (e.type === 'POLYLINE_MESH') {
        o.par(71, Number(e.m) || 0);
        o.par(72, Number(e.n) || 0);
      }
      if (e.type === 'POLYLINE_PFACE') {
        o.par(71, Number(e.numVertices) || vs.length);
        o.par(72, Number(e.numFaces) || 0);
      }
      // O ponto "fantasma" do cabeçalho: (0, 0, elevação). A elevação da 2D é lida daqui (30).
      o.par(10, 0);
      o.par(20, 0);
      o.par(30, e.type === 'POLYLINE_2D' ? Number(e.elevation) || 0 : 0);
      for (const v of vs) {
        o.par(0, 'VERTEX');
        o.par(8, camada);
        o.xyz(10, v);
        if (v.bulge) o.par(42, v.bulge);
        o.par(70, Number(v.flags) || (e.type === 'POLYLINE_3D' ? 32 : e.type === 'POLYLINE_PFACE' ? 192 : 0));
      }
      if (e.type === 'POLYLINE_PFACE') {
        for (const f of (e.faces as number[][] | undefined) ?? []) {
          o.par(0, 'VERTEX');
          o.par(8, camada);
          o.xyz(10, { x: 0, y: 0, z: 0 });
          o.par(70, 128);
          f.forEach((indice, k) => o.par(71 + k, indice));
        }
      }
      o.par(0, 'SEQEND');
      o.par(8, camada);
      return true;
    }
    case 'TEXT':
      cabecalhoDaEntidade(o, 'TEXT', e, noPapel);
      o.xyz(10, e.insert);
      o.par(40, Number(e.height) || 0);
      o.par(1, txt(e.value));
      if (Number(e.rotation)) o.par(50, Number(e.rotation) * GRAUS);
      return true;
    case 'MTEXT':
      cabecalhoDaEntidade(o, 'MTEXT', e, noPapel);
      o.xyz(10, e.insert);
      o.par(40, Number(e.height) || 0);
      o.par(41, Number(e.width) || 0);
      o.par(71, Number(e.attach) || 1);
      valorEmPedacos(o, txt(e.value));
      return true;
    case 'INSERT':
    case 'MINSERT': {
      const atributos = (e.attribs as EntidadeDwg[] | undefined) ?? [];
      const escala = ponto(e.scale ?? { x: 1, y: 1, z: 1 });
      cabecalhoDaEntidade(o, 'INSERT', e, noPapel);
      if (atributos.length) o.par(66, 1);
      o.par(2, txt(e.block));
      o.xyz(10, e.insert);
      o.par(41, escala.x || 1);
      o.par(42, escala.y || 1);
      o.par(43, escala.z || 1);
      if (Number(e.rotation)) o.par(50, Number(e.rotation) * GRAUS);
      if (e.type === 'MINSERT') {
        o.par(70, Number(e.cols) || 1);
        o.par(71, Number(e.rows) || 1);
        o.par(44, Number(e.colSpacing) || 0);
        o.par(45, Number(e.rowSpacing) || 0);
      }
      if (atributos.length) {
        const camada = txt(e.layer ?? '0');
        for (const a of atributos) escreverAtributo(o, 'ATTRIB', a, camada);
        o.par(0, 'SEQEND');
        o.par(8, camada);
      }
      return true;
    }
    case 'ATTDEF':
      escreverAtributo(o, 'ATTDEF', e, '0');
      return true;
    case '3DFACE': {
      const ps = ((e.points as P3[] | undefined) ?? []).map(ponto);
      while (ps.length < 4) ps.push(ps[ps.length - 1] ?? { x: 0, y: 0, z: 0 });
      cabecalhoDaEntidade(o, '3DFACE', e, noPapel);
      ps.slice(0, 4).forEach((p, k) => o.xyz(10 + k, p));
      if (Number(e.invisibleEdges)) o.par(70, Number(e.invisibleEdges));
      return true;
    }
    default:
      return false;
  }
}

const ESPACO_DO_MODELO = /^\*model_space$/i;
/** Só o PRIMEIRO espaço do papel (o ativo) vai para ENTITIES; os outros layouts ficam como bloco. */
const ESPACO_DO_PAPEL_ATIVO = /^\*paper_space$/i;

export interface DxfDoDwg {
  dxf: string;
  /** Entidades escritas, por tipo (do DWG: POLYLINE_2D, MINSERT…). */
  escritas: Record<string, number>;
  /** Entidades que nenhum dos leitores usa (cota, hachura, sólido…), por tipo: ficaram fora do DXF. */
  ignoradas: Record<string, number>;
}

export function dwgParaDxf(modelo: ModeloDwg): DxfDoDwg {
  const o = new Saida();
  const escritas: Record<string, number> = {};
  const ignoradas: Record<string, number> = {};
  const conta = (alvo: Record<string, number>, tipo: string) => {
    alvo[tipo] = (alvo[tipo] ?? 0) + 1;
  };
  const escrever = (e: EntidadeDwg, noPapel: boolean) => conta(escreverEntidade(o, e, noPapel) ? escritas : ignoradas, e.type);

  o.par(999, 'DXF gerado no navegador a partir do DWG (OrcaCloud)');
  o.par(0, 'SECTION');
  o.par(2, 'HEADER');
  o.par(9, '$ACADVER');
  o.par(1, txt(modelo.version));
  const insunits = Number(modelo.header?.INSUNITS);
  o.par(9, '$INSUNITS');
  o.par(70, Number.isFinite(insunits) ? insunits : 0);
  o.par(0, 'ENDSEC');

  const camadas = modelo.tables?.layers ?? [];
  o.par(0, 'SECTION');
  o.par(2, 'TABLES');
  o.par(0, 'TABLE');
  o.par(2, 'LAYER');
  o.par(70, camadas.length);
  for (const c of camadas) {
    o.par(0, 'LAYER');
    o.par(2, txt(c.name));
    o.par(70, (c.frozen ? 1 : 0) | (c.locked ? 4 : 0));
    const cor = Number(c.color?.index) || 7;
    o.par(62, c.off ? -Math.abs(cor) : cor);
    o.par(6, txt(c.linetypeName || 'Continuous'));
  }
  o.par(0, 'ENDTAB');
  o.par(0, 'ENDSEC');

  o.par(0, 'SECTION');
  o.par(2, 'BLOCKS');
  for (const b of modelo.blocks) {
    const espaco = ESPACO_DO_MODELO.test(b.name) || ESPACO_DO_PAPEL_ATIVO.test(b.name);
    o.par(0, 'BLOCK');
    o.par(8, '0');
    o.par(2, txt(b.name));
    o.par(70, Number(b.flags) || 0);
    o.xyz(10, b.base);
    o.par(3, txt(b.name));
    // As entidades dos dois espaços vão para ENTITIES; o bloco deles fica vazio, como no DXF do AutoCAD.
    if (!espaco) for (const e of b.entities) escreverEntidade(o, e, false);
    o.par(0, 'ENDBLK');
    o.par(8, '0');
  }
  o.par(0, 'ENDSEC');

  o.par(0, 'SECTION');
  o.par(2, 'ENTITIES');
  for (const b of modelo.blocks) if (ESPACO_DO_MODELO.test(b.name)) for (const e of b.entities) escrever(e, false);
  for (const b of modelo.blocks) if (ESPACO_DO_PAPEL_ATIVO.test(b.name)) for (const e of b.entities) escrever(e, true);
  o.par(0, 'ENDSEC');
  o.par(0, 'EOF');

  return { dxf: o.texto(), escritas, ignoradas };
}
