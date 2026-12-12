/**
 * MODELOS 3D PROCEDURAIS (12/12/2026 — `docs/planos/2026-12-12-tipos-novos-de-componente.md`).
 *
 * O tipo de componente que não tem `.glb` em `public/modelos-3d/` (`MODELOS_3D`) pode ter um modelo MONTADO EM CÓDIGO:
 * uma entrada nesta tabela, com as FATIAS (o "material" do glTF: cor, parte que pinta, vidro) e as PRIMITIVAS (caixa,
 * cilindro, bacia, tronco) em mm da peça. O 3D (`blueprint3dProcedural`) monta a cena com o mesmo contrato do `.glb` —
 * pedaço = mesh, fatia = material com nome —, então a pintura por parte e o vidro valem sem caminho próprio.
 *
 * Referencial LOCAL, o mesmo do símbolo em planta (`blueprintSimbolosMobiliario`): x ao longo da largura (0..L), y da
 * FRENTE (0) ao FUNDO (P), z do piso (0) ao topo (H). As medidas vêm da PEÇA (o usuário pode esticar): as primitivas são
 * função de (L, P, H) e ficam todas DENTRO da caixa — e juntas a ocupam inteira (teste), então o encaixe é exato.
 *
 * Tipo novo com 3D procedural = uma entrada em `MODELOS_PROCEDURAIS`. Puro: sem three, sem DOM.
 */
import { PARTES_DO_COMPONENTE, type ParteDoComponente, type TipoDeComponente } from './blueprintKernel';

export interface FatiaProcedural {
  /** `#rrggbb` — a cor sem material. */
  cor: string;
  /** A parte que o material pinta. Ausente = não pinta (metal, refratário). */
  parte?: ParteDoComponente;
  /** Vidro: transparente, com esta opacidade (0–1). A pintura tinge e nunca o deixa mais opaco (`pinturaDoGltf`). */
  vidro?: { opacidade: number };
  rugosidade?: number;
  metalico?: number;
}

interface Base {
  /** O nome do pedaço (o mesh). Sem sufixo `_n` (o `nomeDoPedaco` do glTF o tiraria). */
  pedaco: string;
  /** A chave em `fatias`. */
  fatia: string;
}
export type PrimitivaProcedural =
  | (Base & { forma: 'caixa'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number })
  /** Cilindro de base ELÍPTICA (rx no x, ry no y), de z0 a z1; `escalaTopo` < 1 afina para cima. */
  | (Base & { forma: 'cilindro'; cx: number; cy: number; z0: number; z1: number; rx: number; ry: number; escalaTopo?: number })
  /**
   * Bacia OCA de boca elíptica (a louça): a parede externa do pé (`pe` × raio, em z0) à boca (raio cheio, em z1), a borda
   * de `espessura` mm e o fundo interno a `espessura` mm acima de z0.
   */
  | (Base & { forma: 'bacia'; cx: number; cy: number; z0: number; z1: number; rx: number; ry: number; espessura: number; pe: number })
  /** Tronco de pirâmide retangular: a base em z0, o topo em z1 (a coifa). */
  | (Base & { forma: 'tronco'; base: Retangulo; topo: Retangulo; z0: number; z1: number });
