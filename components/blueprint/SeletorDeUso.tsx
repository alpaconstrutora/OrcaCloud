/**
 * SELETOR DO USO do ambiente — UM componente para os dois lugares que o mostram: a linha da tela Ambientes
 * e a tarefa "Tomadas pela NBR 5410". Duas cópias divergiriam (achado da revisão de 05/12/2026).
 *
 * As opções são as do CATÁLOGO DA ORGANIZAÇÃO (06/12/2026): os 13 usos do app com o que ela renomeou, e os usos
 * que ela criou ("Home office", que se comporta como Escritório). Escondido não é opção — salvo o do próprio
 * ambiente, que continua aparecendo selecionado.
 *
 * Situações que pedem uma escolha, sem conversão em silêncio:
 *   - desenho antigo (tipo sem uso): o tipo aparece "(antigo — escolha o uso)" — "Sala / dormitório" não diz qual;
 *   - uso criado que a organização excluiu: "(uso excluído — escolha o uso)".
 */
import React from 'react';
import type { TipoDeAmbiente, UsoDoAmbiente } from '../../utils/blueprintKernel';
import { ROTULO_DO_TIPO_DE_AMBIENTE } from '../../utils/blueprintDistribuicao';
import type { CatalogoDeUsos, OpcaoDeUso } from '../../utils/blueprintUsosDaOrganizacao';

export const ROTULO_A_CLASSIFICAR = 'A classificar';
export const ROTULO_USO_EXCLUIDO = 'uso excluído';

const EXCLUIDO = '__excluido__';

export interface PropsDoSeletorDeUso {
  /** Nome do ambiente como a lista mostra — compõe o `aria-label`. */
  rotulo: string;
  uso: UsoDoAmbiente | null;
  usoDoCatalogo?: string | null;
  tipoDeAmbiente: TipoDeAmbiente | null;
  catalogo: CatalogoDeUsos;
  /** `null` = a classificar. */
  onEscolher: (opcao: OpcaoDeUso | null) => void;
  className: string;
}

export default function SeletorDeUso({ rotulo, uso, usoDoCatalogo = null, tipoDeAmbiente, catalogo, onEscolher, className }: PropsDoSeletorDeUso) {
  const { opcao, excluido } = catalogo.resolver(uso, usoDoCatalogo);
  const antigo = !uso && tipoDeAmbiente ? tipoDeAmbiente : null;
  const opcoes = opcao && opcao.oculto ? [...catalogo.visiveis, opcao] : catalogo.visiveis;
  const porChave = new Map(catalogo.opcoes.map((o) => [o.chave, o]));
  return (
    <select
      value={opcao?.chave ?? (excluido ? EXCLUIDO : antigo ? `tipo:${antigo}` : '')}
      onChange={(e) => onEscolher(porChave.get(e.target.value) ?? null)}
      aria-label={`Uso do ambiente ${rotulo}`}
      className={className}
    >
      <option value="">{ROTULO_A_CLASSIFICAR}</option>
      {antigo && (
        <option value={`tipo:${antigo}`} disabled>
          {ROTULO_DO_TIPO_DE_AMBIENTE[antigo]} (antigo — escolha o uso)
        </option>
      )}
      {excluido && (
        <option value={EXCLUIDO} disabled>
          ({ROTULO_USO_EXCLUIDO} — escolha o uso)
        </option>
      )}
      {opcoes.map((o) => (
        <option key={o.chave} value={o.chave}>
          {o.rotulo}
        </option>
      ))}
    </select>
  );
}
