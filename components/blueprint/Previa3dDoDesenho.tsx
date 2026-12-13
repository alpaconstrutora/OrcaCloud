/**
 * O 3D PEQUENO DAS PRÉVIAS DO EDITOR DE MODELOS (12/12/2026, guarda-corpo e muro no editor comum).
 *
 * O mesmo bloco das prévias da 3c (`PreviaDoComponente`, `PreviaDaEscada`): o próprio `Blueprint3DViewer`, carregado só
 * quando aparece, sem controles, sobre o desenho sintético da prévia. O desenho chega ADIADO (`useDeferredValue`) para
 * a digitação não travar. Sem WebGL, diz isso em vez de mostrar uma caixa vazia.
 */
import React, { useDeferredValue, useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import type { BlueprintModel } from '../../utils/blueprintKernel';
import type { Material } from '../../utils/blueprintMateriais';
import { webglDisponivel } from '../espelho3d/webglDisponivel';

const Blueprint3DViewer = React.lazy(() => import('./Blueprint3DViewer'));

export default function Previa3dDoDesenho({ model, porCodigo }: { model: BlueprintModel; porCodigo?: ReadonlyMap<string, Material> }) {
  const adiado = useDeferredValue(model);
  const comWebgl = useMemo(() => webglDisponivel(), []);
  if (!comWebgl) return <p className="rounded-[6px] border border-gray-200 bg-slate-50 p-3 text-sm text-slate-600">O 3D não abre neste navegador (sem WebGL).</p>;
  return (
    <div className="relative aspect-[1.6] w-full overflow-hidden rounded-[6px] border border-gray-200 bg-slate-50">
      <React.Suspense
        fallback={
          <p className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando o 3D…
          </p>
        }
      >
        <Blueprint3DViewer model={adiado} mostrarArestas mostrarTerreno={false} semControles materiaisPorCodigo={porCodigo} />
      </React.Suspense>
    </div>
  );
}
