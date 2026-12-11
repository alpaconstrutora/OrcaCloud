/**
 * APLICAR O MODELO NA PEÇA (Modelos de componentes, 09/12/2026; móvel, louça e escada na frente 3c, 11/12/2026).
 *
 * Escolher um modelo no painel da peça copia as propriedades dele (o molde — `camposDo…` de `blueprintTipos`) e grava o
 * NOME em `modelo` (kernel 0.117.0 / 0.120.0), para o Quantitativo mostrar o modelo. Um comando só: um Ctrl+Z desfaz
 * tudo. O percurso, os portões do muro e o número da vaga são da peça e não mudam. O TIPO DE BASE do componente nunca
 * muda por modelo (decisão de 11/12/2026): o seletor só oferece os modelos do mesmo tipo (`modelosParaAPeca`). A
 * esquadria tem o seu (`blueprintAplicarTipoDeEsquadria`).
 *
 * APLICAR EM LOTE PELO TIPO (decisão do usuário, opção B): "Aplicar <modelo> às N peças deste tipo sem modelo" — toda
 * peça do desenho com o mesmo tipo e sem modelo recebe o mesmo comando, num lote. Peça que já tem modelo não muda.
 */
import { ehConjunto, type BlueprintModel, type Command, type Componente, type Escada, type ObjectId, type TipoDeComponente } from './blueprintKernel';
import {
  camposDaEscada,
  camposDaVaga,
  camposDoComponente,
  camposDoGuardaCorpo,
  camposDoMuro,
  type PropriedadesDeComponente,
  type PropriedadesDeEscada,
  type PropriedadesDeGuardaCorpo,
  type PropriedadesDeMuro,
  type PropriedadesDeVaga,
  type PropriedadesDoTipo,
} from './blueprintTipos';

export type PecaComModelo =
  | { familia: 'GUARDA_CORPO' | 'MURO' | 'VAGA'; id: ObjectId }
  /** O tipo de base da peça: só a peça OUTRO recebe o ponto do modelo. */
  | { familia: 'COMPONENTE'; id: ObjectId; tipoId: TipoDeComponente }
  | { familia: 'ESCADA'; id: ObjectId };

type PropriedadesComModelo = PropriedadesDeGuardaCorpo | PropriedadesDeMuro | PropriedadesDeVaga | PropriedadesDeComponente | PropriedadesDeEscada;

export function comandoDoModelo(peca: PecaComModelo, nome: string, propriedades: PropriedadesComModelo): Command {
  if (propriedades.familia !== peca.familia) throw new Error(`Modelo de ${propriedades.familia} aplicado a ${peca.familia}`);
  switch (propriedades.familia) {
    case 'GUARDA_CORPO':
      return { type: 'SetGuardaCorpoProps', guardaCorpoId: peca.id, ...camposDoGuardaCorpo(propriedades), modelo: nome };
    case 'MURO':
      return { type: 'SetMuroProps', muroId: peca.id, ...camposDoMuro(propriedades), modelo: nome };
    case 'VAGA':
      return { type: 'SetVagaProps', vagaId: peca.id, ...camposDaVaga(propriedades), modelo: nome };
    case 'COMPONENTE': {
      const outro = peca.familia === 'COMPONENTE' && peca.tipoId === 'OUTRO';
      return {
        type: 'SetComponenteProps',
        componenteId: peca.id,
        ...camposDoComponente(propriedades),
        ...(outro ? { ligaAoPonto: propriedades.ligaAoPonto ?? null, ligaAoPontoEletrico: propriedades.ligaAoPontoEletrico ?? null } : {}),
        modelo: nome,
      };
    }
    case 'ESCADA':
      return { type: 'SetEscadaProps', escadaId: peca.id, ...camposDaEscada(propriedades), modelo: nome };
  }
}

/** Os modelos que servem à peça: do mesmo tipo de componente (VASO só VASO) ou do mesmo tipo de escada (escada/rampa). */
export function modelosParaAPeca<T extends { propriedades: PropriedadesDoTipo }>(tipos: readonly T[], peca: Componente | Escada): T[] {
  if ('tipoId' in peca) return tipos.filter((t) => t.propriedades.familia === 'COMPONENTE' && t.propriedades.tipoId === peca.tipoId);
  return tipos.filter((t) => t.propriedades.familia === 'ESCADA' && t.propriedades.tipo === peca.tipo);
}

/** As outras peças do desenho com o mesmo tipo da peça e SEM modelo — o alvo do lote. Conjunto nunca. */
function pecasSemModelo(model: BlueprintModel, peca: PecaComModelo): PecaComModelo[] {
  if (peca.familia === 'COMPONENTE') {
    return (model.componentes ?? [])
      .filter((c) => c.id !== peca.id && c.tipoId === peca.tipoId && !c.modelo && !ehConjunto(c.tipoId))
      .map((c) => ({ familia: 'COMPONENTE' as const, id: c.id, tipoId: c.tipoId }));
  }
  if (peca.familia === 'ESCADA') {
    const tipo = (model.stairs ?? []).find((e) => e.id === peca.id)?.tipo;
    return (model.stairs ?? []).filter((e) => e.id !== peca.id && e.tipo === tipo && !e.modelo).map((e) => ({ familia: 'ESCADA' as const, id: e.id }));
  }
  return [];
}

/** O lote "aplicar às N peças deste tipo sem modelo": um comando por peça, a própria fora. */
export function comandosParaAplicarATodas(model: BlueprintModel, peca: PecaComModelo, nome: string, propriedades: PropriedadesComModelo): Command[] {
  return pecasSemModelo(model, peca).map((p) => comandoDoModelo(p, nome, propriedades));
}

/** O N do botão de lote. */
export function quantasSemModelo(model: BlueprintModel, peca: PecaComModelo): number {
  return pecasSemModelo(model, peca).length;
}
