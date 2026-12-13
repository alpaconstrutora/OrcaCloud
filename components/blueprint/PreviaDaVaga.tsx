/**
 * PRÉVIA DA VAGA NO EDITOR DE MODELOS (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`).
 *
 * A vaga em PLANTA: o contorno do kernel (`contornoDaVaga`, de uma vaga sintética feita por `AddVaga`) com a largura e o
 * comprimento da variação e a sigla do tipo no meio. Não há 3D: a vaga é demarcação de piso e o `Blueprint3DViewer` não
 * a desenha — a prévia diz isso em vez de mostrar um 3D vazio.
 */
import React, { useMemo } from 'react';
import { applyBatch, contornoDaVaga, emptyModel, point, ROTULO_DO_TIPO_DE_VAGA, type TipoDeVaga, type Vaga } from '../../utils/blueprintKernel';

export interface VagaDaPrevia {
  nome: string;
  tipo: TipoDeVaga;
  larguraMm: number;
  comprimentoMm: number;
}

const ok = (mm: number) => Number.isFinite(mm) && mm > 0;
const m2 = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');

/** A vaga sintética; null quando o kernel recusa (o editor diz o motivo). */
export function vagaDaPrevia(v: VagaDaPrevia): Vaga | null {
  if (!ok(v.larguraMm) || !ok(v.comprimentoMm)) return null;
  try {
    const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Prévia', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    return applyBatch(m0, [{ type: 'AddVaga', levelId: m0.levels[0].id, at: point(0, 0), tipo: v.tipo, larguraMm: Math.round(v.larguraMm), comprimentoMm: Math.round(v.comprimentoMm) }]).model.vagas![0];
  } catch {
    return null;
  }
}

export default function PreviaDaVaga({ vaga }: { vaga: VagaDaPrevia }) {
  const v = useMemo(() => vagaDaPrevia(vaga), [vaga]);
  const titulo = 'text-xs font-medium text-slate-600';
  if (!v) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center rounded-[6px] border border-gray-200 bg-slate-50 p-4" data-testid="previa-da-vaga">
        <p className="text-sm text-slate-600">Complete largura e comprimento para ver a prévia.</p>
      </div>
    );
  }
  const contorno = contornoDaVaga(v);
  const xs = contorno.map((p) => p.x);
  const ys = contorno.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  const folga = Math.max(w, h) * 0.06;
  const traco = Math.max(w, h) / 250;
  return (
    <div className="space-y-3" data-testid="previa-da-vaga">
      <div className="space-y-1">
        <p className={titulo}>Planta</p>
        <div className="rounded-[6px] border border-gray-200 bg-white p-2">
          <svg role="img" aria-label={`Planta de ${vaga.nome}`} viewBox={`${x0 - folga} ${y0 - folga} ${w + 2 * folga} ${h + 2 * folga}`} className="h-40 w-full">
            <polygon points={contorno.map((p) => `${p.x},${p.y}`).join(' ')} fill="#f8fafc" stroke="#0f172a" strokeWidth={traco} />
            <text x={x0 + w / 2} y={y0 + h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(w, h) * 0.22} fill="#0f172a">
              {ROTULO_DO_TIPO_DE_VAGA[v.tipo]}
            </text>
          </svg>
        </div>
        <p className="text-xs text-slate-700">
          {ROTULO_DO_TIPO_DE_VAGA[v.tipo]} · {m2(v.larguraMm)} × {m2(v.comprimentoMm)} m
        </p>
      </div>
      <p className="rounded-[6px] border border-gray-200 bg-slate-50 p-3 text-sm text-slate-600">A vaga não aparece no 3D: é demarcação de piso.</p>
    </div>
  );
}
