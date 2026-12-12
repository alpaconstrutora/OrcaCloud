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
  type ParteDaEscada,
  type ParteDoComponente,
  type TipoCirculacao,
  type TipoDeComponente,
} from './blueprintKernel';
import { hachuraDoMaterial, opacidadeDoMaterial, type Material } from './blueprintMateriais';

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
/** O corpo destes tipos é metal/vidro: a fatia que conta como corpo — `soNaFrente` vale só nos pedaços de porta. */
const FATIA_DE_CORPO_DO_TIPO: Partial<Record<TipoDeComponente, { fatia: string; soNaFrente?: true }>> = {
  GELADEIRA: { fatia: 'metalLight' },
  MAQUINA: { fatia: 'metalLight' },
  FOGAO: { fatia: 'metal' },
  BOX: { fatia: 'glass', soNaFrente: true },
};
const PEDACO_DE_FRENTE = /door|drawer/i;

export function parteDaFatia(tipoId: TipoDeComponente, pedaco: string, fatia: string): ParteDoComponente | null {
  const partes = PARTES_DO_COMPONENTE[tipoId] ?? [];
  const ehFrente = PEDACO_DE_FRENTE.test(pedaco);
  const extra = FATIA_DE_CORPO_DO_TIPO[tipoId];
  const deCorpo = FATIAS_DE_CORPO.has(fatia) || (extra !== undefined && extra.fatia === fatia && (!extra.soNaFrente || ehFrente));
  if (!deCorpo) return null;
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
