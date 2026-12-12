/**
 * PRÉVIA DA ESCADA NO EDITOR DE MODELOS — frente 3c (11/12/2026).
 *
 * Um lance reto entre dois pavimentos de 2,80 m, com a largura da variação e o espelho alvo do modelo. Os degraus, o
 * espelho e o piso saem do próprio kernel (`medirEscada`, `degrausDaEscada` — a mesma conta da planta), com piso de
 * 28 cm para o comprimento do lance; a rampa sai a 1:12. Em PLANTA (contorno e degraus) e em 3D pequeno, preguiçoso.
 */
import React, { useDeferredValue, useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { applyBatch, contornoDaEscada, degrausDaEscada, emptyModel, medirEscada, PARTES_DA_ESCADA, point, type BlueprintModel, type TipoCirculacao } from '../../utils/blueprintKernel';
import type { Material } from '../../utils/blueprintMateriais';
import { hachuraEmPlanta, materiaisDasPartes, pinturaEmPlanta } from '../../utils/blueprintPartesDoComponente';
import { webglDisponivel } from '../espelho3d/webglDisponivel';

const Blueprint3DViewer = React.lazy(() => import('./Blueprint3DViewer'));

export interface EscadaDaPrevia {
  nome: string;
  tipo: TipoCirculacao;
  larguraMm: number;
  alvoEspelhoMm: number;
  /** Entrega 2: DEGRAU/ESPELHO (a prévia pinta a planta e o 3D). */
  materiais?: Partial<Record<string, string>>;
}

const PE_DIREITO_MM = 2800;
const PISO_MM = 280;
const RAMPA_POR_ALTURA = 12;
const cm = (mm: number) => String(Math.round(mm) / 10).replace('.', ',');

/** Dois pavimentos e o lance reto; null quando o kernel recusa (o editor diz o motivo). */
export function desenhoDaEscada(e: EscadaDaPrevia): BlueprintModel | null {
  if (!(Number.isFinite(e.larguraMm) && e.larguraMm > 0 && Number.isFinite(e.alvoEspelhoMm) && e.alvoEspelhoMm > 0)) return null;
  try {
    const m0 = applyBatch(emptyModel(), [
      { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: PE_DIREITO_MM },
      { type: 'AddLevel', name: 'Superior', elevationMm: PE_DIREITO_MM, defaultHeightMm: PE_DIREITO_MM },
    ]).model;
    const degraus = Math.max(2, Math.round(PE_DIREITO_MM / e.alvoEspelhoMm));
    const comprimento = e.tipo === 'RAMPA' ? PE_DIREITO_MM * RAMPA_POR_ALTURA : (degraus - 1) * PISO_MM;
    return applyBatch(m0, [
      { type: 'AddEscada', levelId: m0.levels[0].id, tipo: e.tipo, pontos: [point(0, 0), point(comprimento, 0)], larguraMm: e.larguraMm, alvoEspelhoMm: e.alvoEspelhoMm, materiais: materiaisDasPartes(e.materiais, PARTES_DA_ESCADA) ?? null },
    ]).model;
  } catch {
    return null;
  }
}

function PlantaDaEscada({ model, nome, porCodigo }: { model: BlueprintModel; nome: string; porCodigo?: ReadonlyMap<string, Material> }) {
  const escada = model.stairs![0];
  const contorno = contornoDaEscada(escada);
  // A mesma pintura da planta (`pinturaEmPlanta`): o fundo e a hachura do material do degrau.
  const pintura = pinturaEmPlanta({ escada: true, materiais: escada.materiais }, porCodigo);
  const hachura = hachuraEmPlanta(pintura, contorno);
  const degraus = degrausDaEscada(model, escada);
  const xs = contorno.map((p) => p.x);
  const ys = contorno.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  const folga = Math.max(w, h) * 0.04;
  const traco = Math.max(w, h) / 300;
  return (
    <svg role="img" aria-label={`Planta de ${nome}`} viewBox={`${x0 - folga} ${y0 - folga} ${w + 2 * folga} ${h + 2 * folga}`} className="h-28 w-full">
      <polygon points={contorno.map((p) => `${p.x},${p.y}`).join(' ')} fill={pintura?.fundo ?? '#ffffff'} stroke="#0f172a" strokeWidth={traco * 1.5} />
      {hachura.map((s, i) => (
        <line key={`h${i}`} x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke="#64748b" strokeWidth={traco * 0.5} />
      ))}
      {degraus.map((d) => (
        <line key={d.indice} data-testid="degrau-da-previa" x1={d.a.x} y1={d.a.y} x2={d.b.x} y2={d.b.y} stroke="#0f172a" strokeWidth={traco} />
      ))}
    </svg>
  );
}

export default function PreviaDaEscada({ escada, porCodigo }: { escada: EscadaDaPrevia; porCodigo?: ReadonlyMap<string, Material> }) {
  const model = useMemo(() => desenhoDaEscada(escada), [escada]);
  const modelDo3d = useDeferredValue(model);
  const comWebgl = useMemo(() => webglDisponivel(), []);
  const titulo = 'text-xs font-medium text-slate-600';

  if (!model) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center rounded-[6px] border border-gray-200 bg-slate-50 p-4" data-testid="previa-da-escada">
        <p className="text-sm text-slate-500">Complete largura e espelho para ver a prévia.</p>
      </div>
    );
  }
  const m = medirEscada(model, model.stairs![0]);
  const resumo =
    escada.tipo === 'RAMPA'
      ? `Rampa · inclinação de ${m.inclinacaoPct.toFixed(1).replace('.', ',')}% em ${cm(PE_DIREITO_MM)} cm de desnível`
      : `${m.degraus} degraus · espelho de ${cm(m.espelhoMm)} cm · piso de ${cm(m.pisoMm)} cm, em ${cm(PE_DIREITO_MM)} cm de desnível`;
  return (
    <div className="space-y-3" data-testid="previa-da-escada">
      <div className="space-y-1">
        <p className={titulo}>Planta</p>
        <div className="rounded-[6px] border border-gray-200 bg-white p-2">
          <PlantaDaEscada model={model} nome={escada.nome} porCodigo={porCodigo} />
        </div>
        <p className="text-xs text-slate-700">{resumo}</p>
      </div>
      <div className="space-y-1">
        <p className={titulo}>3D</p>
        {comWebgl && modelDo3d ? (
          <div className="relative aspect-[1.6] w-full overflow-hidden rounded-[6px] border border-gray-200 bg-slate-50">
            <React.Suspense
              fallback={
                <p className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> Carregando o 3D…
                </p>
              }
            >
              <Blueprint3DViewer model={modelDo3d} mostrarArestas mostrarTerreno={false} semControles materiaisPorCodigo={porCodigo} />
            </React.Suspense>
          </div>
        ) : (
          <p className="rounded-[6px] border border-gray-200 bg-slate-50 p-3 text-sm text-slate-500">O 3D não abre neste navegador (sem WebGL).</p>
        )}
      </div>
    </div>
  );
}
