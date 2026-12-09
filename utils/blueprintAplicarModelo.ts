/**
 * APLICAR O MODELO NA PEÇA (Modelos de componentes, 09/12/2026).
 *
 * Escolher um modelo no painel da peça copia as propriedades dele (o molde — `camposDo…` de `blueprintTipos`) e grava o
 * NOME em `modelo` (kernel 0.117.0), para o Quantitativo mostrar o modelo. Um comando só: um Ctrl+Z desfaz tudo. O
 * percurso, os portões do muro e o número da vaga são da peça e não mudam. A esquadria tem o seu
 * (`blueprintAplicarTipoDeEsquadria`).
 */
import type { Command, ObjectId } from './blueprintKernel';
import {
  camposDaVaga,
  camposDoGuardaCorpo,
  camposDoMuro,
  type PropriedadesDeGuardaCorpo,
  type PropriedadesDeMuro,
  type PropriedadesDeVaga,
} from './blueprintTipos';

export type PecaComModelo = { familia: 'GUARDA_CORPO' | 'MURO' | 'VAGA'; id: ObjectId };

export function comandoDoModelo(peca: PecaComModelo, nome: string, propriedades: PropriedadesDeGuardaCorpo | PropriedadesDeMuro | PropriedadesDeVaga): Command {
  if (propriedades.familia !== peca.familia) throw new Error(`Modelo de ${propriedades.familia} aplicado a ${peca.familia}`);
  switch (propriedades.familia) {
    case 'GUARDA_CORPO':
      return { type: 'SetGuardaCorpoProps', guardaCorpoId: peca.id, ...camposDoGuardaCorpo(propriedades), modelo: nome };
    case 'MURO':
      return { type: 'SetMuroProps', muroId: peca.id, ...camposDoMuro(propriedades), modelo: nome };
    case 'VAGA':
      return { type: 'SetVagaProps', vagaId: peca.id, ...camposDaVaga(propriedades), modelo: nome };
  }
}
