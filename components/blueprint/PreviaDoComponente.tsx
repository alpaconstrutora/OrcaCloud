/**
 * PRÉVIA DO MÓVEL OU DA LOUÇA NO EDITOR DE MODELOS — frente 3c (11/12/2026).
 *
 * A variação escolhida em PLANTA — os mesmos traços do símbolo que a prancha desenha (`linhasDoMobiliario`; o Outro
 * com o nome dentro, `textoDaPecaNaPlanta`) — e em 3D pequeno (o próprio `Blueprint3DViewer`, preguiçoso, sem
 * controles) sobre um desenho sintético de 1 pavimento com a peça. O 3D recebe o valor adiado para não travar a
 * digitação.
 */
import React, { useDeferredValue, useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { applyBatch, emptyModel, PARTES_DO_COMPONENTE, point, type BlueprintModel, type ParteDoComponente, type TipoDeComponente } from '../../utils/blueprintKernel';
import { linhasDoMobiliario, textoDaPecaNaPlanta } from '../../utils/blueprintSimbolosMobiliario';
import type { Material } from '../../utils/blueprintMateriais';
import { hachuraEmPlanta, materiaisDasPartes, pinturaEmPlanta } from '../../utils/blueprintPartesDoComponente';
import { webglDisponivel } from '../espelho3d/webglDisponivel';

const Blueprint3DViewer = React.lazy(() => import('./Blueprint3DViewer'));

export interface ComponenteDaPrevia {
  nome: string;
  tipoId: TipoDeComponente;
  larguraMm: number;
  profundidadeMm: number;
  alturaMm: number;
  cotaMm?: number;
  /** Entrega 2: o material de cada parte (a prévia pinta a planta e o 3D). */
  materiais?: Partial<Record<string, string>>;
}

const ok = (mm: number) => Number.isFinite(mm) && mm > 0;

/** 1 pavimento com a peça no meio; null quando o kernel recusa as medidas (o editor diz o motivo). */
export function desenhoDoComponente(c: ComponenteDaPrevia): BlueprintModel | null {
  if (!ok(c.larguraMm) || !ok(c.profundidadeMm) || !ok(c.alturaMm)) return null;
  const materiais = materiaisDasPartes(c.materiais, PARTES_DO_COMPONENTE[c.tipoId]);
  try {
    const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Prévia', elevationMm: 0, defaultHeightMm: 2800 }]).model;
    return applyBatch(m0, [
      {
        type: 'AddComponente',
        levelId: m0.levels[0].id,
        tipoId: c.tipoId,
        at: point(0, 0),
        larguraMm: c.larguraMm,
        profundidadeMm: c.profundidadeMm,
        alturaMm: c.alturaMm,
        ...(c.cotaMm ? { cotaMm: c.cotaMm } : {}),
        ...(c.tipoId === 'OUTRO' && c.nome ? { modelo: c.nome } : {}),
        ...(materiais ? { materiais } : {}),
      },
    ]).model;
  } catch {
    return null;
  }
}

function PlantaDoComponente({ c, porCodigo }: { c: ComponenteDaPrevia; porCodigo?: ReadonlyMap<string, Material> }) {
  const L = c.larguraMm;
  const P = c.profundidadeMm;
  const linhas = useMemo(() => linhasDoMobiliario(c.tipoId, L, P, { detalhe: true }), [c.tipoId, L, P]);
  // A mesma pintura da planta e do PDF (`pinturaEmPlanta`), na caixa local da peça (0..L × 0..P).
  const pintura = pinturaEmPlanta({ tipoId: c.tipoId, materiais: c.materiais as Partial<Record<ParteDoComponente, string>> | undefined }, porCodigo);
  const hachura = useMemo(
    () => hachuraEmPlanta(pintura, [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: P }, { x: 0, y: P }] as never),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pintura?.hachura, L, P],
  );
  const texto = textoDaPecaNaPlanta({ tipoId: c.tipoId, modelo: c.nome });
  const folga = Math.max(L, P) * 0.08;
  const traco = Math.max(L, P) / 160;
  return (
    <svg role="img" aria-label={`Planta de ${c.nome}`} viewBox={`${-folga} ${-folga} ${L + 2 * folga} ${P + 2 * folga}`} className="h-36 w-full">
      {pintura?.fundo && <rect data-testid="fundo-da-peca" x={0} y={0} width={L} height={P} fill={pintura.fundo} />}
      {hachura.map((s, i) => (
        <line key={`h${i}`} x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke="#64748b" strokeWidth={traco * 0.5} />
      ))}
      {linhas.map((l, i) => (
        <polyline
          key={i}
          points={l.pts.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke="#0f172a"
          strokeWidth={l.pena === 'contorno' ? traco : traco * 0.6}
          {...(l.tracejado ? { strokeDasharray: `${traco * 6} ${traco * 4}` } : {})}
        />
      ))}
      {texto && (
        <text x={L / 2} y={P / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(L, P) / 6} fill="#0f172a">
          {texto}
        </text>
      )}
    </svg>
  );
}

export default function PreviaDoComponente({ componente, porCodigo }: { componente: ComponenteDaPrevia; porCodigo?: ReadonlyMap<string, Material> }) {
  const model = useMemo(() => desenhoDoComponente(componente), [componente]);
  const modelDo3d = useDeferredValue(model);
  const comWebgl = useMemo(() => webglDisponivel(), []);
  const titulo = 'text-xs font-medium text-slate-600';

  if (!model) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center rounded-[6px] border border-gray-200 bg-slate-50 p-4" data-testid="previa-do-componente">
        <p className="text-sm text-slate-500">Complete as medidas para ver a prévia.</p>
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="previa-do-componente">
      <div className="space-y-1">
        <p className={titulo}>Planta</p>
        <div className="rounded-[6px] border border-gray-200 bg-white p-2">
          <PlantaDoComponente c={componente} porCodigo={porCodigo} />
        </div>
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
