/**
 * VARIAÇÕES DOS MODELOS DE MÓVEL, LOUÇA E ESCADA — editor de modelos, frente 3c (11/12/2026,
 * `docs/planos/2026-12-11-componentes-com-modelo.md`). GUARDA-CORPO, MURO E VAGA entraram no mesmo editor em 12/12/2026
 * (`docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`): o comum de cada um (guarda-corpo: tipo, vedação,
 * item e peças; muro: tipo e mureta; vaga: tipo) e as medidas de cada variação (altura e espessura; largura e
 * comprimento). A medida que nomeia e ordena as variações é a PRINCIPAL da família (`medidaPrincipal`).
 *
 * O mesmo desenho das variações da esquadria (3b, `blueprintVariacoesDeEsquadria`): o modelo "Vaso R" (o GRUPO) agrupa
 * as variações "Vaso R · 40", "Vaso R · 45"… O COMUM — tipo de base, item de orçamento, cota e, no Outro, o ponto que
 * pede — vale para todas; as medidas são de cada variação. Cada variação continua uma linha completa de
 * `blueprint_element_types` com `propriedades.grupo`: é o NOME dela que vai para a peça, e o kernel não muda.
 */
import { PARTES_DA_ESCADA, PARTES_DO_COMPONENTE, temEscolhaDeAguaQuente } from './blueprintKernel';
import type { TipoDoCatalogo } from './blueprintCatalogoDeTipos';
import { materiaisDasPartes } from './blueprintPartesDoComponente';
import type { PropriedadesDeComponente, PropriedadesDeEscada, PropriedadesDeGuardaCorpo, PropriedadesDeMuro, PropriedadesDeVaga, PropriedadesDoTipo } from './blueprintTipos';
import { nomeDaVariacao } from './blueprintVariacoesDeEsquadria';

export { nomeDaVariacao };

export type FamiliaComVariacoes = 'COMPONENTE' | 'ESCADA' | 'GUARDA_CORPO' | 'MURO' | 'VAGA';

export type ComumDoComponente = Pick<PropriedadesDeComponente, 'tipoId' | 'familiaDoComponente' | 'itemCode' | 'descricao' | 'ligaAoPonto' | 'ligaAoPontoEletrico' | 'aguaQuente'> & {
  /** 0 = o modelo não declara a cota (a peça fica com a dela). */
  cotaMm: number;
  /** Entrega 2: o material de cada parte (`{}` = nenhum). Parte fora do tipo de base é descartada ao gravar. */
  materiais?: Partial<Record<string, string>>;
};
export type ComumDaEscada = Pick<PropriedadesDeEscada, 'tipo' | 'alvoEspelhoMm'> & {
  /** Entrega 2: DEGRAU/ESPELHO (`{}` = nenhum). A rampa guarda o espelho e o ignora. */
  materiais?: Partial<Record<string, string>>;
};

/** Guarda-corpo (12/12/2026): tipo, vedação, item de orçamento e a lista de peças valem para todas as variações. */
export type ComumDoGuardaCorpo = Pick<PropriedadesDeGuardaCorpo, 'tipo' | 'material' | 'itemCode' | 'descricao' | 'pecas'>;
/** Muro (12/12/2026): o tipo e, só na mureta com grade, a altura da mureta. */
export type ComumDoMuro = Pick<PropriedadesDeMuro, 'tipo' | 'alturaDaMuretaMm'>;
/** Vaga (12/12/2026): só o tipo; as medidas são de cada variação. */
export type ComumDaVaga = Pick<PropriedadesDeVaga, 'tipo'>;
export type ComumDoCatalogo = ComumDoComponente | ComumDaEscada | ComumDoGuardaCorpo | ComumDoMuro | ComumDaVaga;

/**
 * Uma linha da tabela de variações; `id` null = nova (ainda não gravada). As medidas que a família usa: móvel (largura,
 * profundidade, altura), escada (largura), guarda-corpo e muro (altura, espessura), vaga (largura, comprimento).
 */
