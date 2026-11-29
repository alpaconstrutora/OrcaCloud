// components/ui/SeletorDeEscopo.tsx
//
// Seletor de ESCOPO (qual torre, qual período, qual índice…) — guia §19.1.1. Escolha única em botões h-9 com
// `aria-pressed`, ativo em tom NEUTRO: azul sólido é a ação primária (§17), e um seletor azul ficava mais forte que
// as barras de abas acima dele. Nasceu como `SeletorDeTorre` (Torres & Unidades, 29/11/2026) e virou genérico ao
// levar o padrão ao resto do app ("levar tambem para o restante do app").

import React from 'react';

export interface OpcaoDeEscopo<T extends string | number = string> {
  id: T;
  rotulo: string;
  /** Quantidade ao lado do nome ("Torre A · 22"). */
  n?: number;
}

interface Props<T extends string | number> {
  opcoes: OpcaoDeEscopo<T>[];
  valor: T;
  onTrocar: (id: T) => void;
  /** Rótulo visível à esquerda ("Torre", "Horizonte"); também nomeia o grupo para leitor de tela. */
  rotulo?: string;
  /** Nome do grupo para leitor de tela quando difere do rótulo visível. */
  rotuloDoGrupo?: string;
  'data-testid'?: string;
}

export function SeletorDeEscopo<T extends string | number>({ opcoes, valor, onTrocar, rotulo, rotuloDoGrupo, 'data-testid': testId }: Props<T>) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={testId}>
      {rotulo && <span className="text-sm font-medium text-gray-500">{rotulo}</span>}
      <div className="flex flex-wrap gap-1" role="group" aria-label={rotuloDoGrupo ?? rotulo}>
        {opcoes.map(o => {
          const ativa = o.id === valor;
          return (
            <button
              key={String(o.id)}
              type="button"
              aria-pressed={ativa}
              onClick={() => { if (!ativa) onTrocar(o.id); }}
              className={`h-9 px-3 rounded-[6px] border text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                ativa ? 'border-gray-400 bg-gray-100 text-gray-900 font-semibold' : 'border-gray-200 bg-white text-gray-600 font-medium hover:bg-gray-50 hover:text-gray-900'
              }`}
            >
              {o.rotulo}{o.n != null ? ` · ${o.n}` : ''}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default SeletorDeEscopo;
