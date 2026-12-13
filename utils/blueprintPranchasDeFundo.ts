/**
 * PLANTA DE FUNDO NOS PAVIMENTOS (12/12/2026) — as regras puras.
 *
 * Pedido: *"avalie se o gerenciamento da planta de fundo importado poderia ser
 * gerenciada no painel lateral sessão pavimentos. assim cada pavimento teria
 * sua planta de fundo, podendo ser ocultado / exbido assim como é feito com a
 * sessao camadas"* — *"de acordo"*. Plano:
 * `docs/planos/2026-12-12-planta-de-fundo-nos-pavimentos.md`.
 *
 * O ESTADO de cada prancha (visível / meio-tom / oculta) é preferência de quem
 * olha, como o das camadas e o do mapa de fundo: fica no navegador
 * (`usePersistedState`), NUNCA no banco — outra pessoa abrindo o mesmo estudo
 * não pode encontrar o fundo sumido porque alguém o escondeu.
 *
 * Guardado como mapa id → estado, só com o que NÃO é visível: o padrão não
 * precisa ocupar espaço, e o id é um UUID (não colide entre estudos).
 */
import type { EstadoDaCamada } from './blueprintCamadasPorDisciplina';

/** Chave do `usePersistedState` — o v1 é para poder mudar o formato sem herdar lixo. */
export const CHAVE_DOS_ESTADOS_DAS_PRANCHAS = 'blueprint:pranchasDeFundo:v1';

/** id da prancha → estado. Ausente = visível. */
export type EstadosDasPranchas = Record<string, EstadoDaCamada>;

/**
 * O meio-tom multiplica a opacidade escolhida: a prancha fica clara, por baixo
 * do desenho, sem perder o valor do controle de opacidade.
 */
export const FATOR_DO_MEIO_TOM = 0.4;

/** O que veio do navegador pode ser qualquer coisa: só passam os estados válidos que não são o padrão. */
export function sanearEstadosDasPranchas(raw: unknown): EstadosDasPranchas {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const saida: EstadosDasPranchas = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === 'OCULTA' || v === 'ATENUADA') saida[id] = v;
  }
  return saida;
}

export function estadoDaPrancha(e: EstadosDasPranchas, id: string): EstadoDaCamada {
  return e[id] ?? 'VISIVEL';
}

function comEstado(e: EstadosDasPranchas, id: string, estado: EstadoDaCamada): EstadosDasPranchas {
  const saida = { ...e };
  if (estado === 'VISIVEL') delete saida[id];
  else saida[id] = estado;
  return saida;
}

/** O olho: oculta → visível; visível ou meio-tom → oculta. */
export function alternarOlhoDaPrancha(e: EstadosDasPranchas, id: string): EstadosDasPranchas {
  return comEstado(e, id, estadoDaPrancha(e, id) === 'OCULTA' ? 'VISIVEL' : 'OCULTA');
}

/** O meio-tom: meio-tom → visível; senão → meio-tom (a oculta volta em meio-tom, como o mapa de fundo). */
export function alternarMeioTomDaPrancha(e: EstadosDasPranchas, id: string): EstadosDasPranchas {
  return comEstado(e, id, estadoDaPrancha(e, id) === 'ATENUADA' ? 'VISIVEL' : 'ATENUADA');
}

/** A prancha foi removida: o registro dela não serve para mais nada. */
export function esquecerPrancha(e: EstadosDasPranchas, id: string): EstadosDasPranchas {
  return comEstado(e, id, 'VISIVEL');
}

/** "Ocultar todas" de Camadas: as pranchas DESTE estudo; as de outros estudos ficam como estão. */
export function ocultarPranchas(e: EstadosDasPranchas, ids: readonly string[]): EstadosDasPranchas {
  const saida = { ...e };
  for (const id of ids) saida[id] = 'OCULTA';
  return saida;
}

/**
 * "Mostrar todas" de Camadas: as pranchas deste estudo voltam ao visível — inclusive
 * as em meio-tom, como as camadas. Ao contrário do mapa de fundo, a planta de fundo
 * não baixa nada da internet, então religá-la não tem custo escondido.
 */
export function mostrarTodasAsPranchas(e: EstadosDasPranchas, ids: readonly string[]): EstadosDasPranchas {
  const saida = { ...e };
  for (const id of ids) delete saida[id];
  return saida;
}

export function algumaPranchaAVista(e: EstadosDasPranchas, ids: readonly string[]): boolean {
  return ids.some((id) => estadoDaPrancha(e, id) !== 'OCULTA');
}

export function todasAsPranchasVisiveis(e: EstadosDasPranchas, ids: readonly string[]): boolean {
  return ids.every((id) => estadoDaPrancha(e, id) === 'VISIVEL');
}

/** A opacidade que vai ao canvas — `null` = oculta, não desenha. */
export function opacidadeNaTela(opacidade: number, estado: EstadoDaCamada): number | null {
  if (estado === 'OCULTA') return null;
  return estado === 'ATENUADA' ? opacidade * FATOR_DO_MEIO_TOM : opacidade;
}

/**
 * As pranchas de cada pavimento, e as SEM pavimento: `level_id` nulo ou de um
 * pavimento que não existe mais (removido). Sem esta linha a prancha de um
 * pavimento removido ficaria inalcançável — some de todo pavimento e não sobra
 * controle para removê-la. A ordem de entrada é preservada (a do serviço).
 */
export function agruparPranchasPorPavimento<T extends { level_id: string | null }>(
  pranchas: readonly T[],
  niveis: readonly { id: string }[],
): { porNivel: Record<string, T[]>; semPavimento: T[] } {
  const existentes = new Set(niveis.map((l) => l.id));
  const porNivel: Record<string, T[]> = {};
  const semPavimento: T[] = [];
  for (const p of pranchas) {
    if (p.level_id && existentes.has(p.level_id)) (porNivel[p.level_id] ??= []).push(p);
    else semPavimento.push(p);
  }
  return { porNivel, semPavimento };
}

/**
 * De qual pavimento vem o fundo que aparece no pavimento `levelId`.
 *
 * PAVIMENTO TIPO: a cópia viva sem prancha própria usa as do tipo — "edite lá,
 * propaga aqui" vale também para o fundo, sem duplicar linha no banco. A cópia
 * que já tem prancha própria (importada antes desta regra) continua com a dela.
 */
export function nivelDoFundo(
  levelId: string | null,
  tipoDeId: string | null | undefined,
  pranchas: readonly { level_id: string | null }[],
): string | null {
  if (!levelId) return null;
  if (!tipoDeId) return levelId;
  return pranchas.some((p) => p.level_id === levelId) ? levelId : tipoDeId;
}

/**
 * A prancha guarda o desenho DWG/DXF de origem (P2.38)? O desenho é um arquivo
 * ao lado da imagem, e saber se ele existe exigiria baixá-lo; o nome do arquivo
 * importado diz o mesmo de graça — só o importador de DWG/DXF grava desenho.
 */
export function pranchaTemDesenho(p: { nome_arquivo: string }): boolean {
  return /\.(dxf|dwg)$/i.test(p.nome_arquivo.trim());
}
