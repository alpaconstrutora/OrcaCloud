/**
 * PRÉVIA DA ESQUADRIA NO EDITOR DE MODELOS — frente 3b (09/12/2026).
 *
 * A variação selecionada em PLANTA (o mesmo `desenharPlanta` das pranchas, num `DesenhistaSvg`), ELEVAÇÃO (o mesmo
 * `simboloDaElevacao` da fachada) e 3D pequeno (o próprio `Blueprint3DViewer`, preguiçoso, sem controles), sobre o
 * desenho de uma parede com a esquadria (`desenhoDaEsquadria`). Atualiza enquanto se edita; o 3D recebe o valor
 * adiado (`useDeferredValue`) para não travar a digitação.
 */
import React, { useDeferredValue, useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { DesenhistaSvg } from './DesenhistaSvg';
import { PAPEIS, desenharPlanta, enquadrar, orientar, type OpcoesExportacao } from '../../utils/blueprintExport';
import { desenhoDaEsquadria, elevacaoDaEsquadria, type EsquadriaDaPrevia } from '../../utils/blueprintPreviaDaEsquadria';
import { webglDisponivel } from '../espelho3d/webglDisponivel';
import { pinturasDasPartes } from '../../utils/blueprintAparenciaDaParte';
import { indicePorCodigo, type Material } from '../../utils/blueprintMateriais';

const Blueprint3DViewer = React.lazy(() => import('./Blueprint3DViewer'));

/** px de SVG por mm de papel (o mesmo da Planta da prévia). */
const K = 4;
const FOLGA_DO_PAPEL_MM = 1;
/** Folga em volta do vão na elevação, em mm reais. */
const FOLGA_DA_ELEVACAO_MM = 150;

interface Props {
  esquadria: EsquadriaDaPrevia;
  /** Frente 3a, aparência: a biblioteca de materiais — a elevação e o 3D pintam as partes pelo material escolhido. */
  materiais?: readonly Material[];
}

function PlantaDaEsquadria({ model, nome }: { model: NonNullable<ReturnType<typeof desenhoDaEsquadria>>; nome: string }) {
  const desenho = useMemo(() => {
    try {
      const papel = orientar(PAPEIS[0], true);
      const den = enquadrar(model, 20, papel, false).escalaSugerida ?? 25;
      const enq = enquadrar(model, den, papel, false);
      if (enq.vazio) return null;
      const d = new DesenhistaSvg(K, 'PRANCHA');
      const opcoes = { denominador: den, papel, titulo: '', revisao: 0, hash: '', cotas: false, eixos: false } as OpcoesExportacao;
      desenharPlanta(d, model, opcoes, enq);
      const caixa = {
        x: (enq.offsetXMm - FOLGA_DO_PAPEL_MM) * K,
        y: (enq.offsetYMm - FOLGA_DO_PAPEL_MM) * K,
        w: (enq.desenhoLarguraMm + 2 * FOLGA_DO_PAPEL_MM) * K,
        h: (enq.desenhoAlturaMm + 2 * FOLGA_DO_PAPEL_MM) * K,
      };
      return { nos: d.nos, caixa };
    } catch {
      return null;
    }
  }, [model]);
  if (!desenho) return <p className="text-sm text-slate-500">Não foi possível desenhar a planta.</p>;
  return (
    <svg role="img" aria-label={`Planta de ${nome}`} viewBox={`${desenho.caixa.x} ${desenho.caixa.y} ${desenho.caixa.w} ${desenho.caixa.h}`} className="h-36 w-full">
      {desenho.nos}
    </svg>
  );
}

function ElevacaoDaEsquadria({ esquadria, porCodigo }: { esquadria: EsquadriaDaPrevia; porCodigo?: ReadonlyMap<string, Material> }) {
  const { vao, segmentos, partes } = elevacaoDaEsquadria(esquadria);
  const pinturas = pinturasDasPartes(partes, esquadria.materiais, porCodigo, 'FACHADA');
  const f = FOLGA_DA_ELEVACAO_MM;
  // v cresce para cima; o SVG, para baixo: y = vMax − v.
  const y = (v: number) => vao.vMax - v;
  const traco = Math.max(vao.uMax, vao.vMax - vao.vMin) / 250;
  return (
    <svg
      role="img"
      aria-label={`Elevação de ${esquadria.nome}`}
      viewBox={`${vao.uMin - f} ${-f} ${vao.uMax - vao.uMin + 2 * f} ${vao.vMax - vao.vMin + 2 * f}`}
      className="h-48 w-full"
    >
      <rect x={vao.uMin} y={0} width={vao.uMax - vao.uMin} height={vao.vMax - vao.vMin} fill="#ffffff" stroke="#0f172a" strokeWidth={traco * 1.5} />
      {/* Frente 3a: as partes pelo material (a mesma conta da fachada). */}
      {pinturas.map((p, i) => (
        <g key={`parte-${i}`}>
          {p.preenchimento && <rect x={p.uMin} y={y(p.vMax)} width={p.uMax - p.uMin} height={p.vMax - p.vMin} fill={p.preenchimento} />}
          {p.linhas.map((s, k) => (
            <line key={k} x1={s.a.x} y1={y(s.a.y)} x2={s.b.x} y2={y(s.b.y)} stroke="#64748b" strokeWidth={traco * 0.5} />
          ))}
          {p.contorno && <rect x={p.uMin} y={y(p.vMax)} width={p.uMax - p.uMin} height={p.vMax - p.vMin} fill="none" stroke="#0f172a" strokeWidth={traco * 0.5} />}
        </g>
      ))}
      {segmentos.map((s, i) => (
        <line key={i} x1={s.a.u} y1={y(s.a.v)} x2={s.b.u} y2={y(s.b.v)} stroke="#0f172a" strokeWidth={traco} {...(s.tracejado ? { strokeDasharray: `${traco * 6} ${traco * 4}` } : {})} />
      ))}
      {/* O nível do piso, para o peitoril ler. */}
      <line x1={vao.uMin - f} y1={y(0)} x2={vao.uMax + f} y2={y(0)} stroke="#94a3b8" strokeWidth={traco} />
    </svg>
  );
}

export default function PreviaDaEsquadria({ esquadria, materiais }: Props) {
  const model = useMemo(() => desenhoDaEsquadria(esquadria), [esquadria]);
  const porCodigo = useMemo(() => (materiais ? indicePorCodigo(materiais) : undefined), [materiais]);
  const modelDo3d = useDeferredValue(model);
  const comWebgl = useMemo(() => webglDisponivel(), []);
  const titulo = 'text-xs font-medium text-slate-600';

  if (!model) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center rounded-[6px] border border-gray-200 bg-slate-50 p-4" data-testid="previa-da-esquadria">
        <p className="text-sm text-slate-500">Complete largura e altura para ver a prévia.</p>
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="previa-da-esquadria">
      <div className="space-y-1">
        <p className={titulo}>Planta</p>
        <div className="rounded-[6px] border border-gray-200 bg-white p-2">
          <PlantaDaEsquadria model={model} nome={esquadria.nome} />
        </div>
      </div>
      <div className="space-y-1">
        <p className={titulo}>Elevação</p>
        <div className="rounded-[6px] border border-gray-200 bg-white p-2">
          <ElevacaoDaEsquadria esquadria={esquadria} porCodigo={porCodigo} />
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
