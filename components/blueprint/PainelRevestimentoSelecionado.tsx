/**
 * TRECHO DE REVESTIMENTO DE PAREDE selecionado (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`).
 *
 * O trecho nasce de "Gerar trechos" (Piso, forro e paredes) ou à mão e vale no lugar da declaração do ambiente. Aqui
 * ele se edita trecho a trecho — "azulejo só na parede da pia": a faixa (base e topo, ou até o forro), as camadas, o
 * modelo (família REVESTIMENTO); aceitar o sugerido; excluir. Molde do painel do rodapé.
 */
import React, { useState } from 'react';
import type { CamadaParede, TrechoDeRevestimento } from '../../utils/blueprintKernel';
import type { QuantidadeRevestimento } from '../../utils/blueprintKernel/quantities';
import type { Material } from '../../utils/blueprintMateriais';
import { propriedadesDoRevestimento, type PropriedadesDeRevestimento } from '../../utils/blueprintTipos';
import DatabasePickerModal from '../DatabasePickerModal';
import EditorDeCamadas from './EditorDeCamadas';
import SeletorDeTipo from './SeletorDeTipo';

export interface CamposDoRevestimento {
  baseMm?: number;
  topoMm?: number | null;
  camadas?: CamadaParede[];
  modelo?: string | null;
  sugerido?: boolean | null;
}

interface Props {
  revestimento: TrechoDeRevestimento | null;
  /** A medida do quantitativo (topo resolvido, área com vão descontado). */
  medida: QuantidadeRevestimento | null;
  onProps: (campos: CamposDoRevestimento) => void;
  onExcluir: () => void;
  materiais?: readonly Material[];
}

const m = (v: number) => v.toFixed(2).replace('.', ',');
const cm = (mm: number) => (mm / 10).toFixed(mm % 10 === 0 ? 0 : 1).replace('.', ',');
/** Topo que o barrado ganha ao desmarcar "até o forro": 1,50 m, ou 10 cm acima da base se ela já passar disso. */
const TOPO_DO_BARRADO_MM = 1500;

export default function PainelRevestimentoSelecionado({ revestimento: r, medida, onProps, onExcluir, materiais = [] }: Props) {
  const [escolhendo, setEscolhendo] = useState<number | null>(null);
  if (!r) return null;
  const campo = 'h-9 rounded-[6px] border border-gray-300 bg-white px-2 text-sm font-normal text-slate-800 enabled:hover:border-gray-400';
  const topoResolvido = medida?.topoMm ?? r.topoMm;
  return (
    <div className="border-b border-slate-200 px-4 py-3" data-testid="painel-revestimento">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-700">Trecho de revestimento{r.sugerido ? ' · sugerido' : ''}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {medida ? `${m(medida.comprimentoM)} m` : '—'} · {topoResolvido !== null ? `${cm(r.baseMm)}–${cm(topoResolvido)} cm` : `de ${cm(r.baseMm)} cm até o forro`}
            {medida ? ` · ${m(medida.areaM2)} m² (vãos descontados)` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {r.sugerido && (
            <button type="button" onClick={() => onProps({ sugerido: false })} className="h-9 rounded-[6px] bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700">
              Aceitar
            </button>
          )}
          <button type="button" onClick={onExcluir} className="h-9 rounded-[6px] border border-slate-300 px-3 text-xs text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700">
            Excluir
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-end gap-3 text-xs text-slate-600">
        <label className="flex flex-col gap-1">
          Base (cm)
          <input
            type="number"
            key={`${r.id}-b-${r.baseMm}`}
            min={0}
            step={1}
            defaultValue={r.baseMm / 10}
            aria-label="Base do trecho (cm)"
            onBlur={(e) => {
              const mm = Math.round(Number(e.target.value) * 10);
              if (Number.isFinite(mm) && mm >= 0 && mm !== r.baseMm && (r.topoMm === null || mm < r.topoMm)) onProps({ baseMm: mm });
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className={`${campo} w-20 text-right`}
          />
        </label>
        <label className="flex h-9 items-center gap-1.5">
          <input
            type="checkbox"
            checked={r.topoMm === null}
            onChange={(e) => onProps({ topoMm: e.target.checked ? null : Math.max(r.baseMm + 100, TOPO_DO_BARRADO_MM) })}
            aria-label="Revestimento até o forro"
          />
          até o forro
        </label>
        {r.topoMm !== null && (
          <label className="flex flex-col gap-1">
            Topo (cm)
            <input
              type="number"
              key={`${r.id}-t-${r.topoMm}`}
              min={1}
              step={1}
              defaultValue={r.topoMm / 10}
              aria-label="Topo do trecho (cm)"
              onBlur={(e) => {
                const mm = Math.round(Number(e.target.value) * 10);
                if (Number.isFinite(mm) && mm > r.baseMm && mm !== r.topoMm) onProps({ topoMm: mm });
              }}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              className={`${campo} w-20 text-right`}
            />
          </label>
        )}
      </div>

      <div className="mt-2">
        <EditorDeCamadas
          chave={`${r.id}-${JSON.stringify(r.camadas)}`}
          camadas={r.camadas}
          rotuloDaOrdem="da parede para fora"
          // O trecho precisa de ≥ 1 camada (o kernel recusa vazio): tirar a última é excluir o trecho.
          onMudar={(camadas) => (camadas.length ? onProps({ camadas }) : onExcluir())}
          onEscolherMaterial={(i) => setEscolhendo(i)}
          materiais={materiais}
        />
      </div>
      <div className="mt-2">
        <SeletorDeTipo
          familia="REVESTIMENTO"
          nomeDoItem="modelo"
          atual={propriedadesDoRevestimento({ parede: { camadas: r.camadas, baseMm: r.baseMm, topoMm: r.topoMm } })}
          modeloDaPeca={r.modelo}
          onAplicar={(p, nome) => {
            const rv = p as PropriedadesDeRevestimento;
            onProps({ camadas: rv.camadas.map((c) => ({ ...c })), baseMm: 0, topoMm: rv.alturaMm, modelo: nome });
          }}
        />
      </div>
      <p className="mt-2 text-[11px] text-slate-500">O trecho vale no lugar do revestimento declarado no ambiente; sem trechos, vale a declaração.</p>
      <DatabasePickerModal
        isOpen={escolhendo !== null}
        onClose={() => setEscolhendo(null)}
        title="Material da camada do revestimento"
        subtitle="SINAPI ou base própria. Item em m³ leva o volume (área × espessura); em m² leva a área."
        onSelect={(item) => {
          if (escolhendo !== null && r.camadas[escolhendo]) {
            onProps({ camadas: r.camadas.map((c, i) => (i === escolhendo ? { ...c, itemCode: item.code, descricao: item.description } : c)) });
          }
          setEscolhendo(null);
        }}
      />
    </div>
  );
}
