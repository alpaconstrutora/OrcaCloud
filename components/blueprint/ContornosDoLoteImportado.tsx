import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Point } from '../../utils/blueprintKernel';
import { medidasDoAnel } from '../../utils/blueprintLoteDeLinhas';

/**
 * OS CONTORNOS DO LOTE IMPORTADO (09/12/2026) — a escolha comum aos importadores (DXF/DWG pela camada, PDF pelo
 * traço clicado, SketchUp pelo grupo). Pedido: vários contornos fechados → "escolher na tela": a lista com a área,
 * o MAIOR já marcado como terreno do estudo e uma caixa para criar os demais como lotes do loteamento.
 *
 * Controlado: quem monta guarda a escolha e transforma em comandos (`comandosDoLoteImportado`) no próprio Importar.
 */
interface Props {
  /** Os contornos fechados, em mm do modelo, do maior para o menor. */
  aneis: readonly Point[][];
  /** Os traços que não fecham — só para dizer quanto falta. */
  abertos: readonly Point[][];
  /** Índice do contorno que vira o terreno do estudo; null = nenhum. */
  terreno: number | null;
  onTerreno: (i: number | null) => void;
  criarLotes: boolean;
  onCriarLotes: (v: boolean) => void;
  /** O ESTUDO já tem lote (qualquer pavimento) — importar vai perguntar se substitui (L1, 14/12/2026). */
  jaTemTerreno: boolean;
  /** De onde veio cada contorno (camada, grupo) — opcional. */
  origens?: readonly (string | null)[];
}

const num = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ContornosDoLoteImportado({ aneis, abertos, terreno, onTerreno, criarLotes, onCriarLotes, jaTemTerreno, origens }: Props) {
  const demais = aneis.length - (terreno !== null ? 1 : 0);
  const faltam = abertos.map((c) => (c.length < 2 ? 0 : Math.hypot(c[c.length - 1].x - c[0].x, c[c.length - 1].y - c[0].y) / 1000));
  return (
    <div className="mt-2 rounded-md border border-gray-300 bg-white px-2 py-1.5" data-testid="contornos-lote">
      <p className="text-[11px] font-semibold text-slate-600">Lote / terreno</p>
      {aneis.length === 0 ? (
        <p className="mt-0.5 text-[11px] text-slate-500">Nenhum contorno fechado nas linhas de lote.</p>
      ) : (
        <div className="mt-0.5 max-h-40 overflow-y-auto">
          {aneis.map((anel, i) => {
            const { areaM2, perimetroM } = medidasDoAnel(anel);
            return (
              <label key={i} className="flex items-center gap-2 py-0.5 text-xs text-slate-800">
                <input type="radio" name="contorno-terreno" checked={terreno === i} onChange={() => onTerreno(i)} aria-label={`Contorno ${i + 1} como terreno do estudo`} />
                <span className="min-w-0 flex-1 truncate">
                  Contorno {i + 1}
                  {origens?.[i] ? <span className="text-slate-500"> · {origens[i]}</span> : null}
                </span>
                <span className="shrink-0 tabular-nums text-[11px] text-slate-600">
                  {num(areaM2)} m² · {num(perimetroM)} m
                </span>
              </label>
            );
          })}
          <label className="flex items-center gap-2 py-0.5 text-xs text-slate-800">
            <input type="radio" name="contorno-terreno" checked={terreno === null} onChange={() => onTerreno(null)} aria-label="Nenhum como terreno do estudo" />
            <span>Nenhum como terreno</span>
          </label>
        </div>
      )}
      {aneis.length > 0 && (
        <label
          className="mt-1 flex items-center gap-2 text-xs text-slate-800"
          title={demais === 0 ? (aneis.length === 1 ? 'Há só um contorno, e ele já é o terreno do estudo' : 'Nenhum outro contorno') : undefined}
        >
          <input type="checkbox" checked={criarLotes && demais > 0} disabled={demais === 0} onChange={(e) => onCriarLotes(e.target.checked)} aria-label={`Criar os demais como lotes do loteamento (${demais})`} />
          <span>Criar os demais como lotes do loteamento ({demais})</span>
        </label>
      )}
      {jaTemTerreno && terreno !== null && (
        <p className="mt-1 text-[11px] text-amber-700" data-testid="contornos-lote-substitui">
          O estudo já tem lote: ao importar, o app pergunta se substitui o atual por este contorno.
        </p>
      )}
      {abertos.length > 0 && (
        <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-700" data-testid="contornos-lote-abertos">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {abertos.length} {abertos.length === 1 ? 'contorno não fecha' : 'contornos não fecham'} — faltam {faltam.map(num).join(', ')} m entre as pontas
        </p>
      )}
    </div>
  );
}
