// components/empreendimento/SeletorDeTorre.tsx
//
// Uma torre por vez (Torres & Unidades): o seletor que as sub-abas Torres, Unidades, Áreas comuns e Vista da janela
// usam para escolher a torre exibida — em vez das torres empilhadas (29/11/2026, "cada torre fica em uma subaba
// própria", docs/planos/2026-11-29-torres-e-areas-comuns-uma-torre-por-vez.md).

import React from 'react';

export interface OpcaoDeTorre {
  id: string;
  rotulo: string;
  /** Quantidade ao lado do nome ("Torre A · 22"). */
  n?: number;
}

export const SeletorDeTorre: React.FC<{ opcoes: OpcaoDeTorre[]; valor: string; onTrocar: (id: string) => void }> = ({ opcoes, valor, onTrocar }) => (
  <div className="flex flex-wrap items-center gap-2" data-testid="seletor-de-torre">
    <span className="text-sm font-medium text-gray-500">Torre</span>
    {/* Escopo, não ação nem navegação (29/11/2026, guia §19.1.1): torre escolhida em tom NEUTRO. Em azul
        sólido ela era o elemento mais forte da tela — mais que as duas barras de abas acima e que o
        botão primário da tabela. */}
    <div className="flex flex-wrap gap-1" role="group" aria-label="Torre exibida">
      {opcoes.map(o => {
        const ativa = o.id === valor;
        return (
          <button
            key={o.id}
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

export default SeletorDeTorre;
