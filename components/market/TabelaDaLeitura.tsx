import React from 'react';
import type { TabelaDoRelatorio } from '../../utils/imovibRelatorio';

/**
 * Uma leitura congelada do Painel do mercado (utils/opuraMarketLeituras.ts) na
 * tela: a 1ª coluna é o rótulo, as outras são números à direita. Texto pronto,
 * sem recálculo — é a mesma tabela que vai ao relatório e ao Excel.
 */
const TabelaDaLeitura: React.FC<{ tabela: TabelaDoRelatorio; rotulo: string }> = ({ tabela, rotulo }) => {
  const grade = { gridTemplateColumns: `minmax(140px,1.6fr) repeat(${Math.max(tabela.colunas.length - 1, 1)}, minmax(84px,1fr))` };
  return (
    <div className="overflow-x-auto">
      <div className="text-sm min-w-fit" role="table" aria-label={rotulo}>
        <div role="row" className="grid gap-x-3 pb-2 border-b border-gray-100 text-xs text-gray-500" style={grade}>
          {tabela.colunas.map((c, i) => <span key={`${i}-${c}`} role="columnheader" className={i === 0 ? '' : 'text-right'}>{c}</span>)}
        </div>
        {tabela.linhas.map((l, i) => (
          <div role="row" key={i} className="grid gap-x-3 py-1.5 border-b border-gray-50 last:border-b-0 text-gray-800" style={grade}>
            {l.map((v, j) => (
              <span key={j} role="cell" className={j === 0 ? 'min-w-0 break-words' : 'text-right tabular-nums'}>{v}</span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export default TabelaDaLeitura;
