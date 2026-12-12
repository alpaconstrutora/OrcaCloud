/**
 * PARTES DOS MÓVEIS, LOUÇAS E ESCADAS (frente 3c, entrega 2, 11/12/2026 — `docs/planos/2026-12-11-componentes-material-por-parte.md`).
 *
 * A peça guarda só o CÓDIGO do material de cada parte (`materiais`); a aparência mora no material da biblioteca e é
 * lida aqui, na hora de desenhar — tela, PDF e 3D usam as MESMAS funções.
 *
 * `parteDaFatia` diz qual fatia (material) de qual pedaço (mesh) do `.glb` é qual parte. Regra-base: pedaço de porta ou
 * gaveta = `FRENTE`; `cover` do vaso = `ASSENTO`; as fatias "de corpo" (madeira, tecido, louça) = `CORPO`; metal e
 * vidro não pintam (torneira, puxador, ferragem). Eletrodoméstico e box declaram a sua fatia de corpo (o corpo deles É
 * metal/vidro). A resposta é sempre uma parte do tipo; tipo sem a parte cai em `null`.
 */
import {
  PARTES_DO_COMPONENTE,
  type HachuraDaCamada,
  type Point,
  type ParteDaEscada,
  type ParteDoComponente,
  type TipoCirculacao,
  type TipoDeComponente,
} from './blueprintKernel';
import { hachuraDoMaterial, opacidadeDoMaterial, type Material } from './blueprintMateriais';
import { linhasDoPadrao } from './blueprintPadroes';
import { parteDaFatiaProcedural } from './blueprintModelosProcedurais';

const ROTULO: Record<ParteDoComponente, string> = { CORPO: 'Corpo', FRENTE: 'Frente', ASSENTO: 'Assento', TAMPO: 'Tampo', CUBA: 'Cuba' };
const CORPO_E_CAIXA: ReadonlySet<TipoDeComponente> = new Set(['ARMARIO', 'ESTANTE', 'RACK', 'CRIADO', 'ESCRIVANINHA', 'BANCADA_SECA']);

export function rotuloDaParte(tipoId: TipoDeComponente, parte: ParteDoComponente): string {
  return parte === 'CORPO' && CORPO_E_CAIXA.has(tipoId) ? 'Caixa' : ROTULO[parte];
}

export const ROTULO_DA_PARTE_DA_ESCADA: Record<ParteDaEscada, string> = { DEGRAU: 'Degrau', ESPELHO: 'Espelho' };

/** Na rampa o "degrau" é o piso inclinado. */
export function rotuloDaParteDaEscada(tipo: TipoCirculacao, parte: ParteDaEscada): string {
  return tipo === 'RAMPA' && parte === 'DEGRAU' ? 'Piso' : ROTULO_DA_PARTE_DA_ESCADA[parte];
}

/** A parte que pinta a planta: o que se vê de cima. */
export function parteEmPlanta(tipoId: TipoDeComponente): ParteDoComponente {
  return tipoId === 'BANCADA' ? 'TAMPO' : 'CORPO';
}

const FATIAS_DE_CORPO: ReadonlySet<string> = new Set(['wood', 'woodDark', 'carpet', 'carpetWhite', '_defaultMat']);
/**
 * Onde o `.glb` mistura duas coisas nas fatias "de corpo", o tipo diz quais são o corpo (revisão final da 3c, entrega 2):
 * - cama: a estrutura de madeira — colchão (`carpetWhite`), edredom (`cover`) e travesseiros são roupa de cama;
 * - sofá e poltrona: o estofado (`carpet`) — os pés de madeira ficam.
 */