export interface VariacaoDoCatalogo {
  id: string | null;
  nome: string;
  larguraMm?: number;
  profundidadeMm?: number;
  alturaMm?: number;
  espessuraMm?: number;
  comprimentoMm?: number;
}

/** A medida que nomeia ("GC vidro · 110") e ordena as variações, e que cresce no "Adicionar variação". */
export type MedidaPrincipal = 'largura' | 'altura';
export function medidaPrincipal(familia: FamiliaComVariacoes): MedidaPrincipal {
  return familia === 'GUARDA_CORPO' || familia === 'MURO' ? 'altura' : 'largura';
}

const numeroDoTexto = (t: string | undefined) => (t == null || t.trim() === '' ? NaN : Number(t.replace(',', '.')));

/**
 * O nome automático de uma variação a partir das medidas digitadas (texto): a principal da família em cm; a vaga leva
 * largura × comprimento. null quando falta o nome do modelo ou a medida.
 */
export function nomeAutomaticoDaVariacao(familia: FamiliaComVariacoes, grupo: string, valores: Readonly<Record<string, string>>): string | null {
  const principal = numeroDoTexto(valores[medidaPrincipal(familia)]);
  if (!grupo.trim() || !Number.isFinite(principal)) return null;
  if (familia === 'VAGA') {
    const comprimento = numeroDoTexto(valores.comprimento);
    return nomeDaVariacao(grupo, principal, Number.isFinite(comprimento) ? comprimento : undefined);
  }
  return nomeDaVariacao(grupo, principal);
}

const COMPONENTE_MIN_MM = 100;
const COMPONENTE_MAX_MM = 10000;
const ESCADA_MIN_MM = 600;
const ESCADA_MAX_MM = 3000;
const ESPELHO_MIN_MM = 150;
const ESPELHO_MAX_MM = 200;

/**
 * Guarda-corpo, muro e vaga (12/12/2026) — faixas do editor, só para o Gravar (o kernel pede só inteiros positivos):
 * cobrem o corrimão de 0,80 m e o guarda-corpo alto; o muro de divisa e o de arrimo baixo; a vaga de moto e a de caminhão.
 */
const FAIXAS: Partial<Record<FamiliaComVariacoes, Partial<Record<'larguraMm' | 'alturaMm' | 'espessuraMm' | 'comprimentoMm', readonly [number, number]>>>> = {
  GUARDA_CORPO: { alturaMm: [100, 3000], espessuraMm: [10, 600] },
  MURO: { alturaMm: [300, 6000], espessuraMm: [50, 600] },
  VAGA: { larguraMm: [800, 6000], comprimentoMm: [1500, 10000] },
};
const ROTULO_DA_MEDIDA = { larguraMm: 'largura', alturaMm: 'altura', espessuraMm: 'espessura', comprimentoMm: 'comprimento' } as const;

const grupoDe = (t: TipoDoCatalogo): string | undefined => (t.propriedades as { grupo?: string }).grupo;
const principalDe = (t: TipoDoCatalogo, familia: FamiliaComVariacoes): number =>
  (t.propriedades as { larguraMm?: number; alturaMm?: number })[medidaPrincipal(familia) === 'altura' ? 'alturaMm' : 'larguraMm'] ?? 0;

