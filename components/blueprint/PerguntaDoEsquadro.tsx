/**
 * A PERGUNTA DO ESQUADRO na importação (09/12/2026) — DXF/DWG, PDF e SketchUp.
 *
 * O arquivo nem sempre está no esquadro (ALLAN.pdf: 71 de 133 faces fora dele). Decisão do usuário: a tela pergunta e
 * quem importa decide — nenhuma opção vem marcada, e o Importar espera a escolha (`MOTIVO_SEM_ESCOLHA_DO_ESQUADRO`).
 * A conta é `esquadrejarParedes`.
 */
import React from 'react';

export type EscolhaDoEsquadro = 'MANTER' | 'ESQUADREJAR' | null;

export const MOTIVO_SEM_ESCOLHA_DO_ESQUADRO = 'Escolha como tratar os ângulos das paredes';

/** O ângulo que a importação usa: só com "Esquadrejar". */
export function grausDoEsquadro(escolha: EscolhaDoEsquadro, limiteGraus: number): number | null {
  return escolha === 'ESQUADREJAR' && limiteGraus > 0 ? limiteGraus : null;
}

interface Props {
  escolha: EscolhaDoEsquadro;
  onEscolha: (e: Exclude<EscolhaDoEsquadro, null>) => void;
  limiteGraus: number;
  onLimiteGraus: (graus: number) => void;
  /** O que a escolha fez (quando Esquadrejar). */
  resultado?: { esquadrejadas: number; foraDoLimite: number } | null;
}

const OPCOES = [
  ['MANTER', 'Manter como no arquivo', 'As paredes entram com o ângulo exato do arquivo.'],
  ['ESQUADREJAR', 'Esquadrejar', 'As paredes quase a 90° entram no esquadro da planta; as mais tortas que o limite ficam como no arquivo.'],
] as const;

export default function PerguntaDoEsquadro({ escolha, onEscolha, limiteGraus, onLimiteGraus, resultado }: Props) {
  return (
    <div className="mt-2">
      <p id="pergunta-do-esquadro" className="text-xs font-medium text-slate-700">
        Ângulos das paredes
      </p>
      <div role="radiogroup" aria-labelledby="pergunta-do-esquadro" className="mt-1 flex gap-1.5">
        {OPCOES.map(([valor, rotulo, dica]) => (
          <button
            key={valor}
            type="button"
            role="radio"
            aria-checked={escolha === valor}
            onClick={() => onEscolha(valor)}
            title={dica}
            className={`h-7 flex-1 rounded-[6px] px-2 text-[12px] font-medium transition-colors ${
              escolha === valor ? 'bg-blue-600 text-white' : 'border border-slate-300 text-slate-600 hover:text-slate-800'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {escolha === 'ESQUADREJAR' && (
        <>
          <label className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
            Corrigir até
            <span className="flex items-center gap-1">
              <input
                type="number"
                value={limiteGraus}
                min={0.5}
                max={15}
                step={0.5}
                aria-label="Limite do esquadro em graus"
                onChange={(e) => onLimiteGraus(Math.min(15, Math.max(0.5, Number(e.target.value) || 0.5)))}
                className="h-9 w-20 rounded-md border border-gray-300 bg-white px-2 text-right text-xs text-slate-800 enabled:hover:border-gray-400"
              />
              <span className="w-6 text-slate-500">°</span>
            </span>
          </label>
          {resultado && (
            <p className="mt-0.5 text-[11px] text-slate-600" data-testid="resultado-do-esquadro">
              {[
                `${resultado.esquadrejadas} parede(s) postas no esquadro`,
                resultado.foraDoLimite > 0 ? `${resultado.foraDoLimite} ${resultado.foraDoLimite === 1 ? 'ficou' : 'ficaram'} como no arquivo (mais de ${limiteGraus.toLocaleString('pt-BR')}°)` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <p className="mt-0.5 text-[10px] text-slate-500">A planta de fundo continua no ângulo original: a parede pode ficar alguns centímetros fora do traço.</p>
        </>
      )}
    </div>
  );
}