const MADEIRA: ReadonlySet<string> = new Set(['wood', 'woodDark']);
const ESTOFADO: ReadonlySet<string> = new Set(['carpet', 'carpetWhite']);
const FATIAS_DE_CORPO_DO_TIPO: Partial<Record<TipoDeComponente, ReadonlySet<string>>> = {
  CAMA_CASAL: MADEIRA,
  CAMA_SOLTEIRO: MADEIRA,
  SOFA: ESTOFADO,
  POLTRONA: ESTOFADO,
};
/**
 * As fatias de metal/vidro que o tipo declara como parte (o resto do metal/vidro não pinta):
 * - eletrodoméstico: o corpo deles É metal; máquina: o aro de metal da porta; box: o vidro das portas (segue
 *   transparente se o material não declara opacidade — `pinturaDoGltf`);
 * - bancada: no `kitchenSink.glb` o tampo (0,42 m) e a cuba (fundo a 0,32 m) são a MESMA fatia `metal` — ela é o
 *   TAMPO, e o 3D separa a cuba pela geometria (`fatiaComCuba`, `dividirTampoECuba`). `metalLight` é a torneira (topo a
 *   0,49 m) e `metalDark` o ralo: não pintam (conferência no app, 11/12/2026).
 * `pedaco`: 'frente' = só nos pedaços de porta; 'corpo' = só fora deles; ausente = nos dois.
 */
const FATIAS_DO_TIPO: Partial<Record<TipoDeComponente, readonly { fatia: string; parte?: ParteDoComponente; pedaco?: 'frente' | 'corpo' }[]>> = {
  GELADEIRA: [{ fatia: 'metalLight' }],
  // A porta da máquina (`washerDoor`) é o aro de `metal` — 498 triângulos; o `_defaultMat` dela são 4 (pequenos, 12/12).
  MAQUINA: [{ fatia: 'metalLight' }, { fatia: 'metal', pedaco: 'frente' }],
  FOGAO: [{ fatia: 'metal' }],
  BOX: [{ fatia: 'glass', pedaco: 'frente' }],
  BANCADA: [{ fatia: 'metal', parte: 'TAMPO', pedaco: 'corpo' }],
};
/** A fatia que guarda tampo E cuba juntos (a bancada): o 3D a divide pela geometria e pinta a cuba com a `CUBA`. */
export function fatiaComCuba(tipoId: TipoDeComponente, pedaco: string, fatia: string): boolean {
  return tipoId === 'BANCADA' && fatia === 'metal' && !PEDACO_DE_FRENTE.test(pedaco);
}
/** Porta ou gaveta: `door…`/`drawer…` no começo ou `…Door` no fim (washerDoor) — `bookcaseClosedDoors` é o CORPO. */
const PEDACO_DE_FRENTE = /^(door|drawer)|Door$/;

export function parteDaFatia(tipoId: TipoDeComponente, pedaco: string, fatia: string): ParteDoComponente | null {
  // Tipo com modelo PROCEDURAL (0.122.0): a fatia declara a parte que pinta — a tabela dele manda, não a regra do `.glb`.
  const procedural = parteDaFatiaProcedural(tipoId, fatia);
  if (procedural !== undefined) return procedural;
  const partes = PARTES_DO_COMPONENTE[tipoId] ?? [];
  const ehFrente = PEDACO_DE_FRENTE.test(pedaco);
  const doTipo = (FATIAS_DO_TIPO[tipoId] ?? []).find((x) => x.fatia === fatia && (!x.pedaco || (x.pedaco === 'frente') === ehFrente));
  if (doTipo?.parte) return partes.includes(doTipo.parte) ? doTipo.parte : null;
  if (!doTipo && !(FATIAS_DE_CORPO_DO_TIPO[tipoId] ?? FATIAS_DE_CORPO).has(fatia)) return null;
  const parte: ParteDoComponente = ehFrente ? 'FRENTE' : tipoId === 'VASO' && pedaco === 'cover' ? 'ASSENTO' : 'CORPO';
  if (partes.includes(parte)) return parte;
  return parte !== 'CORPO' && partes.includes('CORPO') ? 'CORPO' : null;
}

export interface AparenciaDoMaterial {
  /** `#rrggbb` ou null (o material não declara cor). */
  cor: string | null;
  /** 0–1; 1 quando o material não declara. */
  opacidade: number;
  hachura: HachuraDaCamada | null;
}

