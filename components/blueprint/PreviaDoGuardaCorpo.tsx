/**
 * PRÉVIA DO GUARDA-CORPO NO EDITOR DE MODELOS (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`).
 *
 * Um trecho reto de 2,40 m num pavimento sintético, feito pelo próprio kernel (`AddGuardaCorpo`), com a altura e a
 * espessura da variação e o comum do modelo (tipo, vedação, peças). A VISTA DE FRENTE sai da conta única das peças
 * (`solidosDoGuardaCorpo` — a mesma da planta, do 3D e do orçamento): um retângulo por sólido, na cor da peça
 * (`aparenciaDaPeca`). Sem lista de peças, a placa simples de sempre. Embaixo, o 3D pequeno e preguiçoso.
 */
import React, { useMemo } from 'react';
import { applyBatch, emptyModel, point, ROTULO_DO_MATERIAL_DE_GUARDA_CORPO, type BlueprintModel, type MaterialDeGuardaCorpo, type PecaDoGuardaCorpo, type TipoDeGuardaCorpo } from '../../utils/blueprintKernel';
import { aparenciaDaPeca, pecaTemTamanho, solidosDoGuardaCorpo } from '../../utils/blueprintGuardaCorpoPecas';
import type { Material } from '../../utils/blueprintMateriais';
import Previa3dDoDesenho from './Previa3dDoDesenho';

export interface GuardaCorpoDaPrevia {
  nome: string;
  tipo: TipoDeGuardaCorpo;
  material: MaterialDeGuardaCorpo;
  alturaMm: number;
  espessuraMm: number;
  pecas?: readonly PecaDoGuardaCorpo[];
}

const COMPRIMENTO_MM = 2400;
const ok = (mm: number) => Number.isFinite(mm) && mm > 0;
const cm = (mm: number) => String(Math.round(mm) / 10).replace('.', ',');

/** 1 pavimento e o trecho reto; null quando o kernel recusa (o editor diz o motivo). */
export function desenhoDoGuardaCorpo(g: GuardaCorpoDaPrevia): BlueprintModel | null {
  if (!ok(g.alturaMm) || !ok(g.espessuraMm)) return null;
  try {
    const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Prévia', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    return applyBatch(m0, [
      {
        type: 'AddGuardaCorpo',
        levelId: m0.levels[0].id,
        tipo: g.tipo,
        pontos: [point(0, 0), point(COMPRIMENTO_MM, 0)],
        alturaMm: Math.round(g.alturaMm),
        espessuraMm: Math.round(g.espessuraMm),
        material: g.material,
        ...(g.pecas?.length ? { pecas: g.pecas.map((p) => ({ ...p })) } : {}),
      },
    ]).model;
  } catch {
    return null;
  }
}

/** Painel embaixo, perfis no meio, repetidas por cima: o montante aparece na frente do vidro, como se vê. */
const ORDEM = { PAINEL: 0, CONTINUA: 1, REPETIDA: 2 } as const;

function VistaDeFrente({ model, nome, porCodigo }: { model: BlueprintModel; nome: string; porCodigo?: ReadonlyMap<string, Material> }) {
  const g = model.guardaCorpos![0];
  const pecasPorId = new Map((g.pecas ?? []).map((p) => [p.id, p]));
  const solidos = solidosDoGuardaCorpo(g, []).sort((a, b) => ORDEM[a.arranjo] - ORDEM[b.arranjo]);
  const folga = COMPRIMENTO_MM * 0.04;
  const traco = COMPRIMENTO_MM / 300;
  const alto = Math.max(g.alturaMm, 1);
  // y do SVG cresce para baixo: o piso fica em `alto`.
  const placa = aparenciaDaPeca({ arranjo: 'PAINEL' }, g.material);
  return (
    <svg role="img" aria-label={`Vista de frente de ${nome}`} viewBox={`${-folga} ${-folga} ${COMPRIMENTO_MM + 2 * folga} ${alto + 2 * folga}`} className="h-32 w-full">
      <line x1={-folga} y1={alto} x2={COMPRIMENTO_MM + folga} y2={alto} stroke="#94a3b8" strokeWidth={traco} />
      {solidos.length === 0 ? (
        <rect data-testid="peca-da-previa" x={0} y={0} width={COMPRIMENTO_MM} height={alto} fill={placa.cor} fillOpacity={placa.opacidade} stroke="#0f172a" strokeWidth={traco} />
      ) : (
        solidos.map((s, i) => {
          const peca = pecasPorId.get(s.pecaId);
          const ap = aparenciaDaPeca(peca ?? { arranjo: s.arranjo }, g.material, porCodigo);
          const x = s.centro.x - s.comprimentoMm / 2;
          return (
            <rect
              key={`${s.pecaId}-${i}`}
              data-testid="peca-da-previa"
              x={x}
              y={alto - s.zMaxMm}
              width={s.comprimentoMm}
              height={s.zMaxMm - s.zMinMm}
              fill={ap.cor}
              fillOpacity={ap.opacidade}
              stroke="#0f172a"
              strokeWidth={traco * 0.6}
            >
              <title>{peca?.nome ?? s.pecaId}</title>
            </rect>
          );
        })
      )}
    </svg>
  );
}

export default function PreviaDoGuardaCorpo({ guardaCorpo, porCodigo }: { guardaCorpo: GuardaCorpoDaPrevia; porCodigo?: ReadonlyMap<string, Material> }) {
  const model = useMemo(() => desenhoDoGuardaCorpo(guardaCorpo), [guardaCorpo]);
  const titulo = 'text-xs font-medium text-slate-600';
  if (!model) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center rounded-[6px] border border-gray-200 bg-slate-50 p-4" data-testid="previa-do-guarda-corpo">
        <p className="text-sm text-slate-600">Complete altura e espessura para ver a prévia.</p>
      </div>
    );
  }
  const pecas = guardaCorpo.pecas ?? [];
  const foraDaAltura = pecas.filter((p) => !pecaTemTamanho(p, guardaCorpo.alturaMm));
  const resumo = pecas.length
    ? `${pecas.length} peça(s) · altura de ${cm(guardaCorpo.alturaMm)} cm, num trecho de ${cm(COMPRIMENTO_MM)} cm`
    : `Sem peças detalhadas: a placa de ${ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[guardaCorpo.material].toLowerCase()}, com ${cm(guardaCorpo.alturaMm)} cm de altura`;
  return (
    <div className="space-y-3" data-testid="previa-do-guarda-corpo">
      <div className="space-y-1">
        <p className={titulo}>Vista de frente</p>
        <div className="rounded-[6px] border border-gray-200 bg-white p-2">
          <VistaDeFrente model={model} nome={guardaCorpo.nome} porCodigo={porCodigo} />
        </div>
        <p className="text-xs text-slate-700">{resumo}</p>
        {foraDaAltura.length > 0 && (
          <p className="text-xs text-amber-800">
            {foraDaAltura.map((p) => p.nome).join(', ')} {foraDaAltura.length === 1 ? 'não cabe' : 'não cabem'} nesta altura: não {foraDaAltura.length === 1 ? 'aparece' : 'aparecem'} nesta variação.
          </p>
        )}
      </div>
      <div className="space-y-1">
        <p className={titulo}>3D</p>
        <Previa3dDoDesenho model={model} porCodigo={porCodigo} />
      </div>
    </div>
  );
}
