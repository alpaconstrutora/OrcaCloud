/**
 * PRÉVIA DO MURO NO EDITOR DE MODELOS (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`).
 *
 * Um trecho reto de 3,00 m num pavimento sintético, feito pelo próprio kernel (`AddMuro` — é ele que recusa a mureta
 * acima do muro), com a altura e a espessura da variação e o comum do modelo (tipo e mureta). A VISTA DE FRENTE mostra
 * o que o tipo é: a alvenaria cheia; a grade em barras; a mureta com grade, a mureta embaixo e as barras dela ao topo.
 * Embaixo, o 3D pequeno e preguiçoso.
 */
import React, { useMemo } from 'react';
import { applyBatch, emptyModel, point, ROTULO_DO_TIPO_DE_MURO, type BlueprintModel, type TipoDeMuro } from '../../utils/blueprintKernel';
import Previa3dDoDesenho from './Previa3dDoDesenho';

export interface MuroDaPrevia {
  nome: string;
  tipo: TipoDeMuro;
  alturaMm: number;
  espessuraMm: number;
  alturaDaMuretaMm?: number;
}

const COMPRIMENTO_MM = 3000;
/** O passo das barras só no desenho da prévia (a grade não tem passo no modelo). */
const PASSO_DA_GRADE_MM = 150;
const ok = (mm: number | undefined): mm is number => mm !== undefined && Number.isFinite(mm) && mm > 0;
const cm = (mm: number) => String(Math.round(mm) / 10).replace('.', ',');

/** 1 pavimento e o trecho reto; null quando o kernel recusa (o editor diz o motivo). */
export function desenhoDoMuro(m: MuroDaPrevia): BlueprintModel | null {
  if (!ok(m.alturaMm) || !ok(m.espessuraMm)) return null;
  if (m.tipo === 'MURETA_COM_GRADE' && !ok(m.alturaDaMuretaMm)) return null;
  try {
    const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Prévia', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    return applyBatch(m0, [
      {
        type: 'AddMuro',
        levelId: m0.levels[0].id,
        pontos: [point(0, 0), point(COMPRIMENTO_MM, 0)],
        tipo: m.tipo,
        alturaMm: Math.round(m.alturaMm),
        espessuraMm: Math.round(m.espessuraMm),
        ...(m.tipo === 'MURETA_COM_GRADE' ? { alturaDaMuretaMm: Math.round(m.alturaDaMuretaMm!) } : {}),
      },
    ]).model;
  } catch {
    return null;
  }
}

function VistaDeFrente({ model, nome }: { model: BlueprintModel; nome: string }) {
  const muro = model.muros![0];
  const alto = muro.alturaMm;
  const folga = COMPRIMENTO_MM * 0.04;
  const traco = COMPRIMENTO_MM / 300;
  // Onde a alvenaria termina (embaixo) e a grade começa: alvenaria = tudo; grade = nada; misto = a mureta.
  const topoDaAlvenaria = muro.tipo === 'ALVENARIA' ? alto : muro.tipo === 'GRADE' ? 0 : (muro.alturaDaMuretaMm ?? 0);
  const barras: number[] = [];
  if (topoDaAlvenaria < alto) for (let x = 0; x <= COMPRIMENTO_MM + 0.5; x += PASSO_DA_GRADE_MM) barras.push(x);
  return (
    <svg role="img" aria-label={`Vista de frente de ${nome}`} viewBox={`${-folga} ${-folga} ${COMPRIMENTO_MM + 2 * folga} ${alto + 2 * folga}`} className="h-32 w-full">
      <line x1={-folga} y1={alto} x2={COMPRIMENTO_MM + folga} y2={alto} stroke="#94a3b8" strokeWidth={traco} />
      {topoDaAlvenaria > 0 && (
        <rect data-testid="alvenaria-da-previa" x={0} y={alto - topoDaAlvenaria} width={COMPRIMENTO_MM} height={topoDaAlvenaria} fill="#e7e5e4" stroke="#0f172a" strokeWidth={traco} />
      )}
      {barras.length > 0 && (
        <>
          <line x1={0} y1={0} x2={COMPRIMENTO_MM} y2={0} stroke="#334155" strokeWidth={traco * 1.5} />
          <line x1={0} y1={alto - topoDaAlvenaria} x2={COMPRIMENTO_MM} y2={alto - topoDaAlvenaria} stroke="#334155" strokeWidth={traco * 1.5} />
          {barras.map((x) => (
            <line key={x} data-testid="barra-da-previa" x1={x} y1={0} x2={x} y2={alto - topoDaAlvenaria} stroke="#334155" strokeWidth={traco} />
          ))}
        </>
      )}
    </svg>
  );
}

export default function PreviaDoMuro({ muro }: { muro: MuroDaPrevia }) {
  const model = useMemo(() => desenhoDoMuro(muro), [muro]);
  const titulo = 'text-xs font-medium text-slate-600';
  if (!model) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center rounded-[6px] border border-gray-200 bg-slate-50 p-4" data-testid="previa-do-muro">
        <p className="text-sm text-slate-600">
          {muro.tipo === 'MURETA_COM_GRADE' ? 'Complete altura, espessura e mureta (abaixo da altura) para ver a prévia.' : 'Complete altura e espessura para ver a prévia.'}
        </p>
      </div>
    );
  }
  const m = model.muros![0];
  const resumo = `${ROTULO_DO_TIPO_DE_MURO[m.tipo]} · ${cm(m.alturaMm)} cm de altura, ${cm(m.espessuraMm)} cm de espessura${m.alturaDaMuretaMm ? ` · mureta de ${cm(m.alturaDaMuretaMm)} cm` : ''}`;
  return (
    <div className="space-y-3" data-testid="previa-do-muro">
      <div className="space-y-1">
        <p className={titulo}>Vista de frente</p>
        <div className="rounded-[6px] border border-gray-200 bg-white p-2">
          <VistaDeFrente model={model} nome={muro.nome} />
        </div>
        <p className="text-xs text-slate-700">{resumo}</p>
      </div>
      <div className="space-y-1">
        <p className={titulo}>3D</p>
        <Previa3dDoDesenho model={model} />
      </div>
    </div>
  );
}
