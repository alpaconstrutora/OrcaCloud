/**
 * SELETOR DO USO do ambiente — UM componente para os dois lugares que o mostram: a linha da tela Ambientes
 * e a tarefa "Tomadas pela NBR 5410". Duas cópias divergiriam (achado da revisão de 05/12/2026).
 *
 * Desenho antigo (tipo sem uso): o tipo aparece como opção "(antigo — escolha o uso)", desligada, até
 * alguém escolher o uso. Nada é convertido em silêncio — "Sala / dormitório" não diz qual dos dois.
 */
import React from 'react';
import type { TipoDeAmbiente, UsoDoAmbiente } from '../../utils/blueprintKernel';
import { USOS_DO_AMBIENTE } from '../../utils/blueprintKernel';
import { FICHA_DO_USO } from '../../utils/blueprintPrograma';
import { ROTULO_DO_TIPO_DE_AMBIENTE } from '../../utils/blueprintDistribuicao';

export const ROTULO_A_CLASSIFICAR = 'A classificar';

export interface PropsDoSeletorDeUso {
  /** Nome do ambiente como a lista mostra — compõe o `aria-label`. */
  rotulo: string;
  uso: UsoDoAmbiente | null;
  tipoDeAmbiente: TipoDeAmbiente | null;
  onEscolher: (uso: UsoDoAmbiente | null) => void;
  className: string;
}

export default function SeletorDeUso({ rotulo, uso, tipoDeAmbiente, onEscolher, className }: PropsDoSeletorDeUso) {
  const antigo = !uso && tipoDeAmbiente ? tipoDeAmbiente : null;
  return (
    <select
      value={uso ?? (antigo ? `tipo:${antigo}` : '')}
      onChange={(e) => onEscolher((e.target.value || null) as UsoDoAmbiente | null)}
      aria-label={`Uso do ambiente ${rotulo}`}
      className={className}
    >
      <option value="">{ROTULO_A_CLASSIFICAR}</option>
      {antigo && (
        <option value={`tipo:${antigo}`} disabled>
          {ROTULO_DO_TIPO_DE_AMBIENTE[antigo]} (antigo — escolha o uso)
        </option>
      )}
      {USOS_DO_AMBIENTE.map((u) => (
        <option key={u} value={u}>
          {FICHA_DO_USO[u].rotulo}
        </option>
      ))}
    </select>
  );
}