export interface Retangulo {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface ModeloProcedural {
  fatias: Record<string, FatiaProcedural>;
  primitivas: (L: number, P: number, H: number) => PrimitivaProcedural[];
}

export interface CaixaMm {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

/** A caixa envolvente da primitiva, mm locais. */
export function caixaDaPrimitiva(p: PrimitivaProcedural): CaixaMm {
  switch (p.forma) {
    case 'caixa':
      return { x0: p.x0, y0: p.y0, z0: p.z0, x1: p.x1, y1: p.y1, z1: p.z1 };
    case 'cilindro': {
      const e = Math.max(1, p.escalaTopo ?? 1);
      return { x0: p.cx - p.rx * e, y0: p.cy - p.ry * e, z0: p.z0, x1: p.cx + p.rx * e, y1: p.cy + p.ry * e, z1: p.z1 };
    }
    case 'bacia':
      return { x0: p.cx - p.rx, y0: p.cy - p.ry, z0: p.z0, x1: p.cx + p.rx, y1: p.cy + p.ry, z1: p.z1 };
    case 'tronco':
      return {
        x0: Math.min(p.base.x0, p.topo.x0),
        y0: Math.min(p.base.y0, p.topo.y0),
        z0: p.z0,
        x1: Math.max(p.base.x1, p.topo.x1),
        y1: Math.max(p.base.y1, p.topo.y1),
        z1: p.z1,
      };
  }
}

const LOUCA: FatiaProcedural = { cor: '#f8fafc', parte: 'CORPO', rugosidade: 0.25 };
const METAL: FatiaProcedural = { cor: '#cbd5e1', rugosidade: 0.25, metalico: 0.7 };

/**
 * Banheira de embutir: o fundo e as quatro abas formam a bacia retangular; a aba do lado da bica (x = 0) é mais larga
 * (a mesma da planta). A bica e o ralo são metal.
 */
const BANHEIRA: ModeloProcedural = {
  fatias: { louca: LOUCA, metal: METAL },
  primitivas: (L, P, H) => {
    const aba = Math.min(90, P * 0.12);
    const abaDaBica = Math.min(160, L * 0.1);
    const zF = Math.min(120, H * 0.25);
    return [
      { pedaco: 'fundo', fatia: 'louca', forma: 'caixa', x0: 0, y0: 0, z0: 0, x1: L, y1: P, z1: zF },
      { pedaco: 'abaDaFrente', fatia: 'louca', forma: 'caixa', x0: 0, y0: 0, z0: zF, x1: L, y1: aba, z1: H },
      { pedaco: 'abaDoFundo', fatia: 'louca', forma: 'caixa', x0: 0, y0: P - aba, z0: zF, x1: L, y1: P, z1: H },
      { pedaco: 'abaDaBica', fatia: 'louca', forma: 'caixa', x0: 0, y0: aba, z0: zF, x1: abaDaBica, y1: P - aba, z1: H },
      { pedaco: 'abaDosPes', fatia: 'louca', forma: 'caixa', x0: L - aba, y0: aba, z0: zF, x1: L, y1: P - aba, z1: H },
      { pedaco: 'bica', fatia: 'metal', forma: 'caixa', x0: abaDaBica, y0: P / 2 - 20, z0: H - Math.min(90, H * 0.2), x1: abaDaBica + Math.min(80, L * 0.05), y1: P / 2 + 20, z1: H - Math.min(60, H * 0.12) },
      { pedaco: 'ralo', fatia: 'metal', forma: 'cilindro', cx: abaDaBica + 90, cy: P / 2, z0: zF, z1: zF + 4, rx: 25, ry: 25 },
    ];
  },
};

/** Bidê de piso: o pé, a bacia oca que nasce dele, a peça de trás (fixação) e o misturador em cima dela. */
const BIDE: ModeloProcedural = {
  fatias: { louca: LOUCA, metal: METAL },
  primitivas: (L, P, H) => {
    const tras = Math.min(140, P * 0.25);
    const ry = (P - tras) / 2;
    const zBacia = H * 0.45;
    const misturador = Math.min(40, H * 0.1);
    return [
      { pedaco: 'pe', fatia: 'louca', forma: 'cilindro', cx: L / 2, cy: ry, z0: 0, z1: zBacia, rx: L * 0.3, ry: ry * 0.6 },
      { pedaco: 'bacia', fatia: 'louca', forma: 'bacia', cx: L / 2, cy: ry, z0: zBacia, z1: H, rx: L / 2, ry, espessura: 25, pe: 0.6 },
      { pedaco: 'tras', fatia: 'louca', forma: 'caixa', x0: L * 0.15, y0: P - tras - 10, z0: 0, x1: L * 0.85, y1: P, z1: H - misturador },
      { pedaco: 'misturador', fatia: 'metal', forma: 'cilindro', cx: L / 2, cy: P - tras / 2, z0: H - misturador, z1: H, rx: 18, ry: 18 },
    ];
  },
};

/** Cuba de apoio: a bacia oca sobre o tampo (a peça nasce a 0,90 m) e o ralo no fundo. */
const CUBA_APOIO: ModeloProcedural = {
  fatias: { louca: LOUCA, metal: METAL },
  primitivas: (L, P, H) => {
    const esp = Math.min(12, H * 0.1);
    return [
      { pedaco: 'cuba', fatia: 'louca', forma: 'bacia', cx: L / 2, cy: P / 2, z0: 0, z1: H, rx: L / 2, ry: P / 2, espessura: esp, pe: 0.55 },
      { pedaco: 'ralo', fatia: 'metal', forma: 'cilindro', cx: L / 2, cy: P / 2, z0: esp, z1: esp + 3, rx: 18, ry: 18 },
    ];
  },
};

/**
 * Churrasqueira pré-moldada: a base (com a FRENTE revestida, y = 0), a boca (laterais e fundo em refratário, o leito de
 * carvão e a grelha), a coifa (tronco) e o arranque da chaminé no fundo. Corpo = estrutura; frente = o revestimento da
 * base; refratário e grelha não pintam.
 */
const CHURRASQUEIRA: ModeloProcedural = {
  fatias: {
    corpo: { cor: '#d6d3d1', parte: 'CORPO', rugosidade: 0.9 },
    frente: { cor: '#a8a29e', parte: 'FRENTE', rugosidade: 0.8 },
    refratario: { cor: '#9a3412', rugosidade: 0.95 },
    metal: { cor: '#475569', rugosidade: 0.4, metalico: 0.6 },
  },
  primitivas: (L, P, H) => {
    const zBase = Math.min(900, H * 0.45);
    const zBoca = zBase + (H - zBase) * 0.5;
    const zCoifa = zBase + (H - zBase) * 0.82;
    const e = Math.min(100, L * 0.11, P * 0.16);
    const fr = Math.min(20, P * 0.04);
    const cw = Math.min(300, L * 0.35);
    const ch = Math.min(220, P * 0.37);
    const zGrelha = zBase + Math.min(250, (zBoca - zBase) * 0.45);
    const ps: PrimitivaProcedural[] = [
      { pedaco: 'base', fatia: 'corpo', forma: 'caixa', x0: 0, y0: fr, z0: 0, x1: L, y1: P, z1: zBase },
      { pedaco: 'frente', fatia: 'frente', forma: 'caixa', x0: 0, y0: 0, z0: 0, x1: L, y1: fr, z1: zBase },
      { pedaco: 'lateralEsquerda', fatia: 'corpo', forma: 'caixa', x0: 0, y0: 0, z0: zBase, x1: e, y1: P, z1: zBoca },
      { pedaco: 'lateralDireita', fatia: 'corpo', forma: 'caixa', x0: L - e, y0: 0, z0: zBase, x1: L, y1: P, z1: zBoca },
      { pedaco: 'fundoDaBoca', fatia: 'refratario', forma: 'caixa', x0: e, y0: P - e, z0: zBase, x1: L - e, y1: P, z1: zBoca },
      { pedaco: 'leito', fatia: 'refratario', forma: 'caixa', x0: e, y0: 0, z0: zBase, x1: L - e, y1: P - e, z1: zBase + 20 },
      { pedaco: 'coifa', fatia: 'corpo', forma: 'tronco', base: { x0: 0, y0: 0, x1: L, y1: P }, topo: { x0: L / 2 - cw / 2, y0: P - ch, x1: L / 2 + cw / 2, y1: P }, z0: zBoca, z1: zCoifa },
      { pedaco: 'chamine', fatia: 'corpo', forma: 'caixa', x0: L / 2 - cw / 2, y0: P - ch, z0: zCoifa, x1: L / 2 + cw / 2, y1: P, z1: H },
    ];
    // A grelha: barras ao longo da profundidade, a cada 50 mm.
    for (let x = e + 40; x + 8 < L - e - 20; x += 50) {
      ps.push({ pedaco: 'grelha', fatia: 'metal', forma: 'caixa', x0: x, y0: 40, z0: zGrelha, x1: x + 8, y1: P - e - 20, z1: zGrelha + 12 });
    }
    return ps;
  },
};

/** O modelo procedural de cada tipo. Ausente = o `.glb` de `MODELOS_3D`, ou a caixa. */
export const MODELOS_PROCEDURAIS: Partial<Record<TipoDeComponente, ModeloProcedural>> = {
  BANHEIRA,
  BIDE,
  CUBA_APOIO,
  CHURRASQUEIRA,
};

export function primitivasDoTipo(tipoId: TipoDeComponente, L: number, P: number, H: number): PrimitivaProcedural[] {
  return MODELOS_PROCEDURAIS[tipoId]?.primitivas(L, P, H) ?? [];
}

/**
 * A parte que a fatia pinta num modelo procedural — a parte só vale se o tipo a tem. `null` = não pinta (metal,
 * refratário, fatia desconhecida).
 */
export function parteDaFatiaDoModelo(modelo: ModeloProcedural, tipoId: TipoDeComponente, fatia: string): ParteDoComponente | null {
  const parte = modelo.fatias[fatia]?.parte;
  return parte && (PARTES_DO_COMPONENTE[tipoId] ?? []).includes(parte) ? parte : null;
}

/** Idem, pelo tipo. `undefined` = o tipo não tem modelo procedural (vale a regra do `.glb`). */
export function parteDaFatiaProcedural(tipoId: TipoDeComponente, fatia: string): ParteDoComponente | null | undefined {
  const m = MODELOS_PROCEDURAIS[tipoId];
  return m ? parteDaFatiaDoModelo(m, tipoId, fatia) : undefined;
}