/** As variações do grupo nesta família, pela medida principal. Modelo antigo sem `grupo` não entra (o editor o trata). */
export function variacoesDoGrupoDoCatalogo<T extends TipoDoCatalogo>(tipos: readonly T[], familia: FamiliaComVariacoes, grupo: string): T[] {
  return tipos
    .filter((t) => t.familia === familia && grupoDe(t) === grupo)
    .sort((a, b) => principalDe(a, familia) - principalDe(b, familia) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** O que gravar: uma linha por variação, com o comum, as medidas dela e o grupo. */
export function propriedadesDasVariacoes(
  familia: FamiliaComVariacoes,
  grupo: string,
  comum: ComumDoCatalogo,
  variacoes: readonly VariacaoDoCatalogo[],
): { id: string | null; nome: string; propriedades: PropriedadesDoTipo }[] {
  const g = grupo.trim();
  return variacoes.map((v) => {
    const linha = (propriedades: PropriedadesDoTipo) => ({ id: v.id, nome: v.nome.trim(), propriedades });
    if (familia === 'GUARDA_CORPO') {
      const c = comum as ComumDoGuardaCorpo;
      // Sem lista, a chave nem vai: aplicar o modelo não apaga a lista que a peça já tem (`camposDoGuardaCorpo`).
      const p: PropriedadesDeGuardaCorpo = {
        familia: 'GUARDA_CORPO',
        tipo: c.tipo,
        material: c.material,
        alturaMm: v.alturaMm ?? 0,
        espessuraMm: v.espessuraMm ?? 0,
        itemCode: (c.itemCode ?? '').trim(),
        descricao: (c.descricao ?? '').trim(),
        ...(c.pecas?.length ? { pecas: c.pecas } : {}),
        grupo: g,
      };
      return linha(p);
    }
    if (familia === 'MURO') {
      const c = comum as ComumDoMuro;
      const p: PropriedadesDeMuro = {
        familia: 'MURO',
        tipo: c.tipo,
        alturaMm: v.alturaMm ?? 0,
        espessuraMm: v.espessuraMm ?? 0,
        // A mureta só existe no misto: nos outros tipos o kernel a recusaria.
        ...(c.tipo === 'MURETA_COM_GRADE' && c.alturaDaMuretaMm !== undefined ? { alturaDaMuretaMm: c.alturaDaMuretaMm } : {}),
        grupo: g,
      };
      return linha(p);
    }
    if (familia === 'VAGA') {
      const p: PropriedadesDeVaga = { familia: 'VAGA', tipo: (comum as ComumDaVaga).tipo, larguraMm: v.larguraMm ?? 0, comprimentoMm: v.comprimentoMm ?? 0, grupo: g };
      return linha(p);
    }
    if (familia === 'ESCADA') {
      const c = comum as ComumDaEscada;
      const materiais = materiaisDasPartes(c.materiais, PARTES_DA_ESCADA);
      const p: PropriedadesDeEscada = { familia: 'ESCADA', tipo: c.tipo, alvoEspelhoMm: c.alvoEspelhoMm, larguraMm: v.larguraMm ?? 0, ...(materiais ? { materiais } : {}), grupo: g };
      return linha(p);
    }
    const c = comum as ComumDoComponente;
    const item = c.itemCode?.trim();
    const descricao = c.descricao?.trim();
    const materiais = materiaisDasPartes(c.materiais, PARTES_DO_COMPONENTE[c.tipoId] ?? []);
    const p: PropriedadesDeComponente = {
      familia: 'COMPONENTE',
      tipoId: c.tipoId,
      familiaDoComponente: c.familiaDoComponente,
      larguraMm: v.larguraMm ?? 0,
      profundidadeMm: v.profundidadeMm ?? 0,
      alturaMm: v.alturaMm ?? 0,
      ...(c.cotaMm > 0 ? { cotaMm: c.cotaMm } : {}),
      ...(item ? { itemCode: item } : {}),
      ...(descricao ? { descricao } : {}),
      ...(c.tipoId === 'OUTRO' && c.ligaAoPonto ? { ligaAoPonto: c.ligaAoPonto } : {}),
      ...(c.tipoId === 'OUTRO' && c.ligaAoPontoEletrico ? { ligaAoPontoEletrico: c.ligaAoPontoEletrico } : {}),
      ...(materiais ? { materiais } : {}),
      ...(temEscolhaDeAguaQuente(c.tipoId) && typeof c.aguaQuente === 'boolean' ? { aguaQuente: c.aguaQuente } : {}),
      grupo: g,
    };
    return { id: v.id, nome: v.nome.trim(), propriedades: p };
  });
}

/**
 * O primeiro motivo para o Gravar ficar desligado, ou null. `todos` são os modelos da organização (o próprio grupo
 * incluído: o nome de uma variação já gravada, pelo id, não conta como repetido). O nome só colide dentro da família —
 * a mesma regra de `validarNomeDeTipo`.
 */
export function validarGrupoDoCatalogo(
  familia: FamiliaComVariacoes,
  grupo: string,
  comum: ComumDoCatalogo,
  variacoes: readonly VariacaoDoCatalogo[],
  todos: readonly Pick<TipoDoCatalogo, 'id' | 'familia' | 'nome'>[],
  /** Ids que esta mesma gravação exclui — a gravação exclui antes de criar, então o nome deles fica livre. */
  excluidos: readonly string[] = [],
): string | null {
  if (!grupo.trim()) return 'Dê um nome ao modelo';
  if (variacoes.length === 0) return 'O modelo precisa de pelo menos uma variação';
  const ids = new Set([...variacoes.map((v) => v.id).filter(Boolean), ...excluidos]);
  const vistos = new Set<string>();
  const faixas = FAIXAS[familia];
  const [min, max] = familia === 'ESCADA' ? [ESCADA_MIN_MM, ESCADA_MAX_MM] : [COMPONENTE_MIN_MM, COMPONENTE_MAX_MM];
  const fora = (mm: number | undefined) => mm === undefined || !Number.isFinite(mm) || mm < min || mm > max;
  const faixa = `entre ${min / 10} e ${max / 10} cm`;
  for (const v of variacoes) {
    const nome = v.nome.trim();
    if (!nome) return 'Dê um nome a cada variação';
    const chave = nome.toLowerCase();
    if (vistos.has(chave)) return `Duas variações com o nome '${nome}'`;
    vistos.add(chave);
    if (todos.some((t) => t.familia === familia && t.nome.trim().toLowerCase() === chave && !ids.has(t.id))) return `Já existe um modelo '${nome}' nesta família`;
    if (faixas) {
      for (const [k, [a, b]] of Object.entries(faixas) as [keyof typeof ROTULO_DA_MEDIDA, readonly [number, number]][]) {
        const mm = v[k];
        if (mm === undefined || !Number.isFinite(mm) || mm < a || mm > b) return `'${nome}': ${ROTULO_DA_MEDIDA[k]} entre ${a / 10} e ${b / 10} cm`;
      }
      continue;
    }
    if (fora(v.larguraMm)) return `'${nome}': largura ${faixa}`;
    if (familia === 'COMPONENTE') {
      if (fora(v.profundidadeMm)) return `'${nome}': profundidade ${faixa}`;
      if (fora(v.alturaMm)) return `'${nome}': altura ${faixa}`;
    }
  }
  if (familia === 'GUARDA_CORPO' || familia === 'VAGA') return null;
  if (familia === 'MURO') {
    const c = comum as ComumDoMuro;
    if (c.tipo !== 'MURETA_COM_GRADE') return null;
    const mureta = c.alturaDaMuretaMm;
    if (mureta === undefined || !Number.isFinite(mureta) || mureta <= 0) return 'Mureta maior que zero';
    const baixa = variacoes.find((v) => (v.alturaMm ?? 0) <= mureta);
    return baixa ? `'${baixa.nome.trim()}': a mureta (${mureta / 10} cm) tem de ficar abaixo da altura do muro` : null;
  }
  if (familia === 'ESCADA') {
    const e = (comum as ComumDaEscada).alvoEspelhoMm;
    if (!Number.isFinite(e) || e < ESPELHO_MIN_MM || e > ESPELHO_MAX_MM) return `Espelho entre ${ESPELHO_MIN_MM / 10} e ${ESPELHO_MAX_MM / 10} cm`;
    return null;
  }
  const c = comum as ComumDoComponente;
  if ((c.ligaAoPonto || c.ligaAoPontoEletrico) && c.tipoId !== 'OUTRO') return 'Só o tipo Outro declara o ponto que pede';
  if (typeof c.aguaQuente === 'boolean' && !temEscolhaDeAguaQuente(c.tipoId)) return 'Só a banheira e o bidê escolhem a água quente';
  if (!Number.isFinite(c.cotaMm) || c.cotaMm < 0) return 'Cota não pode ser negativa';
  return null;
}