/** `null` sem código, sem biblioteca ou com código fora dela — o desenho de hoje. Material inativo continua valendo. */
export function aparenciaDoMaterial(codigo: string | undefined, porCodigo?: ReadonlyMap<string, Material>): AparenciaDoMaterial | null {
  const m = codigo && porCodigo ? porCodigo.get(codigo) : undefined;
  if (!m) return null;
  return { cor: m.cor ?? null, opacidade: opacidadeDoMaterial(m) ?? 1, hachura: hachuraDoMaterial(m) };
}

/**
 * Os materiais só das `partes` dadas, aparados, na ordem delas; `undefined` quando não sobra nenhum. Para o que vem do
 * editor e do cadastro (o kernel RECUSA parte fora do tipo — aqui ela é descartada, como num tipo de base trocado).
 */
export function materiaisDasPartes<P extends string>(m: Readonly<Partial<Record<string, string>>> | null | undefined, partes: readonly P[]): Partial<Record<P, string>> | undefined {
  if (!m) return undefined;
  const saida: Partial<Record<P, string>> = {};
  for (const p of partes) {
    const v = m[p]?.trim();
    if (v) saida[p] = v;
  }
  return Object.keys(saida).length > 0 ? saida : undefined;
}

/** A pintura da peça na planta: `fundo` null = o fundo de hoje (o material só declara hachura). */
export interface PinturaEmPlanta {
  /** Para a tela: a cor com a opacidade do material (`rgba` quando < 1). */
  fundo: string | null;
  /** Para o PDF (sem transparência): a mesma cor já misturada com o branco do papel, em `#rrggbb`. */
  fundoNoPapel: string | null;
  hachura: HachuraDaCamada | null;
}

const rgbDe = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const HEX = /^#[0-9a-f]{6}$/i;
const rgba = (hex: string, opacidade: number): string => {
  if (opacidade >= 1 || !HEX.test(hex)) return hex;
  const [r, g, b] = rgbDe(hex);
  return `rgba(${r}, ${g}, ${b}, ${opacidade})`;
};
const sobreOBranco = (hex: string, opacidade: number): string => {
  if (opacidade >= 1 || !HEX.test(hex)) return hex;
  return '#' + rgbDe(hex).map((c) => Math.round(c * opacidade + 255 * (1 - opacidade)).toString(16).padStart(2, '0')).join('');
};

/**
 * A planta da peça com material: a cor (com a opacidade do material) e a hachura da parte que se vê de cima — o CORPO
 * (na bancada, o TAMPO); na escada, o DEGRAU. `null` = desenha como hoje. Uma função para tela, PDF e prévias.
 */
export function pinturaEmPlanta(
  peca: { tipoId: TipoDeComponente; materiais?: Partial<Record<ParteDoComponente, string>> } | { escada: true; materiais?: Partial<Record<ParteDaEscada, string>> },
  porCodigo?: ReadonlyMap<string, Material>,
): PinturaEmPlanta | null {
  const codigo = 'escada' in peca ? peca.materiais?.DEGRAU : peca.materiais?.[parteEmPlanta(peca.tipoId)];
  const ap = aparenciaDoMaterial(codigo, porCodigo);
  if (!ap || (!ap.cor && !ap.hachura)) return null;
  return { fundo: ap.cor ? rgba(ap.cor, ap.opacidade) : null, fundoNoPapel: ap.cor ? sobreOBranco(ap.cor, ap.opacidade) : null, hachura: ap.hachura };
}

/** As linhas da hachura da pintura dentro do contorno da peça (mm do modelo) — tela e PDF desenham estas. */
export function hachuraEmPlanta(p: PinturaEmPlanta | null, contorno: readonly Point[], anguloRad = 0): ReturnType<typeof linhasDoPadrao> {
  return p?.hachura ? linhasDoPadrao(p.hachura, contorno, [], anguloRad) : [];
}
